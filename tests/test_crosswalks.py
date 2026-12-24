"""횡단보도 벡터 타일: 줌 범위(services/crosswalks) · /api/crosswalks 주소 · tiles.json(routes/http). MBTiles 읽기 · gzip 은 test_buildings 가 본다(같은 코드)."""
import gzip
import http.client
import json
import threading
import unittest
from types import SimpleNamespace

from server.routes import http as http_routes
from server.services.crosswalks import CrosswalkTileService

PBF = b"\x1a\x08crosswalk"   # 내용은 보지 않는다 — 바이트가 그대로 가는지만
VERSION = "abcdef012345"


class FakeTiles:
    def __init__(self, data):
        self.data = data
        self.asked = []

    def tile(self, zoom, x, y):
        self.asked.append((zoom, x, y))
        return self.data

    def describe(self):
        if self.data is None:
            return None
        return VERSION, {"name": "kr-crosswalks", "attribution": "서울시 교통안전시설물 횡단보도 + OpenStreetMap 횡단선",
                         "bounds": "125.9,35.9,129.4,38.6"}


class ServiceTest(unittest.TestCase):
    def test_only_zoom_14_is_read(self):
        tiles = FakeTiles(gzip.compress(PBF))
        service = CrosswalkTileService(tiles)
        for zoom in (13, 15):
            result = service.tile(zoom, 0, 0, True)
            self.assertEqual((result.found, result.data), (True, b""))
        self.assertTrue(service.tile(14, 0, 0, True).data)
        self.assertEqual(tiles.asked, [(14, 0, 0)])


class RouteTest(unittest.TestCase):
    def setUp(self):
        self.crosswalks = FakeTiles(gzip.compress(PBF))
        services = SimpleNamespace(crosswalks=CrosswalkTileService(self.crosswalks), live=None, bus=None, arrivals=None)
        server = http_routes.Server(("127.0.0.1", 0), http_routes.make_handler(services, 20))
        worker = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True)
        worker.start()

        def close():
            server.shutdown()
            server.server_close()
            worker.join(timeout=2)

        self.addCleanup(close)
        self.address = server.server_address

    def request(self, path, method="GET", headers=None):
        connection = http.client.HTTPConnection(*self.address, timeout=3)
        try:
            connection.request(method, path, headers=headers or {})
            response = connection.getresponse()
            return response.status, dict(response.getheaders()), response.read()
        finally:
            connection.close()

    def test_tile_is_served_gzip_or_plain(self):
        status, headers, body = self.request("/api/crosswalks/14/13970/6344.pbf", headers={"Accept-Encoding": "gzip"})
        self.assertEqual((status, headers["Content-Type"], headers["Content-Encoding"]), (200, "application/x-protobuf", "gzip"))
        self.assertEqual(headers["Cache-Control"], "public, max-age=86400")
        self.assertEqual(gzip.decompress(body), PBF)
        status, headers, body = self.request("/api/crosswalks/14/13970/6344.pbf")
        self.assertEqual((status, body), (200, PBF))
        self.assertNotIn("Content-Encoding", headers)

    def test_empty_bad_and_missing(self):
        self.assertEqual(self.request("/api/crosswalks/15/0/0.pbf")[0], 204)
        status, _, body = self.request("/api/crosswalks/14/1/x.pbf")
        self.assertEqual(status, 400)
        self.assertIn(b'"code":"bad_tile"', body)
        self.assertIn(b"/api/crosswalks/{z}/{x}/{y}.pbf", body)
        self.crosswalks.data = None
        status, _, body = self.request("/api/crosswalks/14/0/0.pbf")
        self.assertEqual(status, 503)
        self.assertIn(b'"code":"unavailable"', body)
        self.assertIn("횡단보도 자료".encode(), body)

    def test_tile_json_and_versioned_address(self):
        status, _, body = self.request("/api/crosswalks/tiles.json")
        self.assertEqual(status, 200)
        tile_json = json.loads(body)
        self.assertEqual(tile_json["tiles"], [f"/api/crosswalks/{VERSION}/{{z}}/{{x}}/{{y}}.pbf"])
        self.assertEqual((tile_json["minzoom"], tile_json["maxzoom"], tile_json["name"]), (14, 14, "kr-crosswalks"))
        self.assertEqual(tile_json["bounds"], [125.9, 35.9, 129.4, 38.6])
        self.assertEqual(tile_json["vector_layers"], [{"id": "crosswalk", "fields": {}}])
        status, headers, body = self.request(f"/api/crosswalks/{VERSION}/14/13970/6344.pbf")
        self.assertEqual((status, body, headers["Cache-Control"]), (200, PBF, "public, max-age=31536000, immutable"))

    def test_preflight_is_allowed(self):
        self.assertNotEqual(self.request("/api/crosswalks/14/0/0.pbf", method="OPTIONS")[0], 501)


if __name__ == "__main__":
    unittest.main()
