"""걷기 구간의 회전 목록(turns — 2026-12-18): 좌 · 우회전 자리 · 방향 · 거리 · 길 이름. 잔꺾임은 묶고 되돌아가기는 좌표로 가린다.

재현 근거(운영 OSRM, 2026-12-18): 강남 → 테헤란로 길은 사거리를 건너며 14.6 m · 11.1 m 꺾었다 되꺾는 것도 회전 둘씩으로 왔다."""

import unittest
from unittest.mock import patch

from server.services import journey_graph as graph
from server.services.walk_turns import step_marks, turns

LAT, LNG = 37.56, 126.97
M_LAT = 1 / 111320
M_LNG = 1 / (111320 * 0.79274)   # 1 m 경도(위도 37.56)


def pt(east, north):
    """기준점에서 동쪽 · 북쪽 m → [lng, lat]."""
    return [LNG + east * M_LNG, LAT + north * M_LAT]


def found(points, marks, start=""):
    """marks: [(점 번호, 들어서는 길 이름)] — 걷던 길은 앞 자리에서 들어선 길(첫 자리는 start)."""
    path = [pt(*p) for p in points]
    came = [start, *(name for _, name in marks)]
    return [(t["at"], t["dir"], t["metres"], t["name"]) for t in turns(path, [0, len(path) - 1], [(at, before, name) for before, (at, name) in zip(came, marks)])]


def osrm_route(lines):
    """[(길 이름, [점…])] → OSRM 경로 한 줄(steps=true 모양 — 이웃한 단계는 끝 점을 같이 쓰고 도착은 같은 점 둘)."""
    steps = [{"maneuver": {"type": "turn" if i else "depart"}, "name": name, "geometry": {"coordinates": [pt(*p) for p in points]}}
             for i, (name, points) in enumerate(lines)]
    last = lines[-1][1][-1]
    steps.append({"maneuver": {"type": "arrive"}, "name": lines[-1][0], "geometry": {"coordinates": [pt(*last), pt(*last)]}})
    coords = [pt(*lines[0][1][0])] + [pt(*p) for _, points in lines for p in points[1:]]
    return {"geometry": {"coordinates": coords}, "duration": 100.0, "distance": 120.0, "legs": [{"steps": steps}]}


class _Osrm:
    def __init__(self, route):
        self.answer = route

    def nearest(self, p, number):
        raise OSError("가짜 OSRM: nearest 없음")

    def route(self, a, b):
        return self.answer


class TurnsTest(unittest.TestCase):
    def test_right_then_left(self):
        self.assertEqual(found([(0, 0), (0, 70), (100, 70), (100, 150)], [(1, "명동8나길"), (2, "명동4길")]),
                         [(1, "right", 70, "명동8나길"), (2, "left", 100, "명동4길")])

    def test_crossing_jog_is_straight_on(self):
        # 강남: 15 m 꺾었다 되꺾음 → 안내 없음, 다음 회전의 거리는 처음부터
        self.assertEqual(found([(0, 0), (50, 0), (50, 15), (300, 15), (300, 100)], [(1, "강남대로"), (2, "테헤란로"), (3, "테헤란로13길")]),
                         [(3, "left", 315, "테헤란로13길")])

    def test_two_close_turns_the_same_way_are_one(self):
        self.assertEqual(found([(0, 0), (0, 100), (8, 108), (100, 108)], [(1, "가"), (2, "나")]), [(1, "right", 100, "나")])

    def test_turns_apart_are_not_swallowed_by_a_chain(self):
        # 15 m 씩 이어진 회전 셋: 한 묶음은 20 m 안까지만이라 마지막 왼쪽은 남는다
        self.assertEqual(found([(0, 0), (0, 100), (15, 100), (15, 115), (-100, 115)], [(1, "가"), (2, "나"), (3, "다")]),
                         [(3, "left", 130, "다")])

    def test_two_notices_never_come_within_the_jog_distance(self):
        # 15 m · 10 m 로 이어진 자리 셋은 한 묶음(20 m)을 넘는다 — 그래도 바로 붙은 안내 둘(거짓 되돌아가기 포함)로 나뉘지 않는다
        marks = [(1, "가"), (2, "나"), (3, "다")]
        for side, left in ((1, "left"), (-1, "right")):   # 좌우 거울
            with self.subTest(left=left):
                self.assertEqual(found([(0, 0), (0, 100), (15 * side, 100), (15 * side, 110), (15 * side, 250)], marks), [])
                self.assertEqual(found([(0, 0), (0, 100), (15 * side, 100), (15 * side, 110), (-100 * side, 110)], marks), [(1, left, 100, "다")])

    def test_bend_under_thirty_degrees_is_no_turn(self):
        self.assertEqual(found([(0, 0), (0, 100), (30, 200)], [(1, "가")]), [])

    def test_slight_turn(self):
        self.assertEqual(found([(0, 0), (0, 100), (70, 170)], [(1, "")]), [(1, "slight_right", 100, "")])

    def test_uturn_only_when_the_path_really_goes_back(self):
        # 명동 퇴계로: 서쪽으로 가다 길을 건너 동쪽으로 되돌아온다
        self.assertEqual(found([(0, 0), (-340, 0), (-340, 14), (-230, 14)], [(1, "퇴계로"), (2, "퇴계로")], "퇴계로"), [(1, "uturn", 340, "")])

    def test_turn_onto_the_same_road_has_no_name(self):
        # 홍대 양화로 → 양화로: 회전은 남기고 이름만 비운다. 다음 회전은 바로 앞 길(양화로)과 견준다
        self.assertEqual(found([(0, 0), (0, 70), (100, 70), (100, 150)], [(1, "양화로"), (2, "홍익로")], "양화로"),
                         [(1, "right", 70, ""), (2, "left", 100, "홍익로")])

    def test_grouped_turn_compares_the_road_before_and_after_the_group(self):
        path = [(0, 0), (0, 100), (8, 108), (100, 108)]
        self.assertEqual(found(path, [(1, "나"), (2, "가")], "가"), [(1, "right", 100, "")])     # 가 → 나 → 가
        self.assertEqual(found(path, [(1, "나"), (2, "나")], "가"), [(1, "right", 100, "나")])   # 가 → 나 → 나

    def test_connector_off_the_road_is_not_a_turn(self):
        path = [pt(*p) for p in [(0, 0), (0, 30), (100, 30), (100, 90), (120, 90)]]
        self.assertEqual([t["at"] for t in turns(path, [1, 3], [(1, "", "가"), (2, "가", "나"), (3, "나", "다")])], [2])


class WalkPathTurnsTest(unittest.TestCase):
    ROUTE = osrm_route([("퇴계로", [(0, 0), (0, 40), (0, 80)]), ("명동10길", [(0, 80), (200, 80)]), ("명동길", [(200, 80), (200, 180)])])

    def leg(self, route):
        a, b = pt(-5, 0), pt(204, 180)
        with patch.object(graph, "OSRM", _Osrm(route)):
            return graph.walk_leg((a[1], a[0]), (b[1], b[0]))

    def test_marks_skip_depart_and_arrive(self):
        self.assertEqual(step_marks(self.ROUTE), [(2, "퇴계로", "명동10길"), (3, "명동10길", "명동길")])

    def test_leg_carries_turns_on_its_own_path(self):
        leg = self.leg(self.ROUTE)
        self.assertEqual([(t["dir"], t["name"]) for t in leg["turns"]], [("right", "명동10길"), ("left", "명동길")])
        self.assertEqual([leg["path"][t["at"]] for t in leg["turns"]], [pt(0, 80), pt(200, 80)])

    def test_route_without_steps_keeps_the_path_and_has_no_turns(self):
        route = {k: v for k, v in self.ROUTE.items() if k != "legs"}
        leg = self.leg(route)
        self.assertNotIn("turns", leg)
        self.assertEqual({k: leg[k] for k in leg}, {k: v for k, v in self.leg(self.ROUTE).items() if k != "turns"})

    def test_plan_walk_legs_carry_turns(self):
        turn = {"at": 1, "dir": "left", "metres": 9, "name": ""}
        for value in ([turn], [], None):
            walk = {"type": "walk", "seconds": 60, "metres": 50, "exit": "", "to": "a", "point": (0.0, 0.0), "label": "x"}
            rows = [{"leave": 0.0, "arrive": 600.0, "legs": [walk]}]
            with self.subTest(value=value), patch.object(graph, "walk_path", lambda a, b, value=value: ([[0.0, 0.0], [1.0, 1.0]], 1, 1, [0, 1], value)):
                leg = graph._shaped(rows, (0.0, 0.0), (1.0, 1.0), graph.datetime(2026, 12, 18, 9, 0, tzinfo=graph.KST))[0]["legs"][0]
                self.assertEqual(leg.get("turns"), value)
                self.assertEqual("turns" in leg, value is not None)


if __name__ == "__main__":
    unittest.main()
