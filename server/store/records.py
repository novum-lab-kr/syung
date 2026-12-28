"""받은 실시간 자료를 학습용으로 날마다(KST) JSONL 에 덧붙인다. 쓰기 실패는 요청을 막지 않는다."""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any

from server.clock import KST, iso, kst_today

# 학습용으로 남기는 API 항목(차량 번호판 plainNo 는 남기지 않는다): 구간 순번 · 구간 안 거리 · 정류장 정차 · 측정 시각 등
RECORD_FIELDS = ("vehId", "sectOrd", "sectDist", "fullSectDist", "stopFlag", "dataTm", "sectionId", "lastStnId",
                 "nextStId", "nextStTm", "gpsX", "gpsY", "isrunyn", "islastyn", "busType", "isFullFlag", "congetion",
                 "rtDist", "stopId", "trnstnid")


def record_bus(items: list[dict[str, Any]], route_id: str, now: float, directory: Path | None) -> None:
    """Append one upstream answer to that KST day's file; a failed write never fails the request."""
    if not directory:
        return
    fetched = iso(now)
    rows = "".join(json.dumps({"routeId": route_id, "fetchedAt": fetched,
                               **{k: row[k] for k in RECORD_FIELDS if row.get(k) not in (None, "")}},
                              ensure_ascii=False, separators=(",", ":")) + "\n" for row in items)
    if not rows:
        return
    try:
        directory.mkdir(parents=True, exist_ok=True)
        with (directory / f"{datetime.fromtimestamp(now, KST):%Y%m%d}.jsonl").open("a", encoding="utf-8") as out:
            out.write(rows)
    except OSError:
        pass


def record_gyeonggi(items: list[dict[str, Any]], station: str, now: float, directory: Path) -> None:
    """경기 정류소 도착 한 번 = 그 KST 날 파일에 한 줄(차량 번호판은 남기지 않는다).
    buses 의 한 칸: [노선 id, 이 정류소의 순번, 차량 id, 몇 번째 전 정류소, 상태(0 교차로 통과 · 1 도착 · 2 출발), 남은 초].
    버스가 지난 마지막 정류소의 순번 = 이 정류소의 순번 − 몇 번째 전. 버스가 하나도 없어도 적는다(부른 때를 안다)."""
    buses = [[row.get("routeId"), row.get("staOrder"), row.get("vehId" + n), row.get("locationNo" + n),
              row.get("stateCd" + n), row.get("predictTimeSec" + n)]
             for row in items for n in ("1", "2") if row.get("vehId" + n) not in (None, "")]
    try:
        directory.mkdir(parents=True, exist_ok=True)
        with (directory / f"{datetime.fromtimestamp(now, KST):%Y%m%d}.jsonl").open("a", encoding="utf-8") as sink:
            sink.write(json.dumps({"stationId": station, "fetchedAt": iso(now), "buses": buses}, separators=(",", ":")) + "\n")
    except OSError:
        pass


def record_positions(data: dict[str, Any], directory: Path) -> None:
    """지하철 위치 피드 한 번(열차마다 한 줄, 받은 때 fetchedAt): build_live_timing.py 가 배운다."""
    try:
        directory.mkdir(parents=True, exist_ok=True)
        with (directory / f"{kst_today().replace('-', '')}.jsonl").open("a", encoding="utf-8") as sink:
            for t in data["trains"]:
                sink.write(json.dumps({**t, "fetchedAt": data["fetchedAt"]}, ensure_ascii=False) + "\n")
    except OSError:
        pass


def record_station_probe(record: dict[str, Any], directory: Path) -> None:
    """역 하나 도착 vs 전 역(ALL) 한 번(jobs/station_probe.py): 그 KST 날 파일에 한 줄."""
    try:
        directory.mkdir(parents=True, exist_ok=True)
        with (directory / f"{kst_today().replace('-', '')}.jsonl").open("a", encoding="utf-8") as sink:
            sink.write(json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n")
    except OSError:
        pass
