"""걷기 끝점을 붙일 길 고르기(_snaps · _snap_pair · _walk_ways — 2026-12-02).

재현 근거(운영 osrm-foot · 2026-12-02): 목적지 「아차산 입구」(37.554398, 127.097127)를 OSRM 이 3.1 m 옆 산길(OSM 925869094)의
막다른 시작 노드에 붙인다. 그 산길은 13.5 m 옆 영화사로와 안 이어져 아차산역(127.0897, 37.5516)에서 서울둘레길로 돌아 1838 m
(영화사로 점까지는 872 m). 가짜 OSRM 이 그 숫자(nearest 후보 · 표 초)를 그대로 흉내 낸다.
"""

from __future__ import annotations

import unittest
from unittest.mock import patch

from server.services import journey_graph as graph

START = (37.5516, 127.0897)                 # 아차산역 근처
DEST = (37.554398, 127.097127)              # 아차산 입구(카카오)
TRAIL = (37.554422, 127.097109)             # 산길 막다른 끝 — 3.1 m
ROAD = (37.554299, 127.097038)              # 영화사로 — 13.5 m
TRAIL_2 = (37.554498, 127.097239)           # 같은 산길 다음 마디 — 14.9 m
FAR = (37.5547, 127.0975)                   # 가장 가까운 것보다 20 m 넘게 먼 길 — 후보 아님
SECONDS = {TRAIL: 1323.7, ROAD: 628.2, TRAIL_2: 1330.0, FAR: 100.0}   # START 에서 걷는 초(운영 값 · FAR 는 일부러 빠르게)


def key(lat: float, lng: float) -> tuple[float, float]:
    return (round(lat, 6), round(lng, 6))


class _Osrm:
    """nearest: DEST 둘레 후보(가까운 차례) · START 는 길 위 한 점뿐. table · route: START → 후보 초(거리 = 초 × 1.4)."""

    def __init__(self, near=None):
        self.near = near if near is not None else [(TRAIL, 3.1), (ROAD, 13.5), (TRAIL_2, 14.9), (FAR, 40.0)]
        self.routes = []
        self.queries = []

    def nearest(self, p, number):
        rows = self.near if key(*p) == key(*DEST) else [(START, 0.5)]
        return {"waypoints": [{"location": [q[1], q[0]], "distance": m} for q, m in rows[:number]]}

    def _sec(self, coord: str) -> float | None:
        lng, lat = (float(v) for v in coord.split(","))
        here = key(lat, lng)
        return next((s for q, s in SECONDS.items() if key(*q) == here), 1323.7 if here == key(*DEST) else None)

    def table(self, coords, query):
        self.queries.append(query)
        parts = dict(part.split("=") for part in query.split("&"))
        sources = [int(i) for i in parts["sources"].split(";")]
        dests = [int(i) for i in parts["destinations"].split(";")]
        # START 쪽 · 후보 쪽 어느 쪽이 source 든 후보(START 아닌 점)의 초
        def cell(i: int, j: int) -> float | None:
            a, b = coords[i], coords[j]
            other = b if key(*reversed([float(v) for v in a.split(",")])) == key(*START) else a
            return self._sec(other)
        durations = [[cell(i, j) for j in dests] for i in sources]
        return {"durations": durations, "distances": [[None if s is None else s * 1.4 for s in row] for row in durations]}

    def route(self, a, b):
        self.routes.append((a, b))
        sec = self._sec(f"{b[1]:.6f},{b[0]:.6f}") or 0.0
        return {"geometry": {"coordinates": [[a[1], a[0]], [b[1], b[0]]]}, "duration": sec, "distance": sec * 1.4}


class SnapTest(unittest.TestCase):
    def test_candidates_are_within_twenty_metres_of_the_nearest(self):
        with patch.object(graph, "OSRM", _Osrm()):
            snaps = graph._snaps(DEST)
        self.assertEqual([key(lat, lng) for lat, lng, _ in snaps], [key(*TRAIL), key(*ROAD), key(*TRAIL_2)])   # FAR(40 m) 는 빠진다

    def test_one_candidate_or_no_nearest_keeps_the_point(self):
        with patch.object(graph, "OSRM", _Osrm(near=[(TRAIL, 3.1)])):
            self.assertEqual(graph._snaps(DEST), [])
        with patch.object(graph, "OSRM", _Osrm(near=[(TRAIL, 3.1), (TRAIL, 3.1)])):   # 같은 점 둘(두 마디가 만나는 노드)
            self.assertEqual(graph._snaps(DEST), [])
        broken = _Osrm()
        broken.nearest = lambda p, number: (_ for _ in ()).throw(OSError("down"))
        with patch.object(graph, "OSRM", broken):
            self.assertEqual(graph._snap_pair(START, DEST), (START, DEST))


class WalkPathSnapTest(unittest.TestCase):
    def test_dead_end_trail_is_not_where_the_walk_ends(self):
        # 고치기 전: OSRM.route(START, DEST) → 산길 끝에 붙어 1324 초 · 1853 m. 이제 영화사로 점으로 간다
        osrm = _Osrm()
        with patch.object(graph, "OSRM", osrm):
            path, seconds, metres, _, _ = graph.walk_path(START, DEST)
        self.assertEqual(key(*osrm.routes[0][1]), key(*ROAD))
        self.assertEqual(seconds, 628)
        self.assertEqual(path[-1], [DEST[1], DEST[0]])   # 끝은 여전히 목적지(영화사로 점 → 목적지 직선 이음)

    def test_a_closer_trail_wins_when_it_is_not_slower(self):
        # 후보 짝 비교는 걷는 초 + 끝점 → 후보 직선 초: 산길이 막다른 길이 아니면(초가 비슷하면) 가까운 산길 그대로
        osrm = _Osrm()
        with patch.object(graph, "OSRM", osrm), patch.dict(SECONDS, {TRAIL: 630.0}):
            graph.walk_path(START, DEST)
        self.assertEqual(key(*osrm.routes[0][1]), key(*TRAIL))


class WalkTableSnapTest(unittest.TestCase):
    def test_table_to_a_place_uses_the_best_candidate(self):
        node = ("bs", 0)
        osrm = _Osrm()
        with patch.object(graph, "OSRM", osrm), patch.object(graph, "BSTOPS", {0: ("아차산역", START[0], START[1])}):
            ways = graph._walk_ways(DEST, [node], reverse=True)   # 정류장(START) → 목적지
        self.assertEqual(ways[node][0][1][:2], (628, 879))   # 1324 초 산길 대신 영화사로(628 초 · 628.2 × 1.4 m)
        # 후보마다 표 하나(후보 여럿을 한 표에 넣으면 OSRM 이 10배 넘게 느리다) — 후보 쪽은 늘 0 하나
        self.assertEqual(sorted(osrm.queries), ["sources=1&destinations=0"] * 3)


if __name__ == "__main__":
    unittest.main()
