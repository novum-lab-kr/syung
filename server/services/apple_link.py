"""앱 기본 Apple 로그인의 연결 끊기(2027-01-01 · App Store 심사 5.1.1(v) — 탈퇴하면 Apple 로그인 연결도 끊는다).

- 로그인 때 앱이 준 authorizationCode(한 번 · 5분)를 Apple /auth/token 에서 refresh_token 으로 바꿔 두고(exchange),
  탈퇴한 뒤 그 토큰을 /auth/revoke 로 끊는다(revoke). 계약: Apple 문서 「Token validation」 · 「Token revocation」 · TN3194.
- client_id 는 코드를 받은 앱의 번들 id. redirect_uri 는 앱 기본 창 요청에 없었으니 보내지 않는다.
- client_secret 은 Sign in with Apple 열쇠(.p8)로 부를 때마다 만든다(ES256 JWT · sub = client_id · SECRET_AGE 초).
- 웹 Apple 로그인(login_providers.AppleProvider · 운영에서 꺼져 있다)은 refresh_token 을 버린다 — 켜기 전에 여기처럼 두고 끊게 한다.
- 둘 다 실패해도 로그인 · 탈퇴를 막지 않는다. 기록에는 종류 · 상태 코드만 남긴다(회원번호 · 코드 · 토큰 · 시크릿은 남기지 않는다).
"""
from __future__ import annotations

import base64
import json
import re
import time
from typing import TYPE_CHECKING, Any, NamedTuple

from server.services.apple_token import APPLE_ISSUER
from server.services.login_providers import id_token_claims
from server.sources.apns import ApnsError, es256_sign, load_p8
from server.sources.oauth import ProviderError, post_form, post_form_empty

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    from server.config import MemberConfig

TOKEN_URL = f"{APPLE_ISSUER}/auth/token"
REVOKE_URL = f"{APPLE_ISSUER}/auth/revoke"
SECRET_AGE = 300   # client_secret 수명(초) — 부를 때마다 만드니 짧게(Apple 은 6개월까지)
TOKEN_MAX = 4096   # 이보다 긴 refresh_token 은 저장하지 않는다
APPLE_ID = re.compile(r"[A-Z0-9]{10}")   # Key ID · Team ID


class AppleGrant(NamedTuple):
    """끊을 때 쓸 것. 토큰은 준 앱(client_id)으로만 끊을 수 있어 같이 둔다."""
    client_id: str
    refresh_token: str


def _part(value: dict[str, Any]) -> str:
    return base64.urlsafe_b64encode(json.dumps(value, separators=(",", ":")).encode()).rstrip(b"=").decode("ascii")


class AppleLink:
    def __init__(self, key_pem: str, key_id: str, team_id: str, *, clock: Callable[[], float] = time.time,
                 post: Callable[[str, dict[str, Any]], dict[str, Any]] = post_form,
                 post_empty: Callable[[str, dict[str, Any]], None] = post_form_empty):
        """열쇠 · 번호 모양이 틀리면 ApnsError(값은 글에 없다)."""
        if not APPLE_ID.fullmatch(key_id) or not APPLE_ID.fullmatch(team_id):
            raise ApnsError("key id or team id shape")
        self._secret = load_p8(key_pem)
        self._key_id, self._team_id, self._clock = key_id, team_id, clock
        self._post, self._post_empty = post, post_empty

    def client_secret(self, client_id: str) -> str:
        now = int(self._clock())
        signing = _part({"alg": "ES256", "kid": self._key_id}) + "." + _part(
            {"iss": self._team_id, "iat": now, "exp": now + SECRET_AGE, "aud": APPLE_ISSUER, "sub": client_id})
        signature = base64.urlsafe_b64encode(es256_sign(signing.encode("ascii"), self._secret)).rstrip(b"=").decode("ascii")
        return f"{signing}.{signature}"

    def exchange(self, client_id: str, code: str, subject: str) -> AppleGrant | None:
        """인가 코드 → 끊을 때 쓸 토큰. 로그인한 사람(subject)의 코드가 아니거나 실패하면 None(로그인은 그대로)."""
        try:
            answer = self._post(TOKEN_URL, {"client_id": client_id, "client_secret": self.client_secret(client_id),
                                            "code": code, "grant_type": "authorization_code"})
            claims = id_token_claims(str(answer.get("id_token") or ""), issuer=APPLE_ISSUER, audience=client_id, now=self._clock())
            token = answer.get("refresh_token")
            if claims["sub"] != subject:   # 남의 코드를 붙여 보냈다 — 남의 연결을 끊게 두지 않는다
                raise ProviderError("code belongs to another user")
            if not isinstance(token, str) or not token or len(token) > TOKEN_MAX:
                raise ProviderError("no refresh_token")
        except ProviderError as error:
            print(f"apple link: code exchange failed: {error}", flush=True)
            return None
        return AppleGrant(client_id, token)

    def revoke(self, grant: AppleGrant) -> bool:
        """연결 끊기 → 됐나. 이미 끊긴 토큰도 Apple 이 200 으로 답한다."""
        try:
            self._post_empty(REVOKE_URL, {"client_id": grant.client_id, "client_secret": self.client_secret(grant.client_id),
                                          "token": grant.refresh_token, "token_type_hint": "refresh_token"})
        except ProviderError as error:
            print(f"apple link: revoke failed: {error}", flush=True)
            return False
        print("apple link: revoked", flush=True)
        return True


def apple_link_from_config(config: MemberConfig, clock: Callable[[], float] = time.time) -> AppleLink | None:
    """설정 셋(APPLE_SIGNIN_KEY_FILE · APPLE_SIGNIN_KEY_ID · APPLE_TEAM_ID)이 다 있을 때만. 모양이 틀리면 찍고 끈다."""
    if not (config.apple_signin_key_pem and config.apple_signin_key_id and config.apple_team_id):
        return None
    try:
        return AppleLink(config.apple_signin_key_pem, config.apple_signin_key_id, config.apple_team_id, clock=clock)
    except ApnsError as error:
        print(f"apple link: off: {error}", flush=True)
        return None


def unlink_apple(link: AppleLink | None, removed: dict[str, Any]) -> None:
    """방금 지운 Apple 회원의 연결을 끊는다. removed: store 가 지우며 돌려준 줄(apple · apple_client · apple_token).
    Apple 회원이 아니면 아무것도 안 한다. 끊을 수 없으면 까닭만 찍는다(회원은 이미 지웠다)."""
    if not removed["apple"]:
        return
    if not removed["apple_token"]:
        print("apple link: revoke skipped: no saved token", flush=True)
    elif link is None:
        print("apple link: revoke skipped: not configured", flush=True)
    else:
        link.revoke(AppleGrant(removed["apple_client"], removed["apple_token"]))
