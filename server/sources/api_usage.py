"""바깥 API 를 오늘 몇 번 불렀고 몇 번 실패했나(관리 화면 '서버 상태'). 하루 한도 장부가 없는 것만 센다 — 버스 · 지하철은 store 의 장부가 센다.

부르는 자리에서 `with track("kakao"):` 로 감싸면 끝날 때 한 번 센다. 메모리에서만 세니 요청이 느려지지 않고(파일은
jobs/api_usage.py 가 따로 쓴다), 세다가 난 오류는 삼킨다 — 원래 답과 예외는 그대로 나간다.
주소 · 키 · 검색어 · 좌표 · 오류 글은 받지도 남기지도 않는다. 실패는 아래 KINDS 가운데 하나로만 적는다.
"""
from __future__ import annotations

import http.client
import threading
import time
import urllib.error
from typing import TYPE_CHECKING, Any, cast

from server.clock import day_bounds

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

KEYS = ("kakao", "kma", "juso", "seoulOpen", "naru", "osrm", "apns", "fcm")
TIMEOUT, NETWORK, HTTP_4XX, HTTP_5XX = "timeout", "network", "http_4xx", "http_5xx"
BAD_RESPONSE = "bad_response"   # 답이 왔지만 읽을 수 없다
REJECTED = "rejected"           # 답 안의 결과 코드가 오류다(키 · 한도 · 요청 값)
KINDS = (TIMEOUT, NETWORK, HTTP_4XX, HTTP_5XX, BAD_RESPONSE, REJECTED)


def status_kind(status: int) -> str:
    """HTTP 상태 → 실패 종류."""
    if 400 <= status < 500:
        return HTTP_4XX
    return HTTP_5XX if 500 <= status < 600 else BAD_RESPONSE


def error_kind(error: BaseException) -> str:
    """예외 → 실패 종류(예외의 글은 보지 않는다)."""
    if isinstance(error, urllib.error.HTTPError):
        return status_kind(error.code)
    if isinstance(error, TimeoutError) or (isinstance(error, urllib.error.URLError) and isinstance(error.reason, TimeoutError)):
        return TIMEOUT
    return NETWORK if isinstance(error, (OSError, http.client.HTTPException)) else BAD_RESPONSE


class ApiUsage:
    """이름마다 {calls, failures(오늘 · 한국 날짜), lastSuccess, lastFailure(유닉스 초), lastFailureKind}."""

    def __init__(self, clock: Callable[[], float] = time.time):
        self._clock = clock
        self._lock = threading.Lock()
        self._rows: dict[str, dict[str, Any]] = {key: _blank() for key in KEYS}
        self._day = day_bounds(clock())[0]
        self._since = clock()
        self._revision = 0

    def _roll(self, now: float) -> None:
        """한국 날짜가 바뀌었으면 오늘 수를 0 으로(마지막 시각은 둔다). 잠근 채 부른다."""
        day = day_bounds(now)[0]
        if day != self._day:
            self._day = day
            for row in self._rows.values():
                row["calls"] = row["failures"] = 0

    def record(self, key: str, failure: str | None) -> None:
        """끝난 부름 하나. failure 는 KINDS 가운데 하나(None 이면 성공)."""
        with self._lock:
            now = self._clock()
            self._roll(now)
            row = self._rows[key]
            row["calls"] += 1
            if failure is None:
                row["lastSuccess"] = now
            else:
                row["failures"] += 1
                row["lastFailure"], row["lastFailureKind"] = now, failure if failure in KINDS else BAD_RESPONSE
            self._revision += 1

    def snapshot(self) -> dict[str, Any]:
        """지금 값의 사본: {"day", "since"(세기 시작), "revision", "rows": {이름: …}}."""
        with self._lock:
            self._roll(self._clock())
            return {"day": self._day, "since": self._since, "revision": self._revision,
                    "rows": {key: dict(row) for key, row in self._rows.items()}}

    def restore(self, saved: dict[str, Any]) -> None:
        """앞 프로세스가 남긴 값에서 이어 센다(첫 부름 전에 한 번). 모양이 틀린 값은 버린다."""
        with self._lock:
            now = self._clock()
            self._roll(now)
            since = _stamp(saved.get("since"), now)
            if since is None:
                return
            self._since = since
            raw: object = saved.get("rows")
            rows = cast("dict[str, Any]", raw) if isinstance(raw, dict) else {}
            for key, row in self._rows.items():
                found: object = rows.get(key)
                if not isinstance(found, dict):
                    continue
                old = cast("dict[str, Any]", found)
                calls, failures = old.get("calls"), old.get("failures")
                if saved.get("day") == self._day and type(calls) is int and type(failures) is int and 0 <= failures <= calls:
                    row["calls"], row["failures"] = calls, failures
                row["lastSuccess"] = _stamp(old.get("lastSuccess"), now)
                failed_at, kind = _stamp(old.get("lastFailure"), now), old.get("lastFailureKind")
                if failed_at is not None and kind in KINDS:
                    row["lastFailure"], row["lastFailureKind"] = failed_at, kind


def _blank() -> dict[str, Any]:
    return {"calls": 0, "failures": 0, "lastSuccess": None, "lastFailure": None, "lastFailureKind": None}


def _stamp(value: object, now: float) -> float | None:
    """저장된 유닉스 초(숫자가 아니거나 앞날이면 None)."""
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) and 0 < value <= now else None


USAGE = ApiUsage()   # 프로세스에 하나


class track:   # noqa: N801 — with 문에서 함수처럼 쓴다
    """부름 하나를 센다. 예외 없이 나가면 성공, 예외로 나가면 실패. 답 안의 오류 코드처럼 예외로 알 수 없는 것은 fail() · succeed() 로 적는다."""

    def __init__(self, key: str, usage: ApiUsage | None = None):
        self._key, self._usage = key, usage or USAGE
        self._said = self._skipped = False
        self._failure: str | None = None

    def fail(self, kind: str) -> None:
        self._said, self._failure = True, kind

    def succeed(self) -> None:
        """예외로 끝나도 성공이다(자료 없음처럼 서버가 제대로 답한 것)."""
        self._said, self._failure = True, None

    def skip(self) -> None:
        """세지 않는다(서버가 처리하지 않아 곧바로 다시 보내는 것)."""
        self._skipped = True

    def __enter__(self) -> track:
        return self

    def __exit__(self, _type: object, error: BaseException | None, _trace: object) -> None:
        if self._skipped:
            return
        try:
            self._usage.record(self._key, error_kind(error) if error is not None and not self._said else self._failure)
        except Exception:  # noqa: BLE001 — 세지 못해도 원래 요청은 그대로 된다
            pass
