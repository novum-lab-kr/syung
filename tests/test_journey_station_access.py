"""출발 · 도착 역 걷기에도 땅 위 ↔ 승강장(STATION_ACCESS 90초)을 넣는다(2026-11-29 사용자 결정).

재현 건: 서울역 1번 출구 북쪽 약 55 m → 시청 근처(가짜 OSRM — 직선 × 1.3 · 1.2 m/s). 고치기 전에는
'서울역 1번 출구까지' 60초 · '시청역 3번 출구에서 목적지까지' 13초로 승강장 시간이 없었다(갈아타기 · 경유지 걷기에만 들었다).
2026-11-30: 탐색은 90초 그대로, 길을 정한 뒤 출발 · 도착 역 걷기는 그 노선 승강장 점 → 출구 거리로 바꾼다(_platform_exits · 아테나 결정 A).
"""

import unittest
from datetime import datetime
from unittest.mock import patch

from server.clock import KST
from server.services import journey_graph as graph
from server.services.walk_turns import path_metres

WHEN = datetime(2026, 11, 30, 10, 0, tzinfo=KST)
SEOUL = next(sid for sid, s in graph.STATIONS.items() if s["name"] == "서울")
EXIT_1 = next(p for p in graph._points(SEOUL) if p[2] == "1")
ORIGIN = (EXIT_1[0] + 0.0005, EXIT_1[1])   # 서울역 1번 출구 북쪽 약 55 m
DEST = (37.5660, 126.9770)                 # 시청 근처


class _Osrm:
    """OSRM 흉내: 표와 경로 모두 직선 × 1.3 을 1.2 m/s 로."""
    def nearest(self, p, number):   # 길 후보 비교(_snaps)는 안 본다 — 못 부른 것처럼(그때는 끝점을 그대로 넘긴다)
        raise OSError("가짜 OSRM: nearest 없음")

    def table(self, coords, query):
        here = tuple(map(float, coords[0].split(",")))[::-1]
        dist = [graph._meters(here, tuple(map(float, c.split(",")))[::-1]) * 1.3 for c in coords[1:]]
        dur = [m / 1.2 for m in dist]
        if query.startswith("sources=0"):
            return {"durations": [dur], "distances": [dist]}
        return {"durations": [[d] for d in dur], "distances": [[m] for m in dist]}

    def route(self, a, b):
        metres = graph._meters(a, b) * 1.3
        return {"geometry": {"coordinates": [[a[1], a[0]], [b[1], b[0]]]}, "duration": metres / 1.2, "distance": metres}


def _run(jobs, seconds):
    return [graph._search(*job) for job in jobs]


class WithAccessTest(unittest.TestCase):
    def test_adds_access_to_stations_only_and_keeps_metres(self):
        table = {("at", SEOUL): (60, 72, "1", 37.55, 126.97), ("bs", 3): (40, 50, "", 37.551, 126.971)}
        out = graph._with_access(table)
        self.assertEqual(out[("at", SEOUL)], (60 + graph.STATION_ACCESS, 72, "1", 37.55, 126.97))
        self.assertEqual(out[("bs", 3)], table[("bs", 3)], "정류장 걷기는 그대로")
        self.assertEqual(table[("at", SEOUL)][0], 60, "받은 표는 고치지 않는다")


class PlanStationAccessTest(unittest.TestCase):
    def setUp(self):
        for active in (patch.object(graph, "OSRM", _Osrm()), patch.object(graph, "BUS", False)):
            active.start()
            self.addCleanup(active.stop)

    def test_start_and_end_station_walks_carry_access(self):
        # 역 안 시간은 그 노선 승강장 점 → 출구(_platform_exits · 2026-11-30 아테나 결정 A) — 출구도 그 합으로 다시 고른다
        # (서울역은 1호선 승강장에 가까운 2번). 미터는 땅 위 그대로
        plan = graph.plan(ORIGIN, DEST, WHEN, {}, _run, 2)["plans"][0]
        first, last = plan["legs"][0], plan["legs"][-1]
        rides = [l for l in plan["legs"] if l["type"] == "ride"]
        seconds, walk = graph._repick(ORIGIN, graph._walk_ways(ORIGIN, [("at", SEOUL)])[("at", SEOUL)], rides[0]["line"], SEOUL)
        self.assertEqual(first["label"], f"서울역 {walk[2]}번 출구까지")
        self.assertEqual((first["seconds"], first["metres"]), (seconds, round(path_metres(first["path"]))))
        self.assertGreater(seconds, walk[0], "역 안 시간이 더해진다")
        end_sid = next(sid for sid, s in graph.STATIONS.items() if s["name"] == last["from"])
        ways = graph._walk_ways(DEST, [("at", end_sid)], reverse=True)[("at", end_sid)]
        seconds, walk = graph._repick(DEST, ways, rides[-1]["line"], end_sid)
        self.assertEqual((last["seconds"], last["metres"], last["exit"]), (seconds, round(path_metres(last["path"])), walk[2]))

    def test_arrival_and_leave_follow_the_longer_walks(self):
        plan = graph.plan(ORIGIN, DEST, WHEN, {}, _run, 2)["plans"][0]
        with patch.object(graph, "_with_access", lambda table: table):   # 고치기 전과 같은 표
            before = graph.plan(ORIGIN, DEST, WHEN, {}, _run, 2)["plans"][0]
        self.assertEqual(plan["kind"], before["kind"])
        self.assertGreater(plan["arrives"], before["arrives"], "도착 시각이 늦어진다")
        # 도착 걷기 90초는 그대로 늦고, 출발 걷기 90초는 다음 열차를 기다리는 데 섞인다 — 적어도 도착 쪽 1분 반은 늦다
        self.assertGreaterEqual(plan["minutes"] - before["minutes"], 1)


class SearchTablesTest(unittest.TestCase):
    """탐색에 넘기는 출발 · 도착 표(plan · plan_via): 역은 +90, 정류장은 그대로."""
    TABLE = {("at", SEOUL): (60, 72, "1", 37.55, 126.97), ("bs", 3): (40, 50, "", 37.551, 126.971)}

    def jobs_of(self, call):
        seen = []

        def run(jobs, seconds):
            seen.extend(jobs)
            return [None for _ in jobs]
        with patch.object(graph, "BUS", False), patch.object(graph, "_near_nodes", lambda point: []), \
                patch.object(graph, "_walk_ways", lambda point, nodes, reverse=False: {n: [(float(w[0]), w)] for n, w in self.TABLE.items()}), \
                patch.object(graph, "_via_nodes", lambda point: []), patch.object(graph, "SEARCH_SECONDS", 5.0):
            call(run)
        return seen

    def assert_access(self, table):
        self.assertEqual(table[("at", SEOUL)][0], 60 + graph.STATION_ACCESS)
        self.assertEqual(table[("bs", 3)][0], 40)

    def test_plan(self):
        jobs = self.jobs_of(lambda run: graph.plan(ORIGIN, DEST, WHEN, {}, run, 2))
        self.assertTrue(jobs)
        for job in jobs:
            self.assert_access(job[1])
            self.assert_access(job[2])

    def test_plan_via_to_and_from_a_via_point(self):
        via = (37.56, 126.975)
        jobs = self.jobs_of(lambda run: graph.plan_via(ORIGIN, via, DEST, WHEN, {}, run, 2))
        self.assertTrue(jobs)
        for job in jobs:   # 앞 구간(출발 → 경유지 좌표) · 뒤 구간(경유지 좌표 → 도착) 모두
            self.assert_access(job[1])
            self.assert_access(job[2])


if __name__ == "__main__":
    unittest.main()
