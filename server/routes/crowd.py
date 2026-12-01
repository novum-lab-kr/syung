"""/api/crowd: 서울 실시간 혼잡도 121곳(services/crowd.py) — 늘 200. 못 받았거나 자료가 없으면 ok: false · 빈 features."""
from __future__ import annotations

from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:   # 타입만
    from server.services.runtime import Services


def crowd(services: Services, query: dict[str, list[str]]) -> tuple[dict[str, Any], int]:
    return services.crowd.snapshot(), 200
