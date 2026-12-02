"""가짜 서울시 응답·고정 시각·임시 파일로 지하철 서비스의 기존 동작을 확인한다."""

import copy
import json
import tempfile
import threading
import time
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import Mock, patch

from server.clock import KST
from server.config import SubwayConfig
from server.routes import live as live_routes
from server.services import live
from server.store import records


NOW = datetime(2026, 10, 10, 12, tzinfo=KST)
DAY = "2026-10-10"
STAMP = "2026-10-10 11:59:00"


class FixedDatetime(datetime):
    current = NOW

    @classmethod
    def now(cls, tz=None):
        return cls.current.astimezone(tz) if tz else cls.current.replace(tzinfo=None)


def arrival_row(train, station, *, direction="상행", destination="응암", code="1", eta="0", current=None):
    return {"subwayId": "1006", "btrainNo": train, "statnNm": station,
            "statnId": station, "bstatnNm": destination, "updnLine": direction,
            "arvlCd": code, "barvlDt": eta, "arvlMsg3": current or station,
            "recptnDt": STAMP}


def position_row(train="9001", station="당산", *, line="1009", direction="0"):
    return {"subwayId": line, "trainNo": train, "statnNm": station,
            "statnTnm": "개화", "updnLine": direction, "trainSttus": "1", "recptnDt": STAMP}


def train_row(train="keep", station="당산", *, line="9호선", stamp=STAMP, status="도착"):
    return {"line": line, "trainNo": train, "station": station, "destination": "중앙보훈병원",
            "direction": "하행", "status": status, "receivedAt": stamp}


class FakeSource:
    def __init__(self, *, all_result=None, line_result=None):
        self.all_result = all_result if all_result is not None else {"realtimeArrivalList": []}
        self.line_result = line_result if line_result is not None else {"realtimePositionList": [position_row()]}
        self.calls = []
        self.on_fetch = None

    def _result(self, operation, result):
        self.calls.append(operation)
        if self.on_fetch:
            self.on_fetch(operation)
        if isinstance(result, Exception):
            raise result
        return copy.deepcopy(result)

    def fetch_all(self):
        return self._result("all", self.all_result)

    def fetch_line(self, line):
        return self._result(line, self.line_result)


class LiveServiceTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.directory = Path(directory.name)
        FixedDatetime.current = NOW
        for context in (
            patch.object(live, "datetime", FixedDatetime),
            patch.object(live.time, "time", return_value=NOW.timestamp()),
            patch.object(live, "kst_today", return_value=DAY),
            patch.object(records, "kst_today", return_value=DAY),
        ):
            context.start()
            self.addCleanup(context.stop)

    def service(self, source=None, **options):
        values = {"api_key": "synthetic", "quiet_hours": "", "daily_limit": 100000,
                  "position_budget": 100000, "quota_file": self.directory / "quota.json",
                  "burst_dir": self.directory / "positions"}
        values.update(options)
        return live.SubwayLiveService(SubwayConfig(**values), source=source if source is not None else FakeSource())

    def saved(self):
        return json.loads((self.directory / "quota.json").read_text(encoding="utf-8"))

    def test_normalize_arrivals_skips_next_trip_and_marks_idle(self):
        rows = [
            arrival_row("6283", "태릉입구", direction="하행", destination="신내", code="2"),
            arrival_row("6308", "신내", code="3", eta="1080", current="봉화산"),
            arrival_row("6312", "먹골", code="3", eta="600", current="태릉입구"),
        ]
        lines, skipped, idle = live.normalize_arrivals({"realtimeArrivalList": rows})
        self.assertEqual(skipped, {("6호선", "6308")})
        self.assertEqual(idle, {("6호선", "6312")})
        self.assertEqual([row["trainNo"] for row in lines["6호선"]], ["6283", "6312"])
        self.assertEqual(lines["6호선"][1]["station"], "태릉입구")
        self.assertEqual(lines["6호선"][1]["status"], "출발")

    def test_normalize_arrivals_sets_terminus_departure_time(self):
        other = arrival_row("6283", "태릉입구", direction="하행", destination="신내", code="2")
        for code, eta, station, current, expected in (
            ("1", "600", "신내", "신내", "2026-10-10 12:09:00"),
            ("3", "600", "봉화산", "신내", "2026-10-10 12:07:00"),
        ):
            with self.subTest(code=code):
                rows = [other, arrival_row("6316", station, code=code, eta=eta, current=current)]
                lines, _, _ = live.normalize_arrivals({"realtimeArrivalList": rows})
                waiting = next(row for row in lines["6호선"] if row["trainNo"] == "6316")
                self.assertEqual((waiting["station"], waiting["status"], waiting["departsAt"]),
                                 ("신내", "도착", expected))

    def test_normalize_arrivals_distrusts_arrival_code_with_far_message(self):
        # 2026-11-02 15:05 공개 행 그대로: 8호선은 "[n]번째 전역" · "전역 진입" 행에도 code 1 을 준다
        def row(line, train, station, code, current, message, stamp, direction="상행", destination="별내"):
            return {"subwayId": line, "btrainNo": train, "statnNm": station, "statnId": station,
                    "bstatnNm": destination, "updnLine": direction, "arvlCd": code, "barvlDt": "0",
                    "arvlMsg3": current, "arvlMsg2": message, "recptnDt": stamp}
        rows = [
            # 8174: 위치 피드는 가락시장 도착 — 지금까지는 가장 새 행(천호)을 골라 "천호 도착"
            row("1008", "8174", "천호", "1", "가락시장", "[6]번째 전역 (가락시장)", "2026-11-02 15:04:08"),
            row("1008", "8174", "강동구청", "1", "가락시장", "[5]번째 전역 (가락시장)", "2026-11-02 15:04:08"),
            row("1008", "8174", "석촌", "1", "가락시장", "[2]번째 전역 (가락시장)", "2026-11-02 15:03:28"),
            row("1008", "8174", "가락시장", "1", "가락시장", "가락시장 도착", "2026-11-02 15:03:28"),
            # 8172: 미래 시각인 암사 행이 가장 새 행이라 "암사 도착"으로 그려졌다
            row("1008", "8172", "천호", "1", "강동구청", "전역 진입", "2026-11-02 15:04:08"),
            row("1008", "8172", "암사", "1", "강동구청", "[2]번째 전역 (강동구청)", "2026-11-02 23:58:36"),
            row("1008", "8172", "강동구청", "0", "강동구청", "강동구청 진입", "2026-11-02 15:04:08"),
            # 다른 노선의 정상 행은 그대로: arvlMsg3 가 그 역과 달라도 메시지가 그 역이면 믿는다
            row("1001", "0108", "노량진", "0", "대방", "노량진 진입", "2026-11-02 15:03:50", destination="의정부"),
            row("1009", "9624", "김포공항", "1", "개화", "개화 도착", "2026-11-02 15:05:20", destination="중앙보훈병원"),
        ]
        lines, _, _ = live.normalize_arrivals({"realtimeArrivalList": rows})
        placed = {(t["line"], t["trainNo"]): (t["station"], t["status"]) for trains in lines.values() for t in trains}
        self.assertEqual(placed[("8호선", "8174")], ("가락시장", "운행 중"))
        self.assertEqual(placed[("8호선", "8172")], ("강동구청", "운행 중"))
        self.assertEqual(placed[("1호선", "0108")], ("노량진", "진입"))
        self.assertEqual(placed[("9호선", "9624")], ("김포공항", "도착"))
        # 역 도착 창(index_arrivals)은 원본 code 그대로
        self.assertEqual(live.index_arrivals({"realtimeArrivalList": rows})["천호"][0]["code"], "1")

    def test_fetch_all_installs_next_trip_and_idle_state(self):
        source = FakeSource(all_result={"realtimeArrivalList": [
            arrival_row("6283", "태릉입구", direction="하행", destination="신내"),
            arrival_row("6308", "신내", code="3", eta="1080", current="봉화산"),
            arrival_row("6312", "먹골", code="3", eta="600", current="태릉입구"),
        ]})
        service = self.service(source)
        service.snapshot_all(["6호선"])
        self.assertEqual(service.next_trips, {("6호선", "6308")})
        self.assertEqual(service.idle, {("6호선", "6312")})
        source.all_result = {"realtimeArrivalList": []}
        service._fetch_all()
        self.assertEqual((service.next_trips, service.idle), (set(), set()))

    def test_stabilize_retains_first_time_of_same_state(self):
        memory = {}
        first = live.stabilize({"9호선": [train_row()]}, memory)["9호선"][0]
        repeated = live.stabilize({"9호선": [train_row(stamp="2026-10-10 11:59:20")]}, memory)["9호선"][0]
        self.assertEqual(repeated["receivedAt"], first["receivedAt"])
        self.assertEqual(repeated["stampedAt"], "2026-10-10 11:59:20")
        self.assertEqual(memory[("9호선", "keep")]["snap"], repeated["stampedAt"])

    def test_stabilize_does_not_restore_older_or_same_stamp_other_state(self):
        for stamp in ("2026-10-10 11:58:59", STAMP):
            with self.subTest(stamp=stamp):
                memory = {}
                first = live.stabilize({"9호선": [train_row()]}, memory)["9호선"][0]
                back = live.stabilize({"9호선": [train_row(station="선유도", stamp=stamp, status="진입")]}, memory)
                self.assertEqual(back["9호선"][0], first)

    def test_forward_only_across_feeds(self):
        # 7077 덕배 탑승(2026-10-13): 위치 '중곡 도착' 뒤 늦게 온 전 역 도착 '사가정 진입', 같은 '군자 도착'의 두 시각
        row = lambda station, status, at: {"line": "7호선", "trainNo": "7077", "direction": "하행", "station": station, "status": status,
                                           "receivedAt": f"2026-10-13 {at}"}
        memory, seen = {}, []
        for r in (row("중곡", "도착", "07:59:45"), row("사가정", "진입", "07:55:59"), row("군자", "도착", "08:01:35"),
                  row("군자", "도착", "08:02:31"), row("어린이대공원", "출발", "08:05:35")):
            seen.append(live.forward_only([r], memory)[0])
        self.assertEqual([(t["station"], t["receivedAt"][11:]) for t in seen],
                         [("중곡", "07:59:45"), ("중곡", "07:59:45"), ("군자", "08:01:35"), ("군자", "08:01:35"), ("어린이대공원", "08:05:35")])
        # 방향이 바뀌면(종착 뒤 돌아감) 새 기록을 그대로
        turned = {**row("온수", "출발", "08:00:00"), "direction": "상행"}
        self.assertEqual(live.forward_only([turned], memory)[0], turned)

    def test_call_count_is_saved_after_receiving_all_and_line(self):
        source = FakeSource()
        service = self.service(source)
        observations = []
        source.on_fetch = lambda operation: observations.append((operation, service.quota_used))
        service._fetch_all()
        self.assertEqual(self.saved(), {"day": DAY, "used": 1, "position": 0})
        body = service.fetch_line("9호선")
        self.assertEqual(observations, [("all", 0), ("9호선", 1)])
        self.assertEqual(self.saved(), {"day": DAY, "used": 2, "position": 0})
        self.assertEqual(body["quota"]["used"], 2)

    def test_transport_failure_is_not_counted_but_api_error_is_saved(self):
        for operation in ("all", "line"):
            with self.subTest(operation=operation):
                source = FakeSource(all_result=OSError("가짜 통신 실패"), line_result=OSError("가짜 통신 실패"))
                service = self.service(source)
                fetch = service._fetch_all if operation == "all" else lambda: service.fetch_line("9호선")
                with self.assertRaises(OSError):
                    fetch()
                self.assertEqual(service.quota_used, 0)
                error = {"code": "ERROR-337", "message": "가짜 API 오류"}
                source.all_result = source.line_result = error
                with self.assertRaisesRegex(RuntimeError, "가짜 API 오류"):
                    fetch()
                self.assertEqual(self.saved(), {"day": DAY, "used": 1, "position": 0})

    def test_save_failure_precedes_api_error_check(self):
        source = FakeSource(all_result={"code": "ERROR-337", "message": "API 오류"})
        service = self.service(source)
        with patch.object(service.quota_file, "write", side_effect=OSError("저장 실패")):
            with self.assertRaisesRegex(OSError, "저장 실패"):
                service._fetch_all()
        self.assertEqual(service.quota_used, 1)

    def test_calls_from_many_threads_are_all_counted_and_saved(self):
        # 지도 요청 · burst · 돌아가며 읽기가 잠금 없이(또는 다른 잠금으로) 동시에 부른다 — 저장이 서로 부딪쳐 실패하면 안 된다
        source = FakeSource()
        source.on_fetch = lambda operation: time.sleep(0.001)   # 받는 동안 다른 스레드가 끼어들게
        service = self.service(source)
        failures = []
        def calls():
            for _ in range(50):
                try:
                    service.fetch_line("9호선")
                except OSError as exc:
                    failures.append(exc)
        workers = [threading.Thread(target=calls) for _ in range(8)]
        for worker in workers:
            worker.start()
        for worker in workers:
            worker.join()
        self.assertEqual(failures, [])
        self.assertEqual((service.quota_used, self.saved()["used"]), (400, 400))

    def test_daily_limit_blocks_source_but_sample_key_ignores_limit(self):
        source = FakeSource()
        service = self.service(source, daily_limit=1)
        service.fetch_line("9호선")
        for fetch in (service._fetch_all, lambda: service.fetch_line("9호선")):
            with self.assertRaisesRegex(RuntimeError, "일일 안전 호출 한도"):
                fetch()
        self.assertEqual(source.calls, ["9호선"])
        sample = self.service(FakeSource(), api_key="sample", daily_limit=1)
        sample._fetch_all()
        body = sample.fetch_line("9호선")
        self.assertEqual((body["mode"], sample.quota_used, self.saved()["used"]), ("sample", 2, 2))

    def test_load_quota_resumes_same_day_and_position_count(self):
        (self.directory / "quota.json").write_text(json.dumps({"day": DAY, "used": 7, "position": 3}))
        service = self.service()
        service.load_quota()
        self.assertEqual(service.quota_view(), {"day": DAY, "used": 7, "limit": 100000})
        self.assertEqual(service.position_used, {"day": DAY, "calls": 3})
        service.fetch_line("9호선")
        self.assertEqual(self.saved(), {"day": DAY, "used": 8, "position": 3})

    def test_load_quota_ignores_old_day_and_broken_json(self):
        for text in ('{"day":"2026-10-09","used":7,"position":3}', "{"):
            with self.subTest(text=text):
                (self.directory / "quota.json").write_text(text)
                service = self.service()
                service.load_quota()
                self.assertEqual((service.quota_day, service.quota_used, service.position_used["calls"]), ("", 0, 0))

    def test_fetched_at_is_before_all_normalization_and_after_line_normalization(self):
        service = self.service()
        def all_normalization(payload):
            FixedDatetime.current += timedelta(seconds=5)
            return {}, set(), set()
        with patch.object(live, "normalize_arrivals", side_effect=all_normalization):
            data = service._fetch_all()
        self.assertEqual(data["fetchedAt"], NOW.astimezone(live.timezone.utc).isoformat())
        FixedDatetime.current = NOW
        def line_normalization(payload, line):
            FixedDatetime.current += timedelta(seconds=5)
            return []
        with patch.object(live, "normalize_positions", side_effect=line_normalization):
            data = service.fetch_line("9호선")
        self.assertEqual(data["fetchedAt"], (NOW + timedelta(seconds=5)).astimezone(live.timezone.utc).isoformat())

    def test_snapshot_all_quiet_is_200_without_source_call(self):
        service = self.service(quiet_hours="11:00-13:00")
        body, status = live_routes.live(service, {"lines": ["6호선,6호선,없는노선"]})
        self.assertEqual((status, body["quiet"], body["trainCount"], body["lines"]), (200, True, 0, ["6호선"]))
        self.assertEqual(service.source.calls, [])

    def test_snapshot_all_daily_limit_is_200_without_source_call(self):
        service = self.service(daily_limit=1)
        service.quota_day, service.quota_used = DAY, 1
        body, status = live_routes.live(service, {"lines": ["6호선"]})
        self.assertEqual((status, body["quotaExhausted"], body["trainCount"]), (200, True, 0))
        self.assertEqual(service.source.calls, [])

    def test_failed_all_returns_none_and_failed_line_fallback_is_503(self):
        service = self.service(FakeSource(all_result=OSError("가짜 실패"), line_result=OSError("가짜 실패")))
        self.assertIsNone(service.snapshot_all(["6호선"]))
        service.source.calls.clear()
        body, status = live_routes.live(service, {"lines": ["6호선"]})
        self.assertEqual((status, body["ok"], body["trains"]), (503, False, []))
        self.assertEqual(service.source.calls, ["all", "6호선"])
        self.assertEqual(service.quota_used, 0)

    def test_failed_all_falls_back_to_successful_line(self):
        service = self.service(FakeSource(all_result=OSError("가짜 실패")))
        body, status = live_routes.live(service, {"lines": ["9호선"]})
        self.assertEqual((status, body["mode"], body["trainCount"]), (200, "viewport", 1))
        self.assertEqual(service.source.calls, ["all", "9호선"])
        self.assertEqual(service.quota_used, 1)

    def test_failed_all_uses_stale_cache_without_line_fallback(self):
        source = FakeSource(all_result={"realtimeArrivalList": [arrival_row("6310", "먹골")]})
        service = self.service(source)
        first = service.snapshot_all(["6호선"])
        service.all_cache = (NOW.timestamp() - 1000, service.all_cache[1])
        source.all_result = OSError("가짜 실패")
        body, status = live_routes.live(service, {"lines": ["6호선"]})
        self.assertEqual((status, body["trains"], body["fetchedAt"]), (200, first["trains"], first["fetchedAt"]))
        self.assertIn("이전 자료 표시 중", body["warnings"][0])
        self.assertEqual(source.calls, ["all", "all"])

    def test_snapshot_requests_keep_original_io_lock_scopes(self):
        for method, expected in (("all", (True, False)), ("viewport", (True, False)), ("position", (False, True))):
            with self.subTest(method=method):
                source = FakeSource()
                service = self.service(source, source_mode="position", position_lines=1)
                held = []
                source.on_fetch = lambda operation: held.append((service.lock.locked(), service.position_lock.locked()))
                if method == "all":
                    service.snapshot_all(["9호선"])
                elif method == "viewport":
                    service.snapshot(["9호선"])
                else:
                    service._positions("9호선", 25)
                self.assertEqual(held, [expected])

    def test_all_lines_refreshes_and_returns_shared_lines(self):
        service = self.service(FakeSource(all_result={"realtimeArrivalList": [arrival_row("6310", "먹골")]}))
        lines = service.all_lines()
        self.assertIs(lines, service.all_cache[1]["lines"])
        self.assertEqual([row["trainNo"] for row in lines["6호선"]], ["6310"])
        self.assertIs(service.all_lines(), lines)
        self.assertEqual(service.source.calls, ["all"])

    def test_all_lines_now_answers_from_cache_and_refreshes_in_background(self):
        # 길찾기(결정 E · 2026-10-28): 캐시가 지났어도 기다리지 않고 들고 있는 것을 준다 — 새로 받기는 배경에서 한 번에 하나
        source = FakeSource(all_result={"realtimeArrivalList": [arrival_row("6310", "먹골")]})
        service = self.service(source)
        first = service.all_lines_now()   # 받은 적이 없으면 한 번 기다려 받는다
        self.assertEqual(([row["trainNo"] for row in first["6호선"]], source.calls), (["6310"], ["all"]))
        started, release = threading.Event(), threading.Event()
        source.on_fetch = lambda operation: (started.set(), release.wait(5))
        source.all_result = {"realtimeArrivalList": [arrival_row("6320", "먹골")]}
        service.all_cache = (0.0, service.all_cache[1])   # 지난 캐시
        self.assertIs(service.all_lines_now(), first)   # 받는 중이어도 바로 이전 것
        self.assertTrue(started.wait(5))
        self.assertIs(service.all_lines_now(), first)   # 이미 받는 중이면 하나 더 띄우지 않는다
        release.set()
        for _ in range(500):
            if not service.refresh_lock.locked():
                break
            time.sleep(0.01)
        self.assertEqual(source.calls, ["all", "all"])
        self.assertEqual([row["trainNo"] for row in service.all_lines_now()["6호선"]], ["6320"])

    def test_all_lines_now_does_not_refresh_in_quiet_hours(self):
        source = FakeSource()
        service = self.service(source)
        service.all_lines_now()
        service.all_cache = (0.0, service.all_cache[1])
        with patch.object(service, "quiet", return_value=True):
            service.all_lines_now()
        self.assertFalse(service.refresh_lock.locked())
        self.assertEqual(source.calls, ["all"])

    def test_arrivals_route_returns_200_or_503_and_preserves_station_name(self):
        source = FakeSource(all_result={"realtimeArrivalList": [arrival_row("6310", "먹골")]})
        service = self.service(source)
        body, status = live_routes.live(service, {"arrivals": [" 먹골역 "]})
        self.assertEqual((status, body["station"], body["arrivals"][0]["trainNo"]), (200, "먹골역", "6310"))
        service = self.service(FakeSource(all_result=OSError("가짜 실패")))
        body, status = live_routes.live(service, {"arrivals": ["먹골"]})
        self.assertEqual((status, body), (503, {"ok": False, "error": "가짜 실패"}))

    def test_overlay_uses_position_roster_and_filters_next_trips_and_idle(self):
        source = FakeSource(line_result={"realtimePositionList": [
            position_row("keep"), position_row("new", direction="1"),
            position_row("next"), position_row("idle"),
        ]})
        service = self.service(source, position_lines=1)
        service.next_trips = {("9호선", "next")}
        service.idle = {("9호선", "idle")}
        departure = "2026-10-10 12:10:00"
        original = [dict(train_row(), departsAt=departure), train_row("gone"), train_row("idle"),
                    train_row("other", line="2호선")]
        body = {"ok": True, "trains": copy.deepcopy(original), "trainCount": len(original)}
        overlaid = service.overlay_positions(body, ["9호선", "2호선"], "")
        by_number = {row["trainNo"]: row for row in overlaid["trains"]}
        self.assertEqual(set(by_number), {"keep", "new", "other"})
        self.assertEqual((by_number["keep"]["direction"], by_number["keep"]["destination"], by_number["keep"]["departsAt"]),
                         ("하행", "중앙보훈병원", departure))
        self.assertEqual((by_number["new"]["direction"], by_number["new"]["source"]), ("상행", "position"))
        self.assertEqual((overlaid["trainCount"], overlaid["positionLines"], overlaid["positionBudget"]["used"]),
                         (3, ["9호선"], 1))
        self.assertEqual(body["trains"], original)
        self.assertEqual(service.overlay_positions(body, ["9호선", "2호선"], ""), overlaid)
        self.assertEqual(source.calls, ["9호선"])
        self.assertEqual(self.saved(), {"day": DAY, "used": 1, "position": 1})
        rows = [json.loads(row) for row in (self.directory / "positions" / "20261010.jsonl").read_text().splitlines()]
        self.assertEqual(len(rows), 4)
        self.assertTrue(all(row["fetchedAt"] == NOW.astimezone(live.timezone.utc).isoformat() for row in rows))

    def test_overlay_skips_partial_position_feed(self):
        # 7호선 2026-10-12 출근 시간: 위치 피드 3대 · 전 역 도착 51대 — 위치 피드를 명단으로 쓰면 48대가 빠졌다
        source = FakeSource(line_result={"realtimePositionList": [position_row("p1"), position_row("p2")]})
        service = self.service(source, position_lines=1)
        original = [train_row(f"a{i}") for i in range(12)]
        body = {"ok": True, "trains": copy.deepcopy(original), "trainCount": len(original)}
        overlaid = service.overlay_positions(body, ["9호선"], "")
        self.assertEqual([row["trainNo"] for row in overlaid["trains"]], [row["trainNo"] for row in original])
        self.assertEqual((overlaid["positionLines"], overlaid["positionPartial"]), ([], ["9호선"]))
        # 노선 열차가 적을 때(9대 미만)는 그대로 위치 피드가 명단
        small = {"ok": True, "trains": [train_row(f"a{i}") for i in range(5)]}
        self.assertEqual(service.overlay_positions(small, ["9호선"], "")["positionLines"], ["9호선"])

    def test_disabled_overlay_returns_same_body_without_calling_source(self):
        service = self.service(position_lines=0)
        body = {"ok": True, "trains": [train_row()]}
        self.assertIs(service.overlay_positions(body, ["9호선"], "9호선"), body)
        self.assertEqual(service.source.calls, [])

    def test_sampler_never_reads_the_position_feed_but_gets_what_the_rotation_read(self):
        # 2026-10-16: 학습 기록기가 모든 노선을 1 · 2 · 3호선 순으로 물어 지도로 세였다 — 그 세 노선 위치 피드를 하루 약 3,700번
        service = self.service(position_lines=3)
        body = {"ok": True, "trains": [train_row("keep"), train_row("other", line="2호선")]}
        self.assertEqual(service.overlay_positions(body, ["9호선", "2호선"], "", watch=False)["trains"], body["trains"])
        self.assertEqual((service.source.calls, service.position_seen), ([], {}), "부르지도 보는 노선으로 세지도 않는다")
        self.assertTrue(service.probe_position("9호선"))   # 돌아가며 읽기
        overlaid = service.overlay_positions(body, ["9호선", "2호선"], "", watch=False)
        self.assertEqual((overlaid["positionLines"], service.source.calls), (["9호선"], ["9호선"]), "읽어 둔 것은 덧씌운다")
        self.assertEqual(service.overlay_positions(body, ["9호선"], "")["positionLines"], ["9호선"])
        self.assertEqual(service.source.calls, ["9호선"], "지도를 보는 사람도 돌아가며 읽은 것을 그대로 받는다")

    def test_probe_interval_keeps_half_the_position_budget_for_viewers(self):
        service = self.service(position_budget=5500)
        at = lambda h: live.datetime(2026, 10, 10, h, 0, tzinfo=live.KST)
        self.assertEqual(service.probe_interval(30, at(4)), 30, "새벽: 20시간 / 2,750번 ≈ 26초 → 30초")
        service.position_used["calls"] = 5000
        self.assertAlmostEqual(service.probe_interval(30, at(12)), 12 * 3600 / 250)
        service.position_used["calls"] = 5500
        self.assertEqual(service.probe_interval(30, at(12)), live.MAX_PACE_SECONDS)

    def test_route_parses_lines_and_focus_and_arrivals_takes_precedence(self):
        service = Mock()
        service.snapshot.return_value = {"ok": True}
        self.assertEqual(live_routes.live(service, {"lines": [" 9호선, ,2호선", "6호선"], "focused": ["1"], "focus": [" 9호선 "]}),
                         ({"ok": True}, 200))
        service.snapshot.assert_called_once_with(["9호선", "2호선", "6호선"], focused=True, focus="9호선", watch=True)
        live_routes.live(service, {"lines": ["9호선"], "watch": ["0"]})
        self.assertEqual(service.snapshot.call_args.kwargs["watch"], False, "학습 기록기(watch=0)")
        service.snapshot_arrivals.return_value = {"ok": False, "error": "가짜 실패"}
        self.assertEqual(live_routes.live(service, {"lines": ["9호선"], "arrivals": [" 먹골 "]})[1], 503)
        service.snapshot_arrivals.assert_called_once_with("먹골")
        self.assertEqual(service.snapshot.call_count, 2)

    def test_arrivals_drop_rows_past_their_eta(self):
        # 2026-12-02 7호선 먹골 하행: 7141 「4분 후 (공릉)」이 eta · 메시지 그대로 recptnDt 만 새로 찍혀 30분 넘게
        # 줄지 않았다(실제 열차 7203 … 은 위치 피드에만 있었다). 하계 7209 「3분 후 (노원)」은 받은 시각이 9분 넘게 지난 채 남았다.
        base = datetime(2026, 10, 10, 11, 44)

        def row(train, station, eta, message, where, stamp, *, direction="하행", code="99"):
            return {"subwayId": "1007", "btrainNo": train, "statnNm": station, "statnId": station,
                    "bstatnNm": "온수" if direction == "하행" else "장암", "updnLine": direction,
                    "arvlCd": code, "barvlDt": str(eta), "arvlMsg2": message, "arvlMsg3": where,
                    "recptnDt": stamp.strftime("%Y-%m-%d %H:%M:%S"), "trainLineNm": f"온수행 - {where}방면"}

        def payload(minutes):
            stamp = base + timedelta(minutes=minutes)
            return {"realtimeArrivalList": [
                row("7141", "먹골", 240, "4분 후 (공릉)", "공릉", stamp),   # 멈춘 행
                row("7143", "먹골", 600, "10분 후 (노원)", "노원", stamp),   # 멈춘 행(eta 가 길어 늦게 빠진다)
                # 살아 있는 열차: 움직여 eta 가 줄어든다
                row("7160", "먹골", 600 - minutes * 30, f"{10 - minutes // 2}분 후 (중화)", "중화", stamp, direction="상행"),
                # 종착역에 서 있는 열차: 역에 있는 행(code 1)은 오래 그대로여도 남는다
                row("7150", "장암", 600, "장암 도착", "장암", stamp, code="1"),
                row("7209", "먹골", 180, "3분 후 (노원)", "노원", base - timedelta(minutes=4)),   # 받은 시각이 오래된 행
            ]}

        source = FakeSource()
        service = self.service(source)
        seen = {}
        for minutes in (0, 6, 10, 16):
            # 서버 시계도 같이 간다(빈 줄에 직전 진짜 행을 드는 90초를 서버 시계로 센다)
            FixedDatetime.current = (base + timedelta(minutes=minutes)).replace(tzinfo=KST)
            source.all_result, service.all_cache = payload(minutes), None
            seen[minutes] = sorted(a["trainNo"] for a in service.snapshot_arrivals("먹골")["arrivals"])
        self.assertEqual(seen[0], ["7141", "7143", "7160", "7209"])
        self.assertEqual(seen[6], ["7141", "7143", "7160"], "7209: 받은 시각 + eta 3분 + 5분이 지났다")
        self.assertEqual(seen[10], ["7143", "7160"], "7141: 4분 후 + 5분이 지나도 그대로")
        self.assertEqual(seen[16], ["7160"], "7143: 10분 후 + 5분이 지나도 그대로")
        self.assertEqual([a["trainNo"] for a in service.snapshot_arrivals("장암")["arrivals"]], ["7150"])
        # station_probe 가 나란히 남기는 원본은 그대로
        _, raw = service.cached_station("먹골")
        self.assertEqual(sorted(a["trainNo"] for a in raw), ["7141", "7143", "7160", "7209"])
        # 내용이 바뀌면(다시 움직이면) 그때부터 다시 센다
        moved = payload(18)
        FixedDatetime.current = (base + timedelta(minutes=18)).replace(tzinfo=KST)
        moved["realtimeArrivalList"][0].update(barvlDt="180", arvlMsg2="3분 후 (공릉)")
        source.all_result, service.all_cache = moved, None
        self.assertIn("7141", [a["trainNo"] for a in service.snapshot_arrivals("먹골")["arrivals"]])

    def test_arrivals_filter_ignores_received_at_from_the_future(self):
        # 2026-12-02 운영: 8호선 별내 「별내 출발」이 recptnDt 23:57:38 을 낮 내내 들고 왔다. 그 값이 '지금'이 돼
        # 8호선 다가오는 행이 다 빠지고, 기억 정리가 받을 때마다 기억을 다 지워 7호선 유령 7141 이 끝내 안 걸렸다.
        # 유령 묶음(7141)과 진짜 묶음(7243)이 번갈아 와도 처음 본 때는 이어진다.
        base = datetime(2026, 12, 2, 15, 0, tzinfo=KST)

        def row(line, train, station, eta, message, where, stamp, *, code="99"):
            return {"subwayId": line, "btrainNo": train, "statnNm": station, "statnId": station,
                    "bstatnNm": "장암", "updnLine": "하행", "arvlCd": code, "barvlDt": str(eta),
                    "arvlMsg2": message, "arvlMsg3": where, "recptnDt": stamp.strftime("%Y-%m-%d %H:%M:%S"),
                    "trainLineNm": f"장암행 - {where}방면"}

        def payload(minutes, ghost):
            now = (base + timedelta(minutes=minutes)).replace(tzinfo=None) - timedelta(seconds=40)
            future = datetime(2026, 12, 2, 23, 57, 38)
            rows = [row("1008", "8312", "별내", 0, "별내 출발", "별내", future, code="2"),
                    row("1008", "8201", "암사", 120 - minutes % 2 * 60, "2분 후 (천호)", "천호", now)]
            if ghost:
                rows.append(row("1007", "7141", "먹골", 240, "4분 후 (공릉)", "공릉", now))
            else:
                rows.append(row("1007", "7243", "먹골", 180, "3분 후 (공릉)", "공릉", now))
            return {"realtimeArrivalList": rows}

        source = FakeSource()
        service = self.service(source)
        seen = {}
        for minutes, ghost in ((0, True), (3, False), (4, True), (8, True), (9, False), (10, True), (12, True)):
            FixedDatetime.current = base + timedelta(minutes=minutes)
            source.all_result, service.all_cache = payload(minutes, ghost), None
            seen[minutes] = (sorted(a["trainNo"] for a in service.snapshot_arrivals("먹골")["arrivals"]),
                             [a["trainNo"] for a in service.snapshot_arrivals("암사")["arrivals"]])
        self.assertEqual(seen[0], (["7141"], ["8201"]))
        self.assertEqual(seen[3], (["7243"], ["8201"]), "진짜 묶음")
        self.assertEqual(seen[8], (["7141"], ["8201"]), "처음 본 때(15:00) + 4분 + 5분 전")
        self.assertEqual(seen[10], (["7243"], ["8201"]), "진짜 묶음이 끼어도 15:00 부터 센다 — 9분 넘어 7141 은 빠지고 1분 전 진짜 7243 을 든다")
        self.assertEqual(seen[12], ([], ["8201"]), "직전 진짜 묶음(15:09)에서 90초 넘었다")
        # 8호선 다가오는 행은 recptnDt 가 23:57 인 행이 같이 와도 남는다(위 seen 의 두 번째 칸)

    def test_arrivals_hold_last_real_rows_while_only_stale_rows_come(self):
        # 2026-12-02 고친 뒤 먹골 7호선은 유령 회차(7141 「4분 후」 — 빠짐)가 대부분이라 줄이 거의 늘 비었다.
        # 낡은 행만 와서 빈 역 · 노선 · 방향 줄은 직전 진짜 행을 받은 그대로 90초 들고 있는다(사용자 결정).
        base = datetime(2026, 12, 2, 15, 0, tzinfo=KST)

        def row(train, direction, eta, message, stamp):
            return {"subwayId": "1007", "btrainNo": train, "statnNm": "먹골", "statnId": "1007000716",
                    "bstatnNm": "장암" if direction == "하행" else "석남", "updnLine": direction, "arvlCd": "99",
                    "barvlDt": str(eta), "arvlMsg2": message, "arvlMsg3": "공릉",
                    "recptnDt": stamp.strftime("%Y-%m-%d %H:%M:%S"), "trainLineNm": "먹골 방면"}

        def stamp(seconds):
            return (base + timedelta(seconds=seconds)).replace(tzinfo=None) - timedelta(seconds=30)

        def ghost(seconds):   # 내용 그대로 recptnDt 만 받을 때마다 새로 찍힌다 — 처음 본 때 15:00, 15:09 부터 낡은 행
            return [row("7141", "하행", 240, "4분 후 (공릉)", stamp(seconds))]

        real = row("7243", "하행", 180, "3분 후 (공릉)", stamp(600))
        up = row("7212", "상행", 120, "2분 후 (상봉)", stamp(600))
        rounds = (
            (0, ghost(0)), (600, [real, up]),
            (630, ghost(630) + [up]),   # 유령 회차 30초 뒤: 하행은 7243 을 든다 · 상행은 이번 행 그대로
            (690, ghost(690)),          # 90초 안
            (700, ghost(700)),          # 100초 — 놓는다
            (720, [real]), (740, []),   # 낡은 행이 빠진 게 아니라 그냥 없으면 들지 않는다
        )
        source = FakeSource()
        service = self.service(source)
        seen = {}
        for seconds, rows in rounds:
            FixedDatetime.current = base + timedelta(seconds=seconds)
            source.all_result = {"realtimeArrivalList": list(rows)}
            service.all_cache = None
            seen[seconds] = sorted((a["direction"], a["trainNo"], a["receivedAt"]) for a in service.snapshot_arrivals("먹골")["arrivals"])
        real_at = stamp(600).strftime("%Y-%m-%d %H:%M:%S")
        self.assertEqual(seen[0], [("하행", "7141", stamp(0).strftime("%Y-%m-%d %H:%M:%S"))])
        self.assertEqual(seen[630], [("상행", "7212", real_at), ("하행", "7243", real_at)], "받은 그대로(recptnDt 도)")
        self.assertEqual(seen[690], [("하행", "7243", real_at)], "상행은 낡은 행이 빠지지 않았다 — 들지 않는다")
        self.assertEqual(seen[700], [])
        self.assertEqual(seen[740], [])

    def test_arrivals_held_rows_are_checked_again_before_filling(self):
        # 자동 리뷰 #252: 유령 행(eta 240)이 530초엔 아직 안 낡아 직전 행으로 들렸다가 550초에 낡아 빠지면,
        # 20초 전에 든 그 유령 행을 다시 내지 않는다.
        base = datetime(2026, 12, 2, 15, 0, tzinfo=KST)

        def payload(seconds):
            stamp = (base + timedelta(seconds=seconds)).replace(tzinfo=None) - timedelta(seconds=30)
            return {"realtimeArrivalList": [{
                "subwayId": "1007", "btrainNo": "7141", "statnNm": "먹골", "statnId": "1007000716", "bstatnNm": "장암",
                "updnLine": "하행", "arvlCd": "99", "barvlDt": "240", "arvlMsg2": "4분 후 (공릉)", "arvlMsg3": "공릉",
                "recptnDt": stamp.strftime("%Y-%m-%d %H:%M:%S"), "trainLineNm": "장암행 - 공릉방면"}]}

        source = FakeSource()
        service = self.service(source)
        seen = {}
        for seconds in (0, 530, 550):
            FixedDatetime.current = base + timedelta(seconds=seconds)
            source.all_result, service.all_cache = payload(seconds), None
            seen[seconds] = [a["trainNo"] for a in service.snapshot_arrivals("먹골")["arrivals"]]
        self.assertEqual(seen[530], ["7141"], "처음 본 때 + 4분 + 5분(540초) 전")
        self.assertEqual(seen[550], [], "낡아 빠진 행을 들고 있던 것으로 되살리지 않는다")

    def test_arrivals_message_text_change_keeps_first_seen(self):
        # 2026-12-02 유령 7141 이 「4분 후 (공릉)」→「4분 후 (공릉(서울산업대입구))」로 글자만 바뀌어 처음 본 때를 다시 세
        # 9분 더 보였다. code · eta · 지금 역이 같으면 같은 행으로 이어 센다.
        base = datetime(2026, 12, 2, 15, 0, tzinfo=KST)

        def payload(seconds, message):
            stamp = (base + timedelta(seconds=seconds)).replace(tzinfo=None) - timedelta(seconds=30)
            return {"realtimeArrivalList": [{
                "subwayId": "1007", "btrainNo": "7141", "statnNm": "먹골", "statnId": "1007000716", "bstatnNm": "장암",
                "updnLine": "하행", "arvlCd": "99", "barvlDt": "240", "arvlMsg2": message, "arvlMsg3": "공릉",
                "recptnDt": stamp.strftime("%Y-%m-%d %H:%M:%S"), "trainLineNm": "장암행 - 공릉방면"}]}

        source = FakeSource()
        service = self.service(source)
        seen = {}
        for seconds, message in ((0, "4분 후 (공릉)"), (300, "4분 후 (공릉(서울산업대입구))"), (550, "4분 후 (공릉(서울산업대입구))")):
            FixedDatetime.current = base + timedelta(seconds=seconds)
            source.all_result, service.all_cache = payload(seconds, message), None
            seen[seconds] = [a["trainNo"] for a in service.snapshot_arrivals("먹골")["arrivals"]]
        self.assertEqual(seen[300], ["7141"], "글자만 바뀐 행은 아직 안 낡음")
        self.assertEqual(seen[550], [], "처음 본 때(0초)부터 4분 + 5분 넘으면 글자가 바뀌었어도 뺀다")

    def test_arrivals_drop_trains_missing_from_the_position_feed(self):
        # 결정 (가) 2026-12-02: 7호선 유령(7141 「4분 후」 · 7088 「공릉 도착」)은 위치 피드에 없다 — eta + 5분을 기다리지 않고
        # 바로 뺀다. 빈 줄을 위치로 채우지는 않는다. 위치를 못 받거나 비면 지금 규칙(eta + 5분)만 쓴다.
        def row(train, station, eta, where, *, code="99", direction="하행"):
            return {"subwayId": "1007", "btrainNo": train, "statnNm": station, "statnId": station, "bstatnNm": "장암",
                    "updnLine": direction, "arvlCd": code, "barvlDt": str(eta), "arvlMsg2": "", "arvlMsg3": where,
                    "recptnDt": STAMP, "trainLineNm": f"장암행 - {where}방면"}

        arrivals = {"realtimeArrivalList": [
            row("7141", "먹골", 240, "공릉"),                     # 유령: 위치 피드에 없다
            row("7088", "공릉", 0, "공릉", code="1"),             # 역에 선 유령도 번호로 뺀다
            row("7243", "먹골", 180, "공릉"),                     # 진짜
            row("7301", "먹골", 600, "중화", code="3"),           # 아직 안 다니는 열차(idle) — 위치 피드에 없어도 남긴다
            {**row("6301", "먹골", 120, "태릉입구"), "subwayId": "1006"},   # 위치를 안 보는 노선은 그대로
        ]}
        positions = {"realtimePositionList": [position_row("7243", "공릉", line="1007", direction="1")]}

        def seen(service):
            service.all_cache = None
            return sorted(a["trainNo"] for station in ("먹골", "공릉") for a in service.snapshot_arrivals(station)["arrivals"])

        source = FakeSource(all_result=arrivals, line_result=positions)
        service = self.service(source, ghost_lines=["7호선"])
        self.assertEqual(seen(service), ["6301", "7243", "7301"])
        self.assertEqual(source.calls, ["all", "7호선"])
        # 위치가 position_seconds 안이면 다시 읽지 않는다
        self.assertEqual(seen(service), ["6301", "7243", "7301"])
        self.assertEqual(source.calls, ["all", "7호선", "all"])
        # 위치를 못 받으면(캐시도 오래됨) · 비면 위치로는 빼지 않는다
        for result in (OSError("가짜 통신 실패"), {"realtimePositionList": []}):
            with self.subTest(result=type(result).__name__):
                source = FakeSource(all_result=arrivals, line_result=result)
                service = self.service(source, ghost_lines=["7호선"])
                self.assertEqual(seen(service), ["6301", "7088", "7141", "7243", "7301"])
        # 끄면(ghost_lines 없음) 위치 피드를 부르지 않는다
        source = FakeSource(all_result=arrivals, line_result=positions)
        self.assertEqual(seen(self.service(source)), ["6301", "7088", "7141", "7243", "7301"])
        self.assertEqual(source.calls, ["all"])

    def test_arrivals_fill_emptied_row_from_the_position_feed(self):
        # 사용자 결정 2026-12-02 안 A: 유령을 거른 뒤 빈 줄(먹골 7호선 하행)은 위치 피드 열차로 「[N]번째 전역」 행을 채운다 —
        # 분은 만들지 않는다(eta 0). 7호선 차례: 하계 · 공릉 · 태릉입구 · 먹골 · 중화(하행 = 석남 쪽).
        def position(train, station, *, status="1", direction="1", express="0", destination="석남"):
            return {"subwayId": "1007", "trainNo": train, "statnNm": station, "statnTnm": destination, "updnLine": direction,
                    "trainSttus": status, "directAt": express, "lstcarAt": "0", "recptnDt": STAMP}

        arrivals = {"realtimeArrivalList": [
            {"subwayId": "1007", "btrainNo": "7141", "statnNm": "먹골", "statnId": "먹골", "bstatnNm": "석남", "updnLine": "하행",
             "arvlCd": "99", "barvlDt": "240", "arvlMsg2": "4분 후 (공릉)", "arvlMsg3": "공릉", "recptnDt": STAMP,
             "trainLineNm": "석남행 - 중화방면"},   # 유령: 위치 피드에 없다 → 빠져 줄이 빈다
        ]}
        positions = {"realtimePositionList": [
            position("7243", "공릉"),                       # 2정거장 전
            position("7245", "태릉입구", status="0"),       # 1정거장 전 · 진입
            position("7247", "하계"),                       # 3정거장 전 — 두 대만
            position("7249", "중화"),                       # 이미 지났다
            position("7251", "공릉", express="1"),          # 급행은 안 채운다
            position("7253", "공릉", direction="0", destination="장암"),   # 반대 방향
            position("7255", "태릉입구", destination="태릉입구"),         # 먹골 앞에서 끝난다
        ]}
        service = self.service(FakeSource(all_result=arrivals, line_result=positions), ghost_lines=["7호선"])
        rows = service.snapshot_arrivals("먹골")["arrivals"]
        self.assertEqual([(a["trainNo"], a["message"], a["code"], a["eta"], a["where"], a.get("source")) for a in rows], [
            ("7245", "전역 진입", "4", 0, "태릉입구", "position"),
            ("7243", "[2]번째 전역 (공릉)", "99", 0, "공릉", "position"),
        ])
        self.assertEqual(rows[0]["heading"], "석남행 - 중화방면")
        self.assertEqual(rows[0]["receivedAt"], STAMP)
        # 위치를 못 받으면 채우지 않는다(빈 줄 그대로)
        service = self.service(FakeSource(all_result=arrivals, line_result=OSError("가짜 통신 실패")), ghost_lines=["7호선"])
        service.arrival_seen = {}
        self.assertEqual([a["trainNo"] for a in service.snapshot_arrivals("먹골")["arrivals"]], ["7141"])

    def test_stations_away_needs_one_sure_answer(self):
        # 2호선 순환은 열차 방향의 표지 패턴으로만, 6호선 왕복(표지 없음 · 응암 두 번)은 방향을 못 가려 안 센다
        def train(line, station, destination, direction):
            return {"line": line, "station": station, "destination": destination, "direction": direction}

        self.assertEqual(live.stations_away(train("7호선", "공릉", "석남", "하행"), "먹골"), 2)
        self.assertIsNone(live.stations_away(train("7호선", "공릉", "장암", "상행"), "먹골"))
        self.assertIsNone(live.stations_away(train("7호선", "하계", "석남", "하행"), "중화"))   # 4정거장
        self.assertIsNone(live.stations_away(train("6호선", "합정", "봉화산", "하행"), "망원"))
        inner = [live.stations_away(train("2호선", "강남", "성수", "내선"), name) for name in ("역삼", "교대")]
        outer = [live.stations_away(train("2호선", "강남", "성수", "외선"), name) for name in ("역삼", "교대")]
        self.assertEqual(sorted([inner, outer], key=str), sorted([[1, None], [None, 1]], key=str))

    def test_ghost_lines_default_to_lines_1_to_9_read_together(self):
        # 사용자 결정 2026-12-02: 위치 피드로 유령 거르기를 1~9호선 모두에. ALL 을 받을 때(self.lock 을 쥔 채) 노선을 하나씩 읽으면
        # 응답이 노선 수만큼 늦는다 — 같이 읽는다(두 노선이 서로를 기다려야 넘어가는 문: 하나씩 읽으면 시간이 다 돼 실패).
        with patch.dict("os.environ", {}, clear=False) as environ:
            environ.pop("SUBWAY_LIVE_GHOST_LINES", None)
            self.assertEqual(SubwayConfig.from_env().ghost_lines, [f"{n}호선" for n in range(1, 10)])

        def row(train, line_id, station):
            return {"subwayId": line_id, "btrainNo": train, "statnNm": station, "statnId": station, "bstatnNm": "종점",
                    "updnLine": "하행", "arvlCd": "99", "barvlDt": "240", "arvlMsg2": "", "arvlMsg3": station,
                    "recptnDt": STAMP, "trainLineNm": f"종점행 - {station}방면"}

        gate = threading.Barrier(2, timeout=2)

        class TwoLines(FakeSource):
            def fetch_line(self, line):
                gate.wait()   # 다른 노선 읽기가 같이 돌고 있어야 넘어간다
                trains = {"3호선": ("1003", "3201"), "7호선": ("1007", "7243")}[line]
                return self._result(line, {"realtimePositionList": [position_row(trains[1], "역", line=trains[0])]})

        source = TwoLines(all_result={"realtimeArrivalList": [
            row("3201", "1003", "교대"), row("3999", "1003", "교대"),    # 3999 · 7141 은 위치 피드에 없다(유령)
            row("7243", "1007", "먹골"), row("7141", "1007", "먹골")]})
        service = self.service(source, ghost_lines=["3호선", "7호선"])
        seen = sorted(a["trainNo"] for station in ("교대", "먹골") for a in service.snapshot_arrivals(station)["arrivals"])
        self.assertEqual(seen, ["3201", "7243"])
        self.assertEqual(sorted(source.calls), ["3호선", "7호선", "all"])


if __name__ == "__main__":
    unittest.main()
