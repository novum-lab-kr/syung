"""/api/fun-places: 서울 즐길 곳 목록(지도 층) — 늘 200(아직 못 받았으면 빈 places).
/api/fun-places/detail?id=<장소 id>: 장소 하나(주소 · 소개). id 가 없으면 400 bad_place · 모르는 id 는 404 unknown_place."""
from __future__ import annotations

from typing import TYPE_CHECKING, Any

from server.routes.errors import api_error

if TYPE_CHECKING:   # 타입만
    from server.services.runtime import Services


def places(services: Services, query: dict[str, list[str]]) -> tuple[dict[str, Any], int]:
    return services.fun_places.places(), 200


def detail(services: Services, query: dict[str, list[str]]) -> tuple[dict[str, Any], int]:
    place_id = query.get("id", [""])[0].strip()
    if not place_id or len(place_id) > 100:
        return api_error("bad_place", "id=장소 id 가 필요해요"), 400
    body = services.fun_places.detail(place_id)
    return (body, 200) if body else (api_error("unknown_place", "모르는 장소예요"), 404)
