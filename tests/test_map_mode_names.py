"""서버가 타고 가기 기록에서 받는 지도 모드 id(server/services/debug.py MAP_MODES)가 웹 모드 목록과 같은지.

웹 모드는 web/modes/<폴더>/index.mts 의 `id: '…'` 이고, 본체(web/maplibre_runtime.mts)의 createModeRegistry 에 모두 넣는다.
웹에 모드를 더하거나 빼면 이 시험이 MAP_MODES 도 고치라고 알린다.
"""
from __future__ import annotations

import re
import unittest
from pathlib import Path

from server.services.debug import MAP_MODES

ROOT = Path(__file__).resolve().parent.parent
MODE_ID = re.compile(r"^\s*id:\s*'([a-z0-9_-]+)'", re.MULTILINE)


class MapModeNamesTest(unittest.TestCase):
    def test_server_list_matches_web_modes(self):
        web_ids = [found for path in sorted((ROOT / "web" / "modes").glob("*/index.mts")) for found in MODE_ID.findall(path.read_text())]
        self.assertIn("basic", web_ids)
        self.assertEqual(len(web_ids), len(set(web_ids)), "웹 모드 id 가 겹친다")
        self.assertEqual(set(MAP_MODES), set(web_ids), "web/modes 의 id 와 server/services/debug.py MAP_MODES 를 맞춘다")


if __name__ == "__main__":
    unittest.main()
