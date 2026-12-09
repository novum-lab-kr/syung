"""역 · 노선 외국어 이름(pipeline/build_station_names.py → data/station_names.json · web/i18n/names/<언어>.json).

맞추기 규칙은 작은 가짜 자료로, 만든 파일은 서로 맞는지(웹 파일 넷이 서버 정본과 같은 키 · 같은 값)를 본다. OpenCC 는 부르지 않는다.
"""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
import build_station_names as names  # noqa: E402


def row(line: str, name: str, en: str, ja: str = "カ", zh: str = "字") -> dict[str, str]:
    return {"LINE_NUM": line, "FR_CODE": "", "STATION_NM": name, "STATION_NM_ENG": en, "STATION_NM_JPN": ja, "STATION_NM_CHN": zh}


def fake_convert(text: str, mode: str) -> str:
    return f"{mode}:{text}"


class BuildTest(unittest.TestCase):
    def build(self, nodes: list[dict[str, object]], rows: list[dict[str, str]]) -> dict[str, object]:
        metro = {"nodes": nodes, "lines": {line: [] for line in names.LINE_NAMES}}
        return names.build(metro, {"fetched": "2026-12-09", "rows": rows}, fake_convert)

    def test_matching_rules(self):
        data = self.build(
            [{"name": "구의", "lines": ["2호선"]}, {"name": "시청.용인대", "lines": ["에버라인선"]},
             {"name": "당고개", "lines": ["4호선"]}, {"name": "화전", "lines": ["경의중앙선"]}],
            [row("02호선", "구의(광진구청)", "Guui"), row("용인경전철", "시청·용인대", "Civic Center"),
             row("04호선", "불암산", "Buramsan")])
        stations = data["stations"]
        self.assertEqual({name: value["en"] for name, value in stations.items()},
                         {"구의": "Guui", "시청.용인대": "Civic Center", "당고개": "Buramsan"})
        self.assertEqual(data["missing"], ["화전"])
        self.assertEqual(stations["구의"]["zh-Hans"], "t2s:字")
        self.assertEqual(stations["구의"]["zh-Hant"], "s2t:字")

    def test_line_rank_and_katakana(self):
        data = self.build([{"name": "검암", "lines": ["공항철도", "인천2호선"]}],
                          [row("인천2호선", "검암", "Geom-am", ja="黔岩"), row("공항철도", "검암", "Geomam", ja="コマム"),
                           row("02호선", "검암", "Other line")])
        self.assertEqual((data["stations"]["검암"]["en"], data["stations"]["검암"]["ja"]), ("Geom-am", "コマム"))

    def test_clean(self):
        self.assertEqual(names.clean("Seoul Nat`l Univ. "), "Seoul Nat'l Univ.")
        self.assertEqual(names.clean("仁荷大学\xa0"), "仁荷大学")
        self.assertEqual(names.clean("Dongdaemun History  Culture Park"), "Dongdaemun History & Culture Park")


class FilesTest(unittest.TestCase):
    def test_web_files_match_server_data(self):
        data = json.loads((ROOT / "data/station_names.json").read_text(encoding="utf-8"))
        metro = json.loads(names.METRO.read_text(encoding="utf-8"))
        self.assertEqual(sorted(data["lines"]), sorted(metro["lines"]))
        known = {node["name"] for node in metro["nodes"]}
        self.assertEqual(sorted(set(data["stations"]) | set(data["missing"])), sorted(known))
        for lang, body in names.web_files(data).items():
            on_disk = json.loads((names.WEB / f"{lang}.json").read_text(encoding="utf-8"))
            self.assertEqual(on_disk, body, lang)

    def test_source_name_fixes(self):
        data = json.loads((ROOT / "data/station_names.json").read_text(encoding="utf-8"))
        self.assertEqual((data["stations"]["이천"]["ja"], data["stations"]["숭의"]["zh-Hans"], data["stations"]["숭의"]["zh-Hant"]),
                         ("イチョン", "崇义", "崇義"))

    def test_traditional_keeps_place_characters(self):
        data = json.loads((ROOT / "data/station_names.json").read_text(encoding="utf-8"))
        wrong = {name: value["zh-Hant"] for name, value in data["stations"].items() if set(value["zh-Hant"]) & set("裏穀鬥樸")}
        self.assertEqual(wrong, {})


if __name__ == "__main__":
    unittest.main()
