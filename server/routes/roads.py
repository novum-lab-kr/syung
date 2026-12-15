"""GET /api/roads/{z}/{x}/{y}.pbf: 도로 면 벡터 타일(services/roads.py — 심시티 실제 폭 도로). 로그인 없이 공개(앱 지도 웹뷰도 읽는다 — CORS 는 Caddy).

응답 모양은 routes/vector_tiles.py(200 · 204 · 400 bad_tile · 503 unavailable · 판 주소 <판>/{z}/{x}/{y}.pbf · tiles.json).
"""
from __future__ import annotations

from typing import TYPE_CHECKING

from server.routes.errors import api_error
from server.routes.vector_tiles import serve

if TYPE_CHECKING:   # 타입만
    from server.routes.response import Response
    from server.services.runtime import Services

PREFIX = "/api/roads/"
BAD_ADDRESS = api_error("bad_tile", "주소는 /api/roads/{z}/{x}/{y}.pbf 예요")
UNAVAILABLE = api_error("unavailable", "도로 자료를 준비하지 못했어요")


def tile(services: Services, path: str, accept_encoding: str) -> Response:
    """path 는 쿼리를 뗀 주소(PREFIX 로 시작)."""
    return serve(services.roads, PREFIX, path, accept_encoding, BAD_ADDRESS, UNAVAILABLE)
