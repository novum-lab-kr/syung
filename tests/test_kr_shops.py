"""가게 타일: 자료 만들기(pipeline/build_kr_shops.py — CSV 한 줄 → 칸 · 겹침 · 시도 고르기 · 한 점에 겹친 가게 펼치기)와 /api/shops 주소(routes/http).

tippecanoe 는 부르지 않는다. 칸 name · branch · cat · kind · floor 는 웹 가게 층이 읽는 계약이다.
"""
import csv
import gzip
import http.client
import io
import json
import math
import shutil
import sys
import tempfile
import threading
import unittest
import zipfile
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
import build_kr_shops as build

from server.routes import http as http_routes
from server.services.shops import ShopTileService

HEADER = ["상가업소번호", "상호명", "지점명", "상권업종대분류코드", "상권업종대분류명", "상권업종소분류코드", "층정보", "경도", "위도", "지번코드"]


def row(name="슝분식", branch="", cat="I2", kind="I21201", floor="1", lon="127.0276", lat="37.4979", lot="1168010100108250000"):
    return dict(zip(HEADER, ["MA0001", name, branch, cat, "음식", kind, floor, lon, lat, lot]))


def make_zip(path, files):
    """files: {CSV 이름: [줄 dict]} → 상가정보 zip 처럼(UTF-8 BOM)."""
    with zipfile.ZipFile(path, "w") as archive:
        for name, rows in files.items():
            text = io.StringIO()
            writer = csv.DictWriter(text, fieldnames=HEADER)
            writer.writeheader()
            writer.writerows(rows)
            archive.writestr(name, "﻿" + text.getvalue())


class ShopRowTest(unittest.TestCase):
    def test_only_filled_fields_are_kept(self):
        point, props = build.shop_of(row(branch="강남점", floor="B1"))
        self.assertEqual(point, [127.0276, 37.4979])
        self.assertEqual(props, {"name": "슝분식", "branch": "강남점", "cat": "I2", "kind": "I21201", "floor": "B1"})
        _, props = build.shop_of(row(branch=" ", floor=""))
        self.assertEqual(props, {"name": "슝분식", "cat": "I2", "kind": "I21201"})

    def test_rows_without_place_or_name_are_dropped(self):
        for broken in (row(lon=""), row(lat="x"), row(lon="0", lat="0"), row(lon="139.7", lat="35.6"), row(name=""), row(kind="")):
            self.assertIsNone(build.shop_of(broken))


class ZipTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.zip = self.dir / "상가정보.zip"
        make_zip(self.zip, {
            "소상공인시장진흥공단_상가(상권)정보_서울_202609.csv": [row(), row(), row(branch="2호점"), row(lon="")],
            "소상공인시장진흥공단_상가(상권)정보_부산_202609.csv": [row(name="부산집")],
        })

    def test_regions_pick_csvs_and_missing_one_stops(self):
        self.assertEqual(build.csvs_in(self.zip, ("서울",)), ["소상공인시장진흥공단_상가(상권)정보_서울_202609.csv"])
        with self.assertRaises(SystemExit):
            build.csvs_in(self.zip, ("서울", "강원"))

    def test_same_shop_twice_is_written_once(self):
        sink, seen = io.StringIO(), set()
        counts = build.feed(self.zip, "소상공인시장진흥공단_상가(상권)정보_서울_202609.csv", sink, seen)
        self.assertEqual(counts, (2, 1, 1, 0))   # 쓴 것 · 겹침 · 뺀 것 · 인허가 폐업(인허가 없음)
        features = [json.loads(line) for line in sink.getvalue().splitlines()]
        self.assertEqual([feature["properties"].get("branch") for feature in features], [None, "2호점"])
        self.assertEqual(features[0]["geometry"], {"type": "Point", "coordinates": [127.0276, 37.4979]})
        self.assertEqual(features[0]["lot"], "1168010100108250000")   # 지번코드는 칸이 아니라 줄 바깥 멤버(spread 가 뺀다)
        self.assertNotIn("lot", features[0]["properties"])


def square(lon, lat, half_m):
    """(lon, lat) 가운데 한 변 2·half_m 미터 정사각형 건물 도형(GeoJSON Polygon)."""
    dlon = half_m / (build.M_PER_DEG_LON * math.cos(math.radians(lat)))
    dlat = half_m / build.M_PER_DEG_LAT
    ring = [[lon - dlon, lat - dlat], [lon + dlon, lat - dlat], [lon + dlon, lat + dlat], [lon - dlon, lat + dlat], [lon - dlon, lat - dlat]]
    return {"type": "Polygon", "coordinates": [ring]}


def meters(origin, point):
    return ((point[0] - origin[0]) * build.M_PER_DEG_LON * math.cos(math.radians(origin[1])), (point[1] - origin[1]) * build.M_PER_DEG_LAT)


class LicenseTest(unittest.TestCase):
    """인허가로 최신화 — 같은 가게 맞추기(이름 · 도로명주소) · 기준일 뒤 폐업 빼기 · 새 가게 더하기 · 업태 → 소분류는 맞춘 쌍에서."""

    HEAD = ["영업상태명", "사업장명", "인허가일자", "폐업일자", "업태구분명", "도로명주소", "좌표정보(X)", "좌표정보(Y) "]

    def write(self, stem: str, head: list[str], rows: list[list[str]]) -> Path:
        folder = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, folder)
        path = folder / f"{stem}.csv"
        with path.open("w", encoding="cp949", newline="") as file:
            writer = csv.writer(file)
            writer.writerow(head)
            writer.writerows(rows)
        return path

    def licenses(self, rows: list[list[str]], since: str = "2026-10-01") -> dict[str, list[build.License]]:
        return build.load_licenses([self.write("seoul", self.HEAD, rows)], since)

    def sbiz(self, name: str, address: str, branch: str = "") -> dict[str, str]:
        return {"상호명": name, "지점명": branch, "도로명주소": address}

    def test_normalize(self) -> None:
        self.assertEqual(build.norm_address("서울특별시 노원구 공릉로 65, 1층 (공릉동)"), "서울 노원구 공릉로 65")
        self.assertEqual(build.norm_address("서울 노원구 공릉로 65"), "서울 노원구 공릉로 65")
        self.assertEqual(build.norm_address("충청남도 천안시 동남구 만남로 1"), "충남 천안시 동남구 만남로 1")
        self.assertEqual(build.norm_address("강원특별자치도 춘천시 중앙로 1"), build.norm_address("강원도 춘천시 중앙로 1"))
        self.assertEqual(build.norm_name("(주)본 가마 순대국"), build.norm_name("본가마순대국"))
        self.assertTrue(build.same_name(build.norm_name("코블러앤컴퍼니 연희"), build.norm_name("코블러앤컴퍼니")))
        self.assertFalse(build.same_name("김", "김밥천국"))

    def test_closed_after_since_is_removed_only_without_open_licence(self) -> None:
        licenses = self.licenses([
            ["폐업", "미가", "2010-01-01", "2026-11-02", "한식", "서울특별시 서초구 서초대로 286", "1", "1"],
            ["폐업", "옛집", "2010-01-01", "2020-01-01", "한식", "서울특별시 서초구 서초대로 290", "1", "1"],
            ["폐업", "새단장", "2010-01-01", "2026-11-02", "한식", "서울특별시 서초구 서초대로 300", "1", "1"],
            ["영업/정상", "새단장", "2026-11-03", "", "한식", "서울특별시 서초구 서초대로 300", "1", "1"],
        ])
        self.assertEqual(build.license_verdict(self.sbiz("미가", "서울특별시 서초구 서초대로 286"), licenses), (True, ""))
        self.assertEqual(build.license_verdict(self.sbiz("옛집", "서울특별시 서초구 서초대로 290"), licenses), (False, ""))   # 기준일 전 폐업은 버려 둠
        self.assertEqual(build.license_verdict(self.sbiz("새단장", "서울특별시 서초구 서초대로 300"), licenses), (False, "seoul:한식"))
        self.assertEqual(build.license_verdict(self.sbiz("다른집", "서울특별시 서초구 서초대로 286"), licenses), (False, ""))
        self.assertEqual(build.license_verdict(self.sbiz("미가공인중개사사무소", "서울특별시 서초구 서초대로 286"), licenses), (False, ""))   # 품기만 하면 빼지 않는다
        self.assertEqual(build.license_verdict(self.sbiz("미 가", "서울특별시 서초구 서초대로 286", "(주)"), licenses), (True, ""))

    def test_new_shop_after_since_unmatched_with_measured_kind(self) -> None:
        licenses = self.licenses([
            ["영업/정상", "태능설렁탕", "2001-01-01", "", "한식", "서울특별시 노원구 공릉로 65", "206934.01", "457125.95"],
            ["영업/정상", "새로연집", "2026-11-20", "", "한식", "서울특별시 노원구 공릉로 65", "206934.01", "457125.95"],
            ["영업/정상", "이미있는집", "2026-11-20", "", "한식", "서울특별시 노원구 공릉로 67", "206940", "457130"],
            ["영업/정상", "좌표없음", "2026-11-20", "", "한식", "서울특별시 노원구 공릉로 69", "", ""],
            ["영업/정상", "모르는업태", "2026-11-21", "", "푸드트럭", "서울특별시 노원구 공릉로 71", "206950", "457140"],
        ])
        kinds = {"seoul:한식": {"I20102": 3, "I20101": 5}, "seoul:일식": {"I20301": 9}}
        build.license_verdict(self.sbiz("이미있는집", "서울 노원구 공릉로 67"), licenses)
        fresh = build.new_licenses(licenses, ("서울",))
        self.assertEqual([record.label for record in fresh], ["새로연집", "모르는업태"])
        self.assertEqual(build.new_licenses(licenses, ("경기",)), [])   # 고른 시도 밖은 더하지 않는다
        shops = list(build.licence_shops(fresh, [[127.0793253, 37.6164462], [127.0794, 37.6165]], kinds))
        self.assertEqual(shops[0]["properties"], {"name": "새로연집", "cat": "I2", "kind": "I20101"})
        self.assertEqual(shops[1]["properties"]["kind"], "I20301")   # 처음 보는 업태 → 전체에서 가장 많이 맞은 소분류
        self.assertEqual(list(build.licence_shops(fresh, [None, None], kinds)), [])

    def test_kind_key_keeps_trades_apart_and_uses_first_department(self) -> None:
        # 업종(파일 이름)이 다르면 같은 업태 이름(「기타」)도 따로 센다 · 업태 칸이 없는 약국도 묶인다 · 의원은 첫 진료과목까지
        food = self.write("식당", self.HEAD, [["영업/정상", "한끼", "2001-01-01", "", "기타", "서울특별시 노원구 공릉로 1", "1", "1"]])
        hair = self.write("미용업", self.HEAD, [["영업/정상", "머리방", "2001-01-01", "", "기타", "서울특별시 노원구 공릉로 3", "1", "1"]])
        pharmacy = self.write("약국", ["영업상태명", "사업장명", "인허가일자", "폐업일자", "도로명주소", "좌표정보(X)", "좌표정보(Y)"],
                              [["영업/정상", "온누리약국", "2001-01-01", "", "서울특별시 노원구 공릉로 5", "1", "1"]])
        clinic = self.write("의원", ["영업상태명", "사업장명", "인허가일자", "폐업일자", "업태구분명", "진료과목내용명", "도로명주소", "좌표정보(X)", "좌표정보(Y)"],
                            [["영업/정상", "밝은안과", "2001-01-01", "", "의원", "안과, 내과", "서울특별시 노원구 공릉로 7", "1", "1"]])
        licenses = build.load_licenses([food, hair, pharmacy, clinic], "2026-10-01")
        verdicts = [build.license_verdict(self.sbiz(name, f"서울 노원구 공릉로 {number}"), licenses)[1]
                    for name, number in (("한끼", 1), ("머리방", 3), ("온누리약국", 5), ("밝은안과", 7))]
        self.assertEqual(verdicts, ["식당:기타", "미용업:기타", "약국:", "의원:의원/안과"])

    @unittest.skipUnless(shutil.which("gdaltransform") or Path("/Applications/Postgres.app/Contents/Versions/latest/bin/gdaltransform").exists(), "gdaltransform 없음")
    def test_epsg5174_matches_sbiz_point(self) -> None:
        tool = shutil.which("gdaltransform") or "/Applications/Postgres.app/Contents/Versions/latest/bin/gdaltransform"
        licenses = self.licenses([["영업/정상", "새로연집", "2026-11-20", "", "한식", "서울특별시 노원구 공릉로 65", "206934.01", "457125.95"]])
        point = build.to_wgs84(tool, build.new_licenses(licenses, ("서울",)))[0]
        assert point is not None
        self.assertLess(math.hypot((point[0] - 127.07932) * 88_000, (point[1] - 37.6164622) * 110_540), 5)   # 상가정보 점(건물 대표점)과 5 m 안

    def test_exact_open_licence_is_matched_first(self) -> None:
        # 같은 주소 기존 「미가」와 새 「미가약국」 — 상가정보 「미가」 한 줄은 정확히 같은 「미가」만 먹고 새 약국은 새 가게로 남는다
        licenses = self.licenses([
            ["영업/정상", "미가", "2001-01-01", "", "한식", "서울특별시 서초구 서초대로 286", "1", "1"],
            ["영업/정상", "미가약국", "2026-11-20", "", "약국", "서울특별시 서초구 서초대로 286", "1", "1"],
        ])
        self.assertEqual(build.license_verdict(self.sbiz("미가", "서울특별시 서초구 서초대로 286"), licenses), (False, "seoul:한식"))
        self.assertEqual([record.label for record in build.new_licenses(licenses, ("서울",))], ["미가약국"])

    def test_branch_exact_match_first_in_any_order(self) -> None:
        # 「미가/본점」 줄 · 같은 주소 기존 「미가본점」과 새 「미가」 — 차례를 바꿔도 상호+지점이 먼저라 새 「미가」가 남는다
        rows = [["영업/정상", "미가본점", "2001-01-01", "", "한식", "서울특별시 서초구 서초대로 286", "1", "1"],
                ["영업/정상", "미가", "2026-11-20", "", "카페", "서울특별시 서초구 서초대로 286", "1", "1"]]
        for order in (rows, rows[::-1]):
            licenses = self.licenses(order)
            self.assertEqual(build.license_verdict(self.sbiz("미가", "서울특별시 서초구 서초대로 286", "본점"), licenses), (False, "seoul:한식"))
            self.assertEqual([record.label for record in build.new_licenses(licenses, ("서울",))], ["미가"])

    def test_exact_recent_close_wins_over_partial_open(self) -> None:
        # 기존 「미가」 폐업 · 새 「미가약국」 영업 — 「미가」 줄은 빠지고 약국은 새 가게로 남는다
        licenses = self.licenses([
            ["폐업", "미가", "2001-01-01", "2026-11-02", "한식", "서울특별시 서초구 서초대로 286", "1", "1"],
            ["영업/정상", "미가약국", "2026-11-20", "", "약국", "서울특별시 서초구 서초대로 286", "1", "1"],
        ])
        self.assertEqual(build.license_verdict(self.sbiz("미가", "서울특별시 서초구 서초대로 286"), licenses), (True, ""))
        self.assertEqual([record.label for record in build.new_licenses(licenses, ("서울",))], ["미가약국"])

    def test_kinds_count_each_shop_once(self) -> None:
        # A 가게 한 곳이 세 줄 · B 가게 두 곳이 한 줄씩 — 업태 셈은 겹침 검사를 지난 줄만(A 1 · B 2 → 새 가게는 B 소분류)
        head = [*HEADER, "도로명주소"]
        def shop(name: str, kind: str, number: int) -> list[str]:
            return ["MA", name, "", "I2", "음식", kind, "1", "127.0276", "37.4979", "", f"서울특별시 서초구 서초대로 {number}"]
        text = io.StringIO()
        writer = csv.writer(text)
        writer.writerow(head)
        writer.writerows([shop("에이", "I20101", 1)] * 3 + [shop("비하나", "I20102", 2), shop("비둘", "I20102", 3)])
        folder = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, folder)
        with zipfile.ZipFile(folder / "sbiz.zip", "w") as archive:
            archive.writestr("서울.csv", "\ufeff" + text.getvalue())
        licenses = self.licenses([["영업/정상", name, "2001-01-01", "", "한식", f"서울특별시 서초구 서초대로 {number}", "1", "1"]
                                  for name, number in (("에이", 1), ("비하나", 2), ("비둘", 3))])
        kinds: dict[str, dict[str, int]] = {}
        build.feed(folder / "sbiz.zip", "서울.csv", io.StringIO(), set(), licenses, kinds)
        self.assertEqual(kinds, {"seoul:한식": {"I20101": 1, "I20102": 2}})

    def test_new_licence_shop_written_once(self) -> None:
        feature = {"type": "Feature", "geometry": {"type": "Point", "coordinates": [127.0, 37.5]}, "properties": {"name": "새집", "cat": "I2", "kind": "I20101"}}
        sink, seen = io.StringIO(), set()
        self.assertEqual(build.write_unseen([feature, json.loads(json.dumps(feature))], sink, seen), 1)   # 같은 인허가 두 줄 → 한 곳
        self.assertEqual(build.write_unseen([feature], sink, seen), 0)
        self.assertEqual(len(sink.getvalue().splitlines()), 1)

    def test_since_argument_is_checked_and_normalized(self) -> None:
        self.assertEqual(build.since_arg("20261001"), "2026-10-01")
        self.assertEqual(build.since_arg("2026-10-01"), "2026-10-01")
        for broken in ("2026/10/01", "20261301", "어제", "2026111", "2026-1-11", "202611011"):   # 7자리 · 한 자리 달 · 9자리도 멈춘다
            with self.assertRaises(SystemExit):
                build.since_arg(broken)

    def test_since_from_zip_name(self) -> None:
        self.assertEqual(build.since_of(Path("소상공인시장진흥공단_상가(상권)정보_20260930.zip")), "2026-10-01")
        with self.assertRaises(SystemExit):
            build.since_of(Path("sbiz.zip"))


class SpreadTest(unittest.TestCase):
    ORIGIN = (127.07932, 37.6164622)

    def test_rank_puts_ground_food_and_retail_first(self):
        shops = [{"name": "사무소", "cat": "M1", "kind": "M11101"}, {"name": "2층식당", "cat": "I2", "kind": "I20102", "floor": "2"},
                 {"name": "병원", "cat": "Q1", "kind": "Q10201", "floor": "1"}, {"name": "설렁탕", "cat": "I2", "kind": "I20102"},
                 {"name": "가게", "cat": "G2", "kind": "G20405", "floor": "1"}]
        self.assertEqual([shop["name"] for shop in sorted(shops, key=build.shop_rank)], ["가게", "설렁탕", "병원", "사무소", "2층식당"])

    def test_spread_inside_building_keeps_apart_and_first_at_point(self):
        rings = build.polygons_of(square(*self.ORIGIN, 15))[0]
        spots, kept = build.spread_group(self.ORIGIN, 12, rings)
        self.assertTrue(kept)
        self.assertEqual(len({tuple(spot) for spot in spots}), 12)
        self.assertEqual(spots[0], [self.ORIGIN[0], self.ORIGIN[1]])
        for spot in spots:
            self.assertTrue(build.inside(spot[0], spot[1], rings), spot)
        local = [meters(self.ORIGIN, spot) for spot in spots[:4]]
        closest = min(math.dist(one, two) for index, one in enumerate(local) for two in local[index + 1:])
        self.assertGreater(closest, 10)   # 앞 넷은 30 m 건물 안에서 서로 멀리
        self.assertEqual((spots, True), build.spread_group(self.ORIGIN, 12, rings))   # 매번 같다

    def test_spread_without_building_is_small_circle(self):
        spots, kept = build.spread_group(self.ORIGIN, 9, None)
        self.assertFalse(kept)
        self.assertEqual(spots[0], [self.ORIGIN[0], self.ORIGIN[1]])
        self.assertEqual(len({tuple(spot) for spot in spots}), 9)
        self.assertLess(max(math.hypot(*meters(self.ORIGIN, spot)) for spot in spots), build.SPIRAL_STEP_M * 3 + .1)

    def test_small_building_keeps_every_shop_inside(self):
        # 한 변 1 m 건물에 40곳 — 격자를 다 들어갈 때까지 좁혀 모두 면 안(반올림한 마지막 좌표로도) · 서로 다른 자리
        rings = build.polygons_of(square(*self.ORIGIN, .5))[0]
        spots, kept = build.spread_group(self.ORIGIN, 40, rings)
        self.assertTrue(kept)
        self.assertEqual(len(spots), 40)
        self.assertEqual(len({tuple(spot) for spot in spots}), 40)
        for spot in spots:
            self.assertTrue(build.inside(spot[0], spot[1], rings), spot)
        flat = build.polygons_of({"type": "Polygon", "coordinates": [[[127.0, 37.5], [127.001, 37.5], [127.0, 37.5], [127.0, 37.5]]]})[0]
        self.assertFalse(build.spread_group((127.0, 37.5), 5, flat)[1])   # 넓이 없는 면만 원으로

    def test_footprint_is_smallest_building_around_point(self):
        other = (127.1, 37.5)
        shapes = [(square(*self.ORIGIN, 200), ""), (square(*self.ORIGIN, 10), ""), (square(127.2, 37.5, 10), "")]
        faces, snapped = build.footprints_for([self.ORIGIN, other], {}, lambda: iter(shapes))
        self.assertEqual((list(faces), snapped), ([self.ORIGIN], {}))
        rings = faces[self.ORIGIN]
        self.assertAlmostEqual(meters(self.ORIGIN, rings[0][1])[0], 10, places=3)

    def east(self, metres):
        """ORIGIN 에서 동쪽으로 metres 미터 간 (경도, 위도)."""
        return (self.ORIGIN[0] + metres / (build.M_PER_DEG_LON * math.cos(math.radians(self.ORIGIN[1]))), self.ORIGIN[1])

    def test_outside_point_snaps_to_same_lot_then_near_building(self):
        # 점이 면 밖: 같은 지번 건물이 30 m 안이면 더 가까운 남의 건물보다 그쪽 · 없으면 지번 없이 5 m 안 가장 가까운 건물 · 그 밖은 없음
        point = self.ORIGIN
        mine, theirs = (square(*self.east(25), 5), "LOT-A"), (square(*self.east(8), 5), "LOT-B")   # 가장자리까지 20 m · 3 m
        faces, snapped = build.footprints_for([point], {point: {"LOT-A", "LOT-C"}}, lambda: iter([theirs, mine]))
        self.assertEqual(faces, {})
        targets = snapped[point]
        self.assertEqual({lot: how for lot, (_, how) in targets.items()}, {"LOT-A": "lot", "LOT-C": "near", "": "near"})   # 가게 지번마다 따로
        self.assertAlmostEqual(meters(point, targets["LOT-A"][0][0][0])[0], 20, places=2)
        self.assertAlmostEqual(meters(point, targets["LOT-C"][0][0][0])[0], 3, places=2)
        self.assertIs(targets[""][0], targets["LOT-C"][0])   # 지번 없는 가게도 5 m 규칙 — 같은 건물
        far_lot, far_other = (square(*self.east(40), 5), "LOT-A"), (square(*self.east(11), 5), "LOT-B")   # 35 m · 6 m — 상한 밖
        self.assertEqual(build.footprints_for([point], {point: {"LOT-A"}}, lambda: iter([far_lot, far_other])), ({}, {}))

    def test_courtyard_point_measures_to_inner_ring(self):
        # 안뜰(구멍) 안 점: 외곽선까지 42 m 여도 내곽선까지 2 m — 같은 지번 30 m · 지번 없이 5 m 둘 다 그 건물로
        hole = square(*self.ORIGIN, 10)["coordinates"][0]
        courtyard = ({"type": "Polygon", "coordinates": [square(*self.ORIGIN, 50)["coordinates"][0], hole]}, "LOT-Y")
        point = self.east(8)
        faces, snapped = build.footprints_for([point], {point: {"LOT-Y"}}, lambda: iter([courtyard]))
        self.assertEqual(faces, {})
        self.assertEqual({lot: how for lot, (_, how) in snapped[point].items()}, {"LOT-Y": "lot", "": "near"})
        self.assertAlmostEqual(build.face_gap_m(point, snapped[point][""][0]), 2, places=2)

    def test_spread_lines_moves_only_stacked_shops(self):
        lines = [line("혼자", 127.1, 37.5), line("사무", *self.ORIGIN, cat="M1"), line("태능설렁탕", *self.ORIGIN), line("2층", *self.ORIGIN, floor="2")]
        counts, features = self.run_spread(lines, lambda: iter([(square(*self.ORIGIN, 15), "")]))
        self.assertEqual((counts["stacked"], counts["in"], counts["circle"]), (1, 1, 0))
        self.assertEqual([feature["properties"]["name"] for feature in features], ["혼자", "태능설렁탕", "사무", "2층"])
        self.assertEqual(features[0]["geometry"]["coordinates"], [127.1, 37.5])
        self.assertEqual(features[1]["geometry"]["coordinates"], list(self.ORIGIN))
        self.assertEqual(len({tuple(feature["geometry"]["coordinates"]) for feature in features}), 4)
        self.assertEqual(self.run_spread(lines, lambda: iter([(square(*self.ORIGIN, 15), "")]))[1], features)   # 같은 입력 → 같은 결과
        counts, circle = self.run_spread(lines, None)
        self.assertEqual((counts["stacked"], counts["in"], counts["circle"]), (1, 0, 1))
        self.assertEqual([feature["properties"]["name"] for feature in circle], ["혼자", "태능설렁탕", "사무", "2층"])


    def test_spread_lines_snap_outside_points_and_drop_lot(self):
        # 길가 점(건물 면 밖): 같은 지번 건물(20 m 떨어짐)에 그 지번 가게를 펼치고(남의 지번 가게는 붙일 곳 없어 그대로),
        # 2 m 옆 한 점 가게는 가까운 건물로 옮긴다 · lot 은 결과에 없다
        lot_building = (square(*self.east(25), 5), "LOT-A")
        lone = self.east(48)                          # 옆 건물(가운데 55 m · 반 5 m) 가장자리까지 2 m
        lines = [line("가", *self.ORIGIN, lot="LOT-A"), line("나", *self.ORIGIN, lot="LOT-A"), line("다", *self.ORIGIN, lot="LOT-B"),
                 line("혼자", *lone, lot="LOT-Z"), line("먼곳", 127.3, 37.5, lot="LOT-A")]
        shapes = [lot_building, (square(*self.east(55), 5), "LOT-Y")]
        counts, features = self.run_spread(lines, lambda: iter(shapes))
        self.assertEqual(counts, {"stacked": 1, "in": 0, "lot": 1, "near": 0, "circle": 0, "single_lot": 0, "single_near": 1})
        rings = build.polygons_of(shapes[0][0])[0]
        for feature in features[:2]:
            self.assertTrue(build.inside(*feature["geometry"]["coordinates"], rings), feature)
        self.assertEqual((features[2]["properties"]["name"], features[2]["geometry"]["coordinates"]), ("다", list(self.ORIGIN)))
        moved = features[3]["geometry"]["coordinates"]
        self.assertTrue(build.inside(*moved, build.polygons_of(shapes[1][0])[0]))
        self.assertLess(math.dist(meters(lone, moved), (0, 0)), 4)   # 원래 점 가까운 가장자리 쪽
        self.assertEqual(features[4]["geometry"]["coordinates"], [127.3, 37.5])   # 붙일 건물 없음 → 그대로
        self.assertFalse(any("lot" in feature for feature in features))
        self.assertEqual(self.run_spread(lines, lambda: iter(shapes))[1], features)   # 매번 같다

    def test_spread_lines_mixed_lots_follow_each_shop(self):
        # 면 밖 한 점에 A 지번 둘 · B 지번 하나 · 지번 없는 인허가 하나: A 건물(동 20 m) · B 건물(서 20 m) 각자 · 지번 없는 가게는 5 m 안 건물이 없어 그대로
        west = (self.ORIGIN[0] - (self.east(25)[0] - self.ORIGIN[0]), self.ORIGIN[1])
        shapes = [(square(*self.east(25), 5), "LOT-A"), (square(*west, 5), "LOT-B")]
        lines = [line("가", *self.ORIGIN, lot="LOT-A"), line("나", *self.ORIGIN, lot="LOT-B"), line("다", *self.ORIGIN, lot="LOT-A"), line("새가게", *self.ORIGIN)]
        counts, features = self.run_spread(lines, lambda: iter(shapes))
        self.assertEqual(counts, {"stacked": 1, "in": 0, "lot": 1, "near": 0, "circle": 0, "single_lot": 1, "single_near": 0})
        where = {feature["properties"]["name"]: feature["geometry"]["coordinates"] for feature in features}
        a_rings, b_rings = (build.polygons_of(shape)[0] for shape, _ in shapes)
        self.assertTrue(all(build.inside(*where[name], a_rings) for name in ("가", "다")))
        self.assertTrue(build.inside(*where["나"], b_rings))
        self.assertEqual(where["새가게"], list(self.ORIGIN))
        self.assertEqual(len({tuple(spot) for spot in where.values()}), 4)
        self.assertEqual(self.run_spread(lines, lambda: iter(shapes))[1], features)   # 매번 같다

    @staticmethod
    def run_spread(lines, buildings):
        sink = io.StringIO()
        counts = build.spread(lines, sink, buildings)
        return counts, [json.loads(text) for text in sink.getvalue().splitlines()]


def line(name, lon, lat, lot="", **props):
    feature = {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]}, "properties": {"name": name, "cat": "I2", "kind": "I20102", **props}}
    if lot:
        feature["lot"] = lot
    return json.dumps(feature, ensure_ascii=False, separators=(",", ":")) + "\n"


class FakeTiles:
    def __init__(self, data):
        self.data = data

    def tile(self, zoom, x, y):
        return self.data

    def describe(self):
        return None if self.data is None else ("abcdefabcdef", {"attribution": build.ATTRIBUTION})


class RouteTest(unittest.TestCase):
    def setUp(self):
        self.shops = FakeTiles(gzip.compress(b"\x1a\x04shop"))
        services = SimpleNamespace(shops=ShopTileService(self.shops), live=None, bus=None, arrivals=None)
        server = http_routes.Server(("127.0.0.1", 0), http_routes.make_handler(services, 20))
        worker = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True)
        worker.start()

        def close():
            server.shutdown()
            server.server_close()
            worker.join(timeout=2)

        self.addCleanup(close)
        self.address = server.server_address

    def request(self, path):
        connection = http.client.HTTPConnection(*self.address, timeout=3)
        try:
            connection.request("GET", path)
            response = connection.getresponse()
            return response.status, dict(response.getheaders()), response.read()
        finally:
            connection.close()

    def test_zoom_15_and_16_only(self):
        self.assertEqual(self.request("/api/shops/16/55880/25376.pbf")[:3:2], (200, b"\x1a\x04shop"))
        self.assertEqual(self.request("/api/shops/15/27940/12688.pbf")[0], 200)
        self.assertEqual(self.request("/api/shops/14/13970/6344.pbf")[0], 204)
        self.assertEqual(self.request("/api/shops/17/0/0.pbf")[0], 204)

    def test_tile_json_and_errors(self):
        status, _, body = self.request("/api/shops/tiles.json")
        tile_json = json.loads(body)
        self.assertEqual((status, tile_json["minzoom"], tile_json["maxzoom"]), (200, 15, 16))
        self.assertEqual(tile_json["tiles"], ["/api/shops/abcdefabcdef/{z}/{x}/{y}.pbf"])
        self.assertEqual(tile_json["attribution"], "소상공인시장진흥공단 상가(상권)정보")
        self.assertEqual(tile_json["vector_layers"], [{"id": "shop", "fields": {}}])
        self.assertNotIn("bounds", tile_json)
        status, _, body = self.request("/api/shops/16/x/0.pbf")
        self.assertEqual(status, 400)
        self.assertIn(b"/api/shops/{z}/{x}/{y}.pbf", body)
        self.shops.data = None
        status, _, body = self.request("/api/shops/16/0/0.pbf")
        self.assertEqual(status, 503)
        self.assertIn("가게 자료".encode(), body)


if __name__ == "__main__":
    unittest.main()
