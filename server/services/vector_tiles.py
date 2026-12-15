"""MBTiles 한 파일에서 XYZ 벡터 타일 내기 — 건물(services/buildings.py) · 도로 면(services/roads.py)이 같이 쓴다.

자료가 있는 줌(min_zoom~max_zoom) 밖과 자료가 없는 자리는 빈 타일, 파일이 없으면 found=False(서버 설정 문제).
타일은 tippecanoe 가 gzip 으로 담은 그대로 — 받는 쪽이 gzip 을 받으면 그대로, 아니면 풀어서 낸다.
about() 은 지금 파일의 판 번호 · 범위 · 출처(TileJSON 재료 — routes/vector_tiles.py 가 /…/tiles.json 으로 낸다).
"""
from __future__ import annotations

import gzip
from dataclasses import dataclass
from typing import Protocol


class TileSource(Protocol):
    def tile(self, zoom: int, x: int, y: int) -> bytes | None: ...

    def describe(self) -> tuple[str, dict[str, str]] | None: ...


@dataclass
class Tile:
    """found=False 면 타일 파일이 없다(서버 설정 문제). data 가 비면 빈 타일."""
    found: bool
    data: bytes = b""
    gzipped: bool = False


@dataclass
class TileSet:
    """지금 타일 파일 한 판. bounds 는 [서, 남, 동, 북](파일 metadata 에 없거나 틀리면 None)."""
    version: str
    name: str
    attribution: str
    bounds: list[float] | None


class VectorTileService:
    def __init__(self, tiles: TileSource, min_zoom: int, max_zoom: int, layer: str):
        self.tiles, self.min_zoom, self.max_zoom, self.layer = tiles, min_zoom, max_zoom, layer

    def about(self) -> TileSet | None:
        """지금 파일의 판 · 이름 · 출처 · 범위. 파일이 없으면 None."""
        described = self.tiles.describe()
        if described is None:
            return None
        version, metadata = described
        return TileSet(version, metadata.get("name") or self.layer, metadata.get("attribution") or "", _bounds(metadata.get("bounds")))

    def version(self) -> str | None:
        """지금 파일의 판 번호(없으면 None)."""
        described = self.tiles.describe()
        return described[0] if described else None

    def tile(self, zoom: int, x: int, y: int, accepts_gzip: bool) -> Tile:
        """XYZ 타일. 받는 쪽이 gzip 을 받으면 줄인 그대로, 아니면 풀어서."""
        if not self.min_zoom <= zoom <= self.max_zoom:
            return Tile(found=True)
        data = self.tiles.tile(zoom, x, y)
        if data is None:
            return Tile(found=False)
        gzipped = data[:2] == b"\x1f\x8b"
        if gzipped and not accepts_gzip:
            return Tile(found=True, data=gzip.decompress(data))
        return Tile(found=True, data=data, gzipped=gzipped)


def _bounds(text: str | None) -> list[float] | None:
    """metadata bounds "서,남,동,북" → 숫자 넷. 모양이 틀리면 None."""
    try:
        values = [float(part) for part in (text or "").split(",")]
    except ValueError:
        return None
    if len(values) != 4 or not (-180 <= values[0] < values[2] <= 180 and -90 <= values[1] < values[3] <= 90):
        return None
    return values
