"""벡터 타일 주소 셋 — 건물(routes/buildings.py) · 도로 면(routes/roads.py) · 가게(routes/shops.py)가 같이 쓴다.

GET <앞부분>{z}/{x}/{y}.pbf          타일(처음부터 있던 주소 · 하루 캐시)
GET <앞부분><판>/{z}/{x}/{y}.pbf     같은 타일 · 판이 지금 판이면 1년 immutable, 옛 판이면 지금 자료를 5분 캐시(2026-12-15)
GET <앞부분>tiles.json               TileJSON 3.0.0 — 지금 판 번호 · 줌 · 범위 · 출처, tiles 는 판 주소(경로만 — 웹이 앞을 붙인다)
타일: 200(application/x-protobuf · 받는 쪽이 gzip 을 받으면 Content-Encoding: gzip) · 204 빈 타일(그 줌 · 자리에 자료 없음)
· 400 bad_tile(주소 모양 · 범위가 틀림) · 503 unavailable(서버에 타일 파일이 없음 — 오류 모양 {"error":{"code","message"}}).
판 = 서버 파일이 바뀌면(옆에 올려 이름 바꿔 끼우기) 바뀌는 12자 16진(store/mbtiles.py describe).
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
IMMUTABLE = "public, max-age=31536000, immutable"   # 판 주소 — 그 판의 타일은 다시 바뀌지 않는다
STALE = "public, max-age=300"   # 옛 판 주소에 지금 자료를 낼 때 — 오래 묵히지 않는다
TILE = re.compile(r"(?:([0-9a-f]{12})/)?(\d{1,2})/(\d{1,7})/(\d{1,7})\.pbf")


def _error(body: dict[str, Any], status: int) -> Response:
    return Response(status, body=json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode())


def serve(service: VectorTileService, prefix: str, path: str, accept_encoding: str,
          bad_address: dict[str, Any], unavailable: dict[str, Any]) -> Response:
    """path 는 쿼리를 뗀 주소(prefix 로 시작). bad_address · unavailable 은 그 주소의 400 · 503 오류 몸통
    (라우트가 api_error 로 글을 그대로 적어 만든다 — 다국어 시험이 그 글을 찾는다)."""
    rest = path[len(prefix):] if path.startswith(prefix) else ""
    if rest == "tiles.json":
        return _tile_json(service, prefix, unavailable)
    found = TILE.fullmatch(rest)
    if not found:
        return _error(bad_address, 400)
    version = found.group(1)
    zoom, x, y = (int(part) for part in found.groups()[1:])
    if zoom > 22 or x >= 1 << zoom or y >= 1 << zoom:
        return _error(api_error("bad_tile", "타일 번호가 그 줌의 범위 밖이에요"), 400)
    result = service.tile(zoom, x, y, "gzip" in accept_encoding.lower())
    if not result.found:
        return _error(unavailable, 503)
    cache = _cache_for(service, version)
    if not result.data:
        return Response(204, kind="tile", cache=cache)
    return Response(200, kind="tile", body=result.data, content_type="application/x-protobuf", cache=cache,
                    encoding="gzip" if result.gzipped else "")


def _cache_for(service: VectorTileService, version: str | None) -> str:
    """판 없는 주소는 하루, 지금 판 주소는 1년 immutable, 옛 판 주소는 5분."""
    if version is None:
        return CACHE
    return IMMUTABLE if version == service.version() else STALE


def _tile_json(service: VectorTileService, prefix: str, unavailable: dict[str, Any]) -> Response:
    """지금 판의 TileJSON(캐시는 JSON 응답 그대로 30초 — routes/http.py _send). 파일이 없으면 503."""
    tile_set = service.about()
    if tile_set is None:
        return _error(unavailable, 503)
    body: dict[str, Any] = {"tilejson": "3.0.0", "name": tile_set.name, "version": tile_set.version,
                            "tiles": [f"{prefix}{tile_set.version}/{{z}}/{{x}}/{{y}}.pbf"],
                            "minzoom": service.min_zoom, "maxzoom": service.max_zoom, "attribution": tile_set.attribution,
                            "vector_layers": [{"id": service.layer, "fields": {}}]}
    if tile_set.bounds:
        body["bounds"] = tile_set.bounds
    return Response(200, body=json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode())
