"""서울 열린데이터광장 일반 Open API(openapi.seoul.go.kr:8088 — SEOUL_OPENAPI_KEY 「일반 인증키」).

주소 모양: /{키}/json/{서비스}/{시작}/{끝}/{거르기…} — 한 번에 최대 1,000건(시작 · 끝은 1부터).
답: {"<서비스>": {"list_total_count", "RESULT": {"CODE", "MESSAGE"}, "row": [...]}} · 자료가 없거나 키가 틀리면 {"RESULT": {...}} 만 온다
(2026-11-29 sample 키로 culturalEventInfo · VwsmTrdarSelngQq · TbgisTrdarRelm 실제 호출 확인 — 정상 INFO-000, 자료 없음 INFO-200).
https 는 열려 있지 않아(2026-11-29 :8088 · :443 모두 연결 실패) http 로 부른다 — 키가 평문 주소에 실린다.
키가 주소 안에 들어가니 주소 · 예외 원문을 로그에 찍지 않는다(SeoulOpenError 는 결과 코드만 든다).
"""
from __future__ import annotations

import json
import urllib.parse
import urllib.request
from typing import Any, cast

BASE = "http://openapi.seoul.go.kr:8088"
PAGE = 1000   # 한 번에 받는 최대 건수
OK, NO_DATA = "INFO-000", "INFO-200"


class SeoulOpenError(Exception):
    """열린데이터광장이 정상(INFO-000)이 아닌 결과 코드를 줬다(예 INFO-100 키 오류 · ERROR-336 범위). code 만 든다."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def fetch(key: str, service: str, start: int, end: int, *filters: str) -> tuple[int, list[dict[str, Any]]]:
    """한 쪽(start~end) 받기 → (전체 건수, 줄 목록). 자료 없음(INFO-200)은 (0, [])."""
    if not key:
        raise SeoulOpenError("NO_KEY")
    parts = [urllib.parse.quote(part, safe="") for part in (key, "json", service, str(start), str(end), *filters)]
    with urllib.request.urlopen(f"{BASE}/{'/'.join(parts)}/", timeout=20) as response:
        body: dict[str, Any] = json.load(response)
    block = cast("dict[str, Any]", body.get(service) or body)
    result = cast("dict[str, Any]", block.get("RESULT") or {})
    code = str(result.get("CODE") or "")
    if code == NO_DATA:
        return 0, []
    if code != OK:
        raise SeoulOpenError(code or "UNKNOWN")
    return int(block.get("list_total_count") or 0), list(block.get("row") or [])


def fetch_all(key: str, service: str, *filters: str, limit: int = 60000) -> list[dict[str, Any]]:
    """전부 받기(1,000건씩 끝까지 — limit 건에서 멈춘다)."""
    rows: list[dict[str, Any]] = []
    total, start = limit, 1
    while start <= min(total, limit):
        count, page = fetch(key, service, start, start + PAGE - 1, *filters)
        total = count
        if not page:
            break
        rows.extend(page)
        start += PAGE
    return rows
