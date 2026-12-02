"""실시간 지하철: 서울시 전 노선 역 도착(ALL)을 한 번 받아 모든 노선에 나눠 주고, 원하면 노선별 위치 피드를 덧씌운다.

Quota-aware: 하루 호출 수(SUBWAY_LIVE_DAILY_LIMIT)를 넘지 않게 ALL 간격을 늘리고, 열차가 안 다니는 시각엔 부르지 않는다.
바깥 호출은 sources/seoul_subway.py, 호출 수 · 위치 기록 파일은 store/, 입력 검사 · 상태 코드는 routes/live.py.
"""
from __future__ import annotations

import re
import threading
from concurrent.futures import ThreadPoolExecutor
import time
import urllib.error
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import TYPE_CHECKING, Any, cast

from server.clock import KST, kst_today
from server.config import SubwayConfig
from server.sources.seoul_subway import SeoulSubwaySource, check_error
from server.store import journey_data
from server.store.records import record_positions, record_station_probe
from server.store.subway_quota import SubwayQuotaFile

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    Row = dict[str, Any]   # 바깥 API · 응답의 JSON 한 줄(열차 · 도착 행)
    TrainKey = tuple[str, str]   # (노선, 열차 번호)
    ArrivalKey = tuple[str, str, str, str]   # 역 도착 줄 한 행: (역 이름 키, 노선, 열차 번호, 방향)
    HoldKey = tuple[str, str, str]   # 역 도착 줄 한 칸: (역 이름 키, 노선, 방향)

PACE_RESERVE, MAX_PACE_SECONDS = 60, 600
PROBE_RESERVE = 100   # 이상 감지의 위치 피드 확인은 지도 몫(position_reserve)보다 이만큼 더 남았을 때만
PROBE_SHARE = .5   # 돌아가며 읽기(probe_interval)는 위치 피드 예산의 남은 몫 가운데 이만큼만 자정까지 고르게
POSITION_PARTIAL_MIN = 9   # 전 역 도착에 이만큼 넘게 있는 노선만 위치 피드가 모자란지 본다(overlay_positions)

LINE_NAMES = {
    "1001": "1호선", "1002": "2호선", "1003": "3호선", "1004": "4호선",
    "1005": "5호선", "1006": "6호선", "1007": "7호선", "1008": "8호선",
    "1009": "9호선", "1032": "GTX-A", "1063": "경의중앙선", "1065": "공항철도",
    "1067": "경춘선", "1075": "수인분당선", "1077": "신분당선", "1081": "경강선",
    "1092": "우이신설선", "1093": "서해선", "1094": "신림선",
}


def _clean_station(value: object) -> str:
    text = str(value or "").strip()
    text = re.sub(r"\s+(도착|진입|출발)$", "", text)
    text = re.sub(r"\([^)]*\)$", "", text).strip()
    return text


def _status(row: Row) -> str:
    return {"0": "진입", "1": "도착", "2": "출발", "3": "전역 출발", "4": "전전역 출발", "5": "전전역 도착"}.get(str(row.get("arvlCd")), "운행 중")


def normalize(payload: Row) -> list[Row]:
    grouped: dict[TrainKey, list[Row]] = defaultdict(list)
    for row in payload.get("realtimeArrivalList") or cast("list[Row]", []):
        line = LINE_NAMES.get(str(row.get("subwayId")))
        train_no = str(row.get("btrainNo") or "").strip()
        if line and train_no:
            grouped[(line, train_no)].append(row)
    trains: list[Row] = []
    for (line, train_no), rows in grouped.items():
        row = min(rows, key=lambda r: int(str(r.get("barvlDt") or "999999")) if str(r.get("barvlDt") or "").isdigit() else 999999)
        station = _clean_station(row.get("arvlMsg3"))
        if not station or re.search(r"(후|전역|운행|출발)", station):
            station = _clean_station(row.get("statnNm"))
        trains.append({
            "line": line,
            "trainNo": train_no,
            "station": station,
            "destination": _clean_station(row.get("bstatnNm")),
            "direction": str(row.get("updnLine") or ""),
            "status": _status(row),
            "etaSeconds": int(row.get("barvlDt") or 0) if str(row.get("barvlDt") or "").isdigit() else None,
            "express": str(row.get("btrainSttus") or "") not in ("", "일반"),
            "last": str(row.get("lstcarAt") or "0") == "1",
            "receivedAt": row.get("recptnDt"),
        })
    return sorted(trains, key=lambda t: (t["line"], t["trainNo"]))


def normalize_positions(payload: Row, requested_line: str) -> list[Row]:
    trains: list[Row] = []
    for row in payload.get("realtimePositionList") or cast("list[Row]", []):
        line = LINE_NAMES.get(str(row.get("subwayId")), requested_line)
        raw_direction = str(row.get("updnLine") or "")
        if raw_direction in ("0", "1"):
            direction = ("내선" if raw_direction == "0" else "외선") if line == "2호선" else ("상행" if raw_direction == "0" else "하행")
        else:
            direction = raw_direction
        trains.append({
            "line": line,
            "trainNo": str(row.get("trainNo") or "").strip(),
            "station": _clean_station(row.get("statnNm")),
            "destination": _clean_station(row.get("statnTnm")),
            "direction": direction,
            "status": {"0": "진입", "1": "도착", "2": "출발", "3": "전역 출발"}.get(str(row.get("trainSttus")), "운행 중"),
            "etaSeconds": None,
            "express": str(row.get("directAt") or "0") in ("1", "7"),
            "last": str(row.get("lstcarAt") or "0") == "1",
            "receivedAt": row.get("recptnDt"),
        })
    return sorted((t for t in trains if t["trainNo"] and t["station"]), key=lambda t: (t["line"], t["trainNo"]))


# 메시지가 "아직 몇 역 전"이라고 말하는 행
_FAR_MESSAGE = re.compile(r"번째 전역|^전역 (도착|진입|출발)")


def _distrust_far_arrival(row: Row) -> Row:
    """진입/도착/출발(0/1/2) 코드인데 메시지는 몇 역 전이라고 하는 행은 그 역에 있다고 믿지 않는다.

    8호선 원본은 이 모양의 행이 대부분이다: 메시지 "[5]번째 전역 (별내)" 인데 code 1 · eta 0
    (2026-11-02 공개 행 530개 중 395개, 다른 노선은 2,134개 중 0개). 그 역 도착으로 받으면
    강동구청 · 장자호수공원에 있는 열차가 암사 도착으로 그려졌다. 코드를 99(운행 중)로 바꿔
    arvlMsg3 가 말하는 지금 역에 둔다. 메시지만 본다 — arvlMsg3 가 그 역과 다른 것만으로는
    가리지 않는다(1호선 "노량진 진입" 행의 arvlMsg3 는 앞 역 대방이다)."""
    if str(row.get("arvlCd")) in ("0", "1", "2") and _FAR_MESSAGE.search(str(row.get("arvlMsg2") or "").strip()):
        return {**row, "arvlCd": "99"}
    return row


def normalize_arrivals(payload: Row) -> tuple[dict[str, list[Row]], set[TrainKey], set[TrainKey]]:
    """Station-arrival rows → one position per train, grouped by line; also the next trips listed
    before they start (skipped) and the trains not running yet (idle), for overlay_positions.

    Each train appears once per upcoming station. Prefer a row where it is at that station
    (arvlCd 0 진입 / 1 도착 / 2 출발); otherwise use arvlMsg3 (its current station) with the
    relative codes 3 전역출발 / 4 전역진입 / 5 전역도착 re-expressed against that station."""
    grouped: dict[TrainKey, list[Row]] = defaultdict(list)
    for row in payload.get("realtimeArrivalList") or cast("list[Row]", []):
        line = LINE_NAMES.get(str(row.get("subwayId")))
        train_no = str(row.get("btrainNo") or "").strip()
        if line and train_no:
            grouped[(line, train_no)].append(_distrust_far_arrival(row))

    def rank(row: Row) -> tuple[int, int]:
        # A 진입/도착/출발 row far out is not where the train is now: on the 응암 loop a 하행 train
        # entering it (역촌 2분 후) also has "응암 도착" 12 minutes out, for coming round again — taken
        # as at 응암, it was run on toward 새절 and vanished (6303, 2026-09-30). Then the nearest row.
        code = str(row.get("arvlCd"))
        eta = int(row["barvlDt"]) if str(row.get("barvlDt") or "").isdigit() else 99999
        return (0 if code in ("0", "1", "2") and eta < 300 else 1 if code in ("3", "4", "5") and eta < 480 else 2, eta)

    # 전역 출발/진입/도착 (3/4/5) are about the station before the row's one; arvlMsg3 names it on
    # most rows but the row's own station on some (5·6호선): then take statnFid's station (not
    # always: 공항철도's statnFid points at stations that are not even adjacent)
    names = {str(r.get("statnId")): _clean_station(r.get("statnNm")) for r in payload.get("realtimeArrivalList") or cast("list[Row]", [])}
    # A train's next trip is listed before it starts: at 신내 a 상행 '응암순환' number appears while the
    # train is still running in as 하행, placed where that 하행 train is (6308/6310 at 화랑대·태릉입구,
    # 2026-09-30) — a ghost that runs backwards and then jumps to 신내. Such a train is listed only at
    # stations where the other direction's trains end (not its own destination; a running train is also
    # listed at the stations after), and is not there yet (see below): it has to get there before this
    # trip begins. Its current trip is
    # drawn under its other number; skip this one until it starts.
    ends: dict[tuple[str, str], set[str]] = defaultdict(set)
    for (line, _), rows in grouped.items():
        for r in rows:
            ends[(line, str(r.get("updnLine") or ""))].add(_clean_station(r.get("bstatnNm")))
    other = {"상행": "하행", "하행": "상행", "내선": "외선", "외선": "내선"}

    def next_trip(line: str, rows: list[Row]) -> bool:
        for r in rows:
            at, code = _clean_station(r.get("statnNm")), str(r.get("arvlCd"))
            eta = int(r["barvlDt"]) if str(r.get("barvlDt") or "").isdigit() else 0
            if at not in ends[(line, other.get(str(r.get("updnLine") or ""), ""))] or at == _clean_station(r.get("bstatnNm")):
                return False
            # not there yet: "22분 후 (화랑대)" from elsewhere, or 전역 출발/진입/도착 still 8+ minutes out
            # (6310 "신내 전역출발" 18 min while it ran in as 6283; a running one is 1–4 min)
            if not ((code == "99" and _clean_station(r.get("arvlMsg3")) != at) or (code in ("3", "4", "5") and eta >= 480)):
                return False
        return True

    out: dict[str, list[Row]] = defaultdict(list)
    skipped, idle = cast("set[TrainKey]", set()), cast("set[TrainKey]", set())
    for (line, train_no), rows in grouped.items():
        if next_trip(line, rows):
            skipped.add((line, train_no))
            continue
        # Not running yet, wherever the position feed puts it: its nearest row is 전역 출발/진입/도착
        # (one station away) but 8+ minutes out — standing at a terminus or coming out of the depot.
        # 6312 sat in the position feed as "봉화산 전역출발" (신내 → 봉화산, a 2-minute run) for 4+
        # minutes while this feed had it 15 minutes out and 6310 was still at the 신내 platform.
        near = min(rows, key=lambda r: int(r["barvlDt"]) if str(r.get("barvlDt") or "").isdigit() else 99999)
        if str(near.get("arvlCd")) in ("3", "4", "5") and str(near.get("barvlDt") or "").isdigit() and int(near["barvlDt"]) >= 480:
            idle.add((line, train_no))
        # Rows for one train (one per upcoming station) are not updated together: take the most
        # recently received one, so an older row resurfacing cannot move the train back.
        latest = max(str(r.get("recptnDt") or "") for r in rows)
        row = min((r for r in rows if str(r.get("recptnDt") or "") == latest), key=rank)
        code = str(row.get("arvlCd"))
        current = _clean_station(row.get("arvlMsg3")) or _clean_station(row.get("statnNm"))
        if code in ("0", "1", "2"):
            station, status = _clean_station(row.get("statnNm")), {"0": "진입", "1": "도착", "2": "출발"}[code]
        elif code in ("3", "4", "5"):
            if current == _clean_station(row.get("statnNm")):
                current = names.get(str(row.get("statnFid"))) or current
            station, status = current, {"3": "출발", "4": "진입", "5": "도착"}[code]
        else:
            station, status = current, "운행 중"
        if not station:
            continue
        # Standing at a terminus 8+ minutes before leaving — 진입/도착/출발 there with a long wait (5717
        # 방화 14 min, 6316 신내 45 min), or a 전역 row far out (6308 "봉화산 전역출발" 11 min: at 신내):
        # the map holds it there till departsAt instead of running it off after a normal dwell.
        departs = None
        terminus = ends[(line, other.get(str(row.get("updnLine") or ""), ""))] - {_clean_station(row.get("bstatnNm"))}
        eta_of: Callable[[Row], int] = lambda r: int(r["barvlDt"]) if str(r.get("barvlDt") or "").isdigit() else 0
        wait = next((r for r in rows if str(r.get("arvlCd")) in ("0", "1", "2") and eta_of(r) >= 480
                     and _clean_station(r.get("statnNm")) == station), None) if station in terminus else None
        lead = 0
        if wait is None and code in ("3", "4", "5") and eta_of(row) >= 480 and station in terminus:
            wait, lead = row, 120
        stamp = _kst(str(wait.get("recptnDt") or "")) if wait else None
        if stamp:
            status = "도착"
            departs = (stamp + timedelta(seconds=eta_of(cast("Row", wait)) - lead)).strftime("%Y-%m-%d %H:%M:%S")   # stamp 가 있으면 wait 도 있다
        out[line].append({
            "line": line,
            "trainNo": train_no,
            "station": station,
            "destination": _clean_station(row.get("bstatnNm")),
            "direction": str(row.get("updnLine") or ""),
            "status": status,
            "etaSeconds": None,
            "express": str(row.get("btrainSttus") or "") not in ("", "일반"),
            "last": str(row.get("lstcarAt") or "0") == "1",
            "receivedAt": row.get("recptnDt"),
            **({"departsAt": departs} if departs else {}),   # the map holds it there till then
        })
    # skipped: the position feed lists these too (6310 신내 전역출발): overlay_positions
    return out, skipped, idle


def _kst(value: str) -> datetime | None:
    try:
        return datetime.strptime(value, "%Y-%m-%d %H:%M:%S")
    except (TypeError, ValueError):
        return None


FORWARD_KEEP_SECONDS = 600   # 이보다 오래된 기억은 믿지 않는다(열차가 사라졌다 다시 나온 것)


def forward_only(trains: list[Row], memory: dict[TrainKey, Row]) -> list[Row]:
    """두 피드(전 역 도착 · 노선 위치)를 섞어도 열차마다 시간이 뒤로 가지 않게.

    전 역 도착은 받을 때 이미 약 2분, 위치 피드는 약 1분 30초 지난 내용이고(2026-10-13 출근 시간), 둘이 번갈아 오면
    - 이미 아는 것보다 옛날 기록이 새것처럼 온다: 위치로 '중곡 도착 07:59:45'를 안 뒤 전 역 도착의 '사가정 진입 07:55:59'
      (5분 30초 늦게 옴) → 지도가 열차를 군자에 46초 더 붙잡았다
    - 같은 사건이 다른 시각으로 다시 온다: '군자 도착' 위치 08:01:35 · 전 역 도착 08:02:31 → 선로 한가운데서 57초 섰다
    (7077, 덕배 탑승 2026-10-13). 그래서 옛날 기록은 버리고(바로 전 것을 그대로), 같은 역 · 같은 상태면 처음 시각을 쓴다."""
    out: list[Row] = []
    for t in trains:
        k, seen = (t["line"], t["trainNo"]), memory.get((t["line"], t["trainNo"]))
        at = _kst(str(t.get("receivedAt") or ""))
        if seen and at and seen["at"] and seen["record"].get("direction") == t.get("direction") \
                and (at - seen["at"]).total_seconds() > -FORWARD_KEEP_SECONDS:
            prev = seen["record"]
            if (t["station"], t["status"]) == (prev["station"], prev["status"]):
                t = {**t, "receivedAt": prev["receivedAt"]}
                at = seen["at"]
            elif at < seen["at"]:
                t, at = prev, seen["at"]
        memory[k] = {"record": t, "at": at}
        out.append(t)
    return out


def stabilize(lines: dict[str, list[Row]], memory: dict[TrainKey, Row]) -> dict[str, list[Row]]:
    """Turn all-stations snapshots into a forward-only event per train.

    On the Seoul Metro lines recptnDt is the snapshot time (every train of a line and direction
    carries the same one), not when the train reached its state; the Korail lines stamp each train
    with its own event time. For the snapshot kind:
    - a record older than the last, or one that moves the train back at the same time, is dropped
    - the same station and status seen again keeps the time it was first seen (otherwise every
      snapshot would restart the train's approach or dwell)
    New states keep the snapshot stamp as it is: dating them earlier (halfway back to the last
    snapshot, or 20 s by the position feed's event times) put the trains ahead when riding 7호선
    (7081, 2026-09-28 사가정–어린이대공원).
    """
    out: dict[str, list[Row]] = {}
    # a stamp ahead of the clock (seen: 3 min, and 23:59:57 in the morning) would freeze the train
    # on the map and, as "newest", block every later record: date those now
    now = datetime.now(timezone(timedelta(hours=9))).replace(tzinfo=None)
    for trains in lines.values():
        for t in trains:
            at = _kst(str(t.get("receivedAt") or ""))
            if at and (at - now).total_seconds() > 30:
                t["receivedAt"] = now.strftime("%Y-%m-%d %H:%M:%S")
    for line, trains in lines.items():
        kept: list[Row] = []
        for t in trains:
            k, seen = (line, t["trainNo"]), memory.get((line, t["trainNo"]))
            snap = str(t.get("receivedAt") or "")
            if seen and seen["record"].get("direction") == t.get("direction"):
                prev, last_snap = seen["record"], seen["snap"]
                same = (t["station"], t["status"]) == (prev["station"], prev["status"])
                back = snap < last_snap or (snap == last_snap and not same)
                if back:
                    t, snap = prev, last_snap
                elif same:
                    t = {**t, "receivedAt": prev["receivedAt"]}
            t = {**t, "stampedAt": snap}   # the feed's own recptnDt, kept for the samples
            memory[k] = {"record": t, "snap": snap}
            kept.append(t)
        out[line] = kept
    return out


# Stations renamed after the GTFS snapshot (current name → GTFS name), as in web/lib/routing.mjs.
RENAMED = {"불암산": "당고개", "청산": "초성리", "자양": "뚝섬유원지", "이수": "총신대입구", "한국항공대": "화전",
           "용인중앙시장": "운동장·송담대", "서해구청": "서구청"}


def station_key(name: object) -> str:
    """Station name key shared with the map: no parentheses, no trailing 역, no spaces; renamed stations fold together."""
    text = re.sub(r"\([^)]*\)", "", str(name or ""))
    text = re.sub(r"역$", "", text).replace(" ", "")
    return RENAMED.get(text, text)


def index_arrivals(payload: Row) -> dict[str, list[Row]]:
    """Upcoming trains per station (as the station-arrival rows give them), for station popups."""
    out: dict[str, list[Row]] = defaultdict(list)
    for row in payload.get("realtimeArrivalList") or cast("list[Row]", []):
        line = LINE_NAMES.get(str(row.get("subwayId")))
        if not line:
            continue
        eta = int(row["barvlDt"]) if str(row.get("barvlDt") or "").isdigit() else None
        out[station_key(row.get("statnNm"))].append({
            "line": line,
            "direction": str(row.get("updnLine") or ""),
            "heading": str(row.get("trainLineNm") or ""),
            "destination": _clean_station(row.get("bstatnNm")),
            "trainNo": str(row.get("btrainNo") or ""),
            "eta": eta,
            "message": str(row.get("arvlMsg2") or ""),
            "where": _clean_station(row.get("arvlMsg3")),
            "code": str(row.get("arvlCd") or ""),
            "express": str(row.get("btrainSttus") or "") not in ("", "일반"),
            "last": str(row.get("lstcarAt") or "0") == "1",
            "receivedAt": row.get("recptnDt"),
        })
    return out


# 역 도착 줄(index_arrivals)에서 낡은 행 거르기 — fresh_arrivals
OVERDUE_SECONDS = 300   # 다가오는 행이 처음 보인 때 + eta 를 이만큼 넘겨도 그대로면 낡은 행
ARRIVAL_KEEP_SECONDS = 3600   # 행 기억을 두는 시간(멈춘 자료는 빠졌다가 같은 내용으로 다시 나온다)
HOLD_REAL_SECONDS = 90   # 낡은 행만 와서 빈 줄에 직전 진짜 행을 대신 내는 시간(서버 시계)
_COMING_CODES = ("3", "4", "5", "99")   # 아직 그 역에 없다: 전역 출발 · 진입 · 도착, 운행 중("N분 후")


FILL_MAX_AWAY = 3   # 빈 줄을 위치 피드로 채울 때 이만큼 정거장 안의 열차만
FILL_MAX_ROWS = 2   # 한 줄(역 · 노선 · 방향)에 채우는 열차 수(웹 · 앱이 두 대씩 보인다)
_FILL_NEAR = {"진입": "4", "도착": "5", "출발": "3"}   # 1정거장 전 열차의 위치 상태 → 도착 줄 code(전역 진입 · 도착 · 출발)
_DIRECTION_LABEL = re.compile(r"<(상행|하행|내선|외선)>")


@lru_cache(maxsize=1)
def _stop_orders() -> dict[str, list[tuple[str | None, tuple[str, ...]]]]:
    """노선마다 역 순서(capital-metro.json — 길찾기와 같은 자료): [(방향 표지 또는 None, 역 이름 키 차례)]. 급행 패턴은 뺀다."""
    out: dict[str, list[tuple[str | None, tuple[str, ...]]]] = {}
    try:
        metro = journey_data.read(journey_data.METRO)
    except (OSError, ValueError):
        return out
    nodes = cast("list[dict[str, Any]]", metro.get("nodes") or [])
    lines = cast("dict[str, list[dict[str, Any]]]", metro.get("lines") or {})
    names = {node["id"]: station_key(node["name"]) for node in nodes}
    for line, patterns in lines.items():
        for pattern in patterns:
            if "급행" in str(pattern.get("name") or ""):
                continue
            label = _DIRECTION_LABEL.search(str(pattern.get("name") or ""))
            stops = tuple(names.get(stop, "") for stop in pattern.get("stops", []))
            out.setdefault(line, []).append((label.group(1) if label else None, stops))
    return out


def stations_away(train: Row, target: str) -> int | None:
    """위치 피드 열차가 target 역(이름 키)까지 몇 정거장 전인가(1 ~ FILL_MAX_AWAY) — 확실하지 않으면 None.

    같은 역이 두 번 없는 패턴은 앞뒤 두 방향 다 보고 행선이 target 이후에 있는 쪽만 믿는다(9호선 패턴 표지 <하행> 은 위치 피드
    하행과 반대라 표지를 안 본다). 같은 역이 두 번 있는 패턴(2호선 순환)은 표지가 열차 방향과 같을 때 그 차례로만 센다. 표지도
    없는 왕복 패턴(6호선 응암 순환)은 방향을 못 가려 안 쓴다. 패턴마다 답이 다르면(갈래) None. 2026-12-02 운영 위치 4번(40초
    간격 · 1~9호선) 움직인 열차 688번을 이 규칙으로 세 보니 반대쪽 역을 앞이라고 한 적은 0번(6호선 · 2호선 지선 행선은 None)."""
    here, goal, aim = station_key(train["station"]), station_key(train["destination"]), station_key(target)
    if here in (goal, aim):
        return None
    found: set[int] = set()
    for label, stops in _stop_orders().get(train["line"], []):
        if len(set(stops)) == len(stops):
            orders = (stops, stops[::-1])
        elif label == train["direction"]:
            orders = (stops,)
        else:
            continue
        for order in orders:
            for index, name in enumerate(order):
                ahead = order[index + 1:index + 1 + FILL_MAX_AWAY]
                if name == here and aim in ahead:
                    away = ahead.index(aim) + 1
                    if goal in order[index + away:]:
                        found.add(away)
    return found.pop() if len(found) == 1 else None


def position_rows(key: str, line: str, direction: str, trains: list[Row], heading_like: Row) -> list[Row]:
    """빈 줄(key 역 · 노선 · 방향)에 넣을 위치 피드 열차 행 — 가까운 순 FILL_MAX_ROWS 대. 분은 만들지 않는다(eta 0 · 메시지
    「[N]번째 전역 (지금 역)」 · 1정거장 전은 「전역 진입 · 도착 · 출발」 — 8호선 원자료와 같은 꼴). 급행(안 서는 역이 있다) ·
    전역 출발(아직 지금 역 앞) 열차는 뺀다. heading 의 「…방면」 은 빠진 행에서 빌린다(그 줄의 방향 이름)."""
    _, _, toward = str(heading_like.get("heading") or "").partition("-")
    toward = toward.strip()
    near: list[tuple[int, Row]] = []
    for train in trains:
        if train["line"] != line or train["direction"] != direction or train["express"] or train["status"] not in _FILL_NEAR:
            continue
        away = stations_away(train, key)
        if away is not None:
            near.append((away, train))
    near.sort(key=lambda item: item[0])
    rows: list[Row] = []
    for away, train in near[:FILL_MAX_ROWS]:
        message = f"전역 {train['status']}" if away == 1 else f"[{away}]번째 전역 ({train['station']})"
        rows.append({
            "line": line, "direction": direction,
            "heading": f"{train['destination']}행 - {toward}" if toward else f"{train['destination']}행",
            "destination": train["destination"], "trainNo": train["trainNo"], "eta": 0, "message": message,
            "where": train["station"], "code": _FILL_NEAR[train["status"]] if away == 1 else "99",
            "express": False, "last": train["last"], "receivedAt": train["receivedAt"], "source": "position",
        })
    return rows


def fresh_arrivals(stations: dict[str, list[Row]], memory: dict[ArrivalKey, Row], held: dict[HoldKey, Row],
                   wall: datetime, roster: dict[str, set[str]] | None = None,
                   positions: dict[str, list[Row]] | None = None) -> dict[str, list[Row]]:
    """역 도착 줄에서 이미 왔어야 할 열차를 말하는 행을 뺀다(지도 위치 · station_probe 는 원본 그대로).

    다가오는 행(전역 · "N분 후")이 같은 내용(code · eta · 지금 역 — 메시지 글자는 안 본다)으로 처음 보인 때부터 eta + OVERDUE_SECONDS 넘게
    그대로면 뺀다 — 지금은 같은 노선의 가장 새 recptnDt. wall 은 서버 시계(KST, tz 없음).
    - recptnDt 가 서버 시계보다 뒤면 서버 시계로 줄여 쓴다: 2026-12-02 8호선 별내 「별내 출발」 8312 · 8166 이 recptnDt
      23:57:38 을 낮 내내 들고 와(15시에 8시간 45분 뒤) 8호선의 '지금'이 밤이 돼 다가오는 행이 다 빠지고, 그 값이 기억 정리의
      기준이 돼 받을 때마다 기억을 다 지워 7호선 유령 7141 이 끝내 안 걸렸다. 기억 정리는 서버 시계로 센다.
    - 2026-12-02 7호선 먹골 하행 7141 「4분 후 (공릉)」: 서울 구간 7111~7151 이 eta · 메시지 그대로 recptnDt 만 받을 때마다
      새로 찍혀(12:52~13:47 넘게) 줄이 recptnDt 부터 eta 를 세니 「4분 후」가 줄지 않았다. 그 번호들은 위치 피드에 없었고
      실제로는 7203 · 7205 · 7207 이 먹골을 지났다. 같은 recptnDt 묶음에 진짜 열차(인천 구간 7179~)도 섞여 와 묶음으로는 못 가른다.
    - 하계 7209 「3분 후 (노원)」 recptnDt 13:11:12 가 13:20 넘어서도 남아 「곧 도착」으로 보였다(7209 는 먹골에 있었다).
    같은 날 3 · 5 · 7호선 전 역과 종착역들을 44번 받아 보니 위 유령 번호와 이 규칙에 걸린 1호선 0612(종로3가 「전역 도착」 —
    위치 피드도 종각 13:36 에 멈춤) · 7호선 7215(하계, 7209 와 같은 꼴)를 빼면 eta 를 넘겨 그대로 남은 것은 가장 길어야
    163초(9호선 9607 — 중앙보훈병원에서 서 있었다). 역에 서 있는 행(0 · 1 · 2)은 종착역에서 10~19분 그대로인 게 정상이라
    (여주 · 대화 · 하남검단산 · 마천) 보지 않는다.
    - 낡은 행이 빠져 그 역 · 노선 · 방향 줄이 비면 직전에 걸러지지 않은 행(held)을 받은 그대로 HOLD_REAL_SECONDS 동안 대신 낸다.
      2026-12-02 고친 뒤 먹골 7호선은 유령 회차가 대부분(52번 받아 p2 30/30 · p3 18/22)이라 줄이 거의 늘 비었다 — 유령 회차와
      20초짜리 진짜 회차가 번갈아 온다. 시간표로 만든 행이 아니라 원자료 행 그대로다(사용자 결정 「직전 진짜 행 90초 유지」).
    - 메시지 글자는 같은 행 판정에 안 쓴다: 2026-12-02 유령 7141 이 「4분 후 (공릉)」→「4분 후 (공릉(서울산업대입구))」로 글자만
      바뀌어 처음 본 때를 다시 세 9분 더 보였다. 같은 날 16역 36회(4918행) 받아 보니 글자만 바뀐 것은 6번 모두 잠실 8호선
      code 1 · eta 0(역에 선 행)이고 다가오는 행(eta > 0)은 한 번도 없었다.
    - roster(노선 → 위치 피드 열차 번호, SubwayLiveService._ghost_roster)가 있는 노선은 번호가 거기 없는 행을 code 상관없이
      바로 뺀다 — eta + 5분을 기다리지 않는다(재시작 뒤 · 새 유령이 처음 나온 뒤 최대 15분 보이던 것). 2026-12-02 17:21~17:25
      7호선 위치 피드 12회에 유령 번호(70xx · 71xx)는 0, 군자 · 먹골 ±2정거장 열차는 늘 있었다(사용자 결정 (가): 거르기에만 —
      빈 줄을 위치로 채우지 않는다 — 아래로 바뀜). 받지 못했거나 모자란 노선은 roster 에 없다(위 규칙만).
    - positions(노선 → 위치 피드 열차, roster 와 같은 노선)가 있으면 낡은 행이 빠져 비고 들고 있던 직전 진짜 행도 없는 줄을
      위치 피드 열차의 「[N]번째 전역 (지금 역)」 행으로 채운다(position_rows · 사용자 결정 2026-12-02 안 A — 분 추정 없음 ·
      source "position"). 2026-12-02 군자 · 먹골 7호선은 유령을 거른 뒤 받기의 72% 가 빈 줄이었다."""
    rosters = roster or {}
    def stamp_of(row: Row) -> datetime | None:
        stamp = _kst(str(row.get("receivedAt") or ""))
        return min(stamp, wall) if stamp else None

    newest: dict[str, datetime] = {}
    for rows in stations.values():
        for row in rows:
            stamp = stamp_of(row)
            if stamp and (row["line"] not in newest or stamp > newest[row["line"]]):
                newest[row["line"]] = stamp

    def content_of(row: Row) -> tuple[Any, ...]:
        """같은 행인지 가르는 내용 — 메시지 글자는 빼고 code · eta · 지금 역만(글자만 바뀐 유령이 처음 본 때를 다시 세지 않게)."""
        return (row["code"], row["eta"], row["where"])

    def stale(key: str, row: Row) -> bool:
        """지금 기억 · 지금 노선 시각으로 낡은 행인가(기억은 바꾸지 않는다 — 들고 있던 행을 다시 볼 때도 쓴다)."""
        on_line = rosters.get(row["line"])
        if on_line is not None and row["trainNo"] not in on_line:
            return True   # 그 노선 위치 피드에 없는 열차
        stamp = stamp_of(row)
        if stamp is None:
            return False
        seen = memory.get((key, row["line"], row["trainNo"], row["direction"]))
        content = content_of(row)
        since: datetime = seen["since"] if seen and seen["content"] == content else stamp
        eta = row["eta"]
        return (row["code"] in _COMING_CODES and isinstance(eta, int) and eta > 0
                and (newest[row["line"]] - since).total_seconds() > eta + OVERDUE_SECONDS)

    def overdue(key: str, row: Row) -> bool:
        stamp = stamp_of(row)
        if stamp is None:
            return False
        slot: ArrivalKey = (key, row["line"], row["trainNo"], row["direction"])
        content = content_of(row)
        seen = memory.get(slot)
        since: datetime = seen["since"] if seen and seen["content"] == content else stamp
        memory[slot] = {"content": content, "since": since, "at": wall}
        return stale(key, row)

    out: dict[str, list[Row]] = {}
    for key, rows in stations.items():
        kept: list[Row] = []
        dropped: dict[tuple[str, str], Row] = {}   # 이번에 낡은 행이 빠진 (노선, 방향) → 빠진 행 하나(방면 이름을 빌린다)
        for row in rows:
            if overdue(key, row):
                dropped[(row["line"], row["direction"])] = row
            else:
                kept.append(row)
        live: dict[tuple[str, str], list[Row]] = defaultdict(list)
        for row in kept:
            live[(row["line"], row["direction"])].append(row)
        for (line, direction), group_rows in live.items():
            held[(key, line, direction)] = {"at": wall, "rows": group_rows}
        # 낡은 행만 와서 줄이 빈 (노선, 방향)은 직전 진짜 행을 받은 그대로 잠깐 들고 있는다(recptnDt 도 그대로라 화면이 거기서 센다)
        for line, direction in dropped.keys() - live.keys():
            last = held.get((key, line, direction))
            back: list[Row] = []
            if last and (wall - last["at"]).total_seconds() <= HOLD_REAL_SECONDS:
                # 들 때 아직 안 낡았던 유령 행이 그새 낡았으면(이번에 빠진 바로 그 행 등) 되살리지 않는다
                back = [row for row in last["rows"] if not stale(key, row)]
            if not back and line in (positions or {}):
                back = position_rows(key, line, direction, (positions or {})[line], dropped[(line, direction)])
            kept.extend(back)
        if kept:
            out[key] = kept
    # 오래 안 보인 행의 기억은 버린다(서버 시계로 — 바깥 recptnDt 는 엉뚱하게 뒤일 수 있다)
    for slot in [s for s, seen in memory.items() if (wall - seen["at"]).total_seconds() > ARRIVAL_KEEP_SECONDS]:
        del memory[slot]
    for spot in [s for s, last in held.items() if (wall - last["at"]).total_seconds() > HOLD_REAL_SECONDS]:
        del held[spot]
    return out


class SubwayLiveService:
    """실시간 지하철: 전 노선 한 번 받기(ALL) 캐시 · 노선별 위치 덧씌우기 · 하루 호출 수. 옛 subway_live_proxy 의 전역 상태 주인."""

    def __init__(self, config: SubwayConfig | None = None, *, source: SeoulSubwaySource | None = None):
        self.config = config or SubwayConfig.from_env()
        self.source = source or SeoulSubwaySource(self.config.api_key)
        self.quota_file = SubwayQuotaFile(self.config.quota_file)
        self.lock = threading.Lock()
        self.line_cache: dict[str, tuple[float, Row]] = {}
        self.all_cache: tuple[float, dict[str, Any]] | None = None
        self.quota_day = ""
        self.quota_used = 0
        # 하루 호출 수 · 저장 파일의 주인. 바깥을 부르는 곳이 여럿(지도 요청 · 위치 덧씌우기 · burst · 돌아가며 읽기 · 역 확인)이고
        # 서로 다른 잠금이거나 잠금 없이 부른다 — 세기 · 저장만 이것으로 한 줄로 세운다(바깥 부르기는 잠그지 않는다)
        self.quota_lock = threading.Lock()
        self.refresh_lock = threading.Lock()   # 길찾기의 배경 새로 받기(all_lines_now)는 한 번에 하나
        self.next_trips: set[tuple[str, str]] = set()   # normalize_arrivals: overlay_positions 가 빼는 다음 운행
        self.idle: set[tuple[str, str]] = set()   # not running yet (normalize_arrivals); kept off position-feed lines
        self.last_seen: dict[TrainKey, Row] = {}   # stabilize 의 기억
        self.arrival_seen: dict[ArrivalKey, Row] = {}   # fresh_arrivals 의 기억(역 도착 줄 행마다 그 내용이 처음 보인 때)
        self.arrival_held: dict[HoldKey, Row] = {}   # fresh_arrivals 의 직전 진짜 행(역 · 노선 · 방향마다)
        self.forward_lock = threading.Lock()
        self.forward_seen: dict[TrainKey, Row] = {}   # forward_only 의 기억(두 피드를 섞은 뒤)
        self.position_lock = threading.Lock()
        self.record_lock = threading.Lock()   # 위치 기록 파일 쓰기(save_positions)는 한 번에 하나
        self.position_cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}
        self.position_used: dict[str, Any] = {"day": "", "calls": 0}
        self.position_seen: dict[str, float] = {}   # line -> last time a request asked for it (lines being watched now)
        # 이상 감지(/api/health): 전 노선 받기의 마지막 성공 · 이어진 실패의 시작, 노선별 위치 피드 대수 대 전 역 도착 대수
        self.all_ok_at: float | None = None
        self.all_error_since: float | None = None
        self.position_checks: dict[str, list[tuple[float, int, int]]] = {}   # line -> [(받은 때, 위치 대수, 도착 대수)] 최근 1시간

    # ---- 하루 호출 수 ----------------------------------------------------------------------

    def load_quota(self) -> None:
        """켤 때 한 번: 오늘 쓴 호출 수를 파일에서 이어 받는다."""
        try:
            saved = self.quota_file.read()
            if saved.get("day") == kst_today():
                self.quota_day, self.quota_used = saved["day"], int(saved.get("used", 0))
                self.position_used.update(day=saved["day"], calls=int(saved.get("position", 0)))   # survives restarts
        except (OSError, ValueError, TypeError, KeyError):
            pass

    def _save_quota(self) -> None:
        self.quota_file.write(self.quota_day, self.quota_used, self.position_used["calls"])

    def _count_call(self) -> None:
        with self.quota_lock:
            day = kst_today()
            if day != self.quota_day:
                self.quota_day, self.quota_used = day, 0
            if self.config.api_key != "sample" and self.quota_used >= self.config.daily_limit:
                raise RuntimeError("일일 안전 호출 한도에 도달했습니다.")

    def _used_call(self) -> None:
        """바깥 응답을 받은 뒤 한 번 세고 저장한다. 같은 .tmp 파일을 두 스레드가 동시에 쓰고 바꿔 끼우면
        한쪽이 FileNotFoundError 로 실패해(받기는 성공했는데 실패로 처리) 잠금 안에서 한 번에 하나씩."""
        with self.quota_lock:
            self.quota_used += 1
            self._save_quota()

    def quota_view(self) -> dict[str, Any]:
        return {"used": self.quota_used, "limit": self.config.daily_limit, "day": self.quota_day}

    def calls_left(self) -> int:
        return self.config.daily_limit - self.quota_used

    def quiet(self, now: datetime | None = None) -> bool:
        """열차가 안 다니는 시각(SUBWAY_LIVE_QUIET_HOURS)이면 바깥을 부르지 않는다."""
        quiet_hours = self.config.quiet_hours
        if not quiet_hours:
            return False
        try:
            start, end = ((int(x[:2]) * 60 + int(x[3:5])) for x in quiet_hours.split("-"))
        except ValueError:
            return False
        t = now or datetime.now(KST)
        m = t.hour * 60 + t.minute
        return start <= m < end if start <= end else m >= start or m < end

    # ---- 전 노선(ALL) ------------------------------------------------------------------------

    def _fetch_all(self) -> Row:
        try:
            self._count_call()
            payload = self.source.fetch_all()
            self._used_call()
            check_error(payload)
        except Exception:
            self.all_error_since = self.all_error_since or time.time()
            raise
        self.all_ok_at, self.all_error_since = time.time(), None
        fetched_at = datetime.now(timezone.utc).isoformat()
        lines, self.next_trips, self.idle = normalize_arrivals(payload)
        stations = index_arrivals(payload)
        roster, positions = self._ghost_roster(lines)
        # stations: 지도 역 도착 줄(낡은 행을 뺀 것) · rawStations: 원본 그대로(station_probe 가 역 하나 자료와 나란히 남긴다)
        return {"fetchedAt": fetched_at, "lines": stabilize(lines, self.last_seen),
                "stations": fresh_arrivals(stations, self.arrival_seen, self.arrival_held, datetime.now(KST).replace(tzinfo=None),
                                           roster, positions),
                "rawStations": stations}

    def _ghost_roster(self, lines: dict[str, list[Row]]) -> tuple[dict[str, set[str]], dict[str, list[Row]]]:
        """ghost_lines 노선마다 위치 피드의 열차 번호(fresh_arrivals 가 거기 없는 도착 행을 바로 뺀다)와 그 열차들(빈 줄 채우기).

        위치가 position_seconds 보다 오래됐으면 한 번 새로 읽는다(probe_position — 위치 피드 예산 · 하루 한도 안에서만, 지도 위치
        캐시에도 들어간다). 못 읽었거나 2 × position_seconds 보다 오래됐거나 비었거나 모자라면(전 역 도착의 3분의 1도 안 됨 —
        overlay_positions 와 같은 기준) 그 노선은 넣지 않는다 — 위치가 없다고 진짜 행까지 빼지 않게. 출발 전에 미리 나오는
        다음 운행(next_trips)과 아직 안 다니는 열차(idle)는 위치 피드에 그 번호로 없을 수 있어 같이 넣는다."""
        roster: dict[str, set[str]] = {}
        positions: dict[str, list[Row]] = {}
        due = [line for line in self.config.ghost_lines
               if (c := self.position_cache.get(line)) is None or time.time() - c[0] >= self.config.position_seconds]
        if len(due) > 1:
            # 1~9호선을 하나씩 읽으면 ALL 응답(self.lock 을 쥔 채)이 노선 수만큼 늦는다 — 같이 읽어 가장 느린 한 번만큼만
            with ThreadPoolExecutor(max_workers=len(due)) as pool:
                list(pool.map(self.probe_position, due))
        elif due:
            self.probe_position(due[0])
        for line in self.config.ghost_lines:
            cached = self.position_cache.get(line)
            if cached is None or time.time() - cached[0] > 2 * self.config.position_seconds:
                continue
            on_line = [t for t in cached[1] if t["line"] == line]
            numbers = {t["trainNo"] for t in on_line}
            listed = len(lines.get(line, []))
            if not numbers or (listed >= POSITION_PARTIAL_MIN and len(numbers) * 3 < listed):
                continue
            roster[line] = numbers | {no for known, no in self.next_trips | self.idle if known == line}
            positions[line] = on_line
        return roster, positions

    def snapshot_arrivals(self, name: str) -> Row:
        """Arrivals at one station from the cached all-lines call (fetching it if the cache is cold)."""
        with self.lock:
            now = time.time()
            if self.all_cache is None or now - self.all_cache[0] >= self.config.cache_seconds:
                try:
                    self.all_cache = (now, self._fetch_all())
                except (OSError, ValueError, RuntimeError, urllib.error.URLError) as exc:
                    if self.all_cache is None:
                        return {"ok": False, "error": str(exc)}
            data = self.all_cache[1]
            rows = data.get("stations", {}).get(station_key(name), [])
            return {"ok": True, "fetchedAt": data["fetchedAt"], "station": name, "arrivals": rows}

    def _all_interval(self, now: datetime | None = None) -> float:
        """Seconds between all-lines calls: CACHE_SECONDS, stretched when the calls left today (less
        PACE_RESERVE for bursts and the position overlay) would not last until midnight at that rate —
        1000 a day at 60 s runs out in the evening (2026-09-30: gone at 16:53)."""
        t = now or datetime.now(KST)
        to_midnight = (t.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1) - t).total_seconds()
        left = self.config.daily_limit - self.quota_used - PACE_RESERVE
        return max(self.config.cache_seconds, min(MAX_PACE_SECONDS, to_midnight / max(1, left)))

    def snapshot_all(self, lines: list[str]) -> Row | None:
        """Serve any set of lines from one cached all-lines call; None → caller falls back per line."""
        selected = [line for line in dict.fromkeys(lines) if line in set(LINE_NAMES.values())]
        cache_seconds, limit = self.config.cache_seconds, self.config.daily_limit
        with self.lock:
            now, warnings, quiet = time.time(), cast("list[str]", []), self.quiet()
            if quiet and self.all_cache is None:
                return {"ok": True, "mode": "all", "quiet": True, "fetchedAt": datetime.now(timezone.utc).isoformat(), "trainCount": 0, "cacheSeconds": cache_seconds,
                        "quota": self.quota_view(), "lines": selected, "warnings": [], "trains": []}
            if not quiet and (self.all_cache is None or now - self.all_cache[0] >= self._all_interval()):
                try:
                    self.all_cache = (now, self._fetch_all())
                except (OSError, ValueError, RuntimeError, urllib.error.URLError) as exc:
                    if self.all_cache is None:
                        if self.quota_used >= limit:   # not an outage: say so instead of a 503
                            return {"ok": True, "mode": "all", "quotaExhausted": True, "fetchedAt": datetime.now(timezone.utc).isoformat(), "trainCount": 0,
                                    "cacheSeconds": cache_seconds, "quota": self.quota_view(), "lines": selected, "warnings": [str(exc)], "trains": []}
                        return None
                    warnings.append(f"전체 노선: 이전 자료 표시 중 ({exc})")
            quota_out = self.quota_used >= limit
            data = cast("tuple[float, Row]", self.all_cache)[1]   # 위에서 받았거나 이미 있었다(못 받고 없으면 위에서 돌아갔다)
            trains = [t for line in selected for t in data["lines"].get(line, [])]
            return {"ok": True, "mode": "all", "quiet": quiet, "quotaExhausted": quota_out, "fetchedAt": data["fetchedAt"], "trainCount": len(trains), "cacheSeconds": round(self._all_interval()),
                    "quota": self.quota_view(), "lines": selected, "warnings": warnings, "trains": trains}

    def all_lines(self) -> Row:
        """길찾기용: 모든 노선의 지금 열차(캐시가 지났으면 한 번 새로 받는다). 받은 적 없으면 빈 dict."""
        self.snapshot_all(list(LINE_NAMES.values()))   # refreshes the shared cache if due (one upstream call at most)
        return self.all_cache[1]["lines"] if self.all_cache else {}

    def all_lines_now(self) -> Row:
        """길찾기용(기다리지 않음): 들고 있는 모든 노선 열차를 바로 주고, 캐시가 지났으면 새로 받기는 배경 스레드에서(한 번에 하나).
        받은 적이 없으면 한 번 기다려 받는다(all_lines 와 같다 — 켠 직후)."""
        cached = self.all_cache
        if cached is None:
            return self.all_lines()
        due = time.time() - cached[0] >= self._all_interval() and not self.quiet()
        if due and self.refresh_lock.acquire(blocking=False):
            def refresh() -> None:
                try:
                    self.all_lines()   # 못 받으면 snapshot_all 이 이전 자료를 그대로 둔다
                finally:
                    self.refresh_lock.release()
            threading.Thread(target=refresh, daemon=True).start()
        return cached[1]["lines"]

    # ---- 노선별 위치 ------------------------------------------------------------------------

    def fetch_line(self, line: str) -> Row:
        """한 노선의 위치 피드 한 번(하루 호출 수에 센다; 한도면 RuntimeError). burst 도 이것을 부른다."""
        self._count_call()
        payload = self.source.fetch_line(line)
        self._used_call()
        error = check_error(payload)
        trains = normalize_positions(payload, line)
        return {
            "ok": True,
            "mode": "sample" if self.config.api_key == "sample" else "live",
            "fetchedAt": datetime.now(timezone.utc).isoformat(),
            "sourceTotal": int(error.get("total") or len(payload.get("realtimePositionList") or [])),
            "recordsReceived": len(payload.get("realtimePositionList") or []),
            "trainCount": len(trains),
            "cacheSeconds": self.config.cache_seconds,
            "quota": self.quota_view(),
            "trains": trains,
        }

    def fetch_station(self, name: str) -> list[Row]:
        """한 역의 도착 행 한 번(하루 호출 수에 센다; 한도면 RuntimeError) — index_arrivals 와 같은 모양으로."""
        self._count_call()
        payload = self.source.fetch_station(name)
        self._used_call()
        check_error(payload)
        return index_arrivals(payload).get(station_key(name), [])

    def cached_station(self, name: str) -> tuple[str, list[Row]] | None:
        """지금 들고 있는 전 역(ALL) 자료에서 그 역의 행(받은 때, 행들). 바깥을 부르지 않는다."""
        with self.lock:
            if self.all_cache is None:
                return None
            data = self.all_cache[1]
            return data["fetchedAt"], data.get("rawStations", {}).get(station_key(name), [])

    def save_station_probe(self, record: Row) -> None:
        record_station_probe(record, self.config.station_probe_dir)

    def save_positions(self, data: Row) -> None:
        """event-stamped records: build_live_timing.py learns rush-hour pace from them.
        한 번에 하나씩(_ghost_roster 가 여러 노선을 같이 읽는다 — 같은 날 파일에 두 스레드가 섞어 쓰면 줄이 끊긴다)."""
        with self.record_lock:
            record_positions(data, self.config.burst_dir)

    def _position_ttl(self, line: str, ttl: float, now: float) -> float:
        """`ttl`, stretched when the budget left would not last until midnight with every line watched
        in the last 2 minutes read at that pace (like _all_interval): with many people spread over many
        lines the overlay slows down instead of running out in the afternoon and stopping for the day."""
        self.position_seen[line] = now
        active = sum(1 for t in self.position_seen.values() if now - t < 120)
        t = datetime.now(KST)
        to_midnight = (t.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1) - t).total_seconds()
        left = self.config.position_budget - self.position_used["calls"]
        return max(ttl, min(MAX_PACE_SECONDS, to_midnight * active / max(1, left)))

    def _position_hours(self, now: datetime | None = None) -> bool:
        position_hours = self.config.position_hours
        if not position_hours:
            return True
        t = now or datetime.now(KST)
        m = t.hour * 60 + t.minute
        for span in position_hours.split(","):
            try:
                a, b = ((int(x[:2]) * 60 + int(x[3:5])) for x in span.strip().split("-"))
            except ValueError:
                continue
            if a <= m < b:
                return True
        return False

    def _positions(self, line: str, ttl: float) -> list[Row] | None:
        """The line's trains from the position feed, at most `ttl` seconds old; None when unavailable."""
        with self.position_lock:
            now, cached = time.time(), self.position_cache.get(line)
            if self.position_used["day"] != kst_today():
                self.position_used.update(day=kst_today(), calls=0)
            ttl = self._position_ttl(line, ttl, now)
            if cached and now - cached[0] < ttl:
                return cached[1]
            if (self.quiet() or not self._position_hours() or self.config.daily_limit - self.quota_used < self.config.position_reserve
                    or self.position_used["calls"] >= self.config.position_budget):
                return cached[1] if cached and now - cached[0] < ttl * 4 else None
            self.position_used["calls"] += 1
            try:
                data = self.fetch_line(line)   # saves the quota file, position count included
            except (OSError, ValueError, RuntimeError, urllib.error.URLError):
                return cached[1] if cached and now - cached[0] < ttl * 4 else None
            self.save_positions(data)
            trains = data["trains"]
            self.position_cache[line] = (now, trains)
            return trains

    def overlay_positions(self, body: Row, lines: list[str], focus: str, watch: bool = True) -> Row:
        """Replace the all-stations records of trains on the chosen lines with position-feed ones.

        Position overlay — off by default (SUBWAY_LIVE_POSITION_LINES=0); until the key's daily quota is
        lifted it runs for one line in commuting hours only (SUBWAY_LIVE_POSITION_HOURS, _BUDGET).
        The per-line position feed is ahead of the all-stations one at 3 of 4 moments, mostly by one
        station; the all-stations feed caught up after a median 38 s at 60 s polling (2·5·6·7·9호선,
        3,158 moments, 2026-09-28–29). With it on, the first N lines a request names (the map sends
        them most-visible first) and the line of a train being followed (focus=) are read from it too.
        watch=False(학습 기록기 sample_live_positions 의 watch=0): 보는 사람이 아니다 — 위치 피드를 부르지도, 보는 노선으로
        세지도 않고(그 몫은 사람이 보는 노선과 돌아가며 읽기 probe_position 에) 이미 읽어 둔 것만 덧씌운다."""
        position_lines = self.config.position_lines
        names = set(LINE_NAMES.values())
        picks = [focus] if focus in names else []
        picks += [l for l in lines[:position_lines] if l not in picks]
        if not watch:
            picks = []
        if not position_lines or not (picks or self.position_cache):
            return body
        trains = list(body.get("trains") or [])
        at = {(t["line"], t["trainNo"]): i for i, t in enumerate(trains)}
        used, partial = cast("list[str]", []), cast("list[str]", [])
        # also the other requested lines whose position feed was read lately for someone else (no call):
        # a line dropping out of the first POSITION_LINES as the map moves no longer flips back to the
        # all-stations roster, ghosts and all (6308 at 봉화산 showing and going, 2026-09-30)
        now = time.time()
        recent = {l: c[1] for l in lines if l not in picks and (c := self.position_cache.get(l)) and now - c[0] < 2 * self.config.position_seconds}
        for line in picks + list(recent):
            pos = recent[line] if line in recent else self._positions(line, self.config.focus_seconds if line == focus else self.config.position_seconds)
            if pos is None:
                continue
            # 위치 피드가 노선 일부만 줄 때가 있다(7호선 2026-10-12 출근 시간: 위치 3대 · 전 역 도착 51대, 평소 위치 약 30대).
            # 그대로 명단으로 쓰면 전 역 도착에만 있는 열차가 다 빠진다 — 전 역 도착의 3분의 1도 안 되면 그 노선은 위치 피드를 쓰지 않는다
            listed = sum(1 for t in trains if t["line"] == line)
            if (c := self.position_cache.get(line)) and c[1] is pos:
                self.note_position(line, c[0], len(pos), listed)
            if listed >= POSITION_PARTIAL_MIN and len(pos) * 3 < listed:
                partial.append(line)
                continue
            used.append(line)
            for p in pos:
                i = at.get((p["line"], p["trainNo"]))
                if i is not None:
                    # direction and destination as the all-stations feed names them: 9호선's updnLine
                    # is the other way round in the position feed, and trains turning at a terminus
                    # disagree for a while (2호선: 30 of 511)
                    old = trains[i]
                    trains[i] = {**p, "direction": old.get("direction") or p["direction"],
                                 "destination": old.get("destination") or p["destination"], "source": "position",
                                 # still standing at the terminus it starts from (normalize_arrivals)
                                 **({"departsAt": old["departsAt"]} if old.get("departsAt") and p["station"] == old["station"] else {})}
                elif (p["line"], p["trainNo"]) in self.next_trips:
                    continue   # a next trip listed before it starts (normalize_arrivals)
                else:
                    flip = {"상행": "하행", "하행": "상행"} if line == "9호선" else {}
                    trains.append({**p, "direction": flip.get(p["direction"], p["direction"]), "source": "position"})
        # On a line read from the position feed, that feed is the roster: a train only the all-stations
        # feed has is a next trip listed early (6308 "봉화산 도착" while not on the line, 2026-09-30), or
        # one that ended its run at a terminus (5175 하남검단산, 3362 대화) — not a train on the line.
        # Nor is one that feed has as not running yet (idle: 6312).
        trains = [t for t in trains if t["line"] not in used or (t.get("source") == "position" and (t["line"], t["trainNo"]) not in self.idle)]
        return {**body, "trains": trains, "trainCount": len(trains), "positionLines": used,
                **({"positionPartial": partial} if partial else {}),
                "positionBudget": {"used": self.position_used["calls"], "limit": self.config.position_budget}}

    def note_position(self, line: str, at: float, count: int, listed: int) -> None:
        """위치 피드 한 번의 대수와 그때 전 역 도착의 대수(같은 받기는 한 번만, 1시간치만 둔다)."""
        rows = self.position_checks.setdefault(line, [])
        if rows and rows[-1][0] == at:
            return
        rows.append((at, count, listed))
        while rows and rows[0][0] < at - 3600:
            rows.pop(0)

    def last_position_read(self, line: str) -> float:
        rows, cached = self.position_checks.get(line), self.position_cache.get(line)
        return max(rows[-1][0] if rows else 0.0, cached[0] if cached else 0.0)

    def probe_interval(self, every: float, now: datetime | None = None) -> float:
        """돌아가며 읽기(probe_loop)의 간격: every 초, 위치 피드 예산의 남은 몫 가운데 PROBE_SHARE 만으로 자정까지 가게 늘인다
        (나머지는 사람이 보는 노선 몫 — 오전에 다 쓰지 않게, 2026-10-16 덕배)."""
        t = now or datetime.now(KST)
        to_midnight = (t.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1) - t).total_seconds()
        left = self.config.position_budget - self.position_used["calls"]
        return max(every, min(MAX_PACE_SECONDS, to_midnight / max(1, left * PROBE_SHARE)))

    def probe_position(self, line: str) -> bool:
        """돌아가며 읽는 위치 피드 한 번(jobs/health probe_loop): 위치 피드 예산 · 하루 한도 안에서만. 이상 감지(note_position)와
        학습 기록에 쓰고, 지도의 위치 캐시에도 넣는다 — 그 노선을 보는 사람이 곧 오면 같은 자료를 받는다(따로 부르지 않음)."""
        with self.position_lock:
            if self.position_used["day"] != kst_today():
                self.position_used.update(day=kst_today(), calls=0)
            if (self.quiet() or self.position_used["calls"] >= self.config.position_budget
                    or self.calls_left() < self.config.position_reserve + PROBE_RESERVE):
                return False
            self.position_used["calls"] += 1
        listed = len(self.all_cache[1]["lines"].get(line, [])) if self.all_cache else 0
        try:
            data = self.fetch_line(line)
        except (OSError, ValueError, RuntimeError, urllib.error.URLError):
            return False
        self.save_positions(data)
        now = time.time()
        self.note_position(line, now, len(data["trains"]), listed)
        with self.position_lock:
            cached = self.position_cache.get(line)
            if not cached or cached[0] < now:
                self.position_cache[line] = (now, data["trains"])
        return True

    # ---- 지도가 묻는 것 ----------------------------------------------------------------------

    def snapshot(self, lines: list[str], focused: bool = False, focus: str = "", watch: bool = True) -> Row:
        """지도의 /live: 보이는 노선들의 열차. ok=False 면 보여 줄 것이 없다(routes 가 503 으로)."""
        if self.config.source_mode == "all" and lines:
            body = self.snapshot_all(lines)
            if body:
                if body.get("quiet"):
                    return body
                body = self.overlay_positions(body, lines, focus, watch)
                with self.forward_lock:
                    return {**body, "trains": forward_only(body["trains"], self.forward_seen)}
        now = time.time()
        selected = [line for line in dict.fromkeys(lines) if line in set(LINE_NAMES.values())][:5]
        if not selected:
            return {"ok": True, "mode": "viewport", "fetchedAt": datetime.now(timezone.utc).isoformat(), "trainCount": 0, "cacheSeconds": self.config.cache_seconds, "quota": self.quota_view(), "lines": [], "trains": []}
        with self.lock:
            # Keep a continuously open viewport within roughly 960 upstream calls/day:
            # one line refreshes every 90s, two every 180s, ... five every 450s.
            ttl = self.config.focused_cache_seconds if focused and len(selected) == 1 else self.config.cache_seconds * len(selected)
            warnings, trains, fetched = cast("list[str]", []), cast("list[Row]", []), cast("list[Row]", [])
            for line in selected:
                cached = self.line_cache.get(line)
                if cached is None or now - cached[0] >= ttl:
                    try:
                        cached = (now, self.fetch_line(line))
                        self.line_cache[line] = cached
                    except (OSError, ValueError, RuntimeError, urllib.error.URLError) as exc:
                        if cached is None:
                            warnings.append(f"{line}: {exc}")
                            continue
                        warnings.append(f"{line}: 이전 자료 표시 중")
                fetched.append(cached[1])
                trains.extend(cached[1]["trains"])
            if not fetched and warnings:
                return {"ok": False, "error": " / ".join(warnings), "trains": []}
            return {"ok": True, "mode": "viewport", "fetchedAt": datetime.now(timezone.utc).isoformat(), "trainCount": len(trains), "cacheSeconds": ttl, "quota": self.quota_view(), "lines": selected, "warnings": warnings, "trains": trains}
