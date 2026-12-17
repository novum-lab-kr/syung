"""건물 벡터 타일(/api/buildings/{z}/{x}/{y}.pbf): 국토부 GIS건물통합정보(V-World · CC BY) 서울 · 인천 · 경기.

층 하나 `building`, 칸 name(건물명) · floors(지상층수) · height(높이 m) · use(주용도 코드 — 2026-12-12 더함) — 값이 있는 칸만(pipeline/build_kr_buildings.py).
줌 MIN_ZOOM~MAX_ZOOM 만 있다(웹은 그 위를 MAX_ZOOM 타일로 키워 그린다). 그 밖 줌 · 자료가 없는 자리는 빈 타일(204).
지도에는 출처 「국토교통부 GIS건물통합정보(V-World)」를 적어야 한다(CC BY · 타일 metadata attribution 에도 있다).
"""
from __future__ import annotations

from server.config import BuildingsConfig
from server.services.vector_tiles import TileSource, VectorTileService
from server.store.mbtiles import MBTilesFile

MIN_ZOOM, MAX_ZOOM = 13, 14   # pipeline/build_kr_buildings.py 와 같게
LAYER = "building"


class BuildingTileService(VectorTileService):
    def __init__(self, tiles: TileSource | None = None):
        super().__init__(tiles or MBTilesFile(BuildingsConfig.from_env().tiles_file), MIN_ZOOM, MAX_ZOOM, LAYER)
