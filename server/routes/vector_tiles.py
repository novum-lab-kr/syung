"""GET <앞부분>{z}/{x}/{y}.pbf 벡터 타일 응답 하나 — 건물(routes/buildings.py) · 도로 면(routes/roads.py)이 같이 쓴다.

200 타일(application/x-protobuf · 받는 쪽이 gzip 을 받으면 Content-Encoding: gzip) · 204 빈 타일(그 줌 · 자리에 자료 없음)
· 400 bad_tile(주소 모양 · 범위가 틀림) · 503 unavailable(서버에 타일 파일이 없음 — 오류 모양 {"error":{"code","message"}}).
"""
from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING, Any

from server.routes.errors import api_error
from server.routes.response import Response

if TYPE_CHECKING:   # 타입만
    from server.services.vector_tiles import VectorTileService

CACHE = "public, max-age=86400"   # 자료는 달마다 바뀐다 — 하루 묵어도 된다


def _error(body: dict[str, Any], status: int) -> Response:
    return Response(status, body=json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode())


def serve(service: VectorTileService, prefix: str, path: str, accept_encoding: str,
          bad_address: dict[str, Any], unavailable: dict[str, Any]) -> Response:
    """path 는 쿼리를 뗀 주소(prefix 로 시작). bad_address · unavailable 은 그 주소의 400 · 503 오류 몸통
    (라우트가 api_error 로 글을 그대로 적어 만든다 — 다국어 시험이 그 글을 찾는다)."""
    found = re.fullmatch(re.escape(prefix) + r"(\d{1,2})/(\d{1,7})/(\d{1,7})\.pbf", path)
    if not found:
        return _error(bad_address, 400)
    zoom, x, y = (int(part) for part in found.groups())
    if zoom > 22 or x >= 1 << zoom or y >= 1 << zoom:
        return _error(api_error("bad_tile", "타일 번호가 그 줌의 범위 밖이에요"), 400)
    result = service.tile(zoom, x, y, "gzip" in accept_encoding.lower())
    if not result.found:
        return _error(unavailable, 503)
    if not result.data:
        return Response(204, kind="tile", cache=CACHE)
    return Response(200, kind="tile", body=result.data, content_type="application/x-protobuf", cache=CACHE,
                    encoding="gzip" if result.gzipped else "")
