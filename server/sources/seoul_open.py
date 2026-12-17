"""서울 열린데이터광장 일반 Open API(openapi.seoul.go.kr:8088 — SEOUL_OPENAPI_KEY 「일반 인증키」).

주소 모양: /{키}/json/{서비스}/{시작}/{끝}/{거르기…} — 한 번에 최대 1,000건(시작 · 끝은 1부터).
답: {"<서비스>": {"list_total_count", "RESULT": {"CODE", "MESSAGE"}, "row": [...]}} · 자료가 없거나 키가 틀리면 {"RESULT": {...}} 만 온다
(2026-11-29 sample 키로 culturalEventInfo · VwsmTrdarSelngQq · TbgisTrdarRelm 실제 호출 확인 — 정상 INFO-000, 자료 없음 INFO-200).
https 는 열려 있지 않아(2026-11-29 :8088 · :443 모두 연결 실패) http 로 부른다 — 키가 평문 주소에 실린다.
키가 주소 안에 들어가니 주소 · 예외 원문을 로그에 찍지 않는다(SeoulOpenError 는 결과 코드만 든다).
"""
from __future__ import annotations

import json
import re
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


PPLTN = "citydata_ppltn"
_CODE_SHAPE = re.compile(r"[A-Z]{1,8}-\d{1,4}")


def _fetch_city(key: str, service: str, code: str) -> dict[str, Any] | None:
    """도시데이터 한 장소의 답 전체(자료 없음 INFO-200 은 None). 오류는 json 을 달라 해도 XML 로 와서 JSON 이 아니면 SeoulOpenError("NOT_JSON")."""
    if not key:
        raise SeoulOpenError("NO_KEY")
    parts = [urllib.parse.quote(part, safe="") for part in (key, "json", service, "1", "5", code)]
    with urllib.request.urlopen(f"{BASE}/{'/'.join(parts)}/", timeout=10) as response:
        raw = response.read()
    try:
        body = json.loads(raw)
    except ValueError:
        raise SeoulOpenError("NOT_JSON") from None
    if not isinstance(body, dict):
        raise SeoulOpenError("NOT_JSON")
    body = cast("dict[str, Any]", body)
    result = body.get("RESULT")
    code_text = str(cast("dict[str, Any]", result).get("RESULT.CODE") or "") if isinstance(result, dict) else ""
    if code_text == NO_DATA:
        return None
    if code_text != OK:
        # 평문 http 라 중간에서 바뀐 글자가 로그로 가지 않게 코드 모양(INFO-100 · ERROR-500 …)만 그대로 둔다
        raise SeoulOpenError(code_text if _CODE_SHAPE.fullmatch(code_text) else "UNKNOWN")
    return body


def fetch_ppltn(key: str, code: str) -> dict[str, Any] | None:
    """서울시 실시간 인구데이터(OA-21778) 한 장소 — 장소 코드(POI…) 하나에 한 번 부른다(한 번에 한 장소만 된다).
    답 모양은 다른 서비스와 다르다: {"SeoulRtd.citydata_ppltn": [줄], "RESULT": {"RESULT.CODE", "RESULT.MESSAGE"}}
    (2026-12-01 sample 키로 확인). 자료 없음(INFO-200)은 None.
    부른 코드와 받은 AREA_CD 가 같은지는 부르는 쪽이 본다(sample 키는 늘 POI009 만 준다)."""
    body = _fetch_city(key, PPLTN, code)
    rows = body.get(f"SeoulRtd.{PPLTN}") if body else None
    if not isinstance(rows, list) or not rows or not isinstance(rows[0], dict):
        return None
    return cast("dict[str, Any]", rows[0])


def fetch_city_events_eng(key: str, code: str) -> list[dict[str, Any]]:
    """서울시 실시간 도시데이터 영문(OA-22714 · 다시 쓸 때 출처 표시) 한 장소의 문화행사 줄: EVENT_NM · EVENT_PLACE · URL(문화포털 cultcode 가 든다) …
    {"CITYDATA": {"EVENT_STTS": [줄]}, "RESULT": {…}} (2026-12-17 sample 키로 확인). 자료가 없으면 빈 목록."""
    body = _fetch_city(key, "citydata_eng", code)
    city = body.get("CITYDATA") if body else None
    rows = cast("dict[str, Any]", city).get("EVENT_STTS") if isinstance(city, dict) else None
    return [cast("dict[str, Any]", row) for row in cast("list[Any]", rows) if isinstance(row, dict)] if isinstance(rows, list) else []
