"""APNs 보내기(server/sources/apns.py): P-256 서명 · .p8 읽기 · 공급자 토큰 · HPACK · HTTP/2 흐름.
바깥 APNs 는 부르지 않는다 — 연결은 미리 적어 둔 서버 틀을 돌려주는 가짜 소켓이다. openssl 이 있으면 서명을 openssl 로도 확인한다."""

import base64
import hashlib
import json
import os
import shutil
import struct
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from server.config import ApnsConfig
from server.sources.apns import (CURVE_G, CURVE_N, END_HEADERS, END_STREAM, PEM_LABEL, PREFACE, ApnsClient, ApnsError,
                                 ProviderToken, encode_request_headers, es256_sign, frame, hpack_int, huffman_digits,
                                 load_p8, point_add, point_mul, response_status)

# RFC 6979 A.2.5 의 P-256 열쇠(시험용 공개 값)
RFC_SECRET = 0xC9AFA9D845BA75166B5C215767B1D6934E50C3DB36E89B127B8A622B120F6721
RFC_PUBLIC = (0x60FED4BA255A9D31C961EB74C6356D68C049B8923B61FA6CE669622E60F29FB6,
              0x7903FE1008B8BC99A41AE9E95628BC64F2F1B20C2D7E9F5177A3C294D4462299)
DEVICE = "ab" * 40
NOW = 1_800_000_000.0


def _p8(secret: int) -> str:
    """비밀 수 → Apple .p8 과 같은 꼴의 PKCS#8 PEM(공개 키 칸 없이)."""
    ec_key = bytes.fromhex("020101") + b"\x04\x20" + secret.to_bytes(32, "big")
    algorithm = bytes.fromhex("3013" "06072a8648ce3d0201" "06082a8648ce3d030107")
    octets = b"\x04" + bytes([len(ec_key) + 2]) + b"\x30" + bytes([len(ec_key)]) + ec_key
    body = bytes.fromhex("020100") + algorithm + octets
    der = b"\x30" + bytes([len(body)]) + body
    return _pem(base64.b64encode(der).decode()) + "\n"


def _pem(body: str) -> str:
    """PKCS#8 PEM 껍데기(머리글은 PEM_LABEL — 글자를 이어 쓰지 않는다)."""
    return f"-----BEGIN {PEM_LABEL}-----\n{body}\n-----END {PEM_LABEL}-----"


def _verify(message: bytes, signature: bytes, public: tuple[int, int]) -> bool:
    """ECDSA 확인(FIPS 186-4 6.4) — 서명 쪽과 따로 셈한다."""
    r_value, s_value = int.from_bytes(signature[:32], "big"), int.from_bytes(signature[32:], "big")
    if not (1 <= r_value < CURVE_N and 1 <= s_value < CURVE_N):
        return False
    digest = int.from_bytes(hashlib.sha256(message).digest(), "big")
    inverse = pow(s_value, -1, CURVE_N)
    point = point_add(point_mul(digest * inverse % CURVE_N, CURVE_G), point_mul(r_value * inverse % CURVE_N, public))
    return point is not None and point[0] % CURVE_N == r_value


def _b64url_json(part: str) -> dict:
    return json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))


class Clock:
    def __init__(self, now: float = NOW):
        self.now = now

    def __call__(self) -> float:
        return self.now


class SigningTest(unittest.TestCase):
    def test_public_point_matches_rfc6979(self):
        self.assertEqual(point_mul(RFC_SECRET, CURVE_G), RFC_PUBLIC)

    def test_sign_then_verify(self):
        signature = es256_sign(b"sample", RFC_SECRET)
        self.assertEqual(len(signature), 64)
        self.assertTrue(_verify(b"sample", signature, RFC_PUBLIC))
        self.assertFalse(_verify(b"other", signature, RFC_PUBLIC))

    def test_load_p8(self):
        self.assertEqual(load_p8(_p8(RFC_SECRET)), RFC_SECRET)

    def test_load_p8_rejects_other_shapes(self):
        for bad in ("", "nonsense", _pem("!!"),
                    _p8(RFC_SECRET).replace("BEGIN PRIVATE", "BEGIN RSA PRIVATE")):
            with self.subTest(bad=bad[:30]), self.assertRaises(ApnsError):
                load_p8(bad)
        wrong_curve = base64.b64decode("".join(_p8(RFC_SECRET).splitlines()[1:-1]))
        wrong_curve = wrong_curve.replace(bytes.fromhex("2a8648ce3d030107"), bytes.fromhex("2b8104002200000000")[:8])
        with self.assertRaises(ApnsError):
            load_p8(_pem(base64.b64encode(wrong_curve).decode()))

    @unittest.skipUnless(shutil.which("openssl"), "openssl 없음")
    def test_openssl_key_and_signature(self):
        """openssl 이 만든 P-256 PKCS#8 열쇠를 읽고, 우리 서명을 openssl 이 확인한다."""
        with tempfile.TemporaryDirectory() as folder:
            work = Path(folder)
            made = subprocess.run("openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt",
                                  shell=True, capture_output=True, check=True)
            (work / "key.pem").write_bytes(made.stdout)
            subprocess.run(["openssl", "ec", "-in", str(work / "key.pem"), "-pubout", "-out", str(work / "pub.pem")],
                           capture_output=True, check=True)
            secret = load_p8(made.stdout.decode())
            signature = es256_sign(b"header.claims", secret)
            (work / "msg").write_bytes(b"header.claims")
            (work / "sig").write_bytes(_der_signature(signature))
            checked = subprocess.run(["openssl", "dgst", "-sha256", "-verify", str(work / "pub.pem"), "-signature",
                                      str(work / "sig"), str(work / "msg")], capture_output=True)
            self.assertEqual(checked.returncode, 0, checked.stdout + checked.stderr)


def _der_signature(signature: bytes) -> bytes:
    """JWS r‖s → DER SEQUENCE{INTEGER r, INTEGER s}(openssl 확인용)."""
    def integer(raw: bytes) -> bytes:
        raw = raw.lstrip(b"\x00") or b"\x00"
        if raw[0] & 0x80:
            raw = b"\x00" + raw
        return b"\x02" + bytes([len(raw)]) + raw
    body = integer(signature[:32]) + integer(signature[32:])
    return b"\x30" + bytes([len(body)]) + body


class ProviderTokenTest(unittest.TestCase):
    def test_jwt_shape_and_refresh(self):
        clock = Clock()
        token = ProviderToken(_p8(RFC_SECRET), "ABC123DEFG", "TEAM123456", clock=clock)
        first = token.bearer()
        header, claims, signature = first.split(".")
        self.assertEqual(_b64url_json(header), {"alg": "ES256", "kid": "ABC123DEFG"})
        self.assertEqual(_b64url_json(claims), {"iss": "TEAM123456", "iat": int(NOW)})
        raw = base64.urlsafe_b64decode(signature + "=" * (-len(signature) % 4))
        self.assertTrue(_verify(f"{header}.{claims}".encode(), raw, RFC_PUBLIC))
        clock.now += 39 * 60
        self.assertEqual(token.bearer(), first)          # 40분 안에는 그대로
        clock.now += 2 * 60
        self.assertNotEqual(token.bearer(), first)       # 40분 지나면 새로

    def test_expire_waits_twenty_minutes(self):
        clock = Clock()
        token = ProviderToken(_p8(RFC_SECRET), "ABC123DEFG", "TEAM123456", clock=clock)
        first = token.bearer()
        self.assertFalse(token.expire())                 # 20분 안에 또 바꾸면 Apple 이 TooManyProviderTokenUpdates
        clock.now += 21 * 60
        self.assertTrue(token.expire())
        self.assertNotEqual(token.bearer(), first)

    def test_rejects_bad_ids(self):
        with self.assertRaises(ApnsError):
            ProviderToken(_p8(RFC_SECRET), "short", "TEAM123456")


class HpackTest(unittest.TestCase):
    def test_integer(self):   # RFC 7541 C.1
        self.assertEqual(hpack_int(10, 5, 0), b"\x0a")
        self.assertEqual(hpack_int(1337, 5, 0), b"\x1f\x9a\x0a")

    def test_status(self):
        self.assertEqual(response_status(b"\x88"), 200)
        self.assertEqual(response_status(bytes.fromhex("488264 02")), 302)     # RFC 7541 C.6.1(허프만)
        self.assertEqual(response_status(bytes.fromhex("4883640eff")), 307)    # C.6.2
        self.assertEqual(response_status(b"\x20\x08\x03410"), 410)             # 표 크기 0 + 글자 그대로(이름 색인 8)
        self.assertEqual(response_status(b"\x00\x07:status\x03429"), 429)      # 이름까지 글자 그대로
        self.assertEqual(response_status(b"\x00\x01a\x01b"), 0)

    def test_huffman_digits_rejects_bad_padding(self):
        self.assertEqual(huffman_digits(bytes.fromhex("6402")), "302")
        self.assertIsNone(huffman_digits(bytes.fromhex("640000")))

    def test_request_block(self):
        block = encode_request_headers("/3/device/x", "api.push.apple.com", [("authorization", "bearer t"), ("apns-topic", "a.b")])
        self.assertTrue(block.startswith(b"\x83\x87\x04\x0b/3/device/x\x01\x12api.push.apple.com"))
        self.assertIn(b"\x1f\x08\x08bearer t", block)                          # authorization = 절대 색인 안 함
        self.assertIn(b"\x00\x0aapns-topic\x03a.b", block)


# ---- HTTP/2 ----------------------------------------------------------------------------------------------------
SERVER_SETTINGS = frame(4, 0, 0, struct.pack(">HI", 3, 1000)) + frame(4, 1, 0)


def _ok(stream: int) -> bytes:
    return frame(1, END_HEADERS | END_STREAM, stream, b"\x88")


def _error(stream: int, status: int, reason: str) -> bytes:
    body = json.dumps({"reason": reason}).encode()
    return frame(1, END_HEADERS, stream, b"\x08\x03" + str(status).encode()) + frame(0, END_STREAM, stream, body)


class FakeWire:
    def __init__(self, replies: bytes):
        self.replies, self.sent, self.closed = replies, b"", False

    def sendall(self, data: bytes) -> None:
        self.sent += data

    def recv(self, size: int) -> bytes:
        chunk, self.replies = self.replies[:size], self.replies[size:]
        return chunk

    def close(self) -> None:
        self.closed = True

    def frames(self) -> list[tuple[int, int, int, bytes]]:
        assert self.sent.startswith(PREFACE)
        data, out = self.sent[len(PREFACE):], []
        while data:
            length = int.from_bytes(data[:3], "big")
            out.append((data[3], data[4], int.from_bytes(data[5:9], "big"), data[9:9 + length]))
            data = data[9 + length:]
        return out


class ClientTest(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        self.wires: list[FakeWire] = []
        self.replies: list[bytes] = []
        self.connects: list[tuple[str, int]] = []

    def connect(self, host: str, port: int, timeout: float) -> FakeWire:
        self.connects.append((host, port))
        wire = FakeWire(self.replies.pop(0) if self.replies else b"")
        self.wires.append(wire)
        return wire

    def client(self, sandbox: bool = False) -> ApnsClient:
        token = ProviderToken(_p8(RFC_SECRET), "ABC123DEFG", "TEAM123456", clock=self.clock)
        return ApnsClient(token, "com.novumlab.syung", sandbox=sandbox, connect=self.connect)

    def payload(self) -> dict:
        return {"aps": {"timestamp": int(NOW), "event": "update", "content-state": {"title": "강남에서 내려요"}}}

    def test_success_and_request_shape(self):
        self.replies = [SERVER_SETTINGS + _ok(1) + _ok(3)]
        client = self.client()
        self.assertTrue(client.send_live_activity(DEVICE, self.payload()).ok)
        self.assertTrue(client.send_live_activity(DEVICE, self.payload(), priority=5).ok)
        self.assertEqual(self.connects, [("api.push.apple.com", 443)])       # 연결 하나를 계속 쓴다
        frames = self.wires[0].frames()
        self.assertEqual(frames[0][0], 4)                                    # 우리 SETTINGS(동적 표 0 · 밀어주기 끔)
        self.assertEqual(frames[0][3], struct.pack(">HIHI", 1, 0, 2, 0))
        self.assertIn((4, 1, 0, b""), frames)                                # 서버 SETTINGS 에 ACK
        headers = [item for item in frames if item[0] == 1]
        self.assertEqual([item[2] for item in headers], [1, 3])
        block = headers[0][3]
        self.assertIn(f"/3/device/{DEVICE}".encode(), block)
        self.assertIn(b"com.novumlab.syung.push-type.liveactivity", block)
        self.assertIn(b"\x0eapns-push-type\x0cliveactivity", block)
        self.assertIn(b"\x0dapns-priority\x0210", block)
        self.assertIn(b"\x0dapns-priority\x015", headers[1][3])
        data = [item for item in frames if item[0] == 0]
        self.assertEqual(json.loads(data[0][3]), self.payload())
        self.assertEqual(data[0][1], END_STREAM)

    def test_alert_push_uses_the_app_topic_and_expires(self):
        """일반 알림(매일 출근길): topic 은 번들 그대로 · 종류 alert · 출발 시각에 버린다."""
        self.replies = [SERVER_SETTINGS + _ok(1)]
        payload = {"aps": {"alert": {"title": "출근", "body": "08:10 출발"}}, "type": "commute", "ticketId": 1}
        self.assertTrue(self.client().send_alert(DEVICE, payload, 1_800_000_000, "commute-1-2026-12-01").ok)
        frames = self.wires[0].frames()
        block = next(item[3] for item in frames if item[0] == 1)
        self.assertIn(b"\x0eapns-push-type\x05alert", block)
        self.assertIn(b"\x0fapns-expiration\x0a1800000000", block)
        self.assertIn(b"\x10apns-collapse-id\x14commute-1-2026-12-01", block)
        self.assertNotIn(b"push-type.liveactivity", block)
        self.assertEqual(json.loads(next(item[3] for item in frames if item[0] == 0)), payload)

    def test_sandbox_host(self):
        self.replies = [SERVER_SETTINGS + _ok(1)]
        self.client(sandbox=True).send_live_activity(DEVICE, self.payload())
        self.assertEqual(self.connects, [("api.sandbox.push.apple.com", 443)])

    def test_gone_tokens(self):
        self.replies = [SERVER_SETTINGS + _error(1, 410, "Unregistered") + _error(3, 400, "BadDeviceToken")
                        + _error(5, 400, "BadPriority")]
        client = self.client()
        first = client.send_live_activity(DEVICE, self.payload())
        self.assertEqual((first.status, first.reason, first.gone), (410, "Unregistered", True))
        self.assertTrue(client.send_live_activity(DEVICE, self.payload()).gone)
        other = client.send_live_activity(DEVICE, self.payload())
        self.assertEqual((other.status, other.gone, other.ok), (400, False, False))
        # 받은 DATA 만큼 연결 창을 돌려준다
        updates = [item for item in self.wires[0].frames() if item[0] == 8 and item[2] == 0]
        self.assertEqual(len(updates), 3)

    def test_reconnects_once_when_closed(self):
        self.replies = [b"", SERVER_SETTINGS + _ok(1)]
        self.assertTrue(self.client().send_live_activity(DEVICE, self.payload()).ok)
        self.assertEqual(len(self.connects), 2)
        self.assertTrue(self.wires[0].closed)

    def test_gives_up_after_second_failure(self):
        self.replies = [b"", b""]
        result = self.client().send_live_activity(DEVICE, self.payload())
        self.assertEqual((result.status, result.reason), (0, "unreachable"))

    def test_goaway_before_our_stream_retries(self):
        goaway = frame(7, 0, 0, struct.pack(">II", 0, 0))
        self.replies = [SERVER_SETTINGS + goaway, SERVER_SETTINGS + _ok(1)]
        self.assertTrue(self.client().send_live_activity(DEVICE, self.payload()).ok)
        self.assertEqual(len(self.connects), 2)

    def test_ping_continuation_and_padding(self):
        ping = frame(6, 0, 0, b"12345678")
        padded = frame(1, 0x8 | END_HEADERS | END_STREAM, 3, b"\x02\x88\x00\x00")   # 채움 2바이트(PADDED)
        client = self.client()
        # END_STREAM 달린 HEADERS 는 머리말 조각만 — 뒤 CONTINUATION 의 :status 200 까지 받고 끝낸다
        first = frame(1, END_STREAM, 1, b"\x00\x01a") + frame(9, END_HEADERS, 1, b"\x01b\x88")
        self.replies = [SERVER_SETTINGS + ping + first + padded]
        self.assertTrue(client.send_live_activity(DEVICE, self.payload()).ok)
        self.assertTrue(client.send_live_activity(DEVICE, self.payload()).ok)
        self.assertIn((6, 1, 0, b"12345678"), self.wires[0].frames())       # PING 에 ACK

    def test_expired_provider_token_renews_once(self):
        self.replies = [SERVER_SETTINGS + _error(1, 403, "ExpiredProviderToken") + _ok(3)]
        client = self.client()
        client.token.bearer()
        self.clock.now += 25 * 60
        self.assertTrue(client.send_live_activity(DEVICE, self.payload()).ok)
        bearers = [item[3] for item in self.wires[0].frames() if item[0] == 1]
        self.assertNotEqual(bearers[0], bearers[1])

    def test_stream_reset_is_protocol_failure(self):
        self.replies = [SERVER_SETTINGS + frame(3, 0, 1, struct.pack(">I", 2))]
        result = self.client().send_live_activity(DEVICE, self.payload())
        self.assertEqual((result.status, result.reason), (0, "protocol"))

    def test_rejects_bad_input(self):
        client = self.client()
        for bad in ("xyz", "AB" * 40, "ab" * 5):
            with self.subTest(bad=bad), self.assertRaises(ApnsError):
                client.send_live_activity(bad, self.payload())
        with self.assertRaises(ApnsError):
            client.send_live_activity(DEVICE, {"aps": {"content-state": {"title": "가" * 2000}}})
        with self.assertRaises(ApnsError):
            client.send_live_activity(DEVICE, self.payload(), priority=1)
        self.assertEqual(self.connects, [])


class ConfigTest(unittest.TestCase):
    def test_from_env(self):
        with tempfile.TemporaryDirectory() as folder:
            key = Path(folder) / "AuthKey.p8"
            key.write_text(_p8(RFC_SECRET), encoding="ascii")
            env = {"APNS_KEY_FILE": str(key), "APNS_KEY_ID": "ABC123DEFG", "APNS_TEAM_ID": "TEAM123456", "APNS_SANDBOX": "1"}
            with mock.patch.dict(os.environ, env, clear=False):
                config = ApnsConfig.from_env()
            self.assertTrue(config.enabled and config.sandbox)
            self.assertEqual(config.bundle_id, "com.novumlab.syung")
            self.assertEqual(load_p8(config.key_pem), RFC_SECRET)
            self.assertNotIn("PRIVATE", repr(config))                       # 열쇠는 repr 에 안 나온다
        with mock.patch.dict(os.environ, {"APNS_KEY_FILE": "/nonexistent/key.p8", "APNS_KEY_ID": "A", "APNS_TEAM_ID": "B"}):
            self.assertFalse(ApnsConfig.from_env().enabled)


if __name__ == "__main__":
    unittest.main()
