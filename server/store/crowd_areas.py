"""서울 실시간 혼잡도의 장소 영역(data/crowd/areas.json — pipeline/build_crowd_areas.py 가 만든다) 읽기.
서버는 클론에서 돌고 data/ 만 바뀐 배포에는 다시 시작하지 않아, 파일의 수정 시각이 바뀌면 다시 읽는다. 없거나 깨졌으면 빈 목록."""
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
        self._held: tuple[float, list[dict[str, Any]]] | None = None

    def features(self) -> list[dict[str, Any]]:
        """장소마다 GeoJSON Feature(properties: code · name · category · areaM2). 같은 수정 시각이면 앞에 읽은 것."""
        try:
            stamp = self.path.stat().st_mtime
        except FileNotFoundError:
            return []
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
