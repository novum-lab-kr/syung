"""버그 신고(services/bug_reports.py · 2026-12-22 계획서 20261222-syung-be-슝-앱-버그-신고). /api 를 뗀 /bug-reports 도 받는다.

보내기(누구나 · 로그인 없이 · 바꾸는 요청이라 X-Requested-With: syung):
POST   /api/bug-reports   {text, privacyVersion, location?, locationTermsVersion?, app?, log?}(1 MB 까지)
                          → 201 {id} · 400 bad_request · 403 forbidden · 413 too_large · 429 limit · 503 unavailable
                          로그인했으면(앱 Authorization: Bearer · 웹 세션 쿠키) 회원번호를 붙인다 — 토큰이 틀려도 401 없이 받는다
관리(주인 쿠키 — http.py 가 먼저 본다 · 바깥 주소 /api/admin/… 를 Caddy 가 /admin/… 로 넘긴다):
GET    /admin/bug-reports?day=YYYYMMDD&page=   → 200 {day, days, total, page, pageSize, reports:[목록 줄]}
GET    /admin/bug-reports/<번호>                → 200 받은 것 전부 · 404 — 볼 때 관리 기록(admin_log)에 남긴다
DELETE /admin/bug-reports/<번호>                → 204 · 404 (X-Requested-With: syung)
"""
from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING, Any

from server.errors import MemberDbError
from server.routes.errors import api_error
from server.routes.members import CSRF_HEADER, CSRF_VALUE, session_token
from server.routes.response import Response
from server.services.bug_reports import BODY_BYTES, BugReportError

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable
    from email.message import Message

    from server.services.bug_reports import BugReportService
    from server.services.members import MemberService

    ReadBody = Callable[[int], "bytes | None"]

BASE = "/bug-reports"
ADMIN_ITEM = re.compile(r"/bug-reports/([^/]{1,40})")
DAY = re.compile(r"[0-9]{8}")


def report_path(path: str) -> bool:
    """/api/bug-reports · /bug-reports 인지(쿼리 뗀 주소)."""
    return path in ("/api" + BASE, BASE)


def is_admin_path(path: str) -> bool:
    """/admin 을 뗀 주소가 신고 관리 주소인지."""
    return path == BASE or ADMIN_ITEM.fullmatch(path) is not None


def _json(body: dict[str, Any], status: int = 200) -> Response:
    return Response(status, body=json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode())


def _error(status: int, code: str, message: str) -> Response:
    return _json(api_error(code, message), status)


def _member_id(members: Callable[[], MemberService], headers: Message) -> int | None:
    """로그인했으면 회원번호. 꺼짐 · 틀린 토큰 · DB 를 못 쓰면 None(신고는 그대로 받는다)."""
    token = session_token(headers)
    if not token:
        return None
    try:
        service = members()
        return service.user_id(token) if service.enabled else None
    except (OSError, MemberDbError):
        return None


def submit(service: Callable[[], BugReportService], members: Callable[[], MemberService], method: str, headers: Message,
           read_body: ReadBody, address: str) -> Response:
    """POST /api/bug-reports. 머리말 · 한도부터 보고 본문을 읽는다. address 는 한도 세기에만(남기지 않는다)."""
    if method != "POST":
        return _error(405, "method_not_allowed", "이 주소에서 할 수 없는 요청이에요")
    if headers.get(CSRF_HEADER) != CSRF_VALUE:
        return _error(403, "forbidden", "이 요청은 슝 화면에서만 할 수 있어요")
    reports = service()
    try:
        reports.allow(address)
        raw = read_body(BODY_BYTES)
        if raw is None:
            return _error(413, "too_large", "본문이 없거나 너무 커요")
        return _json(reports.submit(raw, _member_id(members, headers)), 201)
    except BugReportError as error:
        return _error(error.status, error.code, error.message)
    except OSError:   # 저장 자리를 못 쓴다 — 경로는 밖으로 내지 않는다
        return _error(503, "unavailable", "지금은 신고를 받을 수 없어요. 잠시 뒤 다시 보내 주세요")


def _first(query: dict[str, list[str]], key: str) -> str:
    return (query.get(key) or [""])[0]


def admin(service: BugReportService, method: str, path: str, query: dict[str, list[str]], headers: Message) -> Response:
    """관리 주소(주인 쿠키는 부르는 쪽이 이미 봤다)."""
    if method == "DELETE" and headers.get(CSRF_HEADER) != CSRF_VALUE:
        return _error(403, "forbidden", "이 요청은 관리 화면에서만 할 수 있어요")
    try:
        if path == BASE and method == "GET":
            day, page = _first(query, "day"), _first(query, "page")
            if day and not DAY.fullmatch(day):
                return _error(400, "bad_request", "day 는 YYYYMMDD 예요")
            return _json(service.recent(day, int(page) if page.isascii() and page.isdigit() and len(page) <= 6 else 1))
        item = ADMIN_ITEM.fullmatch(path)
        if item and method == "GET":
            report = service.open(item.group(1))
            return _json(report) if report is not None else _error(404, "not_found", "없는 신고예요")
        if item and method == "DELETE":
            return Response(204, kind="empty") if service.delete(item.group(1)) else _error(404, "not_found", "없는 신고예요")
        return _error(405, "method_not_allowed", "이 주소에서 할 수 없는 요청이에요")
    except (OSError, MemberDbError):   # 신고 파일 · 관리 기록(회원 DB)을 못 쓴다 — 기록을 못 남기면 보여 주지 않는다
        return _error(503, "unavailable", "신고를 잠시 볼 수 없어요")
