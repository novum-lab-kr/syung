"""가게 타일: 자료 만들기(pipeline/build_kr_shops.py — CSV 한 줄 → 칸 · 겹침 · 시도 고르기 · 지번 건물 붙이기)와 /api/shops 주소(routes/http).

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

HEADER = ["상가업소번호", "상호명", "지점명", "상권업종대분류코드", "상권업종대분류명", "상권업종소분류코드", "층정보", "경도", "위도", "지번코드", "건물관리번호"]


def row(name="슝분식", branch="", cat="I2", kind="I21201", floor="1", lon="127.0276", lat="37.4979", lot="1168010100108250000", building_id=""):
    return dict(zip(HEADER, ["MA0001", name, branch, cat, "음식", kind, floor, lon, lat, lot, building_id]))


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
        self.assertEqual(counts, (2, 1, 1, 0, 0))   # 쓴 것 · 겹침 · 뺀 것 · 기준일 뒤 폐업 · 전 폐업(인허가 없음)
        features = [json.loads(line) for line in sink.getvalue().splitlines()]
        self.assertEqual([feature["properties"].get("branch") for feature in features], [None, "2호점"])
        self.assertEqual(features[0]["geometry"], {"type": "Point", "coordinates": [127.0276, 37.4979]})
        self.assertEqual(features[0]["lot"], "1168010100108250000")   # 지번코드는 칸이 아니라 줄 바깥 멤버(place 가 뺀다)
        self.assertNotIn("lot", features[0]["properties"])

    def test_lot_clash_is_marked_instead_of_lot(self):
        make_zip(self.zip, {"소상공인시장진흥공단_상가(상권)정보_서울_202609.csv": [
            row(name="같음", building_id="1168010100108250000012345"),            # 두 번호 같은 땅 — 지번 그대로
            row(name="다름", building_id="1168010100108260000012345"),            # 번지가 다름 — 붙이지 않는다
            row(name="번호없음")]})
        sink = io.StringIO()
        build.feed(self.zip, "소상공인시장진흥공단_상가(상권)정보_서울_202609.csv", sink, set())
        features = {json.loads(text)["properties"]["name"]: json.loads(text) for text in sink.getvalue().splitlines()}
        self.assertEqual(features["같음"].get("lot"), "1168010100108250000")
        self.assertNotIn("clash", features["같음"])
        self.assertNotIn("lot", features["다름"])
        self.assertTrue(features["다름"]["clash"])
        self.assertEqual(features["번호없음"].get("lot"), "1168010100108250000")


class LotCodesTest(unittest.TestCase):
    """지번코드 ↔ 건물관리번호 앞 19자리 — 옛 법정동 코드는 공식 표로만 같은 곳이라 본다."""
    CODES = {
        "4213010100": ("강원도 춘천시 효자동", False), "5113010100": ("강원특별자치도 춘천시 효자동", True),
        "4136025021": ("경기도 남양주시 퇴계원면 퇴계원리", False), "4136025321": ("경기도 남양주시 퇴계원읍 퇴계원리", True),
        "4427025021": ("충청남도 당진군 당진읍 읍내리", False), "4427010100": ("충청남도 당진시 읍내동", True),
        "1111013800": ("서울특별시 종로구 청진동", True), "1111012600": ("서울특별시 종로구 종로1가", True),
    }
    LAND = "100010002"   # 산 · 본번 · 부번 끝 9자리

    def differ(self, old, new, land=None):
        return build.lots_differ(new + self.LAND, old + (land or self.LAND) + "012345", self.CODES)

    def test_same_letters_and_renamed_codes_are_same(self):
        self.assertFalse(self.differ("5113010100", "5113010100"))
        self.assertFalse(self.differ("4213010100", "5113010100"))   # 강원 42→51
        self.assertFalse(self.differ("4136025021", "4136025321"))   # 면→읍 — 맨 끝(리) 이름 같음

    def test_other_land_or_unmatched_codes_differ(self):
        self.assertTrue(self.differ("5113010100", "5113010100", land="100010003"))   # 번지 다름
        self.assertTrue(self.differ("1111013800", "1111012600"))   # 옛 코드가 지금도 있음 — 다른 동
        self.assertTrue(self.differ("4427025021", "4427010100"))   # 리→동 — 이름이 달라 맞추지 못함
        self.assertTrue(self.differ("4299999999", "5113010100"))   # 표에 없음
        self.assertTrue(build.lots_differ("5113010100" + self.LAND, "4213010100" + self.LAND + "012345", {}))   # 표 없음

    def test_missing_building_id_is_not_a_clash(self):
        self.assertFalse(build.lots_differ("5113010100" + self.LAND, "", self.CODES))
        self.assertFalse(build.lots_differ("", "4213010100" + self.LAND + "012345", self.CODES))

    def test_load_lot_codes_reads_official_cp949_table(self):
        path = Path(tempfile.mkdtemp()) / "법정동코드.csv"
        self.addCleanup(shutil.rmtree, path.parent, True)
        path.write_text("법정동코드,법정동명,폐지여부\n4213010100,강원도 춘천시 효자동,폐지\n5113010100,강원특별자치도 춘천시 효자동,존재\n", encoding="cp949")
        self.assertEqual(build.load_lot_codes(path), {"4213010100": ("강원도 춘천시 효자동", False), "5113010100": ("강원특별자치도 춘천시 효자동", True)})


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
        self.assertEqual(build.license_verdict(self.sbiz("옛집", "서울특별시 서초구 서초대로 290"), licenses), (False, ""))   # 기준일 전 폐업은 closed_before 가 따로 가린다
        self.assertEqual(build.license_verdict(self.sbiz("새단장", "서울특별시 서초구 서초대로 300"), licenses), (False, "seoul:한식"))
        self.assertEqual(build.license_verdict(self.sbiz("다른집", "서울특별시 서초구 서초대로 286"), licenses), (False, ""))
        self.assertEqual(build.license_verdict(self.sbiz("미가공인중개사사무소", "서울특별시 서초구 서초대로 286"), licenses), (False, ""))   # 품기만 하면 빼지 않는다
        self.assertEqual(build.license_verdict(self.sbiz("미 가", "서울특별시 서초구 서초대로 286", "(주)"), licenses), (True, ""))

    OLD_HEAD = [*HEAD, "지번주소"]
    OLD_SHOP = {"상호명": "옛집", "지점명": "", "도로명주소": "서울특별시 서초구 서초대로 290", "지번주소": "서울특별시 서초구 서초동 10-2",
                "상권업종소분류코드": "I20101", "상가업소번호": "MA010120220800000001"}

    def gone(self, rows: list[list[str]], trusted: bool = True, **shop: str) -> bool:
        """인허가 줄들이 있을 때 기준일 전 폐업으로 빠지는가 — feed 와 같은 차례(영업 중을 못 맞춘 줄만 묻는다)."""
        old = build.OldCloses(("서울",))
        licenses = build.load_licenses([self.write("식당", self.OLD_HEAD, rows)], "2026-10-01", old)
        old.trusted = {("I20101", "식당")} if trusted else set()
        row = {**self.OLD_SHOP, **shop}
        verdict = build.license_verdict(row, licenses)
        return verdict == (False, "") and build.closed_before(row, old)

    @staticmethod
    def licence(state: str, name: str, closed: str = "", road: str = "서울특별시 서초구 서초대로 290", lot: str = "서울특별시 서초구 서초동 10-2 1층", east: str = "200000") -> list[str]:
        return [state, name, "2010-01-01", closed, "한식", road, east, "440000", lot]

    def test_closed_before_since_needs_every_ground(self) -> None:
        closed = self.licence("폐업", "옛집", "2026-08-01")
        self.assertTrue(self.gone([closed]))
        self.assertFalse(self.gone([closed], 상호명="옛집공인중개사"))   # 품기만 하면 남긴다
        self.assertFalse(self.gone([closed, self.licence("영업/정상", "옛집")]))
        self.assertFalse(self.gone([closed, self.licence("영업/정상", "옛집 서초점")]))   # 품는 이름으로 영업 중
        self.assertFalse(self.gone([closed, self.licence("영업/정상", "옛집", road="서울특별시 서초구 다른로 1", east="")]))   # 도로명은 달라도 같은 지번에서 영업 중
        self.assertFalse(self.gone([closed, self.licence("영업/정상", "옛집", road="", east="")]))   # 도로명이 빈 영업 인허가도 지번으로 본다
        self.assertTrue(self.gone([closed, self.licence("영업/정상", "옛집", road="서울특별시 서초구 다른로 1", lot="서울특별시 서초구 서초동 10-3", east="200061")]))
        self.assertFalse(self.gone([closed, self.licence("영업/정상", "옛집", road="서울특별시 서초구 다른로 1", lot="서울특별시 서초구 서초동 10-3", east="200059")]))   # 옆 번지로 옮겨 영업 중
        self.assertFalse(self.gone([self.licence("폐업", "옛집", "2026-08-01", east="")]))   # 닫힌 자리를 몰라 옮겼는지 못 본다
        self.assertFalse(self.gone([closed, self.licence("폐업", "옛집", "2020-01-01", east="")]))   # 닫힌 기록 둘 중 한 자리라도 모르면 남긴다
        self.assertFalse(self.gone([closed, self.licence("폐업", "옛집", "2020-01-01", east="NaN")]))
        self.assertFalse(self.gone([self.licence("폐업", "옛집", "2026-08-01", east="inf")]))
        self.assertTrue(self.gone([closed, self.licence("영업/정상", "옛집", road="서울특별시 서초구 다른로 1", lot="서울특별시 서초구 서초동 10-3", east="NaN")]))   # 영업 인허가 좌표가 NaN 이어도 짓기가 멈추지 않는다
        self.assertFalse(self.gone([closed, self.licence("영업/정상", "옛집", road="경기도 과천시 다른로 1", lot="경기도 과천시 과천동 1", east="200030")]))   # 서울만 지어도 시도 경계 너머로 옮긴 가게를 본다
        self.assertFalse(self.gone([closed], 지번주소="서울특별시 서초구 서초동"))   # 번지를 몰라 같은 지번에서 영업 중인지 못 본다
        self.assertFalse(self.gone([closed, self.licence("휴업", "옛집")]))
        self.assertFalse(self.gone([self.licence("폐업", "옛집")]))   # 폐업일을 모른다
        self.assertFalse(self.gone([self.licence("취소/말소/만료/정지/중지", "옛집", "2026-08-01")]))
        self.assertFalse(self.gone([closed], trusted=False))   # 인허가 없이도 영업하는 업종(편의점 …)

    def test_closed_before_since_keeps_shops_listed_after_the_close(self) -> None:
        for number, gone in (("MA010120260700000001", True), ("MA0101202607A0000001", True), ("MA0101202609A0000001", False), ("MA010120260800000001", False), ("MA010120260900000001", False), ("", False), ("MA0001", False)):
            self.assertEqual(self.gone([self.licence("폐업", "옛집", "2026-08-01")], 상가업소번호=number), gone, number)
        # 두 번 닫았으면 마지막 폐업으로 본다
        self.assertTrue(self.gone([self.licence("폐업", "옛집", "2020-01-01"), self.licence("폐업", "옛집", "2026-08-01")]))

    def test_norm_lot(self) -> None:
        self.assertEqual(build.norm_lot("서울특별시 종로구 낙원동 213-0 214번지 5,6호"), build.norm_lot("서울 종로구 낙원동 213"))
        self.assertEqual(build.norm_lot("서울특별시 중구 을지로2가 199-39 , 40번지 지하1층"), "서울중구을지로2가 199-39")
        self.assertEqual(build.norm_lot("서울특별시 성동구 성수동2가 300-1"), "서울성동구성수동2가 300-1")
        self.assertEqual(build.norm_lot("강원도 철원군 갈말읍 문혜리 산 12-3"), "강원철원군갈말읍문혜리 산12-3")
        self.assertNotEqual(build.norm_lot("서울 서초구 서초동 산 10"), build.norm_lot("서울 서초구 서초동 10"))
        self.assertEqual(build.norm_lot("서울특별시 서초구 서초동"), "")

    def test_trusted_trades_need_cover_and_own_trade(self) -> None:
        # 숙박은 영업 인허가가 다 맞아도 안 믿는다(관광숙박업을 안 싣는다)
        # 식당 소분류: 네 곳 중 셋이 식당 인허가로 영업 → 믿는다 · 소매 소분류: 네 곳 중 하나만 → 안 믿는다
        shops = [("가집", "I20101"), ("나집", "I20101"), ("다집", "I20101"), ("라집", "I20101"), ("마슈퍼", "G20404"), ("바슈퍼", "G20404"), ("사슈퍼", "G20404"), ("아슈퍼", "G20404"), ("자모텔", "I10102")]
        head = [*HEADER, "도로명주소"]
        text = io.StringIO()
        writer = csv.writer(text)
        writer.writerow(head)
        writer.writerows([["MA", name, "", kind[:2], "", kind, "1", "127.0276", "37.4979", "", "", f"서울특별시 서초구 서초대로 {number}"]
                          for number, (name, kind) in enumerate(shops, 1)])
        folder = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, folder)
        with zipfile.ZipFile(folder / "sbiz.zip", "w") as archive:
            archive.writestr("서울.csv", "\ufeff" + text.getvalue())
        opened = {"가집": 1, "나집": 2, "다집": 3, "마슈퍼": 5, "자모텔": 9}
        licenses = build.load_licenses([self.write("식당", self.HEAD, [
            ["영업/정상", name, "2001-01-01", "", "한식", f"서울특별시 서초구 서초대로 {number}", "1", "1"] for name, number in opened.items()])], "2026-10-01")
        self.assertEqual(build.trusted_trades(folder / "sbiz.zip", ["서울.csv"], licenses), {("I20101", "식당")})
        self.assertFalse(any(record.matched for records in licenses.values() for record in records))   # 재기만 하고 맞춤 표시는 남기지 않는다

    def trusted(self, kinds: tuple[str, ...], trades: tuple[str, ...]) -> set[tuple[str, str]]:
        """소분류마다 한 가게 — 업종 trades 모두에 같은 주소 · 같은 이름 영업 인허가가 있을 때(맞는 비율 100%) 믿는 쌍."""
        text = io.StringIO()
        writer = csv.writer(text)
        writer.writerow([*HEADER, "도로명주소"])
        writer.writerows([["MA", f"가게{kind}", "", kind[:2], "", kind, "1", "127.0276", "37.4979", "", "", f"서울특별시 서초구 서초대로 {number}"]
                          for number, kind in enumerate(kinds, 1)])
        folder = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, folder)
        with zipfile.ZipFile(folder / "sbiz.zip", "w") as archive:
            archive.writestr("서울.csv", "\ufeff" + text.getvalue())
        rows = [["영업/정상", f"가게{kind}", "2001-01-01", "", "", f"서울특별시 서초구 서초대로 {number}", "1", "1"] for number, kind in enumerate(kinds, 1)]
        return build.trusted_trades(folder / "sbiz.zip", ["서울.csv"], build.load_licenses([self.write(trade, self.HEAD, rows) for trade in trades], "2026-10-01"))

    def test_untrusted_kinds_stay_out_even_at_full_cover(self) -> None:
        # 골프 연습장 · 세탁소 · 셀프 빨래방 · 숙박은 다 맞아도 안 믿는다. 소매는 코드 전체(G20101 ~ G22299 — 편의점 · 슈퍼마켓 · 안경점 …)에서 약국만 믿는다
        retail = tuple(f"G2{group:02}{item:02}" for group in range(1, 23) for item in range(1, 100))
        self.assertEqual(self.trusted((*retail, "R10311", "S20901", "S20902", "I10102"), ("업종",)), {("G21501", "업종")})

    def test_trusted_trades_do_not_depend_on_file_order(self) -> None:
        both = {("I21001", "일반"), ("I21001", "제과")}
        self.assertEqual(self.trusted(("I21001",), ("일반", "제과")), both)
        self.assertEqual(self.trusted(("I21001",), ("제과", "일반")), both)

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
            return ["MA", name, "", "I2", "음식", kind, "1", "127.0276", "37.4979", "", "", f"서울특별시 서초구 서초대로 {number}"]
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


class PlaceTest(unittest.TestCase):
    """지번 건물 붙이기 — 지번에 건물이 딱 하나일 때만, 점이 그 건물 밖이면 그 건물 대표점으로 옮긴다. 거리 · 펼치기 규칙은 없다."""
    ORIGIN = (127.07932, 37.6164622)

    def east(self, metres):
        """ORIGIN 에서 동쪽으로 metres 미터 간 (경도, 위도)."""
        return (self.ORIGIN[0] + metres / (build.M_PER_DEG_LON * math.cos(math.radians(self.ORIGIN[1]))), self.ORIGIN[1])

    def ell(self):
        """ㄱ자(오목) 건물 — 바깥 상자 가운데(ORIGIN)는 면 밖이다."""
        corner = [(-20, -20), (20, -20), (20, -10), (-10, -10), (-10, 20), (-20, 20), (-20, -20)]
        per_lon = build.M_PER_DEG_LON * math.cos(math.radians(self.ORIGIN[1]))
        ring = [[self.ORIGIN[0] + x / per_lon, self.ORIGIN[1] + y / build.M_PER_DEG_LAT] for x, y in corner]
        return {"type": "Polygon", "coordinates": [ring]}

    def test_label_point_is_inside_even_for_concave_building(self):
        rings = build.polygons_of(self.ell())[0]
        self.assertFalse(build.inside(*self.ORIGIN, rings))   # 바깥 상자 가운데는 밖
        label = build.label_point(rings)
        self.assertTrue(build.inside(*label, rings))
        self.assertGreater(build.edge_gap(*meters(self.ORIGIN, label), [[meters(self.ORIGIN, point) for point in rings[0]]]), 4.5)   # 팔 폭 10 m 가운데쯤
        square_label = build.label_point(build.polygons_of(square(*self.ORIGIN, 10))[0])
        self.assertLess(math.hypot(*meters(self.ORIGIN, square_label)), 0.2)   # 네모는 가운데
        self.assertEqual(label, build.label_point(rings))   # 매번 같다

    def test_homes_count_buildings_by_uid(self):
        shapes = [("U1", square(*self.ORIGIN, 10), "A"), ("U1", square(*self.ORIGIN, 10), "A"),   # 원본 중복 줄 — 한 건물
                  ("U2", square(*self.east(50), 10), "B"), ("U3", square(*self.east(80), 10), "B"),   # 두 건물
                  ("U4", square(*self.east(120), 10), "C")]   # 가게 지번이 아니라 기억하지 않는다
        homes, counts = build.homes_of(iter(shapes), {"A", "B"})
        self.assertEqual(counts, {"A": 1, "B": 2})
        self.assertEqual(list(homes), ["A"])
        self.assertEqual(len(homes["A"]), 1)

    def test_place_moves_only_shops_outside_their_only_building(self):
        home = ("U1", self.ell(), "A")
        others = [("U2", square(*self.east(60), 10), "B"), ("U3", square(*self.east(90), 10), "B"),
                  ("U4", square(*self.east(150), 10), "Z")]
        inside_point = (self.east(-15)[0], self.ORIGIN[1] - 15 / build.M_PER_DEG_LAT)   # ㄱ자 모서리 안(서 15 · 남 15 m)
        lines = [line("안", *inside_point, lot="A"),
                 line("길가", *self.ORIGIN, lot="A"),                       # 제 건물 밖(오목한 데) → 대표점
                 line("남의건물", *self.east(150), lot="A"),                 # 다른 지번(Z) 건물 안이어도 제 건물로
                 line("여럿", *self.east(10), lot="B"),                      # 건물 둘 — 그대로
                 line("없음", *self.east(5), lot="N"),                       # 지번 건물 없음 — 그대로
                 line("새가게", *self.east(60)),                             # 지번 없음 — 남의 건물 안이어도 그대로
                 line("엇갈림", *self.ORIGIN, clash=True)]                   # 두 번호 땅이 다름 — 그대로
        homes, counts = build.homes_of(iter([home, *others]), {"A", "B", "N"})
        tally, features = self.run_place(lines, homes, counts)
        self.assertEqual(tally, {"home_in": 1, "home_moved": 2, "many": 1, "none": 1, "no_lot": 1, "clash": 1})
        spots = {feature["properties"]["name"]: tuple(feature["geometry"]["coordinates"]) for feature in features}
        rings = homes["A"][0]
        label = tuple(round(value, 7) for value in build.label_point(rings))
        self.assertEqual(spots["안"], inside_point)
        self.assertEqual(spots["길가"], label)
        self.assertEqual(spots["남의건물"], label)   # 같은 건물 가게는 한 점에 겹친 채(펼치지 않는다)
        self.assertTrue(build.inside(*label, rings))
        self.assertEqual(spots["여럿"], self.east(10))
        self.assertEqual(spots["없음"], self.east(5))
        self.assertEqual(spots["새가게"], self.east(60))
        self.assertEqual(spots["엇갈림"], self.ORIGIN)
        self.assertTrue(all("lot" not in feature and "clash" not in feature for feature in features))   # 줄 바깥 멤버는 뺀다
        self.assertEqual([feature["properties"]["name"] for feature in features], ["안", "길가", "남의건물", "여럿", "없음", "새가게", "엇갈림"])   # 차례 그대로
        self.assertEqual(self.run_place(lines, homes, counts)[1], features)   # 매번 같다

    def test_place_without_buildings_keeps_every_shop(self):
        lines = [line("가", *self.ORIGIN, lot="A"), line("나", *self.ORIGIN)]
        tally, features = self.run_place(lines, {}, {})
        self.assertEqual(tally, {"home_in": 0, "home_moved": 0, "many": 0, "none": 1, "no_lot": 1, "clash": 0})
        self.assertEqual([tuple(feature["geometry"]["coordinates"]) for feature in features], [self.ORIGIN, self.ORIGIN])

    def test_lots_of_reads_shop_lots(self):
        self.assertEqual(build.lots_of([line("가", *self.ORIGIN, lot="A"), line("나", *self.ORIGIN), "\n"]), {"A"})

    @staticmethod
    def run_place(lines, homes, counts):
        sink = io.StringIO()
        tally = build.place(lines, sink, homes, counts)
        return tally, [json.loads(text) for text in sink.getvalue().splitlines()]


def line(name, lon, lat, lot="", clash=False, **props):
    feature = {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]}, "properties": {"name": name, "cat": "I2", "kind": "I20102", **props}}
    if lot:
        feature["lot"] = lot
    if clash:
        feature["clash"] = True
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
