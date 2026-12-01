"""서울 실시간 혼잡도의 장소 영역(data/crowd/areas.json — pipeline/build_crowd_areas.py 가 만든다) 읽기.
서버는 클론에서 돌고 data/ 만 바뀐 배포에는 다시 시작하지 않아, 파일이 바뀌면(수정 시각 ns · 크기 · inode 중 하나라도) 다시 읽는다.
수정 시각만 보면 시각 해상도가 거친 파일 시스템에서 같은 칸에 두 번 쓴 것을 놓친다(운영 배포 시험에서 실패 · 2026-12-01). 없거나 깨졌으면 빈 목록."""
from __future__ import annotations

import json
import threading
from typing import TYPE_CHECKING, Any, cast

if TYPE_CHECKING:   # 타입만
    from pathlib import Path


class CrowdAreas:
    def __init__(self, path: Path):
        self.path = path
        self._lock = threading.Lock()
        self._held: tuple[tuple[int, int, int], list[dict[str, Any]]] | None = None

    def features(self) -> list[dict[str, Any]]:
        """장소마다 GeoJSON Feature(properties: code · name · category · areaM2). 파일이 그대로면 앞에 읽은 것."""
        try:
            info = self.path.stat()
        except FileNotFoundError:
            return []
        stamp = (info.st_mtime_ns, info.st_size, info.st_ino)
        with self._lock:
            if self._held and self._held[0] == stamp:
                return self._held[1]
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return []
        raw = cast("dict[str, Any]", data).get("features") if isinstance(data, dict) else None
        found = [cast("dict[str, Any]", item) for item in cast("list[Any]", raw) if isinstance(item, dict)] if isinstance(raw, list) else []
        features = [item for item in found if isinstance(item.get("properties"), dict) and isinstance(item.get("geometry"), dict)]
        with self._lock:
            self._held = (stamp, features)
        return features
