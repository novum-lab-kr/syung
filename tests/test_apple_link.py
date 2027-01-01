"""탈퇴 때 Apple 로그인 연결 끊기(services/apple_link.py): 코드 교환 · 토큰 보관 · 폐기와 실패해도 로그인 · 탈퇴가 되는지.
Apple 주소는 가짜로 바꿔 부른다(바깥 API 는 부르지 않는다)."""

import base64
import contextlib
import hashlib
import http.client
import io
import json
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

from server.config import MemberConfig
from server.services.admin import AdminService
from server.services.apple_link import REVOKE_URL, TOKEN_URL, AppleLink, apple_link_from_config
from server.sources import oauth
from server.sources.apns import CURVE_G, CURVE_N, ApnsError, point_add, point_mul
from server.sources.oauth import ProviderError

import pg_helper
from test_apns import RFC_PUBLIC, RFC_SECRET, _p8
from test_apple_native import BUNDLE, NOW, SERVICES, AppleServer, _b64, make_token

KEY_ID, TEAM_ID = "ABC123DEFG", "DEF123GHIJ"
SUB = "001234.apple.sub"   # make_token 의 기본 sub


def _decode(part):
    return base64.urlsafe_b64decode(part + "=" * (-len(part) % 4))


def _verified(message, signature):
    """공개 키로 ES256 서명 확인(FIPS 186-4)."""
    r_value, s_value = int.from_bytes(signature[:32], "big"), int.from_bytes(signature[32:], "big")
    inverse = pow(s_value, -1, CURVE_N)
    digest = int.from_bytes(hashlib.sha256(message).digest(), "big")
    point = point_add(point_mul(digest * inverse % CURVE_N, CURVE_G), point_mul(r_value * inverse % CURVE_N, RFC_PUBLIC))
    return point is not None and point[0] % CURVE_N == r_value


class FakeApple:
    """가짜 /auth/token · /auth/revoke — 받은 폼을 모아 둔다. fail 에 주소를 넣으면 그 주소가 실패한다."""
    def __init__(self):
        self.calls, self.fail, self.sub, self.refresh = [], set(), SUB, "refresh-1"

    def post(self, url, fields):
        self.calls.append((url, fields))
        if url in self.fail:
            raise ProviderError("provider http 400")
        claims = {"iss": "https://appleid.apple.com", "aud": fields["client_id"], "sub": self.sub, "exp": NOW + 600}
        return {"access_token": "access-1", "refresh_token": self.refresh,
                "id_token": f"{_b64(b'{}')}.{_b64(json.dumps(claims).encode())}.x"}

    def post_empty(self, url, fields):
        self.calls.append((url, fields))
        if url in self.fail:
            raise ProviderError("provider http 503")

    def of(self, url):
        return [fields for called, fields in self.calls if called == url]


class LinkServer(AppleServer):
    def setUp(self):
        super().setUp()
        self.fake = FakeApple()
        self.members.config.apple_app_ids = (BUNDLE,)
        self.members.apple_link = AppleLink(_p8(RFC_SECRET), KEY_ID, TEAM_ID, clock=lambda: self.now,
                                            post=self.fake.post, post_empty=self.fake.post_empty)
        self.out = io.StringIO()
        held = contextlib.redirect_stdout(self.out)
        held.__enter__()
        self.addCleanup(held.__exit__, None, None, None)

    def saved(self):
        with pg_helper.connect(self.members.store.url) as conn:
            return conn.execute("SELECT user_id, client_id, refresh_token FROM apple_tokens").fetchall()

    def users(self):
        with pg_helper.connect(self.members.store.url) as conn:
            return conn.execute("SELECT count(*) FROM users").fetchone()[0]

    def login(self, index=1, **extra):
        nonce = f"nonce-{index}-" + "n" * 30
        result = self.native(make_token(nonce=nonce), nonce, **extra)
        self.assertEqual(result.status, 200, result.json)
        return result

    def withdraw(self, login):
        self.assertEqual(self.request("DELETE", "/api/me", token=login.json["token"]).status, 204)
        self.assertEqual((self.users(), self.saved()), (0, []), "회원과 토큰이 같이 지워진다")


class WithdrawTest(LinkServer):
    def test_code_is_exchanged_and_revoked_on_withdrawal(self):
        login = self.login(authorizationCode="code-1")
        self.assertEqual(set(login.json), {"token", "expiresAt", "new", "me"}, "응답 모양은 그대로")
        [sent] = self.fake.of(TOKEN_URL)
        self.assertEqual({key: value for key, value in sent.items() if key != "client_secret"},
                         {"client_id": BUNDLE, "code": "code-1", "grant_type": "authorization_code"}, "redirect_uri 는 보내지 않는다")
        self.assertEqual(self.saved(), [(login.json["me"]["id"], BUNDLE, "refresh-1")])
        self.withdraw(login)
        [sent] = self.fake.of(REVOKE_URL)
        self.assertEqual({key: value for key, value in sent.items() if key != "client_secret"},
                         {"client_id": BUNDLE, "token": "refresh-1", "token_type_hint": "refresh_token"})
        self.assertNotIn("refresh-1", self.out.getvalue())
        self.assertNotIn("code-1", self.out.getvalue())

    def test_old_app_without_code(self):
        login = self.login()
        self.login(2, authorizationCode=None)
        self.assertEqual((self.fake.calls, self.saved()), ([], []))
        self.withdraw(login)
        self.assertEqual(self.fake.calls, [])
        self.assertIn("no saved token", self.out.getvalue())

    def test_later_login_replaces_or_keeps_the_token(self):
        login = self.login(authorizationCode="code-1")
        self.fake.refresh = "refresh-2"
        self.login(2, authorizationCode="code-2")
        self.assertEqual(self.saved(), [(login.json["me"]["id"], BUNDLE, "refresh-2")])
        self.login(3)
        self.assertEqual(self.saved()[0][2], "refresh-2", "코드 없는 로그인은 있던 토큰을 지우지 않는다")

    def test_exchange_failure_does_not_block_login(self):
        self.fake.fail.add(TOKEN_URL)
        self.login(authorizationCode="code-1")
        self.assertEqual(self.saved(), [])
        self.assertIn("code exchange failed: provider http 400", self.out.getvalue())

    def test_code_of_another_user_is_not_kept(self):
        self.fake.sub = "009999.other"
        self.login(authorizationCode="code-1")
        self.assertEqual(self.saved(), [])

    def test_revoke_failure_does_not_block_withdrawal(self):
        login = self.login(authorizationCode="code-1")
        self.fake.fail.add(REVOKE_URL)
        self.withdraw(login)
        self.assertIn("revoke failed: provider http 503", self.out.getvalue())
        self.assertNotIn("refresh-1", self.out.getvalue())

    def test_not_configured_keeps_the_old_behaviour(self):
        self.members.apple_link = None
        login = self.login(authorizationCode="code-1")
        self.assertEqual(self.saved(), [])
        self.withdraw(login)

    def test_bad_code_shape(self):
        self.members.store.schema_version()   # 거절한 요청은 DB 를 열지 않는다 — 셀 표를 먼저 만든다
        for bad in (3, ["c"], "c" * 2049, "코드", "\ud800"):   # 짝 없는 서로게이트는 폼으로 못 바꿔 500 이 났다
            with self.subTest(bad=ascii(bad)[:10]):
                result = self.native(authorizationCode=bad)
                self.assertEqual((result.status, result.json["error"]["code"]), (400, "bad_request"))
        self.assertEqual(self.users(), 0, "거절하면 회원도 만들지 않는다")
        self.login(authorizationCode="")
        self.assertEqual(self.fake.calls, [])

    def test_web_audience_is_not_exchanged(self):
        # 웹 Services ID 의 코드는 redirect_uri 가 있어야 바뀐다 — 앱 번들 id 로 받은 것만
        self.assertEqual(self.native(make_token(aud=SERVICES), authorizationCode="c").status, 200)
        self.assertEqual(self.fake.calls, [])

    def test_admin_withdrawal_revokes_too(self):
        login = self.login(authorizationCode="code-1")
        admin = AdminService(self.members.store, apple_link=self.members.apple_link, clock=lambda: self.now)
        number = login.json["me"]["id"]
        self.assertNotIn("refresh-1", json.dumps(admin.store.admin_member(number, NOW), default=str), "관리 화면에 토큰을 싣지 않는다")
        counts = admin.delete(number, {"reason": "본인 요청", "confirm": str(number)})
        self.assertEqual(set(counts), {"identities", "sessions", "tickets", "photo", "bugReports"}, "응답 모양은 그대로")
        self.assertEqual([sent["token"] for sent in self.fake.of(REVOKE_URL)], ["refresh-1"])

    def test_other_providers_do_not_touch_apple(self):
        user, _ = self.members.store.find_or_create_user("kakao", "42", "카카오 사용자", NOW)
        self.members.delete(user)
        self.assertEqual((self.fake.calls, self.out.getvalue()), ([], ""))

    def test_token_of_a_gone_member_is_not_saved(self):
        self.members.store.set_apple_token(999, BUNDLE, "refresh-1", NOW)
        self.assertEqual(self.saved(), [])


class ClientSecretTest(unittest.TestCase):
    def test_signed_jwt(self):
        link = AppleLink(_p8(RFC_SECRET), KEY_ID, TEAM_ID, clock=lambda: NOW)
        head, body, signature = link.client_secret(BUNDLE).split(".")
        self.assertEqual(json.loads(_decode(head)), {"alg": "ES256", "kid": KEY_ID})
        self.assertEqual(json.loads(_decode(body)), {"iss": TEAM_ID, "iat": NOW, "exp": NOW + 300,
                                                     "aud": "https://appleid.apple.com", "sub": BUNDLE})
        self.assertTrue(_verified(f"{head}.{body}".encode(), _decode(signature)))

    def test_config(self):
        with tempfile.TemporaryDirectory() as folder:
            key = Path(folder) / "key.p8"
            key.write_text(_p8(RFC_SECRET), encoding="ascii")
            values = {"APPLE_SIGNIN_KEY_FILE": str(key), "APPLE_SIGNIN_KEY_ID": KEY_ID, "APPLE_TEAM_ID": TEAM_ID}
            with mock.patch.dict("os.environ", values):
                config = MemberConfig.from_env()
            self.assertIsNotNone(apple_link_from_config(config))
            self.assertNotIn("PRIVATE", repr(config))
            for name in values:
                with self.subTest(missing=name), mock.patch.dict("os.environ", {**values, name: ""}):
                    self.assertIsNone(apple_link_from_config(MemberConfig.from_env()))
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertIsNone(apple_link_from_config(MemberConfig(apple_signin_key_pem="x", apple_signin_key_id=KEY_ID, apple_team_id=TEAM_ID)))
        self.assertIn("apple link: off", out.getvalue())
        with self.assertRaises(ApnsError):
            AppleLink(_p8(RFC_SECRET), "short", TEAM_ID)


class EmptyAnswerTest(unittest.TestCase):
    """/auth/revoke 는 200 에 본문이 없다 — JSON 으로 읽지 않는다."""
    def test_empty_body_is_success_and_errors_carry_only_the_status(self):
        with mock.patch.object(oauth.urllib.request, "urlopen", return_value=contextlib.closing(io.BytesIO(b""))) as opened:
            oauth.post_form_empty(REVOKE_URL, {"token": "t", "empty": ""})
        self.assertEqual((opened.call_args.args[0].get_method(), opened.call_args.args[0].data), ("POST", b"token=t"))
        refused = urllib.error.HTTPError(REVOKE_URL, 400, "secret text", {}, io.BytesIO(b'{"error":"invalid_client"}'))
        with mock.patch.object(oauth.urllib.request, "urlopen", side_effect=refused), self.assertRaises(ProviderError) as failed:
            oauth.post_form_empty(REVOKE_URL, {"token": "t"})
        self.assertEqual(str(failed.exception), "provider http 400")
        for broken in (http.client.BadStatusLine("x"), http.client.IncompleteRead(b""), TimeoutError()):
            with self.subTest(broken=type(broken).__name__), mock.patch.object(oauth.urllib.request, "urlopen", side_effect=broken), \
                    self.assertRaises(ProviderError):   # 다른 오류로 새면 탈퇴 · 로그인이 500 이 된다
                oauth.post_form_empty(REVOKE_URL, {"token": "t"})


if __name__ == "__main__":
    unittest.main()
