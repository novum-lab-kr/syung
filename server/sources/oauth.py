"""로그인 제공자(카카오 · 구글 · Apple)의 토큰 · 사용자 정보 주소를 부른다. 바깥 HTTP 는 여기서만.

오류에는 상태 코드만 싣는다(응답 본문 · 보낸 값에는 인가 코드 · 시크릿 · 토큰이 있을 수 있다).
"""
from __future__ import annotations

import http.client
import json
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, cast

TIMEOUT = 8


class ProviderError(Exception):
    """제공자가 실패로 답했거나 닿지 않았다. 메시지는 안전한 고정 문구 + 상태 코드뿐."""


def _body(req: urllib.request.Request) -> bytes:
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as response:
            return response.read()
    except urllib.error.HTTPError as error:
        raise ProviderError(f"provider http {error.code}") from None
    except (urllib.error.URLError, OSError, ValueError, http.client.HTTPException) as error:   # 답이 중간에 끊긴 것까지
        raise ProviderError(f"provider unreachable: {type(error).__name__}") from None


def _json(req: urllib.request.Request) -> dict[str, Any]:
    raw = _body(req)
    try:
        body = json.loads(raw)
    except ValueError as error:
        raise ProviderError(f"provider unreachable: {type(error).__name__}") from None
    if not isinstance(body, dict):
        raise ProviderError("provider answer is not an object")
    return cast("dict[str, Any]", body)   # JSON 객체 — 키는 늘 글자


def _form(url: str, fields: dict[str, Any]) -> urllib.request.Request:
    data = urllib.parse.urlencode({key: value for key, value in fields.items() if value}).encode()
    return urllib.request.Request(url, data=data, method="POST",
                                  headers={"Content-Type": "application/x-www-form-urlencoded;charset=utf-8"})


def post_form(url: str, fields: dict[str, Any]) -> dict[str, Any]:
    """application/x-www-form-urlencoded 로 보내고 JSON 객체를 받는다(토큰 주소)."""
    return _json(_form(url, fields))


def post_form_empty(url: str, fields: dict[str, Any]) -> None:
    """post_form 과 같이 보내고 성공 상태만 본다(Apple /auth/revoke 는 200 에 본문이 없다)."""
    _body(_form(url, fields))


def get_bearer(url: str, access_token: str) -> dict[str, Any]:
    """Authorization: Bearer 로 GET(카카오 사용자 정보)."""
    return _json(urllib.request.Request(url, headers={"Authorization": f"Bearer {access_token}"}))


def get_json(url: str) -> dict[str, Any]:
    """그냥 GET(Apple 공개 열쇠 묶음 https://appleid.apple.com/auth/keys)."""
    return _json(urllib.request.Request(url, headers={"Accept": "application/json"}))
