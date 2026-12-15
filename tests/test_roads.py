"""도로 면 벡터 타일: 줌 범위(services/roads) · /api/roads 주소(routes/http). MBTiles 읽기 · gzip 은 test_buildings 가 본다(같은 코드)."""
import gzip
import http.client
import json
import threading
import unittest
from types import SimpleNamespace

from server.routes import http as http_routes
from server.services.roads import RoadTileService

PBF = b"\x1a\x04road"   # 내용은 보지 않는다 — 바이트가 그대로 가는지만


VERSION = "0123456789ab"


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
        return VERSION, {"name": "kr-roads", "attribution": "국토교통부", "bounds": "126.5,37.2,127.3,37.8"}


class ServiceTest(unittest.TestCase):
    def test_only_zoom_13_and_14_are_read(self):
        tiles = FakeTiles(gzip.compress(PBF))
        service = RoadTileService(tiles)
        for zoom in (12, 15):
            result = service.tile(zoom, 0, 0, True)
            self.assertEqual((result.found, result.data), (True, b""))
        self.assertTrue(service.tile(13, 0, 0, True).data)
        self.assertTrue(service.tile(14, 0, 0, True).data)
        self.assertEqual([zoom for zoom, _, _ in tiles.asked], [13, 14])


class RouteTest(unittest.TestCase):
    def setUp(self):
        self.roads = FakeTiles(gzip.compress(PBF))
        self.buildings = FakeTiles(None)   # 건물 파일이 없어도 도로 주소는 따로 산다
        services = SimpleNamespace(roads=RoadTileService(self.roads), buildings=RoadTileService(self.buildings),
                                   live=None, bus=None, arrivals=None)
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
        status, headers, body = self.request("/api/roads/14/13970/6344.pbf", headers={"Accept-Encoding": "gzip"})
        self.assertEqual((status, headers["Content-Type"], headers["Content-Encoding"]), (200, "application/x-protobuf", "gzip"))
        self.assertEqual(headers["Cache-Control"], "public, max-age=86400")
        self.assertEqual(gzip.decompress(body), PBF)
        status, headers, body = self.request("/api/roads/14/13970/6344.pbf")
        self.assertEqual((status, body), (200, PBF))
        self.assertNotIn("Content-Encoding", headers)
        self.assertEqual(self.roads.asked[0], (14, 13970, 6344))
        self.assertEqual(self.request("/api/buildings/14/13970/6344.pbf")[0], 503)

    def test_empty_bad_and_missing(self):
        self.assertEqual(self.request("/api/roads/16/0/0.pbf")[0], 204)
        status, _, body = self.request("/api/roads/14/1/x.pbf")
        self.assertEqual(status, 400)
        self.assertIn(b'"code":"bad_tile"', body)
        self.assertIn("/api/roads/{z}/{x}/{y}.pbf".encode(), body)
        self.roads.data = None
        status, _, body = self.request("/api/roads/14/0/0.pbf")
        self.assertEqual(status, 503)
        self.assertIn(b'"code":"unavailable"', body)
        self.assertIn("도로 자료".encode(), body)

    def test_tile_json_points_at_the_versioned_address(self):
        status, headers, body = self.request("/api/roads/tiles.json")
        self.assertEqual((status, headers["Content-Type"]), (200, "application/json; charset=utf-8"))
        self.assertEqual(headers["Cache-Control"], "public, max-age=30")
        tile_json = json.loads(body)
        self.assertEqual(tile_json["tiles"], [f"/api/roads/{VERSION}/{{z}}/{{x}}/{{y}}.pbf"])
        self.assertEqual((tile_json["version"], tile_json["minzoom"], tile_json["maxzoom"]), (VERSION, 13, 14))
        self.assertEqual((tile_json["name"], tile_json["attribution"]), ("kr-roads", "국토교통부"))
        self.assertEqual(tile_json["bounds"], [126.5, 37.2, 127.3, 37.8])
        self.assertEqual(tile_json["vector_layers"], [{"id": "road", "fields": {}}])
        self.roads.data = None
        status, _, body = self.request("/api/roads/tiles.json")
        self.assertEqual(status, 503)
        self.assertIn(b'"code":"unavailable"', body)

    def test_versioned_tile_is_immutable_only_for_the_current_version(self):
        status, headers, body = self.request(f"/api/roads/{VERSION}/14/13970/6344.pbf")
        self.assertEqual((status, body), (200, PBF))
        self.assertEqual(headers["Cache-Control"], "public, max-age=31536000, immutable")
        status, headers, body = self.request("/api/roads/ffffffffffff/14/13970/6344.pbf")
        self.assertEqual((status, body), (200, PBF))   # 옛 판도 지금 자료를 준다 — 짧게만 묵힌다
        self.assertEqual(headers["Cache-Control"], "public, max-age=300")
        status, headers, _ = self.request(f"/api/roads/{VERSION}/16/0/0.pbf")
        self.assertEqual((status, headers["Cache-Control"]), (204, "public, max-age=31536000, immutable"))
        self.assertEqual(self.request("/api/roads/0123456789AB/14/0/0.pbf")[0], 400)   # 판은 소문자 12자
        self.assertEqual(self.request("/api/roads/0123/14/0/0.pbf")[0], 400)

    def test_preflight_is_allowed(self):
        self.assertNotEqual(self.request("/api/roads/14/0/0.pbf", method="OPTIONS")[0], 501)
        self.assertEqual(self.request("/api/roadsX", method="OPTIONS")[0], 501)


if __name__ == "__main__":
    unittest.main()
