"""걷기 구간의 총 거리(metres)와 회전까지의 거리(turns[].metres)는 같은 길로 잰다 — 회전이 총 거리보다 멀면 안 된다(2027-01-02).

재현 건(운영 /api/route): 강남역12번출구 → 삼성서초역삼세무서 정류장 갈아타기가 72 m · 60초인데 그린 길은 291 m · 회전 합 147 m.
무작위 60쌍의 걷기 900구간 가운데 74구간이 이랬다. 까닭은 셋 — 갈아타기는 직선 × 1.3 어림, OSRM distance 에는 길 밖 이음이 없음,
다시 재서 다음 차를 놓치면 옛 미터를 둠.
"""

import unittest
from unittest.mock import patch

from server.services import journey_graph as graph
from server.services.walk_turns import path_metres, turns
from tests.test_journey_walk_road import at, pt, walk


def told(found) -> int:
    return sum(turn["metres"] for turn in found)


class WalkPathMetresTest(unittest.TestCase):
    def test_connectors_to_the_road_count(self):
        """내 위치 → 길 50 m 이음이 회전 거리에는 들고 총 거리에는 빠졌다."""
        road_pts = [pt(0, 50), pt(30, 50), pt(30, 60)]   # OSRM distance 는 40 m
        path, _, metres, _, _ = walk(at(0, 0), at(30, 60), road_pts)
        self.assertEqual(metres, round(path_metres(path)))
        self.assertAlmostEqual(metres, 90, delta=1)

    def test_rounding_each_turn_does_not_pass_the_total(self):
        """30.5 m 마디 여럿 — 회전마다 따로 반올림하면 합이 총 거리를 넘는다."""
        path, east, north = [pt(0, 0)], 0.0, 0.0
        for i in range(8):
            east, north = (east + 30.6, north) if i % 2 else (east, north + 30.6)
            path.append(pt(east, north))
        found = turns(path, [0, len(path) - 1], [(i, "", "") for i in range(1, len(path) - 1)])
        self.assertEqual(len(found), 7)
        self.assertEqual(told(found), round(path_metres(path[:-1])))
        self.assertLessEqual(told(found), round(path_metres(path)))


class TransferMetresTest(unittest.TestCase):
    """갈아타며 걷기: 탐색은 직선으로 어림하고(_rough), 길을 정한 뒤 실제 길로 다시 잰다."""
    A, B = at(0, 0), at(55, 0)
    PATH = [pt(0, 0), pt(0, 120), pt(55, 120), pt(55, 0)]   # 건널목까지 돌아가는 295 m
    FOUND = [{"at": 1, "dir": "right", "metres": 120, "name": ""}, {"at": 2, "dir": "right", "metres": 55, "name": ""}]

    def rows(self, wait, rough=0, after="bus"):
        ride = {"type": "ride", "line": "2호선", "from": "가", "to": "나", "stations": [1, 2]}
        walk_leg = {"type": "walk", "seconds": 60 + rough, "metres": 72, "exit": "", "label": "x", "a": self.A, "b": self.B, "_rough": rough}
        return [{"legs": [ride, walk_leg, {"type": after, "wait": wait, "_dep": 1000.0}], "leave": 0.0, "arrive": 2000.0}]

    def measured(self, rows, seconds=210):
        answer = (self.PATH, seconds, round(path_metres(self.PATH)), [0, 3], self.FOUND)
        with patch.object(graph, "walk_path", lambda a, b: answer):
            row = graph._bus_stop_walks(rows, self.A, self.B, 0.0)[0]
        leg = row["legs"][1]
        self.assertGreaterEqual(leg["metres"], told(leg["_walk"][2]), "회전 거리가 구간 거리를 넘지 않는다")
        self.assertEqual(row["arrive"], 2000.0, "탈것 사이 걷기는 도착 시각을 안 바꾼다")
        return row

    def test_the_wait_pays_for_the_longer_walk(self):
        _, leg, bus = self.measured(self.rows(wait=400))["legs"]
        self.assertEqual((leg["metres"], leg["seconds"], bus["wait"]), (295, 210, 250))

    def test_station_access_stays_in_the_seconds(self):
        _, leg, bus = self.measured(self.rows(wait=400, rough=graph.STATION_ACCESS))["legs"]
        self.assertEqual((leg["seconds"], bus["wait"]), (210 + graph.STATION_ACCESS, 250))

    def test_a_walk_that_would_miss_the_bus_keeps_its_seconds_but_not_its_metres(self):
        _, leg, bus = self.measured(self.rows(wait=150))["legs"]
        self.assertEqual((leg["metres"], leg["seconds"], bus["wait"]), (295, 60, 150))

    def test_no_real_path_leaves_the_estimate(self):
        with patch.object(graph, "walk_path", lambda a, b: ([pt(0, 0), pt(55, 0)], 60, 72, [0, 0], None)):
            _, leg, bus = graph._bus_stop_walks(self.rows(wait=400), self.A, self.B, 0.0)[0]["legs"]
        self.assertEqual((leg["metres"], leg["seconds"], bus["wait"]), (72, 60, 400))


if __name__ == "__main__":
    unittest.main()
