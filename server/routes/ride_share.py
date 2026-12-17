"""타고 가기 위치 공유 링크(services/ride_share.py · 2026-12-04 계획서 20261204). /api 를 뗀 /ride/share 도 받는다.

보내는 사람(로그인 — 앱 Authorization: Bearer <토큰> · 웹 세션 쿠키. 바꾸는 요청은 X-Requested-With: syung):
POST   /api/ride/share        {to, plan:{legs, arrives?}, leg?, step?, trainNo?, hold?, alightAt?}(PUT /api/ride/activity 와 같은 모양 · 좌표 칸은 버린다)
                               → 201 {id, url, expiresAt} · 400 bad_request · 401 login · 404 not_found(꺼짐) · 429 limit
                               내 앞 공유는 끝난다(한 사람에 하나)
PUT    /api/ride/share        같은 본문 → 200 {ok, expiresAt} — 지금 공유의 길 · 자리 바로잡기 · 404 not_found(지금 공유 없음)
                               + arrived?: true(폰이 실제로 도착 — 바로 「도착」으로 끝냄 · 도착 시각 = 받은 때 · 2026-12-10) · bool 아니면 400
DELETE /api/ride/share        → 204(지금 공유 끄기 · 없어도 204)
GET    /api/ride/share        → 200 {enabled, share: {createdAt, expiresAt} | null}(로그인 안 했으면 share null · 401 아님)
                               + kakaoKey(카카오 JavaScript 키 · KAKAO_JS_KEY 가 있을 때만 · 로그인 상관없이)
받는 사람(로그인 없음):
GET    /api/ride/share/<번호>  → 200 {ok, status, …}(services/ride_share.py share_view · arrivesAt 은 status 가 ride 면 지금 구간
                               내릴 역 시각 · 아니면 목적지 시각) · 없는 · 끝난 번호는 {ok, status:"ended"} ·
                               429 limit
"""
from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING, Any

from server.errors import MemberDbError
from server.routes.errors import api_error
from server.routes.members import CSRF_HEADER, CSRF_VALUE, session_token
from server.routes.response import Response
from server.services.ride_share import RideShareError

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable
    from email.message import Message

    from server.services.members import MemberService
    from server.services.ride_share import RideShareService

    ReadBody = Callable[[int], "bytes | None"]

BASE = "/ride/share"
ITEM = re.compile(r"/ride/share/([^/]{1,64})")
BODY_LIMIT = 256 * 1024   # 길(구간 · 역 번호) — PUT /api/ride/activity 와 같다


def share_path(path: str) -> str | None:
    """/api/ride/share[/…] · /ride/share[/…] → /ride/share[/…]. 아니면 None."""
    bare = path[4:] if path.startswith("/api/") else path
    return bare if bare == BASE or bare.startswith(BASE + "/") else None


def _json(body: dict[str, Any], status: int = 200) -> Response:
    return Response(status, body=json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode())


def _error(status: int, code: str, message: str) -> Response:
    return _json(api_error(code, message), status)


def handle(service: Callable[[], RideShareService], members: Callable[[], MemberService], method: str, path: str, headers: Message,
           read_body: ReadBody, address: str = "") -> Response | None:
    """공유 주소면 응답, 아니면 None. 서비스는 부를 때 꺼낸다. address: 요청한 쪽(조회 한도의 열쇠 · 찍지 않는다)."""
    bare = share_path(path.split("?", 1)[0])
    if bare is None:
        return None
    item = ITEM.fullmatch(bare)
    try:
        if item and method == "GET":
            return _json(service().view(item.group(1), address))
        if bare != BASE or method not in ("GET", "POST", "PUT", "DELETE"):
            return _error(404, "not_found", "없는 주소예요")
        if method != "GET" and headers.get(CSRF_HEADER) != CSRF_VALUE:
            return _error(403, "forbidden", "이 요청은 슝 화면에서만 할 수 있어요")
        return _owner(service(), members(), method, headers, read_body)
    except RideShareError as error:
        return _error(error.status, error.code, error.message)
    except (OSError, MemberDbError):   # 회원 DB 를 못 쓴다 — 내용(경로 · SQL)은 밖으로 내지 않는다
        return _error(503, "unavailable", "위치 공유를 잠시 쓸 수 없어요")


def _owner(shares: RideShareService, members: MemberService, method: str, headers: Message, read_body: ReadBody) -> Response:
    """보내는 사람 주소. 로그인부터 보고 본문을 읽는다."""
    user_id = members.user_id(session_token(headers)) if members.enabled else None
    me = members.me(user_id) if user_id else None
    if method == "GET":
        return _json(shares.mine(user_id if me else None))
    if not shares.enabled:
        return _error(404, "not_found", "위치 공유가 꺼져 있어요")
    if me is None or user_id is None:
        return _error(401, "login", "로그인이 필요해요")
    if method == "DELETE":
        shares.stop(user_id)
        return Response(204, kind="empty")
    raw = read_body(BODY_LIMIT)
    if raw is None:
        return _error(413, "too_large", "본문이 없거나 너무 커요")
    try:
        body = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return _error(400, "bad_request", "본문은 JSON 이에요")
    if method == "POST":
        return _json(shares.create(user_id, str(me.get("name", "")), body), 201)
    return _json(shares.update(user_id, body))
