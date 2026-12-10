"""좌표 → 주소(/api/place/reverse — 지도 길게 눌러 출발 · 도착) — 바깥 API 없이 가짜 응답으로 확인한다.
응답 꼴은 카카오 공식 문서(로컬 개발 가이드 「좌표로 주소 변환하기」 · 2026-12-10 확인) 예시 그대로."""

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
from server.sources import kakao

KEY = "fixture-kakao-key"
ROAD = "경기도 안성시 죽산면 죽산초교길 69-4"
JIBUN = "경기 안성시 죽산면 죽산리 343-1"
SEOUL = "서울 강남구 테헤란로 152"
SEOUL_EN = "152, Teheran-ro, Gangnam-gu, Seoul"


def answer(documents: list[object]) -> io.BytesIO:
    return io.BytesIO(json.dumps({"meta": {"total_count": len(documents)}, "documents": documents}).encode())


class KakaoAddressAtTest(unittest.TestCase):
    def call(self, reply: io.BytesIO) -> tuple[tuple[str, str] | None, Mock]:
        opener = Mock(return_value=reply)
        with patch.object(kakao.urllib.request, "urlopen", opener):
            return kakao.address_at(KEY, 37.0789561558879, 127.423084873712), opener

    def test_road_address_first_and_key_only_in_header(self):
        found, opener = self.call(answer([{"road_address": {"address_name": ROAD}, "address": {"address_name": JIBUN}}]))
        self.assertEqual(found, (ROAD, "road"))
        request = opener.call_args.args[0]
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(request.full_url).query)
        self.assertEqual(urllib.parse.urlsplit(request.full_url).path, "/v2/local/geo/coord2address.json")
        self.assertEqual((query["x"], query["y"], query["input_coord"]), (["127.423084873712"], ["37.0789561558879"], ["WGS84"]))
        self.assertNotIn(KEY, request.full_url)
        self.assertEqual(request.get_header("Authorization"), f"KakaoAK {KEY}")

    def test_jibun_when_no_road_address_and_none_when_nothing(self):
        self.assertEqual(self.call(answer([{"road_address": None, "address": {"address_name": JIBUN}}]))[0], (JIBUN, "jibun"))
        self.assertIsNone(self.call(answer([]))[0])   # 바다 등 주소 없는 자리
        self.assertIsNone(self.call(answer([{"road_address": None, "address": None}]))[0])

    def test_cut_response_is_an_os_error(self):
        """응답이 중간에 끊기면(IncompleteRead) 통신 실패(OSError)로 — places 가 None 을 내 503 이 된다(리뷰 2026-12-10)."""
        opener = Mock(side_effect=http.client.IncompleteRead(b"{"))
        with patch.object(kakao.urllib.request, "urlopen", opener), self.assertRaises(OSError) as caught:
            kakao.address_at(KEY, 37.5, 127.0)
        self.assertNotIn(KEY, str(caught.exception))
        service = places.PlaceSearch(JourneyConfig(kakao_key=KEY), search=Mock())
        with patch.object(kakao.urllib.request, "urlopen", opener):
            self.assertIsNone(service.reverse(37.5, 127.0))

    def test_bad_body_and_missing_key_raise(self):
        with self.assertRaises(ValueError):
            self.call(io.BytesIO(b"[]"))
        with self.assertRaises(RuntimeError):
            kakao.address_at("", 37.5, 127.0)


class ReverseServiceTest(unittest.TestCase):
    def setUp(self):
        self.now = 1_000.0
        clock = patch.object(places.time, "time", side_effect=lambda: self.now)
        clock.start()
        self.addCleanup(clock.stop)
        self.address = Mock(return_value=(SEOUL, "road"))
        self.english = Mock(side_effect=lambda key, text: {SEOUL: SEOUL_EN}.get(text))
        self.service = places.PlaceSearch(JourneyConfig(kakao_key="k", juso_eng_key="j"), search=Mock(),
                                          english=self.english, address=self.address)

    def test_same_spot_is_kept_for_a_day(self):
        self.assertEqual(self.service.reverse(37.500001, 127.0), {"address": SEOUL, "kind": "road"})
        self.assertEqual(self.service.reverse(37.500002, 127.0), {"address": SEOUL, "kind": "road"})   # 소수 5자리가 같다
        self.assertEqual(self.address.call_count, 1)
        self.now += 86400
        self.service.reverse(37.500001, 127.0)
        self.assertEqual(self.address.call_count, 2)

    def test_no_address_is_null_and_failures_are_not_kept(self):
        self.address.return_value = None
        self.assertEqual(self.service.reverse(37.0, 126.0), {"address": None, "kind": None})
        self.address.side_effect = OSError("timed out")
        self.assertIsNone(self.service.reverse(37.1, 126.0))
        self.address.side_effect = None
        self.address.return_value = (SEOUL, "road")
        self.assertEqual(self.service.reverse(37.1, 126.0)["address"], SEOUL)

    def test_outside_korea_is_no_address_without_calling(self):
        for lat, lng in ((35.68, 139.76), (0.0, 0.0), (37.5, 123.9)):
            with self.subTest(lat=lat, lng=lng):
                self.assertEqual(self.service.reverse(lat, lng), {"address": None, "kind": None})
        self.address.assert_not_called()

    def test_foreign_screens_get_english_address(self):
        body = self.service.reverse(37.5, 127.0)
        assert body is not None
        self.assertIs(self.service.localize_address(body, "ko"), body)
        self.assertEqual(self.service.localize_address(body, "ja"), {"address": SEOUL_EN, "kind": "road"})
        self.assertEqual(body["address"], SEOUL)   # 담아 둔 한국어 원문은 그대로
        none = {"address": None, "kind": None}
        self.assertIs(self.service.localize_address(none, "en"), none)
        unknown = {"address": "서울 어딘가 1", "kind": "jibun"}
        self.assertEqual(self.service.localize_address(unknown, "en"), unknown)   # 영문을 못 찾으면 한국어 그대로


class ReverseHttpTest(unittest.TestCase):
    def setUp(self):
        self.reverse = Mock(return_value={"address": SEOUL, "kind": "road"})
        self.localize = Mock(side_effect=lambda body, lang: {**body, "lang": lang})
        searcher = SimpleNamespace(reverse=self.reverse, localize_address=self.localize)
        server = http_routes.Server(("127.0.0.1", 0), http_routes.make_handler(SimpleNamespace(places=searcher), 0))
        worker = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True)
        worker.start()
        self.addCleanup(lambda: (server.shutdown(), server.server_close(), worker.join(timeout=2)))
        self.server_address = server.server_address

    def get(self, query: str, headers: dict[str, str] | None = None) -> tuple[int, dict[str, object]]:
        connection = http.client.HTTPConnection(*self.server_address, timeout=3)
        try:
            connection.request("GET", "/api/place/reverse?" + query, headers=headers or {})
            response = connection.getresponse()
            return response.status, json.loads(response.read())
        finally:
            connection.close()

    def test_answers_address_in_screen_language(self):
        status, body = self.get("lat=37.5&lng=127.0", {"Accept-Language": "en-US"})
        self.assertEqual((status, body), (200, {"address": SEOUL, "kind": "road", "lang": "en"}))
        self.reverse.assert_called_once_with(37.5, 127.0)

    def test_bad_coordinates_are_400_and_failure_is_503(self):
        for query in ("lat=37.5", "lat=x&lng=127", "lat=91&lng=127", "lat=nan&lng=127"):
            with self.subTest(query=query):
                status, body = self.get(query)
                self.assertEqual((status, body["error"]["code"]), (400, "bad_coordinates"))
        self.reverse.assert_not_called()
        self.reverse.return_value = None
        status, body = self.get("lat=37.5&lng=127.0")
        self.assertEqual((status, body), (503, {"error": {"code": "unavailable", "message": "주소를 받지 못했어요"}}))
        self.localize.assert_not_called()


if __name__ == "__main__":
    unittest.main()
