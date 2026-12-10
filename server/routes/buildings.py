"""GET /api/buildings/{z}/{x}/{y}.pbf: 건물 벡터 타일(services/buildings.py). 로그인 없이 공개(앱 지도 웹뷰도 읽는다 — CORS 는 Caddy).

200 타일(application/x-protobuf · 받는 쪽이 gzip 을 받으면 Content-Encoding: gzip) · 204 빈 타일(그 줌 · 자리에 건물 없음)
· 400 bad_tile(주소 모양 · 범위가 틀림) · 503 unavailable(서버에 타일 파일이 없음 — 오류 모양 {"error":{"code","message"}}).
"""
from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING

from server.routes.errors import api_error
from server.routes.response import Response

if TYPE_CHECKING:   # 타입만
    from server.services.runtime import Services

PREFIX = "/api/buildings/"
_TILE = re.compile(r"/api/buildings/(\d{1,2})/(\d{1,7})/(\d{1,7})\.pbf")
CACHE = "public, max-age=86400"   # 자료는 달마다 바뀐다 — 하루 묵어도 된다


def _error(code: str, message: str, status: int) -> Response:
    return Response(status, body=json.dumps(api_error(code, message), ensure_ascii=False, separators=(",", ":")).encode())


def tile(services: Services, path: str, accept_encoding: str) -> Response:
    """path 는 쿼리를 뗀 주소(PREFIX 로 시작)."""
    found = _TILE.fullmatch(path)
    if not found:
        return _error("bad_tile", "주소는 /api/buildings/{z}/{x}/{y}.pbf 예요", 400)
    zoom, x, y = (int(part) for part in found.groups())
    if zoom > 22 or x >= 1 << zoom or y >= 1 << zoom:
        return _error("bad_tile", "타일 번호가 그 줌의 범위 밖이에요", 400)
    accepts_gzip = "gzip" in accept_encoding.lower()
    result = services.buildings.tile(zoom, x, y, accepts_gzip)
    if not result.found:
        return _error("unavailable", "건물 자료를 준비하지 못했어요", 503)
    if not result.data:
        return Response(204, kind="tile", cache=CACHE)
    return Response(200, kind="tile", body=result.data, content_type="application/x-protobuf", cache=CACHE,
                    encoding="gzip" if result.gzipped else "")
