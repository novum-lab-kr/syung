"""인도 면 벡터 타일(/api/sidewalks/{z}/{x}/{y}.pbf, 2026-12-15): 국토지리정보원 국가기본도 보도경계면(V-World · 2026-07 판)
서울 · 인천 · 경기 · 강원 · 충남.

층 하나 `sidewalk`(Polygon · 인도 한 조각 — 교차로 · 횡단보도에서 끊긴다), 칸 없음(원본에 폭 · 종류가 없다 · pipeline/build_kr_sidewalks.py).
줌 MIN_ZOOM~MAX_ZOOM 만 있다(웹은 그 위를 MAX_ZOOM 타일로 키워 그린다). 그 밖 줌 · 자료가 없는 자리는 빈 타일(204).
지도에는 출처 「국토지리정보원 국가기본도 보도경계면(V-World)」를 적어야 한다(CC BY — 타일 metadata attribution 에도 있다).
"""
from __future__ import annotations

from server.config import SidewalksConfig
from server.services.vector_tiles import TileSource, VectorTileService
from server.store.mbtiles import MBTilesFile

MIN_ZOOM, MAX_ZOOM = 14, 14   # pipeline/build_kr_sidewalks.py ZOOM 과 같게
LAYER = "sidewalk"


class SidewalkTileService(VectorTileService):
    def __init__(self, tiles: TileSource | None = None):
        super().__init__(tiles or MBTilesFile(SidewalksConfig.from_env().tiles_file), MIN_ZOOM, MAX_ZOOM, LAYER)
