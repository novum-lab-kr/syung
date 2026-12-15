"""가게 벡터 타일(/api/shops/{z}/{x}/{y}.pbf, 2026-12-15): 소상공인시장진흥공단 상가(상권)정보(data.go.kr 15083033 · 분기 판)
서울 · 인천 · 경기 · 강원 · 충남.

층 하나 `shop`(Point · 가게 하나), 칸 name(상호명 · 늘) · branch(지점명) · cat(상권업종 대분류 코드 2자 · 늘) · kind(소분류 코드 6자 · 늘 —
앞 4자가 중분류) · floor(층정보 원본 글자) — 값이 있는 칸만(pipeline/build_kr_shops.py).
줌 MIN_ZOOM~MAX_ZOOM 만 있다(웹은 그 위를 MAX_ZOOM 타일로 키워 그린다). 그 밖 줌 · 자료가 없는 자리는 빈 타일(204).
지도에는 출처 「소상공인시장진흥공단 상가(상권)정보」를 적는다(타일 metadata attribution 에도 있다).
"""
from __future__ import annotations

from server.config import ShopsConfig
from server.services.vector_tiles import TileSource, VectorTileService
from server.store.mbtiles import MBTilesFile

MIN_ZOOM, MAX_ZOOM = 15, 16   # pipeline/build_kr_shops.py 와 같게
LAYER = "shop"


class ShopTileService(VectorTileService):
    def __init__(self, tiles: TileSource | None = None):
        super().__init__(tiles or MBTilesFile(ShopsConfig.from_env().tiles_file), MIN_ZOOM, MAX_ZOOM, LAYER)
