"""공공 자료 글 번역 표(pipeline/build_live_words.py → web/i18n/live/<언어>.json · 결정 D7).

만든 파일이 표와 같은지 · 언어마다 빠짐 · 칸이 맞는지, 그리고 운영 응답에서 모은 글(2026-12-09)이 바라는 꼴로 바뀌는지 본다.
"""
from __future__ import annotations

import json
import re
import sys
import unittest
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
import build_live_words as live  # noqa: E402

LIVE = ROOT / "web" / "i18n" / "live"
NAMES = ROOT / "web" / "i18n" / "names"


def load(folder: Path, lang: str) -> dict[str, Any]:
    return json.loads((folder / f"{lang}.json").read_text(encoding="utf-8"))


class FilesTest(unittest.TestCase):
    def test_files_are_fresh(self):
        for lang, body in live.build().items():
            self.assertEqual((LIVE / f"{lang}.json").read_text(encoding="utf-8"), live.dump(body),
                             f"{lang} — python3 pipeline/build_live_words.py 로 다시 만든다")

    def test_every_language_has_everything(self):
        files = live.build()
        keys = {lang: set(body["words"]) for lang, body in files.items()}
        self.assertEqual(len({frozenset(value) for value in keys.values()}), 1)
        for lang, body in files.items():
            for korean, text in body["words"].items():
                self.assertTrue(text.strip(), f"{lang} 빈 글: {korean}")
                self.assertNotRegex(text, r"[가-힣]", f"{lang} 한글이 남음: {korean}")
            for pattern in body["patterns"]:
                self.assertEqual(sorted(re.findall(r"\{([a-z]+)\}", pattern["text"])), sorted(pattern["slots"]))
                self.assertNotRegex(re.sub(r"\{[a-z]+\}", "", pattern["text"]), r"[가-힣]", f"{lang} 한글이 남음: {pattern['ko']}")
                self.assertRegex(pattern["ko"].replace("{n}", "3").replace("{m}", "4").replace("{s}", "5")
                                 .replace("{station}", "강남").replace("{to}", "성수").replace("{via}", "뚝섬"), pattern["re"])

    def test_regex_has_no_python_only_escapes(self):
        # JS u 깃발은 「\ 」「\-」 같은 쓸데없는 이스케이프를 문법 오류로 본다
        for pattern in live.build()["en"]["patterns"]:
            self.assertIsNone(re.search(r"\\[^\\dsw.^$*+?()\[\]{}|]", pattern["re"]), pattern["re"])


class TranslateTest(unittest.TestCase):
    def setUp(self):
        self.body = {lang: load(LIVE, lang) for lang in live.LANGS}
        self.names = {lang: load(NAMES, lang)["stations"] for lang in live.LANGS}

    def say(self, text: str, lang: str = "en") -> str:
        return live.translate(text, self.body[lang], self.names[lang])

    def test_subway_rows_from_production(self):
        self.assertEqual(self.say("[2]번째 전역 (운서)"), "2 stops away (Unseo)")
        self.assertEqual(self.say("전역 출발"), "Left previous stop")
        self.assertEqual(self.say("13분 30초 후 (신논현)"), "In 13 min 30 s (Sinnonhyeon)")
        self.assertEqual(self.say("9분 후 (상수)"), "In 9 min (Sangsu)")
        self.assertEqual(self.say("5분 20초 후"), "In 5 min 20 s")
        self.assertEqual(self.say("홍대입구 출발", "ja"), f"{self.names['ja']['홍대입구']}を出発")
        self.assertEqual(self.say("디지털미디어시티 전역출발"), "Left the stop before Digital Media City")

    def test_station_slot_lookup(self):
        self.assertEqual(self.say("서울역 도착"), self.say("서울 도착"))                     # 끝 「역」
        self.assertEqual(self.say("9분 후 (군자(능동))"), f"In 9 min ({self.names['en']['군자']})")   # 끝 괄호
        self.assertEqual(self.say("불암산 도착"), f"At {self.names['en']['당고개']}")            # 바뀐 이름
        self.assertEqual(self.say("응암순환(상선)행 - 증산(명지대앞)방면"), f"To 응암순환(상선) via {self.names['en']['증산']}")

    def test_heading_direction_bus_event(self):
        self.assertEqual(self.say("상행", "zh-Hans"), "上行")
        self.assertEqual(self.say("내선", "zh-Hant"), "內環")
        self.assertEqual(self.say("서울행 - 공덕방면 (급행)"), f"Express to {self.names['en']['서울']} via {self.names['en']['공덕']}")
        self.assertEqual(self.say("6분후[3번째 전]"), "In 6 min [3 stops away]")
        self.assertEqual(self.say("곧 도착", "ja"), "まもなく到着")
        self.assertEqual(self.say("축제-문화/예술"), "Festival - Culture/Art")

    def test_unknown_stays_korean(self):
        for text in ("회차지 대기", "축제-시민화합", "", "전역 운행 중 "):
            self.assertEqual(self.say(text), text)


if __name__ == "__main__":
    unittest.main()
