"""회원 로그인 · 세션 · 출퇴근 설정: 시험용 Postgres 의 새 스키마(tests/pg_helper.py) + 가짜 제공자로 HTTP 서버를 끝까지 돌려 본다(바깥 API 를 부르지 않는다)."""

import base64
import http.client
import json
import os
import tempfile
import threading
import unittest
import urllib.parse
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from server.config import MemberConfig
from server.errors import MemberDbError
from server.services.debug import DebugService
from server.store.debug_log import DebugStore
from server.routes.http import Server, make_handler
from server.services import login_providers
from server.services.journey_limits import MAX_ALTERNATIVES
from server.services.members import (APP_CODE_AGE, APP_START_LIMIT, SESSION_AGE, STATE_AGE, TICKET_LIMIT, MemberService, TRIES,
                                     clean_ticket, pkce_challenge)
from server.sources.oauth import ProviderError
from server.store.members import MIGRATIONS, MemberStore

import pg_helper

NOW = 1_800_000_000
ADMIN_KEY = "test-admin-key"   # 시험용 가짜 대표 어드민 키
VERIFIER = "app-verifier-" + "x" * 40   # 시험용 PKCE code_verifier(43~128자)
IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"
TICKET = {"name": "출근", "from": {"name": "서울시청", "lat": 37.5663, "lng": 126.9779},
          "to": {"name": "강남역", "lat": 37.4979, "lng": 127.0276}, "depart": "08:10", "days": [5, 1, 2, 4]}
# 길찾기(/api/route) 결과 한 개 — 그리는 데 안 쓰는 칸(path · stations · direction …)은 저장하지 않는다
ROUTE = {"tag": "가장 빠른 길", "kind": "subway", "leaveBy": "08:11", "arrives": "08:41", "minutes": 31, "transfers": 0, "walkMinutes": 2,
         "legs": [{"type": "walk", "seconds": 80, "metres": 112, "exit": "2-1", "to": "잠실", "path": [[127.1, 37.5]]},
                  {"type": "ride", "line": "2호선", "from": "잠실", "to": "시청", "departs": "08:13", "arrives": "08:40", "wait": 106,
                   "direction": "외선", "stations": [1, 2], "realtime": False},
                  {"type": "bus", "route": "종로11", "color": "#7bc043", "from": "조선일보", "to": "시청역", "departs": "08:53",
                   "arrives": "08:54", "wait": 49, "alts": ["01"],
                   "alternatives": [{"route": "7016", "color": "#3d5bab", "departs": "08:55", "arrives": "08:57", "path": [[127, 37]]}]}]}
SAVED_ROUTE = {"tag": "가장 빠른 길", "minutes": 31, "leaveBy": "08:11", "arrives": "08:41", "transfers": 0, "walkMinutes": 2,
               "legs": [{"type": "walk", "seconds": 80, "exit": "2-1"},
                        {"type": "ride", "line": "2호선", "from": "잠실", "to": "시청", "departs": "08:13", "arrives": "08:40", "wait": 106},
                        {"type": "bus", "route": "종로11", "color": "#7bc043", "from": "조선일보", "to": "시청역", "departs": "08:53",
                         "arrives": "08:54", "wait": 49,
                         "alternatives": [{"route": "7016", "color": "#3d5bab", "departs": "08:55", "arrives": "08:57"}]}]}


class FakeProvider:
    """인가 주소는 콜백으로 바로, 인가 코드 'who:<번호>:<이름>' 을 그 사람으로 읽는다. 'bad' 는 제공자 실패."""
    def __init__(self, name="kakao"):
        self.name = name
        self.codes = []

    def authorize_url(self, state, redirect_uri):
        return f"https://provider.test/authorize?state={state}&redirect_uri={urllib.parse.quote(redirect_uri, safe='')}"

    def identify(self, code, redirect_uri):
        self.codes.append((code, redirect_uri))
        if code == "bad":
            raise ProviderError("provider http 401")
        _, subject, name = code.split(":")
        return subject, name


class MemberHttpTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(prefix="syung-members-test-")
        self.addCleanup(folder.cleanup)
        self.db = Path(folder.name) / "members.sqlite3"
        self.url = pg_helper.fresh_url(self)
        self.now = NOW
        self.provider = FakeProvider()
        self.members = MemberService(MemberConfig(db_file=self.db, database_url=self.url, public_url="https://syung.test"),
                                     providers={"kakao": self.provider}, clock=lambda: self.now)
        self.server = Server(("127.0.0.1", 0), make_handler(SimpleNamespace(members=self.members), 0))
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def request(self, method, path, *, cookie=None, body=None, csrf=True, forwarded="192.0.2.1", token=None, agent=None):
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=5)
        headers = {"X-Forwarded-For": forwarded}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        if agent:
            headers["User-Agent"] = agent
        if cookie:
            headers["Cookie"] = cookie
        if csrf:
            headers["X-Requested-With"] = "syung"
        data = None
        if body is not None:
            data = body if isinstance(body, bytes) else json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        connection.request(method, path, body=data, headers=headers)
        response = connection.getresponse()
        raw = response.read()
        result = SimpleNamespace(status=response.status, headers=response.headers, raw=raw,
                                 cookies=response.headers.get_all("Set-Cookie") or [])
        result.json = json.loads(raw) if raw and response.headers.get("Content-Type", "").startswith("application/json") else None
        connection.close()
        return result

    def login(self, subject="42", name="민지", *, prefix="/api"):
        start = self.request("GET", f"{prefix}/auth/kakao/start")
        self.assertEqual(start.status, 302)
        state_cookie = start.cookies[0].split(";")[0]
        state = urllib.parse.parse_qs(urllib.parse.urlsplit(start.headers["Location"]).query)["state"][0]
        done = self.request("GET", f"{prefix}/auth/kakao/callback?code=who:{subject}:{urllib.parse.quote(name)}&state={state}",
                            cookie=state_cookie)
        self.assertEqual(done.status, 302)
        self.assertIn(done.headers["Location"], ("/#login=new", "/#login=ok"))
        self.last_location = done.headers["Location"]
        session = next(c for c in done.cookies if c.startswith("syung_session="))
        return session.split(";")[0]

    def app_code(self, subject="42", name="민지", *, verifier=VERIFIER, query=None, send_cookie=True):
        """앱 로그인: start(app=1 · PKCE) → 콜백 → 딥링크의 쿼리(code 또는 error)."""
        challenge = pkce_challenge(verifier)
        start = self.request("GET", f"/api/auth/kakao/start?app=1&code_challenge={challenge}&code_challenge_method=S256")
        self.assertEqual(start.status, 302)
        state_cookie = start.cookies[0].split(";")[0]
        self.assertTrue(state_cookie.endswith("." + challenge), "state 쿠키에 code_challenge 를 싣는다")
        state = urllib.parse.parse_qs(urllib.parse.urlsplit(start.headers["Location"]).query)["state"][0]
        query = query or f"code=who:{subject}:{urllib.parse.quote(name)}&state={state}"
        done = self.request("GET", f"/api/auth/kakao/callback?{query}", cookie=state_cookie if send_cookie else None, agent=IPHONE_UA)
        self.assertEqual(done.status, 302)
        location = done.headers["Location"]
        self.assertTrue(location.startswith("syung://login?"), location)
        self.assertFalse(any(c.startswith("syung_session=") and "Max-Age=0" not in c for c in done.cookies), "앱 로그인은 세션 쿠키를 주지 않는다")
        self.assertTrue(any(c.startswith("syung_login=;") for c in done.cookies), "state 쿠키는 지운다")
        return {key: values[0] for key, values in urllib.parse.parse_qs(urllib.parse.urlsplit(location).query).items()}

    def app_login(self, subject="42", name="민지"):
        code = self.app_code(subject, name)["code"]
        exchanged = self.request("POST", "/api/auth/app/token", body={"code": code, "codeVerifier": VERIFIER})
        self.assertEqual(exchanged.status, 200, exchanged.json)
        return exchanged.json

    def test_app_login_gives_a_one_time_code_then_a_bearer_token(self):
        answer = self.app_login()
        self.assertEqual(set(answer), {"token", "expiresAt", "new", "me"})
        self.assertEqual((answer["expiresAt"], answer["new"]), (NOW + SESSION_AGE, True))
        self.assertEqual(answer["me"], {"id": 1, "name": "민지", "provider": "kakao", "avatar": None})
        token = answer["token"]
        me = self.request("GET", "/api/me", token=token)
        self.assertEqual((me.status, me.json["id"]), (200, 1))
        self.assertEqual(self.request("GET", "/api/auth/providers", token=token).json["me"]["id"], 1)
        self.assertEqual(self.request("POST", "/api/me/tickets", token=token, body=TICKET).status, 201)
        self.assertEqual(len(self.request("GET", "/api/me/tickets", token=token).json["tickets"]), 1)
        # 같은 사람이 웹에서도 로그인하면 같은 회원에 세션 둘(기기 종류는 남기지 않는다 — 2026-12-14 계정 칸을 뺐다)
        web = self.login()
        self.assertEqual(self.last_location, "/#login=ok")
        with pg_helper.connect(self.url) as conn:
            self.assertEqual(sorted(conn.execute("SELECT user_id, device, app FROM sessions").fetchall()), [(1, "", 0), (1, "", 1)])
        self.assertEqual(self.request("POST", "/api/auth/logout", token=token).status, 204)
        self.assertEqual(self.request("GET", "/api/me", token=token).status, 401, "로그아웃한 앱 토큰은 끝난다")
        self.assertEqual(self.request("GET", "/api/me", cookie=web).status, 200, "웹 세션은 그대로")
        self.assertEqual(self.app_login()["new"], False, "두 번째부터는 new 가 아니다")

    def test_app_session_slides_with_use_but_web_session_stays_fixed(self):
        token = self.app_login()["token"]
        web = self.login()
        day = 24 * 3600
        self.now = NOW + 29 * day
        self.assertEqual(self.request("GET", "/api/me", token=token).status, 200)
        self.assertEqual(self.request("GET", "/api/me", cookie=web).status, 200)
        self.now = NOW + SESSION_AGE
        self.assertEqual(self.request("GET", "/api/me", cookie=web).status, 401, "웹은 써도 만든 때부터 30일 고정")
        self.assertEqual(self.request("GET", "/api/me", token=token).status, 200, "앱은 마지막 사용 + 30일")
        self.now = NOW + SESSION_AGE + SESSION_AGE - 1
        self.assertEqual(self.request("GET", "/api/me", token=token).status, 200, "쓸 때마다 다시 밀린다")
        self.now += SESSION_AGE
        self.assertEqual(self.request("GET", "/api/me", token=token).status, 401, "30일 안 쓰면 끝난다")

    def test_app_code_is_single_use_short_lived_and_bound_to_the_verifier(self):
        code = self.app_code()["code"]
        wrong = self.request("POST", "/api/auth/app/token", body={"code": code, "codeVerifier": "y" * 43})
        self.assertEqual(wrong.json, {"error": {"code": "invalid_code", "message": "로그인 코드가 맞지 않거나 지났어요. 다시 로그인해 주세요"}})
        self.assertEqual(wrong.status, 400)
        again = self.request("POST", "/api/auth/app/token", body={"code": code, "codeVerifier": VERIFIER})
        self.assertEqual(again.json["error"]["code"], "invalid_code", "verifier 가 한 번 틀리면 코드는 사라진다")
        code = self.app_code()["code"]
        self.assertEqual(self.request("POST", "/api/auth/app/token", body={"code": code, "codeVerifier": VERIFIER}).status, 200)
        self.assertEqual(self.request("POST", "/api/auth/app/token", body={"code": code, "codeVerifier": VERIFIER}).status, 400, "한 번만")
        code = self.app_code()["code"]
        self.now = NOW + APP_CODE_AGE
        self.assertEqual(self.request("POST", "/api/auth/app/token", body={"code": code, "codeVerifier": VERIFIER}).json["error"]["code"],
                         "invalid_code", "지난 코드")

    def test_app_token_bodies_and_header(self):
        for body in (b"not json", [], {}, {"code": 1, "codeVerifier": VERIFIER}, {"code": "x"}):
            with self.subTest(body=body):
                result = self.request("POST", "/api/auth/app/token", body=body)
                self.assertEqual((result.status, result.json["error"]["code"]), (400, "bad_request"))
        self.assertEqual(self.request("POST", "/api/auth/app/token", body=b"{" + b" " * 2000 + b"}").status, 413)
        self.assertEqual(self.request("POST", "/api/auth/app/token", body={"code": "x", "codeVerifier": "short"}).json["error"]["code"],
                         "invalid_code")
        self.assertEqual(self.request("POST", "/api/auth/app/token", body={"code": "x", "codeVerifier": VERIFIER}, csrf=False).status, 403)
        self.assertEqual(self.request("GET", "/api/auth/app/token").status, 404)

    def test_app_start_needs_an_s256_challenge(self):
        challenge = pkce_challenge(VERIFIER)
        for query in ("app=1", f"app=1&code_challenge={challenge}", f"app=1&code_challenge={challenge}&code_challenge_method=plain",
                      "app=1&code_challenge=short&code_challenge_method=S256",
                      f"app=1&code_challenge={challenge[:-1]}.&code_challenge_method=S256"):
            with self.subTest(query=query):
                result = self.request("GET", f"/api/auth/kakao/start?{query}")
                self.assertEqual((result.status, result.json["error"]["code"]), (400, "bad_request"))
                self.assertEqual(result.cookies, [])
        self.assertEqual(self.request("GET", f"/api/auth/nope/start?app=1&code_challenge={challenge}&code_challenge_method=S256").status, 404)
        web = self.request("GET", f"/api/auth/kakao/start?code_challenge={challenge}&code_challenge_method=S256")
        self.assertRegex(web.cookies[0], r"^syung_login=kakao\.[\w-]+; ", "app=1 이 없으면 웹 로그인 그대로")

    def test_app_callback_failures_return_to_the_app(self):
        self.assertEqual(self.app_code(query="code=who:1:a&state=forged"), {"error": "state"})
        self.assertEqual(self.app_code(query="code=bad&state=forged"), {"error": "state"})
        start = self.request("GET", f"/api/auth/kakao/start?app=1&code_challenge={pkce_challenge(VERIFIER)}&code_challenge_method=S256")
        state_cookie = start.cookies[0].split(";")[0]
        state = state_cookie.split(".")[1]
        for query, code in ((f"error=access_denied&state={state}", "denied"), (f"code=bad&state={state}", "provider")):
            with self.subTest(query=query):
                done = self.request("GET", f"/api/auth/kakao/callback?{query}", cookie=state_cookie)
                self.assertEqual(done.headers["Location"], f"syung://login?error={code}")
        self.members.providers["google"] = FakeProvider("google")
        done = self.request("GET", f"/api/auth/google/callback?code=who:1:a&state={state}", cookie=state_cookie)
        self.assertEqual(done.headers["Location"], "syung://login?error=state", "다른 제공자의 state 쿠키로는 안 된다")

    def test_app_login_returns_to_the_app_even_without_the_state_cookie(self):
        # 앱 로그인 창이 콜백에 state 쿠키를 안 실어 와도(2026-11-30 앱 카카오 — 우리 도메인 웹 화면에 멈춤) 서버 기록으로 앱에 돌려보낸다
        code = self.app_code(send_cookie=False)["code"]
        exchanged = self.request("POST", "/api/auth/app/token", body={"code": code, "codeVerifier": VERIFIER})
        self.assertEqual((exchanged.status, exchanged.json["me"]["id"]), (200, 1))
        wrong = self.app_code(send_cookie=False)["code"]
        self.assertEqual(self.request("POST", "/api/auth/app/token", body={"code": wrong, "codeVerifier": "y" * 43}).status, 400,
                         "쿠키 없이 받은 코드도 verifier 를 가진 앱만 바꾼다")

    def test_app_start_record_is_single_use_short_lived_and_per_provider(self):
        def started():
            start = self.request("GET", f"/api/auth/kakao/start?app=1&code_challenge={pkce_challenge(VERIFIER)}&code_challenge_method=S256")
            return urllib.parse.parse_qs(urllib.parse.urlsplit(start.headers["Location"]).query)["state"][0]
        state = started()
        first = self.request("GET", f"/api/auth/kakao/callback?code=who:1:a&state={state}")
        self.assertTrue(first.headers["Location"].startswith("syung://login?code="))
        again = self.request("GET", f"/api/auth/kakao/callback?code=who:1:a&state={state}")
        self.assertEqual(again.headers["Location"], "/#login=state", "기록은 한 번만 — 두 번째는 쿠키 없는 웹 콜백")
        state = started()
        self.now = NOW + STATE_AGE
        self.assertEqual(self.request("GET", f"/api/auth/kakao/callback?code=who:1:a&state={state}").headers["Location"], "/#login=state",
                         "지난 기록")
        self.now = NOW
        state = started()
        self.members.providers["google"] = FakeProvider("google")
        self.assertEqual(self.request("GET", f"/api/auth/google/callback?code=who:1:a&state={state}").headers["Location"], "/#login=state",
                         "다른 제공자의 콜백으로는 안 된다")
        self.assertEqual(self.request("GET", f"/api/auth/kakao/callback?code=who:1:a&state={state}").headers["Location"], "/#login=state",
                         "다른 제공자로 한 번 꺼낸 기록은 사라진다")
        state = started()
        stale = "syung_login=kakao.other." + pkce_challenge(VERIFIER)
        self.assertEqual(self.request("GET", f"/api/auth/kakao/callback?code=who:1:a&state={state}", cookie=stale).headers["Location"],
                         "syung://login?error=state", "쿠키가 실려 오면 쿠키가 먼저 — 기록으로 넘어가지 않는다")
        self.assertEqual(self.request("GET", f"/api/auth/kakao/callback?code=who:1:a&state={state}").headers["Location"], "/#login=state",
                         "그때 기록도 지운다")
        web = self.request("GET", "/api/auth/kakao/start")
        web_state = web.cookies[0].split(";")[0].split(".", 1)[1]
        self.assertEqual(self.request("GET", f"/api/auth/kakao/callback?code=who:1:a&state={web_state}").headers["Location"], "/#login=state",
                         "웹 로그인은 서버 기록을 남기지 않는다(쿠키 그대로)")

    def test_app_start_records_are_capped(self):
        challenge = pkce_challenge(VERIFIER)
        oldest, _ = self.members.start("kakao", challenge)
        for _ in range(APP_START_LIMIT):
            newest, _ = self.members.start("kakao", challenge)
        self.assertIsNone(self.members.take_app_start("kakao", oldest), "넘치면 오래된 것부터 버린다")
        self.assertEqual(self.members.take_app_start("kakao", newest), challenge)

    def test_bearer_wins_over_the_cookie(self):
        web = self.login()
        self.assertEqual(self.request("GET", "/api/me", cookie=web, token="made-up").status, 401, "틀린 Bearer 는 쿠키로 넘어가지 않는다")
        self.assertEqual(self.request("GET", "/api/me", cookie=web).status, 200)
        token = self.app_login("7", "현우")["token"]
        self.assertEqual(self.request("GET", "/api/me", cookie=web, token=token).json["name"], "현우")

    def test_member_who_leaves_before_redeeming_gets_no_session(self):
        web = self.login()
        code = self.app_code()["code"]
        self.assertEqual(self.request("DELETE", "/api/me", cookie=web).status, 204)
        result = self.request("POST", "/api/auth/app/token", body={"code": code, "codeVerifier": VERIFIER})
        self.assertEqual(result.json["error"]["code"], "invalid_code")

    def test_providers_list_and_disabled_service_hides_everything(self):
        self.assertEqual(self.request("GET", "/api/auth/providers").json, {"providers": ["kakao"], "native": [], "me": None})
        self.members.providers = {}
        self.assertEqual(self.request("GET", "/auth/providers").json, {"providers": [], "native": [], "me": None})
        self.assertEqual(self.request("GET", "/api/me").status, 404)
        self.assertEqual(self.request("GET", "/api/auth/kakao/start").status, 404)
        self.assertFalse(self.db.exists(), "꺼져 있으면 DB 파일을 만들지 않는다")

    def test_start_sets_state_cookie_with_owner_cookie_attributes(self):
        start = self.request("GET", "/api/auth/kakao/start")
        self.assertTrue(start.headers["Location"].startswith("https://provider.test/authorize?"))
        self.assertIn("redirect_uri=https%3A%2F%2Fsyung.test%2Fapi%2Fauth%2Fkakao%2Fcallback", start.headers["Location"])
        self.assertRegex(start.cookies[0], r"^syung_login=kakao\.[\w-]+; Max-Age=600; Path=/api/auth/; HttpOnly; Secure; SameSite=Lax$")
        self.assertEqual(start.headers["Cache-Control"], "no-store")

    def test_signup_login_me_tickets_logout_and_delete(self):
        session = self.login()
        self.assertEqual(self.last_location, "/#login=new", "처음 가입이면 #login=new 로 돌려보낸다")
        self.assertEqual(self.provider.codes[-1][1], "https://syung.test/api/auth/kakao/callback")
        me = self.request("GET", "/api/me", cookie=session)
        self.assertEqual((me.status, me.json), (200, {"id": 1, "name": "민지", "provider": "kakao", "avatar": None}))
        self.assertEqual(me.headers["Cache-Control"], "no-store")
        listed = self.request("GET", "/api/auth/providers", cookie=session)
        self.assertEqual(listed.json, {"providers": ["kakao"], "native": [], "me": {"id": 1, "name": "민지", "provider": "kakao", "avatar": None}}, "메뉴는 요청 하나로 그린다")
        self.assertEqual(listed.headers["Cache-Control"], "no-store")
        self.assertIsNone(self.request("GET", "/api/auth/providers", cookie="syung_session=nope").json["me"])
        # 같은 사람이 다시 로그인하면 같은 회원
        again = self.login(prefix="")   # Caddy 가 /api 를 뗀 주소
        self.assertEqual(self.last_location, "/#login=ok")
        self.assertEqual(self.request("GET", "/me", cookie=again).json["id"], 1)

        self.assertEqual(self.request("GET", "/api/me/tickets", cookie=session).json, {"tickets": []})
        issued = self.request("POST", "/api/me/tickets", cookie=session, body=TICKET)
        self.assertEqual(issued.status, 201)
        self.assertEqual(issued.json, {"id": 1, "name": "출근", "from": TICKET["from"], "to": TICKET["to"], "depart": "08:10", "days": [1, 2, 4, 5],
                                       "route": None, "via": None, "alert": None})
        back = self.request("POST", "/api/me/tickets", cookie=session, body=dict(TICKET, name="퇴근", **{"from": TICKET["to"], "to": TICKET["from"]}, depart="18:30"))
        self.assertEqual(back.status, 201, "같은 요일에 여러 장")
        listed = self.request("GET", "/api/me/tickets", cookie=session).json["tickets"]
        self.assertEqual([ticket["name"] for ticket in listed], ["출근", "퇴근"])

        fixed = self.request("PUT", "/api/me/tickets/1", cookie=session, body=dict(TICKET, depart="07:50", days=[6]))
        self.assertEqual((fixed.status, fixed.json["depart"], fixed.json["days"]), (200, "07:50", [6]))
        routed = self.request("PUT", "/api/me/tickets/1", cookie=session, body=dict(TICKET, route=ROUTE))
        self.assertEqual((routed.status, routed.json["route"]), (200, SAVED_ROUTE), "고른 경로는 그리는 칸만 남긴다")
        self.assertEqual(self.request("GET", "/api/me/tickets", cookie=session).json["tickets"][0]["route"], SAVED_ROUTE)
        broken = dict(ROUTE, legs=[dict(ROUTE["legs"][2], alternatives=[{"route": "7016", "color": "red", "departs": "08:55", "arrives": "08:57"}])])
        self.assertEqual(self.request("PUT", "/api/me/tickets/1", cookie=session, body=dict(TICKET, route=broken)).status, 400, "같은 구간 버스의 색이 틀리면 거절")
        cleared = self.request("PUT", "/api/me/tickets/1", cookie=session, body=dict(TICKET, depart="07:50", days=[6]))
        self.assertIsNone(cleared.json["route"], "route 를 빼고 고치면 지운다")
        # 경유지(2026-10-29): via 를 넣으면 저장 · 읽을 때 그대로, 빼고 고치면 지운다(route 와 같다)
        via = {"name": "성수역 2호선", "lat": 37.544581, "lng": 127.055961}
        vias = self.request("PUT", "/api/me/tickets/1", cookie=session, body=dict(TICKET, route=ROUTE, via=dict(via, name=" 성수역 2호선 ")))
        self.assertEqual((vias.status, vias.json["via"]), (200, via))
        self.assertEqual(self.request("GET", "/api/me/tickets", cookie=session).json["tickets"][0]["via"], via)
        self.assertEqual(self.request("PUT", "/api/me/tickets/1", cookie=session, body=dict(TICKET, via={"name": "성수", "lat": 99, "lng": 127})).status, 400)
        self.assertIsNone(self.request("PUT", "/api/me/tickets/1", cookie=session, body=dict(TICKET, depart="07:50", days=[6])).json["via"])
        self.assertEqual(self.request("DELETE", "/api/me/tickets/2", cookie=session).status, 204)
        self.assertEqual(self.request("DELETE", "/api/me/tickets/2", cookie=session).status, 404)

        # 다른 사람은 남의 승차권을 못 보고 못 고치고 못 지운다
        other = self.login(subject="77", name="준호")
        self.assertEqual(self.request("GET", "/api/me", cookie=other).json["id"], 2)
        self.assertEqual(self.request("GET", "/api/me/tickets", cookie=other).json, {"tickets": []})
        self.assertEqual(self.request("PUT", "/api/me/tickets/1", cookie=other, body=TICKET).status, 404)
        self.assertEqual(self.request("DELETE", "/api/me/tickets/1", cookie=other).status, 404)
        self.assertEqual(self.request("GET", "/api/me/tickets", cookie=session).json["tickets"][0]["depart"], "07:50")

        out = self.request("POST", "/api/auth/logout", cookie=session)
        self.assertEqual(out.status, 204)
        self.assertTrue(out.cookies[0].startswith("syung_session=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax"))
        self.assertEqual(self.request("GET", "/api/me", cookie=session).status, 401)
        self.assertEqual(self.request("GET", "/api/me", cookie=again).status, 200, "다른 기기 세션은 남는다")

        gone = self.request("DELETE", "/api/me", cookie=again)
        self.assertEqual(gone.status, 204)
        self.assertEqual(self.request("GET", "/api/me", cookie=again).status, 401)
        with pg_helper.connect(self.url) as conn:
            self.assertEqual(conn.execute("SELECT count(*) FROM users WHERE id=1").fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT * FROM withdraw_stats").fetchall(), [("2027-01-15", "self", 1)],
                             "본인 탈퇴는 한국 날짜 · 사유 · 수만 남긴다")
            for table in ("identities", "sessions", "tickets"):
                self.assertEqual(conn.execute(f"SELECT count(*) FROM {table} WHERE user_id=1").fetchone()[0], 0, table)
            self.assertEqual(conn.execute("SELECT count(*) FROM users").fetchone()[0], 1, "준호는 남는다")
            # 세션 쿠키 값은 저장하지 않는다(해시만)
            tokens = [row[0] for row in conn.execute("SELECT token_hash FROM sessions")]
            self.assertNotIn(other.split("=", 1)[1], tokens)
            self.assertTrue(all(len(token) == 64 for token in tokens))

    def test_ticket_limit(self):
        session = self.login()
        for _ in range(TICKET_LIMIT):
            self.assertEqual(self.request("POST", "/api/me/tickets", cookie=session, body=TICKET).status, 201)
        over = self.request("POST", "/api/me/tickets", cookie=session, body=TICKET)
        self.assertEqual((over.status, over.json["error"]["code"]), (409, "too_many"))

    def test_callback_rejects_missing_or_wrong_state_and_cancel(self):
        start = self.request("GET", "/api/auth/kakao/start")
        state_cookie = start.cookies[0].split(";")[0]
        for query, cookie, code in (
            ("code=who:1:a&state=forged", state_cookie, "state"),
            ("code=who:1:a&state=" + state_cookie.split(".", 1)[1], None, "state"),
            ("error=access_denied&state=" + state_cookie.split(".", 1)[1], state_cookie, "denied"),
            ("code=bad&state=" + state_cookie.split(".", 1)[1], state_cookie, "provider"),
        ):
            with self.subTest(query=query):
                done = self.request("GET", "/api/auth/kakao/callback?" + query, cookie=cookie)
                self.assertEqual(done.headers["Location"], f"/#login={code}")
                self.assertFalse(any(c.startswith("syung_session=") for c in done.cookies))
        # 다른 제공자의 state 쿠키로는 안 된다
        self.members.providers["google"] = FakeProvider("google")
        done = self.request("GET", "/api/auth/google/callback?code=who:1:a&state=" + state_cookie.split(".", 1)[1], cookie=state_cookie)
        self.assertEqual(done.headers["Location"], "/#login=state")

    def test_changing_requests_need_the_header(self):
        session = self.login()
        for method, path in (("POST", "/api/auth/logout"), ("DELETE", "/api/me"), ("POST", "/api/me/tickets"),
                             ("PUT", "/api/me/tickets/1"), ("DELETE", "/api/me/tickets/1")):
            with self.subTest(method=method, path=path):
                result = self.request(method, path, cookie=session, body=TICKET if path.startswith("/api/me/tickets") and method != "DELETE" else None, csrf=False)
                self.assertEqual(result.status, 403)
                self.assertEqual(result.json["error"]["code"], "forbidden")
        self.assertEqual(self.request("GET", "/api/me", cookie=session).status, 200, "막힌 요청은 아무것도 안 바꾼다")

    def test_bad_ticket_bodies(self):
        session = self.login()
        for body in (b"not json", [], dict(TICKET, name=""), dict(TICKET, name="가" * 13), {k: v for k, v in TICKET.items() if k != "from"},
                     dict(TICKET, to={"name": "집", "lat": 0, "lng": 0}), dict(TICKET, depart="8:10"), dict(TICKET, depart=None),
                     dict(TICKET, days=[0]), dict(TICKET, days=[True]), dict(TICKET, days="1,2"),
                     dict(TICKET, route="2호선"), dict(TICKET, route=dict(ROUTE, legs=[])),
                     dict(TICKET, route=dict(ROUTE, legs=ROUTE["legs"] * 5))):
            with self.subTest(body=body):
                result = self.request("POST", "/api/me/tickets", cookie=session, body=body)
                self.assertEqual(result.status, 400)
                self.assertEqual(result.json["error"]["code"], "bad_request")
        big = self.request("POST", "/api/me/tickets", cookie=session, body=b"{" + b" " * 20000 + b"}")
        self.assertEqual(big.status, 413)
        self.assertEqual(self.request("PUT", "/api/me/tickets/0", cookie=session, body=TICKET).status, 404, "번호 모양이 아니면 없는 주소")

    def test_unauthenticated_and_expired_sessions(self):
        self.assertEqual(self.request("GET", "/api/me").json, {"error": {"code": "login", "message": "로그인이 필요해요"}})
        self.assertEqual(self.request("GET", "/api/me/tickets", cookie="syung_session=made-up").status, 401)
        session = self.login()
        self.now = NOW + 30 * 24 * 3600
        self.assertEqual(self.request("GET", "/api/me", cookie=session).status, 401)

    def test_callback_attempts_are_limited_per_address(self):
        for _ in range(TRIES):
            self.request("GET", "/api/auth/kakao/callback?code=x&state=y", forwarded="198.51.100.9")
        self.assertEqual(self.request("GET", "/api/auth/kakao/callback?code=x&state=y", forwarded="198.51.100.9").headers["Location"],
                         "/#login=limit")
        self.login()   # 다른 주소는 그대로
        self.now = NOW + 600
        self.assertEqual(self.request("GET", "/api/auth/kakao/callback?code=x&state=y", forwarded="198.51.100.9").headers["Location"],
                         "/#login=state")

    def unlink(self, method="POST", *, key=ADMIN_KEY, fields=None, raw=None):
        """카카오 연결 해제 웹훅을 흉내 낸다(카카오 문서 예시와 같은 모양 — GET 은 쿼리, POST 는 폼). raw 는 POST 본문 그대로."""
        fields = {"app_id": "1234", "user_id": "42", "referrer_type": "UNLINK_FROM_APPS"} if fields is None else fields
        form = urllib.parse.urlencode(fields)
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=5)
        headers = {"Authorization": f"KakaoAK {key}"} if key is not None else {}
        path, body = "/api/auth/kakao/unlink", None
        if method == "GET":
            path += "?" + form
        else:
            body = (form.encode() if raw is None else raw)
            headers["Content-Type"] = "application/x-www-form-urlencoded"
        connection.request(method, path, body=body, headers=headers)
        response = connection.getresponse()
        data = response.read()
        connection.close()
        return SimpleNamespace(status=response.status, raw=data,
                               json=json.loads(data) if data and response.headers.get("Content-Type", "").startswith("application/json") else None)

    def test_kakao_unlink_needs_the_admin_key(self):
        self.assertEqual(self.unlink().status, 404, "KAKAO_ADMIN_KEY 가 없으면 받지 않는다")
        self.members.config.kakao_admin_key = ADMIN_KEY
        for key in (None, "", "other-key", ADMIN_KEY + "x"):
            result = self.unlink(key=key)
            self.assertEqual(result.status, 401)
            self.assertEqual(result.json, {"error": {"code": "unauthorized", "message": "카카오가 보낸 요청이 아니에요"}})
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=5)
        connection.request("POST", "/api/auth/kakao/unlink", body=b"user_id=42", headers={"Authorization": f"Bearer {ADMIN_KEY}"})
        self.assertEqual(connection.getresponse().status, 401, "KakaoAK 방식만 받는다")
        connection.close()
        self.members.config.kakao_app_id = "1234"
        self.assertEqual(self.unlink(fields={"app_id": "9999", "user_id": "42"}).status, 401, "앱 ID 를 주면 맞춰 본다")
        self.assertFalse(self.db.exists(), "키가 틀리면 DB 를 열지 않는다")

    def test_kakao_unlink_deletes_the_member_like_leaving(self):
        self.members.config.kakao_admin_key = ADMIN_KEY
        self.members.config.kakao_app_id = "1234"
        session = self.login(subject="42")
        self.assertEqual(self.request("POST", "/api/me/tickets", cookie=session, body=TICKET).status, 201)
        other = self.login(subject="77", name="준호")
        result = self.unlink()
        self.assertEqual((result.status, result.raw), (200, b""), "본문 없이 200(카카오 문서)")
        self.assertEqual(self.request("GET", "/api/me", cookie=session).status, 401, "세션도 지워진다")
        with pg_helper.connect(self.url) as conn:
            for table in ("users", "identities", "sessions", "tickets"):
                self.assertEqual(conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0], 0 if table == "tickets" else 1, table)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM admin_log").fetchone()[0], 0, "관리 기록은 남기지 않는다")
            self.assertEqual(conn.execute("SELECT * FROM withdraw_stats").fetchall(), [("2027-01-15", "kakao_unlink", 1)],
                             "탈퇴 수만 하나 오른다(회원번호 · 닉네임 없음)")
        self.assertEqual(self.request("GET", "/api/me", cookie=other).json["name"], "준호", "다른 회원은 그대로")
        # 같은 알림이 다시 와도(재전송) · 없는 회원이어도 200 — GET 도 받는다
        self.assertEqual(self.unlink("GET").status, 200)
        self.assertEqual(self.unlink(fields={"app_id": "1234", "user_id": "999", "referrer_type": "ACCOUNT_DELETE"}).status, 200)
        with pg_helper.connect(self.url) as conn:
            self.assertEqual(conn.execute("SELECT count FROM withdraw_stats").fetchall(), [(1,)], "다시 온 알림 · 없는 회원은 안 센다")
        # 다시 카카오로 들어오면 새 회원
        self.login(subject="42")
        self.assertEqual(self.last_location, "/#login=new")

    def test_kakao_unlink_only_touches_kakao_members(self):
        self.members.config.kakao_admin_key = ADMIN_KEY
        google = FakeProvider("google")
        self.members.providers["google"] = google
        start = self.request("GET", "/api/auth/google/start")
        state = urllib.parse.parse_qs(urllib.parse.urlsplit(start.headers["Location"]).query)["state"][0]
        done = self.request("GET", f"/api/auth/google/callback?code=who:42:g&state={state}", cookie=start.cookies[0].split(";")[0])
        session = next(c for c in done.cookies if c.startswith("syung_session=")).split(";")[0]
        self.assertEqual(self.unlink().status, 200)
        self.assertEqual(self.request("GET", "/api/me", cookie=session).status, 200, "구글 회원번호 42 는 카카오 42 와 다른 사람")

    def test_kakao_unlink_answers_503_when_the_db_is_missing(self):
        self.members.config.kakao_admin_key = ADMIN_KEY
        self.members.store = MemberStore(pg_helper.closed_url(), self.db)
        result = self.unlink()
        self.assertEqual((result.status, result.json["error"]["code"]), (503, "unavailable"), "못 지웠으면 200 을 주지 않아 다시 받는다")

    def test_kakao_unlink_refuses_bad_member_numbers_and_methods(self):
        self.members.config.kakao_admin_key = ADMIN_KEY
        for subject in ("", "abc", "42\n", "４２", "1" * 21):
            self.assertEqual(self.unlink(fields={"app_id": "1234", "user_id": subject}).status, 400, subject)
        self.assertEqual(self.unlink(raw=b"").status, 413)
        self.assertEqual(self.unlink(raw=b"user_id=42&" + b"x" * 4096).status, 413)
        self.assertEqual(self.unlink("PUT").status, 405)
        # 회원 기능(로그인 제공자)이 꺼져 있어도 웹훅은 받는다 — 이미 가입한 사람은 지워야 한다
        self.members.providers = {}
        self.assertEqual(self.unlink().status, 200)

    def test_missing_db_folder_answers_503_without_details(self):
        self.members.store = MemberStore(pg_helper.closed_url(), self.db)
        result = self.request("GET", "/api/me", cookie="syung_session=abc")
        self.assertEqual(result.status, 503)
        self.assertEqual(result.json, {"error": {"code": "unavailable", "message": "회원 기능을 잠시 쓸 수 없어요"}})

    def test_other_paths_are_untouched(self):
        self.assertEqual(self.request("GET", "/media").status, 404)
        self.assertEqual(self.request("PUT", "/live").status, 404)


class MemberStoreTest(unittest.TestCase):
    def test_new_db_is_migrated_once(self):
        with tempfile.TemporaryDirectory() as folder:
            store = pg_helper.store(self, Path(folder) / "m.sqlite3")
            self.assertEqual(store.schema_version(), MIGRATIONS[-1][0])
            self.assertIsNone(store.moved, "옛 SQLite 파일이 없으면 옮기지 않는다")
            # 다시 열어도 마이그레이션을 두 번 돌지 않는다
            again = MemberStore(store.url, store.path)
            self.assertEqual(again.schema_version(), MIGRATIONS[-1][0])
            with pg_helper.connect(store.url) as conn:
                self.assertEqual(conn.execute("SELECT count(*) FROM schema_version").fetchone(), (1,))
            self.assertEqual(MIGRATIONS[0][0], 12, "Postgres 는 옛 SQLite 12번 모양에서 시작한다")
            numbers = [number for number, _ in MIGRATIONS]
            self.assertEqual(numbers, list(range(12, 12 + len(MIGRATIONS))), "번호는 12부터 빈틈없이")

    def test_migration_13_clears_kept_device_kinds(self):
        """2026-12-14 계정 칸(로그인 기기 목록)을 뺐다 — 이미 적힌 기기 종류는 13번이 비운다. 세션 · 로그인은 그대로."""
        with tempfile.TemporaryDirectory() as folder:
            store = pg_helper.store(self, Path(folder) / "m.sqlite3")
            user_id, _ = store.find_or_create_user("kakao", "42", "민지", 1_800_000_000)
            store.add_session("hash-a", user_id, 1_800_000_000, 1_800_086_400)
            with pg_helper.connect(store.url) as conn:   # 12번까지만 돈 운영 DB 흉내 — 옛 기기 종류가 적힌 채
                conn.execute("UPDATE sessions SET device='iphone/safari'")
                conn.execute("DROP TABLE apple_tokens")   # 15번 · 14번이 더한 것은 되물린다
                conn.execute("DROP TABLE push_devices")
                conn.execute("ALTER TABLE tickets DROP COLUMN alert_before, DROP COLUMN alert_sent")
                conn.execute("UPDATE schema_version SET version=12")
            again = MemberStore(store.url, store.path)
            self.assertEqual(again.schema_version(), MIGRATIONS[-1][0])
            with pg_helper.connect(store.url) as conn:
                self.assertEqual(conn.execute("SELECT token_hash, user_id, device FROM sessions").fetchall(), [("hash-a", user_id, "")])
            self.assertEqual(again.session_user("hash-a", 1_800_000_001), (user_id, 1_800_000_000), "로그인은 그대로")

    def test_no_address_or_closed_db_is_member_db_error(self):
        for url in ("", pg_helper.closed_url()):
            with self.subTest(url=bool(url)), self.assertRaises(MemberDbError) as failed:
                MemberStore(url, Path("/nonexistent/m.sqlite3")).user(1)
            self.assertNotIn("postgresql://", str(failed.exception), "오류 글에 접속 문자열을 싣지 않는다")


class ProviderTest(unittest.TestCase):
    def test_kakao_uses_member_number_and_nickname(self):
        calls = []

        def post(url, fields):
            calls.append((url, fields))
            return {"access_token": "access", "token_type": "bearer"}

        def get(url, token):
            calls.append((url, token))
            return {"id": 123456789, "kakao_account": {"profile": {"nickname": "  라이언 "}, "email": "x@example.com"}}
        kakao = login_providers.KakaoProvider("rest-key", "secret", post=post, get=get)
        url = urllib.parse.urlsplit(kakao.authorize_url("st", "https://syung.test/api/auth/kakao/callback"))
        self.assertEqual(url.netloc + url.path, "kauth.kakao.com/oauth/authorize")
        self.assertEqual(urllib.parse.parse_qs(url.query), {"response_type": ["code"], "client_id": ["rest-key"],
                                                            "redirect_uri": ["https://syung.test/api/auth/kakao/callback"], "state": ["st"]})
        self.assertEqual(kakao.identify("code", "https://syung.test/cb"), ("123456789", "라이언"))
        self.assertEqual(calls[0], ("https://kauth.kakao.com/oauth/token", {"grant_type": "authorization_code", "client_id": "rest-key",
                                    "redirect_uri": "https://syung.test/cb", "code": "code", "client_secret": "secret"}))
        self.assertEqual(calls[1], ("https://kapi.kakao.com/v2/user/me", "access"))
        no_name = login_providers.KakaoProvider("k", post=post, get=lambda url, token: {"id": 5})
        self.assertEqual(no_name.identify("c", "r"), ("5", "카카오 사용자"))
        with self.assertRaises(ProviderError):
            login_providers.KakaoProvider("k", post=post, get=lambda url, token: {"id": "5"}).identify("c", "r")

    def id_token(self, **claims):
        body = base64.urlsafe_b64encode(json.dumps(claims).encode()).rstrip(b"=").decode()
        return f"header.{body}.signature"

    def test_google_and_apple_read_sub_from_the_id_token(self):
        good = dict(iss="https://accounts.google.com", aud="gid", sub="g-1", exp=NOW + 60, name="Kim")
        google = login_providers.GoogleProvider("gid", "gsecret", post=lambda url, fields: {"id_token": self.id_token(**good)},
                                                clock=lambda: NOW)
        self.assertEqual(google.identify("c", "r"), ("g-1", "Kim"))
        self.assertIn("scope=openid+profile", google.authorize_url("s", "r"))
        for bad in (dict(good, aud="other"), dict(good, exp=NOW), dict(good, iss="https://evil.test"), dict(good, sub="")):
            with self.subTest(bad=bad), self.assertRaises(ProviderError):
                login_providers.GoogleProvider("gid", "s", post=lambda url, fields, bad=bad: {"id_token": self.id_token(**bad)},
                                               clock=lambda: NOW).identify("c", "r")
        apple = login_providers.AppleProvider("com.syung.web", "jwt", clock=lambda: NOW, post=lambda url, fields: {
            "id_token": self.id_token(iss="https://appleid.apple.com", aud="com.syung.web", sub="a.1", exp=NOW + 60)})
        self.assertEqual(apple.identify("c", "r"), ("a.1", "Apple 사용자"))
        self.assertIn("response_mode=query", apple.authorize_url("s", "r"))

    def test_only_fully_configured_providers_are_on(self):
        config = MemberConfig(kakao_client_id="k", google_client_id="g", apple_client_id="a", apple_client_secret="s")
        self.assertEqual(list(login_providers.providers_from_config(config)), ["kakao", "apple"])
        self.assertEqual(login_providers.providers_from_config(MemberConfig()), {})
        self.assertNotIn("k", repr(config), "키는 repr 에 안 나온다")


class CleanTicketTest(unittest.TestCase):
    def test_days_are_sorted_and_unique(self):
        self.assertEqual(clean_ticket(dict(TICKET, days=[5, 1, 1]))["days"], "1,5")
        self.assertEqual(clean_ticket(dict(TICKET, days=[]))["days"], "")

    def test_times_must_be_exactly_hh_mm_in_ascii(self):
        for value in ("08:10\n", "\n08:10", "０８:１０", "٠٨:١٠", "08:10 ", "8:10", "24:00"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                clean_ticket(dict(TICKET, depart=value))
        self.assertEqual(clean_ticket(dict(TICKET, depart="23:59"))["depart_at"], "23:59")


class CleanRouteTest(unittest.TestCase):
    def test_bad_routes_are_refused(self):
        ride, bus = ROUTE["legs"][1], ROUTE["legs"][2]
        for route in (dict(ROUTE, minutes=-1), dict(ROUTE, minutes=True), dict(ROUTE, arrives="8:41"), dict(ROUTE, tag=1),
                      dict(ROUTE, legs=[{"type": "plane"}]), dict(ROUTE, legs=[{"type": "walk", "seconds": "80"}]),
                      dict(ROUTE, legs=[dict(ride, line="")]), dict(ROUTE, legs=[dict(ride, departs="08:13\n")]),
                      dict(ROUTE, legs=[dict(ride, to="가" * 41)]), dict(ROUTE, legs=[dict(bus, color="red")]),
                      dict(ROUTE, legs=[dict(bus, color="#7bc0431")]), dict(ROUTE, legs=[dict(ride, wait=None)])):
            with self.subTest(route=route), self.assertRaises(ValueError):
                clean_ticket(dict(TICKET, route=route))

    def test_side_stop_and_exit_are_kept_and_checked(self):
        side = {"name": "청담역.경기고교", "metres": 60, "walkMinutes": 2, "exit": "11", "id": "122000084", "ars": "23187"}
        alt = {"route": "2415", "color": "#3d5bab", "departs": "08:55", "arrives": "08:57", "boardAt": side, "alightAt": {"name": "무역센터", "metres": 90}}
        legs = [dict(leg) for leg in ROUTE["legs"]]
        legs[2] = dict(legs[2], alternatives=[alt])
        saved = json.loads(clean_ticket(dict(TICKET, route=dict(ROUTE, legs=legs)))["route"])["legs"]
        self.assertEqual(saved[2]["alternatives"], [alt])
        self.assertEqual(saved[0]["exit"], "2-1")
        legs[2] = dict(legs[2], alternatives=[dict(alt, boardAt={"name": "x", "metres": "60"})])
        with self.assertRaises(ValueError):
            clean_ticket(dict(TICKET, route=dict(ROUTE, legs=legs)))

    def test_many_alternatives_are_kept_up_to_the_server_cap(self):
        # 길찾기가 MAX_ALTERNATIVES 대까지 내려 주므로 승차권에도 그만큼 저장된다(3대 상한이면 저장이 실패했다).
        # 상한은 journey_limits 한곳 — 길찾기만 올리면 저장이 실패하던 것(2026-10-30 학습 후보)
        alts = [{"route": f"R{n}", "color": "#3d5bab", "departs": "08:55", "arrives": "08:57"} for n in range(MAX_ALTERNATIVES)]
        legs = [dict(leg) for leg in ROUTE["legs"]]
        legs[2] = dict(legs[2], alternatives=alts)
        saved = json.loads(clean_ticket(dict(TICKET, route=dict(ROUTE, legs=legs)))["route"])["legs"]
        self.assertEqual(saved[2]["alternatives"], alts)
        legs[2] = dict(legs[2], alternatives=alts + alts[:1])
        with self.assertRaises(ValueError):
            clean_ticket(dict(TICKET, route=dict(ROUTE, legs=legs)))

    def test_walk_only_route_and_no_route(self):
        walk = {"tag": "걸어가기", "leaveBy": "08:10", "arrives": "08:30", "minutes": 20, "transfers": 0, "walkMinutes": 20,
                "legs": [{"type": "walk", "seconds": 1200, "direct": True, "label": "목적지까지 걸어서"}]}
        self.assertEqual(json.loads(clean_ticket(dict(TICKET, route=walk))["route"])["legs"], [{"type": "walk", "seconds": 1200}])
        self.assertIsNone(clean_ticket(TICKET)["route"])
        self.assertIsNone(clean_ticket(dict(TICKET, route=None))["route"])


class CleanViaTest(unittest.TestCase):
    def test_via_is_a_place_or_nothing(self):
        saved = clean_ticket(dict(TICKET, via={"name": " 성수역 ", "lat": 37.5445812, "lng": 127.0559614}))
        self.assertEqual((saved["via_name"], saved["via_lat"], saved["via_lng"]), ("성수역", 37.544581, 127.055961))
        for body in (TICKET, dict(TICKET, via=None)):
            self.assertEqual([clean_ticket(body)[name] for name in ("via_name", "via_lat", "via_lng")], [None, None, None])
        for via in ("성수역", {}, {"name": "", "lat": 37.5, "lng": 127.0}, {"name": "성수", "lat": True, "lng": 127.0},
                    {"name": "성수", "lat": 37.5, "lng": 200}, {"name": "가" * 81, "lat": 37.5, "lng": 127.0}):
            with self.subTest(via=via), self.assertRaises(ValueError):
                clean_ticket(dict(TICKET, via=via))


class DeveloperRideTest(unittest.TestCase):
    """개발자 회원(SYUNG_DEVELOPER_IDS)의 지도 타고 가기 기록: /api/me 표시 · POST /api/me/rides → 디버깅 기록(rides/)."""
    request = MemberHttpTest.request
    login = MemberHttpTest.login
    app_code = MemberHttpTest.app_code
    app_login = MemberHttpTest.app_login

    def setUp(self):
        folder = tempfile.TemporaryDirectory(prefix="syung-dev-rides-test-")
        self.addCleanup(folder.cleanup)
        self.db = Path(folder.name) / "members.sqlite3"
        self.url = pg_helper.fresh_url(self)
        MemberStore(self.url, self.db).open()   # 개발자 번호가 있으면 옮길 옛 파일 없이 빈 DB 로 시작하지 않는다 — 표를 먼저 만든다
        self.debug_dir = Path(folder.name) / "debug"
        self.now = NOW
        self.provider = FakeProvider()
        self.members = MemberService(MemberConfig(db_file=self.db, database_url=self.url, public_url="https://syung.test",
                                                  developer_ids=frozenset({1})),
                                     providers={"kakao": self.provider}, clock=lambda: self.now)
        self.debug = DebugService(DebugStore(self.debug_dir), clock=lambda: self.now)
        self.server = Server(("127.0.0.1", 0), make_handler(SimpleNamespace(members=self.members, debug=self.debug), 0))
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.developer = self.login("42", "개발자")   # 회원 1
        self.member = self.login("43", "민지")   # 회원 2

    def events(self):
        t = self.now * 1000
        return [{"ride": "m1", "kind": "start", "mode": "subway", "line": "7호선", "t": t, "source": "admin"},
                {"ride": "m1", "kind": "gps", "mode": "subway", "t": t + 1000, "lat": 37.5, "lng": 127.1, "acc": 12},
                {"ride": "m1", "kind": "motion", "mode": "subway", "t": t + 2000, "m": [0, 0.1, 9.8, 0.2, 0, 0, 0, None, None, None]},
                {"ride": "m1", "kind": "judge", "mode": "subway", "t": t + 3000, "state": "boarded", "station": "군자"},
                {"ride": "m1", "kind": "answer", "mode": "subway", "t": t + 4000, "answer": "rode"},
                {"ride": "m1", "kind": "depart", "mode": "subway", "t": t + 5000, "station": "군자"}]

    def saved(self):
        folder = self.debug_dir / "rides"
        return [json.loads(line) for path in sorted(folder.glob("*.jsonl")) for line in path.read_text().splitlines()] if folder.exists() else []

    def test_me_marks_only_developers(self):
        self.assertEqual(self.request("GET", "/api/me", cookie=self.developer).json,
                         {"id": 1, "name": "개발자", "provider": "kakao", "avatar": None, "developer": True})
        self.assertEqual(self.request("GET", "/api/me", cookie=self.member).json,
                         {"id": 2, "name": "민지", "provider": "kakao", "avatar": None}, "다른 회원은 옛 모양 그대로")
        self.assertTrue(self.request("GET", "/api/auth/providers", cookie=self.developer).json["me"]["developer"])

    def test_app_token_sees_developer_too(self):
        """앱(Bearer 토큰 · 2026-12-01 앱 개발자 모드 메뉴)도 같은 칸을 받는다 — 다른 회원은 칸이 아예 없다."""
        developer = self.app_login("42", "개발자")   # 회원 1(쿠키 로그인과 같은 사람)
        self.assertTrue(developer["me"]["developer"])
        self.assertIs(self.request("GET", "/api/me", token=developer["token"]).json.get("developer"), True)
        member = self.app_login("43", "민지")
        self.assertNotIn("developer", self.request("GET", "/api/me", token=member["token"]).json)

    def test_developer_rides_are_saved_like_debug_rides(self):
        answer = self.request("POST", "/api/me/rides", cookie=self.developer, body={"events": self.events()})
        self.assertEqual((answer.status, answer.json), (200, {"ok": True, "saved": 6}))
        rows = self.saved()
        self.assertEqual({row["source"] for row in rows}, {"map"}, "보낸 쪽이 적은 source 는 버리고 서버가 map 을 붙인다")
        self.assertEqual(rows[1]["lat"], 37.5)
        self.assertEqual(rows[3]["state"], "boarded")
        self.assertEqual(rows[4]["answer"], "rode")
        self.assertNotIn("user", json.dumps(rows), "기록에 회원번호를 싣지 않는다")
        # 관리 화면 디버깅(/admin/debug/recent)이 읽는 요약에 그대로 보인다 — 누름은 arrive · depart 만
        ride = self.debug.recent()["rides"][0]
        self.assertEqual((ride["ride"], ride["line"], ride["gps"], ride["taps"]),
                         ("m1", "7호선", 1, [{"kind": "depart", "t": self.now * 1000 + 5000, "station": "군자"}]))
        self.assertIn("sensor", ride)
        t = self.now * 1000   # 관리 화면 '타고 가기' 탭이 쓰는 칸 — 개발자 회원은 기기 id 가 없다
        self.assertEqual((ride["source"], ride["device"], ride["judges"], ride["answers"]),
                         ("map", None, [{"t": t + 3000, "state": "boarded", "mode": "subway", "station": "군자"}], [{"t": t + 4000, "answer": "rode"}]))

    def test_recent_keeps_devices_apart_and_owner_rides_plain(self):
        """이미 남은 익명 기록(2026-11-26~12-01 · device 칸)은 지우지 않고 기기마다 따로 묶는다 · 디버깅 페이지 기록 줄에는 지도 칸이 없다."""
        other = "a" * 20
        t = self.now * 1000
        old = [{**event, "source": "map", "device": device, "receivedAt": t}   # 그때 익명 길이 남긴 줄 모양 그대로
               for device, events in ((self.DEVICE, self.events()), (other, self.events()[3:5])) for event in events]
        self.debug.store.append_rides(old, self.now)
        self.debug.record_ride(json.dumps({"events": [{"ride": "m1", "kind": "arrive", "mode": "subway", "t": t, "station": "군자"}]}).encode())
        rides = self.debug.recent()["rides"]
        mine = {ride.get("device"): ride for ride in rides}
        self.assertEqual(set(mine), {self.DEVICE, other, None})
        self.assertEqual((mine[other]["judges"], mine[other]["answers"], mine[other]["gps"]),
                         ([{"t": t + 3000, "state": "boarded", "mode": "subway", "station": "군자"}], [{"t": t + 4000, "answer": "rode"}], 0))
        self.assertEqual(mine[self.DEVICE]["gps"], 1)
        self.assertTrue({"source", "device", "judges", "answers"}.isdisjoint(mine[None]), "디버깅 페이지 기록은 옛 모양 그대로")
        self.assertTrue({"origin", "dest"}.isdisjoint(mine[self.DEVICE]), "origin · dest 없는 옛 기록은 칸 없음")

    def test_recent_shows_origin_dest_and_judge_info(self):
        """관리 화면 제목 「출발 → 도착」 · 판정 줄마다 그때 구간 정보 · 근거 note(2026-12-03) — 처음 나온 origin · dest, judge 는 있는 칸만."""
        t = self.now * 1000
        events = [{"ride": "m2", "kind": "start", "mode": "bus", "t": t, "origin": " 성수역 ", "dest": "강남역" + "가" * 80},
                  {"ride": "m2", "kind": "judge", "mode": "bus", "t": t + 2000, "state": "waiting", "line": "240", "routeName": "240",
                   "routeId": "100100", "station": "성수역 정류장", "vehicle": "서울70사1234", "train": "", "lat": 37.5,
                   "note": "도착 3분 · 걸어서 120초"},
                  {"ride": "m2", "kind": "judge", "mode": "subway", "t": t + 1000, "state": "walking"},
                  {"ride": "m2", "kind": "start", "mode": "bus", "t": t + 3000, "origin": "다른 곳", "dest": "다른 곳"}]
        self.assertEqual(self.request("POST", "/api/me/rides", cookie=self.developer, body={"events": events}).status, 200)
        ride = self.debug.recent()["rides"][0]
        self.assertEqual((ride["origin"], ride["dest"]), ("성수역", "강남역" + "가" * 57), "처음 나온 값 · 60자까지")
        self.assertEqual(ride["judges"], [
            {"t": t + 1000, "state": "walking", "mode": "subway"},
            {"t": t + 2000, "state": "waiting", "mode": "bus", "line": "240", "routeName": "240", "station": "성수역 정류장",
             "vehicle": "서울70사1234", "note": "도착 3분 · 걸어서 120초"}])

    def test_fake_gps_rides_are_saved_with_a_mark(self):
        """가짜 GPS 로 탄 기록(2026-12-03)도 같은 자리에 남기고 fakeGps:true 표시만 — true 만 남기고 다른 값은 버린다."""
        t = self.now * 1000
        events = [{"ride": "f1", "kind": "start", "mode": "subway", "t": t, "fakeGps": True},
                  {"ride": "f1", "kind": "gps", "mode": "subway", "t": t + 1000, "lat": 37.5, "lng": 127.1, "fakeGps": True},
                  {"ride": "r1", "kind": "start", "mode": "subway", "t": t + 2000, "fakeGps": "yes"},
                  {"ride": "r1", "kind": "gps", "mode": "subway", "t": t + 3000, "lat": 37.5, "lng": 127.1, "fakeGps": 1}]
        self.assertEqual(self.request("POST", "/api/me/rides", cookie=self.developer, body={"events": events}).status, 200)
        self.assertEqual([row.get("fakeGps") for row in self.saved()], [True, True, None, None])
        rides = {ride["ride"]: ride for ride in self.debug.recent()["rides"]}
        self.assertIs(rides["f1"]["fakeGps"], True)
        self.assertNotIn("fakeGps", rides["r1"], "실제 탑승은 칸 없음")

    def test_phone_state_is_saved_and_summed_per_ride(self):
        """앱이 실은 폰 상태(2026-12-10) — 배터리 0~1 · 절전 bool · 발열 단계. 이상한 값은 그 칸만 버리고 사건은 남긴다."""
        t = self.now * 1000
        events = [{"ride": "b1", "kind": "gps", "mode": "subway", "t": t + 30000, "lat": 37.5, "lng": 127.1,
                   "battery": 0.7, "lowPower": True, "thermal": "fair"},
                  {"ride": "b1", "kind": "start", "mode": "subway", "t": t, "battery": 0.8234, "lowPower": False, "thermal": "serious"},
                  {"ride": "b1", "kind": "end", "mode": "subway", "t": t + 60000, "battery": 0.65, "thermal": "nominal"},
                  {"ride": "b1", "kind": "gps", "mode": "subway", "t": t + 40000, "lat": 37.5, "lng": 127.1,
                   "battery": 1.5, "lowPower": "yes", "thermal": "hot"},
                  {"ride": "b1", "kind": "gps", "mode": "subway", "t": t + 50000, "lat": 37.5, "lng": 127.1, "battery": True},
                  {"ride": "b1", "kind": "gps", "mode": "subway", "t": t + 55000, "lat": 37.5, "lng": 127.1, "battery": 10 ** 400},
                  {"ride": "w1", "kind": "start", "mode": "subway", "t": t}]
        self.assertEqual(self.request("POST", "/api/me/rides", cookie=self.developer, body={"events": events}).status, 200)
        saved = self.saved()
        self.assertEqual([(row.get("battery"), row.get("lowPower"), row.get("thermal")) for row in saved],
                         [(0.7, True, "fair"), (0.823, False, "serious"), (0.65, None, "nominal"),
                          (None, None, None), (None, None, None), (None, None, None), (None, None, None)])
        rides = {ride["ride"]: ride for ride in self.debug.recent()["rides"]}
        self.assertEqual({k: rides["b1"][k] for k in ("battery", "lowPower", "thermal")},
                         {"battery": {"start": 0.823, "end": 0.65}, "lowPower": True, "thermal": "serious"})
        for name in ("battery", "lowPower", "thermal"):
            self.assertNotIn(name, rides["w1"], "폰 상태가 없는 기록(웹 · 옛 기록)은 칸 없음")

    def test_map_mode_is_saved_and_listed_per_ride(self):
        """그때 켜 둔 지도 모드(2026-12-14) — 웹 모드 id 만 남기고, 관리 요약 탑승에는 처음 쓴 시각 차례로 한 번씩(바꿨으면 여럿)."""
        t = self.now * 1000
        events = [{"ride": "c1", "kind": "gps", "mode": "subway", "t": t + 30000, "lat": 37.5, "lng": 127.1, "mapMode": "basic"},
                  {"ride": "c1", "kind": "start", "mode": "subway", "t": t, "mapMode": "simcity"},
                  {"ride": "c1", "kind": "gps", "mode": "subway", "t": t + 40000, "lat": 37.5, "lng": 127.1, "mapMode": "simcity"},
                  {"ride": "c1", "kind": "gps", "mode": "subway", "t": t + 45000, "lat": 37.5, "lng": 127.1, "mapMode": "nope"},
                  {"ride": "c1", "kind": "end", "mode": "subway", "t": t + 60000, "mapMode": 3},
                  {"ride": "s1", "kind": "start", "mode": "bus", "t": t, "mapMode": "terran"},
                  {"ride": "s1", "kind": "end", "mode": "bus", "t": t + 1000, "mapMode": "terran"},
                  {"ride": "w1", "kind": "start", "mode": "subway", "t": t}]
        self.assertEqual(self.request("POST", "/api/me/rides", cookie=self.developer, body={"events": events}).status, 200)
        self.assertEqual([row.get("mapMode") for row in self.saved()],
                         ["basic", "simcity", "simcity", None, None, "terran", "terran", None], "모르는 값은 그 칸만 버리고 사건은 남긴다")
        rides = {ride["ride"]: ride for ride in self.debug.recent()["rides"]}
        self.assertEqual(rides["c1"]["mapModes"], ["simcity", "basic"])
        self.assertEqual(rides["s1"]["mapModes"], ["terran"])
        self.assertEqual(rides["s1"]["mode"], "bus", "기존 mode(subway · bus) 칸은 그대로")
        self.assertNotIn("mapModes", rides["w1"], "지도 모드가 없는 기록(옛 기록)은 칸 없음")

    def test_only_developers_can_send(self):
        body = {"events": self.events()}
        self.assertEqual(self.request("POST", "/api/me/rides", body=body).status, 401)
        refused = self.request("POST", "/api/me/rides", cookie=self.member, body=body)
        self.assertEqual((refused.status, refused.json["error"]["code"]), (403, "forbidden"))
        self.assertEqual(self.request("POST", "/api/me/rides", cookie=self.developer, body=body, csrf=False).status, 403)
        self.assertEqual(self.request("GET", "/api/me/rides", cookie=self.developer).status, 405)
        self.assertEqual(self.saved(), [])

    def test_bad_rides_are_refused_whole(self):
        for events in ([], [{"ride": "m1", "kind": "answer", "mode": "subway", "t": self.now * 1000, "answer": "maybe"}],
                       [{"ride": "m1", "kind": "judge", "mode": "subway", "t": self.now * 1000}]):
            answer = self.request("POST", "/api/me/rides", cookie=self.developer, body={"events": events})
            self.assertEqual((answer.status, answer.json["error"]["code"]), (400, "bad_request"), events)
        self.assertEqual(self.saved(), [])

    DEVICE = "3f2b6c1e-9a4d-4b7e-8c21-5d6f7a8b9c0d"   # 웹 crypto.randomUUID() 꼴

    def test_device_does_not_open_anonymous_rides(self):
        """익명 기록 길(2026-11-26 C안)은 닫았다(2026-12-01 사용자 결정): device 를 실어 보내도 옛 응답 401 · 403 · 남기지 않는다."""
        body = {"device": self.DEVICE, "events": self.events()}
        refused = self.request("POST", "/api/me/rides", body=body)
        self.assertEqual((refused.status, refused.json["error"]["code"]), (401, "login"))
        refused = self.request("POST", "/api/me/rides", cookie=self.member, body=body)
        self.assertEqual((refused.status, refused.json["error"]["code"]), (403, "forbidden"))
        self.assertEqual(self.saved(), [])

    def test_developer_rides_ignore_device(self):
        """개발자 회원이 device 를 실어 보내도 버린다(기기 칸 없음)."""
        answer = self.request("POST", "/api/me/rides", cookie=self.developer, body={"device": self.DEVICE, "events": self.events()[:1]})
        self.assertEqual(answer.status, 200)
        self.assertTrue(all("device" not in row for row in self.saved()))

    def test_rides_need_member_feature(self):
        """회원 기능(로그인 제공자)이 꺼져 있으면 device 가 있어도 받지 않는다(다른 회원 주소와 같은 404)."""
        off = MemberService(MemberConfig(db_file=self.db, database_url=self.url, public_url="https://syung.test"), providers={},
                            clock=lambda: self.now)
        self.assertFalse(off.enabled)
        server = Server(("127.0.0.1", 0), make_handler(SimpleNamespace(members=off, debug=self.debug), 0))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        target = SimpleNamespace(server=server)
        answer = MemberHttpTest.request(target, "POST", "/api/me/rides", body={"device": self.DEVICE, "events": self.events()})
        self.assertEqual(answer.status, 404)
        self.assertEqual(self.saved(), [])

    def test_admin_designated_developer_works_like_config_one(self):
        """관리 화면에서 지정한 회원(DB 표시)도 설정 회원과 똑같이 developer:true · 타고 가기 기록을 보낸다. 해제하면 막히고 보낸 기록은 남는다."""
        self.assertNotIn("developer", self.request("GET", "/api/me", cookie=self.member).json)
        self.members.store.admin_developer(2, True, self.now, "앱 시험")
        self.assertEqual(self.request("GET", "/api/me", cookie=self.member).json,
                         {"id": 2, "name": "민지", "provider": "kakao", "avatar": None, "developer": True}, "/api/me 모양은 그대로")
        self.assertEqual(self.request("POST", "/api/me/rides", cookie=self.member, body={"events": self.events()}).status, 200)
        sent = len(self.saved())
        self.members.store.admin_developer(2, False, self.now, "시험 끝")
        self.assertNotIn("developer", self.request("GET", "/api/me", cookie=self.member).json)
        self.assertEqual(self.request("POST", "/api/me/rides", cookie=self.member, body={"events": self.events()}).status, 403)
        self.assertEqual(len(self.saved()), sent, "해제해도 보낸 기록은 지우지 않는다(D4)")

    def test_developer_ids_come_from_the_environment(self):
        with mock.patch.dict(os.environ, {"SYUNG_DEVELOPER_IDS": " 7, 12,x,,"}):
            self.assertEqual(MemberConfig.from_env().developer_ids, frozenset({7, 12}))
        with mock.patch.dict(os.environ, {"SYUNG_DEVELOPER_IDS": ""}):
            self.assertEqual(MemberConfig.from_env().developer_ids, frozenset(), "비면 아무도 개발자가 아니다")

if __name__ == "__main__":
    unittest.main()
