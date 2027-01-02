"""길찾기 버스 — 길 양쪽 정류장이 탐색 자료(KTDB)에서 한 점으로 합쳐진 곳은 그 방향 서울 정류장에서 내리고 걷는다(2026-11-30 사용자 결정 A).

재현 건: 시청 · 신용산 · 노량진 → 노들섬 행사 「2026 서울거리공연 구석구석라이브」(운영 /api/route 2026-11-30).
KTDB 노들섬 정류장은 하나이고 bus-stop-fix 가 동쪽(북쪽 가는 03341) OSM 정류장 자리 126.9590471, 37.5173764 에 옮겨 두었다 —
남쪽 가는 버스(번호는 03340 으로 바르게 나옴)도 버스 선이 다리 위에서 동쪽으로 꺾여 그 점에 닿고, 걷기가 거기서 시작했다.
좌표 · 번호는 그날 서울 자료(data/bus/stops.json) 값을 옮겼다. 탐색 자료 대신 가짜 자료로 본다.
"""

import unittest
from datetime import datetime
from unittest.mock import patch

from server.clock import KST
from server.services import journey_graph as graph
from tests.test_journey_seoul_stops import pattern
from tests.test_journey_via import StationViaSearchTest, _NoRouter

WHEN = datetime(2026, 11, 30, 8, 0, tzinfo=KST)
EVENT = (37.517750239012145, 126.95804229917225)   # 행사 자리(운영 /api/course/events)
MERGED = (37.5173764, 126.9590471)                 # KTDB 노들섬(bus-stop-fix 뒤) = 동쪽 정류장
WEST, EAST = (37.517515, 126.95861), (37.517364, 126.959038)   # 서울 03340(남쪽 가는 · 서쪽) · 03341(북쪽 가는 · 동쪽)
NORTH, SOUTH = (37.5350, 126.9680), (37.5000, 126.9480)        # 가짜 앞 · 뒤 정류장(걷기보다 버스가 빠르게 멀리)

KTDB_STOPS = [["한강대교북단", *NORTH], ["노들섬", *MERGED], ["한강대교남단", *SOUTH]]
KTDB_ROUTES = [["152", "trunk"]]
SEOUL_STOPS = {
    "900000001": {"id": "900000001", "arsId": "90001", "name": "한강대교북단", "lat": NORTH[0], "lng": NORTH[1]},
    "102000247": {"id": "102000247", "arsId": "03340", "name": "노들섬", "lat": WEST[0], "lng": WEST[1]},
    "900000002": {"id": "900000002", "arsId": "90002", "name": "한강대교남단", "lat": SOUTH[0], "lng": SOUTH[1]},
    "900000003": {"id": "900000003", "arsId": "90003", "name": "한강대교남단", "lat": SOUTH[0], "lng": SOUTH[1] + 0.0003},
    "102000248": {"id": "102000248", "arsId": "03341", "name": "노들섬", "lat": EAST[0], "lng": EAST[1]},
    "900000004": {"id": "900000004", "arsId": "90004", "name": "한강대교북단", "lat": NORTH[0], "lng": NORTH[1] + 0.0003},
}
# 한 노선이 남쪽으로 갔다가 북쪽으로 돌아온다(서울 노선 정류장 차례 그대로)
SEOUL_ROUTES = [{"id": "100100152", "name": "152", "stopIds": list(SEOUL_STOPS)}]


def _walk_m(a, b):
    """_NoRouter 일 때 walk_path 의 미터(직선 × 1.3)."""
    return round(graph._meters(a, b) * 1.3)


class MergedStopTest(unittest.TestCase):
    def setUp(self):
        stops = [list(stop) for stop in KTDB_STOPS]
        pats = [pattern(0, [0, 1, 2]), pattern(0, [2, 1, 0])]   # 남쪽 가는 · 북쪽 가는
        runs = graph.seoul_runs(pats, KTDB_ROUTES, stops, SEOUL_ROUTES, SEOUL_STOPS)

        def near_nodes(point):
            return [("bs", i) for i, stop in enumerate(stops) if graph._meters(point, (stop[1], stop[2])) <= graph.BUS_RADIUS_M]
        self.patches = [patch.object(graph, "OSRM", _NoRouter()), patch.object(graph, "BUS", True), patch.object(graph, "BSTOPS", stops),
                        patch.object(graph, "_back_kept", {}), patch.object(graph, "_least_kept", {}),
                        patch.object(graph, "BPATS", pats), patch.object(graph, "BROUTES", KTDB_ROUTES), patch.object(graph, "SEOUL", runs),
                        patch.object(graph, "SEOUL_AT", {sid: (row["lat"], row["lng"]) for sid, row in SEOUL_STOPS.items()}),
                        patch.object(graph, "BUS_AT", graph.bus_boardings(pats, KTDB_ROUTES, runs)), patch.object(graph, "BUS_WALK", [[], [], []]),
                        patch.object(graph, "BUS_SHAPES", {}), patch.object(graph, "_near_nodes", near_nodes),
                        patch.object(graph, "_stops_near", lambda point, radius: sorted(
                            (graph._meters(point, (s[1], s[2])), i) for i, s in enumerate(stops) if graph._meters(point, (s[1], s[2])) <= radius)),
                        patch.object(graph, "STATION_BUS", {}), patch.object(graph, "BUS_STATION", {})]
        for active in self.patches:
            active.start()
            self.addCleanup(active.stop)

    def bus_plan(self, origin, dest):
        plans = graph.plan(origin, dest, WHEN, {}, StationViaSearchTest.run_batch, 3)["plans"]
        return next(p for p in plans if any(leg["type"] == "bus" for leg in p["legs"]))

    def test_southbound_gets_off_at_the_west_stop_and_walks_from_there(self):
        legs = self.bus_plan(NORTH, EVENT)["legs"]
        bus, walk = legs[-2], legs[-1]
        self.assertEqual((bus["to"], bus["toArs"]), ("노들섬", "03340"))
        self.assertEqual(bus["path"][-1], [WEST[1], WEST[0]], "버스 선은 서쪽 정류장에서 끝난다(합친 동쪽 점이 아니라)")
        self.assertEqual(walk["path"][0], [WEST[1], WEST[0]], "걷기는 내린 정류장에서 시작")
        self.assertEqual(walk["metres"], _walk_m(WEST, EVENT), "걷기 미터도 그 정류장에서 잰 값")
        self.assertLess(walk["metres"], _walk_m(MERGED, EVENT))

    def test_arrival_moves_with_the_remeasured_last_walk(self):
        plan = self.bus_plan(NORTH, EVENT)
        bus, walk = plan["legs"][-2], plan["legs"][-1]
        arrive = datetime.strptime(f"2026-11-30 {plan['arrives']}", "%Y-%m-%d %H:%M").replace(tzinfo=KST).timestamp()
        bus_arrive = datetime.strptime(f"2026-11-30 {bus['arrives']}", "%Y-%m-%d %H:%M").replace(tzinfo=KST).timestamp()
        self.assertLessEqual(abs(arrive - (bus_arrive + walk["seconds"])), 60, "도착 = 버스 내린 때 + 다시 잰 걷기(분 단위)")

    def test_northbound_boards_at_the_east_stop(self):
        legs = self.bus_plan(EVENT, NORTH)["legs"]
        walk, bus = legs[0], legs[1]
        self.assertEqual((bus["from"], bus["fromArs"]), ("노들섬", "03341"))
        self.assertEqual(bus["path"][0], [EAST[1], EAST[0]])
        self.assertEqual(walk["path"][-1], [EAST[1], EAST[0]])
        self.assertEqual(walk["metres"], _walk_m(EVENT, EAST))

    def test_without_seoul_match_the_ktdb_point_stays(self):
        with patch.object(graph, "SEOUL", {}), patch.object(graph, "BUS_AT", graph.bus_boardings(graph.BPATS, KTDB_ROUTES)):
            legs = self.bus_plan(NORTH, EVENT)["legs"]
        self.assertEqual(legs[-2]["path"][-1], [MERGED[1], MERGED[0]], "맞추지 못한 노선은 예전 그대로")
        self.assertEqual(legs[-1]["path"][0], [MERGED[1], MERGED[0]])


class BusStopWalksRuleTest(unittest.TestCase):
    """_bus_stop_walks 의 시각 고치기: 마지막 걷기 → 도착, 앞 걷기 → 다음 탈것 기다림(첫 걷기는 떠날 때도), 놓치면 그대로."""
    T0 = 1000.0

    def rows(self, first_seconds=100, wait=50):
        bus = {"type": "bus", "path": [[126.95861, 37.517515], [126.9480, 37.5000]], "wait": wait, "_dep": 1200.0}
        return [{"legs": [{"type": "walk", "seconds": first_seconds, "metres": 120, "to": "노들섬", "point": MERGED}, bus],
                 "leave": 1100.0, "arrive": 2000.0}]

    def measure(self, seconds, rows):
        with patch.object(graph, "walk_path", lambda a, b: ([[a[1], a[0]], [b[1], b[0]]], seconds, 77, [0, 0], None)):
            return graph._bus_stop_walks(rows, EVENT, NORTH, self.T0)

    def test_shorter_first_walk_waits_longer_and_leaves_later(self):
        row = self.measure(60, self.rows())[0]
        walk, bus = row["legs"]
        self.assertEqual((walk["seconds"], walk["metres"], bus["wait"]), (60, 77, 90))
        self.assertEqual(row["leave"], 1200.0 - 60)

    def test_longer_first_walk_that_misses_the_bus_keeps_its_time(self):
        row = self.measure(200, self.rows(wait=50))[0]
        walk, bus = row["legs"]
        self.assertEqual((walk["seconds"], walk["metres"], bus["wait"]), (100, 120, 50))
        self.assertEqual(walk["_walk"][0][-1], [126.95861, 37.517515], "길 모양은 옮긴 정류장까지")

    def test_walk_next_to_an_unmoved_stop_is_left_alone(self):
        rows = self.rows()
        rows[0]["legs"][0]["point"] = WEST
        row = self.measure(1, rows)[0]
        self.assertEqual((row["legs"][0]["seconds"], row["legs"][0]["metres"]), (100, 120))   # 실제 길을 못 받은 답(길 위 구간 없음)


if __name__ == "__main__":
    unittest.main()
