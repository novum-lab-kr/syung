"""내 정보 내 통계(2026-10-27 계획서 D1~D4): 날짜별 사용 횟수 · 위치 동의 기록. 계정 칸(로그인 기기 · 기기 로그아웃 ·
내 데이터 내려받기)은 2026-12-14 사용자 결정으로 뺐다 — 주소가 없고 기기 종류도 남기지 않는지 본다.
임시 SQLite 파일 + 가짜 제공자로 HTTP 서버를 끝까지 돌려 본다(바깥 API 를 부르지 않는다)."""

import http.client
import json
import tempfile
import threading
import unittest
import urllib.parse
from datetime import date
from pathlib import Path
from types import SimpleNamespace

from server.config import MemberConfig
from server.jobs.member_backup import backup_all
from server.routes.http import Server, make_handler
from server.services.account import USAGE_MOST
from server.services.admin import AdminService
from server.services.location_consent import KEEP_ROWS, SOURCES
from server.services.members import TOUCH_EVERY, MemberService
import pg_helper
from test_members import ADMIN_KEY, ROUTE, TICKET, FakeProvider

NOW = 1_800_000_000   # 2027-01-15 17:00 KST
DAY = 86400
WEB_SOURCE = SOURCES[0]   # 웹이 보내는 source 값 — 글자로 적으면 test_deploy_select 가 web/ 을 읽는 시험으로 본다
IPHONE = ("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) "
          "Version/18.1 Mobile/15E148 Safari/604.1")
WINDOWS = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36")


class AccountHttpTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(prefix="syung-account-test-")
        self.addCleanup(folder.cleanup)
        self.db = Path(folder.name) / "members.sqlite3"
        self.url = pg_helper.fresh_url(self)
        self.now = NOW
        self.members = MemberService(MemberConfig(db_file=self.db, database_url=self.url, public_url="https://syung.test"),
                                     providers={"kakao": FakeProvider()}, clock=lambda: self.now)
        self.server = Server(("127.0.0.1", 0), make_handler(SimpleNamespace(members=self.members), 0))
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def request(self, method, path, *, cookie=None, body=None, agent=None, csrf=True, lang=None):
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=5)
        headers = {}
        if cookie:
            headers["Cookie"] = cookie
        if csrf:
            headers["X-Requested-With"] = "syung"
        if agent:
            headers["User-Agent"] = agent
        if lang:
            headers["Accept-Language"] = lang
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        connection.request(method, path, body=data, headers=headers)
        response = connection.getresponse()
        raw = response.read()
        connection.close()
        return SimpleNamespace(status=response.status, raw=raw, cookies=response.headers.get_all("Set-Cookie") or [],
                               location=response.headers.get("Location", ""),
                               json=json.loads(raw) if raw and response.headers.get("Content-Type", "").startswith("application/json") else None)

    def login(self, subject="42", name="민지", agent=IPHONE):
        start = self.request("GET", "/api/auth/kakao/start", agent=agent)
        state = urllib.parse.parse_qs(urllib.parse.urlsplit(start.location).query)["state"][0]
        done = self.request("GET", f"/api/auth/kakao/callback?code=who:{subject}:{urllib.parse.quote(name)}&state={state}",
                            cookie=start.cookies[0].split(";")[0], agent=agent)
        self.assertEqual(done.status, 302)
        return next(c for c in done.cookies if c.startswith("syung_session=")).split(";")[0]

    def rows(self, sql, args=()):
        with pg_helper.connect(self.url) as conn:
            return conn.execute(sql, args).fetchall()

    def test_no_device_kind_is_kept_and_account_paths_are_gone(self):
        phone = self.login(agent=IPHONE)
        pc = self.login(agent=WINDOWS)
        self.assertEqual(self.rows("SELECT device FROM sessions"), [("",), ("",)], "기기 종류(운영체제 · 브라우저)를 남기지 않는다")
        dump = json.dumps(self.rows("SELECT * FROM sessions"), ensure_ascii=False)
        self.assertNotIn("Mozilla", dump, "브라우저 정보 원문도 저장하지 않는다")
        # 옛 앱이 부르면 404(401 이 아니라 로그아웃되지 않는다) — 로그인한 채여도 · 아니어도
        for method, path in (("GET", "/api/me/sessions"), ("DELETE", "/api/me/sessions?others=1"),
                             ("DELETE", "/api/me/sessions/0123456789abcdef"), ("GET", "/api/me/export")):
            for cookie in (phone, None):
                with self.subTest(method=method, path=path, signed_in=bool(cookie)):
                    self.assertEqual(self.request(method, path, cookie=cookie).status, 404)
        self.assertEqual(self.request("GET", "/api/me", cookie=phone).status, 200, "로그인은 그대로")
        self.assertEqual(self.request("GET", "/api/me", cookie=pc).status, 200)

    def test_last_use_is_written_only_now_and_then(self):
        session = self.login()
        self.now += TOUCH_EVERY - 1
        self.request("GET", "/api/me", cookie=session)
        self.assertEqual(self.rows("SELECT used_at FROM sessions"), [(NOW,)], "간격 안에서는 쓰지 않는다")
        self.now += 1
        self.request("GET", "/api/me", cookie=session)
        self.assertEqual(self.rows("SELECT used_at FROM sessions"), [(NOW + TOUCH_EVERY,)])

    def test_usage_counts_and_stats(self):
        session = self.login()
        self.assertEqual(self.request("POST", "/api/me/tickets", cookie=session, body=TICKET | {"route": ROUTE}).status, 201)
        for kind in ("open", "open", "route", "ticket"):
            self.assertEqual(self.request("POST", "/api/me/usage", cookie=session, body={"kind": kind}).status, 204)
        self.assertEqual(self.request("POST", "/api/me/usage", cookie=session, body={"kind": "where"}).status, 400)
        self.assertEqual(self.request("POST", "/api/me/usage", body={"kind": "open"}).status, 401)
        self.assertEqual(self.request("POST", "/api/me/usage", cookie=session, body={"kind": "open"}, csrf=False).status, 403)
        self.now += 2 * DAY
        self.request("POST", "/api/me/usage", cookie=session, body={"kind": "open"})
        self.assertEqual(self.rows("SELECT day, kind, count FROM usage_daily ORDER BY day, kind"),
                         [("2027-01-15", "open", 2), ("2027-01-15", "route", 1), ("2027-01-15", "ticket", 1), ("2027-01-17", "open", 1)],
                         "한국 날짜 · 종류 · 횟수만")
        self.assertEqual([row[1] for row in self.rows(pg_helper.columns_sql("usage_daily"))], ["user_id", "day", "kind", "count"])
        stats = self.request("GET", "/api/me/stats", cookie=session).json
        self.assertEqual((stats["daysTogether"], stats["tickets"], stats["weeklyRides"]), (3, 1, 4))
        self.assertEqual(stats["recent"], {"days": 30, "openDays": 2, "route": 1, "ticket": 1})
        self.assertEqual(stats["year"], {"openDays": 2, "route": 1, "ticket": 1})
        self.assertEqual(len(stats["daily"]), 30)
        self.assertEqual(stats["daily"][-1], {"day": "2027-01-17", "open": 1, "route": 0, "ticket": 0})
        self.assertEqual(stats["daily"][-3], {"day": "2027-01-15", "open": 2, "route": 1, "ticket": 1})
        # 이번 달 예상 교통비: 시험 경로의 마지막 구간이 마을버스(종로11)라 계산하지 않는다(services/fare.py 가 정한 버스만)
        self.assertEqual(stats["fare"], {"month": "2027-01", "total": 0, "tickets": [], "skipped": 1, "reasons": {"bus": 1}})

    def test_usage_stops_at_the_daily_cap(self):
        session = self.login()
        user_id = self.request("GET", "/api/me", cookie=session).json["id"]
        for _ in range(USAGE_MOST + 5):
            self.members.store.count_usage(user_id, NOW, "route", USAGE_MOST)
        self.assertEqual(self.rows("SELECT count FROM usage_daily"), [(USAGE_MOST,)])

    def test_every_way_of_leaving_removes_sessions_and_usage(self):
        self.members.config.kakao_admin_key = ADMIN_KEY
        admin = AdminService(self.members.store, clock=lambda: self.now, started_at=NOW)
        ids = {}
        for subject in ("1", "2", "3", "4"):
            session = self.login(subject, f"회원{subject}")
            ids[subject] = self.request("GET", "/api/me", cookie=session).json["id"]
            self.request("POST", "/api/me/usage", cookie=session, body={"kind": "open"})
            self.assertEqual(self.consent(session).status, 204)
            if subject == "1":
                own = session
        self.assertEqual(self.request("DELETE", "/api/me", cookie=own).status, 204)   # 본인 탈퇴
        self.assertTrue(self.members.kakao_unlinked({"user_id": ["2"]}))   # 카카오 연결 해제
        admin.delete(ids["3"], {"reason": "본인 요청", "confirm": str(ids["3"])})   # 관리자 탈퇴 처리
        self.assertEqual(self.rows("SELECT user_id FROM usage_daily"), [(ids["4"],)])
        self.assertEqual(self.rows("SELECT user_id FROM sessions"), [(ids["4"],)])
        self.assertEqual(self.rows("SELECT user_id FROM location_consents"), [(ids["4"],)], "탈퇴하면 위치 동의 기록도 지운다")
        self.assertEqual(self.rows("SELECT reason, count FROM withdraw_stats ORDER BY reason"),
                         [("admin", 1), ("kakao_unlink", 1), ("self", 1)])

    def test_usage_older_than_a_year_is_pruned_by_the_daily_backup(self):
        session = self.login()
        user_id = self.request("GET", "/api/me", cookie=session).json["id"]
        store = self.members.store
        for back in (365, 364, 0):
            store.count_usage(user_id, NOW - back * DAY, "open", USAGE_MOST)
        self.assertEqual(len(self.rows("SELECT * FROM usage_daily")), 3)
        lines = backup_all(MemberConfig(db_file=self.db, database_url=self.url), self.db.parent / "backups", date(2027, 1, 15),
                           pg_dump=pg_helper.pg_bin("pg_dump") or "pg_dump")
        # 백업 작업은 진짜 시계로 돈다 — 2027 년 날짜 줄은 아직 1년이 안 지났다
        self.assertFalse(any("사용 기록" in line for line in lines))
        self.assertEqual(store.prune_usage(NOW), 1, "오늘 포함 365일만 남긴다")
        self.assertEqual([row[0] for row in self.rows("SELECT day FROM usage_daily ORDER BY day")], ["2026-01-16", "2027-01-15"])
        self.assertEqual(store.prune_usage(NOW + 400 * DAY), 2)

    # ---- 위치 동의 기록(2026-12-01 — 로그인 회원만 · 덮어쓰지 않고 쌓는다) ----
    def consent(self, cookie, csrf=True, **fields):
        body = {"action": "agree", "at": "2027-01-15T07:59:00.000Z", "termsVersion": "2026-12-01", "source": WEB_SOURCE} | fields
        return self.request("POST", "/api/me/location-consent", cookie=cookie, body=body, csrf=csrf)

    def test_location_consent_is_kept_per_member_as_history(self):
        session = self.login()
        user_id = self.request("GET", "/api/me", cookie=session).json["id"]
        self.assertEqual(self.consent(session).status, 204)
        self.now += 60
        self.assertEqual(self.consent(session, action="withdraw", at="2027-01-15T17:00:30+09:00", source="app",
                                      termsVersion=None).status, 204)
        self.assertEqual(self.rows("SELECT user_id, action, at, terms_version, source, recorded_at FROM location_consents ORDER BY id"),
                         [(user_id, "agree", NOW - 60, "2026-12-01", WEB_SOURCE, NOW),
                          (user_id, "withdraw", NOW + 30, None, "app", NOW + 60)])
        self.assertEqual(self.consent(None).status, 401, "익명은 서버에 남기지 않는다")
        self.assertEqual(self.consent(session, csrf=False).status, 403)
        self.assertEqual(self.request("GET", "/api/me/location-consent", cookie=session).status, 405)
        self.assertEqual(len(self.rows("SELECT * FROM location_consents")), 2, "실패한 요청은 적지 않는다")

    def test_location_consent_body_is_checked(self):
        session = self.login()
        bad = ({"action": "maybe"}, {"source": "ios"}, {"source": None}, {"at": "2027-01-15 07:59"}, {"at": "2027-01-15T07:59:00"},
               {"at": 1800000000}, {"at": ""}, {"at": "x" * 41}, {"termsVersion": ""}, {"termsVersion": "2026 12"},
               {"termsVersion": "v" * 33}, {"termsVersion": 3}, {"migrated": "yes"})
        for fields in bad:
            with self.subTest(fields=fields):
                result = self.consent(session, **fields)
                self.assertEqual((result.status, result.json["error"]["code"]), (400, "bad_request"))
        self.assertEqual(self.request("POST", "/api/me/location-consent", cookie=session, body=["agree"]).status, 400)
        self.assertEqual(self.rows("SELECT * FROM location_consents"), [])
        self.assertEqual(self.consent(session, migrated=False, termsVersion="v1.2_a-b").status, 204)

    def test_migrated_consent_is_kept_only_when_there_is_no_record(self):
        first, second = self.login("1", "가"), self.login("2", "나")
        self.assertEqual(self.consent(first, migrated=True, termsVersion=None, at="2026-12-20T03:00:00Z").status, 204)
        self.assertEqual(self.consent(first, migrated=True, at="2026-12-21T03:00:00Z").status, 204, "이미 있으면 조용히 넘긴다")
        self.assertEqual(self.rows("SELECT at, terms_version FROM location_consents"), [(1_797_735_600, None)])
        self.assertEqual(self.consent(second, action="withdraw").status, 204)
        self.assertEqual(self.consent(second, migrated=True).status, 204, "철회 기록이 있어도 기록이 있는 것")
        self.assertEqual(self.rows("SELECT action FROM location_consents WHERE user_id=2"), [("withdraw",)])

    def test_location_consent_rows_are_capped_per_member(self):
        session = self.login()
        user_id = self.request("GET", "/api/me", cookie=session).json["id"]
        record = {"action": "agree", "at": NOW, "terms_version": None, "source": WEB_SOURCE}
        for step in range(KEEP_ROWS + 5):
            self.members.store.add_location_consent(user_id, record | {"at": NOW + step}, NOW, only_first=False, keep=KEEP_ROWS)
        self.assertEqual(self.rows("SELECT count(*), min(at), max(at) FROM location_consents"),
                         [(KEEP_ROWS, NOW + 5, NOW + KEEP_ROWS + 4)], "오래된 줄부터 지운다")


if __name__ == "__main__":
    unittest.main()
