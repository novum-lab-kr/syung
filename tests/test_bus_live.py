import io
import json
import tempfile
import threading
import time
import unittest
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from server import bus_live_proxy as bus
from server.routes import bus as bus_routes
from server.services import bus as bus_service
from server.services.runtime import Services
from server.sources import gyeonggi_bus, seoul_bus
from server.store.bus_quota import FOLLOW, WATCH

R1, R2 = "100100001", "100100002"
ROUTES = {rid: {"id": rid, "path": [[126.98, 37.57], [126.99, 37.58]], "stopIds": []} for rid in (R1, R2)}
ROW = {"vehId": "12345", "gpsX": "126.98", "gpsY": "37.57", "sectOrd": "4",
       "stopFlag": "1", "islastyn": "1", "dataTm": "20261003000000", "isrunyn": "1"}


def bus_samples_kst():
    from server.clock import KST
    return KST


class PayloadTest(unittest.TestCase):
    def test_xml_json_and_singleton(self):
        raw = b'<ServiceResult><msgHeader><headerCd>0</headerCd></msgHeader><msgBody><itemList><vehId>12345</vehId></itemList></msgBody></ServiceResult>'
        self.assertEqual(bus.parse_payload(raw), [{"vehId": "12345"}])
        for items in ([ROW], ROW):
            raw = json.dumps({"msgHeader": {"headerCd": "0"}, "msgBody": {"itemList": items}}).encode()
            self.assertEqual(bus.parse_payload(raw), [ROW])

    def test_empty_is_success_but_auth_and_malformed_are_not(self):
        self.assertEqual(bus.parse_payload(b'<ServiceResult><msgHeader><headerCd>8</headerCd></msgHeader></ServiceResult>'), [])
        # 4 "결과가 없습니다": 지금 다니는 버스가 없다(낮의 심야 노선) — 오류가 아니다
        self.assertEqual(bus.parse_payload('{"msgHeader":{"headerCd":"4","headerMsg":"결과가 없습니다."},"msgBody":{"itemList":null}}'.encode()), [])
        for raw in (b"<html>upstream down</html>", b"{}", b"garbage", b'{"msgHeader":{"headerCd":0},"msgBody":[]}',
                    b'<!DOCTYPE x [<!ENTITY secret "x">]><x/>'):
            with self.subTest(raw=raw), self.assertRaises(bus.BusError):
                bus.parse_payload(raw)
        with self.assertRaises(bus.BusError) as caught:
            bus.parse_payload(b'<OpenAPI_ServiceResponse><cmmMsgHeader><returnReasonCode>30</returnReasonCode><errMsg>SECRET</errMsg></cmmMsgHeader></OpenAPI_ServiceResponse>')
        self.assertEqual(caught.exception.code, "upstream_auth")
        self.assertNotIn("SECRET", str(caught.exception))

    def test_coordinates_times_flags_and_no_invented_speed(self):
        position = bus.normalize_positions([ROW], R1)[0]
        self.assertEqual(position["receivedAt"], "2026-10-02T15:00:00+00:00")
        self.assertEqual(position["stopSequence"], 4)
        self.assertTrue(position["lastBus"] and position["atStop"])
        self.assertIsNone(position["speedKph"])
        self.assertIsNone(position["heading"])
        self.assertEqual(bus.measurement_time("2026-10-03 00:00:00"), position["receivedAt"])
        self.assertIsNone(bus.measurement_time("bad"))
        self.assertIsNone(bus.normalize_positions([{**ROW, "dataTm": ""}], R1)[0]["receivedAt"])

    def test_invalid_and_inactive_vehicles_never_become_map_points(self):
        rows = [{**ROW, "gpsX": value} for value in ("nan", "inf", "200000", "0", "")]
        rows += [{**ROW, "isrunyn": "0"}, {**ROW, "isrunyn": "N"}, {**ROW, "vehId": ""},
                 {"vehId": "1", "posX": "200000", "posY": "400000"}, {**ROW, "routeId": R2}]
        self.assertEqual(bus.normalize_positions(rows, R1), [])

    def test_duplicate_vehicle_uses_latest_measurement(self):
        rows = [{**ROW, "dataTm": "20261003000010", "gpsX": "127"}, ROW]
        self.assertEqual(len(bus.normalize_positions(rows, R1)), 1)
        self.assertEqual(bus.normalize_positions(rows, R1)[0]["lng"], 127)

    def test_key_encoded_once_and_never_in_config_repr(self):
        urls = []
        class Response(io.BytesIO):
            pass
        def opener(request, timeout):
            urls.append(request.full_url)
            return Response(b'{"msgHeader":{"headerCd":"0"},"msgBody":{"itemList":[]}}')
        with patch.object(seoul_bus.urllib.request, "urlopen", side_effect=opener):
            for key in ("secret+/=", "secret%2B%2F%3D"):
                config = bus.Config(key=key)
                self.assertNotIn("secret", repr(config))
                self.assertEqual(bus.fetch_positions(R1, config), [])
        self.assertEqual(urls[0], urls[1])
        self.assertEqual(urllib.parse.parse_qs(urllib.parse.urlsplit(urls[0]).query)["serviceKey"], ["secret+/="])


class HttpErrorTest(unittest.TestCase):
    def error(self, code, body):
        return urllib.error.HTTPError("http://x", code, "x", {}, io.BytesIO(body.encode()))

    def test_401_with_limit_message_is_quota_not_auth(self):
        # 2026-10-07 버스 위치 API 가 한도를 넘겼을 때 실제 본문
        quota = '{"error":"Unauthorized","message":"유효하지 않은 서비스키입니다: 서비스 요청제한 횟수 초과 에러","status":401}'
        self.assertEqual(bus.http_error_code(self.error(401, quota)), "upstream_quota")
        self.assertEqual(bus.http_error_code(self.error(401, '{"message":"SERVICE_KEY_IS_NOT_REGISTERED_ERROR"}')), "upstream_auth")
        self.assertEqual(bus.http_error_code(self.error(429, "")), "upstream_quota")
        self.assertEqual(bus.http_error_code(self.error(500, "")), "upstream_error")

    def test_quota_401_backs_off_at_once_and_is_not_retried(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        calls = []
        def fetch(rid, config):
            calls.append(rid)
            raise bus.BusError("upstream_quota")
        now = datetime(2026, 10, 7, 5, tzinfo=timezone.utc).timestamp()
        proxy = bus.BusProxy(bus.Config(key="k", quota_file=Path(directory.name) / "q.json", daily_limit=100000),
                             routes=ROUTES, fetch=fetch, clock=lambda: now)
        bus_routes.positions(proxy, {"routes": [R1]})
        self.assertEqual(len(calls), 1, "한도 초과는 그 자리에서 다시 부르지 않는다")
        self.assertGreater(proxy.backoff_until, now)


class ProxyTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.now = datetime(2026, 10, 2, 15, tzinfo=timezone.utc).timestamp()  # KST midnight
        self.path = Path(self.directory.name) / "quota.json"
        self.calls = []

    def config(self, **kwargs):
        return bus.Config(key="test-secret", quota_file=self.path, **kwargs)

    def fetch(self, rid, config):
        self.calls.append(rid)
        return [ROW]

    def spend_spare(self):
        """남는 하루치(WATCH)를 다 쓴 장부: 평소 간격만 남는다."""
        quiet = patch.object(bus_service, "WATCH", WATCH._replace(share=0))
        quiet.start()
        self.addCleanup(quiet.stop)

    def proxy(self, **kwargs):
        return bus.BusProxy(self.config(**kwargs), routes=ROUTES, fetch=self.fetch, clock=lambda: self.now)

    def get(self, proxy, *ids, focus=None, follow=None):
        query = {"routes": [",".join(ids)]}
        if follow:
            query["follow"] = [follow]
        if focus:
            query["focus"] = [focus]
        body, status = bus_routes.positions(proxy, query)
        self.assertEqual(status, 200)
        return body

    def test_missing_key_and_empty_view_never_fetch(self):
        proxy = bus.BusProxy(bus.Config(quota_file=self.path), routes=ROUTES, fetch=self.fetch, clock=lambda: self.now)
        body = self.get(proxy, R1)
        self.assertFalse(body["ok"])
        self.assertEqual(body["mode"], "unavailable")
        self.assertEqual(body["buses"], [])
        self.get(self.proxy())
        self.assertEqual(self.calls, [])
        self.assertFalse(self.path.exists())

    def test_mock_requires_explicit_mode_and_marks_every_vehicle(self):
        proxy = self.proxy(mode="mock")
        body = self.get(proxy, R1, R2)
        self.assertTrue(body["ok"])
        self.assertEqual(body["mode"], "mock")
        self.assertEqual(body["busCount"], 2)
        self.assertTrue(all(b["mock"] and b["id"].startswith("mock:") for b in body["buses"]))
        self.assertEqual(self.calls, [])
        self.assertFalse(self.path.exists())

    def test_invalid_unknown_excess_routes_and_focus_are_rejected_without_quota(self):
        proxy = self.proxy()
        for query in ({"routes": ["../../secret"]}, {"routes": ["999999999"]},
                      {"routes": [R1], "focus": [R2]}, {"focus": [R1]},
                      {"routes": [R1], "focus": [R1, R1]},
                      {"routes": [R1], "follow": [R2]}, {"follow": [R1]},
                      {"routes": [R1], "follow": [R1, R1]},
                      {"routes": [",".join(str(100100000+i) for i in range(10))]}):
            with self.subTest(query=query):
                self.assertEqual(bus_routes.positions(proxy, query)[1], 400)
        self.assertEqual(self.calls, [])

    def test_focus_cache_and_global_pacing(self):
        proxy = self.proxy()
        body = self.get(proxy, R1, R2, focus=R2)
        self.assertEqual(self.calls, [R2])
        self.assertEqual(body["routes"][R2]["status"], "fresh")
        self.assertEqual(body["routes"][R1]["status"], "deferred")
        self.now += 10
        body = self.get(proxy, R2)
        self.assertEqual(body["routes"][R2]["status"], "cached")
        self.assertEqual(body["quota"]["used"], 1)
        self.now += 82
        body = self.get(proxy, R2, R1)
        self.assertEqual(self.calls, [R2, R1])
        self.assertEqual(body["routes"][R2]["status"], "stale")

    def test_answers_are_recorded_per_kst_day_without_plate_numbers(self):
        folder = Path(self.directory.name) / "bus"
        self.fetch = lambda rid, config: (self.calls.append(rid), [{**ROW, "plainNo": "서울70사1234", "sectDist": "120"}])[1]
        self.get(self.proxy(record_dir=folder), R1)
        rows = [json.loads(x) for x in (folder / "20261003.jsonl").read_text(encoding="utf-8").splitlines()]
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["routeId"], R1)
        self.assertEqual(rows[0]["sectOrd"], "4")
        self.assertEqual(rows[0]["sectDist"], "120")
        self.assertNotIn("plainNo", rows[0])
        self.assertEqual(rows[0]["fetchedAt"], bus.iso(self.now))

    def test_unwritable_record_folder_still_serves_buses(self):
        blocker = Path(self.directory.name) / "file"
        blocker.write_text("x")
        body = self.get(self.proxy(record_dir=blocker / "bus"), R1)
        self.assertEqual(body["busCount"], 1)

    def test_calls_are_spaced_evenly_day_and_night(self):
        midnight = self.now + 86400   # self.now = KST 00:00
        for hour in (0, 1, 5, 14, 23):   # 하루를 고르게 쓰면 새벽도 낮과 같은 간격이다
            left = 9500 * (24 - hour) // 24
            self.assertAlmostEqual(bus.pacing(self.now + hour * 3600, midnight, left), 86400 / 9500, places=1)

    def test_watched_route_is_refreshed_first_at_any_hour(self):
        self.spend_spare()
        proxy = self.proxy()   # self.now = KST 00:00, 수집 시간 밖
        self.get(proxy, R2)
        self.now += 60
        self.get(proxy, R2)   # 지도는 계속 다시 묻는다(호출 간격 약 91초 전이라 못 부름)
        self.now += 40   # 호출 간격이 지났다
        self.assertEqual(proxy.background_once(R1), (0.5, False))
        self.assertEqual(self.calls, [R2, R2])
        self.assertEqual(self.get(proxy, R2)["routes"][R2]["status"], "cached")   # 지도가 다시 물을 땐 이미 새것

    def test_learning_calls_only_when_no_watched_route_is_due(self):
        self.spend_spare()
        self.now += 6 * 3600   # 06:00
        proxy = self.proxy()
        self.get(proxy, R2)
        self.now += 60
        self.get(proxy, R2)
        self.now += 40
        self.assertEqual(proxy.background_once(R1), (0.5, False))   # 보는 노선 먼저
        self.assertEqual(self.calls, [R2, R2])
        self.now += 100   # R2 를 더 안 묻는다: 보는 중이 아니다
        self.assertEqual(proxy.background_once(R1), (0.5, True))
        self.assertEqual(self.calls, [R2, R2, R1])
        # 남은 수집 몫(950 − 250 − 2)을 24시까지 고르게: 그 전엔 부르지 않는다
        self.assertAlmostEqual(proxy.sample_at - self.now, (18 * 3600 - 200) / 698, places=3)
        self.assertFalse(proxy.background_once(R2)[1])

    def test_sampler_skips_a_learning_route_someone_just_refreshed(self):
        self.now += 6 * 3600
        proxy = self.proxy()
        self.get(proxy, R1)   # 지도가 보는 중: 방금 새로 받았다
        self.now += 10
        used, sample_at = proxy.ledger.view(self.now)["used"], proxy.sample_at
        self.assertEqual(proxy.background_once(R1), (0.5, True))   # 차례는 넘기고
        self.assertEqual(proxy.ledger.view(self.now)["used"], used)   # 장부에 안 센다
        self.assertEqual(proxy.sample_at, sample_at)   # 다음 학습 노선의 차례를 미루지 않는다
        self.assertEqual(self.calls, [R1])   # 또 부르지 않는다
        self.assertEqual(proxy.cache[R1][0], self.now - 10)   # 캐시 시각 그대로: 보는 지도의 다음 갱신 때가 안 밀린다

    def test_sampler_keeps_the_reserve_for_the_map(self):
        self.now += 6 * 3600
        proxy = self.proxy(daily_limit=5, sample_reserve=3, min_interval=1)
        called = []
        for _ in range(6):
            self.now += 10000
            called.append(proxy.background_once(R1)[1])
        self.assertEqual(called.count(True), 2)
        self.now += 10000
        self.assertEqual(self.get(proxy, R1)["routes"][R1]["status"], "fresh")   # 지도 몫은 남아 있다

    def test_background_loop_takes_learning_routes_in_turn(self):
        self.now += 6 * 3600
        proxy = self.proxy(sample_routes=(R1, R2, "999999999"))
        def sleep(t):
            self.now += max(t, proxy.sample_at - self.now)
            if len(self.calls) >= 3:
                raise StopIteration
        with self.assertRaises(StopIteration):
            bus.background_loop(proxy, sleep=sleep)
        self.assertEqual(self.calls, [R1, R2, R1])   # 모르는 노선은 빼고 번갈아

    def test_learning_routes_rotate_every_day(self):
        from server.jobs.bus_samples import day_routes
        ids = [f"1001{i:05d}" for i in range(25)]
        days = [day_routes(ids, d, 9400) for d in range(3)]
        self.assertEqual([len(d) for d in days], [10, 10, 10], "하루 9,400번이면 노선 10개(하나에 약 900번)")
        self.assertGreaterEqual(len(set(days[0]) & set(days[1])), 1, "전날 학습 노선이 다음 날 채점에도 걸린다")
        self.assertEqual(sorted(set(sum([day_routes(ids, d, 9400) for d in range(5)], []))), sorted(ids), "며칠이면 모든 노선을 돈다")
        self.assertEqual(day_routes(ids, 0, 9400), days[0], "같은 날은 같은 노선(다시 띄워도)")
        self.assertEqual(len(day_routes(ids, 0, 100)), 1)
        self.assertEqual(day_routes([], 0, 9400), [])

    def test_learning_routes_skip_night_routes(self):
        from server.jobs.bus_samples import is_night_route, sample_routes
        self.assertTrue(all(is_night_route({"name": n}) for n in ("N30", "N16", "새벽A148", "심야A21")))
        self.assertFalse(any(is_night_route({"name": n}) for n in ("400", "6411", "N", "남산01", "", None)))
        routes = {f"1001{i:05d}": {"id": f"1001{i:05d}", "name": f"N{i}" if i % 2 else str(i)} for i in range(20)}
        proxy = self.proxy(sample_rotate=True, daily_limit=20000, sample_reserve=0)
        proxy.routes = routes
        picked = sample_routes(proxy)
        self.assertEqual(len(picked), 10)
        self.assertFalse(any(is_night_route(routes[rid]) for rid in picked), "심야 노선은 학습 차례에 안 든다")

    def test_background_loop_takes_todays_rotated_routes(self):
        from server.jobs.bus_samples import day_routes
        self.now += 6 * 3600
        proxy = self.proxy(sample_rotate=True, sample_routes=(R1,), daily_limit=950, sample_reserve=50)
        today = datetime.fromtimestamp(self.now, bus_samples_kst()).date().toordinal()
        expected = day_routes(ROUTES, today, 900)
        def sleep(t):
            self.now += max(t, proxy.sample_at - self.now)
            if len(self.calls) >= 2:
                raise StopIteration
        with self.assertRaises(StopIteration):
            bus.background_loop(proxy, sleep=sleep)
        self.assertEqual(self.calls, [expected[0], expected[0]], "900번 몫이면 노선 하나 — 고정 목록(R1)은 안 쓴다")

    def test_learning_calls_are_off_by_default_but_watched_routes_keep_refreshing(self):
        """운영 설정에 학습 노선이 적혀 있어도 BUS_LIVE_SAMPLE=1 이 아니면 학습 호출은 0번, 보는 노선은 계속 받는다."""
        self.now += 6 * 3600
        env = {"BUS_LIVE_SAMPLE_ROUTES": f"{R1},{R2}", "BUS_LIVE_SAMPLE_RESERVE": "100", "BUS_LIVE_DAILY_LIMIT": "9500"}
        with patch.dict("os.environ", env, clear=True):
            off = bus.Config.from_env()
        with patch.dict("os.environ", {**env, "BUS_LIVE_SAMPLE": "1"}, clear=True):
            on = bus.Config.from_env()
        self.assertEqual((off.sample_routes, off.sample_rotate), ((), False))
        self.assertEqual((on.sample_routes, on.sample_rotate), ((R1, R2), True))
        proxy = self.proxy(sample_routes=off.sample_routes, sample_rotate=off.sample_rotate, daily_limit=9500)
        def run_for(seconds, watch=None):
            end = self.now + seconds
            def sleep(wait):
                self.now += wait
                if watch:
                    proxy.watched[watch] = self.now
                if self.now >= end:
                    raise StopIteration
            with self.assertRaises(StopIteration):
                bus.background_loop(proxy, sleep=sleep)
        run_for(1800)
        self.assertEqual(self.calls, [], "보는 사람이 없으면 부르지 않는다")
        proxy.watched[R2] = self.now
        run_for(600, watch=R2)
        self.assertEqual(set(self.calls), {R2})
        self.assertGreater(len(self.calls), 10, "보는 노선은 배경에서 계속 새로 받는다")

    def test_round_robin_does_not_starve_visible_routes(self):
        proxy = self.proxy()
        for _ in range(4):
            self.get(proxy, R1, R2)
            self.now += 92
        self.assertEqual(self.calls, [R1, R2, R1, R2])

    def test_restart_does_not_reset_quota_or_pacing(self):
        self.spend_spare()
        self.get(self.proxy(), R1)
        restarted = self.proxy()
        self.assertEqual(self.get(restarted, R1)["quota"]["used"], 1)
        self.assertEqual(self.calls, [R1])
        self.now += 92
        self.assertEqual(self.get(restarted, R1)["quota"]["used"], 2)

    def test_kst_rollover_and_hard_daily_limit(self):
        proxy = self.proxy(daily_limit=1)
        self.get(proxy, R1)
        self.now += 120
        body = self.get(proxy, R2)
        self.assertEqual(body["routes"][R2]["reason"], "daily_limit")
        self.assertEqual(len(self.calls), 1)
        self.now += 86400
        body = self.get(proxy, R2)
        self.assertEqual(body["quota"]["day"], "2026-10-04")
        self.assertEqual(body["quota"]["used"], 1)
        self.assertEqual(len(self.calls), 2)

    def test_network_failures_count_and_hide_raw_secrets(self):
        proxy = self.proxy()
        def fail(*args):
            raise RuntimeError("http://upstream/?serviceKey=test-secret")
        proxy.fetch = fail
        body = self.get(proxy, R1)
        self.assertEqual(body["quota"]["used"], 1)
        self.assertEqual(body["routes"][R1]["status"], "error")
        self.assertNotIn("test-secret", json.dumps(body))
        self.get(proxy, R1)
        self.assertEqual(proxy.ledger.view(self.now)["used"], 1)

    def test_bad_quota_file_stops_calls_instead_of_resetting_budget(self):
        self.path.write_text("broken")
        body = self.get(self.proxy(), R1)
        self.assertEqual(self.calls, [])
        self.assertIsNone(body["quota"]["used"])
        self.assertIn("quota_storage", [e["code"] for e in body["errors"]])

    def test_route_positions_retry_an_occasional_401_in_seconds(self):
        results = [bus.BusError("upstream_auth"), bus.BusError("upstream_auth"), [ROW]]   # 바로 다시 부른 것까지 401
        def fetch(rid, config):
            self.calls.append(rid)
            result = results.pop(0)
            if isinstance(result, Exception):
                raise result
            return result
        # 운영처럼 하루 예산이 넉넉해 호출 간격이 1초일 때
        proxy = bus.BusProxy(self.config(daily_limit=100000), routes=ROUTES, fetch=fetch, clock=lambda: self.now)
        body = self.get(proxy, R1, focus=R1)
        self.assertEqual((body["routes"][R1]["status"], body["pollAfterSeconds"]), ("error", 15))
        self.assertEqual(proxy.backoff_until, 0, "401 하나로 버스 위치 전체를 멈추지 않는다")
        self.now += bus.AUTH_RETRY_SECONDS
        self.assertEqual(self.get(proxy, R1, focus=R1)["routes"][R1]["status"], "fresh")

    def test_a_401_on_the_tapped_route_is_retried_in_the_same_answer(self):
        results = [bus.BusError("upstream_auth"), [ROW]]
        def fetch(rid, config):
            self.calls.append(rid)
            result = results.pop(0)
            if isinstance(result, Exception):
                raise result
            return result
        proxy = bus.BusProxy(self.config(daily_limit=100000), routes=ROUTES, fetch=fetch, clock=lambda: self.now)
        body = self.get(proxy, R1, focus=R1)
        self.assertEqual((body["routes"][R1]["status"], body["busCount"], len(self.calls)), ("fresh", 1, 2))
        self.assertEqual(body["quota"]["used"], 2, "다시 부른 것도 센다")

    def test_a_newly_tapped_route_is_fetched_at_once_but_others_wait_for_the_gate(self):
        self.spend_spare()
        proxy = self.proxy()   # 하루 950번: 간격이 1분이 넘는다
        self.assertEqual(self.get(proxy, R1, focus=R1)["routes"][R1]["status"], "fresh")
        self.now += 2
        self.assertEqual(self.get(proxy, R2, focus=R2)["routes"][R2]["status"], "fresh", "방금 고른 다른 노선도 바로")
        self.assertTrue(proxy.ledger.reserve(self.now)[0])   # 평소 간격의 차례는 다른 노선이 썼다
        self.now += 40
        body = self.get(proxy, R1, R2, focus=R1)
        self.assertEqual(body["routes"][R1]["status"], "stale", "이미 받아 둔 노선은 간격을 지킨다")
        self.assertEqual(len(self.calls), 2)

    def rest_proxy(self):
        """R1 = 일반 노선, R2 = 심야버스. 하루 한도는 간격에 안 걸리게 크게."""
        routes = {R1: {**ROUTES[R1], "type": "trunk"}, R2: {**ROUTES[R2], "type": "night"}}
        return bus.BusProxy(self.config(daily_limit=1000000), routes=routes, fetch=self.fetch, clock=lambda: self.now)

    def test_only_night_buses_are_fetched_between_two_and_four(self):
        midnight = self.now
        for hour, minute, second, rests in ((1, 59, 59, False), (2, 0, 0, True), (3, 59, 59, True), (4, 0, 0, False)):
            for how in ({}, {"focus": R1}, {"follow": R1}):
                with self.subTest(at=(hour, minute, second), how=how):
                    self.now, self.calls = midnight + hour * 3600 + minute * 60 + second, []
                    self.path.unlink(missing_ok=True)
                    proxy = self.rest_proxy()
                    state = self.get(proxy, R1, **how)["routes"][R1]
                    self.assertEqual((self.calls, state["status"]), ([], "unavailable") if rests else ([R1], "fresh"))
                    self.path.unlink(missing_ok=True)   # 호출 간격과 상관없이 본다
                    self.get(proxy, R2)
                    self.assertEqual(self.calls[-1:], [R2], "심야버스는 늘 받는다")

    def test_a_resting_route_is_not_reported_as_late(self):
        self.now += 2 * 3600 - 10   # 01:59:50 에 받아 둔 자리
        proxy = self.rest_proxy()
        self.get(proxy, R1, follow=R1)
        self.now += 20
        self.assertEqual(self.get(proxy, R1)["routes"][R1]["status"], "cached", "방금 받은 자리는 그대로 보여 준다")
        self.now += 20
        body = self.get(proxy, R1, R2, follow=R1)
        state = body["routes"][R1]
        # 지도는 stale · deferred · error 에만 '버스 위치 갱신 지연'을 띄운다(web/bus/layer.mts updateStatus)
        self.assertEqual((state["status"], state["busCount"], state["refreshSeconds"]), ("unavailable", 0, 30))
        self.assertNotIn("reason", state)
        self.assertEqual(state["retryAfterSeconds"], 2 * 3600 - 30)   # 04:00 까지
        self.assertEqual({row["routeId"] for row in body["buses"]}, {R2})
        self.assertEqual((body["ok"], body["mode"], body["errors"], body["pollAfterSeconds"]), (True, "live", [], 30))
        self.assertEqual(self.calls, [R1, R2])

    def test_background_wakes_a_watched_route_at_four(self):
        self.now += 4 * 3600 - 20   # 03:59:40
        proxy = self.rest_proxy()
        self.get(proxy, R1)
        self.assertEqual(proxy.background_once(None), (5, False))
        self.assertEqual(self.calls, [])
        self.now += 20
        self.assertEqual(proxy.background_once(None), (0.5, False))
        self.assertEqual(self.calls, [R1], "04:00 이면 지도가 다시 묻기 전에 받는다")

    def test_night_routes_are_told_by_the_type_in_the_route_file(self):
        rows = json.loads((Path(__file__).parents[1] / "data/bus/routes.json").read_text())["routes"]
        three = self.now + 3 * 3600
        awake = {row["name"] for row in rows if bus_service.rest_until(row, three) is None}
        self.assertEqual(len(awake), 15)
        self.assertTrue(all(name.startswith("N") or name == "심야A21" for name in awake), awake)

    def test_followed_route_is_fetched_every_ten_seconds(self):
        self.now += 6 * 3600   # 낮
        proxy = self.proxy(daily_limit=9500)
        for turn in range(6):
            state = self.get(proxy, R1, focus=R1, follow=R1)["routes"][R1]
            self.assertEqual((state["status"], state["retryAfterSeconds"], state["refreshSeconds"]), ("fresh", 10, 10))
            self.now += 5
            state = self.get(proxy, R1, focus=R1, follow=R1)["routes"][R1]   # 이르게 물으면 부르지 않고 남은 때만
            self.assertEqual((state["status"], state["retryAfterSeconds"]), ("cached", 5))
            self.assertEqual(len(self.calls), turn + 1)
            self.now += 5

    def test_viewers_of_a_followed_route_share_one_call(self):
        self.now += 6 * 3600
        started, release = threading.Event(), threading.Event()
        def fetch(rid, config):
            self.calls.append(rid)
            started.set()
            release.wait(5)
            return [ROW]
        self.fetch = fetch
        proxy = self.proxy(daily_limit=9500)
        with ThreadPoolExecutor(4) as pool:
            first = pool.submit(self.get, proxy, R1, follow=R1)
            self.assertTrue(started.wait(5))
            others = [pool.submit(self.get, proxy, R1, follow=R1) for _ in range(3)]
            for other in others:
                self.assertEqual(other.result(5)["routes"][R1]["reason"], "in_flight")
            release.set()
            first.result(5)
        self.now += 9
        for _ in range(3):
            self.assertEqual(self.get(proxy, R1, follow=R1)["routes"][R1]["status"], "cached")
        self.assertEqual(self.calls, [R1])
        self.assertEqual(proxy.ledger.view(self.now)["used"], 1)

    def test_without_follow_a_route_keeps_the_thirty_second_cache_and_answer_shape(self):
        self.now += 6 * 3600
        proxy = self.proxy(daily_limit=9500)
        body = self.get(proxy, R1, focus=R1)
        self.assertEqual(body["routes"][R1]["retryAfterSeconds"], 30)
        self.assertEqual(set(body["routes"][R1]), {"status", "fetchedAt", "ageSeconds", "busCount", "retryAfterSeconds"})
        for _ in range(2):
            self.now += 10
            self.get(proxy, R1, focus=R1)
        self.assertEqual(self.calls, [R1])
        self.now += 10
        self.get(proxy, R1, focus=R1)
        self.assertEqual(self.calls, [R1, R1])
        self.assertNotIn("follow", json.loads(self.path.read_text()))   # 장부 모양도 그대로

    def test_followed_calls_do_not_push_back_other_routes(self):
        self.now += 6 * 3600
        proxy = self.proxy(daily_limit=9500)
        self.get(proxy, R2)
        gate = json.loads(self.path.read_text())["nextAt"]
        for _ in range(3):
            self.get(proxy, R1, follow=R1)
            self.now += 10
        self.assertEqual(json.loads(self.path.read_text())["nextAt"], gate)
        self.assertEqual(proxy.next_at, gate)
        self.assertEqual(self.get(proxy, R2)["routes"][R2]["status"], "fresh")   # 30초가 지난 다른 노선은 제때

    def test_followed_route_returns_to_the_usual_pace_when_its_share_is_spent(self):
        self.spend_spare()
        self.now += 12 * 3600
        proxy = self.proxy(daily_limit=20)   # follow 몫 6번
        for _ in range(6):
            body = self.get(proxy, R1, follow=R1)
            self.now += 10
        self.assertEqual(len(self.calls), 6)
        self.assertEqual(body["routes"][R1]["refreshSeconds"], 30)   # 마지막 몫을 쓴 답이 평소 간격을 알린다
        self.assertEqual(body["routes"][R1]["retryAfterSeconds"], 30)
        state = self.get(proxy, R1, follow=R1)["routes"][R1]
        self.assertEqual((state["status"], state["retryAfterSeconds"]), ("cached", 20))
        self.now += 20
        state = self.get(proxy, R1, follow=R1)["routes"][R1]   # 평소 길: 하루치를 나눠 쓰는 차례
        self.assertEqual((state["status"], state["refreshSeconds"], len(self.calls)), ("fresh", 30, 7))
        self.now += 30
        self.assertEqual(self.get(proxy, R1, follow=R1)["routes"][R1]["reason"], "paced")
        self.assertEqual(len(self.calls), 7)
        self.now += 12 * 3600   # 다음 날엔 몫이 다시 찬다
        self.assertEqual(self.get(proxy, R1, follow=R1)["routes"][R1]["refreshSeconds"], 10)

    def test_followed_calls_stop_when_the_rest_of_the_day_needs_the_calls(self):
        noon = self.now + 12 * 3600
        ledger = bus.QuotaLedger(self.config(daily_limit=9500))
        day = datetime.fromtimestamp(noon, bus_samples_kst()).date().isoformat()
        need = 4750 * 12 // 24   # 평소 간격 몫 가운데 남은 반나절치(2,375번)
        for left, allowed in ((int(need) + 1, True), (int(need), False)):
            self.path.write_text(json.dumps({"day": day, "used": 9500 - left, "nextAt": 0}))
            self.assertEqual(ledger.reserve(noon, lane=FOLLOW)[0], allowed, left)

    def test_rotating_followed_routes_cannot_drain_the_share_quickly(self):
        self.now += 6 * 3600
        ids = [f"1001{i:05d}" for i in range(60)]
        proxy = bus.BusProxy(self.config(daily_limit=9500), routes={rid: ROUTES[R1] for rid in ids}, fetch=self.fetch, clock=lambda: self.now)
        for second in range(600):   # 10분 동안 초마다 다른 노선 열 개를 follow 로
            for turn in range(10):
                self.get(proxy, ids[(second * 10 + turn) % 60], follow=ids[(second * 10 + turn) % 60])
            self.now += 1
        self.assertLessEqual(json.loads(self.path.read_text())["follow"], 600 / 10 * 3 + 3)   # 1분 18번 + 처음 몰아 부르기 셋

    def many(self, count):
        ids = [f"1001{i:05d}" for i in range(count)]
        return ids, bus.BusProxy(self.config(daily_limit=9500), routes={rid: ROUTES[R1] for rid in ids}, fetch=self.fetch, clock=lambda: self.now)

    def test_rotating_newly_tapped_routes_cannot_drain_the_day(self):
        self.spend_spare()
        self.now += 9 * 3600
        ids, proxy = self.many(600)
        for second in range(3600):   # 한 시간 동안 초마다 다른 노선을 새로 고른다(고치기 전 3,600번)
            self.get(proxy, ids[second % 600], focus=ids[second % 600])
            self.now += 1
        saved = json.loads(self.path.read_text())
        self.assertLessEqual(saved["cold"], 30 + 3600 / 40)
        self.assertLessEqual(saved["used"] - saved["cold"], 3600 / 5.5)   # 나머지는 하루치를 나눠 쓰는 간격으로
        self.assertEqual(self.get(proxy, ids[0], focus=ids[0], follow=ids[0])["routes"][ids[0]]["status"], "fresh", "누른 버스 몫은 그대로")

    def test_thirty_routes_picked_in_a_row_are_all_fetched_at_once(self):
        self.now += 9 * 3600
        ids, proxy = self.many(30)
        for rid in ids:
            self.assertEqual(self.get(proxy, rid, focus=rid)["routes"][rid]["status"], "fresh")
            self.now += 1

    def test_a_newly_tapped_route_past_the_cap_takes_the_usual_turn(self):
        self.spend_spare()
        self.now += 9 * 3600
        ids, proxy = self.many(33)
        for rid in ids[:31]:   # 30번 + 평소 차례 한 번
            self.assertEqual(self.get(proxy, rid, focus=rid)["routes"][rid]["status"], "fresh")
        state = self.get(proxy, ids[31], focus=ids[31])["routes"][ids[31]]
        self.assertEqual((state["status"], state["reason"]), ("deferred", "paced"))
        self.now += state["retryAfterSeconds"]
        self.assertEqual(self.get(proxy, ids[31], focus=ids[31])["routes"][ids[31]]["status"], "fresh")

    def test_a_fourth_followed_route_waits_its_turn(self):
        self.now += 6 * 3600
        ids = [f"1001{i:05d}" for i in range(4)]
        proxy = bus.BusProxy(self.config(daily_limit=9500), routes={rid: ROUTES[R1] for rid in ids}, fetch=self.fetch, clock=lambda: self.now)
        self.get(proxy, ids[0])   # 공용 호출 차례를 먼저 쓴다: 넷째가 평소 길로 새지 않게
        self.now += 1
        for rid in ids[1:]:
            self.assertEqual(self.get(proxy, rid, follow=rid)["routes"][rid]["status"], "fresh")
        self.now += 1
        ledger = proxy.ledger
        self.assertEqual(ledger.reserve(self.now, lane=FOLLOW)[1], "follow_paced")
        ready = ledger.lane_next(self.now, FOLLOW)
        self.assertAlmostEqual(ready - self.now, 10 / 3 - 1, places=3)
        self.assertTrue(ledger.reserve(ready, lane=FOLLOW)[0])
        self.now += 20   # 다 쉬고 나면 다시 셋을 한꺼번에
        self.assertTrue(all(ledger.reserve(self.now, lane=FOLLOW)[0] for _ in range(3)))

    def watch(self, proxy, ids, seconds, step=15):
        """노선 여덟 개씩 보는 지도들과 배경 받기를 seconds 동안. 노선마다 받은 때."""
        times, wake, end = {rid: [] for rid in ids}, self.now, self.now + seconds
        proxy.fetch = lambda rid, config: times[rid].append(self.now) or [ROW]
        asks = {start: self.now for start in range(0, len(ids), 8)}
        while self.now < end:
            for start, at in asks.items():
                if self.now >= at:
                    self.get(proxy, *ids[start:start + 8])
                    asks[start] = at + step
            if self.now >= wake:
                wake = self.now + proxy.background_once(None)[0]
            self.now += 0.5
        return times

    def test_routes_on_the_map_are_refreshed_while_the_day_has_spare_calls(self):
        self.now += 1800   # 00:30 — 고치기 전엔 노선마다 248초(지도 하나) · 743초(셋)
        for maps, longest in ((1, 40), (3, 70)):
            with self.subTest(maps=maps):
                self.path.unlink(missing_ok=True)
                ids, proxy = self.many(8 * maps)
                times = self.watch(proxy, ids, 900)
                gaps = [late - early for seen in times.values() for early, late in zip(seen, seen[1:])]
                self.assertLessEqual(max(gaps), longest)
                self.assertTrue(all(len(seen) > 900 / longest - 1 for seen in times.values()))

    def test_spare_calls_leave_the_rest_of_the_day_alone(self):
        self.now += 9 * 3600
        ids, proxy = self.many(600)
        for second in range(7200):   # 두 시간 동안 초마다 다른 노선을 묻는다
            self.get(proxy, ids[second % 600])
            self.now += 1
        used = json.loads(self.path.read_text())["used"]
        # 남은 13시간 몫의 80%는 그대로 있다(마지막 한 번 · 평소 간격으로 쓴 몇 번은 봐준다)
        self.assertGreaterEqual(9500 - used, 9500 * 0.8 * 13 / 24 - 5)
        self.assertEqual(self.get(proxy, ids[0], follow=ids[0])["routes"][ids[0]]["status"], "fresh", "누른 버스 몫은 그대로")
        state = self.get(proxy, ids[1])["routes"][ids[1]]
        self.assertIn(state.get("reason"), (None, "paced"), "막힌 까닭의 이름은 그대로")

    def test_retry_after_tells_when_the_route_has_its_turn(self):
        self.now += 14 * 3600
        ids, proxy = self.many(8)
        self.watch(proxy, ids, 120)
        states = self.get(proxy, *ids)["routes"]
        told = {rid: self.now + state["retryAfterSeconds"] for rid, state in states.items()}
        times = self.watch(proxy, ids, 60)
        for rid in ids:
            self.assertLessEqual(abs(times[rid][0] - told[rid]), 8, rid)

    def test_following_all_day_never_passes_the_daily_limit(self):
        proxy = self.proxy(daily_limit=300)
        for _ in range(2879):   # 하루 내내 30초마다 두 노선
            self.get(proxy, R1, R2, follow=R1)
            self.now += 30
        saved = json.loads(self.path.read_text())
        self.assertEqual(saved["used"], len(self.calls))
        self.assertLessEqual(saved["used"], 300)
        self.assertLessEqual(saved["follow"], 90)
        self.assertGreater(self.calls.count(R2), 50)   # 다른 노선도 하루 끝까지 받는다

    def test_a_401_on_the_followed_route_is_retried_within_its_share(self):
        self.now += 6 * 3600
        results = [bus.BusError("upstream_auth"), [ROW]]
        def fetch(rid, config):
            self.calls.append(rid)
            result = results.pop(0)
            if isinstance(result, Exception):
                raise result
            return result
        self.fetch = fetch
        body = self.get(self.proxy(daily_limit=9500), R1, follow=R1)
        self.assertEqual((body["routes"][R1]["status"], body["routes"][R1]["retryAfterSeconds"]), ("fresh", 10))
        self.assertEqual(json.loads(self.path.read_text())["follow"], 2)   # 다시 부른 것도 몫에 센다

    def test_stale_fallback_expires(self):
        proxy = self.proxy()
        self.get(proxy, R1)
        def fail(*args):
            raise bus.BusError("upstream_error")
        proxy.fetch = fail
        self.now += 92
        body = self.get(proxy, R1)
        self.assertEqual(body["routes"][R1]["status"], "stale")
        self.assertEqual(body["busCount"], 1)
        self.now += 300
        self.assertEqual(self.get(proxy, R1)["busCount"], 0)

    def test_concurrent_identical_requests_share_one_upstream_attempt(self):
        entered, release = threading.Event(), threading.Event()
        proxy = self.proxy()
        def slow(rid, config):
            entered.set()
            release.wait(3)
            return self.fetch(rid, config)
        proxy.fetch = slow
        with ThreadPoolExecutor(max_workers=2) as pool:
            first = pool.submit(self.get, proxy, R1)
            self.assertTrue(entered.wait(2))
            second = self.get(proxy, R1)
            self.assertEqual(second["routes"][R1]["reason"], "in_flight")
            release.set()
            self.assertEqual(first.result()["busCount"], 1)
        self.assertEqual(self.calls, [R1])
        self.assertEqual(proxy.ledger.view(self.now)["used"], 1)

    def test_independent_ledgers_share_atomic_pacing(self):
        def attempt(_):
            return bus.QuotaLedger(self.config()).reserve(self.now)[0]
        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(attempt, range(16)))
        self.assertEqual(sum(results), 1)

    def test_explicit_static_batch_still_obeys_hard_limit_and_live_gate(self):
        ledger = bus.QuotaLedger(self.config(daily_limit=2))
        self.assertTrue(ledger.reserve(self.now, paced=False)[0])
        self.assertFalse(ledger.reserve(self.now)[0])
        self.assertTrue(ledger.reserve(self.now, paced=False)[0])
        self.assertEqual(ledger.reserve(self.now, paced=False)[1], "daily_limit")
        self.assertEqual(ledger.view(self.now)["used"], 2)

    def test_static_jobs_cannot_race_through_reserved_live_budget(self):
        def attempt(_):
            return bus.QuotaLedger(self.config(daily_limit=5)).reserve(self.now, paced=False, reserve_calls=3)[0]
        with ThreadPoolExecutor(max_workers=6) as pool:
            results = list(pool.map(attempt, range(12)))
        self.assertEqual(sum(results), 2)
        self.assertEqual(bus.QuotaLedger(self.config(daily_limit=5)).view(self.now)["remaining"], 3)

    def test_http_mock_contract_and_input_error(self):
        proxy = self.proxy(mode="mock")
        server = ThreadingHTTPServer(("127.0.0.1", 0), bus_routes.make_handler(Services(bus=proxy)))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            base = f"http://127.0.0.1:{server.server_port}"
            with urllib.request.urlopen(f"{base}/api/bus/live?routes={R1}") as response:
                self.assertEqual(response.headers["Cache-Control"], "no-store")
                self.assertEqual(json.load(response)["mode"], "mock")
            with self.assertRaises(urllib.error.HTTPError) as caught:
                urllib.request.urlopen(f"{base}/api/bus/live?routes=wrong")
            self.assertEqual(caught.exception.code, 400)
        finally:
            server.shutdown()
            server.server_close()
            thread.join(2)


# 정류장 도착 정보(getStationByUid) 한 줄: 2026-10-07 07103 응답 모양
ARRIVAL = {"busRouteId": "100100025", "rtNm": "146", "routeType": "3", "adirection": "강남역",
           "arrmsg1": "곧 도착", "traTime1": "40", "isLast1": "0",
           "arrmsg2": "8분후[5번째 전]", "traTime2": "480", "isLast2": "1", "vehId1": "111", "plainNo1": "서울74사1234"}
STOPS = {"07103": {"id": "106000009", "arsId": "07103", "name": "묵동삼거리.먹골역"}}


class ArrivalTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.now = datetime(2026, 10, 7, 5, tzinfo=timezone.utc).timestamp()   # KST 14시
        self.path = Path(self.directory.name) / "arrival-quota.json"
        self.calls, self.result = [], [ARRIVAL]

    def fetch(self, stop, config):
        self.calls.append(stop)
        if isinstance(self.result, Exception):
            raise self.result
        return self.result

    def proxy(self, **kwargs):
        config = bus.ArrivalConfig(key="test-secret", quota_file=self.path, **kwargs)
        return bus.ArrivalProxy(config, stops=STOPS, fetch=self.fetch, clock=lambda: self.now)

    def test_a_401_on_the_tapped_stop_is_retried_in_the_same_answer(self):
        results = [bus.BusError("upstream_auth"), [ARRIVAL]]
        def fetch(stop, config):
            self.calls.append(stop)
            result = results.pop(0)
            if isinstance(result, Exception):
                raise result
            return result
        self.fetch = fetch
        body = bus_routes.arrivals(self.proxy(), {"stop": ["07103"]})[0]
        self.assertEqual((body["status"], len(body["arrivals"]), len(self.calls), body["quota"]["used"]), ("fresh", 1, 2, 2))

    def test_rows_keep_messages_and_never_plate_numbers(self):
        rows = bus.normalize_arrivals([ARRIVAL, {**ARRIVAL}, {"busRouteId": "x", "rtNm": "1"},
                                       {"busRouteId": "100100513", "rtNm": "6100", "routeType": "1", "arrmsg1": "운행종료", "traTime1": "0"}])
        self.assertEqual(rows[0], {"routeId": "100100025", "name": "146", "type": "trunk", "direction": "강남역",
                                   "buses": [{"message": "곧 도착", "seconds": 40, "last": False},
                                             {"message": "8분후[5번째 전]", "seconds": 480, "last": True}]})
        self.assertEqual(rows[1]["type"], "airport")
        self.assertEqual(len(rows), 2, "같은 노선 두 줄 · 번호 없는 줄은 버린다")
        self.assertNotIn("서울74사", json.dumps(rows, ensure_ascii=False))

    def test_one_call_per_stop_shared_for_the_cache_window(self):
        proxy = self.proxy()
        body, status = bus_routes.arrivals(proxy, {"stop": ["07103"]})
        self.assertEqual((status, body["status"], body["ok"]), (200, "fresh", True))
        self.assertEqual(body["arrivals"][0]["name"], "146")
        self.now += 10
        self.assertEqual(bus_routes.arrivals(proxy, {"stop": ["07103"]})[0]["status"], "cached")
        self.assertEqual(self.calls, ["07103"])
        self.now += 11
        self.assertEqual(bus_routes.arrivals(proxy, {"stop": ["07103"]})[0]["status"], "fresh")
        self.assertEqual(len(self.calls), 2)
        self.assertEqual(bus.QuotaLedger(proxy.config).view(self.now)["used"], 2, "버스 위치와 다른 장부")

    def test_refresh_asks_again_after_five_seconds_only(self):
        proxy = self.proxy()
        bus_routes.arrivals(proxy, {"stop": ["07103"]})
        self.now += 3
        self.assertEqual(bus_routes.arrivals(proxy, {"stop": ["07103"], "fresh": ["1"]})[0]["status"], "cached", "연타는 받아 둔 것")
        self.now += 3
        self.assertEqual(bus_routes.arrivals(proxy, {"stop": ["07103"], "fresh": ["1"]})[0]["status"], "fresh")
        self.assertEqual(len(self.calls), 2)

    def test_unknown_or_malformed_stops_never_spend_quota(self):
        proxy = self.proxy()
        for query in ({"stop": ["99999"]}, {"stop": ["0710"]}, {"stop": ["07103", "07103"]},
                      {"stop": ["07103"], "routes": ["100100025"]}, {"stop": [""]}):
            with self.subTest(query=query):
                self.assertEqual(bus_routes.arrivals(proxy, query)[1], 400)
        self.assertEqual(self.calls, [])

    def test_daily_limit_and_failures_show_stale_then_error(self):
        proxy = self.proxy(daily_limit=1)
        bus_routes.arrivals(proxy, {"stop": ["07103"]})
        self.now += 30
        body = bus_routes.arrivals(proxy, {"stop": ["07103"]})[0]
        self.assertEqual((body["status"], body["errors"][0]["code"]), ("stale", "daily_limit"))
        self.assertEqual(len(body["arrivals"]), 1, "2분 안의 지난 값은 지연으로 보여 준다")
        self.now += 120
        body = bus_routes.arrivals(proxy, {"stop": ["07103"]})[0]
        self.assertEqual((body["status"], body["arrivals"]), ("error", []))
        self.assertEqual(self.calls, ["07103"])

    def test_occasional_401_retries_soon_and_only_a_run_of_them_backs_off(self):
        self.result = bus.BusError("upstream_auth")
        proxy = self.proxy()
        body = bus_routes.arrivals(proxy, {"stop": ["07103"]})[0]
        self.assertEqual((body["status"], body["errors"][0]["code"]), ("error", "upstream_auth"))
        self.assertNotIn("test-secret", json.dumps(body))
        self.assertEqual(len(self.calls), 2, "누른 그 응답에서 한 번 더 불렀다")
        self.now += 2
        bus_routes.arrivals(proxy, {"stop": ["07103"]})
        self.assertEqual(len(self.calls), 2, "5초 안에는 다시 안 부른다")
        self.now += 4
        self.result = [ARRIVAL]
        self.assertEqual(bus_routes.arrivals(proxy, {"stop": ["07103"]})[0]["status"], "fresh", "섞여 나온 401 하나로 5분 쉬지 않는다")
        self.result = bus.BusError("upstream_auth")
        for _ in range(bus.AUTH_STRIKES):
            self.now += 30
            bus_routes.arrivals(proxy, {"stop": ["07103"]})
        self.assertEqual(proxy.backoff_until, 0, "10분 안에 받은 적이 있으면 연속 401 이어도 쉬지 않는다")
        self.now += bus.AUTH_SILENT_SECONDS
        bus_routes.arrivals(proxy, {"stop": ["07103"]})
        calls = len(self.calls)
        self.now += 60
        self.assertEqual(bus_routes.arrivals(proxy, {"stop": ["07103"]})[0]["errors"][0]["code"], "upstream_auth")
        self.assertEqual(len(self.calls), calls, "10분 넘게 401 만 오면 5분 쉰다")

    def test_missing_key_and_mock(self):
        proxy = bus.ArrivalProxy(bus.ArrivalConfig(quota_file=self.path), stops=STOPS, fetch=self.fetch)
        self.assertEqual(bus_routes.arrivals(proxy, {"stop": ["07103"]})[0]["errors"][0]["code"], "missing_key")
        self.assertEqual(self.calls, [])
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as routes:
            json.dump({"routes": [{"id": "100100025", "name": "146", "type": "trunk", "stopIds": ["106000009"]}]}, routes)
        self.addCleanup(Path(routes.name).unlink)
        mock = self.proxy(mode="mock", routes_file=Path(routes.name))
        body = bus_routes.arrivals(mock, {"stop": ["07103"]})[0]
        self.assertEqual((body["mode"], body["arrivals"][0]["routeId"]), ("mock", "100100025"))
        self.assertEqual(self.calls, [])

    def test_stops_file_is_read_again_when_a_deploy_changes_it(self):
        stops_file = Path(self.directory.name) / "stops.json"
        write = lambda ids: stops_file.write_text(json.dumps({"schemaVersion": 1, "stops": [
            {"id": f"1000000{i}", "arsId": ars, "name": "정류장"} for i, ars in enumerate(ids, 10)]}))
        write(["07103"])
        config = bus.ArrivalConfig(key="test-secret", quota_file=self.path, stops_file=stops_file)
        proxy = bus.ArrivalProxy(config, fetch=self.fetch, clock=lambda: self.now)
        self.assertEqual(bus_routes.arrivals(proxy, {"stop": ["22532"]})[1], 400)
        write(["07103", "22532"])   # 크기가 달라져 수정 시각이 같아도 알아챈다
        self.assertEqual(bus_routes.arrivals(proxy, {"stop": ["22532"]})[1], 200)
        stops_file.write_text("{")   # 반쯤 쓴 파일: 읽던 목록을 그대로 쓴다
        self.assertEqual(bus_routes.arrivals(proxy, {"stop": ["07103"]})[1], 200)

    def journey_proxy(self, fetch=None, **kwargs):
        config = bus.ArrivalConfig(key="test-secret", quota_file=self.path, **kwargs)
        stops = {f"0710{i}": {"id": f"10600000{i}", "arsId": f"0710{i}", "name": "정류장"} for i in range(1, 8)}
        return bus_service.BusArrivalService(config, stops=stops, fetch=fetch or self.fetch, clock=lambda: self.now)

    def test_running_times_trust_only_buses_on_the_road(self):
        def row(rid, *pairs):
            return {"routeId": rid, "buses": [{"message": message, "seconds": seconds} for message, seconds in pairs]}
        times = bus_service.running_times(1000, [
            row("a", ("곧 도착", 154), ("10분후[2번째 전]", 652)), row("b", ("출발대기", 0), ("운행종료", 0)),
            row("c", ("[차고지출발]", 5), ("회차대기", 14)), row("d", ("곧 도착", 0), ("3분후[1번째 전]", None)),
            row("e", ("회차대기", 14), ("8분후[3번째 전]", 480))])
        self.assertEqual(times, {"a": [1154, 1652], "e": [1480]})

    def test_journey_asks_stops_together_and_shares_the_popup_cache(self):
        gate = threading.Barrier(2, timeout=2)   # 차례로 부르면 여기서 깨진다
        def fetch(stop, config):
            self.calls.append(stop)
            gate.wait()
            return [ARRIVAL]
        proxy = self.journey_proxy(fetch)
        due = {"100100025": [self.now + 40, self.now + 480]}
        self.assertEqual(proxy.coming(["07101", "07102", "07101", "99999"], wait=2), {"07101": due, "07102": due})
        self.assertEqual(sorted(self.calls), ["07101", "07102"], "겹친 정류장 · 모르는 정류장은 부르지 않는다")
        self.assertEqual(bus_routes.arrivals(proxy, {"stop": ["07101"]})[0]["status"], "cached")
        self.now += 10
        self.assertEqual(proxy.coming(["07101"])["07101"], due, "받아 둔 것도 닿는 때는 그대로")
        self.assertEqual(len(self.calls), 2)

    def test_journey_calls_do_not_pace_the_popup(self):
        proxy = self.journey_proxy()
        proxy.coming(["07101"])
        self.assertEqual(bus_routes.arrivals(proxy, {"stop": ["07102"]})[0]["status"], "fresh")

    def test_rotating_stops_cannot_drain_the_day(self):
        self.now -= 5 * 3600   # 09시
        stops = {f"{i:05d}": {} for i in range(900)}
        proxy = bus.ArrivalProxy(bus.ArrivalConfig(key="test-secret", quota_file=self.path, daily_limit=9500),
                                 stops=stops, fetch=self.fetch, clock=lambda: self.now)
        for second in range(3600):   # 한 시간 동안 초마다 다른 정류장을 누른다(고치기 전 3,600번)
            body = bus_routes.arrivals(proxy, {"stop": [f"{second % 900:05d}"]})[0]
            if second < 200:
                self.assertEqual(body["status"], "fresh", second)
            self.now += 1
        saved = json.loads(self.path.read_text())
        self.assertLessEqual(saved["ask"], 200 + 3600 / 13)
        self.assertLessEqual(saved["used"] - saved["ask"], 3600 / 5.5)
        self.assertEqual(body["errors"][0]["code"], "paced")

    def test_journeys_past_the_cap_leave_the_usual_turns_to_the_popup(self):
        stops = {f"{i:05d}": {} for i in range(900)}
        proxy = bus.ArrivalProxy(bus.ArrivalConfig(key="test-secret", quota_file=self.path, daily_limit=9500),
                                 stops=stops, fetch=self.fetch, clock=lambda: self.now)
        for search in range(50):
            self.assertEqual(len(proxy.coming([f"{search * 4 + k:05d}" for k in range(4)])), 4)
        self.assertEqual(proxy.coming(["00800"]), {}, "넘으면 시간표")
        self.assertEqual(bus_routes.arrivals(proxy, {"stop": ["00800"]})[0]["status"], "fresh")

    def test_journey_stop_cap(self):
        proxy = self.journey_proxy()
        self.assertEqual(list(proxy.coming([f"0710{i}" for i in range(1, 8)])), ["07101", "07102", "07103", "07104"])
        self.assertEqual(len(self.calls), bus_service.JOURNEY_STOPS)

    def test_a_slow_api_costs_one_wait_then_journeys_rest(self):
        release = threading.Event()
        self.addCleanup(release.set)
        def fetch(stop, config):
            self.calls.append(stop)
            release.wait(5)
            return [ARRIVAL]
        proxy = self.journey_proxy(fetch)
        started = time.monotonic()
        self.assertEqual(proxy.coming(["07101", "07102"], wait=0.1), {})
        self.assertLess(time.monotonic() - started, 0.6, "정류장이 여럿이어도 모두 합쳐 한 번만 기다린다")
        started = time.monotonic()
        self.assertEqual(proxy.coming(["07101", "07103"], wait=2), {})
        self.assertLess(time.monotonic() - started, 0.6, "쉬는 동안은 기다리지도 부르지도 않는다")
        self.assertEqual(sorted(self.calls), ["07101", "07102"])
        pending = list(proxy.pending.values())
        release.set()
        for event in pending:
            self.assertTrue(event.wait(2))
        self.assertIn("07101", proxy.coming(["07101"]), "늦게 온 답은 다음 검색이 쓴다")
        self.now += bus_service.JOURNEY_REST
        self.assertIn("07103", proxy.coming(["07103"], wait=2), "쉬고 나면 다시 묻는다")

    def test_one_late_stop_does_not_drop_the_others(self):
        release = threading.Event()
        self.addCleanup(release.set)
        def fetch(stop, config):
            if stop == "07102":
                release.wait(5)
            return [ARRIVAL]
        proxy = self.journey_proxy(fetch)
        self.assertEqual(list(proxy.coming(["07101", "07102"], wait=0.3)), ["07101"])
        self.assertEqual(proxy.journey_rest, 0)

    def test_journey_failures_and_old_answers_mean_timetable(self):
        proxy = self.journey_proxy()
        proxy.coming(["07101"])
        self.now += 30
        self.result = bus.BusError("upstream_error")
        self.assertEqual(proxy.coming(["07101"]), {}, "못 받으면 지난 답을 쓰지 않는다")
        self.assertEqual(proxy.coming(["07101"]), {})
        self.assertEqual(len(self.calls), 2, "실패한 정류장은 30초 동안 다시 안 부른다")
        self.result = RuntimeError("http://x?serviceKey=test-secret")
        self.assertEqual(proxy.coming(["07102"]), {})
        self.assertEqual(self.journey_proxy(mode="disabled").coming(["07101"]), {})

    def test_a_mixed_in_401_is_retried_within_the_journey_wait(self):
        results = [bus.BusError("upstream_auth"), [ARRIVAL]]
        def fetch(stop, config):
            result = results.pop(0)
            if isinstance(result, Exception):
                raise result
            return result
        proxy = self.journey_proxy(fetch)
        self.assertIn("07101", proxy.coming(["07101"], wait=2))
        self.assertEqual(proxy.ledger.view(self.now)["used"], 2)

    def test_journeys_leave_the_last_calls_of_the_day_to_the_popup(self):
        proxy = self.journey_proxy(daily_limit=5)   # 1번(20%)은 남긴다
        self.assertEqual(len(proxy.coming(["07101", "07102", "07103", "07104"])), 4)
        self.assertEqual(proxy.coming(["07105"]), {})
        self.assertEqual(bus_routes.arrivals(proxy, {"stop": ["07105"]})[0]["status"], "fresh")
        self.path.write_text("{")   # 장부를 못 읽어도 길찾기는 그대로
        self.assertEqual(proxy.coming(["07106"]), {})

    def gyeonggi(self, fetch, **kwargs):
        config = bus.ArrivalConfig(key="test-secret", quota_file=self.path.with_name("gyeonggi.json"), **kwargs)
        return bus_service.GyeonggiArrivalService(config, fetch=fetch, clock=lambda: self.now)

    def test_gyeonggi_times_trust_only_buses_on_the_road(self):
        def row(order, flag, first, second):
            return {"routeId": 204000079, "staOrder": order, "flag": flag, "predictTimeSec1": first, "predictTimeSec2": second}
        rows = [row(74, "PASS", 118, 621), row(9, "RUN", 40, ""), row(10, "WAIT", 300, 900), row(11, "STOP", 5, 6), row(12, "PASS", "", None), row(13, "PASS", 0, 50)]
        self.assertEqual(self.gyeonggi(lambda stop, config: rows).coming(["206000683"]), {"206000683": {
            "204000079:74": [self.now + 118, self.now + 621], "204000079:9": [self.now + 40], "204000079:13": [self.now + 50]}})

    def test_seoul_and_gyeonggi_stops_are_asked_side_by_side(self):
        gate = threading.Barrier(2, timeout=2)   # 차례로 부르면 여기서 깨진다
        def seoul(stop, config):
            gate.wait()
            return [ARRIVAL]
        def gyeonggi(stop, config):
            self.calls.append(stop)
            gate.wait()
            return [{"routeId": 1, "staOrder": 2, "flag": "PASS", "predictTimeSec1": 30}]
        both = bus_service.RegionArrivals(self.journey_proxy(seoul), self.gyeonggi(gyeonggi))
        self.assertEqual(both.coming(["07101", "g206000683"], wait=2),
                         {"07101": {"100100025": [self.now + 40, self.now + 480]}, "g206000683": {"1:2": [self.now + 30]}})
        self.assertEqual(self.calls, ["206000683"])
        self.assertEqual(json.loads(self.path.read_text())["used"], 1, "하루 한도는 지역마다 따로 센다")

    def test_one_region_failing_leaves_the_other(self):
        def broken(stop, config):
            raise bus.BusError("upstream_quota")
        both = bus_service.RegionArrivals(self.journey_proxy(), self.gyeonggi(broken))
        self.assertEqual(list(both.coming(["g206000683", "07101"])), ["07101"])
        self.assertEqual(both.coming(["g206000683"]), {})

    def test_gyeonggi_envelopes(self):
        def reply(code, body=None):
            return json.dumps({"response": {"msgHeader": {"resultCode": code}, "msgBody": body}}).encode()
        self.assertEqual(gyeonggi_bus.parse_payload(reply(0, {"busArrivalList": [{"routeId": 1}]})), [{"routeId": 1}])
        self.assertEqual(gyeonggi_bus.parse_payload(reply(0, {"busArrivalList": {"routeId": 1}})), [{"routeId": 1}], "한 줄이면 객체로 와도")
        self.assertEqual(gyeonggi_bus.parse_payload(reply(4)), [])
        for raw, code in ((reply(1), "upstream_error"), (b"{}", "invalid_payload"), (b"[1]", "invalid_payload"), (b"oops", "invalid_payload"),
                          (reply(0, {"busArrivalList": [1]}), "invalid_payload"),
                          (b"<OpenAPI_ServiceResponse><cmmMsgHeader><returnReasonCode>22</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>", "upstream_quota"),
                          (b'{"OpenAPI_ServiceResponse":{"cmmMsgHeader":{"returnReasonCode":"30"}}}', "upstream_auth")):
            with self.subTest(raw=raw), self.assertRaises(bus.BusError) as caught:
                gyeonggi_bus.parse_payload(raw)
            self.assertEqual(caught.exception.code, code)

    def test_module_snapshot_routes_stop_queries_to_arrivals(self):
        body, status = bus_routes.snapshot(Services(arrivals=self.proxy()), {"stop": ["07103"]})
        self.assertEqual((status, body["stop"]), (200, "07103"))


if __name__ == "__main__":
    unittest.main()
