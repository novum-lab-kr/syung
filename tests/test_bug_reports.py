"""버그 신고(services/bug_reports.py · routes/bug_reports.py · store/bug_reports.py): 받기 · 좌표 버리기 · 한도 · 관리 열람 기록 · 90일 · 탈퇴."""
from __future__ import annotations

import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path
from types import SimpleNamespace

from server.config import MemberConfig
from server.routes.http import Server, make_handler
from server.services import bug_reports as bug_module
from server.services.admin import AdminService
from server.services.bug_reports import KEEP_DAYS, BugReportError, BugReportService, clean_report
from server.services.members import MemberService
from server.store.bug_reports import BugReportStore

import pg_helper

NOW = 1_800_000_000   # 2027-01-15 17:00 KST
DAY = 86400
GOOD_OWNER = "owner-token"
WRITE = {"Content-Type": "application/json", "X-Requested-With": "syung"}
BASE = {"text": "지도가 멈췄어요", "privacyVersion": "2026-11-01"}
RIDE = {"t": 1, "k": "ride", "phase": "board", "line": "2호선", "station": "시청", "lat": 37.566312345, "lng": 126.977912345, "acc": 12.34}
GPS = {"t": 2, "k": "gps", "lat": 37.5, "lng": 127.0, "acc": 5}


class CleanReportTest(unittest.TestCase):
    def test_location_off_drops_coordinates_and_gps(self):
        report = clean_report(BASE | {"location": False, "log": [RIDE, GPS]})
        self.assertEqual(report["log"], [{"t": 1, "k": "ride", "phase": "board", "line": "2호선", "station": "시청"}])
        self.assertNotIn("locationTermsVersion", report)
        self.assertIs(report["location"], False)

    def test_location_on_keeps_rounded_coordinates_and_needs_terms_version(self):
        with self.assertRaises(BugReportError):
            clean_report(BASE | {"location": True, "log": [RIDE]})
        report = clean_report(BASE | {"location": True, "locationTermsVersion": "2026-12-01", "log": [RIDE, GPS]})
        self.assertEqual(report["log"][0] | {}, RIDE | {"lat": 37.56631, "lng": 126.97791, "acc": 12.3})
        self.assertEqual(report["log"][1], {"t": 2, "k": "gps", "lat": 37.5, "lng": 127.0, "acc": 5.0})
        self.assertEqual(report["locationTermsVersion"], "2026-12-01")

    def test_needs_text_and_privacy_version(self):
        for body in ({"privacyVersion": "v1"}, {"text": "  ", "privacyVersion": "v1"}, {"text": "글"},
                     {"text": "글", "privacyVersion": "판 하나"}, {"text": "가" * 2001, "privacyVersion": "v1"},
                     BASE | {"location": "yes"}, BASE | {"log": {}}, BASE | {"app": []}, []):
            with self.subTest(body=body), self.assertRaises(BugReportError) as caught:
                clean_report(body)
            self.assertEqual((caught.exception.status, caught.exception.code), (400, "bad_request"))

    def test_unknown_kinds_and_fields_are_dropped_and_texts_cut(self):
        log = [{"t": 1, "k": "secret", "x": 1}, {"t": 2, "k": "tap", "id": "menu.bug", "label": "내 집 주소"},
               {"k": "tap", "id": "no-time"}, "줄", {"t": 3, "k": "net", "path": "/api/place?q=우리집#x", "status": 500, "ms": 812.6},
               {"t": 4, "k": "error", "src": "app", "msg": "가" * 400, "stack": "\n".join(f"line{n}" for n in range(9))},
               {"t": 5, "k": "stall", "ms": 1500, "where": "js", "n": 3, "lat": 37.5, "lng": 127.0}]
        report = clean_report(BASE | {"location": True, "locationTermsVersion": "v", "log": log,
                                      "app": {"version": "1.2.3", "os": "ios" * 30, "token": "비밀"}})
        self.assertEqual(report["log"][0], {"t": 2, "k": "tap", "id": "menu.bug"})
        self.assertEqual(report["log"][1], {"t": 3, "k": "net", "path": "/api/place", "status": 500, "ms": 813})
        self.assertEqual((len(report["log"][2]["msg"]), report["log"][2]["stack"].count("\n")), (300, 4))
        self.assertEqual(report["log"][3], {"t": 5, "k": "stall", "where": "js", "ms": 1500, "n": 3}, "좌표는 ride · gps 만")
        self.assertEqual(report["app"], {"version": "1.2.3", "os": ("ios" * 30)[:40]})

    def test_error_texts_lose_url_queries_and_odd_inputs_do_not_break(self):
        log = [{"t": 1, "k": "error", "src": "app", "msg": "fetch https://map.example/api/route?from=37.5,127.0 failed?",
                "stack": "at go (http://127.0.0.1:38127/x.mjs?lat=37.5#L3)\nat /api/place?q=우리집"},
               {"t": 10 ** 400, "k": "mem"}, {"t": 1e308, "k": "mem"}, {"t": 2, "k": "stall", "ms": 1e300, "where": "js"},
               {"t": 3, "k": "tap", "id": "a\ud800b"}]
        report = clean_report(BASE | {"text": "멈춤\udc00", "log": log})
        self.assertEqual(report["log"][0]["msg"], "fetch https://map.example/api/route failed?", "문장 끝 ? 는 남는다")
        self.assertEqual(report["log"][0]["stack"], "at go (http://127.0.0.1:38127/x.mjs)\nat /api/place")
        self.assertEqual(report["log"][1:], [{"t": 2, "k": "stall", "where": "js"}, {"t": 3, "k": "tap", "id": "a?b"}],
                         "너무 큰 시각은 버리고 너무 큰 숫자 칸은 뺀다")
        self.assertEqual(report["text"], "멈춤?")

    def test_keeps_only_the_latest_events(self):
        log = [{"t": n, "k": "mem"} for n in range(bug_module.EVENTS_MOST + 10)]
        report = clean_report(BASE | {"log": log})
        self.assertEqual((len(report["log"]), report["log"][0]["t"]), (bug_module.EVENTS_MOST, 10))


class ServiceTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(prefix="syung-bug-test-")
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name) / "bug-reports"
        self.now = NOW
        self.logged: list[tuple[str, int | None, str]] = []
        self.service = BugReportService(BugReportStore(self.root), log_view=lambda *row: self.logged.append(row), clock=lambda: self.now)

    def send(self, member_id=None, **extra):
        return self.service.submit(json.dumps(BASE | extra).encode(), member_id)["id"]

    def test_saves_report_with_versions_time_and_member(self):
        report_id = self.send(7, location=True, locationTermsVersion="2026-12-01", app={"version": "1.0"}, log=[RIDE])
        self.assertRegex(report_id, r"^20270115-[0-9a-f]{8}$")
        saved = json.loads((self.root / "reports" / "20270115" / f"{report_id}.json").read_text())
        self.assertEqual({key: saved[key] for key in ("id", "at", "memberId", "location", "privacyVersion", "locationTermsVersion")},
                         {"id": report_id, "at": NOW, "memberId": 7, "location": True, "privacyVersion": "2026-11-01",
                          "locationTermsVersion": "2026-12-01"})
        listing = self.service.recent("", 1)
        self.assertEqual((listing["day"], listing["days"], listing["total"]), ("20270115", ["20270115"], 1))
        self.assertEqual(listing["reports"][0], {"id": report_id, "at": NOW, "text": BASE["text"], "app": {"version": "1.0"},
                                                 "events": 1, "memberId": 7, "location": True, "privacyVersion": "2026-11-01"})
        self.assertNotIn("log", listing["reports"][0], "목록에는 기록 · 좌표가 없다")
        self.assertEqual(self.logged, [], "목록은 열람 기록 없이")

    def test_open_and_delete_write_the_admin_log_first(self):
        member, guest = self.send(7), self.send(None)
        self.assertEqual(self.service.open(member)["memberId"], 7)
        self.assertIsNone(self.service.open(guest)["memberId"])
        self.assertTrue(self.service.delete(guest))
        self.assertEqual(self.logged, [("bug_report_view", 7, member), ("bug_report_view", None, guest), ("bug_report_delete", None, guest)])
        self.assertIsNone(self.service.open(guest))
        self.assertFalse(self.service.delete(guest))
        self.assertIsNone(self.service.open("../../etc/passwd"))
        self.assertEqual(len(self.logged), 3, "없는 신고는 기록하지 않는다")

    def test_open_refuses_without_admin_log(self):
        report_id = self.send(None)
        service = BugReportService(BugReportStore(self.root), clock=lambda: self.now)
        with self.assertRaises(OSError):
            service.open(report_id)

    def test_forget_member_removes_only_that_member(self):
        mine = [self.send(7), self.send(7)]
        self.now += DAY
        mine.append(self.send(7))
        other, guest = self.send(8), self.send(None)
        self.assertEqual(self.service.forget_member(7), 3)
        for report_id in mine:
            self.assertIsNone(self.service.store.read(report_id))
        self.assertEqual({row["id"] for row in self.service.store.rows("20270116")}, {other, guest})
        self.assertEqual(self.service.store.rows("20270115"), [], "빈 날 목록은 지운다")
        self.assertEqual(self.service.forget_member(7), 0)

    def test_line_separator_texts_stay_one_row_and_are_forgotten(self):
        # U+2028 · U+2029 · U+0085 는 str.splitlines() 가 줄로 나눈다 — 목록 줄이 깨지면 탈퇴해도 남는다
        odd = self.send(7, text="멈춤\u2028다시\u2029또\x85끝")
        other = self.send(8)
        rows = self.service.store.rows(odd[:8])
        self.assertEqual([row["id"] for row in rows], [odd, other])
        self.assertEqual(rows[0]["text"], "멈춤\u2028다시\u2029또\x85끝")
        self.assertEqual(self.service.forget_member(7), 1)
        self.assertIsNone(self.service.store.read(odd))
        self.assertEqual([row["id"] for row in self.service.store.rows(odd[:8])], [other])

    def test_prune_keeps_ninety_days_counting_today(self):
        old = self.send(1)
        self.now += (KEEP_DAYS - 1) * DAY
        kept = self.send(2)
        self.assertEqual(self.service.prune(), 0, "90일째 날은 남는다")
        self.now += DAY
        self.assertEqual(self.service.prune(), 1)
        self.assertIsNone(self.service.store.read(old))
        self.assertIsNotNone(self.service.store.read(kept))
        self.assertEqual(self.service.store.days(), [kept[:8]])

    def test_limits_per_address_overall_and_storage(self):
        for _ in range(bug_module.PER_ADDRESS):
            self.service.allow("192.0.2.1")
        with self.assertRaises(BugReportError) as caught:
            self.service.allow("192.0.2.1")
        self.assertEqual((caught.exception.status, caught.exception.code), (429, "limit"))
        for number in range(bug_module.PER_HOUR):   # 본문 없는 요청은 전체 한도를 쓰지 않는다
            self.service.allow(f"198.51.100.{number}")
        for _ in range(bug_module.PER_HOUR):   # 저장한 신고만 전체 한도에 센다
            self.send(None)
        with self.assertRaises(BugReportError):
            self.service.allow("203.0.113.1")
        with self.assertRaises(BugReportError):
            self.send(None)
        self.now += 3600
        self.service.allow("192.0.2.1")
        self.send(None)
        self.service.store._bytes = bug_module.MAX_BYTES   # 저장이 상한에 닿았다
        with self.assertRaises(BugReportError) as caught:
            self.service.allow("203.0.113.2")
        self.assertEqual((caught.exception.status, caught.exception.code), (503, "unavailable"))


    def test_ipv6_addresses_are_counted_per_64(self):
        for number in range(bug_module.PER_ADDRESS):
            self.service.allow(f"2001:db8:1:2::{number + 1}")
        with self.assertRaises(BugReportError):
            self.service.allow("2001:db8:1:2:ffff::9")
        self.service.allow("2001:db8:1:3::1")
        self.service.allow("::ffff:192.0.2.9")

    def test_saved_report_over_the_body_limit_is_refused(self):
        # 저장 모양이 1 MB 를 넘으면(제어 글자 이스케이프 등) 받지 않는다 — 본문 크기는 라우트가 먼저 보니 여기선 서비스만
        log = [{"t": 1, "k": "error", "src": "app", "msg": "\u0001" * 300, "stack": "\u0001" * 1000}] * 200
        with self.assertRaises(BugReportError) as caught:
            self.service.submit(json.dumps(BASE | {"log": log}).encode(), None)
        self.assertEqual((caught.exception.status, caught.exception.code), (413, "too_large"))

    def test_deep_json_is_a_bad_request(self):
        with self.assertRaises(BugReportError) as caught:
            self.service.submit(b"[" * 100000 + b"]" * 100000, None)
        self.assertEqual(caught.exception.status, 400)

    def test_files_are_owner_only(self):
        report_id = self.send(7)
        self.assertEqual(self.root.stat().st_mode & 0o777, 0o700)
        self.assertEqual((self.root / "reports" / report_id[:8] / f"{report_id}.json").stat().st_mode & 0o777, 0o600)
        self.assertEqual((self.root / "index" / f"{report_id[:8]}.jsonl").stat().st_mode & 0o777, 0o600)


class FakeMembers:
    enabled = True

    def user_id(self, token):
        return 42 if token == "good-session" else None


class HttpTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(prefix="syung-bug-http-")
        self.addCleanup(folder.cleanup)
        self.logged: list[tuple[str, int | None, str]] = []
        self.service = BugReportService(BugReportStore(Path(folder.name)), log_view=lambda *row: self.logged.append(row),
                                        clock=lambda: NOW)
        services = SimpleNamespace(bug_reports=self.service, members=FakeMembers(),
                                   auth=SimpleNamespace(valid_token=lambda value: value == GOOD_OWNER))
        self.server = Server(("127.0.0.1", 0), make_handler(services, 0))
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def call(self, method, path, body=None, headers=None, forwarded="192.0.2.1"):
        conn = http.client.HTTPConnection(*self.server.server_address, timeout=5)
        sent = dict(WRITE if headers is None else headers) | {"X-Forwarded-For": forwarded}
        data = body if isinstance(body, bytes) else (json.dumps(body, ensure_ascii=False).encode() if body is not None else None)
        conn.request(method, path, body=data, headers=sent)
        response = conn.getresponse()
        raw = response.read()
        cache = response.getheader("Cache-Control")
        conn.close()
        is_json = (response.getheader("Content-Type") or "").startswith("application/json")
        return response.status, (json.loads(raw) if raw and is_json else None), cache

    def test_post_saves_with_member_number_only_when_signed_in(self):
        status, body, cache = self.call("POST", "/api/bug-reports", BASE, WRITE | {"Authorization": "Bearer good-session"})
        self.assertEqual((status, cache), (201, "no-store"))
        self.assertEqual(self.service.store.read(body["id"])["memberId"], 42)
        status, body, _ = self.call("POST", "/api/bug-reports", BASE, WRITE | {"Authorization": "Bearer expired"})
        self.assertEqual(status, 201, "틀린 토큰도 401 없이 받는다")
        self.assertIsNone(self.service.store.read(body["id"])["memberId"])
        status, body, _ = self.call("POST", "/api/bug-reports", BASE)
        self.assertIsNone(self.service.store.read(body["id"])["memberId"])

    def test_post_errors(self):
        status, body, _ = self.call("POST", "/api/bug-reports", BASE, {"Content-Type": "application/json"})
        self.assertEqual((status, body["error"]["code"]), (403, "forbidden"))
        # 큰 길이 머리말만 보고 본문을 읽지 않고 413(보내는 쪽이 다 보내기 전에 끊으니 머리말만 크게)
        status, body, _ = self.call("POST", "/api/bug-reports", b"{}", WRITE | {"Content-Length": str(bug_module.BODY_BYTES + 1)})
        self.assertEqual((status, body["error"]["code"]), (413, "too_large"))
        status, body, _ = self.call("POST", "/api/bug-reports", b"{not json", forwarded="192.0.2.2")
        self.assertEqual((status, body["error"]["code"]), (400, "bad_request"))
        status, body, _ = self.call("POST", "/api/bug-reports", {"text": "글"}, forwarded="192.0.2.2")
        self.assertEqual((status, body["error"]["code"]), (400, "bad_request"))
        for _ in range(bug_module.PER_ADDRESS - 2):
            self.call("POST", "/api/bug-reports", BASE, forwarded="192.0.2.2")
        status, body, _ = self.call("POST", "/api/bug-reports", BASE, forwarded="192.0.2.2")
        self.assertEqual((status, body["error"]["code"]), (429, "limit"))
        self.assertEqual(self.call("GET", "/api/bug-reports")[0], 404, "보내기 주소는 POST 만")

    def test_admin_addresses_need_owner_cookie_and_log_views(self):
        report_id = self.call("POST", "/api/bug-reports", BASE | {"location": True, "locationTermsVersion": "v1", "log": [GPS]},
                              WRITE | {"Authorization": "Bearer good-session"})[1]["id"]
        for method, path in (("GET", "/admin/bug-reports"), ("GET", f"/admin/bug-reports/{report_id}"),
                             ("DELETE", f"/admin/bug-reports/{report_id}")):
            with self.subTest(method=method, path=path):
                status, body, _ = self.call(method, path)
                self.assertEqual((status, body["error"]["code"]), (401, "login"))
        owner = {"Cookie": f"syung_owner={GOOD_OWNER}"}
        status, body, _ = self.call("GET", "/admin/bug-reports?day=20270115", headers=owner)
        self.assertEqual((status, [row["id"] for row in body["reports"]]), (200, [report_id]))
        self.assertEqual(self.call("GET", "/admin/bug-reports?day=2027", headers=owner)[0], 400)
        self.assertEqual(self.logged, [])
        status, body, _ = self.call("GET", f"/admin/bug-reports/{report_id}", headers=owner)
        self.assertEqual((status, body["log"], body["memberId"]), (200, [GPS | {"acc": 5.0}], 42))
        self.assertEqual(self.logged, [("bug_report_view", 42, report_id)])
        self.assertEqual(self.call("DELETE", f"/admin/bug-reports/{report_id}", headers=owner)[0], 403, "지우기는 머리말 필요")
        status, body, _ = self.call("DELETE", f"/admin/bug-reports/{report_id}", headers=owner | WRITE)
        self.assertEqual((status, body), (204, None))
        self.assertEqual(self.call("GET", f"/admin/bug-reports/{report_id}", headers=owner)[0], 404)


class LeavingTest(unittest.TestCase):
    """탈퇴 세 경로(본인 · 카카오 연결 해제 · 관리자)가 그 회원 신고를 지운다."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory(prefix="syung-bug-leave-")
        self.addCleanup(folder.cleanup)
        db = Path(folder.name) / "members.sqlite3"
        self.url = pg_helper.fresh_url(self)
        self.forgotten: list[int] = []
        forget = lambda user_id: self.forgotten.append(user_id) or 2
        self.members = MemberService(MemberConfig(db_file=db, database_url=self.url, public_url="https://syung.test"), providers={},
                                     clock=lambda: NOW, forget_reports=forget)
        self.admin = AdminService(self.members.store, clock=lambda: NOW, forget_reports=forget)

    def member(self, subject):
        return self.members.store.find_or_create_user("kakao", subject, "슝", NOW)[0]

    def test_all_three_ways_of_leaving_forget_reports(self):
        self_leave, unlinked, by_admin = self.member("s-1"), self.member("s-2"), self.member("s-3")
        self.members.delete(self_leave)
        self.assertTrue(self.members._forget_kakao("s-2"))
        removed = self.admin.delete(by_admin, {"reason": "본인 요청", "confirm": str(by_admin)})
        self.assertEqual(removed["bugReports"], 2)
        self.assertEqual(self.forgotten, [self_leave, unlinked, by_admin])
        self.members.delete(self_leave)
        self.assertEqual(len(self.forgotten), 3, "없는 회원은 신고를 찾지 않는다")

    def test_leaving_still_finishes_when_reports_cannot_be_removed(self):
        def broken(_user_id):
            raise OSError("disk")
        self.members.forget_reports = broken
        user_id = self.member("s-9")
        self.members.delete(user_id)
        self.assertIsNone(self.members.me(user_id))


if __name__ == "__main__":
    unittest.main()
