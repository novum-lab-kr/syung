"""가게 타일: 자료 만들기(pipeline/build_kr_shops.py — CSV 한 줄 → 칸 · 겹침 · 시도 고르기)와 /api/shops 주소(routes/http).

tippecanoe 는 부르지 않는다. 칸 name · branch · cat · kind · floor 는 웹 가게 층이 읽는 계약이다.
"""
import csv
import gzip
import http.client
import io
import json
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

HEADER = ["상가업소번호", "상호명", "지점명", "상권업종대분류코드", "상권업종대분류명", "상권업종소분류코드", "층정보", "경도", "위도"]


def row(name="슝분식", branch="", cat="I2", kind="I21201", floor="1", lon="127.0276", lat="37.4979"):
    return dict(zip(HEADER, ["MA0001", name, branch, cat, "음식", kind, floor, lon, lat]))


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
        self.assertEqual(counts, (2, 1, 1))   # 쓴 것 · 겹침 · 뺀 것
        features = [json.loads(line) for line in sink.getvalue().splitlines()]
        self.assertEqual([feature["properties"].get("branch") for feature in features], [None, "2호점"])
        self.assertEqual(features[0]["geometry"], {"type": "Point", "coordinates": [127.0276, 37.4979]})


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
