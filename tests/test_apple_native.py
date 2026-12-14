"""앱 기본 Apple 로그인(POST /api/auth/apple/native): 시험 때 만든 가짜 RSA 열쇠로 서명한 identityToken 으로
서명 · iss · aud · exp · nonce 검사와 HTTP 흐름(같은 앱 세션 · 웹 Apple 과 같은 회원)을 본다. 바깥 API 는 부르지 않는다."""

import base64
import hashlib
import http.client
import json
import random
import tempfile
import threading
import unittest
import urllib.parse
from pathlib import Path
from types import SimpleNamespace

from server.config import MemberConfig
from server.routes.http import Server, make_handler
from server.services.apple_token import (SHA256_PREFIX, AppleKeys, AppleTokenVerifier, TokenRejected, nonce_hash,
                                         rsa_sha256_ok)
from server.services.members import TRIES, MemberService, apple_name
from server.sources.oauth import ProviderError

import pg_helper

NOW = 1_800_000_000
BUNDLE, SERVICES = "com.novumlab.syung", "com.novumlab.syung.web"
NONCE = "raw-nonce-" + "n" * 30   # 시험용 원래 nonce


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _probable_prime(bits: int, rng: random.Random) -> int:
    while True:
        candidate = rng.getrandbits(bits) | (1 << (bits - 1)) | 1
        if any(candidate % small == 0 for small in (3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37)):
            continue
        odd, twos = candidate - 1, 0
        while odd % 2 == 0:
            odd, twos = odd // 2, twos + 1
        for _ in range(8):
            witness = pow(rng.randrange(2, candidate - 1), odd, candidate)
            if witness in (1, candidate - 1):
                continue
            for _ in range(twos - 1):
                witness = pow(witness, 2, candidate)
                if witness == candidate - 1:
                    break
            else:
                break
        else:
            return candidate


class FakeKey:
    """시험용 RSA 2048 열쇠(고정 씨앗 — 매번 같은 열쇠)."""
    def __init__(self, kid: str, seed: int):
        rng = random.Random(seed)
        self.kid, self.exponent = kid, 65537
        while True:
            first, second = _probable_prime(1024, rng), _probable_prime(1024, rng)
            self.modulus = first * second
            phi = (first - 1) * (second - 1)
            if self.modulus.bit_length() == 2048 and phi % self.exponent:
                self.private = pow(self.exponent, -1, phi)
                return

    def jwk(self):
        size = (self.modulus.bit_length() + 7) // 8
        return {"kty": "RSA", "kid": self.kid, "use": "sig", "alg": "RS256",
                "n": _b64(self.modulus.to_bytes(size, "big")), "e": _b64(self.exponent.to_bytes(3, "big"))}

    def sign(self, message: bytes) -> bytes:
        size = (self.modulus.bit_length() + 7) // 8
        digest = SHA256_PREFIX + hashlib.sha256(message).digest()
        block = b"\x00\x01" + b"\xff" * (size - len(digest) - 3) + b"\x00" + digest
        return pow(int.from_bytes(block, "big"), self.private, self.modulus).to_bytes(size, "big")


KEY = FakeKey("key-1", 7)
OTHER = FakeKey("key-1", 11)   # 같은 kid 인데 다른 열쇠(서명이 틀린 토큰)


def make_token(key=KEY, *, alg="RS256", kid=None, nonce=NONCE, **claims):
    body = {"iss": "https://appleid.apple.com", "aud": BUNDLE, "sub": "001234.apple.sub", "iat": NOW - 10, "exp": NOW + 600,
            "nonce": nonce_hash(nonce) if nonce else None, "nonce_supported": True}
    body.update(claims)
    body = {name: value for name, value in body.items() if value is not None}
    signing = f"{_b64(json.dumps({'alg': alg, 'kid': kid or key.kid}).encode())}.{_b64(json.dumps(body).encode())}"
    return f"{signing}.{_b64(key.sign(signing.encode()))}"


class Fetcher:
    """가짜 Apple 열쇠 주소 — 부른 횟수를 센다. fail 이면 받기 실패."""
    def __init__(self, *keys):
        self.keys, self.calls, self.fail = list(keys), 0, False

    def __call__(self, url):
        self.calls += 1
        if self.fail:
            raise ProviderError("provider unreachable: URLError")
        return {"keys": [key.jwk() for key in self.keys]}


class VerifierTest(unittest.TestCase):
    def setUp(self):
        self.fetch = Fetcher(KEY)
        self.verifier = AppleTokenVerifier((BUNDLE, SERVICES), AppleKeys(self.fetch))

    def rejected(self, token, nonce=NONCE, now=NOW):
        with self.assertRaises(TokenRejected):
            self.verifier.verify(token, nonce, now)

    def test_good_token_gives_claims(self):
        self.assertEqual(self.verifier.verify(make_token(), NONCE, NOW)["sub"], "001234.apple.sub")
        self.assertEqual(self.verifier.verify(make_token(aud=SERVICES), NONCE, NOW)["sub"], "001234.apple.sub", "웹 Services ID 도 받는다")
        self.assertEqual(self.verifier.verify(make_token(aud=["x", BUNDLE]), NONCE, NOW)["sub"], "001234.apple.sub")

    def test_wrong_claims_are_rejected(self):
        self.rejected(make_token(aud="com.someone.else"))
        self.rejected(make_token(iss="https://evil.example"))
        self.rejected(make_token(iss="appleid.apple.com"))
        self.rejected(make_token(exp=NOW - 61))
        self.rejected(make_token(exp=None))
        self.rejected(make_token(sub=""))
        self.rejected(make_token(nonce="other-nonce-" + "x" * 20))
        self.rejected(make_token(), nonce="other-nonce-" + "x" * 20)
        self.rejected(make_token(nonce=None))

    def test_clock_skew_is_sixty_seconds(self):
        self.assertTrue(self.verifier.verify(make_token(exp=NOW - 59), NONCE, NOW))
        self.rejected(make_token(exp=NOW - 60))

    def test_raw_nonce_in_claim_is_not_enough(self):
        # 클레임 nonce 를 해시 없이 원래 값으로 넣은 토큰
        body = {"iss": "https://appleid.apple.com", "aud": BUNDLE, "sub": "s", "exp": NOW + 600, "nonce": NONCE}
        head = _b64(json.dumps({"alg": "RS256", "kid": KEY.kid}).encode())
        part = f"{head}.{_b64(json.dumps(body).encode())}"
        self.rejected(f"{part}.{_b64(KEY.sign(part.encode()))}")

    def test_signature_alg_and_shape(self):
        self.rejected(make_token(OTHER))
        self.rejected(make_token(alg="none"))
        self.rejected(make_token(alg="HS256"))
        token = make_token()
        head, body, signature = token.split(".")
        tampered = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        tampered["sub"] = "someone.else"
        self.rejected(f"{head}.{_b64(json.dumps(tampered).encode())}.{signature}")
        self.rejected(f"{head}.{body}")
        self.rejected(f"{head}.{body}.")
        self.rejected("a.b.c")
        self.rejected(token + "x" * 9000)

    def test_unknown_kid_reloads_at_most_once_a_minute(self):
        self.verifier.verify(make_token(), NONCE, NOW)
        self.assertEqual(self.fetch.calls, 1)
        self.rejected(make_token(kid="new-key"), now=NOW + 30)
        self.assertEqual(self.fetch.calls, 1, "1분 안에는 다시 받지 않는다")
        rotated = FakeKey("new-key", 13)
        self.fetch.keys.append(rotated)
        self.assertTrue(self.verifier.verify(make_token(rotated), NONCE, NOW + 61))
        self.assertEqual(self.fetch.calls, 2)

    def test_keys_unavailable_is_not_a_token_error(self):
        self.fetch.fail = True
        with self.assertRaises(ProviderError):
            self.verifier.verify(make_token(), NONCE, NOW)

    def test_keeps_old_keys_when_reload_fails(self):
        self.verifier.verify(make_token(), NONCE, NOW)
        self.fetch.fail = True
        self.assertTrue(self.verifier.verify(make_token(exp=NOW + 5000), NONCE, NOW + 4000))

    def test_short_keys_are_ignored(self):
        small = SimpleNamespace(jwk=lambda: {"kty": "RSA", "kid": "small", "n": _b64((2**511 + 1).to_bytes(64, "big")), "e": "AQAB"})
        self.fetch.keys = [small]
        with self.assertRaises(ProviderError):
            self.verifier.verify(make_token(kid="small"), NONCE, NOW)

    def test_rsa_check_rejects_out_of_range_signature(self):
        size = 256
        self.assertFalse(rsa_sha256_ok(b"m", KEY.modulus.to_bytes(size, "big"), KEY.modulus, KEY.exponent))
        self.assertFalse(rsa_sha256_ok(b"m", b"\x00" * 255, KEY.modulus, KEY.exponent))
        self.assertTrue(rsa_sha256_ok(b"m", KEY.sign(b"m"), KEY.modulus, KEY.exponent))

    def test_apple_name(self):
        self.assertEqual(apple_name({"givenName": "민지", "familyName": "김"}), "김민지")
        self.assertEqual(apple_name({"givenName": "Minji", "familyName": "Kim"}), "Minji Kim")
        self.assertEqual(apple_name({"givenName": " 민지 "}), "민지")
        self.assertEqual(apple_name(None), "Apple 사용자")
        self.assertEqual(apple_name({"givenName": 3}), "Apple 사용자")
        self.assertEqual(apple_name({"givenName": "\u200b\u0007"}), "Apple 사용자", "보이지 않는 글자만이면 기본 이름")
        self.assertEqual(apple_name({"givenName": "민\u200b지", "familyName": "김"}), "민지 김", "보이지 않는 글자는 빠진다")
        self.assertEqual(apple_name({"givenName": "Alexandria", "familyName": "Montgomery"}), "Alexandria M")


class FakeWebApple:
    """웹 Apple 콜백 대신 — 인가 코드 'who:<sub>' 를 그 사람으로."""
    name = "apple"

    def authorize_url(self, state, redirect_uri):
        return f"https://provider.test/authorize?state={state}"

    def identify(self, code, redirect_uri):
        return code.split(":")[1], "Apple 사용자"


class AppleServer(unittest.TestCase):
    """임시 DB + 가짜 웹 Apple + 가짜 열쇠로 HTTP 서버를 띄운다. apple=False 면 앱 기본 Apple 이 꺼진 서버,
    web_apple=False 면 웹 Apple(APPLE_CLIENT_ID)이 없는 서버(운영 2026-11-30 꼴 — 브라우저 로그인 목록이 빈다)."""
    apple = True
    web_apple = True

    def setUp(self):
        apple = self.apple
        web: dict[str, FakeWebApple] = {"apple": FakeWebApple()} if self.web_apple else {}
        folder = tempfile.TemporaryDirectory(prefix="syung-apple-native-test-")
        self.addCleanup(folder.cleanup)
        self.now = NOW
        self.fetch = Fetcher(KEY)
        verifier = AppleTokenVerifier((BUNDLE, SERVICES), AppleKeys(self.fetch)) if apple else None
        self.members = MemberService(MemberConfig(db_file=Path(folder.name) / "members.sqlite3", database_url=pg_helper.fresh_url(self),
                                                  public_url="https://syung.test"),
                                     providers=web, clock=lambda: self.now, apple_native=verifier)
        self.server = Server(("127.0.0.1", 0), make_handler(SimpleNamespace(members=self.members), 0))
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def request(self, method, path, *, body=None, csrf=True, token=None, cookie=None, forwarded="192.0.2.1"):
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=5)
        headers = {"X-Forwarded-For": forwarded, "User-Agent": "syung/1 CFNetwork/1568 Darwin/24.0.0"}
        if csrf:
            headers["X-Requested-With"] = "syung"
        if token:
            headers["Authorization"] = f"Bearer {token}"
        if cookie:
            headers["Cookie"] = cookie
        data = None
        if body is not None:
            data = body if isinstance(body, bytes) else json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        connection.request(method, path, body=data, headers=headers)
        response = connection.getresponse()
        raw = response.read()
        result = SimpleNamespace(status=response.status, headers=response.headers,
                                 json=json.loads(raw) if raw and response.headers.get("Content-Type", "").startswith("application/json") else None)
        connection.close()
        return result

    def native(self, token=None, nonce=NONCE, **extra):
        return self.request("POST", "/api/auth/apple/native", body={"identityToken": token or make_token(nonce=nonce), "nonce": nonce, **extra})


class AppleNativeHttpTest(AppleServer):

    def test_gives_the_same_app_session_shape(self):
        result = self.native(fullName={"givenName": "민지", "familyName": "김"}, authorizationCode="c", email="a@b.test")
        self.assertEqual(result.status, 200, result.json)
        self.assertEqual(set(result.json), {"token", "expiresAt", "new", "me"})
        self.assertTrue(result.json["new"])
        self.assertEqual(result.json["expiresAt"], NOW + 30 * 24 * 3600)
        self.assertEqual(result.json["me"]["provider"], "apple")
        self.assertEqual(result.json["me"]["name"], "김민지")
        me = self.request("GET", "/api/me", token=result.json["token"])
        self.assertEqual(me.status, 200)
        with pg_helper.connect(self.members.store.url) as conn:
            self.assertEqual(conn.execute("SELECT device FROM sessions").fetchall(), [("",)], "앱 세션 하나 · 기기 종류는 남기지 않는다")
            dump = json.dumps([list(row) for table in ("users", "identities", "sessions")
                               for row in conn.execute(f"SELECT * FROM {table}").fetchall()], ensure_ascii=False)
        self.assertNotIn("a@b.test", dump, "이메일은 저장하지 않는다")
        self.assertNotIn("CFNetwork", dump, "기기 정보도 저장하지 않는다")

    def test_same_sub_as_web_apple_is_the_same_member(self):
        start = self.request("GET", "/api/auth/apple/start")
        state_cookie = start.headers["Set-Cookie"].split(";")[0]
        state = urllib.parse.parse_qs(urllib.parse.urlsplit(start.headers["Location"]).query)["state"][0]
        done = self.request("GET", f"/api/auth/apple/callback?code=who:001234.apple.sub&state={state}", cookie=state_cookie)
        self.assertEqual(done.headers["Location"], "/#login=new")
        web_cookie = next(c for c in done.headers.get_all("Set-Cookie") if c.startswith("syung_session=")).split(";")[0]
        web_me = self.request("GET", "/api/me", cookie=web_cookie).json
        result = self.native(fullName={"givenName": "새 이름"})
        self.assertEqual(result.status, 200, result.json)
        self.assertFalse(result.json["new"])
        self.assertEqual(result.json["me"]["id"], web_me["id"])
        self.assertEqual(result.json["me"]["name"], "Apple 사용자", "이름은 처음 가입할 때만")

    def test_bad_tokens_are_one_error(self):
        for token, nonce in ((make_token(aud="com.other"), NONCE), (make_token(iss="https://x"), NONCE),
                             (make_token(exp=NOW - 120), NONCE), (make_token(), "wrong-nonce-" + "w" * 20),
                             (make_token(OTHER), NONCE), ("not-a-token", NONCE), (make_token(nonce="short"), "short")):
            result = self.native(token, nonce)
            self.assertEqual((result.status, result.json["error"]["code"]), (400, "invalid_token"), token[:20])

    def test_same_nonce_only_once(self):
        token = make_token()
        self.assertEqual(self.native(token).status, 200)
        again = self.native(token)
        self.assertEqual((again.status, again.json["error"]["code"]), (400, "invalid_token"))

    def test_body_and_header_checks(self):
        self.assertEqual(self.request("POST", "/api/auth/apple/native", body={"identityToken": make_token(), "nonce": NONCE},
                                      csrf=False).status, 403)
        for body in ({"identityToken": 1, "nonce": NONCE}, {"identityToken": make_token()}, [], {"identityToken": "a", "nonce": NONCE,
                                                                                                  "fullName": "김민지"}):
            result = self.request("POST", "/api/auth/apple/native", body=body)
            self.assertEqual((result.status, result.json["error"]["code"]), (400, "bad_request"), body)
        self.assertEqual(self.request("POST", "/api/auth/apple/native", body=b"{x").json["error"]["code"], "bad_request")
        self.assertEqual(self.request("POST", "/api/auth/apple/native", body=b" " * 20000).status, 413)
        self.assertEqual(self.request("GET", "/api/auth/apple/native").status, 404)

    def test_keys_unavailable_is_503(self):
        self.fetch.fail = True
        result = self.native()
        self.assertEqual((result.status, result.json["error"]["code"]), (503, "unavailable"))

    def test_tries_are_limited(self):
        for _ in range(TRIES):
            self.native(make_token(aud="com.other"))
        result = self.native()
        self.assertEqual((result.status, result.json["error"]["code"]), (429, "limit"))


class AppleNativeOffTest(AppleServer):
    """번들 id 설정이 없으면(APPLE_APP_BUNDLE_IDS 없음) 그 주소는 404 — 다른 로그인은 그대로."""
    apple = False

    def test_off_is_404(self):
        result = self.native()
        self.assertEqual((result.status, result.json["error"]["code"]), (404, "not_found"))
        listed = self.request("GET", "/api/auth/providers").json
        self.assertEqual((listed["providers"], listed["native"]), (["apple"], []))


class AppleNativeOnlyTest(AppleServer):
    """웹 Apple 없이 번들 id 만 있으면 — 웹이 그리는 providers 에는 없고 native 에만 apple(앱만 단추를 낸다).
    다른 브라우저 로그인이 하나도 없어도 앱 기본 Apple 로 받은 세션으로 회원 주소를 쓴다."""
    web_apple = False

    def test_listed_as_native_only(self):
        listed = self.request("GET", "/api/auth/providers").json
        self.assertEqual((listed["providers"], listed["native"], listed["me"]), ([], ["apple"], None))
        self.assertEqual(self.request("GET", "/api/auth/apple/start").status, 404, "웹 Apple 시작은 그대로 없는 제공자")

    def test_native_login_works_without_web_providers(self):
        result = self.native()
        self.assertEqual(result.status, 200, result.json)
        self.assertEqual(self.request("GET", "/api/me", token=result.json["token"]).status, 200)
        self.assertEqual(self.request("GET", "/api/auth/providers", token=result.json["token"]).json["me"]["provider"], "apple")


class ConfigTest(unittest.TestCase):
    def test_bundle_ids_turn_native_apple_on(self):
        with tempfile.TemporaryDirectory() as folder:
            db = Path(folder) / "m.sqlite3"
            off = MemberService(MemberConfig(db_file=db), providers={})
            self.assertIsNone(off.apple_native)
            on = MemberService(MemberConfig(db_file=db, apple_app_ids=(BUNDLE,), apple_client_id=SERVICES), providers={})
            self.assertEqual(on.apple_native.audiences, {BUNDLE, SERVICES})


if __name__ == "__main__":
    unittest.main()
