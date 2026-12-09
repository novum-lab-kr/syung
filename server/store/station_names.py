"""역 · 노선 외국어 이름(data/station_names.json ← pipeline/build_station_names.py) 읽기. 쓰는 법은 services/i18n.py."""
from __future__ import annotations

import json
from functools import lru_cache
from typing import Any

from server.config import ROOT

NAMES = ROOT / "data/station_names.json"


@lru_cache(maxsize=1)
def load() -> dict[str, Any]:
    """{stations:{역:{en,ja,zh-Hans,zh-Hant}}, lines:{노선:{…}}} — 파일이 없으면 빈 표(이름은 한국어 그대로 나간다)."""
    if not NAMES.exists():
        return {"stations": {}, "lines": {}}
    return json.loads(NAMES.read_text(encoding="utf-8"))
