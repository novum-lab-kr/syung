"""서버 사람 글 다국어(services/i18n.py · i18n_messages.py · routes/http.py _send · Live Activity lang).

- 빠진 번역 잡기: 서버 코드에서 사람에게 나가는 한국어 오류 글(api_error · _error · …Error(…) · {"error": 글})을 모두 찾아
  네 언어가 다 있는지 본다. 글을 새로 쓰거나 고치면 i18n_messages.py 에도 넣어야 이 시험이 지난다.
- 한국어는 그대로: 헤더가 없거나 ko 면 바이트까지 같다.
- 길찾기 걷기 label: journey_graph 의 한국어 틀이 모두 읽히는지(틀을 바꾸면 i18n._WALK_FORMS 도).
"""
from __future__ import annotations

import ast
import json
import re
import unittest
from pathlib import Path
from typing import Any

from server.services import i18n
from server.services import ride_activity as rides
from server.services.account import BROWSER_NAMES, OS_NAMES
from server.services.i18n_messages import DEVICE, LABELS, LIVE, MESSAGES, WALK
from test_ride_activity import Harness, body, train

ROOT = Path(__file__).resolve().parent.parent
FOREIGN = ("en", "ja", "zh-Hans", "zh-Hant")
HANGUL = re.compile("[가-힣]")
ERROR_CALLS = {"api_error", "_error", "RideActivityError", "RideShareError", "ValueError", "PhotoError", "invalid"}
# 관리 화면 · 디버깅(한국어 관리 화면만 쓴다) · 예시 버스 도착 글(웹이 글꼴을 읽는다)은 번역하지 않는다
SKIP = {"server/routes/admin.py", "server/services/admin.py", "server/routes/debug.py", "server/services/debug.py",
        "server/services/bus.py"}


def _text(node: ast.AST) -> str | None:
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        return "".join(part.value if isinstance(part, ast.Constant) else "{}" for part in node.values)
    return None


def server_messages() -> dict[str, str]:
    """서버의 한국어 오류 글(f-string 자리는 "{}") → 처음 나온 파일."""
    found: dict[str, str] = {}
    for path in sorted((ROOT / "server").rglob("*.py")):
        rel = path.relative_to(ROOT).as_posix()
        if rel in SKIP:
            continue
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            texts: list[str | None] = []
            if isinstance(node, ast.Call):
                name = node.func.id if isinstance(node.func, ast.Name) else getattr(node.func, "attr", None)
                if name in ERROR_CALLS:
                    texts = [_text(arg) for arg in node.args]
            elif isinstance(node, ast.Dict):
                texts = [_text(value) for key, value in zip(node.keys, node.values)
                         if isinstance(key, ast.Constant) and key.value in ("error", "message")]
            elif isinstance(node, ast.Assign) and any(isinstance(target, ast.Subscript) and isinstance(target.slice, ast.Constant)
                                                      and target.slice.value in ("error", "message") for target in node.targets):
                texts = [_text(node.value)]   # out["error"] = "…"
            elif isinstance(node, ast.Tuple) and len(node.elts) == 3 and isinstance(node.elts[0], ast.Constant) \
                    and isinstance(node.elts[0].value, int):   # (상태, 코드, 글) 표 — 카카오 웹훅
                texts = [_text(node.elts[2])]
            for text in texts:
                if text and HANGUL.search(text):
                    found.setdefault(text, rel)
    return found


class LangTest(unittest.TestCase):
    def test_pick_lang(self):
        cases = {None: "ko", "": "ko", "ko-KR,ko;q=0.9,en;q=0.8": "ko", "en-US,en;q=0.9": "en", "ja-JP": "ja",
                 "fr-FR,de;q=0.8": "en", "fr,ja;q=0.5": "ja", "zh-TW": "zh-Hant", "zh-HK": "zh-Hant", "zh-MO": "zh-Hant",
                 "zh-Hant-CN": "zh-Hant", "zh-TW-Hans": "zh-Hans", "zh-cmn-Hant": "zh-Hant", "zh_TW": "zh-Hant", "zh-CN": "zh-Hans", "zh-SG": "zh-Hans", "zh": "zh-Hans", "zh-Hans-HK": "zh-Hans",
                 "en;q=0,ja": "ja", "*": "en"}
        for header, lang in cases.items():
            self.assertEqual(i18n.pick_lang(header), lang, header)

    def test_body_lang(self):
        self.assertEqual([i18n.body_lang(value) for value in (None, "ja", "zh-TW", "zh-Hans", "fr")], ["ko", "ja", "zh-Hant", "zh-Hans", "en"])
        self.assertIsNone(i18n.body_lang(3))


class TableTest(unittest.TestCase):
    def test_every_server_message_is_translated(self):
        # 그대로 맞는 열쇠가 없어도 "{} 가 맞지 않아요" 같은 틀로 바뀌면 된다 — 실제 message() 결과로 본다
        missing = {text: rel for text, rel in server_messages().items()
                   if any(HANGUL.search(i18n.message(text, lang)) for lang in FOREIGN)}
        self.assertEqual(missing, {}, "i18n_messages.MESSAGES 에 넣을 글")

    def test_no_unused_messages(self):
        found = set(server_messages())
        templates = i18n._templates()  # pyright: ignore[reportPrivateUsage]
        used = found | {key for pattern, key in templates if any(pattern.match(text) for text in found)}
        self.assertEqual(sorted(set(MESSAGES) - used), [], "서버에서 안 쓰는 번역(지웠거나 글을 바꿨다)")

    def test_tables_complete_and_placeholders_match(self):
        for name, table in (("MESSAGES", MESSAGES), ("LABELS", LABELS), ("LIVE", LIVE), ("WALK", WALK), ("DEVICE", DEVICE)):
            for key, row in table.items():
                self.assertEqual(sorted(row), sorted(FOREIGN), f"{name} {key}")
                want = key.count("{}") if name == "MESSAGES" else len(set(re.findall(r"\{\d\}", row["en"])))
                for lang, text in row.items():
                    self.assertTrue(text.strip(), f"{name} {key} {lang}")
                    self.assertFalse(HANGUL.search(text), f"{name} {key} {lang}")
                    self.assertEqual(len(set(re.findall(r"\{\d\}", text))), want, f"{name} {key} {lang}")

    def test_labels_cover_member_fields(self):
        tree = ast.parse((ROOT / "server/services/members.py").read_text(encoding="utf-8"))
        labels = {node.args[1].value for node in ast.walk(tree)
                  if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in ("_text", "_count", "_clock", "_place")
                  and len(node.args) > 1 and isinstance(node.args[1], ast.Constant) and isinstance(node.args[1].value, str)}
        self.assertEqual(sorted(label for label in labels if HANGUL.search(label) and label not in LABELS), [])

    def test_device_words(self):
        self.assertEqual(sorted(set(OS_NAMES.values()) | set(BROWSER_NAMES.values()) | {"알 수 없는 기기"}), sorted(DEVICE))
        self.assertEqual(i18n.device("아이폰 · 슝 앱", "zh-Hant"), "iPhone · Syung應用")
        self.assertEqual(i18n.device("아이폰 · 사파리", "ko"), "아이폰 · 사파리")

    def test_message_templates(self):
        self.assertEqual(i18n.message("activityId 가 맞지 않아요", "en"), "activityId is invalid")
        self.assertEqual(i18n.message("출발지를 골라 주세요", "ja"), "出発地を選んでください")
        self.assertEqual(i18n.message("경로의 출구 번호이 틀려요", "en"), "The route's exit number is invalid")
        self.assertEqual(i18n.message("닉네임은 2~12자예요", "zh-Hans"), "昵称须为2~12个字")
        self.assertEqual(i18n.message("모르는 글", "en"), "모르는 글")
        self.assertEqual(i18n.message("로그인이 필요해요", "ko"), "로그인이 필요해요")


class ErrorBodyTest(unittest.TestCase):
    def test_shapes(self):
        nested = json.dumps({"error": {"code": "login", "message": "로그인이 필요해요"}}, ensure_ascii=False).encode()
        self.assertEqual(json.loads(i18n.error_body(nested, "ja")), {"error": {"code": "login", "message": "ログインが必要です"}})
        flat = json.dumps({"ok": False, "error": "검색어가 필요해요"}, ensure_ascii=False).encode()
        self.assertEqual(json.loads(i18n.error_body(flat, "en")), {"ok": False, "error": "Please enter a search term"})

    def test_korean_and_other_bodies_untouched(self):
        nested = json.dumps({"error": {"code": "login", "message": "로그인이 필요해요"}}, ensure_ascii=False).encode()
        self.assertIs(i18n.error_body(nested, "ko"), nested)
        for data in (b'{"ok":true,"lines":[]}', b'{"ok":false,"error":"invalid_request"}', b"[1,2]", b"not json"):
            self.assertIs(i18n.error_body(data, "en"), data)


class StationNameTest(unittest.TestCase):
    def test_lookup(self):
        self.assertEqual(i18n.station("강남", "en"), "Gangnam")
        self.assertEqual(i18n.station("강남역", "ja"), i18n.station("강남", "ja"))
        self.assertEqual(i18n.station("없는역이름", "en"), "없는역이름")
        self.assertEqual(i18n.station("강남", "ko"), "강남")
        self.assertEqual(i18n.line("2호선", "en"), "Line 2")
        self.assertEqual(i18n.place("서울역", "en"), "Seoul Station")   # 「역」을 떼야 맞는 이름은 「역」 꼴 그대로
        self.assertEqual((i18n.place("강남", "en"), i18n.place("회사", "en")), ("Gangnam", "회사"))
        self.assertEqual(i18n.line("472", "en"), "472")


def walk_label_forms() -> list[str]:
    """journey_graph 가 만드는 걷기 label 꼴(역 이름 「강남」 · 정류장 「강남역」 · 출구 「3」을 넣어 본 것)."""
    station, stop, ex = "강남", "강남역", "3"
    out = [f"{station}역 {ex}번 출구까지", f"{station}역까지", f"{stop} 정류장까지",
           f"{station}역 {ex}번 출구에서 목적지까지", f"{station}역에서 목적지까지", f"{stop} 정류장에서 목적지까지",
           f"{station}역에서 {station}역으로", f"{stop} 정류장에서 {station}역으로", f"{station}역에서 {stop} 정류장으로",
           "목적지까지 걸어서", "경유지까지 걸어서"]
    return out + [text.replace("목적지까지", "경유지까지") for text in out if "에서 목적지까지" in text]


class WalkLabelTest(unittest.TestCase):
    def test_journey_graph_label_words_are_known(self):
        # label 을 만드는 줄의 한국어 조각이 아는 것뿐인지 — 새 틀 · 새 낱말이 생기면 i18n._WALK_FORMS 와 위 꼴 목록도 고친다
        known = {"역", "번 출구", "까지", "정류장", "정류장까지", "에서 목적지까지", "정류장에서 목적지까지", "에서", "으로",
                 "목적지까지 걸어서", "경유지까지 걸어서", "목적지까지", "경유지까지"}
        source = (ROOT / "server/services/journey_graph.py").read_text(encoding="utf-8")
        lines = [line.split("#", 1)[0] for line in source.splitlines()
                 if re.search(r'"label"|label=|label = |_walk_row\(|def named', line)]
        words = {word.strip() for line in lines for word in re.findall(r"[가-힣][가-힣 ]*[가-힣]|[가-힣]", line)}
        self.assertTrue(words)
        self.assertEqual(sorted(words - known), [])

    def test_label_forms_translate(self):
        for text in walk_label_forms():
            for lang in FOREIGN:
                translated = i18n.walk_label(text, lang)
                self.assertNotEqual(translated, text, (text, lang))
                self.assertFalse(HANGUL.search(translated.replace("강남역", "")), (text, lang))

    def test_texts(self):
        self.assertEqual(i18n.walk_label("강남역 3번 출구까지", "en"), "To Gangnam Station Exit 3")
        self.assertEqual(i18n.walk_label("강남역 정류장에서 경유지까지", "en"), "From 강남역 bus stop to your stopover")
        self.assertEqual(i18n.walk_label("강남역에서 교대역으로", "zh-Hans"), "从江南站前往首尔教育大学站")
        self.assertEqual(i18n.walk_label("목적지까지 걸어서", "ja"), "目的地まで徒歩")
        self.assertEqual(i18n.walk_label("강남역까지", "ko"), "강남역까지")
        self.assertEqual(i18n.walk_label("모르는 꼴", "en"), "모르는 꼴")

    def test_route_body_copies_and_keeps_tags(self):
        leg = {"type": "walk", "label": "강남역까지", "seconds": 60}
        ride = {"type": "ride", "line": "2호선", "label": "강남역까지"}
        body = {"ok": True, "plans": [{"tag": "가장 빠른 길", "tags": ["가장 빠른 길"], "legs": [leg, ride]}]}
        out = i18n.route_body(body, "en")
        self.assertEqual(out["plans"][0]["legs"][0], {"type": "walk", "label": "To Gangnam Station", "seconds": 60})
        self.assertIs(out["plans"][0]["legs"][1], ride)
        self.assertEqual((out["plans"][0]["tag"], out["plans"][0]["tags"]), ("가장 빠른 길", ["가장 빠른 길"]))
        self.assertEqual(leg["label"], "강남역까지")   # 받은 것은 그대로
        self.assertEqual(i18n.route_body({"ok": True, "leg": dict(leg)}, "ja")["leg"]["label"], "カンナム駅まで")
        self.assertIs(i18n.route_body(body, "ko"), body)


class LiveActivityLangTest(unittest.TestCase):
    def run_to_ride(self, **more: Any) -> tuple[Harness, list[dict[str, Any]]]:
        box = Harness()
        box.service.register(body(**more))
        states: list[dict[str, Any]] = []
        box.service.tick()
        states.append(box.last()["content-state"])
        box.at(8, 9, 30)
        box.view.rows = [train("2233", "역삼", "도착")]
        box.service.tick()
        states.append(box.last()["content-state"])
        box.at(8, 10, 20)
        box.view.rows = [train("2233", "역삼", "출발")]
        box.service.tick()
        states.append(box.last()["content-state"])
        return box, states

    def test_english_card(self):
        _, (walk, wait, ride) = self.run_to_ride(lang="en-US")
        self.assertEqual(walk["title"], "Walk to Yeoksam Station")
        self.assertEqual((wait["title"], wait["line"], wait["now"]),
                         ("To the Line 2 platform toward Seoul Nat'l Univ. of Education", "2호선", "Yeoksam"))
        self.assertEqual((ride["title"], ride["now"], ride["next"]), ("Get off at Seoul Nat'l Univ. of Education", "Yeoksam", "Gangnam"))

    def test_korean_without_lang_is_unchanged(self):
        _, (walk, wait, ride) = self.run_to_ride()
        self.assertEqual((walk["title"], wait["title"], ride["title"]), ("역삼역 2번 출구까지 걸어요", "2호선 교대 방면 타는 곳으로", "교대에서 내려요"))

    def test_bad_lang(self):
        with self.assertRaises(rides.RideActivityError):
            Harness().service.register(body(lang=3))

    def test_alert_and_done_texts(self):
        legs = [rides.Leg("ride", line="2호선", origin="역삼", to="교대", stations=[1, 2, 3]),
                rides.Leg("walk"), rides.Leg("ride", line="3호선", origin="교대", to="양재", stations=[3, 4])]
        self.assertEqual(rides.stop_alert(legs, 0, "회사", "ja"),
                         {"title": "次は" + i18n.station("교대", "ja") + "、ここで降ります！", "body": "降りたら3号線に乗り換えます"})
        self.assertEqual(rides.stop_alert(legs[:1], 0, "강남", "zh-Hant")["body"], "快到江南了")
        self.assertEqual(rides.stop_alert(legs, 0, "회사"), {"title": "다음 역 교대에서 내려요!", "body": "내리면 3호선으로 갈아타요"})
        gyodae = i18n.station("교대", "ja")
        self.assertEqual(rides.stop_alert(legs, 0, "회사", "ja", left=2)["title"], gyodae + "まであと2駅")   # 2 · 3역 전(2026-12-13)
        self.assertEqual(rides.stop_alert(legs, 0, "회사", "en", left=3)["title"], "3 stops to " + i18n.station("교대", "en"))
        self.assertEqual(rides.stop_alert(legs, 0, "회사", "zh-Hans", left=2)["body"], "下车后换乘3号线")
