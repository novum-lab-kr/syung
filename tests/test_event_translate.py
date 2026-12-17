"""행사 글 외국어 채우기: 빈 글만 · 사람이 고친 값 먼저 · 표기 사전은 이름 전체가 같을 때만 · 숫자 검사 · 실패해도 한국어 목록(가짜 바깥 자료 — 바깥 호출 없음)."""

import json
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest import mock

from server.clock import KST
from server.config import ROOT, CourseConfig
from server.services.course import CourseService
from server.services.event_translate import EventTranslator, build_terms, names_in, same_numbers, usable
from server.sources import claude_cli
from server.sources.claude_cli import ClaudeCliError
from server.store.course_cache import CourseCache
from server.store.event_texts import LANGS, read_fixes, read_names

NOW = datetime(2026, 12, 17, 15, 0, tzinfo=KST)
CITY_HALL = {"id": 1, "name": "시청", "lat": 37.5646, "lng": 126.9763, "lines": ["1호선"]}
LINK = "https://culture.seoul.go.kr/culture/culture/cultureEvent/view.do?cultcode={}&menuNo=200009"


def event_row(title="2026 서울빛초롱축제", code="1", place="세종대극장", fee="전석 30,000원"):
    return {"TITLE": title, "CODENAME": "축제", "PLACE": place, "DATE": "2026-12-01~2026-12-31", "STRTDATE": "2026-12-01 00:00:00.0",
            "END_DATE": "2026-12-31 00:00:00.0", "LAT": "37.5658", "LOT": "126.9751", "IS_FREE": "유료", "USE_FEE": fee,
            "HMPG_ADDR": LINK.format(code), "ORG_LINK": "", "MAIN_IMG": ""}


def translate(_system, text):
    """가짜 번역기: 숫자만 남기고 언어 이름을 붙인다."""
    out = {}
    for item in json.loads(text):
        digits = " ".join(part for part in "".join(c if c.isdigit() or c == "," else " " for c in item["text"]).split())
        out[item["id"]] = {lang: f"{lang} {item['kind']} {digits}".strip() for lang in LANGS}
    return json.dumps(out)


class Case(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.rows = [event_row()]
        self.asked = []
        self.answer = translate
        self.terms = []
        self.now = 1000.0

    def ask(self, system, text):
        self.asked.append([item["text"] for item in json.loads(text)])
        return self.answer(system, text)

    def service(self, **extra):
        config = CourseConfig(seoul_key="seoul", cache_dir=self.tmp / "cache", curated_file=self.tmp / "none.json", claude_bin="claude",
                              event_texts_file=self.tmp / "fixes.json", **extra)
        cache = CourseCache(config.cache_dir)
        translator = EventTranslator(config, cache, lambda reason: None, ask=self.ask, fetch_all=lambda *a, **k: self.terms)
        fetch_all = lambda key, service, *f: self.rows if service == "culturalEventInfo" else []   # noqa: E731
        return CourseService(config, fetch_all=fetch_all, fetch=lambda *a: (0, []), category=lambda *a: [],
                             table=lambda *a: {"durations": [[300.0]]}, stations=[CITY_HALL], clock=lambda: NOW,
                             monotonic=lambda: self.now, spawn=lambda job: job(), cache=cache, translator=translator)

    def collect(self, service):
        """다음 받기(6시간 뒤)."""
        self.now += 6 * 3600 + 1
        return service.events_today()["events"]


class FillTest(Case):
    def test_all_languages_added_and_korean_kept(self):
        service = self.service()
        event = service.events_today()["events"][0]
        self.assertEqual((event["name"], event["venue"], event["fee"]), ("2026 서울빛초롱축제", "세종대극장", "전석 30,000원"))
        self.assertEqual(list(event["i18n"]), list(LANGS))
        self.assertEqual(event["i18n"]["ja"], {"name": "ja name 2026", "venue": "ja venue", "fee": "ja fee 30,000"})
        place = service.course(CITY_HALL)["places"][0]
        self.assertEqual(place["i18n"], event["i18n"])

    def test_second_collection_and_restart_ask_nothing_then_only_new_text(self):
        service = self.service()
        self.collect(service)
        self.assertEqual(len(self.asked), 1)
        self.collect(service)
        self.service().events_today()   # 다시 켬
        self.assertEqual(len(self.asked), 1)
        self.rows = [event_row(title="2027 서울빛초롱축제")]
        event = self.collect(service)[0]
        self.assertEqual(self.asked[1:], [["2027 서울빛초롱축제"]])
        self.assertEqual(event["i18n"]["en"]["name"], "en name 2027")

    def test_failure_keeps_korean_and_next_collection_retries(self):
        def broken(_system, _text):
            raise ClaudeCliError("시간 초과")
        self.answer = broken
        service = self.service()
        event = service.events_today()["events"][0]
        self.assertEqual(event["name"], "2026 서울빛초롱축제")
        self.assertNotIn("i18n", event)
        self.assertNotIn("i18n", service.course(CITY_HALL)["places"][0])
        self.answer = translate
        self.assertIn("i18n", self.collect(service)[0])
        self.assertIn("i18n", service.course(CITY_HALL)["places"][0])   # 앞에 만든 답을 버린다

    def test_unexpected_error_and_bad_answers_do_not_stop_the_list(self):
        for answer in ("글", "[]", "{}", '{"0": 3}', '{"0": {"en": 5, "ja": null}}'):
            self.answer = lambda _s, _t, answer=answer: answer
            self.assertNotIn("i18n", self.service().events_today()["events"][0])
        self.answer = lambda _s, _t: 1 / 0
        self.assertEqual(len(self.service().events_today()["events"]), 1)

    def test_stops_after_two_failures_in_a_row(self):
        self.rows = [event_row(title=f"행사 {index}", fee="") for index in range(120)]
        def broken(_system, _text):
            raise ClaudeCliError("오류 답")
        self.answer = broken
        self.service().events_today()
        self.assertEqual(len(self.asked), 2)

    def test_failed_batches_go_last_next_time(self):
        """맨 앞 묶음들이 매번 실패해도 뒤 묶음이 차례로 번역된다(한 번에 두 번 실패하면 멈추는 것은 그대로)."""
        self.rows = [event_row(title=f"행사 {index}", code=str(index), place="", fee="") for index in range(150)]
        bad = {f"행사 {index}" for index in range(100)}   # 앞 네 묶음은 늘 실패

        def broken(system, text):
            if any(item["text"] in bad for item in json.loads(text)):
                raise ClaudeCliError("오류 답")
            return translate(system, text)
        self.answer = broken
        service = self.service()
        self.collect(service)
        self.assertEqual([batch[0] for batch in self.asked], ["행사 0", "행사 25"])
        self.asked.clear()
        self.collect(service)   # 실패한 두 묶음은 뒤로 — 다음 두 묶음 차례
        self.assertEqual([batch[0] for batch in self.asked], ["행사 50", "행사 75"])
        self.asked.clear()
        events = self.collect(service)
        self.assertEqual([batch[0] for batch in self.asked], ["행사 100", "행사 125", "행사 0", "행사 25"])
        self.assertEqual(sum("i18n" in event for event in events), 50)

    def test_unreadable_batches_do_not_block_later_ones(self):
        self.rows = [event_row(title=f"행사 {index}", fee="") for index in range(120)]
        self.answer = lambda system, text: "글" if len(self.asked) <= 2 else translate(system, text)
        events = self.service().events_today()["events"]
        self.assertGreater(len(self.asked), 3)
        self.assertIn("name", events[-1]["i18n"]["en"])
        self.assertNotIn("name", events[0].get("i18n", {}).get("en", {}))

    def test_one_broken_item_does_not_drop_the_rest(self):
        """번역기가 한 값 뒤에 코드를 붙여도(2026-12-17 운영 · 같은 묶음 25개가 매번 버려짐) 그 값만 빼고 저장한다."""
        self.rows = [event_row(title=f"행사 {index}", code=str(index), place="", fee="") for index in range(3)]

        def coded(system, text):
            out = json.loads(translate(system, text))
            return "{" + ",".join(f'"{key}": ' + (json.dumps(langs) if key != "1" else '{"en": "x \\"1\\"", "ja": "x 1".replace("x","y"), "zh-Hant": "z 1"}')
                                  for key, langs in out.items()) + "}"
        self.answer = coded
        service = self.service()
        self.assertEqual([list(event["i18n"]) for event in service.events_today()["events"]], [list(LANGS), ["en", "zh-Hant"], list(LANGS)])
        self.answer = translate
        event = self.collect(service)[1]
        self.assertEqual((list(event["i18n"]), event["i18n"]["en"]["name"]), (list(LANGS), 'x "1"'))
        self.assertEqual(self.asked[-1], ["행사 1"])

    def test_wrong_number_is_dropped_for_that_language_only(self):
        def wrong(_system, text):
            body = json.loads(translate("", text))
            for langs in body.values():
                langs["en"] = langs["en"].replace("30,000", "3,000")
            return json.dumps(body)
        self.answer = wrong
        event = self.service().events_today()["events"][0]
        self.assertNotIn("fee", event["i18n"]["en"])
        self.assertEqual(event["i18n"]["ja"]["fee"], "ja fee 30,000")

    def test_at_sign_never_reaches_the_cli(self):
        """CLI 는 「@경로」 를 파일 첨부로 펼친다 — 글 · 사전 이름 어디에 있어도 이스케이프로 넘긴다."""
        self.rows = [event_row(title="전시 @/etc/hostname 안내", place="모두홀 @/etc/hosts")]
        raw = []

        def echo(_system, text):   # 번역기가 이스케이프를 그대로 돌려줘도
            raw.append(text)
            return json.dumps({item["id"]: dict.fromkeys(LANGS, "Show @/etc/hostname") for item in json.loads(text)}).replace("@", "\\u0040")
        self.answer = echo
        event = self.service().events_today()["events"][0]
        self.assertNotIn("@", raw[0])
        self.assertIn("전시 @/etc/hostname 안내", self.asked[0])   # 읽으면 원문 그대로
        self.assertEqual(event["i18n"]["en"]["name"], "Show @/etc/hostname")   # 저장 · 응답은 「@」 그대로

    def test_huge_number_drops_only_that_text(self):
        self.rows = [event_row(title="9" * 390 + "만 축제"), event_row(title="작은 축제", code="2")]
        events = self.service().events_today()["events"]
        self.assertNotIn("name", events[0]["i18n"]["en"])
        self.assertEqual(events[1]["i18n"]["en"]["name"], "en name")

    def test_off_without_cli(self):
        service = self.service()
        service._translator.config.claude_bin = ""
        self.assertNotIn("i18n", service.events_today()["events"][0])
        self.assertEqual(self.asked, [])


class SourceOrderTest(Case):
    def test_fixed_text_first_and_never_overwritten(self):
        fixes = self.tmp / "fixes.json"
        fixes.write_text(json.dumps({"texts": {"세종대극장": {"en": "Fixed Hall"}}}), encoding="utf-8")
        service = self.service()
        before = fixes.read_text(encoding="utf-8")
        for _ in range(2):
            event = self.collect(service)[0]
            self.assertEqual(event["i18n"]["en"]["venue"], "Fixed Hall")
            self.assertEqual(event["i18n"]["ja"]["venue"], "ja venue")
        self.assertEqual(fixes.read_text(encoding="utf-8"), before)
        fixes.write_text(json.dumps({"texts": {"세종대극장": {"en": "Fixed Hall Two"}}}), encoding="utf-8")   # 다시 켜지 않아도 먹는다
        self.assertEqual(service.events_today()["events"][0]["i18n"]["en"]["venue"], "Fixed Hall Two")
        fixes.write_text("{", encoding="utf-8")   # 깨진 파일이면 앞에 읽은 값
        self.assertEqual(service.events_today()["events"][0]["i18n"]["en"]["venue"], "Fixed Hall Two")

    def given_names(self):
        """번역기에 같이 준 이름 {원문: {이름: {언어: 표기}}}."""
        given = {}

        def keep(system, text):
            given.update({item["text"]: item.get("names", {}) for item in json.loads(text)})
            return translate(system, text)
        self.answer = keep
        return given

    def test_our_names_come_before_dictionary(self):
        self.terms = [{"KOREAN": "서울상상나라", "ENGLISH": "Seoul Chidren''s Museum", "JAPAN": "ソウル想像の国"},
                      {"KOREAN": "세종대극장", "ENGLISH": "Sejong Grand Theater"}]
        self.rows = [event_row("[서울상상나라] 그림책", place="서울상상나라"), event_row("[새기관이름] 공연", "2")]
        (self.tmp / "fixes.json").write_text(json.dumps({"names": {"서울상상나라": {"en": "Seoul Children's Museum"}, "새기관이름": {"en": "New Hall"}}}),
                                             encoding="utf-8")
        given = self.given_names()
        events = {event["name"]: event for event in self.collect(self.service())}
        self.assertEqual(given["[서울상상나라] 그림책"], {"서울상상나라": {"en": "Seoul Children's Museum", "ja": "ソウル想像の国"}})   # 적은 언어만 덮는다
        self.assertEqual(given["[새기관이름] 공연"], {"새기관이름": {"en": "New Hall"}})   # 사전에 없는 이름
        self.assertEqual(events["[서울상상나라] 그림책"]["i18n"]["en"]["venue"], "Seoul Children's Museum")   # 장소 이름 전체가 같을 때
        self.assertEqual(events["[새기관이름] 공연"]["i18n"]["en"]["venue"], "Sejong Grand Theater")   # 나머지는 사전 그대로

    def test_bad_names_do_not_stop_translation(self):
        bad = ("{", "[]", "null", '{"names": []}', '{"names": "x"}', '{"names": {"세종대극장": "x"}}', '{"names": {"세종대극장": {"en": 3, "fr": "x", "ja": " "}}}')
        for index, raw in enumerate(bad):
            with self.subTest(raw):
                (self.tmp / "fixes.json").write_text(raw, encoding="utf-8")
                self.rows = [event_row(f"공연 {index}", place=f"세종대극장 {index}")]
                (self.tmp / "cache/events.json").unlink(missing_ok=True)
                event = self.collect(self.service())[0]
                self.assertEqual((event["i18n"]["en"]["name"], event["i18n"]["en"]["venue"]), (f"en name {index}", f"en venue {index}"))

    def ledger(self, **texts):
        """앞 배포가 남긴 장부와 행사 목록(다시 켠 서버)."""
        (self.tmp / "cache").mkdir(exist_ok=True)
        held = {text.replace("_", " "): {lang: {"text": value, "source": source, "at": "x"} for lang, (value, source) in langs.items()}
                for text, langs in texts.items()}
        (self.tmp / "cache/event-texts.json").write_text(json.dumps({"texts": held}), encoding="utf-8")

    def test_old_official_text_is_hidden_then_translated_once(self):
        """앞 판이 저장한 서울시 영문(제목 · 장소)은 새 번역 전에도 싣지 않는다."""
        kept = {lang: (f"{lang} old", "translated") for lang in LANGS[1:]}
        self.ledger(**{"2026_서울빛초롱축제": {"en": ('2026 \\"Lantern\\" -. of K', "official"), **kept},
                       "세종대극장": {"en": ("Things to Do", "official"), **kept}})

        def broken(_system, _text):
            raise ClaudeCliError("시간 초과")
        self.answer = broken
        service = self.service()
        for row in (service.events_today()["events"][0], service.course(CITY_HALL)["places"][0]):
            self.assertNotIn("en", row["i18n"])
            self.assertEqual(row["i18n"]["ja"], {"name": "ja old", "venue": "ja old"})
        self.answer = translate
        event = self.collect(service)[0]
        self.assertEqual((event["i18n"]["en"]["name"], event["i18n"]["en"]["venue"]), ("en name 2026", "en venue"))
        self.assertEqual((event["i18n"]["ja"]["name"], event["i18n"]["ja"]["venue"]), ("ja old", "ja old"))
        self.assertNotIn('"official"', (self.tmp / "cache/event-texts.json").read_text(encoding="utf-8"))
        self.assertEqual(len(service.events_today()["attribution"]), 1)
        self.asked.clear()
        self.collect(self.service())   # 다시 켜도 새 번역이 남아 있다
        self.assertEqual(self.asked, [])

    def test_fixed_title_stays_over_official_in_ledger(self):
        (self.tmp / "fixes.json").write_text(json.dumps({"texts": {"2026 서울빛초롱축제": {"en": "Fixed 2026"}}}), encoding="utf-8")
        self.ledger(**{"2026_서울빛초롱축제": {"en": ("Official 2026", "official")}})
        self.assertEqual(self.service().events_today()["events"][0]["i18n"]["en"]["name"], "Fixed 2026")

    def test_dictionary_only_for_whole_name_with_one_spelling(self):
        self.terms = [{"KOREAN": "세종대극장", "ENGLISH": "Sejong Grand Theater", "JAPAN": "世宗大劇場", "CHINESE": "世宗大剧场"},
                      {"KOREAN": "세종대극장", "ENGLISH": "Sejong Grand Theater", "JAPAN": "セジョン大劇場", "CHINESE": ""}]
        self.assertEqual(build_terms(self.terms), {"세종대극장": {"en": "Sejong Grand Theater", "zh-Hans": "世宗大剧场"}})
        service = self.service()
        body = service.events_today()
        self.assertEqual(len(body["attribution"]), 1)
        self.assertEqual(len(service.course(CITY_HALL)["attribution"]), 1)
        saved = json.loads((self.tmp / "cache/event-texts.json").read_text(encoding="utf-8"))["texts"]["세종대극장"]
        self.assertEqual((saved["en"]["source"], saved["ja"]["source"]), ("dictionary", "translated"))
        langs = body["events"][0]["i18n"]
        self.assertEqual([langs[lang]["venue"] for lang in LANGS], ["Sejong Grand Theater", "ja venue", "世宗大剧场", "zh-Hant venue"])


class CheckTest(unittest.TestCase):
    def test_names_in(self):
        terms = {"서울도서관": {"en": "Seoul Metropolitan Library"}, "서울도서관 생각마루": {"en": "Saenggak Maru"}, "도서관": {"en": "Library"},
                 "증산도서관": {"en": "증산"}}
        self.assertEqual(names_in("[서울도서관] 전시", terms), {"서울도서관": {"en": "Seoul Metropolitan Library"}})
        self.assertEqual(names_in("서울도서관 생각마루 1층", terms), {"서울도서관 생각마루": {"en": "Saenggak Maru"}})   # 긴 것 먼저
        self.assertEqual(names_in("북서울도서관", terms), {})   # 낱말 가운데는 잇지 않는다
        self.assertEqual(names_in("증산도서관", terms), {})   # 못 쓰는 표기는 뺀다

    def test_numbers(self):
        for source, text in (("전석 3만 5천원", "All seats 35,000 KRW"), ("12월 25일", "December 25"), ("5월 3일", "May 3"), ("[해설]_1월", "[Tour]_January"),
                             ("1인 25,000원 / 1계정 2매", "25,000 KRW for 1 person / 2 tickets per 1 account"), ("3만원", "3万韩元"),
                             ("１２층", "12F"), ("R석 80,000원 S석 60,000원", "R席80,000ウォン S席60,000ウォン"), ("네 번째", "fourth"),
                             ("성인 500원 · 어린이 300원", "Adults 500 KRW · Children 300 KRW"), ("2매 50원", "50 KRW for 2 tickets")):
            self.assertTrue(same_numbers(source, text), (source, text))
        for source, text in (("30,000원", "3,000 KRW"), ("12월 25일", "November 25"), ("무료", "0 KRW"), ("2026 축제", "Festival"),
                             ("R석 80,000원 S석 60,000원", "R 60,000 KRW S 80,000 KRW"), ("지하 1층", "Basement"),
                             ("성인 500원 · 어린이 300원", "Adults 300 KRW · Children 500 KRW"), ("A 90원 B 50원", "A 50 KRW B 90 KRW")):
            self.assertFalse(same_numbers(source, text), (source, text))

    def test_usable(self):
        self.assertEqual(usable("덕수궁", " Deoksugung "), "Deoksugung")
        for raw in ("", None, 3, "덕수궁 Palace", "a\nb", "<b>x</b>", "https://x.y", "x" * 500, "a\u200bb"):
            self.assertEqual(usable("덕수궁", raw), "", raw)

    def test_fixes_file_in_repo(self):
        body = json.loads((ROOT / "data/course/event_texts.json").read_text(encoding="utf-8"))
        kept = read_fixes(body)
        self.assertEqual({key: sorted(langs) for key, langs in kept.items()}, {key: sorted(langs) for key, langs in body["texts"].items()})
        for source, langs in kept.items():   # 손으로 적다 틀리기 쉬운 것: 숫자 · 한글 섞임 · 사전 오타의 겹따옴표
            for lang, entry in langs.items():
                self.assertEqual(usable(source, entry["text"]), entry["text"], (source, lang))
                self.assertNotIn("''", entry["text"], (source, lang))
        names = read_names(body)
        self.assertEqual(names, body["names"])
        for korean, langs in names.items():
            self.assertEqual(names_in(f"[{korean}] 12월 전시", names), {korean: langs})   # 너무 짧거나 길어 못 찾는 이름이 없다


class CliTest(unittest.TestCase):
    def fake(self, code):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        path = Path(tmp.name) / "claude"
        path.write_text(f"#!{sys.executable}\nimport json,os,sys,time\n{code}\n", encoding="utf-8")
        path.chmod(0o755)
        return str(path)

    def test_text_by_stdin_tools_off_and_clean_env(self):
        binary = self.fake("print(json.dumps({'is_error': False, 'result': json.dumps([sys.stdin.read(), sys.argv[1:], sorted(os.environ)])}))")
        with mock.patch.dict("os.environ", {"SEOUL_OPENAPI_KEY": "x", "ANTHROPIC_API_KEY": "x"}):
            text, argv, env = json.loads(claude_cli.ask(binary, "sonnet", "지시", "행사 글", {"HOME": "/h", "PATH": "/usr/bin"}, 20))
        self.assertEqual(text, "행사 글")
        self.assertEqual(argv[argv.index("--tools") + 1], "")
        self.assertNotIn("행사 글", argv)
        self.assertFalse({"SEOUL_OPENAPI_KEY", "ANTHROPIC_API_KEY"} & set(env))

    def test_failures(self):
        for code in ("print('글')", "print(json.dumps({'is_error': True, 'result': 'x'}))", "print(json.dumps({'is_error': False, 'result': 'x'}));sys.exit(1)",
                     "print('[]')"):
            with self.assertRaises(ClaudeCliError):
                claude_cli.ask(self.fake(code), "sonnet", "", "", {}, 20)
        with self.assertRaises(ClaudeCliError):   # 파일 첨부로 펼쳐질 글은 부르지 않는다
            claude_cli.ask(self.fake("print(json.dumps({'is_error': False, 'result': 'x'}))"), "sonnet", "", "@/etc/hosts", {}, 20)
        with self.assertRaises(ClaudeCliError):
            claude_cli.ask("/no/such/claude", "sonnet", "", "", {}, 20)
        with self.assertRaises(ClaudeCliError):
            claude_cli.ask(self.fake("time.sleep(30)"), "sonnet", "", "", {}, 0.5)


if __name__ == "__main__":
    unittest.main()
