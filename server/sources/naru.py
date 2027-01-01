"""나루 서버(naru-server)의 지도 범위 장소 API — 나루가 한국관광공사 TourAPI 에서 모은 장소. 로그인 · 키 없이 읽는다.

계약: naru-server docs/openapi.yaml 0.12.0 의 GET /v1/heritage/map(2026-12-22 확인)
- minLat · maxLat · minLng · maxLng 필수(경계 포함) · limit 최대 500 · offset 으로 이어 받기
- 답 {"total", "items":[{id, kind, name{ko,en,ja}, region, location{lat,lng}, image{url,thumbnailUrl,license}|null, seasons, address{…}, overview{…}}]}
  공식 출처에 없는 언어는 null. 자료는 하루 한 번(04:00 KST 무렵) 바뀐다.
"""
from __future__ import annotations

import json
import urllib.parse
import urllib.request
from typing import Any, cast

from server.sources.api_usage import track

PAGE = 500          # 한 번에 받는 최대 건수(계약)
MAX_PLACES = 10000  # 이보다 많다고 하면 받지 않는다(잘못된 답에 끝없이 돌지 않게)


class NaruError(Exception):
    """나루 답이 계약과 다르다. code 만 든다."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def fetch_page(api_url: str, box: tuple[float, float, float, float], offset: int) -> tuple[int, list[dict[str, Any]]]:
    """좌표 상자(남 · 북 · 서 · 동) 안 장소 한 쪽 → (전체 건수, 장소 목록)."""
    south, north, west, east = box
    query = urllib.parse.urlencode({"minLat": south, "maxLat": north, "minLng": west, "maxLng": east, "limit": PAGE, "offset": offset})
    request = urllib.request.Request(f"{api_url}/v1/heritage/map?{query}", headers={"User-Agent": "syung-fun-places/1.0"})
    with track("naru"):
        with urllib.request.urlopen(request, timeout=20) as response:
            raw: object = json.load(response)
        if not isinstance(raw, dict):
            raise NaruError("BAD_BODY")
        body = cast("dict[str, Any]", raw)
        total, items = body.get("total"), body.get("items")
        if not isinstance(total, int) or not isinstance(items, list):
            raise NaruError("BAD_BODY")
    return total, [cast("dict[str, Any]", item) for item in cast("list[Any]", items) if isinstance(item, dict)]


def fetch_places(api_url: str, box: tuple[float, float, float, float]) -> list[dict[str, Any]]:
    """상자 안 장소 전부(쪽마다 이어 받는다). 받는 사이 나루 자료가 바뀌어 건수가 안 맞으면 NaruError — 반쪽 목록을 쓰지 않는다."""
    places: dict[str, dict[str, Any]] = {}
    offset = 0
    while True:
        total, page = fetch_page(api_url, box, offset)
        if total > MAX_PLACES:
            raise NaruError("TOO_MANY")
        places.update({str(item.get("id")): item for item in page})
        offset += PAGE
        if offset >= total or not page:
            break
    if len(places) != total:
        raise NaruError("INCOMPLETE")
    return list(places.values())
