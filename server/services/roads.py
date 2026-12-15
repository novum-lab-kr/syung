"""도로 면 벡터 타일(/api/roads/{z}/{x}/{y}.pbf, 2026-12-13): 행정안전부 도로명주소 실폭도로(V-World) 서울 · 인천 · 경기.

층 하나 `road`(Polygon · 길 한 토막 · 인도 포함), 칸 w(그 토막의 폭 m — 넓이 · 둘레가 같은 직사각형의 짧은 변 · pipeline/build_kr_roads.py).
줌 MIN_ZOOM~MAX_ZOOM 만 있다(웹은 그 위를 MAX_ZOOM 타일로 키워 그린다). 그 밖 줌 · 자료가 없는 자리는 빈 타일(204).
지도에는 출처 「행정안전부 도로명주소 실폭도로(V-World)」를 적어야 한다(타일 metadata attribution 에도 있다).
"""
from __future__ import annotations

from server.config import RoadsConfig
from server.services.vector_tiles import TileSource, VectorTileService
from server.store.mbtiles import MBTilesFile

MIN_ZOOM, MAX_ZOOM = 13, 14   # pipeline/build_kr_roads.py 와 같게
LAYER = "road"


class RoadTileService(VectorTileService):
    def __init__(self, tiles: TileSource | None = None):
        super().__init__(tiles or MBTilesFile(RoadsConfig.from_env().tiles_file), MIN_ZOOM, MAX_ZOOM, LAYER)
