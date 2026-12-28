"""걸어가기는 결과에 늘 하나(2026-12-23 사용자 요청): 탈것이 훨씬 빨라도 넣고, 탈것 길은 그대로 두고, 실제 길을 못 받으면 뺀다.

재현 건(2026-12-23 운영): 서울역 → 시청(걸어서 20분)은 지하철이 9분이라 걸어가기가 빠졌고, 강남 → 역삼은 나왔다.
"""

import unittest
from datetime import datetime
from unittest.mock import patch

from server.clock import KST
from server.services import journey_graph as graph

WHEN = datetime(2026, 12, 23, 9, 0, tzinfo=KST)
T0 = WHEN.timestamp()
ORIGIN, VIA, DEST = (37.5547, 126.9707), (37.5600, 126.9740), (37.5657, 126.9769)
FAR = (37.4979, 127.0276)          # 직선 약 8km
TOO_FAR = (37.2660, 127.0001)      # 직선 약 32km


class _Osrm:
    """OSRM 흉내: 직선 × 1.3 을 1.2 m/s 로. broken 이면 경로를 못 준다."""
    def __init__(self, broken=False):
        self.broken = broken

    def nearest(self, p, number):
        raise OSError("가짜 OSRM: nearest 없음")

    def route(self, a, b):
        if self.broken:
            raise OSError("가짜 OSRM: route 없음")
        metres = graph._meters(a, b) * 1.3
        middle = [(a[1] + b[1]) / 2 + 0.001, (a[0] + b[0]) / 2]
        return {"geometry": {"coordinates": [[a[1], a[0]], middle, [b[1], b[0]]]}, "duration": metres / 1.2, "distance": metres}


def ride(line, arrive):
    leg = {"type": "ride", "line": line, "from": "가", "to": "나", "stations": [1, 2], "wait": 0, "_dep": arrive - 300, "_ban": [("line", line)], "seconds": 300}
    return {"legs": [leg], "leave": arrive - 300, "arrive": arrive}


class WalkAlwaysTest(unittest.TestCase):
    def plan(self, minutes, dest=DEST, via=None, broken=False, back=1):
        """탈것 길이 minutes 분 뒤에 닿는 것들뿐일 때의 결과(도착만 다른 가짜 길이라 나을 것 없는 길 빼기는 끈다 — 걸어가기 규칙만 본다). back: 경유지 뒤 구간 탈것이 걸리는 분(None 이면 없음)."""
        found = [ride(f"L{i}", T0 + m * 60) for i, m in enumerate(minutes)]
        with patch.object(graph, "OSRM", _Osrm(broken)), patch.object(graph, "_near_nodes", lambda point: []), \
                patch.object(graph, "_via_nodes", lambda point: []), \
                patch.object(graph, "_walk_ways", lambda point, nodes, reverse=False: {}), \
                patch.object(graph, "_walk_table", lambda point, nodes, reverse=False: {}), \
                patch.object(graph, "_platform_exits", lambda rows, *rest: rows), \
                patch.object(graph, "_undominated", lambda rows: rows), \
                patch.object(graph, "_gather", lambda *args: (found, 1)):
            if via is None:
                return graph.plan(ORIGIN, dest, WHEN, {}, lambda jobs, seconds: [None for _ in jobs], 2)
            return graph.plan_via(ORIGIN, via, dest, WHEN, {},
                                  lambda jobs, seconds: [back and ride("뒤", job[0].timestamp() + back * 60) for job in jobs], 2)

    @staticmethod
    def on_foot(result):
        return [p for p in result["plans"] if p["kind"] == "walk"]

    def test_walk_is_there_even_when_riding_is_much_faster(self):
        result = self.plan([5, 35])
        [walk] = self.on_foot(result)
        self.assertEqual((walk["tag"], walk["tags"]), ("걸어가기", ["걸어가기"]))
        self.assertGreater(walk["minutes"], 5 + 10)
        self.assertEqual(len(walk["legs"][0]["path"]), 3)
        # 걷기보다 늦은 탈것 길(35분)도 전처럼 남는다
        self.assertEqual([p["minutes"] for p in result["plans"] if p["kind"] != "walk"], [5, 35])

    def test_close_race_still_drops_later_rides(self):
        result = self.plan([20, 60])
        self.assertEqual(len(self.on_foot(result)), 1)
        self.assertNotIn(60, [p["minutes"] for p in result["plans"]])

    def test_walk_survives_a_full_list(self):
        result = self.plan(list(range(3, 3 + graph.MAX_PLANS + 3)))
        self.assertEqual(len(result["plans"]), graph.MAX_PLANS)
        self.assertEqual(len(self.on_foot(result)), 1)

    def test_no_walk_without_a_real_road(self):
        result = self.plan([5, 35], broken=True)
        self.assertEqual([p["minutes"] for p in result["plans"]], [5, 35])

    def test_far_walk_is_added_and_drops_no_ride(self):
        # 첫차 전 새벽처럼 걷기(약 2시간 20분)가 탈것보다 먼저 닿아도 먼 길에서는 탈것 길을 빼지 않는다
        result = self.plan([155, 165], dest=FAR)
        self.assertEqual(len(self.on_foot(result)), 1)
        self.assertEqual([p["minutes"] for p in result["plans"] if p["kind"] != "walk"], [155, 165])
        self.assertLess(self.on_foot(result)[0]["minutes"], 155)

    def test_limit_is_30km(self):
        self.assertLess(graph._meters(ORIGIN, (37.2859, 126.9707)), 30000)
        self.assertEqual(len(self.on_foot(self.plan([30], dest=(37.2859, 126.9707)))), 1)   # 약 29.9km
        self.assertEqual(self.on_foot(self.plan([30], dest=(37.2839, 126.9707))), [])        # 약 30.1km
        self.assertEqual(self.on_foot(self.plan([30], dest=TOO_FAR)), [])

    def test_far_walk_does_not_lead_rides_with_many_changes(self):
        hard = {"kind": "subway", "transfers": graph.MAX_EASY_TRANSFERS + 1}
        walk = {"kind": "walk", "transfers": 0}
        easy = {"kind": "subway", "transfers": 0}
        self.assertEqual(graph._easy_first([hard, walk]), [hard, walk])
        self.assertEqual(graph._easy_first([hard, easy, walk]), [easy, walk, hard])

    def test_via_far_legs(self):
        for via, dest, count in ((FAR, DEST, 1), (VIA, FAR, 1), (FAR, VIA, 1), (TOO_FAR, DEST, 0), (VIA, TOO_FAR, 0)):
            with self.subTest(via=via, dest=dest):
                result = self.plan([30], via=via, dest=dest, back=200)
                self.assertEqual(len(self.on_foot(result)), count)
                self.assertTrue(any(p["kind"] != "walk" for p in result["plans"]), "탈것 길은 그대로 남는다")
                self.assertEqual(self.on_foot(self.plan([30], via=via, dest=dest, broken=True)), [])

    def test_via_gets_one_walk_through_the_stop(self):
        result = self.plan([2], via=VIA)
        [walk] = self.on_foot(result)
        self.assertEqual(walk["tags"], ["걸어가기"])
        self.assertEqual([leg["label"] for leg in walk["legs"]], ["경유지까지 걸어서", "목적지까지 걸어서"])
        self.assertEqual(walk["legs"][0]["path"][-1], [VIA[1], VIA[0]])
        self.assertTrue(all(not key.startswith("_") for leg in walk["legs"] for key in leg))
        self.assertTrue(any(p["kind"] != "walk" for p in result["plans"]))

    def test_via_walk_is_not_doubled(self):
        self.assertEqual(len(self.on_foot(self.plan([], via=VIA))), 1)

    def test_via_no_walk_without_a_real_road(self):
        # 뒤 구간 탈것이 빠를 때 · 걷기보다 느릴 때 · 없을 때, 앞 구간 탈것이 있을 때 · 걷기보다 느릴 때 · 없을 때
        for minutes in ([2], [30], []):
            for back in (1, 30, None):
                with self.subTest(minutes=minutes, back=back):
                    result = self.plan(minutes, via=VIA, broken=True, back=back)
                    self.assertEqual(self.on_foot(result), [])
                    self.assertEqual(bool(result["plans"]), bool(minutes or back), "탈것이 든 길은 남는다")


if __name__ == "__main__":
    unittest.main()
