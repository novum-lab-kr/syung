"""벡터 타일 파일(MBTiles) 읽기 — 건물(pipeline/build_kr_buildings.py) · 도로 면(pipeline/build_kr_roads.py)이 같이 쓴다.

MBTiles = SQLite 하나: tiles(zoom_level, tile_column, tile_row, tile_data) · tile_row 는 TMS(아래에서 위로) 라 XYZ 의 y 를 뒤집어 찾는다.
tile_data 는 tippecanoe 가 gzip 으로 줄여 담은 바이트 그대로 돌려준다(푸는 것은 services).
읽기 전용으로 연다. 새 판은 옆에 올린 뒤 이름을 바꿔 끼우니(inode 가 바뀐다) 파일이 바뀌면(수정 시각 ns · 크기 · inode) 다시 연다.
판 번호(describe)는 그 세 값에서 만든 12자 16진 — 바꿔 끼우면 바뀐다(타일 주소에 넣어 오래 캐시하게 · routes/vector_tiles.py).
"""
from __future__ import annotations

import hashlib
import sqlite3
import threading
from typing import TYPE_CHECKING, cast

if TYPE_CHECKING:   # 타입만
    from pathlib import Path


class MBTilesFile:
    def __init__(self, path: Path):
        self.path = path
        self._lock = threading.Lock()
        self._held: tuple[tuple[int, int, int], sqlite3.Connection] | None = None

    def _connection(self) -> sqlite3.Connection | None:
        """지금 파일에 열린 연결(파일이 없거나 열지 못하면 None). 부르는 쪽이 _lock 을 잡고 있다."""
        try:
            info = self.path.stat()
        except OSError:
            self._close()
            return None
        stamp = (info.st_mtime_ns, info.st_size, info.st_ino)
        if self._held and self._held[0] == stamp:
            return self._held[1]
        self._close()
        try:
            connection = sqlite3.connect(f"{self.path.resolve().as_uri()}?mode=ro", uri=True, check_same_thread=False)
        except sqlite3.Error:
            return None
        try:
            connection.execute("SELECT 1 FROM tiles LIMIT 1")   # 깨진 파일 · 다른 파일이면 여기서 걸린다
        except sqlite3.Error:
            connection.close()
            return None
        self._held = (stamp, connection)
        return connection

    def _close(self) -> None:
        if self._held:
            self._held[1].close()
            self._held = None

    def describe(self) -> tuple[str, dict[str, str]] | None:
        """(판 번호, metadata 표 name → value). 파일이 없거나 읽지 못하면 None. metadata 표가 없으면 빈 dict."""
        with self._lock:
            connection = self._connection()
            if connection is None or self._held is None:
                return None
            version = hashlib.sha1(repr(self._held[0]).encode()).hexdigest()[:12]
            try:
                rows = connection.execute("SELECT name, value FROM metadata").fetchall()
            except sqlite3.Error:
                rows = []
        return version, {str(name): str(value) for name, value in cast("list[tuple[object, object]]", rows)}

    def tile(self, zoom: int, x: int, y: int) -> bytes | None:
        """XYZ 타일 바이트(gzip). 그 자리에 타일이 없으면 b"", 파일이 없거나 읽지 못하면 None."""
        with self._lock:
            connection = self._connection()
            if connection is None:
                return None
            try:
                row = connection.execute("SELECT tile_data FROM tiles WHERE zoom_level = ? AND tile_column = ? AND tile_row = ?",
                                         (zoom, x, (1 << zoom) - 1 - y)).fetchone()
            except sqlite3.Error:
                self._close()
                return None
        return bytes(cast("bytes", row[0])) if row else b""
