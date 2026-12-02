"""덜 걷는 길 탐색: 걸어서 먼 역까지 가는 길과 가까운 역에서 한 정거장 타고 가는 길이 같은 열차를 타면 둘 다 후보로 낸다.

재현 건(2026-11-29 18:2x 운영): 용두역 → 개봉역 — 지하철 길이 「신설동역 8번 출구까지 걸어서 1010m」 + 1호선 하나뿐이었다.
2호선 용두 → 신설동 한 정거장을 타도 신설동에서 같은 1호선 실시간 열차(18:52)를 타서 도착이 같고, 환승 벌점만큼 걷는 길이 이겼다.
1호선을 통째로 빼고 다시 찾으면(다른 후보 만들기) 개봉은 1호선 역뿐이라 길이 없어 후보도 늘지 않았다.
탐색 자료(지하철)는 git 에 있는 것을 그대로 쓴다. 걷기는 가짜 OSRM(직선 × 1.3 · 1.2 m/s), 실시간 열차는 운영 피드 모양대로 만든다.
"""

import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

from server.clock import KST
from server.services import journey_graph as graph

NOW = datetime(2026, 11, 29, 18, 25, tzinfo=KST)


def station(name: str) -> dict[str, object]:
    return next(s for s in graph.STATIONS.values() if s["name"] == name)


YONGDU, GAEBONG = station("용두"), station("개봉")
ORIGIN = (float(YONGDU["lat"]), float(YONGDU["lon"]))   # type: ignore[arg-type]
DEST = (float(GAEBONG["lat"]), float(GAEBONG["lon"]))   # type: ignore[arg-type]
# 운영 피드 그때 모양: 1호선 도봉 도착 · 인천행(하행) — 신설동을 18:52 쯤 떠난다
LIVE = {"1호선": [{"line": "1호선", "trainNo": "0123", "station": "도봉", "destination": "인천", "direction": "하행",
                   "status": "도착", "etaSeconds": None, "express": False, "last": False,
                   "receivedAt": (NOW - timedelta(seconds=10)).strftime("%Y-%m-%d %H:%M:%S")}]}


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
    return [graph._search_job(job) for job in jobs]


def rides(plan: dict[str, object]) -> list[tuple[str, str, str]]:
    return [(leg["line"], leg["from"], leg["to"]) for leg in plan["legs"] if leg["type"] == "ride"]   # type: ignore[index, union-attr]


class LessWalkTest(unittest.TestCase):
    def setUp(self):
        # 버스 자료 없음과 같게: BUS 만 끄면 탐색 줄만 바뀌고, 서버 클론처럼 git 밖 data/bus.json 이 있으면 정류장(_stops_near)과
        # 역 ↔ 정류장 갈아타기(STATION_BUS · BUS_STATION)가 살아 버스 길이 가장 빠른 길이 된다(2026-11-29 배포 시험 실패)
        for active in (patch.object(graph, "OSRM", _Osrm()), patch.object(graph, "BUS", False),
                       patch.object(graph, "_stops_near", lambda point, radius: []),
                       patch.object(graph, "STATION_BUS", {}), patch.object(graph, "BUS_STATION", {})):
            active.start()
            self.addCleanup(active.stop)

    def test_one_stop_ride_shows_beside_the_long_walk(self):
        result = graph.plan(ORIGIN, DEST, NOW, LIVE, _run, 2)
        plans = result["plans"]
        found = [rides(p) for p in plans]
        self.assertIn([("2호선", "용두", "신설동"), ("1호선", "신설동", "개봉")], found, "용두에서 한 정거장 타고 신설동에서 갈아타는 길")
        self.assertGreaterEqual(len(plans), 2)
        ride = next(p for p in plans if rides(p)[0][0] == "2호선")
        self.assertLess(ride["walkMinutes"], 5)
        self.assertEqual(ride["tag"], "덜 걷는 길")

    def test_fastest_rule_is_kept(self):
        # 가장 빠른 길은 그대로: 같은 열차면 환승 벌점(TIE_PENALTY)만큼 갈아타지 않는 길
        fastest = graph.plan(ORIGIN, DEST, NOW, LIVE, _run, 2)["plans"][0]
        self.assertEqual(fastest["tag"], "가장 빠른 길")
        self.assertEqual(fastest["transfers"], 0)

    def test_weight_only_moves_the_cost(self):
        # 걷기 가중치는 탐색 비용에만 — 결과의 시각 · 걷기 초는 실제 값 그대로
        start = graph._with_access(graph._walk_table(ORIGIN, graph._near_nodes(ORIGIN)))
        goal = graph._with_access(graph._walk_table(DEST, graph._near_nodes(DEST), reverse=True))
        plain = graph._search(NOW, start, {("at", sid): w for (kind, sid), w in goal.items() if kind == "at"}, LIVE,
                              graph.TIE_PENALTY, banned=frozenset({("2호선",)}), modes=frozenset({"subway"}), toward=DEST)
        heavy = graph._search(NOW, start, {("at", sid): w for (kind, sid), w in goal.items() if kind == "at"}, LIVE,
                              graph.TIE_PENALTY, banned=frozenset({("2호선",)}), modes=frozenset({"subway"}), toward=DEST,
                              walk_weight=graph.LESS_WALK_WEIGHT)
        assert plain and heavy
        for found in (plain, heavy):
            first = found["legs"][0]
            sid = next(s for s, n in graph.STATIONS.items() if n["name"] == first["to"])
            self.assertEqual(first["seconds"], start[("at", sid)][0], "걷기 초는 표 그대로")
        self.assertLessEqual(heavy["legs"][0]["seconds"], plain["legs"][0]["seconds"], "가중치를 주면 덜 걷는 역을 고른다")


if __name__ == "__main__":
    unittest.main()
