"""도로 면 타일 자료 만들기(pipeline/build_kr_roads.py): 넓이 · 둘레 · 폭(w) 셈 · 겹쳐 등록된 면 걸러 내기.

tippecanoe 는 부르지 않는다 — 셈과 칸 다루기만 본다. 폭 칸 w 는 웹(심시티 차 · 사람 · 버스 폭)이 읽는 계약이다.
ogr2ogr 는 고리 방향이 틀린 면 시험 하나만 부른다(없으면 건너뜀).
"""
import io
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
import build_kr_roads as build

LAT = 37.5
METER_LON = 1 / (build.METERS_PER_DEGREE * math.cos(math.radians(LAT)))
METER_LAT = 1 / build.METERS_PER_DEGREE


def box(width_m, length_m, west=127.0, south=LAT):
    """남서 모서리에서 동쪽으로 length_m · 북쪽으로 width_m 인 직사각형 Polygon(위경도)."""
    east, north = west + length_m * METER_LON, south + width_m * METER_LAT
    return {"type": "Polygon", "coordinates": [[[west, south], [east, south], [east, north], [west, north], [west, south]]]}


class MeasureTest(unittest.TestCase):
    def test_long_strip_width_is_its_short_side(self):
        area, perimeter = build.measure(box(30, 400))
        self.assertAlmostEqual(area, 12_000, delta=12)
        self.assertAlmostEqual(perimeter, 860, delta=1)
        self.assertEqual(build.width_of(area, perimeter), 30.0)

    def test_square_and_blunt_shapes_fall_back_to_root_of_area(self):
        self.assertEqual(build.width_of(100.0, 40.0), 10.0)      # 정사각형: P² = 16A
        self.assertEqual(build.width_of(100.0, 36.0), 10.0)      # 원에 가까움: P² < 16A → √A

    def test_hole_area_is_taken_out_and_its_edge_counted(self):
        outer = box(40, 40)["coordinates"][0]
        hole = box(20, 20, west=127.0 + 10 * METER_LON, south=LAT + 10 * METER_LAT)["coordinates"][0]
        area, perimeter = build.measure({"type": "Polygon", "coordinates": [outer, hole[::-1]]})
        self.assertAlmostEqual(area, 1_200, delta=3)
        self.assertAlmostEqual(perimeter, 240, delta=1)

    def test_multipolygon_adds_parts_and_other_shapes_are_empty(self):
        two = {"type": "MultiPolygon", "coordinates": [box(10, 100)["coordinates"], box(10, 100, south=LAT + 0.01)["coordinates"]]}
        self.assertAlmostEqual(build.measure(two)[0], 2_000, delta=4)
        self.assertEqual(build.measure({"type": "LineString", "coordinates": [[127, 37], [127.1, 37]]}), (0.0, 0.0))


class SameShapeTest(unittest.TestCase):
    def test_same_road_registered_twice_shares_a_key_but_a_neighbour_does_not(self):
        road = box(50, 600)
        again = json.loads(json.dumps(road))
        again["coordinates"][0].insert(1, [127.0 + 300 * METER_LON, LAT])   # 같은 면을 꼭짓점 하나 더 찍어 다시 등록
        area = build.measure(road)[0]
        self.assertEqual(build.same_shape_key(road, area), build.same_shape_key(again, build.measure(again)[0]))
        beside = box(50, 600, west=127.0 + 600 * METER_LON)
        self.assertNotEqual(build.same_shape_key(road, area), build.same_shape_key(beside, build.measure(beside)[0]))


class FeedTest(unittest.TestCase):
    def test_writes_only_width_and_skips_duplicates_and_empty(self):
        rows = [box(8, 120), box(8, 120), {"type": "Polygon", "coordinates": [[[127, LAT], [127, LAT], [127, LAT], [127, LAT]]]}, None]
        lines = "".join("\x1e" + json.dumps({"type": "Feature", "geometry": geometry, "properties": {"RW_SN": 7}}) + "\n" for geometry in rows)
        commands: list[list[str]] = []

        class FakeProc:
            def __init__(self, command, **_kwargs):
                commands.append(command)
                self.stdout = io.StringIO(lines)
                self.returncode = 0

            def __enter__(self):
                return self

            def __exit__(self, *_exc):
                return False

        sink = io.StringIO()
        with patch.object(build, "shps_in", lambda _path: ["TL_SPRD_RW_11_202611.shp"]), patch.object(subprocess, "Popen", FakeProc):
            written, skipped = build.feed("ogr2ogr", Path("x.zip"), sink, set())
        self.assertEqual((written, skipped), (1, 2))
        self.assertIn('"TL_SPRD_RW_11_202611"', commands[0][commands[0].index("-sql") + 1])
        feature = json.loads(sink.getvalue())
        self.assertEqual(feature["properties"], {"w": 8.0})
        self.assertEqual(feature["geometry"]["type"], "Polygon")


WGS84_PRJ = ('GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],'
             'PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]')


def write_zip(path, rings):
    """면 하나(고리 rings — 위경도, 감는 방향 그대로)짜리 SHP 를 손으로 써서 zip 에 담는다. 칸 RW_SN 하나."""
    points = [point for ring in rings for point in ring]
    xs, ys = [x for x, _ in points], [y for _, y in points]
    bbox = struct.pack("<4d", min(xs), min(ys), max(xs), max(ys))
    starts, offset = [], 0
    for ring in rings:
        starts.append(offset); offset += len(ring)
    content = (struct.pack("<i", 5) + bbox + struct.pack("<2i", len(rings), len(points))
               + struct.pack(f"<{len(rings)}i", *starts) + b"".join(struct.pack("<2d", x, y) for x, y in points))
    record = struct.pack(">2i", 1, len(content) // 2) + content

    def header(total_bytes):
        return struct.pack(">7i", 9994, 0, 0, 0, 0, 0, total_bytes // 2) + struct.pack("<2i", 1000, 5) + bbox + struct.pack("<4d", 0, 0, 0, 0)

    shp = header(100 + len(record)) + record
    shx = header(108) + struct.pack(">2i", 50, len(content) // 2)
    field = b"RW_SN".ljust(11, b"\0") + b"N" + b"\0" * 4 + bytes([10, 0]) + b"\0" * 14
    dbf = (struct.pack("<4BIHH", 3, 126, 12, 13, 1, 32 + 32 + 1, 1 + 10) + b"\0" * 20 + field + b"\r"
           + b" " + b"7".rjust(10) + b"\x1a")
    with zipfile.ZipFile(path, "w") as archive:
        for ext, data in (("shp", shp), ("shx", shx), ("dbf", dbf), ("prj", WGS84_PRJ.encode())):
            archive.writestr(f"TL_SPRD_RW_11_202611.{ext}", data)


OGR2OGR = os.environ.get("OGR2OGR") or shutil.which("ogr2ogr") or (build.GDAL_FALLBACK if Path(build.GDAL_FALLBACK).exists() else "")


@unittest.skipUnless(OGR2OGR, "ogr2ogr 가 없다")
class WrongWindingTest(unittest.TestCase):
    def test_face_with_wrong_ring_direction_is_kept(self):
        # 원자료에 있던 꼴(분당내곡로 RW_SN 690 · 고리 0 = 큰 반시계(SHP 에선 구멍) · 고리 1 = 그 안 작은 시계(바깥)).
        # 방향을 믿으면 작은 고리가 바깥 · 큰 고리가 구멍이 되어 넓이가 0 아래 → 면이 빠졌다
        big = box(40, 200)["coordinates"][0]                                   # 반시계
        small = list(reversed(box(10, 50, west=127.0 + 20 * METER_LON, south=LAT + 10 * METER_LAT)["coordinates"][0]))   # 시계
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "roads.zip"
            write_zip(path, [big, small])
            sink = io.StringIO()
            written, skipped = build.feed(OGR2OGR, path, sink, set())
        self.assertEqual((written, skipped), (1, 0))
        area, _ = build.measure(json.loads(sink.getvalue())["geometry"])
        self.assertAlmostEqual(area, 40 * 200 - 10 * 50, delta=40)   # 큰 고리 - 구멍


if __name__ == "__main__":
    unittest.main()
