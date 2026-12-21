"""걷기 OSRM 보충 길(server/osrm-foot-extra.osm) — osmium merge 가 받는 모양인지, 빌드가 extract 앞에서 합치는지,
빌드가 우리 걷기 프로필(server/osrm-foot.lua)을 쓰는지 본다."""

import re
import shutil
import subprocess
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXTRA = ROOT / "server" / "osrm-foot-extra.osm"
BUILD = ROOT / "server" / "osrm-build.sh"
PROFILE = ROOT / "server" / "osrm-foot.lua"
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

    def refs_of(self, note: str) -> list[list[str | None]]:
        """note 에 이 글자가 든 보충 길들의 노드 차례(파일 순서 그대로)."""
        return [[nd.get("ref") for nd in way.iter("nd")] for way in self.osm.iter("way")
                if note in next((tag.get("v", "") for tag in way.iter("tag") if tag.get("k") == "note"), "")]

    def test_nodeul_west_steps_link_the_stop_to_the_plaza(self):
        chain = self.refs_of("노들섬")
        self.assertEqual(len(chain), 3)
        self.assertEqual(chain[0][0], "5549259936", "노들섬 03340 정류장(서쪽 보도) 노드에서 시작")
        self.assertEqual(chain[-1][-1], "7630270346", "광장 · 육교 서쪽 끝 노드에서 끝")
        for before, after in zip(chain, chain[1:]):
            self.assertEqual(before[-1], after[0], "끊김 없이 이어진다")

    def test_seoul_station_west_steps_reach_the_crossing(self):
        # 2층 통로 서쪽 계단 밑 보도(331947399) 끝 → 청파로 신호 횡단보도(1201492608) 동쪽 턱 — 2.8 m 끊김만 잇는다
        self.assertEqual(self.refs_of("서울역"), [["11197892119", "11139418710"]])

    def test_guro_digital_exit1_reaches_the_lane(self):
        # 1번 출구 보도(628716982) 끝 → 서쪽 골목(1414377749) — 5.7 m 끊김만 잇는다
        self.assertEqual(self.refs_of("구로디지털단지"), [["5935944055", "12996820063"]])


class FootBuildMergesTest(unittest.TestCase):
    def test_merge_runs_before_extract(self):
        script = BUILD.read_text(encoding="utf-8")
        self.assertIn("osrm-foot-extra.osm", script)
        self.assertLess(script.index("osmium merge"), script.index("osrm-extract"))

    def test_extract_uses_our_foot_profile(self):
        # 기본 /opt/foot.lua 는 찻길 가운데 선과 공원 길을 같게 봐서 거의 같은 길이면 찻길로 안내했다(2026-12-21 중랑천로)
        script = BUILD.read_text(encoding="utf-8")
        self.assertIn('PROFILE="$(cd "$(dirname "$0")" && pwd)/osrm-foot.lua"', script)
        self.assertIn('-v "$PROFILE":/opt/syung-foot.lua:ro', script)
        self.assertIn("osrm-extract -p /opt/syung-foot.lua", script)
        self.assertNotIn("-p /opt/foot.lua", script)


class FootProfileTest(unittest.TestCase):
    """server/osrm-foot.lua — 큰 찻길은 고르기 비용(weight)만 비싸게, 걷는 시간(duration)은 기본 그대로."""

    def setUp(self):
        self.lua = PROFILE.read_text(encoding="utf-8")

    def test_weight_is_rate_based_not_duration(self):
        self.assertIn("weight_name                   = 'routability'", self.lua)
        self.assertNotIn("weight_name                   = 'duration'", self.lua)
        self.assertIn("turn.weight = turn.duration", self.lua, "회전 weight 를 직접 적어야 duration 과 같은 값")

    def test_only_big_roads_cost_more(self):
        big = re.search(r"local BIG_ROAD = Set \{([^}]*)\}", self.lua)
        assert big is not None
        self.assertEqual(re.findall(r"'(\w+)'", big.group(1)), ["primary", "primary_link", "secondary", "secondary_link"])
        cost = re.search(r"local BIG_ROAD_COST = ([0-9.]+)", self.lua)
        assert cost is not None
        self.assertTrue(1 < float(cost.group(1)) < 1.5, "공원 길로 옮길 만큼 · 다른 걷기 길이 크게 늘지 않을 만큼")

    def test_walking_speeds_stay_the_osrm_default(self):
        # 걷는 시간(duration)은 기본 프로필 그대로 — 모든 길 5 km/h
        self.assertIn("local walking_speed = 5", self.lua)
        speeds = self.lua[self.lua.index("highway = {"):self.lua.index("railway = {")]
        self.assertEqual(set(re.findall(r"=\s*(\w+),", speeds)), {"walking_speed"})

    def test_every_way_gets_a_rate(self):
        self.assertIn("syung_rates(way, result, data)", self.lua[self.lua.index("WayHandlers.run(profile, way, result, data, handlers)"):])
        self.assertIn("result.forward_rate = result.forward_speed / 3.6 / cost", self.lua)
        self.assertIn("result.backward_rate = result.backward_speed / 3.6 / cost", self.lua)
        # duration 이 정해진 길(페리)은 rate 대신 weight = 그 시간
        rates = self.lua[self.lua.index("function syung_rates"):]
        self.assertLess(rates.index("result.weight = result.duration"), rates.index("result.forward_rate"))


# 가짜 도구 — 실제로 받거나 빌드하지 않고 빌드 스크립트의 바꿔 끼우기 차례만 본다
FAKE_CURL = """#!/bin/bash
echo curl >> "$CALLS"
while [ $# -gt 0 ]; do [ "$1" = -o ] && { echo raw > "$2"; }; shift; done
"""
FAKE_OSMIUM = """#!/bin/bash
echo osmium >> "$CALLS"
while [ $# -gt 0 ]; do [ "$1" = -o ] && { echo new-pbf > "$2"; }; shift; done
"""
FAKE_DOCKER = """#!/bin/bash
[ "$1" = pull ] && exit 0
mount=""; step=""
while [ $# -gt 0 ]; do
  case "$1" in -v) case "$2" in *:/data) mount="${2%%:/data}";; esac; shift;; osrm-*) step="$1";; esac
  shift
done
echo "$step" >> "$CALLS"
[ "$step" = "$FAIL_STEP" ] && exit 3
echo "new-$step" > "$mount/south-korea-latest.osrm.${step#osrm-}"
"""


class FootBuildSwapTest(unittest.TestCase):
    """빌드는 임시 폴더에서 끝까지 하고, 다 성공했을 때만 원래 자리로 바꿔 끼운다."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.osrm = self.tmp / "osrm"
        self.osrm.mkdir()
        for name in ("south-korea-latest.osm.pbf", "south-korea-latest.osrm.extract", "south-korea-latest.osrm.partition"):
            (self.osrm / name).write_text("old\n", encoding="utf-8")
        self.bin = self.tmp / "bin"
        self.bin.mkdir()
        self.calls = self.tmp / "calls"

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def run_build(self, tools: tuple[str, ...] = ("curl", "osmium", "docker"), fail_step: str = "") -> subprocess.CompletedProcess[str]:
        bodies = {"curl": FAKE_CURL, "osmium": FAKE_OSMIUM, "docker": FAKE_DOCKER}
        for tool in tools:
            path = self.bin / tool
            path.write_text(bodies[tool], encoding="utf-8")
            path.chmod(0o755)
        # 가짜 도구 + 기본 명령만(실제 osmium · docker 가 있어도 안 보이게)
        for real in ("mktemp", "rm", "mv", "ls", "date", "dirname", "cat"):
            found = shutil.which(real)
            if found and not (self.bin / real).exists():
                (self.bin / real).symlink_to(found)
        env = {"PATH": str(self.bin), "OSRM_DIR": str(self.osrm), "CALLS": str(self.calls), "FAIL_STEP": fail_step}
        bash = shutil.which("bash") or "/bin/bash"
        return subprocess.run([bash, str(BUILD)], env=env, capture_output=True, text=True, timeout=30)

    def contents(self) -> dict[str, str]:
        return {path.name: path.read_text(encoding="utf-8").strip() for path in self.osrm.iterdir() if path.is_file()}

    def leftovers(self) -> list[str]:
        return [path.name for path in self.osrm.iterdir() if path.name.startswith("build.")]

    def test_success_swaps_in_every_built_file(self):
        done = self.run_build()
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(self.contents(), {
            "south-korea-latest.osm.pbf": "new-pbf",
            "south-korea-latest.osrm.extract": "new-osrm-extract",
            "south-korea-latest.osrm.partition": "new-osrm-partition",
            "south-korea-latest.osrm.customize": "new-osrm-customize",
        })
        self.assertEqual(self.leftovers(), [], "임시 폴더는 치운다")

    def test_failure_mid_build_keeps_the_old_data(self):
        done = self.run_build(fail_step="osrm-partition")
        self.assertNotEqual(done.returncode, 0)
        self.assertEqual(self.contents(), {
            "south-korea-latest.osm.pbf": "old",
            "south-korea-latest.osrm.extract": "old",
            "south-korea-latest.osrm.partition": "old",
        }, "반쯤 지은 파일이 원래 자리에 섞이지 않는다")
        self.assertEqual(self.leftovers(), [])
        self.assertNotIn("osrm-customize", self.calls.read_text(encoding="utf-8"))

    def test_missing_osmium_stops_before_download(self):
        done = self.run_build(tools=("curl", "docker"))
        self.assertNotEqual(done.returncode, 0)
        self.assertIn("osmium", done.stderr)
        self.assertFalse(self.calls.exists(), "아무것도 받기 전에 멈춘다")
        self.assertEqual(set(self.contents().values()), {"old"})
        self.assertEqual(self.leftovers(), [])


if __name__ == "__main__":
    unittest.main()
