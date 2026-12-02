"""걷기 우회 점검 스크립트(pipeline/walk_detour_check.py — 2026-12-02): 전(끝점 그대로) · 후(서버 셈의 길 후보 고르기)를 같은 가짜 OSRM 으로 잰다."""

from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path
from unittest.mock import patch

from server.services import journey_graph as graph
from tests.test_journey_walk_snap import DEST, START, _Osrm

_spec = importlib.util.spec_from_file_location("walk_detour_check", Path(__file__).resolve().parent.parent / "pipeline" / "walk_detour_check.py")
assert _spec and _spec.loader
check = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(check)


class WalksTest(unittest.TestCase):
    def test_before_is_the_dead_end_and_after_is_the_road(self):
        # 아차산 입구(DEST) → 아차산역 쪽(START): 전에는 막다른 산길(1323.7 초 × 1.4 m), 뒤에는 영화사로(628.2 초 × 1.4 m + 붙인 13.5 m)
        with patch.object(graph, "OSRM", _Osrm()):
            before = check.walks(DEST, [START], fixed=True)
            after = check.walks(DEST, [START], fixed=False)
        self.assertAlmostEqual(before[0], 1323.7 * 1.4, places=1)
        self.assertAlmostEqual(after[0], 628.2 * 1.4 + 13.5, places=1)

    def test_places_pair_with_exits_within_a_kilometre(self):
        groups = check.pairs_place_exit([{"name": "아차산 입구", "lat": DEST[0], "lng": DEST[1]}])
        self.assertEqual(groups[0][0], "아차산 입구")
        self.assertTrue(all(check.MIN_STRAIGHT_M <= graph._meters(DEST, spot) <= check.PLACE_RADIUS_M for _, spot in groups[0][2]))


if __name__ == "__main__":
    unittest.main()
