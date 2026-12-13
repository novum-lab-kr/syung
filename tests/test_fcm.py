"""FCM HTTP v1 보내기(server/sources/fcm.py): 열쇠 읽기 · RS256 서명 · 접근 토큰 받기 · data 메시지 · 거절 까닭.

바깥(구글)은 부르지 않는다 — post 를 가짜로 넣는다. 시험 열쇠는 고정 씨앗으로 여기서 만든다(파일 · 진짜 열쇠 없음).
"""
from __future__ import annotations

import base64
import json
import random
import unittest
import urllib.parse
from typing import Any

from server.services.apple_token import rsa_sha256_ok
from server.sources import fcm

FCM_TOKEN = "fcm-Token_1:" + "x" * 40


def _prime(rng: random.Random, bits: int) -> int:
    """시험용 소수(밀러-라빈 · 고정 씨앗)."""
    while True:
        candidate = rng.getrandbits(bits) | (1 << (bits - 1)) | 1
        if all(candidate % small for small in (3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37)) and _probably_prime(candidate, rng):
            return candidate


def _probably_prime(number: int, rng: random.Random) -> bool:
    odd, twos = number - 1, 0
    while odd % 2 == 0:
        odd, twos = odd // 2, twos + 1
    for _ in range(20):
        value = pow(rng.randrange(2, number - 1), odd, number)
        if value in (1, number - 1):
            continue
        for _ in range(twos - 1):
            value = pow(value, 2, number)
            if value == number - 1:
                break
        else:
            return False
    return True


def _der(tag: int, content: bytes) -> bytes:
    size = len(content)
    if size < 0x80:
        return bytes([tag, size]) + content
    length = size.to_bytes((size.bit_length() + 7) // 8, "big")
    return bytes([tag, 0x80 | len(length)]) + length + content


def _integer(number: int) -> bytes:
    return _der(0x02, number.to_bytes(number.bit_length() // 8 + 1, "big"))


def make_key(bits: int = 2048, seed: int = 7) -> tuple[str, int, int]:
    """PKCS#8 PEM 글 · n · e."""
    rng = random.Random(seed)
    exponent = 65537
    while True:
        first, second = _prime(rng, bits // 2), _prime(rng, bits // 2)
        phi = (first - 1) * (second - 1)
        modulus = first * second
        if first != second and phi % exponent and modulus.bit_length() == bits:
            break
    secret = pow(exponent, -1, phi)
    inner = _der(0x30, b"".join(_integer(value) for value in (0, modulus, exponent, secret, first, second,
                                                              secret % (first - 1), secret % (second - 1), pow(second, -1, first))))
    der = _der(0x30, _integer(0) + _der(0x30, fcm.RSA_ALGORITHM) + _der(0x04, inner))
    body = base64.b64encode(der).decode("ascii")
    lines = "\n".join(body[at:at + 64] for at in range(0, len(body), 64))
    return f"-----BEGIN {fcm.PEM_LABEL}-----\n{lines}\n-----END {fcm.PEM_LABEL}-----\n", modulus, exponent


PEM, MODULUS, EXPONENT = make_key()


def account_text(**more: Any) -> str:
    return json.dumps({"type": "service_account", "project_id": "syung-test", "client_email": "push@syung-test.iam.gserviceaccount.com",
                       "private_key": PEM, "token_uri": "https://evil.example/token", **more})


def _part(text: str) -> dict[str, Any]:
    return json.loads(base64.urlsafe_b64decode(text + "=" * (-len(text) % 4)))


class FakeGoogle:
    """토큰 교환 · FCM 보내기 가짜. answers: FCM 에 돌려줄 (상태, 몸통) 차례."""

    def __init__(self, answers: list[tuple[int, bytes]] | None = None) -> None:
        self.calls: list[tuple[str, bytes, dict[str, str]]] = []
        self.answers = answers or []
        self.issued = 0

    def __call__(self, url: str, body: bytes, headers: dict[str, str], timeout: float) -> tuple[int, bytes]:
        self.calls.append((url, body, headers))
        if url == fcm.TOKEN_URL:
            self.issued += 1
            return 200, json.dumps({"access_token": f"access-{self.issued}", "expires_in": 3599, "token_type": "Bearer"}).encode()
        return self.answers.pop(0) if self.answers else (200, b'{"name":"projects/syung-test/messages/1"}')

    def sends(self) -> list[tuple[str, bytes, dict[str, str]]]:
        return [call for call in self.calls if call[0] != fcm.TOKEN_URL]


def error_body(status: str, code: str | None = None) -> bytes:
    details = [{"@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", "errorCode": code}] if code else []
    return json.dumps({"error": {"code": 400, "message": "x", "status": status, "details": details}}).encode()


class KeyTest(unittest.TestCase):
    def test_sign_verifies(self):
        key = fcm.load_rsa_key(PEM)
        self.assertEqual((key.modulus, key.exponent), (MODULUS, EXPONENT))
        signature = fcm.rs256_sign(b"hello", key)
        self.assertTrue(rsa_sha256_ok(b"hello", signature, MODULUS, EXPONENT))
        self.assertFalse(rsa_sha256_ok(b"hellp", signature, MODULUS, EXPONENT))
        self.assertNotIn(str(key.secret), repr(fcm.load_service_account(account_text())))   # 개인 지수는 repr 에 없다(보안 검토 p2et 낮음 2)

    def test_bad_keys(self):
        small, _, _ = make_key(1024, seed=3)
        lines = PEM.splitlines()
        broken = "\n".join(lines[:5] + lines[-1:])   # 몸통이 잘렸다(DER 길이가 안 맞는다)
        for bad in ("", "not a key", small, PEM.replace(fcm.PEM_LABEL, "RSA " + fcm.PEM_LABEL), broken):
            with self.subTest(bad=bad[:30]), self.assertRaises(fcm.FcmError):
                fcm.load_rsa_key(bad)

    def test_service_account_shape(self):
        account = fcm.load_service_account(account_text())
        self.assertEqual((account.project_id, account.client_email), ("syung-test", "push@syung-test.iam.gserviceaccount.com"))
        for bad in ("{", "[]", account_text(project_id="Bad/Id"), account_text(client_email=None), account_text(private_key=1)):
            with self.subTest(bad=bad[:40]), self.assertRaises(fcm.FcmError) as raised:
                fcm.load_service_account(bad)
            self.assertNotIn("BEGIN", str(raised.exception))   # 열쇠를 싣지 않는다


class TokenTest(unittest.TestCase):
    def test_assertion_and_cache(self):
        google, now = FakeGoogle(), [1_800_000_000.0]
        token = fcm.AccessToken(fcm.load_service_account(account_text()), google, lambda: now[0])
        self.assertEqual(token.bearer(), "access-1")
        url, body, _ = google.calls[0]
        self.assertEqual(url, fcm.TOKEN_URL)   # 서비스 계정 JSON 의 token_uri 는 쓰지 않는다
        form = urllib.parse.parse_qs(body.decode())
        self.assertEqual(form["grant_type"], [fcm.GRANT_TYPE])
        header, claims, signature = form["assertion"][0].split(".")
        self.assertEqual(_part(header), {"alg": "RS256", "typ": "JWT"})
        self.assertEqual(_part(claims), {"iss": "push@syung-test.iam.gserviceaccount.com", "scope": fcm.SCOPE, "aud": fcm.TOKEN_URL,
                                         "iat": 1_800_000_000, "exp": 1_800_003_600})
        raw = base64.urlsafe_b64decode(signature + "=" * (-len(signature) % 4))
        self.assertTrue(rsa_sha256_ok(f"{header}.{claims}".encode(), raw, MODULUS, EXPONENT))
        now[0] += 3599 - fcm.TOKEN_MARGIN - 1
        self.assertEqual(token.bearer(), "access-1")   # 만료 5분 전까지 그대로
        now[0] += 1
        self.assertEqual(token.bearer(), "access-2")

    def test_bad_exchange(self):
        for answer in ((400, b'{"error":"invalid_grant"}'), (200, b"{"), (200, b'{"access_token":"a","expires_in":0}'),
                       (200, b'{"access_token":"a","expires_in":true}')):
            with self.subTest(answer=answer):
                token = fcm.AccessToken(fcm.load_service_account(account_text()), lambda *args, reply=answer: reply)
                with self.assertRaises(fcm.FcmError):
                    token.bearer()


class SendTest(unittest.TestCase):
    def client(self, google: FakeGoogle, now: list[float] | None = None) -> fcm.FcmClient:
        clock = now or [1_800_000_000.0]
        return fcm.FcmClient(account_text(), google, lambda: clock[0])

    def test_data_message(self):
        google = FakeGoogle()
        data = {"type": "stop-alarm", "activityId": "abc", "alarm": "1:3", "title": "다음 역 교대에서 내려요!", "body": "회사", "sentAt": "1"}
        result = self.client(google).send_data(FCM_TOKEN, data, 120, "abc")
        self.assertEqual((result.ok, result.gone), (True, False))
        url, body, headers = google.sends()[0]
        self.assertEqual(url, "https://fcm.googleapis.com/v1/projects/syung-test/messages:send")
        self.assertEqual(headers["Authorization"], "Bearer access-1")
        self.assertEqual(json.loads(body), {"message": {"token": FCM_TOKEN, "data": data,
                                                        "android": {"priority": "HIGH", "ttl": "120s", "collapse_key": "abc"}}})
        self.assertNotIn("notification", json.loads(body)["message"])   # 앱이 받아 알람으로 울린다

    def test_gone_reasons(self):
        cases = [(404, error_body("NOT_FOUND", "UNREGISTERED"), "UNREGISTERED", True),
                 (400, error_body("INVALID_ARGUMENT"), "INVALID_ARGUMENT", True),
                 (403, error_body("PERMISSION_DENIED", "SENDER_ID_MISMATCH"), "SENDER_ID_MISMATCH", True),
                 (429, error_body("RESOURCE_EXHAUSTED", "QUOTA_EXCEEDED"), "QUOTA_EXCEEDED", False),
                 (503, error_body("UNAVAILABLE", "UNAVAILABLE"), "UNAVAILABLE", False),
                 (500, b"<html>", "", False)]
        for status, answer, reason, gone in cases:
            with self.subTest(reason=reason):
                result = self.client(FakeGoogle([(status, answer)])).send_data(FCM_TOKEN, {"type": "stop-alarm"}, 120, "abc")
                self.assertEqual((result.status, result.reason, result.ok, result.gone), (status, reason, False, gone))

    def test_401_renews_once(self):
        google = FakeGoogle([(401, error_body("UNAUTHENTICATED")), (200, b"{}")])
        result = self.client(google).send_data(FCM_TOKEN, {"type": "stop-alarm"}, 120, "abc")
        self.assertTrue(result.ok)
        self.assertEqual([headers["Authorization"] for _, _, headers in google.sends()], ["Bearer access-1", "Bearer access-2"])
        google = FakeGoogle([(401, b""), (401, b"")])
        result = self.client(google).send_data(FCM_TOKEN, {"type": "stop-alarm"}, 120, "abc")
        self.assertEqual((result.status, len(google.sends())), (401, 2))   # 두 번째 401 은 그대로 실패(다음 차례에)

    def test_unreachable_and_auth(self):
        def down(url: str, body: bytes, headers: dict[str, str], timeout: float) -> tuple[int, bytes]:
            raise OSError("down")
        self.assertEqual(fcm.FcmClient(account_text(), down).send_data(FCM_TOKEN, {}, 120, "abc"), fcm.FcmResult(0, "auth"))
        google = FakeGoogle()
        client = self.client(google)
        client.send_data(FCM_TOKEN, {}, 120, "abc")   # 토큰은 받아 둔다
        client._post = down   # pyright: ignore[reportPrivateUsage]
        self.assertEqual(client.send_data(FCM_TOKEN, {}, 120, "abc"), fcm.FcmResult(0, "unreachable"))

    def test_bad_token_and_size(self):
        client = self.client(FakeGoogle())
        for bad in ("", "short", "x" * 40 + " y", "x" * 1025):
            with self.subTest(bad=bad[:20]), self.assertRaises(fcm.FcmError):
                client.send_data(bad, {}, 120, "abc")
        with self.assertRaises(fcm.FcmError):
            client.send_data(FCM_TOKEN, {"title": "가" * 1400}, 120, "abc")   # 4000 바이트 넘음


if __name__ == "__main__":
    unittest.main()
