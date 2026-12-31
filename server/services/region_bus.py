"""서울 밖 버스 위치(지금은 경기). 받기 차례 · 하루 장부 · 오류 처리는 BusLiveService 를 그대로 쓰되 지역마다 한 벌씩 따로 둔다
(장부 파일 · 한도 · 잠금 · 쉬는 때) — 한 지역이 막혀도 다른 지역은 그대로 나온다.

서울과 다른 것 하나: 경기 위치 API 는 좌표를 주지 않는다. 버스마다 '지난 정류소의 순번'만 오니, 노선 파일의 그 정류소 자리에
버스를 놓고 precision "stop" 으로 알린다. 실제 버스는 그 자리와 다음 정류소(nextStopMeters 앞) 사이 어딘가에 있다.
버스별 측정 시각도 없어 receivedAt 은 null 이다(받은 때는 routes[id].fetchedAt).
순번과 정류소 id 가 노선 파일과 맞지 않는 줄은 내보내지 않고 routes[id].unmatchedCount 로 수만 알린다. 번호판은 내보내지도 적지도 않는다.
"""
from __future__ import annotations

import math
import re
import threading
from typing import TYPE_CHECKING, Any

from server.config import BusConfig
from server.errors import BusError
from server.services.bus import BusLiveService, number
from server.sources import gyeonggi_bus
from server.store.bus_catalog import read_region_route

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    from server.services.bus import Caller, Row
    from server.store.bus_quota import Lane

# 남은 좌석(remainSeatCnt)을 주는 노선유형: 직행좌석 · 좌석 · 광역급행 · 경기순환 · 준공영제직행좌석 · 직행좌석형농어촌 · 좌석형농어촌
# (data.go.kr 15080648 명세). 다른 유형은 주지 않는데도 0 이 온다(2026-12-29 실제 응답 유형 13) — 만석이 아니다
SEAT_ROUTE_TYPES = frozenset(("11", "12", "14", "16", "17", "21", "22"))

MOCK_GAP, MOCK_SECONDS = 12, 30   # 예시 버스: 정류소 12개마다 한 대, 30초마다 한 정류소씩


# 지도 요청이 새 응답을 기다리는 초. 경기는 대개 1초 안에 오지만 8번 중 2번은 20초가 넘어도 답이 없었다(2026-12-29).
# 넘으면 가진 위치로 먼저 답하고(같이 물은 다른 노선이 늦지 않게) 받기는 뒤에서 마저 한다 — 다음 요청이 그 결과를 쓴다
ANSWER_WAIT = 3.0


def meters(a: tuple[float, float], b: tuple[float, float]) -> float:
    """가까운 두 점(경도, 위도) 사이 거리(m)."""
    return math.hypot((b[0] - a[0]) * math.cos(math.radians((a[1] + b[1]) / 2)), b[1] - a[1]) * 111_195


def remaining_seats(row: Row) -> int | None:
    """남은 좌석 수. 0 은 만석, None 은 모름(-1 · 빠짐 · 이상한 값 · 좌석 수를 주지 않는 노선유형)."""
    seats = str(row.get("remainSeatCnt"))
    if str(row.get("routeTypeCd")) not in SEAT_ROUTE_TYPES or not re.fullmatch(r"[0-9]{1,9}", seats):
        return None
    return int(seats)


def stop_positions(items: list[Row], route: Row) -> tuple[list[Row], int]:
    """경기 위치 줄 → (버스, 노선 파일과 안 맞아 뺀 수). route 는 노선 파일(store/bus_catalog.read_region_route)."""
    rid: str = route["id"]
    path: list[tuple[float, float]] = route["path"]
    stops: list[Any] = route["stops"]
    buses: dict[str, Row] = {}
    unmatched = 0
    for row in items:
        vid = str(row.get("vehId") or "").strip()
        if not re.fullmatch(r"\d{1,20}", vid) or (row.get("routeId") and "g" + str(row["routeId"]) != rid):
            continue
        seq = number(row.get("stationSeq"))
        if (seq is None or not seq.is_integer() or not 1 <= seq <= len(stops)
                or str(row.get("stationId")) != stops[int(seq) - 1][1]):
            unmatched += 1
            continue
        at = stops[int(seq) - 1][0]
        ahead = path[at:stops[int(seq)][0] + 1] if seq < len(stops) else []
        buses[vid] = {"id": f"{rid}:{vid}", "vehicleId": vid, "routeId": rid,
                      "lng": path[at][0], "lat": path[at][1], "heading": None, "speedKph": None,
                      "stopSequence": int(seq), "atStop": str(row.get("stateCd")) == "1", "lastBus": False,
                      "receivedAt": None, "mock": False, "precision": "stop",
                      "nextStopMeters": round(sum(meters(a, b) for a, b in zip(ahead, ahead[1:]))) if ahead else None,
                      "remainingSeats": remaining_seats(row)}
    return sorted(buses.values(), key=lambda bus: bus["id"]), unmatched


class GyeonggiLiveService(BusLiveService):
    """경기 버스 위치. 노선 id 는 g + 경기 노선 id. 노선 목록만 들고 있고, 선 · 정류소는 물은 노선의 파일을 그때 읽는다."""
    def __init__(self, config: BusConfig | None = None, *, fetch: Callable[[str, BusConfig], list[Row]] | None = None,
                 clock: Callable[[], float] | None = None):
        super().__init__(config or BusConfig.gyeonggi_from_env(), fetch=fetch or gyeonggi_bus.fetch_positions, clock=clock)
        self.unmatched: dict[str, int] = {}   # 노선 → 마지막 응답에서 자리를 못 찾아 뺀 버스 수

    def _route(self, rid: str) -> Row:
        try:
            return read_region_route(self.config.routes_file.with_name(f"{rid}.json"))
        except (OSError, ValueError, KeyError, TypeError, IndexError):
            raise BusError("data_unavailable") from None

    def _observe(self, rid: str) -> list[Row]:
        route = self._route(rid)   # 못 읽으면 부르지 않는다(호출만 버린다)
        buses, self.unmatched[rid] = stop_positions(self.fetch(rid.removeprefix("g"), self.config), route)
        return buses

    def _refresh(self, rid: str, lane: Lane | None) -> None:
        asking = threading.Thread(target=super()._refresh, args=(rid, lane), daemon=True)
        asking.start()
        asking.join(ANSWER_WAIT)

    def snapshot(self, ids: list[str], focus: str, now: float, follow: str = "", caller: Caller = "person") -> Row:
        body = super().snapshot(ids, focus, now, follow, caller)
        for rid, status in body["routes"].items():
            if self.unmatched.get(rid):
                status["unmatchedCount"] = self.unmatched[rid]
        return body

    def _mock(self, rid: str, now: float) -> list[Row]:
        route = self._route(rid)
        stops: list[Any] = route["stops"]
        turn = int(now // MOCK_SECONDS)
        rows: list[Row] = [{"vehId": str(900_000_000 + k), "stationSeq": seq + 1, "stationId": stops[seq][1], "stateCd": 2}
                           for k in range(max(1, len(stops) // MOCK_GAP)) for seq in [(turn + k * MOCK_GAP) % len(stops)]]
        return [bus | {"id": f"mock:{bus['id']}", "mock": True} for bus in stop_positions(rows, route)[0]]
