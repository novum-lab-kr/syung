"""건물 벡터 타일(/api/buildings/{z}/{x}/{y}.pbf): 국토부 GIS건물통합정보(V-World · CC BY) 서울 · 인천 · 경기.

층 하나 `building`, 칸 name(건물명) · floors(지상층수) · height(높이 m) · use(주용도 코드 — 2026-12-12 더함) — 값이 있는 칸만(pipeline/build_kr_buildings.py).
줌 MIN_ZOOM~MAX_ZOOM 만 있다(웹은 그 위를 MAX_ZOOM 타일로 키워 그린다). 그 밖 줌 · 자료가 없는 자리는 빈 타일(204).
지도에는 출처 「국토교통부 GIS건물통합정보(V-World)」를 적어야 한다(CC BY · 타일 metadata attribution 에도 있다).
"""
from __future__ import annotations

import gzip
from dataclasses import dataclass

from server.config import BuildingsConfig
from server.store.building_tiles import BuildingTileFile

MIN_ZOOM, MAX_ZOOM = 13, 14   # pipeline/build_kr_buildings.py 와 같게


@dataclass
class Tile:
    """found=False 면 타일 파일이 없다(서버 설정 문제). data 가 비면 빈 타일."""
    found: bool
    data: bytes = b""
    gzipped: bool = False


class BuildingTileService:
    def __init__(self, tiles: BuildingTileFile | None = None):
        self.tiles = tiles or BuildingTileFile(BuildingsConfig.from_env().tiles_file)

    def tile(self, zoom: int, x: int, y: int, accepts_gzip: bool) -> Tile:
        """XYZ 타일. 받는 쪽이 gzip 을 받으면 줄인 그대로, 아니면 풀어서."""
        if not MIN_ZOOM <= zoom <= MAX_ZOOM:
            return Tile(found=True)
        data = self.tiles.tile(zoom, x, y)
        if data is None:
            return Tile(found=False)
        gzipped = data[:2] == b"\x1f\x8b"
        if gzipped and not accepts_gzip:
            return Tile(found=True, data=gzip.decompress(data))
        return Tile(found=True, data=data, gzipped=gzipped)
