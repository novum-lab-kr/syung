"""버그 신고(누구나 · 2026-12-22 계획서 plans/task/20261222-syung-be-슝-앱-버그-신고-…md 「공통 스펙」 · 「legal 답」).

사용자가 앱 메뉴 「버그 신고」에서 쓴 글과 폰에 쌓인 최근 7일 앱 사용 기록을 받아 둔다. 자동으로 오지 않는다(사용자가 보낼 때만).
- 본문 {text, privacyVersion, location?, locationTermsVersion?, app?, log?} — 모양은 clean_report. 모르는 칸 · 사건 종류는 버린다.
- location 이 true 가 아니면 좌표(lat · lng · acc)와 gps 사건을 버린다(위치 체크는 따로 받는 동의 — legal 답 결론 1).
  true 면 그때 보여 준 위치약관 판 locationTermsVersion 이 있어야 한다. 처리방침 판 privacyVersion 은 늘 있어야 한다
  (「나중에 못 고치는 설계」 — 그 신고가 어떤 고지 · 동의로 왔는지 남기는 유일한 근거).
- 로그인했으면 회원번호(memberId)를 붙인다(사용자 결정 r3). 탈퇴하면 그 회원 신고를 통째로 지운다(forget_member · legal 답 결론 3).
- 받은 날부터 KEEP_DAYS 일 뒤 지운다(prune · jobs/debug_prune.py 가 날짜 바뀔 때 부른다 — 사용자 결정 r2 · 처리방침 약속).
- 남용 한도: 주소 하나 1시간 PER_ADDRESS 건 · 전체 1시간 PER_HOUR 건 · 저장 MAX_BYTES 넘으면 받지 않는다. 주소는 세기에만 쓰고 남기지 않는다.
- 관리 화면에서 신고 하나를 열면 관리 기록(admin_log)에 남긴다(log_view — 기록을 못 남기면 보여 주지 않는다).
"""
from __future__ import annotations

import ipaddress
import json
import math
import re
import secrets
import threading
import time
from collections import deque
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any, cast

from server.clock import KST
from server.store.bug_reports import REPORT_ID

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    from server.store.bug_reports import BugReportStore

KEEP_DAYS = 90               # 받은 신고를 두는 날 수(사용자 결정 r2 2026-12-22 · 처리방침에 적는 약속 — 바꾸면 방침도)
BODY_BYTES = 1024 * 1024     # 본문 상한(넘으면 읽지 않고 413)
TEXT_MOST = 2000             # 신고 글 글자 수
EVENTS_MOST = 5000           # 사건 수 — 넘으면 최근 것만 남긴다
PER_ADDRESS = 5              # 주소 하나 · 1시간
PER_HOUR = 100               # 전체 · 1시간
MAX_BYTES = 500 * 1024 * 1024   # 저장 전체 상한(넘으면 503)
CLIENTS_MAX = 10000          # 한도를 세는 주소 수 상한(넘치면 비운다 — 메모리가 끝없이 늘지 않게)
PAGE_SIZE = 50
VERSION = re.compile(r"[0-9A-Za-z._-]{1,32}")   # 처리방침 · 위치약관 판(위치 동의 termsVersion 과 같은 모양)

APP_FIELDS = ("version", "build", "os", "osVersion", "model", "lang", "mapMode")
# 사건 종류 → 남기는 글자 칸(최대 글자 수). 숫자 칸은 NUMBERS, 좌표 칸은 PLACE. 여기 없는 종류 · 칸은 버린다
KINDS: dict[str, dict[str, int]] = {
    "app": {"state": 10},
    "screen": {"name": 60, "op": 10},
    "tap": {"id": 60},
    "nav": {"op": 10},
    "stall": {"where": 10},
    "error": {"src": 10, "msg": 300, "stack": 1000},
    "ride": {"phase": 20, "line": 40, "station": 60},
    "gps": {},
    "mem": {},
    "net": {"path": 200},
    "mode": {"name": 30},
}
NUMBERS = {"stall": ("ms",), "net": ("status", "ms")}
PLACE_KINDS = ("ride", "gps")   # 좌표 칸 lat · lng · acc 를 받을 수 있는 종류
STACK_LINES = 5
NUMBER_MOST = 1e15           # 숫자 칸 절댓값 상한(폰 시각 ms 가 약 1.8e12) — 넘으면 버린다(309자리 정수로 저장이 부푸는 것 막기)
# 오류 글 · 쌓인 자리 속 URL 의 쿼리 · 조각(검색어 · 좌표가 들어 있다 — 스펙 6절). 앞에 글자가 붙은 ? · # 부터 빈칸 전까지
QUERY = re.compile(r"(?<=\S)[?#][^\s'\"<>()]+")


class BugReportError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def _bad(message: str) -> BugReportError:
    return BugReportError(400, "bad_request", message)


def _number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if isinstance(value, int) and abs(value) > NUMBER_MOST:   # 아주 큰 정수는 float 로 못 바꾼다(OverflowError)
        return None
    number = float(value)
    return number if math.isfinite(number) and abs(number) <= NUMBER_MOST else None


def _clean_text(value: str) -> str:
    """짝 없는 서로게이트(\\ud800 등)는 utf-8 로 못 쓰니 '?' 로 바꾼다."""
    return value.encode("utf-8", "replace").decode("utf-8")


def _short(value: object, most: int) -> str | None:
    return _clean_text(value[:most]) if isinstance(value, str) else None


def _version(fields: dict[str, Any], key: str) -> str:
    value = fields.get(key)
    if not isinstance(value, str) or not VERSION.fullmatch(value):
        raise _bad(f"{key} 는 32자까지 영문 · 숫자 · . _ - 예요")
    return value


def clean_event(raw: object, location: bool) -> dict[str, Any] | None:
    """사건 하나 → 남길 모양. 모르는 종류 · 시각 없음 · (위치 체크 안 함) gps 는 None(버린다)."""
    if not isinstance(raw, dict):
        return None
    fields = cast("dict[str, Any]", raw)
    kind, at = fields.get("k"), _number(fields.get("t"))
    if not isinstance(kind, str) or kind not in KINDS or at is None or (kind == "gps" and not location):
        return None
    event: dict[str, Any] = {"t": int(at), "k": kind}
    for key, most in KINDS[kind].items():
        text = _short(fields.get(key), most)
        if text is None:
            continue
        if key == "path":   # 검색어 · 좌표가 든 쿼리 · 조각은 뗀다
            text = re.split(r"[?#]", text, maxsplit=1)[0]
        elif key in ("msg", "stack"):   # 오류 글 속 URL 쿼리도(위치 체크를 안 해도 좌표가 남지 않게)
            text = QUERY.sub("", text)
        if key == "stack":
            text = "\n".join(text.splitlines()[:STACK_LINES])
        event[key] = text
    for key in NUMBERS.get(kind, ()):
        value = _number(fields.get(key))
        if value is not None:
            event[key] = int(value) if key == "status" else round(value)
    count = fields.get("n")
    if isinstance(count, int) and not isinstance(count, bool) and 1 < count <= 1_000_000:   # 1초 안에 되풀이된 같은 사건 수
        event["n"] = count
    if location and kind in PLACE_KINDS:
        lat, lng, acc = _number(fields.get("lat")), _number(fields.get("lng")), _number(fields.get("acc"))
        if lat is not None and lng is not None and -90 <= lat <= 90 and -180 <= lng <= 180:
            event["lat"], event["lng"] = round(lat, 5), round(lng, 5)
            if acc is not None and acc >= 0:
                event["acc"] = round(acc, 1)
        elif kind == "gps":   # 좌표 없는 위치 사건은 뜻이 없다
            return None
    return event


def clean_report(body: object) -> dict[str, Any]:
    """본문 → {text, privacyVersion, location, locationTermsVersion?, app, log}. 틀리면 BugReportError(400)."""
    if not isinstance(body, dict):
        raise _bad("본문은 JSON 묶음이에요")
    fields = cast("dict[str, Any]", body)
    text = fields.get("text")
    if not isinstance(text, str) or not text.strip():
        raise _bad("신고 글(text)이 없어요")
    text = _clean_text(text.strip())
    if len(text) > TEXT_MOST:
        raise _bad(f"신고 글은 {TEXT_MOST}자까지예요")
    location = fields.get("location", False)
    if not isinstance(location, bool):
        raise _bad("location 은 true · false 예요")
    report: dict[str, Any] = {"text": text, "privacyVersion": _version(fields, "privacyVersion"), "location": location}
    if location:
        report["locationTermsVersion"] = _version(fields, "locationTermsVersion")
    app: object = fields.get("app", {})
    if not isinstance(app, dict):
        raise _bad("app 은 묶음이에요")
    app_fields = cast("dict[str, Any]", app)
    report["app"] = {key: value for key in APP_FIELDS if (value := _short(app_fields.get(key), 40)) is not None}
    log: object = fields.get("log", [])
    if not isinstance(log, list):
        raise _bad("log 는 목록이에요")
    events = [found for item in cast("list[object]", log)[-EVENTS_MOST:] if (found := clean_event(item, location)) is not None]
    report["log"] = events
    return report


def _address_key(address: str) -> str:
    """한도를 세는 열쇠 — IPv6 는 /64 로 묶는다(한 회선이 주소를 바꿔 가며 한도를 피하지 못하게)."""
    try:
        found = ipaddress.ip_address(address)
    except ValueError:
        return address
    if isinstance(found, ipaddress.IPv6Address):
        if found.ipv4_mapped is not None:
            return str(found.ipv4_mapped)
        return str(ipaddress.IPv6Network(f"{found}/64", strict=False))
    return str(found)


class BugReportService:
    def __init__(self, store: BugReportStore, *, log_view: Callable[[str, int | None, str], None] | None = None,
                 clock: Callable[[], float] = time.time):
        """log_view(행동, 회원번호 | None, 신고 번호): 관리 기록(admin_log)에 한 줄 — 없으면 관리 열람을 막는다(시험은 가짜를 넣는다)."""
        self.store, self.log_view, self.clock = store, log_view, clock
        self._lock = threading.Lock()
        self._recent: deque[float] = deque()
        self._addresses: dict[str, deque[float]] = {}

    # ---- 받기 ----
    def allow(self, address: str) -> None:
        """본문을 읽기 전에: 한도를 넘으면 BugReportError(429 · 503). 넘지 않으면 이 주소의 요청을 센다.
        전체 한도는 저장한 신고만 센다(submit) — 본문 없는 요청만으로 모두의 한도를 다 쓰지 못하게."""
        now = self.clock()
        key = _address_key(address)
        with self._lock:
            while self._recent and now - self._recent[0] >= 3600:
                self._recent.popleft()
            if len(self._addresses) > CLIENTS_MAX:
                self._addresses.clear()
            mine = self._addresses.setdefault(key, deque())
            while mine and now - mine[0] >= 3600:
                mine.popleft()
            if len(self._recent) >= PER_HOUR or len(mine) >= PER_ADDRESS:
                raise BugReportError(429, "limit", "신고가 너무 많아요. 잠시 뒤 다시 보내 주세요")
            mine.append(now)
        if self.store.total_bytes() >= MAX_BYTES:
            raise BugReportError(503, "unavailable", "지금은 신고를 받을 수 없어요. 잠시 뒤 다시 보내 주세요")

    def submit(self, raw: bytes, member_id: int | None) -> dict[str, Any]:
        """본문 바이트 → {id}. 틀리면 BugReportError(400)."""
        try:
            body: object = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, ValueError, RecursionError):   # 아주 깊은 중첩도 400
            raise _bad("본문은 JSON 이에요") from None
        report = clean_report(body)
        now = self.clock()
        day = datetime.fromtimestamp(now, KST).strftime("%Y%m%d")
        report_id = f"{day}-{secrets.token_hex(4)}"
        saved = {"id": report_id, "at": int(now), "memberId": member_id} | report
        row = {"id": report_id, "at": int(now), "text": report["text"][:80], "app": report["app"], "events": len(report["log"]),
               "memberId": member_id, "location": report["location"], "privacyVersion": report["privacyVersion"]}
        if len(json.dumps(saved, ensure_ascii=False, separators=(",", ":")).encode()) > BODY_BYTES:   # 이스케이프로 부푼 것
            raise BugReportError(413, "too_large", "신고 기록이 너무 커요")
        with self._lock:   # 전체 한도는 저장 직전에 한 번 더 본다(동시에 온 요청)
            while self._recent and now - self._recent[0] >= 3600:
                self._recent.popleft()
            if len(self._recent) >= PER_HOUR:
                raise BugReportError(429, "limit", "신고가 너무 많아요. 잠시 뒤 다시 보내 주세요")
            self._recent.append(now)
        self.store.save(saved, row)
        return {"id": report_id}

    # ---- 관리 화면 ----
    def recent(self, day: str, page: int) -> dict[str, Any]:
        """그날(기본 오늘) 신고 목록 — 최근 것 먼저 · PAGE_SIZE 씩. 좌표 · 기록 본문은 싣지 않는다(열람 기록 없이 보이는 칸만)."""
        today = datetime.fromtimestamp(self.clock(), KST).strftime("%Y%m%d")
        day = day or today
        rows = list(reversed(self.store.rows(day)))
        page = max(page, 1)
        days = sorted(set(self.store.days()) | {today}, reverse=True)
        return {"day": day, "days": days, "total": len(rows), "page": page, "pageSize": PAGE_SIZE,
                "reports": rows[(page - 1) * PAGE_SIZE: page * PAGE_SIZE]}

    def _log(self, action: str, report: dict[str, Any]) -> None:
        if self.log_view is None:
            raise OSError("관리 기록을 남길 곳이 없어요")
        member = report.get("memberId")
        self.log_view(action, member if isinstance(member, int) else None, str(report.get("id")))

    def open(self, report_id: str) -> dict[str, Any] | None:
        """신고 하나 전부(글 · 앱 · 기록 · 좌표). 보여 주기 전에 관리 기록을 남긴다 — 못 남기면 OSError · MemberDbError 그대로."""
        if not REPORT_ID.fullmatch(report_id):
            return None
        report = self.store.read(report_id)
        if report is None:
            return None
        self._log("bug_report_view", report)
        return report

    def delete(self, report_id: str) -> bool:
        """관리 화면에서 지우기(글에 남의 개인정보가 적혔을 때 등) — 지우기 전에 관리 기록을 남긴다."""
        report = self.store.read(report_id) if REPORT_ID.fullmatch(report_id) else None
        if report is None:
            return False
        self._log("bug_report_delete", report)
        return self.store.delete(report_id)

    # ---- 지우기 ----
    def forget_member(self, member_id: int) -> int:
        """탈퇴한 회원의 신고를 모두 지운다 → 지운 수."""
        return self.store.delete_member(member_id)

    def prune(self) -> int:
        """KEEP_DAYS 일보다 오래된 신고를 지운다 → 지운 수. 오늘이 1일째다(디버깅 기록 prune 과 같은 셈)."""
        oldest = (datetime.fromtimestamp(self.clock(), KST) - timedelta(days=KEEP_DAYS - 1)).strftime("%Y%m%d")
        return self.store.remove_before(oldest)
