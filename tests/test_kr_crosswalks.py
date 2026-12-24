"""횡단보도 타일 자료 만들기(pipeline/build_kr_crosswalks.py): 걷는 방향 정하기 · 지금 있는 것만 고르기 · 뺄 것 빼기 · 칸.

tippecanoe · ogr2ogr 는 부르지 않는다. 층 이름 crosswalk · 칸 dir · len · dep 은 웹이 읽는 계약이다(server/services/crosswalks.py 와 같게).
좌표는 EPSG:5186 평면 m(동쪽 x · 북쪽 y) — 서울시청 근처.
"""
import math
import sys
import unittest
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
import build_kr_crosswalks as build

from server.services import crosswalks as service

X, Y = 198_000.0, 551_000.0


def rect(width, height, x=X, y=Y):
    """가운데가 (x, y) 인 동서 width · 남북 height 면."""
    left, right, low, high = x - width / 2, x + width / 2, y - height / 2, y + height / 2
    return [(left, low), (right, low), (right, high), (left, high), (left, low)]


def lines(*items):
    found = build.Lines()
    for index, points in enumerate(items):
        found.add(index, [(X + x, Y + y) for x, y in points])
    return found


def row(number="1", view="002", form="001", level="001", x=X, y=Y, history="1"):
    return {"횡단보도관리번호": number, "표출구분 (공통)": view, "공사형태 (공통)": form, "고가 (공통)": level,
            "X좌표": str(x) if x else "", "Y좌표": str(y) if y else "", "이력ID": history}


EAST_WEST_ROAD = [(-40, 0), (40, 0)]


class ContractTest(unittest.TestCase):
    def test_layer_and_zoom_match_the_server(self):
        self.assertEqual(build.LAYER, service.LAYER)
        self.assertEqual((build.ZOOM, build.ZOOM), (service.MIN_ZOOM, service.MAX_ZOOM))

    def test_fields(self):
        """dir 은 걷는 축(진북 0 · 시계 방향 · 0~179), len 은 걷는 길이, dep 은 폭. 폭을 모르면 칸이 없다."""
        for angle, want in ((90, 0), (0, 90), (45, 45), (-90, 0)):
            props = build.crosswalk_feature(build.Box((X, Y), math.radians(angle), 12.34, 4))["properties"]
            self.assertLessEqual(min(abs(props["dir"] - want), 180 - abs(props["dir"] - want)), 1)
            self.assertEqual((props["len"], props["dep"]), (12.3, 4))
        self.assertNotIn("dep", build.crosswalk_feature(build.Box((X, Y), 0, 12))["properties"])

    def test_meters_and_degrees_are_inverse(self):
        lon, lat = build.to_lonlat((X, Y))
        self.assertTrue(126.9 < lon < 127.0 and 37.5 < lat < 37.6)
        self.assertLess(math.dist(build.to_meters(lon, lat), (X, Y)), 0.01)


class WalkingAxisTest(unittest.TestCase):
    def axis(self, ring, roads=(), walks=()):
        found, basis = build.walking_box(build.smallest_box(ring), lines(*roads), lines(*walks))
        return (build.crosswalk_feature(found)["properties"] if found else None), basis

    def test_road_wins_even_when_the_paint_is_wider_than_long(self):
        """좁은 길의 넓은 횡단보도: 짧은 변이 걷는 길이다."""
        props, basis = self.axis(rect(8, 5), roads=[EAST_WEST_ROAD])
        self.assertEqual((basis, props["len"], props["dep"]), ("road", 5, 8))
        self.assertTrue(props["dir"] in (0, 1, 179))

    def test_crossing_line_then_shape_then_nothing(self):
        self.assertEqual(self.axis(rect(6, 5), walks=[[(-5, 0), (5, 0)]])[1], "walk")
        self.assertEqual(self.axis(rect(12, 4))[1], "shape")
        self.assertEqual(self.axis(rect(6, 5)), (None, "걷는 방향을 확인 못 함"))

    def test_road_and_crossing_line_disagree(self):
        found, _ = self.axis(rect(4, 12), roads=[EAST_WEST_ROAD], walks=[[(-8, 0), (8, 0)]])
        self.assertIsNone(found)

    def test_long_face_is_not_turned_by_a_crossing_line_alone(self):
        """대각선 횡단보도의 긴 면을 반대편 대각선이 가로질러도 90° 뒤집지 않고 뺀다."""
        across = [(0, -10), (0, 10)]
        self.assertEqual(self.axis(rect(40, 8), walks=[across]), (None, "면 모양과 OSM 횡단선이 어긋남"))
        self.assertEqual(self.axis(rect(40, 8), roads=[across])[1], "road")

    def test_very_wide_face_needs_a_crossing_line(self):
        """폭이 길이의 3배 이상이면 찻길만으로는 옆길을 건너는 긴 횡단보도와 가를 수 없다."""
        wide = rect(30, 4)
        self.assertEqual(self.axis(wide, roads=[EAST_WEST_ROAD]), (None, "폭이 길이의 3배 이상인데 OSM 횡단선이 없음"))
        self.assertEqual(self.axis(wide, roads=[EAST_WEST_ROAD], walks=[[(0, -5), (0, 5)]])[1], "road")
        self.assertEqual(self.axis(rect(11, 4), roads=[EAST_WEST_ROAD])[1], "road")


class SeoulTest(unittest.TestCase):
    def pick(self, faces, rows, roads=(), parts=()):
        parts = [[(X + x, Y + y) for x, y in part] for part in parts]
        walks = build.Lines()
        for index, part in enumerate(parts):
            walks.add(index, part)
        done, left, put = build.Boxes(), Counter(), Counter()
        shown = build.shown_rows(rows, "횡단보도관리번호", "표출구분 (공통)")
        build.seoul_boxes(faces, shown, lines(*roads), walks, parts, done, left, put)
        return done.all, left

    def test_now_is_the_shown_row_not_the_biggest_history(self):
        rows = [row(history="5"), row(view="001", history="9")]
        self.assertEqual(len(self.pick({"1": rect(4, 12)}, rows)[0]), 1)

    def test_removed_hidden_and_elevated_are_left_out(self):
        for gone in (row(view="001"), row(form="003"), row(level="002"), row(level="003")):
            boxes, left = self.pick({"1": rect(4, 12)}, [gone], roads=[EAST_WEST_ROAD])
            self.assertEqual((boxes, sum(left.values())), ([], 1))

    def test_point_away_from_the_face_is_left_out(self):
        self.assertEqual(self.pick({"1": rect(4, 12)}, [row(x=X + 30)], roads=[EAST_WEST_ROAD])[0], [])

    def test_new_point_needs_one_clear_crossing_line(self):
        across = [(0, -6), (0, 6)]
        boxes, _ = self.pick({}, [row(x=X + 1)], parts=[across])
        self.assertEqual([(box.length, box.depth) for box in boxes], [(12, None)])
        self.assertEqual(self.pick({}, [row(x=X + 10)], parts=[across])[0], [])
        boxes, left = self.pick({}, [row()], parts=[[(-6, -6), (6, 6)], [(-6, 6), (6, -6)]])   # 대각선 둘
        self.assertEqual((boxes, left["서울 점 · 방향이 다른 OSM 선이 둘 이상"]), ([], 1))
        self.assertEqual(self.pick({}, [row(x=None)], parts=[across])[0], [])


class OsmTest(unittest.TestCase):
    def test_refused(self):
        for tags in ({"crossing": "unmarked"}, {"crossing:markings": "no"}, {"bridge": "yes"}, {"tunnel": "yes"}, {"indoor": "yes"}):
            self.assertTrue(build.refused(tags))
        self.assertEqual(build.refused({"crossing": "traffic_signals", "bridge": "no"}), "")
        self.assertEqual(build.tags_of('"footway"=>"crossing","crossing"=>"zebra"'), {"footway": "crossing", "crossing": "zebra"})

    def test_bent_line_is_split_and_straight_pieces_are_joined(self):
        self.assertEqual(len(build.straight_parts([(0, 0), (10, 0), (10, 10)])), 2)
        self.assertEqual(build.joined([[(0, 0), (10, 0)], [(20, 1), (10, 0)]]), [[(0, 0), (10, 0), (20, 1)]])
        self.assertEqual(len(build.joined([[(0, 0), (10, 0)], [(10, 0), (10, 10)]])), 2)
        self.assertEqual(len(build.joined([[(0, 0), (40, 0)], [(40, 0), (80, 0)]])), 2)   # 이으면 60 m 넘음

    def test_outside_seoul_only_and_no_twice(self):
        west, south = build.to_lonlat((X - 500, Y - 500))
        east, north = build.to_lonlat((X + 500, Y + 500))
        region = build.Region([[[[west, south], [east, south], [east, north], [west, north], [west, south]]]])
        done, left, put = build.Boxes(), Counter(), Counter()
        parts = [[(X, Y), (X + 10, Y)], [(X, Y + 1), (X + 9, Y + 1)], [(X, Y + 50), (X + 1, Y + 50)],
                 [(X, Y + 90), (X + 70, Y + 90)], [(X + 5000, Y), (X + 5010, Y)]]
        build.outside_boxes(parts, {"경기도": region}, done, left, put)
        self.assertEqual(([box.length for box in done.all], sum(left.values()), put["경기도 OSM"]), ([10], 3, 1))


class SignalTest(unittest.TestCase):
    def signal(self, shape):
        return build.signal_feature({"X좌표": str(X), "Y좌표": str(Y), "신호등종류": "007", "공간데이터": shape})["properties"]

    def test_arm_points_where_it_stretches(self):
        props = self.signal(f"SDO_ORDINATE_ARRAY({X},{Y},{X + 3},{Y})")
        self.assertEqual((props["kind"], props["arm"]), ("007", 3))
        self.assertAlmostEqual(props["dir"], 90, delta=1)
        self.assertEqual(self.signal(f"SDO_ORDINATE_ARRAY({X},{Y},{X},{Y})"), {"kind": "007"})


if __name__ == "__main__":
    unittest.main()
