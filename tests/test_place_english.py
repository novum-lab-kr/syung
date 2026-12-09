"""외국어 화면의 장소 검색 주소를 공식 영문으로(사용자 결정 12-09 「주소만 공식 영문」) — 바깥 API 없이 가짜 응답으로 확인한다."""

import http.client
import io
import json
import threading
import unittest
import urllib.parse
from types import SimpleNamespace
from unittest.mock import Mock, patch

from server.config import JourneyConfig
from server.routes import http as http_routes
from server.services import places
from server.sources import juso

KEY = "fixture-juso-key"
SEOUL = "서울 강남구 테헤란로 152"
SEOUL_EN = "152, Teheran-ro, Gangnam-gu, Seoul"


def answer(code: str = "0", rows: list[dict[str, str]] | None = None) -> io.BytesIO:
    """공식 안내의 응답 꼴 그대로(오류도 HTTP 200)."""
    common = {"totalCount": str(len(rows or [])), "currentPage": "1", "countPerPage": "5", "errorCode": code, "errorMessage": ""}
    return io.BytesIO(json.dumps({"results": {"common": common, "juso": rows}}).encode())


class JusoSourceTest(unittest.TestCase):
    def call(self, address: str, reply: io.BytesIO) -> tuple[str | None, Mock]:
        opener = Mock(return_value=reply)
        with patch.object(juso.urllib.request, "urlopen", opener):
            return juso.english_address(KEY, address), opener

    def test_posts_key_in_body_and_reads_one_road_address(self):
        english, opener = self.call(SEOUL, answer(rows=[{"roadAddr": SEOUL_EN, "korAddr": SEOUL}]))
        self.assertEqual(english, SEOUL_EN)
        request = opener.call_args.args[0]
        self.assertEqual(request.full_url, juso.URL)   # 키는 주소에 싣지 않는다
        form = urllib.parse.parse_qs(request.data.decode())
        self.assertEqual(form["confmKey"], [KEY])
        self.assertEqual(form["keyword"], [SEOUL])
        self.assertEqual(form["resultType"], ["json"])
        self.assertEqual(opener.call_args.kwargs["timeout"], 3.0)

    def test_keyword_keeps_only_hangul_digits_spaces_and_dash(self):
        self.assertEqual(juso.keyword("서울 강남구 역삼동 737-1 (OR 1=1); <b>"), "서울 강남구 역삼동 737-1 1 1")
        self.assertEqual(len(juso.keyword("가" * 200)), 80)
        english, opener = self.call("<>%", answer())
        self.assertIsNone(english)
        opener.assert_not_called()   # 보낼 글이 없으면 부르지 않는다

    def test_no_result_or_several_addresses_keep_korean(self):
        self.assertIsNone(self.call(SEOUL, answer(rows=[]))[0])
        self.assertIsNone(self.call(SEOUL, answer(rows=None))[0])
        two = [{"roadAddr": SEOUL_EN}, {"roadAddr": "154, Teheran-ro, Gangnam-gu, Seoul"}]
        self.assertIsNone(self.call("서울 강남구 역삼동 737", answer(rows=two))[0])
        same = [{"roadAddr": SEOUL_EN}, {"roadAddr": SEOUL_EN + " "}]
        self.assertEqual(self.call(SEOUL, answer(rows=same))[0], SEOUL_EN)

    def test_several_results_pick_the_exact_korean_address(self):
        """운영 12-09: 「서울 종로구 종로 1」 은 1741건 — 종로 1 · 종로 지하129 · 종로 19 … 가 같이 온다."""
        rows = [{"roadAddr": "1 Jong-ro, Jongno-gu, Seoul", "korAddr": "서울특별시 종로구 종로 1"},
                {"roadAddr": "B129 Jong-ro, Jongno-gu, Seoul", "korAddr": "서울특별시 종로구 종로 지하129"},
                {"roadAddr": "19 Jong-ro, Jongno-gu, Seoul", "korAddr": "서울특별시 종로구 종로 19"}]
        self.assertEqual(self.call("서울 종로구 종로 1", answer(rows=rows))[0], "1 Jong-ro, Jongno-gu, Seoul")
        self.assertIsNone(self.call("서울 종로구 종로 2", answer(rows=rows))[0])   # 똑같은 줄이 없으면 그대로 한국어
        chungbuk = [{"roadAddr": "1 Sangdang-ro, Cheongju", "korAddr": "충청북도 청주시 상당구 상당로 1"},
                    {"roadAddr": "10 Sangdang-ro, Cheongju", "korAddr": "충청북도 청주시 상당구 상당로 10"}]
        self.assertEqual(self.call("충북 청주시 상당구 상당로 1", answer(rows=chungbuk))[0], "1 Sangdang-ro, Cheongju")

    def test_same_address_matches_short_province_names_only(self):
        self.assertTrue(juso.same_address("서울특별시 종로구 종로 1", "서울 종로구 종로 1"))
        self.assertTrue(juso.same_address("전라남도 목포시 영산로 1", "전남 목포시 영산로 1"))
        self.assertTrue(juso.same_address("서울특별시 종로구 종로 1", "서울특별시 종로구 종로 1"))
        self.assertFalse(juso.same_address("부산광역시 중구 중앙대로 1", "서울 중구 중앙대로 1"))
        self.assertFalse(juso.same_address("서울특별시 종로구 종로 19", "서울 종로구 종로 1"))

    def test_api_error_codes_and_missing_key_raise(self):
        for code in ("E0001", "E0014", "-999"):
            with self.subTest(code=code), self.assertRaises(ValueError) as caught:
                self.call(SEOUL, answer(code=code))
            self.assertNotIn(KEY, str(caught.exception))
        with self.assertRaises(ValueError):
            self.call(SEOUL, io.BytesIO(b"[]"))
        with self.assertRaises(RuntimeError):
            juso.english_address("", SEOUL)

    def test_cut_response_is_an_os_error(self):
        """응답이 중간에 끊기면(IncompleteRead) 통신 실패(OSError)로 — places 가 한국어로 두고 5분 뒤 다시."""
        opener = Mock(side_effect=http.client.IncompleteRead(b"{"))
        with patch.object(juso.urllib.request, "urlopen", opener), self.assertRaises(OSError) as caught:
            juso.english_address(KEY, SEOUL)
        self.assertNotIn(KEY, str(caught.exception))


class LocalizeTest(unittest.TestCase):
    def setUp(self):
        self.now = 1_000.0
        clock = patch.object(places.time, "time", side_effect=lambda: self.now)
        clock.start()
        self.addCleanup(clock.stop)
        self.english = Mock(side_effect=lambda key, text: {SEOUL: SEOUL_EN}.get(text))
        self.service = places.PlaceSearch(JourneyConfig(kakao_key="k", juso_eng_key=KEY), search=Mock(), english=self.english)
        self.body = {"ok": True, "places": [
            {"name": "스타벅스 테헤란로점", "address": SEOUL, "lat": 37.5, "lng": 127.0, "kind": "place"},
            {"name": SEOUL, "address": SEOUL, "lat": 37.5, "lng": 127.0, "kind": "address"},
            {"name": "모르는 곳", "address": "서울 어딘가 1", "lat": 37.4, "lng": 127.1, "kind": "place"},
        ]}

    def test_korean_or_no_key_is_unchanged(self):
        self.assertIs(self.service.localize(self.body, "ko"), self.body)
        no_key = places.PlaceSearch(JourneyConfig(kakao_key="k"), search=Mock(), english=self.english)
        self.assertIs(no_key.localize(self.body, "en"), self.body)
        self.english.assert_not_called()

    def test_foreign_screens_get_english_address_and_keep_place_names(self):
        for lang in ("en", "ja", "zh-Hans", "zh-Hant"):   # ja · zh 화면도 영문(사용자 결정)
            with self.subTest(lang=lang):
                rows = self.service.localize(self.body, lang)["places"]
                self.assertEqual([row["address"] for row in rows], [SEOUL_EN, SEOUL_EN, "서울 어딘가 1"])
                self.assertEqual([row["name"] for row in rows], ["스타벅스 테헤란로점", SEOUL_EN, "모르는 곳"])
                self.assertEqual(rows[0]["kind"], "place")
        self.assertEqual(self.body["places"][0]["address"], SEOUL)   # 담아 둔 한국어 원문은 그대로
        self.assertEqual(self.english.call_count, 2)                # 주소마다 한 번(같은 주소는 한 번 · 다음은 담아 둔 것)

    def test_failures_keep_korean_and_retry_after_five_minutes(self):
        self.english.side_effect = OSError("timed out")
        rows = self.service.localize(self.body, "en")["places"]
        self.assertEqual(rows[0]["address"], SEOUL)
        self.english.side_effect = lambda key, text: {SEOUL: SEOUL_EN}.get(text)
        self.now += 60
        self.assertEqual(self.service.localize(self.body, "en")["places"][0]["address"], SEOUL)   # 아직 5분 안
        self.now += 300
        self.assertEqual(self.service.localize(self.body, "en")["places"][0]["address"], SEOUL_EN)

    def test_failed_search_body_is_unchanged(self):
        failed = {"ok": False, "error": "장소 검색 실패: x"}
        self.assertIs(self.service.localize(failed, "en"), failed)


class PlaceHttpTest(unittest.TestCase):
    def setUp(self):
        self.body = {"ok": True, "places": [{"name": "역", "address": SEOUL, "lat": 37.5, "lng": 127.0, "kind": "place"}]}
        self.localize = Mock(side_effect=lambda body, lang: {**body, "lang": lang})
        searcher = SimpleNamespace(search=Mock(return_value=self.body), localize=self.localize)
        server = http_routes.Server(("127.0.0.1", 0), http_routes.make_handler(SimpleNamespace(places=searcher), 0))
        worker = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True)
        worker.start()
        self.addCleanup(lambda: (server.shutdown(), server.server_close(), worker.join(timeout=2)))
        self.address = server.server_address

    def get(self, headers: dict[str, str]) -> tuple[dict[str, str], dict[str, object]]:
        connection = http.client.HTTPConnection(*self.address, timeout=3)
        try:
            connection.request("GET", "/place?q=" + urllib.parse.quote("역"), headers=headers)
            response = connection.getresponse()
            return dict(response.getheaders()), json.loads(response.read())
        finally:
            connection.close()

    def test_place_language_follows_accept_language(self):
        for header, lang in ((None, "ko"), ("en-US,en;q=0.9", "en"), ("ja", "ja"), ("zh-TW", "zh-Hant"), ("fr", "en")):
            with self.subTest(header=header):
                headers, body = self.get({"Accept-Language": header} if header else {})
                self.assertEqual(body["lang"], lang)
                self.assertEqual(headers["Vary"], "Accept-Language")


if __name__ == "__main__":
    unittest.main()
