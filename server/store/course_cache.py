"""역에서 내려 갈 곳(/api/course)의 파일: 받아 둔 공공데이터 캐시(재시작해도 다시 받지 않게) · 손으로 다듬은 역 자료."""
from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path
from typing import Any, cast


class CourseCache:
    """cache_dir/<이름>.json 하나에 {"savedAt": 초, ...} 를 통째로 둔다(쓰기는 임시 파일 → 바꿔 끼우기)."""

    def __init__(self, cache_dir: Path):
        self.cache_dir = cache_dir

    def read(self, name: str) -> dict[str, Any] | None:
        path = self.cache_dir / f"{name}.json"
        try:
            body = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        return cast("dict[str, Any]", body) if isinstance(body, dict) else None

    def write(self, name: str, body: dict[str, Any]) -> None:
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=self.cache_dir, prefix=f".{name}.", suffix=".json")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as out:
                json.dump(body, out, ensure_ascii=False)
            os.replace(tmp, self.cache_dir / f"{name}.json")
        except BaseException:   # 되풀이해 쓰는 곳에서 실패할 때마다 임시 파일이 쌓이지 않게 — 오류는 그대로 올린다
            Path(tmp).unlink(missing_ok=True)
            raise


def read_curated(path: Path) -> list[dict[str, Any]]:
    """data/course/curated.json 의 stations 목록(없거나 깨졌으면 빈 목록 — 자동 자료로만 답한다)."""
    try:
        body = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    if not isinstance(body, dict):
        return []
    stations = cast("dict[str, Any]", body).get("stations")
    if not isinstance(stations, list):
        return []
    return [cast("dict[str, Any]", entry) for entry in cast("list[Any]", stations) if isinstance(entry, dict)]
