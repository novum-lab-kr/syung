"""건물 벡터 타일: MBTiles 읽기(store) · 줌 범위 · gzip(services) · /api/buildings 주소(routes/http)."""
import gzip
import http.client
import os
import shutil
import sqlite3
import tempfile
import threading
import unittest
from pathlib import Path
from types import SimpleNamespace

from server.routes import http as http_routes
from server.services.buildings import BuildingTileService
from server.services.vector_tiles import _bounds
from server.store.mbtiles import MBTilesFile

PBF = b"\x1a\x08building"   # 내용은 보지 않는다 — 바이트가 그대로 가는지만


def make_mbtiles(path, tiles):
    """tiles: {(z, x, y_xyz): 바이트} → TMS 행으로 뒤집어 담는다(tippecanoe 처럼)."""
    connection = sqlite3.connect(path)
    with connection:
        connection.execute("CREATE TABLE tiles (zoom_level integer, tile_column integer, tile_row integer, tile_data blob)")
        connection.executemany("INSERT INTO tiles VALUES (?, ?, ?, ?)",
                               [(zoom, x, (1 << zoom) - 1 - y, data) for (zoom, x, y), data in tiles.items()])
    connection.close()


class TileFileTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.path = self.dir / "kr-buildings.mbtiles"

    def test_missing_file_is_none(self):
        self.assertIsNone(MBTilesFile(self.path).tile(14, 1, 1))

    def test_reads_xyz_by_flipping_tms_row_and_empty_when_absent(self):
        make_mbtiles(self.path, {(14, 13970, 6344): b"seoul"})
        store = MBTilesFile(self.path)
        self.assertEqual(store.tile(14, 13970, 6344), b"seoul")
        self.assertEqual(store.tile(14, 13970, 6345), b"")

    def test_reopens_when_file_is_swapped_by_rename(self):
        make_mbtiles(self.path, {(14, 1, 1): b"old"})
        store = MBTilesFile(self.path)
        self.assertEqual(store.tile(14, 1, 1), b"old")
        fresh = self.dir / "kr-buildings.mbtiles.new"
        make_mbtiles(fresh, {(14, 1, 1): b"new-version"})
        os.replace(fresh, self.path)
        self.assertEqual(store.tile(14, 1, 1), b"new-version")

    def test_describe_gives_a_version_that_changes_with_the_file_and_metadata(self):
        self.assertIsNone(MBTilesFile(self.path).describe())
        make_mbtiles(self.path, {(14, 1, 1): b"old"})
        store = MBTilesFile(self.path)
        version, metadata = store.describe()
        self.assertRegex(version, r"^[0-9a-f]{12}$")
        self.assertEqual(metadata, {})   # metadata 표가 없어도 판은 있다
        self.assertEqual(store.describe()[0], version)   # 같은 파일이면 같은 판
        fresh = self.dir / "kr-buildings.mbtiles.new"
        make_mbtiles(fresh, {(14, 1, 1): b"new-version"})
        connection = sqlite3.connect(fresh)
        with connection:
            connection.execute("CREATE TABLE metadata (name text, value text)")
            connection.executemany("INSERT INTO metadata VALUES (?, ?)", [("name", "kr-buildings"), ("bounds", "126,37,127,38")])
        connection.close()
        os.replace(fresh, self.path)
        new_version, metadata = store.describe()
        self.assertNotEqual(new_version, version)
        self.assertEqual(metadata, {"name": "kr-buildings", "bounds": "126,37,127,38"})

    def test_bounds_are_read_only_when_they_make_sense(self):
        self.assertEqual(_bounds("126.5,37.2,127.3,37.8"), [126.5, 37.2, 127.3, 37.8])
        for text in (None, "", "1,2,3", "a,b,c,d", "127,37,126,38", "126,38,127,37", "-181,0,0,1", "0,-91,1,0"):
            self.assertIsNone(_bounds(text), text)

    def test_not_a_tile_file_is_none(self):
        self.path.write_bytes(b"not sqlite")
        self.assertIsNone(MBTilesFile(self.path).tile(14, 1, 1))


class FakeTiles:
    def __init__(self, data):
        self.data = data

    def tile(self, zoom, x, y):
        return self.data

    def describe(self):
        return None if self.data is None else ("0123456789ab", {})


class ServiceTest(unittest.TestCase):
    def test_out_of_zoom_range_is_empty_without_reading(self):
        service = BuildingTileService(FakeTiles(None))
        for zoom in (12, 15):
            result = service.tile(zoom, 0, 0, True)
            self.assertTrue(result.found)
            self.assertEqual(result.data, b"")

    def test_missing_file_is_not_found(self):
        self.assertFalse(BuildingTileService(FakeTiles(None)).tile(14, 0, 0, True).found)

    def test_gzip_tile_passes_through_or_is_unpacked(self):
        packed = gzip.compress(PBF)
        service = BuildingTileService(FakeTiles(packed))
        self.assertEqual((service.tile(14, 0, 0, True).data, service.tile(14, 0, 0, True).gzipped), (packed, True))
        self.assertEqual((service.tile(14, 0, 0, False).data, service.tile(14, 0, 0, False).gzipped), (PBF, False))

    def test_plain_tile_is_sent_plain(self):
        result = BuildingTileService(FakeTiles(PBF)).tile(13, 0, 0, True)
        self.assertEqual((result.data, result.gzipped), (PBF, False))


class RouteTest(unittest.TestCase):
    def setUp(self):
        self.tiles = FakeTiles(gzip.compress(PBF))
        services = SimpleNamespace(buildings=BuildingTileService(self.tiles), live=None, bus=None, arrivals=None)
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

    def test_gzip_client_gets_stored_gzip(self):
        status, headers, body = self.request("/api/buildings/14/13970/6344.pbf", headers={"Accept-Encoding": "gzip, br"})
        self.assertEqual(status, 200)
        self.assertEqual(headers["Content-Type"], "application/x-protobuf")
        self.assertEqual(headers["Content-Encoding"], "gzip")
        self.assertEqual(headers["Cache-Control"], "public, max-age=86400")
        self.assertEqual(gzip.decompress(body), PBF)

    def test_plain_client_gets_unpacked(self):
        status, headers, body = self.request("/api/buildings/14/13970/6344.pbf?v=1")
        self.assertEqual(status, 200)
        self.assertNotIn("Content-Encoding", headers)
        self.assertEqual(body, PBF)

    def test_empty_tile_and_out_of_zoom_are_204(self):
        self.tiles.data = b""
        self.assertEqual(self.request("/api/buildings/14/0/0.pbf")[:1], (204,))
        self.assertEqual(self.request("/api/buildings/10/0/0.pbf")[0], 204)

    def test_bad_address_is_400_and_missing_file_is_503(self):
        for path in ("/api/buildings/14/1/x.pbf", "/api/buildings/14/1/1.png", "/api/buildings/2/4/0.pbf", "/api/buildings/30/0/0.pbf"):
            with self.subTest(path=path):
                status, _, body = self.request(path)
                self.assertEqual(status, 400)
                self.assertIn(b'"code":"bad_tile"', body)
        self.tiles.data = None
        status, _, body = self.request("/api/buildings/14/0/0.pbf")
        self.assertEqual(status, 503)
        self.assertIn(b'"code":"unavailable"', body)

    def test_preflight_is_allowed_for_tile_paths(self):
        self.assertNotEqual(self.request("/api/buildings/14/0/0.pbf", method="OPTIONS")[0], 501)
        self.assertEqual(self.request("/api/buildingsX", method="OPTIONS")[0], 501)


if __name__ == "__main__":
    unittest.main()
