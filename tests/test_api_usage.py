"""장부가 없는 바깥 API 의 사용 기록: 세기 · 날짜 바뀜 · 이어 세기 · 실패 종류 · 부르는 자리마다 한 번."""
import io
import json
import tempfile
import unittest
import urllib.error
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

from server.clock import KST
from server.services.api_usage import LABELS, ApiUsageService
from server.sources import api_usage, apns, fcm, juso, kakao, kma, naru, seoul_open
from server.sources.api_usage import KEYS, ApiUsage, error_kind, track
from server.sources.osrm import OsrmSource
from server.store.course_cache import CourseCache

NOON = datetime(2027, 1, 15, 12, tzinfo=KST).timestamp()
SECRET = "SECRET-KEY"


class Clock:
    def __init__(self, now=NOON):
        self.now = now

    def __call__(self):
        return self.now


def reply(body):
    return lambda *_args, **_kwargs: io.BytesIO(body if isinstance(body, bytes) else json.dumps(body).encode())


def http_error(status, body=b"{}"):
    def opener(*_args, **_kwargs):
        raise urllib.error.HTTPError(f"https://x/?key={SECRET}", status, SECRET, {}, io.BytesIO(body))
    return opener


def raising(error):
    def opener(*_args, **_kwargs):
        raise error
    return opener


class UsageTest(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        self.usage = ApiUsage(self.clock)

    def row(self, key="kakao"):
        return self.usage.snapshot()["rows"][key]

    def test_counts_reset_at_korean_midnight_but_times_stay(self):
        with track("kakao", self.usage):
            pass
        with self.assertRaises(ValueError), track("kakao", self.usage):
            raise ValueError(SECRET)
        self.assertEqual(self.row(), {"calls": 2, "failures": 1, "lastSuccess": NOON, "lastFailure": NOON, "lastFailureKind": "bad_response"})
        self.clock.now = datetime(2027, 1, 16, 0, 0, 1, tzinfo=KST).timestamp()
        self.assertEqual(self.row(), {"calls": 0, "failures": 0, "lastSuccess": NOON, "lastFailure": NOON, "lastFailureKind": "bad_response"})

    def test_a_broken_counter_never_touches_the_request(self):
        with patch.object(self.usage, "record", side_effect=RuntimeError("broken")):
            with track("kakao", self.usage):
                answer = "그대로"
            self.assertEqual(answer, "그대로")
            with self.assertRaises(OSError) as caught, track("kakao", self.usage):
                raise OSError("원래 예외")
            self.assertEqual(str(caught.exception), "원래 예외")
        with track("없는 이름", self.usage):
            pass

    def test_error_kinds_are_fixed_codes(self):
        cases = [(TimeoutError(), "timeout"), (urllib.error.URLError(TimeoutError()), "timeout"), (ConnectionResetError(), "network"),
                 (urllib.error.HTTPError("", 429, "", {}, None), "http_4xx"), (urllib.error.HTTPError("", 503, "", {}, None), "http_5xx"),
                 (KeyError("x"), "bad_response")]
        for error, kind in cases:
            with self.subTest(error=type(error).__name__, kind=kind):
                self.assertEqual(error_kind(error), kind)

    def test_restart_continues_and_writes_only_when_changed(self):
        with tempfile.TemporaryDirectory() as folder:
            cache = CourseCache(Path(folder))
            first = ApiUsageService(self.usage, cache, {})
            with track("kma", self.usage):
                pass
            self.assertTrue(first.save())
            self.assertFalse(first.save())
            self.clock.now += 600
            again = ApiUsage(self.clock)
            second = ApiUsageService(again, cache, {"kma": True})
            second.restore()
            view = second.view()
            self.assertEqual(view["since"], "2027-01-15T12:00:00+09:00")
            row = {one["key"]: one for one in view["services"]}["kma"]
            self.assertEqual(row, {"key": "kma", "label": "기상청 날씨", "configured": True, "day": "2027-01-15", "calls": 1, "failures": 0,
                                   "lastSuccessAt": "2027-01-15T12:00:00+09:00", "lastFailureAt": None, "lastFailureKind": None})
            self.clock.now += 86400   # 하루 뒤에 켜면 수는 0 · 시각은 남는다
            later = ApiUsage(self.clock)
            ApiUsageService(later, cache, {}).restore()
            self.assertEqual((later.snapshot()["rows"]["kma"]["calls"], later.snapshot()["rows"]["kma"]["lastSuccess"]), (0, NOON))

    def test_wrong_journey_setting_turns_off_only_what_needs_it(self):
        # 카카오 · 걷기는 내려 갈 곳(CourseConfig)도 불러 길찾기 설정과 무관하게 켜져 있다
        env = {"JOURNEY_WORKERS": "abc", "KAKAO_REST_KEY": SECRET, "JUSO_ENG_KEY": SECRET, "KMA_SERVICE_KEY": SECRET}
        with patch.dict("os.environ", env):
            rows = {one["key"]: one["configured"] for one in ApiUsageService(self.usage, CourseCache(Path("/nonexistent"))).view()["services"]}
        self.assertEqual((rows["kakao"], rows["juso"], rows["osrm"], rows["kma"]), (True, False, True, True))

    def test_failed_save_leaves_no_temporary_file(self):
        with tempfile.TemporaryDirectory() as folder:
            service = ApiUsageService(self.usage, CourseCache(Path(folder)), {})
            self.assertTrue(service.save())
            before = (Path(folder) / "api-usage.json").read_bytes()
            for broken in ("json.dump", "os.replace"):
                with track("kma", self.usage):
                    pass
                with self.subTest(broken=broken), patch(f"server.store.course_cache.{broken}", side_effect=OSError("disk full")):
                    for _ in range(2):
                        with self.assertRaisesRegex(OSError, "disk full"):   # 오류는 그대로 올라온다
                            service.save()
                    self.assertEqual([path.name for path in Path(folder).iterdir()], ["api-usage.json"])
                    self.assertEqual((Path(folder) / "api-usage.json").read_bytes(), before)
            self.assertTrue(service.save())   # 다음 차례에 다시 쓴다

    def test_broken_saved_values_are_dropped(self):
        for saved in ({}, {"since": "어제"}, {"since": NOON - 9, "day": "2027-01-15", "rows": []},
                      {"since": NOON - 9, "day": "2027-01-15", "rows": {"kma": {"calls": 1, "failures": 5, "lastSuccess": NOON + 99,
                                                                             "lastFailure": NOON - 1, "lastFailureKind": SECRET}}}):
            with self.subTest(saved=saved):
                usage = ApiUsage(self.clock)
                usage.restore(saved)
                self.assertEqual(usage.snapshot()["rows"]["kma"], self.row("kma"))

    def test_never_called_is_zero_and_null(self):
        view = ApiUsageService(self.usage, CourseCache(Path("/nonexistent")), {}).view()
        self.assertEqual([one["key"] for one in view["services"]], list(KEYS))
        self.assertEqual(set(LABELS), set(KEYS))
        for one in view["services"]:
            self.assertEqual((one["calls"], one["failures"], one["lastSuccessAt"], one["lastFailureAt"], one["lastFailureKind"], one["configured"]),
                             (0, 0, None, None, None, False))


class CallSiteTest(unittest.TestCase):
    """부르는 자리마다: 몇 번 세고 어떤 종류로 적나."""

    def setUp(self):
        self.usage = ApiUsage(Clock())
        swap = patch.object(api_usage, "USAGE", self.usage)
        swap.start()
        self.addCleanup(swap.stop)

    def counted(self, key):
        row = self.usage.snapshot()["rows"][key]
        self.assertNotIn(SECRET, json.dumps(self.usage.snapshot()))
        return row["calls"], row["failures"], row["lastFailureKind"]

    def check(self, key, call, opener, expected, raises=None):
        self.usage.__init__(Clock())
        with patch("urllib.request.urlopen", opener):
            if raises:
                with self.assertRaises(raises):
                    call()
            else:
                call()
        self.assertEqual(self.counted(key), expected)

    def test_kakao(self):
        self.check("kakao", lambda: kakao.search_places(SECRET, "집"), reply({"documents": []}), (2, 0, None))   # 키워드 → 주소
        self.check("kakao", lambda: kakao.search_places(SECRET, "집"), http_error(429), (1, 1, "http_4xx"), urllib.error.HTTPError)
        self.check("kakao", lambda: kakao.search_places("", "집"), reply({}), (0, 0, None), RuntimeError)
        self.check("kakao", lambda: kakao.address_at(SECRET, 37.5, 127), reply({"documents": []}), (1, 0, None))
        self.check("kakao", lambda: kakao.address_at(SECRET, 37.5, 127), reply([]), (1, 1, "bad_response"), ValueError)
        self.check("kakao", lambda: kakao.category_places(SECRET, "CE7", 37.5, 127, 300), raising(TimeoutError()), (1, 1, "timeout"), TimeoutError)

    def test_kma(self):
        def call():
            return kma.ultra_ncst(SECRET, "20270115", "1200", 60, 127)

        def answer(code):
            return {"response": {"header": {"resultCode": code}, "body": {"items": {"item": []}}}}
        self.check("kma", call, reply(answer("00")), (1, 0, None))
        self.check("kma", call, reply(answer("03")), (1, 0, None), kma.KmaError)   # 자료 없음은 제대로 답한 것
        self.check("kma", call, reply(answer("22")), (1, 1, "rejected"), kma.KmaError)
        self.check("kma", call, reply({"OpenAPI_ServiceResponse": {"cmmMsgHeader": {"returnReasonCode": "30"}}}), (1, 1, "rejected"), kma.KmaError)
        self.check("kma", call, reply(b"<xml/>"), (1, 1, "bad_response"), kma.KmaError)
        self.check("kma", call, http_error(401, b"no"), (1, 1, "http_4xx"), kma.KmaError)
        self.check("kma", call, raising(urllib.error.URLError(TimeoutError())), (1, 1, "timeout"), kma.KmaError)

    def test_juso(self):
        def call():
            return juso.english_address(SECRET, "서울 종로구 종로 1")
        self.check("juso", call, reply({"results": {"common": {"errorCode": "0"}, "juso": None}}), (1, 0, None))
        self.check("juso", call, reply({"results": {"common": {"errorCode": "E0001"}}}), (1, 1, "rejected"), ValueError)
        self.check("juso", lambda: juso.english_address(SECRET, "abc"), reply({}), (0, 0, None))   # 보낼 글자가 없으면 부르지 않는다

    def test_seoul_open(self):
        def page():
            return seoul_open.fetch(SECRET, "svc", 1, 5)

        def crowd():
            return seoul_open.fetch_ppltn(SECRET, "POI001")
        self.check("seoulOpen", page, reply({"svc": {"list_total_count": 1, "RESULT": {"CODE": "INFO-000"}, "row": [{}]}}), (1, 0, None))
        self.check("seoulOpen", page, reply({"RESULT": {"CODE": "INFO-200"}}), (1, 0, None))
        self.check("seoulOpen", page, reply({"RESULT": {"CODE": "INFO-100"}}), (1, 1, "rejected"), seoul_open.SeoulOpenError)
        self.check("seoulOpen", crowd, reply({"RESULT": {"RESULT.CODE": "INFO-200"}}), (1, 0, None))
        self.check("seoulOpen", crowd, reply(b"<xml/>"), (1, 1, "bad_response"), seoul_open.SeoulOpenError)
        self.check("seoulOpen", crowd, reply({"RESULT": {"RESULT.CODE": "ERROR-500"}}), (1, 1, "rejected"), seoul_open.SeoulOpenError)

    def test_naru_and_osrm(self):
        box = (37, 38, 126, 127)
        self.check("naru", lambda: naru.fetch_page("https://n", box, 0), reply({"total": 0, "items": []}), (1, 0, None))
        self.check("naru", lambda: naru.fetch_page("https://n", box, 0), reply({"items": []}), (1, 1, "bad_response"), naru.NaruError)
        walk = OsrmSource("http://o")
        self.check("osrm", lambda: walk.nearest((37.5, 127), 5), reply({"waypoints": []}), (1, 0, None))
        self.check("osrm", lambda: walk.nearest((37.5, 127), 5), raising(ConnectionRefusedError()), (1, 1, "network"), ConnectionRefusedError)

    def test_apns(self):
        class Token:
            def bearer(self):
                return SECRET

            def expire(self):
                return False

        def send(*answers):
            self.usage.__init__(Clock())
            client = apns.ApnsClient(Token(), "app")
            with patch.object(client, "_request", side_effect=list(answers)):
                client.send_live_activity("ab" * 32, {"aps": {}})
            return self.counted("apns")
        self.assertEqual(send((200, b"")), (1, 0, None))
        self.assertEqual(send(apns._Retry(), (200, b"")), (1, 0, None))   # 쉬던 연결이 끊긴 것은 세지 않는다
        self.assertEqual(send(apns._Retry(), apns._Retry()), (1, 1, "network"))
        self.assertEqual(send((410, b'{"reason":"Unregistered"}')), (1, 0, None))   # 지워진 앱 — APNs 는 제대로 답했다
        self.assertEqual(send((400, b'{"reason":"BadDeviceToken"}')), (1, 1, "http_4xx"))
        self.assertEqual(send(apns.ApnsError("stream reset")), (1, 1, "bad_response"))

    def test_fcm(self):
        account = fcm.ServiceAccount.__new__(fcm.ServiceAccount)
        object.__setattr__(account, "project_id", "syung-test")

        def send(*answers):
            self.usage.__init__(Clock())
            with patch.object(fcm, "load_service_account", return_value=account), patch.object(fcm, "assertion", return_value=SECRET):
                replies = iter(answers)

                def post(*_args):
                    answer = next(replies)
                    if isinstance(answer, Exception):
                        raise answer
                    return answer
                fcm.FcmClient("{}", post=post).send_data("t" * 40, {"a": "b"}, 60, "ride")
            return self.counted("fcm")
        token = (200, json.dumps({"access_token": SECRET, "expires_in": 3600}).encode())
        self.assertEqual(send(token, (200, b"{}")), (2, 0, None))   # 접근 토큰 받기 + 보내기
        self.assertEqual(send(token, (404, b'{"error":{"details":[{"errorCode":"UNREGISTERED"}]}}')), (2, 0, None))
        self.assertEqual(send(token, (503, b"")), (2, 1, "http_5xx"))
        self.assertEqual(send(token, TimeoutError()), (2, 1, "timeout"))
        self.assertEqual(send((400, b"")), (1, 1, "http_4xx"))
        self.assertEqual(send((200, b"{}")), (1, 1, "bad_response"))


if __name__ == "__main__":
    unittest.main()
