"""횡단보도 벡터 타일(/api/crosswalks/{z}/{x}/{y}.pbf, 2026-12-24): 서울은 서울시 교통안전시설물 횡단보도(OA-15554), 경기 · 인천은 OpenStreetMap 횡단선.

층 하나 `crosswalk`(Point — 횡단보도 한가운데), 칸(pipeline/build_kr_crosswalks.py):
    dir  걷는 축 방위각(진북 0 · 시계 방향 · 0~179 정수)  len  걷는 길이 m  dep  걷는 축과 직각인 폭 m(서울 면에만 — 없으면 원본에 폭이 없는 것)
근거로 확인된 것만 있다 — 없는 자리는 횡단보도가 없다는 뜻이 아니라 모른다는 뜻이다.
줌 MIN_ZOOM~MAX_ZOOM 만 있다(웹은 그 위를 MAX_ZOOM 타일로 키워 그린다). 그 밖 줌 · 자료가 없는 자리는 빈 타일(204).
지도에는 출처 「서울특별시 교통안전시설물 횡단보도 · © OpenStreetMap contributors」를 적어야 한다(ODbL — 타일 metadata attribution 에도 있다).
"""
from __future__ import annotations

from server.config import CrosswalksConfig
from server.services.vector_tiles import TileSource, VectorTileService
from server.store.mbtiles import MBTilesFile

MIN_ZOOM, MAX_ZOOM = 14, 14   # pipeline/build_kr_crosswalks.py ZOOM 과 같게
LAYER = "crosswalk"


class CrosswalkTileService(VectorTileService):
    def __init__(self, tiles: TileSource | None = None):
        super().__init__(tiles or MBTilesFile(CrosswalksConfig.from_env().tiles_file), MIN_ZOOM, MAX_ZOOM, LAYER)
