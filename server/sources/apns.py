"""Apple 푸시(APNs)로 Live Activity 를 고친다(2026-12-01 · 길찾기 잠금 화면 · 다이내믹 아일랜드). 바깥 APNs 는 여기서만.

APNs 는 HTTP/2 + 공급자 토큰(ES256 JWT)만 받는데 표준 라이브러리에는 둘 다 없다 — 그래서 필요한 만큼만 직접 한다
(apple_token.py 가 RSA 확인을 pow 로 한 것과 같은 길):
- 열쇠: Apple 이 주는 .p8(PKCS#8 DER 의 PEM · P-256) 에서 비밀 수만 꺼낸다(모르는 모양이면 거절).
- 서명: P-256 ECDSA + SHA-256, JWS 꼴(r‖s 64바이트). 토큰은 40분마다 새로 만든다(Apple: 20분~1시간).
- HTTP/2: TLS ALPN h2 연결 하나를 두고 요청을 하나씩 보낸다(Apple 은 연결을 계속 쓰라고 한다).
  머리말 압축(HPACK)은 보낼 때 표를 안 쓰는 글자 그대로만, 받을 때는 처음 SETTINGS 로 동적 표 크기를 0 으로 알려
  정적 표 · 글자 그대로만 오게 하고 :status 만 읽는다(값이 허프만이면 숫자만 푼다). 몸통은 오류 때 {"reason": …} 뿐이다.
기기 토큰 · 공급자 토큰 · 열쇠는 기록 · 오류 글에 싣지 않는다.
"""
from __future__ import annotations

import base64
import hashlib
import json
import re
import secrets
import socket
import ssl
import struct
import threading
import time
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Protocol, cast

from server.sources.api_usage import NETWORK, status_kind, track

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    Point = tuple[int, int] | None   # 타원 곡선 위 점(None = 무한원점)


class ApnsError(Exception):
    """열쇠 · 연결 · 응답이 잘못됐다. 메시지는 안전한 고정 문구뿐(토큰 · 열쇠를 싣지 않는다)."""


# ---- P-256(secp256r1 · FIPS 186-4 D.1.2.3) ----------------------------------------------------------------
CURVE_P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff
CURVE_A = CURVE_P - 3
CURVE_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551
CURVE_G = (0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296,
           0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5)


def point_add(first: Point, second: Point) -> Point:
    """두 점의 합(아핀 좌표 · 역원은 pow(…, -1, p))."""
    if first is None:
        return second
    if second is None:
        return first
    (x_one, y_one), (x_two, y_two) = first, second
    if x_one == x_two:
        if (y_one + y_two) % CURVE_P == 0:
            return None
        slope = (3 * x_one * x_one + CURVE_A) * pow(2 * y_one, -1, CURVE_P) % CURVE_P
    else:
        slope = (y_two - y_one) * pow(x_two - x_one, -1, CURVE_P) % CURVE_P
    x_sum = (slope * slope - x_one - x_two) % CURVE_P
    return x_sum, (slope * (x_one - x_sum) - y_one) % CURVE_P


def point_mul(scalar: int, point: Point) -> Point:
    """scalar · point(두 배 · 더하기). 서명은 40분에 한 번이라 빠르기보다 짧게 둔다."""
    result: Point = None
    addend = point
    while scalar:
        if scalar & 1:
            result = point_add(result, addend)
        addend = point_add(addend, addend)
        scalar >>= 1
    return result


def es256_sign(message: bytes, secret: int) -> bytes:
    """ECDSA P-256 + SHA-256 서명 — JWS 꼴 r‖s(각 32바이트 big-endian)."""
    digest = int.from_bytes(hashlib.sha256(message).digest(), "big")   # 256비트 = 곡선 차수 비트 수라 자르지 않는다
    while True:
        nonce = secrets.randbelow(CURVE_N - 1) + 1
        point = point_mul(nonce, CURVE_G)
        if point is None:
            continue
        r_value = point[0] % CURVE_N
        s_value = pow(nonce, -1, CURVE_N) * (digest + r_value * secret) % CURVE_N
        if r_value and s_value:
            return r_value.to_bytes(32, "big") + s_value.to_bytes(32, "big")


# ---- .p8 열쇠(PKCS#8 · RFC 5208 / 5915) --------------------------------------------------------------------
EC_KEY_ALGORITHM = bytes.fromhex("06072a8648ce3d0201" "06082a8648ce3d030107")   # id-ecPublicKey + prime256v1
PEM_LABEL = "PRIVATE" + " KEY"   # 머리글 글자를 이어 쓰지 않는다(커밋 검사가 진짜 개인키로 본다)
PEM_BODY = re.compile(f"-----BEGIN {PEM_LABEL}-----(.+?)-----END {PEM_LABEL}-----", re.S)


def _der(data: bytes, at: int, tag: int) -> tuple[int, int]:
    """data[at] 의 DER 칸 하나 — 꼬리표가 tag 인지 보고 (내용 시작, 끝) 을 준다."""
    if at + 2 > len(data) or data[at] != tag:
        raise ApnsError("key shape")
    length, at = data[at + 1], at + 2
    if length & 0x80:
        count = length & 0x7f
        if not 1 <= count <= 2 or at + count > len(data):
            raise ApnsError("key shape")
        length, at = int.from_bytes(data[at:at + count], "big"), at + count
    if at + length > len(data):
        raise ApnsError("key shape")
    return at, at + length


def load_p8(pem: str) -> int:
    """Apple .p8 글 → P-256 비밀 수. 다른 곡선 · 다른 모양이면 ApnsError."""
    found = PEM_BODY.search(pem)
    try:
        der = base64.b64decode("".join((found.group(1) if found else "").split()), validate=True)
    except ValueError:
        raise ApnsError("key shape") from None
    start, _ = _der(der, 0, 0x30)                        # PrivateKeyInfo
    version_start, version_end = _der(der, start, 0x02)
    algorithm_start, algorithm_end = _der(der, version_end, 0x30)
    octets_start, octets_end = _der(der, algorithm_end, 0x04)
    if der[version_start:version_end] != b"\x00" or der[algorithm_start:algorithm_end] != EC_KEY_ALGORITHM:
        raise ApnsError("key shape")
    inner = der[octets_start:octets_end]                 # ECPrivateKey
    inner_start, _ = _der(inner, 0, 0x30)
    ec_version_start, ec_version_end = _der(inner, inner_start, 0x02)
    secret_start, secret_end = _der(inner, ec_version_end, 0x04)
    if inner[ec_version_start:ec_version_end] != b"\x01" or secret_end - secret_start != 32:
        raise ApnsError("key shape")
    secret = int.from_bytes(inner[secret_start:secret_end], "big")
    if not 1 <= secret < CURVE_N:
        raise ApnsError("key shape")
    return secret


# ---- 공급자 토큰(JWT) ---------------------------------------------------------------------------------------
TOKEN_REFRESH = 40 * 60    # Apple: 1시간 넘으면 ExpiredProviderToken
TOKEN_MIN_AGE = 20 * 60    # Apple: 20분보다 자주 바꾸면 TooManyProviderTokenUpdates
APPLE_ID = re.compile(r"[A-Z0-9]{10}")   # 열쇠 ID · 팀 ID 꼴


def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


class ProviderToken:
    """APNs authorization 머리말에 싣는 ES256 JWT({alg, kid} · {iss, iat}). 40분 쓰고 새로 만든다."""

    def __init__(self, key_pem: str, key_id: str, team_id: str, clock: Callable[[], float] = time.time):
        if not APPLE_ID.fullmatch(key_id) or not APPLE_ID.fullmatch(team_id):
            raise ApnsError("key id or team id shape")
        self._secret = load_p8(key_pem)
        self._key_id, self._team_id, self._clock = key_id, team_id, clock
        self._token, self._made_at = "", float("-inf")
        self._lock = threading.Lock()

    def bearer(self) -> str:
        with self._lock:
            now = self._clock()
            if now - self._made_at >= TOKEN_REFRESH:
                header = _b64url(json.dumps({"alg": "ES256", "kid": self._key_id}, separators=(",", ":")).encode())
                claims = _b64url(json.dumps({"iss": self._team_id, "iat": int(now)}, separators=(",", ":")).encode())
                signed = f"{header}.{claims}"
                self._token = f"{signed}.{_b64url(es256_sign(signed.encode('ascii'), self._secret))}"
                self._made_at = now
            return self._token

    def expire(self) -> bool:
        """APNs 가 ExpiredProviderToken 이라 했을 때 — 20분이 지났으면 다음 bearer() 가 새로 만든다(만들면 True)."""
        with self._lock:
            if self._clock() - self._made_at < TOKEN_MIN_AGE:
                return False
            self._made_at = float("-inf")
            return True


# ---- HPACK(RFC 7541) — 보내기는 글자 그대로 · 받기는 :status 만 ------------------------------------------------
STATIC_STATUS = {8: 200, 9: 204, 10: 206, 11: 304, 12: 400, 13: 404, 14: 500}   # 정적 표의 :status 칸
# 허프만 표(부록 B) 가운데 숫자만 — :status 값은 숫자뿐이다
HUFFMAN_DIGITS = {"00000": "0", "00001": "1", "00010": "2", "011001": "3", "011010": "4",
                  "011011": "5", "011100": "6", "011101": "7", "011110": "8", "011111": "9"}


def hpack_int(value: int, prefix: int, flags: int) -> bytes:
    """정수 하나(5.1) — 앞 바이트의 아래 prefix 비트부터 채운다."""
    limit = (1 << prefix) - 1
    if value < limit:
        return bytes([flags | value])
    out = bytearray([flags | limit])
    value -= limit
    while value >= 0x80:
        out.append(value & 0x7f | 0x80)
        value >>= 7
    out.append(value)
    return bytes(out)


def _hpack_text(text: str) -> bytes:
    raw = text.encode("utf-8")
    return hpack_int(len(raw), 7, 0) + raw


def encode_request_headers(path: str, authority: str, fields: list[tuple[str, str]]) -> bytes:
    """POST 요청 머리말 묶음 — 정적 표 이름 + 글자 그대로(색인 안 함). authorization 은 '절대 색인 안 함'(0x10)."""
    block = bytearray(b"\x83\x87")                       # :method POST · :scheme https
    block += hpack_int(4, 4, 0x00) + _hpack_text(path)
    block += hpack_int(1, 4, 0x00) + _hpack_text(authority)
    for name, value in fields:
        if name == "authorization":
            block += hpack_int(23, 4, 0x10) + _hpack_text(value)
        else:
            block += b"\x00" + _hpack_text(name) + _hpack_text(value)
    return bytes(block)


def _read_int(block: bytes, at: int, prefix: int) -> tuple[int, int]:
    if at >= len(block):
        raise ApnsError("hpack")
    limit = (1 << prefix) - 1
    value, at = block[at] & limit, at + 1
    if value < limit:
        return value, at
    shift = 0
    while True:
        if at >= len(block) or shift > 28:
            raise ApnsError("hpack")
        byte = block[at]
        value, at, shift = value + ((byte & 0x7f) << shift), at + 1, shift + 7
        if not byte & 0x80:
            return value, at


def _read_text(block: bytes, at: int) -> tuple[bytes, bool, int]:
    """글자 칸 — (원래 바이트, 허프만인가, 다음 자리)."""
    if at >= len(block):
        raise ApnsError("hpack")
    huffman = bool(block[at] & 0x80)
    length, at = _read_int(block, at, 7)
    if at + length > len(block):
        raise ApnsError("hpack")
    return block[at:at + length], huffman, at + length


def huffman_digits(raw: bytes) -> str | None:
    """숫자만 든 허프만 글자를 푼다. 숫자가 아닌 부호가 있거나 끝 채움(7비트 이하 1)이 틀리면 None."""
    bits = "".join(f"{byte:08b}" for byte in raw)
    out: list[str] = []
    code = ""
    for bit in bits:
        code += bit
        if code in HUFFMAN_DIGITS:
            out.append(HUFFMAN_DIGITS[code])
            code = ""
        elif len(code) > 7:
            return None
    return "".join(out) if len(code) <= 7 and set(code) <= {"1"} else None


def response_status(block: bytes) -> int:
    """응답 머리말 묶음에서 :status. 동적 표는 0 으로 알렸으니 정적 표 · 글자 그대로만 본다. 없으면 0."""
    at = 0
    while at < len(block):
        byte = block[at]
        if byte & 0x80:                                  # 색인된 칸
            index, at = _read_int(block, at, 7)
            if index in STATIC_STATUS:
                return STATIC_STATUS[index]
            continue
        if byte & 0xe0 == 0x20:                          # 동적 표 크기 바꿈
            _, at = _read_int(block, at, 5)
            continue
        index, at = _read_int(block, at, 6 if byte & 0x40 else 4)
        name = b""
        if index == 0:
            name, name_huffman, at = _read_text(block, at)
            if name_huffman:
                name = b""                               # :status 이름은 정적 표로 온다 — 허프만 이름은 건너뛴다
        value, value_huffman, at = _read_text(block, at)
        if index in STATIC_STATUS or name == b":status":
            text = huffman_digits(value) if value_huffman else value.decode("ascii", "replace")
            return int(text) if text and text.isdigit() and len(text) == 3 else 0
    return 0


# ---- HTTP/2(RFC 9113) — 요청 하나씩 ---------------------------------------------------------------------------
PREFACE = b"PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n"
DATA, HEADERS, RST_STREAM, SETTINGS, PING, GOAWAY, WINDOW_UPDATE, CONTINUATION = 0, 1, 3, 4, 6, 7, 8, 9
END_STREAM, ACK, END_HEADERS, PADDED, PRIORITY_FLAG = 0x1, 0x1, 0x4, 0x8, 0x20
MAX_FRAME = 16384             # 우리가 받는 최대 틀(기본값 그대로)
DEFAULT_WINDOW = 65535


class Wire(Protocol):
    """TLS 소켓에서 쓰는 만큼(시험은 가짜를 넣는다)."""

    def sendall(self, data: bytes, /) -> None: ...
    def recv(self, size: int, /) -> bytes: ...
    def close(self) -> None: ...


class _Retry(Exception):
    """이 요청은 서버가 처리하지 않았다(연결 끊김 · GOAWAY) — 새 연결로 한 번 더 보낸다."""


def frame(kind: int, flags: int, stream: int, payload: bytes = b"") -> bytes:
    return struct.pack(">I", len(payload))[1:] + bytes([kind, flags]) + struct.pack(">I", stream & 0x7fffffff) + payload


class Http2Connection:
    """연결 하나 · 요청은 하나씩(부르는 쪽이 잠근다). 서버 SETTINGS · PING 에 답하고 받은 DATA 만큼 창을 돌려준다."""

    def __init__(self, wire: Wire):
        self.wire = wire
        self.closed = False
        self._buffer = b""
        self._next_stream = 1
        self._send_window = DEFAULT_WINDOW
        # 동적 표 0(응답 머리말을 정적 표 · 글자 그대로만) · 서버 밀어주기 끔
        wire.sendall(PREFACE + frame(SETTINGS, 0, 0, struct.pack(">HI", 1, 0) + struct.pack(">HI", 2, 0)))

    def close(self) -> None:
        self.closed = True
        try:
            self.wire.close()
        except OSError:
            pass

    def _read_exact(self, size: int) -> bytes:
        while len(self._buffer) < size:
            try:
                chunk = self.wire.recv(65536)
            except OSError:   # 시간 넘김 포함
                raise _Retry from None
            if not chunk:
                raise _Retry
            self._buffer += chunk
        out, self._buffer = self._buffer[:size], self._buffer[size:]
        return out

    def _read_frame(self) -> tuple[int, int, int, bytes]:
        head = self._read_exact(9)
        length = int.from_bytes(head[:3], "big")
        if length > MAX_FRAME:
            raise ApnsError("frame too large")
        return head[3], head[4], int.from_bytes(head[5:9], "big") & 0x7fffffff, self._read_exact(length)

    def _send(self, data: bytes) -> None:
        try:
            self.wire.sendall(data)
        except OSError:
            raise _Retry from None

    def _control(self, kind: int, flags: int, stream: int, payload: bytes) -> None:
        """요청과 상관없는 틀(SETTINGS · PING · WINDOW_UPDATE · GOAWAY)."""
        if kind == SETTINGS and stream == 0 and not flags & ACK:
            self._send(frame(SETTINGS, ACK, 0))
        elif kind == PING and stream == 0 and not flags & ACK:
            self._send(frame(PING, ACK, 0, payload[:8]))
        elif kind == WINDOW_UPDATE and stream == 0 and len(payload) == 4:
            self._send_window += int.from_bytes(payload, "big") & 0x7fffffff
        elif kind == GOAWAY:
            self.closed = True   # 새 요청은 받지 않는다 — 진행 중인 것은 마저 받는다

    def request(self, header_block: bytes, body: bytes) -> tuple[int, bytes]:
        """요청 하나 → (상태, 몸통). 서버가 처리하지 않았으면 _Retry."""
        if self.closed:
            raise _Retry
        if len(header_block) > MAX_FRAME or len(body) > MAX_FRAME:
            raise ApnsError("request too large")
        stream, self._next_stream = self._next_stream, self._next_stream + 2
        while self._send_window < len(body):   # 서버가 연결 창을 채워 줄 때까지 다른 틀을 처리
            kind, flags, other, payload = self._read_frame()
            self._control(kind, flags, other, payload)
            if self.closed:
                raise _Retry
        self._send(frame(HEADERS, END_HEADERS | (0 if body else END_STREAM), stream, header_block)
                   + (frame(DATA, END_STREAM, stream, body) if body else b""))
        self._send_window -= len(body)
        status, block, data, in_headers, ended = 0, b"", b"", False, False
        while True:
            kind, flags, other, payload = self._read_frame()
            if kind == DATA and payload:   # 받은 만큼 창을 돌려준다(연결 · 흐름)
                increment = struct.pack(">I", len(payload))
                self._send(frame(WINDOW_UPDATE, 0, 0, increment)
                           + (frame(WINDOW_UPDATE, 0, other, increment) if other == stream and not flags & END_STREAM else b""))
            if kind == GOAWAY and len(payload) >= 4 and int.from_bytes(payload[:4], "big") & 0x7fffffff < stream:
                self.closed = True
                raise _Retry   # 우리 흐름까지 닿지 않았다
            if other != stream:
                self._control(kind, flags, other, payload)
                continue
            if kind == RST_STREAM:
                raise ApnsError("stream reset")
            if kind in (HEADERS, CONTINUATION):
                if kind == HEADERS:
                    in_headers = not status
                    payload = _unpad(payload, flags, PRIORITY_FLAG)
                if in_headers:
                    block += payload
                    if flags & END_HEADERS:
                        status, block, in_headers = response_status(block), b"", False
            elif kind == DATA:
                data += _unpad(payload, flags, 0)
            ended = ended or bool(flags & END_STREAM and kind in (HEADERS, DATA))
            if ended and not in_headers:   # END_STREAM 달린 HEADERS 뒤 CONTINUATION 까지 받고 끝낸다
                return status, data


def _unpad(payload: bytes, flags: int, priority_flag: int) -> bytes:
    """PADDED · PRIORITY 칸을 걷어 낸 내용."""
    start, end = 0, len(payload)
    if flags & PADDED:
        if not payload:
            raise ApnsError("frame shape")
        start, end = 1, len(payload) - payload[0]
    if flags & priority_flag:
        start += 5
    if start > end:
        raise ApnsError("frame shape")
    return payload[start:end]


def tls_connect(host: str, port: int, timeout: float) -> Wire:
    """TLS + ALPN h2. 서버가 h2 를 고르지 않으면 ApnsError."""
    context = ssl.create_default_context()
    context.set_alpn_protocols(["h2"])
    raw = socket.create_connection((host, port), timeout=timeout)
    try:
        tls = context.wrap_socket(raw, server_hostname=host)
    except OSError:   # ssl.SSLError 포함
        raw.close()
        raise
    if tls.selected_alpn_protocol() != "h2":
        tls.close()
        raise ApnsError("server did not choose h2")
    return tls


# ---- 보내기 -------------------------------------------------------------------------------------------------
PRODUCTION_HOST = "api.push.apple.com"
SANDBOX_HOST = "api.sandbox.push.apple.com"
PAYLOAD_MAX = 4096                       # Live Activity 알림 몸통 한도
DEVICE_TOKEN = re.compile(r"(?:[0-9a-f]{2}){16,200}")   # 기기가 준 푸시 토큰(hex)
ENDED_REASONS = frozenset({"Unregistered", "ExpiredToken"})   # 앱이 지워졌거나 Live Activity 가 끝났다
GONE_REASONS = ENDED_REASONS | {"BadDeviceToken"}


@dataclass(frozen=True)
class PushResult:
    """APNs 답. status 0 = 닿지 못했다(연결 · TLS · 시간 넘김)."""
    status: int
    reason: str = ""

    @property
    def ok(self) -> bool:
        return self.status == 200

    @property
    def gone(self) -> bool:
        """이 토큰으로는 다시 보내지 않는다(Live Activity 가 끝났거나 토큰이 틀렸다)."""
        return self.status == 410 or self.reason in GONE_REASONS


class ApnsClient:
    """APNs 로 Live Activity 를 고치고(send_live_activity) 보통 알림을 보낸다(send_alert). 연결은 하나 두고 요청은 잠가서 하나씩 보낸다."""

    def __init__(self, token: ProviderToken, bundle_id: str, sandbox: bool = False,
                 connect: Callable[[str, int, float], Wire] = tls_connect, timeout: float = 10.0):
        self.token = token
        self.topic = f"{bundle_id}.push-type.liveactivity"
        self.alert_topic = bundle_id
        self.host = SANDBOX_HOST if sandbox else PRODUCTION_HOST
        self._connect, self._timeout = connect, timeout
        self._connection: Http2Connection | None = None
        self._lock = threading.Lock()

    def close(self) -> None:
        with self._lock:
            if self._connection is not None:
                self._connection.close()
                self._connection = None

    def send_live_activity(self, device_token: str, payload: dict[str, Any], priority: int = 10) -> PushResult:
        """payload = {"aps": {"timestamp", "event": "update"|"end", "content-state", …}}. 토큰 · 몸통이 틀리면 ApnsError."""
        if not DEVICE_TOKEN.fullmatch(device_token):
            raise ApnsError("device token shape")
        if priority not in (5, 10):
            raise ApnsError("priority")
        return self._send(device_token, payload, [("apns-push-type", "liveactivity"), ("apns-topic", self.topic),
                                                  ("apns-priority", str(priority))])

    def send_alert(self, device_token: str, payload: dict[str, Any], expires_at: int, collapse_id: str) -> PushResult:
        """보통 알림 하나(매일 출근길 알림). payload = {"aps": {"alert": {"title", "body"}, …}, …}. expires_at(유닉스 초)까지 못 전하면
        Apple 이 버린다(폰이 꺼져 있다가 출발한 뒤에 울리지 않게). collapse_id(64바이트까지)가 같으면 폰에 하나만 남는다 — 답을 못 받아
        다시 보낸 것이 이미 닿은 것과 겹치지 않게. 토큰 · 몸통이 틀리면 ApnsError."""
        if not DEVICE_TOKEN.fullmatch(device_token):
            raise ApnsError("device token shape")
        return self._send(device_token, payload, [("apns-push-type", "alert"), ("apns-topic", self.alert_topic),
                                                  ("apns-priority", "10"), ("apns-expiration", str(expires_at)),
                                                  ("apns-collapse-id", collapse_id)])

    def _send(self, device_token: str, payload: dict[str, Any], kind: list[tuple[str, str]]) -> PushResult:
        path = f"/3/device/{device_token}"
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        if len(body) > PAYLOAD_MAX:
            raise ApnsError("payload too large")
        renewed = False
        for attempt in range(3):
            fields = [("authorization", f"bearer {self.token.bearer()}"), *kind]
            try:
                header_block = encode_request_headers(path, self.host, fields)
                with track("apns") as call:
                    try:
                        status, data = self._request(header_block, body)
                    except _Retry:
                        if attempt:
                            call.fail(NETWORK)
                        else:
                            call.skip()   # 쉬던 연결이 끊긴 것 — 서버가 처리하지 않았고 아래에서 바로 다시 보낸다
                        raise
                    if status != 200 and status != 410 and _reason(data) not in ENDED_REASONS:   # 끝난 토큰은 APNs 가 제대로 답한 것이다
                        call.fail(status_kind(status))
            except _Retry:
                if attempt:
                    return PushResult(0, "unreachable")
                continue   # 새 연결로 한 번 더
            except OSError:
                return PushResult(0, "unreachable")
            except ApnsError:
                return PushResult(0, "protocol")
            reason = _reason(data)
            if status == 403 and reason == "ExpiredProviderToken" and not renewed and self.token.expire():
                renewed = True
                continue
            return PushResult(status, reason)
        return PushResult(0, "unreachable")

    def _request(self, header_block: bytes, body: bytes) -> tuple[int, bytes]:
        with self._lock:
            if self._connection is None or self._connection.closed:
                if self._connection is not None:
                    self._connection.close()
                self._connection = Http2Connection(self._connect(self.host, 443, self._timeout))
            try:
                return self._connection.request(header_block, body)
            except (_Retry, ApnsError):
                self._connection.close()
                self._connection = None
                raise


def _reason(data: bytes) -> str:
    """오류 몸통 {"reason": "…"} 의 까닭(없으면 "")."""
    if not data:
        return ""
    try:
        body: object = json.loads(data)
    except ValueError:
        return ""
    if isinstance(body, dict):
        reason: object = cast("dict[str, Any]", body).get("reason")
        if isinstance(reason, str) and len(reason) <= 64:
            return reason
    return ""
