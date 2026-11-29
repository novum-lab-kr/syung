"""/api/course?station=<역 이름 | 역 id>: 역에서 내려 갈 곳(services/course.py). 바깥 자료가 실패해도 200(빈 places).
station 이 없으면 400 bad_station · 모르는 역 404 unknown_station · 이름이 겹치는 역(신촌 · 양평)은 400 ambiguous_station(id 로 다시).
/api/course/events: 오늘 하는 서울 문화행사 전체(지도 행사 층) — 늘 200(못 받았으면 빈 events)."""
from __future__ import annotations

from typing import TYPE_CHECKING, Any

from server.routes.errors import api_error

if TYPE_CHECKING:   # 타입만
    from server.services.runtime import Services


def course(services: Services, query: dict[str, list[str]]) -> tuple[dict[str, Any], int]:
    raw = query.get("station", [""])[0].strip()
    if not raw or len(raw) > 40:
        return api_error("bad_station", "station=역 이름(또는 역 id)이 필요해요"), 400
    station, count = services.course.find_station(raw)
    if station is None and count > 1:
        return api_error("ambiguous_station", "같은 이름의 역이 여럿이에요 — 역 id 로 물어 주세요"), 400
    if station is None:
        return api_error("unknown_station", "모르는 역이에요"), 404
    return services.course.course(station), 200


def events(services: Services, query: dict[str, list[str]]) -> tuple[dict[str, Any], int]:
    return services.course.events_today(), 200
