#!/usr/bin/env python3
"""Nightly: relearn live-timing.json from the last two weeks of samples, and publish it only if it
predicts yesterday at least as well as the one in use.

- candidate: learned from the WINDOW (14) days before yesterday (samples + position bursts); the
  per-edge runs need more than a week for the rarer edges, and a day is read at a time
- both it and the current file are scored on yesterday (build_live_timing.evaluate: median error
  in seconds of the next event, event-stamped records)
- candidate no worse: median and mean error no higher, and no kind of event more than SLACK s
  worse (until 2026-10-07 the rule was median ≤ current + 0.5 s, and 10/6 published a timing whose
  도착→출발 went 7.0 → 8.0 s): relearn with yesterday included, write it to
  /var/lib/subway-live/live-timing.json and the web folder; otherwise keep the current one
- first, the finished days' record files are gzipped (sample_files.compress_old), and the file in use gets the current holiday
  list (timing_holidays.py) — the map must know a holiday even when the candidate is not published
- every run appends one JSON line to /var/lib/subway-live/retrain.log (the learned values without the
  per-edge runs, only their count: they would add ~20 kB a night)
deploy/deploy.sh publishes /var/lib/subway-live/live-timing.json when it exists, so a deploy does
not roll a retrained file back to the repository's copy.
Usage: retrain_live_timing.py [web folder, default /var/www/syung]
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_live_timing import OUT as REPO_TIMING, WINDOW, brief, evaluate, learn  # noqa: E402
from sample_files import compress_old, day_files  # noqa: E402
from timing_holidays import stamp_holidays  # noqa: E402

STATE = Path("/var/lib/subway-live")
TIMING = STATE / "live-timing.json"
LOG = STATE / "retrain.log"
REPLAY_SCORES = STATE / "replay-scores.json"   # 화면 재현 점수 {YYYYMMDD: [창마다]}
DAYS, SLACK = WINDOW, 0.5
KINDS = ("도착→출발", "출발→다음 도착", "도착→다음 도착")


def no_worse(candidate: dict, current: dict) -> bool:
    if candidate["all"] is None or current["all"] is None or candidate["all"] > current["all"]:
        return False
    if current.get("mean") is not None and candidate["mean"] > current["mean"]:
        return False
    return all(candidate.get(k) is None or current.get(k) is None or candidate[k] <= current[k] + SLACK for k in KINDS)


def files(day: datetime) -> list[str]:
    return [str(p) for p in day_files(day.date(), STATE)]


def replay_score(day: datetime) -> None:
    """화면 재현 점수(pipeline/replay_score.mjs, 오픈 판단 숫자 — 2026-10-19 덕배 · Codex): 그날 고정 채점 창을 그날 쓰던 학습 값으로
    다시 그려 피드 사건과 견준 것을 REPLAY_SCORES 에 날짜별로 둔다. 실패해도 학습은 계속한다."""
    ymd = day.strftime("%Y%m%d")
    try:
        node = shutil.which("node") or "/usr/bin/node"
        done = subprocess.run([node, str(Path(__file__).with_name("replay_score.mjs")), "--day", ymd, "--timing", str(TIMING), "--json"],
                              capture_output=True, text=True, timeout=1200)
        result = json.loads(done.stdout)
        scores = json.loads(REPLAY_SCORES.read_text(encoding="utf-8")) if REPLAY_SCORES.exists() else {}
        scores[ymd] = result["windows"]
        REPLAY_SCORES.write_text(json.dumps(scores, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"replay score {ymd}: {len(result['windows'])} windows")
    except Exception as e:  # noqa: BLE001
        print(f"replay score failed: {type(e).__name__}: {str(e)[:200]}")


def publish(timing: dict, web: Path) -> None:
    text = json.dumps(timing, ensure_ascii=False, separators=(",", ":"))
    for target in (TIMING, web / "live-timing.json"):
        tmp = target.with_suffix(".tmp")
        tmp.write_text(text, encoding="utf-8")
        tmp.replace(target)


def refresh_holidays(web: Path) -> None:
    """쓰던 파일(다음 배포가 올릴 것 · 지금 웹에 걸린 것)의 공휴일 목록을 맞춘다. 실패해도 학습은 계속한다."""
    for path in (TIMING, web / "live-timing.json"):
        try:
            if path.exists() and stamp_holidays(path):
                print(f"holidays updated: {path}")
        except (OSError, ValueError) as e:
            print(f"holidays failed: {path}: {type(e).__name__}: {str(e)[:200]}")


def main() -> None:
    web = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/var/www/syung")
    today = datetime.now(timezone(timedelta(hours=9)))
    try:   # yesterday's records are complete: gzip them (sample_files.py)
        packed = compress_old(today.date(), STATE)
    except OSError as e:
        packed = [f"failed: {e}"]
    refresh_holidays(web)
    holdout = files(today - timedelta(days=1))
    replay_score(today - timedelta(days=1))   # 새 학습 값을 올리기 전에: 어제 화면을 어제 쓰던 학습 값으로
    train = [f for d in range(2, DAYS + 2) for f in files(today - timedelta(days=d))]
    entry = {"at": today.isoformat(timespec="seconds"), "holdout": [Path(f).name for f in holdout], "train_files": len(train),
             "compressed": packed}
    if not holdout or not train:
        entry["result"] = "skipped: not enough samples"
    else:
        current = json.loads((TIMING if TIMING.exists() else REPO_TIMING).read_text(encoding="utf-8"))
        candidate = learn(train)
        entry["current"], entry["candidate"] = evaluate(current, holdout), evaluate(candidate, holdout)
        if no_worse(entry["candidate"], entry["current"]):
            final = learn(train + holdout)
            publish(final, web)
            entry["result"], entry["lines"], entry["n"] = "published", brief(final["lines"]), final.get("n")
        else:
            entry["result"] = "kept current"
    with LOG.open("a", encoding="utf-8") as log:
        log.write(json.dumps(entry, ensure_ascii=False) + "\n")
    print(json.dumps({k: v for k, v in entry.items() if k not in ("lines", "n")}, ensure_ascii=False))
    try:   # 버스 구간 빠르기(pipeline/bus_pace.mjs): 지난 버스 기록으로 노선 · 시간대마다 배워 웹 폴더 data/bus/pace/ 에
        node = shutil.which("node") or "/usr/bin/node"
        done = subprocess.run([node, str(Path(__file__).with_name("bus_pace.mjs")), "--web", str(web)],
                              capture_output=True, text=True, timeout=1800)
        print(f"bus pace: {done.stdout.strip() or done.stderr.strip()[-300:]}")
    except Exception as e:  # noqa: BLE001 — the retrain itself is done
        print(f"bus pace failed: {e}")
    try:   # the learning page's numbers (pipeline/build_learning_stats.py)
        from build_learning_stats import main as stats
        stats(web)
    except Exception as e:  # noqa: BLE001 — the retrain itself is done
        print(f"learning stats failed: {e}")


if __name__ == "__main__":
    main()
