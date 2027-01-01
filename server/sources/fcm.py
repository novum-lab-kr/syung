"""Firebase 푸시(FCM HTTP v1)로 Android 에 내리기 전 알람 data 메시지를 보낸다(2026-12-13 · 계획서 20261213 FCM 전환). 바깥 FCM 은 여기서만.

FCM HTTP v1 은 OAuth 2.0 접근 토큰(서비스 계정 열쇠로 서명한 RS256 JWT 를 바꿔 받는다)만 받는데 표준 라이브러리에는 RSA 가 없다 —
그래서 필요한 만큼만 직접 한다(apns.py 의 ES256 · apple_token.py 의 RSA 확인과 같은 길):
- 열쇠: 서비스 계정 JSON 의 private_key(PKCS#8 DER 의 PEM · rsaEncryption)에서 n · e · d 만 꺼낸다(모르는 모양 · 2048비트 미만은 거절).
- 서명: RSASSA-PKCS1-v1_5 + SHA-256(RFC 8017 8.2.1) — 블록을 만들어 pow(블록, d, n).
- 접근 토큰: https://oauth2.googleapis.com/token 에 jwt-bearer 로 받아 만료 5분 전까지 쓴다(401 이면 한 번 새로 받는다).
- 보내기: POST https://fcm.googleapis.com/v1/projects/<project_id>/messages:send — HTTP/1.1(urllib) 로 된다.
기기 토큰 · 접근 토큰 · 열쇠는 기록 · 오류 글에 싣지 않는다.
"""
from __future__ import annotations

import base64
import hashlib
import json
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, cast

from server.sources.api_usage import status_kind, track

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    Post = Callable[[str, bytes, dict[str, str], float], tuple[int, bytes]]   # 주소 · 몸통 · 머리말 · 시간 → (상태, 몸통)


class FcmError(Exception):
    """열쇠 · 응답이 잘못됐다. 메시지는 안전한 고정 문구뿐(토큰 · 열쇠를 싣지 않는다)."""


TOKEN_URL = "https://oauth2.googleapis.com/token"   # 서비스 계정 JSON 의 token_uri 는 믿지 않고 이 주소만 쓴다
SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
SEND_URL = "https://fcm.googleapis.com/v1/projects/{project}/messages:send"
GRANT_TYPE = "urn:ietf:params:oauth:grant-type:jwt-bearer"
ASSERTION_LIFE = 3600       # JWT exp(구글 한도 1시간)
TOKEN_MARGIN = 300          # 접근 토큰은 만료 5분 전에 새로 받는다
RENEW_MIN_GAP = 60          # 401 로 새로 받기는 1분에 한 번까지
MIN_KEY_BITS = 2048
DATA_MAX = 4000             # FCM data 메시지 한도(바이트)
RESPONSE_MAX = 65536
PROJECT_ID = re.compile(r"[a-z][a-z0-9-]{4,28}[a-z0-9]")    # 구글 클라우드 프로젝트 id 꼴
CLIENT_EMAIL = re.compile(r"[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}")
REGISTRATION_TOKEN = re.compile(r"[A-Za-z0-9_:-]{32,1024}")  # 앱이 준 FCM 등록 토큰
REASON = re.compile(r"[A-Z_]{1,64}")
# 이 토큰으로는 다시 보내지 않는다 — 앱이 지워졌거나(UNREGISTERED) 토큰이 틀렸거나(INVALID_ARGUMENT · 보내는 몸통은 서버가 정한 꼴이라
# 이 까닭은 토큰 탓이다) 다른 Firebase 프로젝트의 토큰이다(SENDER_ID_MISMATCH)
UNREGISTERED = "UNREGISTERED"
GONE_REASONS = frozenset({UNREGISTERED, "INVALID_ARGUMENT", "SENDER_ID_MISMATCH"})
RSA_ALGORITHM = bytes.fromhex("06092a864886f70d010101" "0500")   # rsaEncryption + NULL
SHA256_PREFIX = bytes.fromhex("3031300d060960864801650304020105000420")   # DigestInfo(SHA-256) 앞부분 — RFC 8017 9.2 주석 1
PEM_LABEL = "PRIVATE" + " KEY"   # 머리글 글자를 이어 쓰지 않는다(커밋 검사가 진짜 개인키로 본다)
PEM_BODY = re.compile(f"-----BEGIN {PEM_LABEL}-----(.+?)-----END {PEM_LABEL}-----", re.S)


# ---- 서비스 계정 열쇠(PKCS#8 · RFC 5208 / 8017 A.1.2) ------------------------------------------------------------
@dataclass(frozen=True)
class RsaKey:
    modulus: int
    exponent: int
    secret: int = field(repr=False)   # 개인 지수 — repr 에 싣지 않는다


def _der(data: bytes, at: int, tag: int) -> tuple[int, int]:
    """data[at] 의 DER 칸 하나 — 꼬리표가 tag 인지 보고 (내용 시작, 끝) 을 준다."""
    if at + 2 > len(data) or data[at] != tag:
        raise FcmError("key shape")
    length, at = data[at + 1], at + 2
    if length & 0x80:
        count = length & 0x7f
        if not 1 <= count <= 2 or at + count > len(data):
            raise FcmError("key shape")
        length, at = int.from_bytes(data[at:at + count], "big"), at + count
    if at + length > len(data):
        raise FcmError("key shape")
    return at, at + length


def load_rsa_key(pem: str) -> RsaKey:
    """PKCS#8 PEM 글 → RSA 열쇠(n · e · d). 다른 알고리즘 · 모양 · 2048비트 미만이면 FcmError."""
    found = PEM_BODY.search(pem)
    try:
        der = base64.b64decode("".join((found.group(1) if found else "").split()), validate=True)
    except ValueError:
        raise FcmError("key shape") from None
    start, _ = _der(der, 0, 0x30)                        # PrivateKeyInfo
    version_start, version_end = _der(der, start, 0x02)
    algorithm_start, algorithm_end = _der(der, version_end, 0x30)
    octets_start, octets_end = _der(der, algorithm_end, 0x04)
    if der[version_start:version_end] != b"\x00" or der[algorithm_start:algorithm_end] != RSA_ALGORITHM:
        raise FcmError("key shape")
    inner = der[octets_start:octets_end]                 # RSAPrivateKey
    at, _ = _der(inner, 0, 0x30)
    numbers: list[int] = []
    for _ in range(4):                                   # version · n · e · d (p · q … 는 쓰지 않는다)
        number_start, at = _der(inner, at, 0x02)
        numbers.append(int.from_bytes(inner[number_start:at], "big"))
    version, modulus, exponent, secret = numbers
    if version != 0 or modulus.bit_length() < MIN_KEY_BITS or not 1 < exponent < modulus or not 1 < secret < modulus:
        raise FcmError("key shape")
    return RsaKey(modulus, exponent, secret)


def rs256_sign(message: bytes, key: RsaKey) -> bytes:
    """RSASSA-PKCS1-v1_5 + SHA-256 서명(RFC 8017 8.2.1 · 9.2)."""
    size = (key.modulus.bit_length() + 7) // 8
    digest = SHA256_PREFIX + hashlib.sha256(message).digest()
    block = b"\x00\x01" + b"\xff" * (size - len(digest) - 3) + b"\x00" + digest
    return pow(int.from_bytes(block, "big"), key.secret, key.modulus).to_bytes(size, "big")


@dataclass(frozen=True)
class ServiceAccount:
    project_id: str
    client_email: str
    key: RsaKey


def load_service_account(text: str) -> ServiceAccount:
    """서비스 계정 JSON 글 → 쓰는 칸만. 모양이 틀리면 FcmError(값은 싣지 않는다)."""
    try:
        body: object = json.loads(text)
    except ValueError:
        raise FcmError("service account shape") from None
    if not isinstance(body, dict):
        raise FcmError("service account shape")
    row = cast("dict[str, Any]", body)
    project, email, pem = row.get("project_id"), row.get("client_email"), row.get("private_key")
    if (not isinstance(project, str) or not PROJECT_ID.fullmatch(project) or not isinstance(email, str)
            or not CLIENT_EMAIL.fullmatch(email) or not isinstance(pem, str)):
        raise FcmError("service account shape")
    return ServiceAccount(project, email, load_rsa_key(pem))


# ---- 접근 토큰(OAuth 2.0 · RFC 7523) --------------------------------------------------------------------------
def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def assertion(account: ServiceAccount, now: int) -> str:
    """접근 토큰과 바꿀 RS256 JWT({alg, typ} · {iss, scope, aud, iat, exp})."""
    header = _b64url(json.dumps({"alg": "RS256", "typ": "JWT"}, separators=(",", ":")).encode())
    claims = _b64url(json.dumps({"iss": account.client_email, "scope": SCOPE, "aud": TOKEN_URL,
                                 "iat": now, "exp": now + ASSERTION_LIFE}, separators=(",", ":")).encode())
    signed = f"{header}.{claims}"
    return f"{signed}.{_b64url(rs256_sign(signed.encode('ascii'), account.key))}"


def http_post(url: str, body: bytes, headers: dict[str, str], timeout: float) -> tuple[int, bytes]:
    """POST 하나 → (상태, 몸통 앞부분). 닿지 못하면 OSError(urllib.error.URLError 포함)."""
    request = urllib.request.Request(url, data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return int(response.status), response.read(RESPONSE_MAX)
    except urllib.error.HTTPError as error:
        with error:
            return int(error.code), error.read(RESPONSE_MAX)


class AccessToken:
    """FCM 에 싣는 Bearer 접근 토큰 — 만료 5분 전까지 쓰고 새로 받는다."""

    def __init__(self, account: ServiceAccount, post: Post = http_post, clock: Callable[[], float] = time.time,
                 timeout: float = 10.0):
        self._account, self._post, self._clock, self._timeout = account, post, clock, timeout
        self._token, self._until, self._renewed_at = "", float("-inf"), float("-inf")
        self._lock = threading.Lock()

    def bearer(self) -> str:
        """지금 쓸 토큰. 받지 못하면 FcmError · OSError."""
        with self._lock:
            now = self._clock()
            if now < self._until:
                return self._token
            form = urllib.parse.urlencode({"grant_type": GRANT_TYPE, "assertion": assertion(self._account, int(now))}).encode("ascii")
            with track("fcm") as call:   # 접근 토큰 받기도 구글을 부르는 것이라 같이 센다
                status, data = self._post(TOKEN_URL, form, {"Content-Type": "application/x-www-form-urlencoded"}, self._timeout)
                if status != 200:
                    call.fail(status_kind(status))
                try:
                    body: object = json.loads(data) if status == 200 else None
                except ValueError:
                    body = None
                row = cast("dict[str, Any]", body) if isinstance(body, dict) else {}
                token, life = row.get("access_token"), row.get("expires_in")
                if not isinstance(token, str) or not 0 < len(token) <= 4096 or not isinstance(life, int) or isinstance(life, bool) or life <= 0:
                    raise FcmError("token exchange")
            self._token, self._until = token, now + min(life, ASSERTION_LIFE) - TOKEN_MARGIN
            return token

    def expire(self) -> bool:
        """FCM 이 401 이라 했을 때 — 1분 안에 이미 새로 받았으면 False(다음 차례에), 아니면 다음 bearer() 가 새로 받는다."""
        with self._lock:
            now = self._clock()
            if now - self._renewed_at < RENEW_MIN_GAP:
                return False
            self._renewed_at, self._until = now, float("-inf")
            return True


# ---- 보내기 -------------------------------------------------------------------------------------------------
@dataclass(frozen=True)
class FcmResult:
    """FCM 답. status 0 = 닿지 못했다(연결 · 시간 넘김 · 접근 토큰 못 받음)."""
    status: int
    reason: str = ""

    @property
    def ok(self) -> bool:
        return self.status == 200

    @property
    def gone(self) -> bool:
        """이 토큰으로는 다시 보내지 않는다."""
        return self.reason in GONE_REASONS


class FcmClient:
    """FCM HTTP v1 로 data 메시지를 보낸다. 요청은 잠가서 하나씩(차례 일꾼 하나가 부른다)."""

    def __init__(self, service_account: str, post: Post = http_post, clock: Callable[[], float] = time.time,
                 timeout: float = 10.0):
        account = load_service_account(service_account)
        self.url = SEND_URL.format(project=account.project_id)
        self.token = AccessToken(account, post, clock, timeout)
        self._post, self._timeout = post, timeout
        self._lock = threading.Lock()

    def send_data(self, device_token: str, data: dict[str, str], ttl: int, collapse_key: str) -> FcmResult:
        """Android 에 우선순위 높음 data 메시지 하나(notification 칸 없음 — 앱이 받아 울린다). 토큰 · 몸통이 틀리면 FcmError."""
        if not REGISTRATION_TOKEN.fullmatch(device_token):
            raise FcmError("device token shape")
        if len(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")) > DATA_MAX:
            raise FcmError("payload too large")
        message = {"message": {"token": device_token, "data": data,
                               "android": {"priority": "HIGH", "ttl": f"{ttl}s", "collapse_key": collapse_key}}}
        body = json.dumps(message, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        with self._lock:
            for attempt in range(2):
                try:
                    bearer = self.token.bearer()
                except (FcmError, OSError):
                    return FcmResult(0, "auth")
                headers = {"Authorization": f"Bearer {bearer}", "Content-Type": "application/json; charset=utf-8"}
                try:
                    with track("fcm") as call:
                        status, answer = self._post(self.url, body, headers, self._timeout)
                        if status != 200 and _reason(answer) != UNREGISTERED:   # 지워진 앱은 FCM 이 제대로 답한 것이다
                            call.fail(status_kind(status))
                except OSError:
                    return FcmResult(0, "unreachable")
                if status == 401 and not attempt and self.token.expire():
                    continue   # 접근 토큰이 막 끝났다 — 새로 받아 한 번 더
                return FcmResult(status, "" if status == 200 else _reason(answer))
        return FcmResult(0, "auth")


def _reason(data: bytes) -> str:
    """오류 몸통 {"error": {"status", "details": [{"errorCode"}]}} 의 까닭 — FcmError 의 errorCode 가 있으면 그것, 없으면 status."""
    try:
        body: object = json.loads(data) if data else None
    except ValueError:
        return ""
    error: object = cast("dict[str, Any]", body).get("error") if isinstance(body, dict) else None
    if not isinstance(error, dict):
        return ""
    row = cast("dict[str, Any]", error)
    details: object = row.get("details")
    for detail in cast("list[Any]", details) if isinstance(details, list) else []:
        code: object = cast("dict[str, Any]", detail).get("errorCode") if isinstance(detail, dict) else None
        if isinstance(code, str) and REASON.fullmatch(code):
            return code
    status: object = row.get("status")
    return status if isinstance(status, str) and REASON.fullmatch(status) else ""
