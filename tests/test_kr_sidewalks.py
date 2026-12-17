"""인도 면 타일 자료 만들기(pipeline/build_kr_sidewalks.py): 칸 없이 도형만 · 겹쳐 등록된 면 · 빈 면 걸러 내기.

tippecanoe · ogr2ogr 는 부르지 않는다. 층 이름 sidewalk · 칸 없음은 웹이 읽는 계약이다(server/services/sidewalks.py 와 같게).
"""
import io
import json
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
import build_kr_sidewalks as build

from server.services import sidewalks as service


def box(west, south, size=0.0001):
    return {"type": "Polygon", "coordinates": [[[west, south], [west + size, south], [west + size, south + size],
                                                [west, south + size], [west, south]]]}


class ContractTest(unittest.TestCase):
    def test_layer_and_zoom_match_the_server(self):
        self.assertEqual(build.LAYER, service.LAYER)
        self.assertEqual((build.ZOOM, build.ZOOM), (service.MIN_ZOOM, service.MAX_ZOOM))


class FeedTest(unittest.TestCase):
    def test_writes_shape_only_and_skips_duplicates_and_empty(self):
        rows = [box(127.0, 37.5), box(127.0, 37.5), box(127.001, 37.5),
                {"type": "Polygon", "coordinates": [[[127, 37.5], [127, 37.5], [127, 37.5], [127, 37.5]]]}, None]
        lines = "".join("\x1e" + json.dumps({"type": "Feature", "geometry": geometry, "properties": {"gid": 1}}) + "\n" for geometry in rows)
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
        with patch.object(build, "shps_in", lambda _path: ["ngii_tn_ftpth_bndry_11_202607.shp"]), patch.object(subprocess, "Popen", FakeProc):
            written, skipped = build.feed("ogr2ogr", Path("x.zip"), sink, set())
        self.assertEqual((written, skipped), (2, 2))
        self.assertIn('"ngii_tn_ftpth_bndry_11_202607"', commands[0][commands[0].index("-sql") + 1])
        self.assertIn("OGR_ORGANIZE_POLYGONS", commands[0])
        features = [json.loads(line) for line in sink.getvalue().splitlines()]
        self.assertEqual([feature["properties"] for feature in features], [{}, {}])


if __name__ == "__main__":
    unittest.main()
