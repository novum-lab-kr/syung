"""앱 기본 Apple 로그인(iPhone Sign in with Apple 창, 2026-11-30)의 identityToken 검사.

웹 Apple 로그인은 토큰 주소에서 HTTPS 로 직접 받은 ID 토큰이라 서명을 안 보지만(login_providers.id_token_claims),
앱이 건네는 토큰은 기기에서 왔으니 서명까지 본다. 검사는 아테나 앱 relay(relay/src/oidc.ts verifyIdToken · JwksCache)와 같다:
alg RS256 만 · 헤더 kid 로 Apple 공개 열쇠(https://appleid.apple.com/auth/keys)를 골라 서명 · iss · aud(허용 목록) ·
exp(시계 차이 60초) · sub · nonce. 표준 라이브러리에 RSA 가 없어 PKCS#1 v1.5 서명 확인(RFC 8017 8.2.2)을 pow 로 한다 —
서명을 풀어 나온 블록 전체를 기대하는 블록과 통째로 비교한다(부분만 읽는 파서를 쓰지 않는다).
열쇠는 1시간 두고, 모르는 kid 가 오면(Apple 열쇠 교체) 1분에 한 번까지 다시 받는다. 토큰 · 이메일은 기록하지 않는다.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import threading
from typing import TYPE_CHECKING, Any, cast

from server.sources.oauth import ProviderError, get_json

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable, Iterable

    Fetch = Callable[[str], dict[str, Any]]   # 주소 → JSON 객체(sources.oauth.get_json)

APPLE_ISSUER = "https://appleid.apple.com"
APPLE_KEYS_URL = "https://appleid.apple.com/auth/keys"
CLOCK_SKEW = 60   # Apple 과 서버 시계가 조금 어긋나도 받는다(초)
KEYS_MAX_AGE = 3600
KEYS_MIN_REFRESH = 60   # 모르는 kid 로 열쇠를 너무 자주 다시 받지 않는다
TOKEN_MAX = 8192
MIN_KEY_BITS = 2048
# DigestInfo(SHA-256) 앞부분 — RFC 8017 9.2 주석 1
SHA256_PREFIX = bytes.fromhex("3031300d060960864801650304020105000420")


class TokenRejected(Exception):
    """토큰이 맞지 않는다(서명 · 발급자 · 받는 앱 · 만료 · nonce). 까닭은 밖으로 하나로만 알린다."""


def _b64url(part: str) -> bytes:
    if not part or not all(char.isascii() and (char.isalnum() or char in "-_") for char in part):
        raise TokenRejected("not base64url")
    return base64.urlsafe_b64decode(part + "=" * (-len(part) % 4))


def _int(part: object) -> int:
    if not isinstance(part, str):
        raise ValueError("not a string")
    return int.from_bytes(_b64url(part), "big")


def rsa_sha256_ok(message: bytes, signature: bytes, modulus: int, exponent: int) -> bool:
    """RSASSA-PKCS1-v1_5 + SHA-256 서명 확인(RFC 8017 8.2.2) — 풀어 낸 블록 전체를 기대 블록과 비교한다."""
    size = (modulus.bit_length() + 7) // 8
    if len(signature) != size:
        return False
    number = int.from_bytes(signature, "big")
    if number >= modulus:
        return False
    block = pow(number, exponent, modulus).to_bytes(size, "big")
    digest = SHA256_PREFIX + hashlib.sha256(message).digest()
    expected = b"\x00\x01" + b"\xff" * (size - len(digest) - 3) + b"\x00" + digest
    return hmac.compare_digest(block, expected)


class AppleKeys:
    """Apple 공개 열쇠 묶음(kid → (n, e)). 받지 못하면 갖고 있던 열쇠를 그대로 쓴다."""

    def __init__(self, fetch: Fetch = get_json, url: str = APPLE_KEYS_URL):
        self._fetch, self._url = fetch, url
        self._keys: dict[str, tuple[int, int]] = {}
        self._fetched_at = float("-inf")
        self._lock = threading.Lock()

    def key(self, kid: str, now: float) -> tuple[int, int] | None:
        """kid 의 열쇠. 받아 둔 열쇠가 하나도 없고 받기도 실패하면 ProviderError(그때는 토큰 탓이 아니다)."""
        with self._lock:
            age = now - self._fetched_at
            if age > KEYS_MAX_AGE or (kid not in self._keys and age > KEYS_MIN_REFRESH):
                self._load(now)
            if not self._keys:
                raise ProviderError("apple keys unavailable")
            return self._keys.get(kid)

    def _load(self, now: float) -> None:
        self._fetched_at = now
        try:
            body = self._fetch(self._url)
        except ProviderError:
            return
        entries: object = body.get("keys")
        keys: dict[str, tuple[int, int]] = {}
        for entry in cast("list[Any]", entries) if isinstance(entries, list) else []:
            if not isinstance(entry, dict):
                continue
            row = cast("dict[str, Any]", entry)
            if row.get("kty") != "RSA" or not isinstance(row.get("kid"), str):
                continue
            try:
                modulus, exponent = _int(row.get("n")), _int(row.get("e"))
            except (ValueError, TokenRejected):
                continue   # 읽지 못하는 열쇠는 건너뛴다
            if modulus.bit_length() >= MIN_KEY_BITS and exponent > 1:
                keys[row["kid"]] = (modulus, exponent)
        if keys:
            self._keys = keys


def nonce_hash(nonce: str) -> str:
    """앱이 Apple 창에 넘기는 nonce = 원래 값의 SHA-256 소문자 hex(토큰의 nonce 클레임이 이 값이다)."""
    return hashlib.sha256(nonce.encode("ascii")).hexdigest()


class AppleTokenVerifier:
    """identityToken → 검사를 다 지난 클레임. audiences: 앱 번들 id 들 + 웹 Services ID(같은 팀이면 sub 가 같다)."""

    def __init__(self, audiences: Iterable[str], keys: AppleKeys | None = None):
        self.audiences = frozenset(audience for audience in audiences if audience)
        self.keys = keys or AppleKeys()

    def verify(self, token: str, nonce: str, now: float) -> dict[str, Any]:
        """틀리면 TokenRejected, 열쇠를 못 받으면 ProviderError."""
        parts = token.split(".") if len(token) <= TOKEN_MAX else []
        if len(parts) != 3:
            raise TokenRejected("shape")
        try:
            header, claims = json.loads(_b64url(parts[0])), json.loads(_b64url(parts[1]))
            signature = _b64url(parts[2])
        except ValueError:
            raise TokenRejected("unreadable") from None
        if not isinstance(header, dict) or not isinstance(claims, dict):
            raise TokenRejected("unreadable")
        header, claims = cast("dict[str, Any]", header), cast("dict[str, Any]", claims)
        # alg 은 토큰이 고르게 두지 않는다 — RS256 만
        if header.get("alg") != "RS256" or not isinstance(header.get("kid"), str):
            raise TokenRejected("alg")
        key = self.keys.key(header["kid"], now)
        if key is None or not rsa_sha256_ok(f"{parts[0]}.{parts[1]}".encode("ascii"), signature, *key):
            raise TokenRejected("signature")
        aud = claims.get("aud")
        audiences: list[Any] = cast("list[Any]", aud) if isinstance(aud, list) else [aud]
        exp = claims.get("exp")
        sub = claims.get("sub")
        if (claims.get("iss") != APPLE_ISSUER or not any(isinstance(item, str) and item in self.audiences for item in audiences)
                or isinstance(exp, bool) or not isinstance(exp, (int, float)) or exp + CLOCK_SKEW <= now
                or not isinstance(sub, str) or not sub or len(sub) > 255):
            raise TokenRejected("claims")
        claimed = claims.get("nonce")
        if not isinstance(claimed, str) or not hmac.compare_digest(claimed.encode(), nonce_hash(nonce).encode()):
            raise TokenRejected("nonce")
        return claims
