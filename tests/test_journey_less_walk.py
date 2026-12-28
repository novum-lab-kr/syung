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
        self.assertEqual(ride["tags"], ["덜 걷는 길"])

    def test_one_way_carries_every_tag_it_earns(self):
        # 가장 빠른 길이 환승도 가장 적으면 이름표 둘 — 옛 tag 칸은 그 첫째 그대로
        plans = graph.plan(ORIGIN, DEST, NOW, LIVE, _run, 2)["plans"]
        fastest = next(p for p in plans if "가장 빠른 길" in p["tags"])   # 첫 줄은 도착이 비슷한 덜 걷는 길일 수 있다(_calm_first)
        self.assertEqual(fastest["tags"], ["가장 빠른 길", "환승 적은 길"])
        self.assertEqual(fastest["tag"], "가장 빠른 길")

    def test_fastest_rule_is_kept(self):
        # 가장 빠른 길은 그대로: 같은 열차면 환승 벌점(TIE_PENALTY)만큼 갈아타지 않는 길
        plans = graph.plan(ORIGIN, DEST, NOW, LIVE, _run, 2)["plans"]
        fastest = next(p for p in plans if "가장 빠른 길" in p["tags"])   # 첫 줄은 도착이 비슷한 덜 걷는 길일 수 있다(_calm_first)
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


def _row(arrive: float, walks: list[tuple[int, int]], line: str) -> dict[str, object]:
    """가짜 탐색 결과: 걷기(초, 미터)들 사이에 지하철 한 구간."""
    here = (37.5, 127.0)
    legs: list[dict[str, object]] = [{"type": "walk", "seconds": sec, "metres": metres, "exit": "", "label": "", "a": here, "b": here}
                                     for sec, metres in walks]
    legs.insert(1, {"type": "ride", "line": line, "from": "가", "to": "나", "_dep": arrive - 600, "_ban": [(line, 1), (line,)]})
    return {"legs": legs, "leave": arrive - 900, "arrive": arrive}


class LessWalkByMetresTest(unittest.TestCase):
    """덜 걷는 길은 걷는 미터 합으로 고른다 — 걷는 초에는 역 안 오르내리기가 들어 화면의 거리와 어긋났다
    (2026-12-03 운영 북촌 → 시청: 682 m 길이 502 m 길을 누르고 「덜 걷는 길」)."""

    def setUp(self):
        active = patch.object(graph, "walk_path", lambda a, b: ([], 0, 0, [], None))
        active.start()
        self.addCleanup(active.stop)

    def shaped(self, rows):
        return graph._shaped(rows, (37.5, 127.0), (37.6, 127.1), NOW)

    def test_fewer_metres_wins_over_fewer_seconds(self):
        t0 = NOW.timestamp()
        far_quick = _row(t0 + 1800, [(240, 400), (240, 282)], "1호선")   # 8분 · 682 m
        near_slow = _row(t0 + 1860, [(270, 251), (270, 251)], "2호선")   # 9분 · 502 m
        plans = self.shaped([far_quick, near_slow])
        self.assertEqual(plans[0]["tags"], ["가장 빠른 길", "환승 적은 길"])
        self.assertEqual(plans[1]["tags"], ["덜 걷는 길"])

    def test_all_three_tags_on_one_way(self):
        only = self.shaped([_row(NOW.timestamp() + 1800, [(60, 80), (60, 80)], "1호선")])[0]
        self.assertEqual(only["tags"], ["가장 빠른 길", "환승 적은 길", "덜 걷는 길"])
        self.assertEqual(only["tag"], "가장 빠른 길")

    def test_way_that_walks_fewer_metres_is_not_dominated(self):
        # 35분 넘게 늦고 환승 · 걷는 초가 나을 게 없어도 걷는 미터가 적으면 남긴다
        t0 = NOW.timestamp()
        quick = _row(t0 + 1800, [(240, 400), (240, 282)], "1호선")
        late = _row(t0 + 1800 + 36 * 60, [(270, 251), (270, 251)], "2호선")
        worse = _row(t0 + 1800 + 36 * 60, [(270, 400), (270, 300)], "3호선")
        self.assertEqual(graph._undominated([quick, late, worse]), [quick, late])


def _lat(metres: float) -> float:
    """기준점에서 북쪽으로 metres 떨어진 위도."""
    return 37.0 + metres / 111195


class BusLessWalkTest(unittest.TestCase):
    """버스 든 덜 걷는 탐색 · 걸어가기보다 늦은 덜 걷는 길 — 가짜 버스 자료(정류장 셋 · 노선 둘)로 실제 탐색을 돌린다.
    가 정류장은 출발지 옆(100 m), 나 정류장은 600 m 앞, 다 정류장은 목적지 옆. 10번은 나 → 다, 20번은 가 → 나 한 정거장."""
    T0 = NOW.hour * 3600 + NOW.minute * 60   # 그날 자정부터 초
    STOPS = [["가", _lat(100), 127.0], ["나", _lat(600), 127.0], ["다", _lat(3900), 127.0]]

    def world(self, pats):
        stops = self.STOPS
        for pat in pats:
            pat["starts"] = [trip[0] for trip in pat["d"]]
        routes = [["10", "trunk"], ["20", "branch"]]

        def stops_near(point, radius):
            return sorted((graph._meters(point, (stop[1], stop[2])), i) for i, stop in enumerate(stops)
                          if graph._meters(point, (stop[1], stop[2])) <= radius)
        patches = [patch.object(graph, "OSRM", _Osrm()), patch.object(graph, "BUS", True), patch.object(graph, "BSTOPS", stops),
                   patch.object(graph, "BSTOPS_RAW", {}), patch.object(graph, "_back_kept", {}), patch.object(graph, "_least_kept", {}),
                   patch.object(graph, "BPATS", pats), patch.object(graph, "BROUTES", routes),
                   patch.object(graph, "SEOUL", {}), patch.object(graph, "BUS_AT", graph.bus_boardings(pats, routes)),
                   patch.object(graph, "BUS_WALK", [[] for _ in stops]), patch.object(graph, "BUS_SHAPES", {}),
                   patch.object(graph, "_stops_near", stops_near),
                   patch.object(graph, "_near_nodes", lambda point: [("bs", i) for _m, i in stops_near(point, 700)]),
                   patch.object(graph, "STATION_BUS", {}), patch.object(graph, "BUS_STATION", {}), patch.object(graph, "EXIT_REF", {})]
        for active in patches:
            active.start()
            self.addCleanup(active.stop)

    @staticmethod
    def buses(plan):
        return [(leg["route"], leg["from"], leg["to"]) for leg in plan["legs"] if leg["type"] == "bus"]

    def test_short_bus_hop_shows_beside_the_long_walk(self):
        # 10번은 15분 뒤 한 대 — 나까지 걸어가도, 20번으로 한 정거장 타도 같은 10번을 타 도착이 같다(환승 벌점만큼 걷는 길이 이긴다)
        self.world([{"r": 0, "s": [1, 2], "t": [0, 600], "d": [[self.T0 + 900, 1.0]]},
                    {"r": 1, "s": [0, 1], "t": [0, 120], "d": [[self.T0 + at, 1.0] for at in range(0, 900, 60)]}])
        origin, dest = (37.0, 127.0), (_lat(3950), 127.0)
        hop = [("20", "가", "나"), ("10", "나", "다")]
        with patch.object(graph, "LESS_WALK_WEIGHT", 1.0):   # 덜 걷는 탐색이 없을 때: 걷는 길 하나뿐
            before = graph.plan(origin, dest, NOW, {}, _run, 2)["plans"]
        self.assertEqual([self.buses(p) for p in before if p["kind"] != "walk"], [[("10", "나", "다")]])
        plans = graph.plan(origin, dest, NOW, {}, _run, 2)["plans"]
        self.assertIn(hop, [self.buses(p) for p in plans])
        self.assertEqual(next(p for p in plans if self.buses(p) == hop)["tags"], ["덜 걷는 길"])
        self.assertEqual(next(p for p in plans if self.buses(p) != hop)["tags"], ["가장 빠른 길", "환승 적은 길"])

    def test_less_walk_searches_come_after_the_first_five(self):
        self.world([{"r": 0, "s": [1, 2], "t": [0, 600], "d": [[self.T0 + 900, 1.0]]}])
        asked = []

        def run(jobs, seconds):
            asked.extend((job[6], job[9]) for job in jobs)   # (탈것, 걷기 가중치)
            return [None for _ in jobs]
        graph.plan((37.0, 127.0), (_lat(3950), 127.0), NOW, {}, run, 4)
        both, bus = frozenset({"subway", "bus"}), frozenset({"bus"})
        self.assertEqual(asked[5:], [(both, graph.LESS_WALK_WEIGHT), (bus, graph.LESS_WALK_WEIGHT)])
        self.assertEqual([weight for _modes, weight in asked[:5]], [1.0, graph.LESS_WALK_WEIGHT, 1.0, 1.0, 1.0])

    def test_riding_later_than_walking_stays_when_it_walks_less(self):
        # 가까운 곳(직선 1 km): 걸어가면 18분, 버스는 15분 뒤에 떠나 더 늦게 닿는다 — 덜 걷는 길 하나는 남긴다
        self.world([{"r": 0, "s": [0, 1], "t": [0, 200], "d": [[self.T0 + 900, 1.0]]}])
        plans = graph.plan((_lat(40), 127.0), (_lat(660), 127.0), NOW, {}, _run, 2)["plans"]
        self.assertEqual([p["tags"] for p in plans], [["걸어가기"], ["덜 걷는 길"]])
        walk, ride = plans
        self.assertEqual(ride["tag"], "덜 걷는 길")
        self.assertEqual(self.buses(ride), [("10", "가", "나")])
        self.assertGreater(ride["minutes"], walk["minutes"])
        self.assertLess(sum(leg["metres"] for leg in ride["legs"] if leg["type"] == "walk"), walk["legs"][0]["metres"])

    def test_riding_later_than_walking_goes_when_it_walks_no_less(self):
        # 버스가 반대쪽으로만 가서 탈것 길이 걸어가기보다 더 걷는다 — 전처럼 걸어가기만
        self.world([{"r": 0, "s": [0, 1], "t": [0, 200], "d": [[self.T0 + 900, 1.0]]}])
        plans = graph.plan((_lat(350), 127.0), (_lat(250), 127.0), NOW, {}, _run, 2)["plans"]
        self.assertEqual([p["tags"] for p in plans], [["걸어가기"]])


if __name__ == "__main__":
    unittest.main()
