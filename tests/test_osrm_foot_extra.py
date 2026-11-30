"""걷기 OSRM 보충 길(server/osrm-foot-extra.osm) — osmium merge 가 받는 모양인지, 빌드가 extract 앞에서 합치는지 본다."""

import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXTRA = ROOT / "server" / "osrm-foot-extra.osm"
BUILD = ROOT / "server" / "osrm-build.sh"
NEW_ID = 9_000_000_000_000          # 이보다 큰 id 만 새로 만든다(실제 OSM id 와 안 겹치게)
WALKABLE = {"footway", "steps", "path", "pedestrian"}


class FootExtraFileTest(unittest.TestCase):
    def setUp(self):
        self.osm = ET.parse(EXTRA).getroot()

    def test_nodes_then_ways_each_sorted_by_id(self):
        kinds = [child.tag for child in self.osm]
        self.assertEqual(kinds, sorted(kinds, key=lambda tag: ("node", "way").index(tag)), "노드 → 길 차례(osmium merge 는 정렬된 입력만)")
        for tag in ("node", "way"):
            ids = [int(child.get("id", "0")) for child in self.osm.iter(tag)]
            self.assertEqual(ids, sorted(set(ids)), f"{tag} id 오름차순 · 겹침 없음")

    def test_new_objects_use_reserved_ids_and_versions(self):
        for child in self.osm:
            self.assertGreater(int(child.get("id", "0")), NEW_ID)
            self.assertEqual(child.get("version"), "1")

    def test_ways_are_walkable_and_join_the_osm_network(self):
        new_nodes = {child.get("id") for child in self.osm.iter("node")}
        for way in self.osm.iter("way"):
            refs = [nd.get("ref", "") for nd in way.iter("nd")]
            tags = {tag.get("k"): tag.get("v") for tag in way.iter("tag")}
            self.assertGreaterEqual(len(refs), 2)
            self.assertIn(tags.get("highway"), WALKABLE)
            self.assertTrue(tags.get("note", "").startswith("syung 보충"), "보충 길은 note 로 표시")
            for ref in refs:
                self.assertTrue(ref in new_nodes or 0 < int(ref) < NEW_ID, ref)
        referenced = {nd.get("ref") for nd in self.osm.iter("nd")}
        self.assertTrue(any(int(ref or "0") < NEW_ID for ref in referenced), "기존 OSM 노드에 이어져야 길이 닿는다")
        self.assertLessEqual(new_nodes, referenced, "쓰지 않는 새 노드 없음")

    def test_nodeul_west_steps_link_the_stop_to_the_plaza(self):
        chain = [[nd.get("ref") for nd in way.iter("nd")] for way in self.osm.iter("way")]
        self.assertEqual(chain[0][0], "5549259936", "노들섬 03340 정류장(서쪽 보도) 노드에서 시작")
        self.assertEqual(chain[-1][-1], "7630270346", "광장 · 육교 서쪽 끝 노드에서 끝")
        for before, after in zip(chain, chain[1:]):
            self.assertEqual(before[-1], after[0], "끊김 없이 이어진다")


class FootBuildMergesTest(unittest.TestCase):
    def test_merge_runs_before_extract(self):
        script = BUILD.read_text(encoding="utf-8")
        self.assertIn("osrm-foot-extra.osm", script)
        self.assertLess(script.index("osmium merge"), script.index("osrm-extract"))


if __name__ == "__main__":
    unittest.main()
