"""길찾기 정적 자료(data/ 아래 JSON) 읽기. 무엇을 어떻게 쓰는지는 services/journey_graph.py 가 정한다."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from server.config import ROOT

METRO = ROOT / "data/ktdb-gtfs-2025/capital-metro.json"   # 역 · 노선 순서(KTDB)
JOURNEY = ROOT / "data/journey.json"   # 역 사이 시간 · 배차 · 환승(pipeline/build_journey_data.py)
TIMING = ROOT / "data/live-timing.json"
EXITS = ROOT / "data/osm-tracks/exits.json"
EXIT_ROADS = ROOT / "data/osm-tracks/exit_roads.json"   # 출구 옆 큰길(pipeline/build_exit_roads.py); optional
TRACK_SHAPES = ROOT / "data/osm-tracks/track_shapes.json"   # 노선별 승강장 점(stops — "노선:역" → [lng, lat], pipeline/build_track_shapes.py); optional
BUS = ROOT / "data/bus.json"   # pipeline/build_bus_data.py; optional
BUS_STOP_FIX = ROOT / "data/bus-stop-fix.json"   # pipeline/fix_bus_stops.py; optional
BUS_CATALOG = ROOT / "data/bus/stops.json"   # 정류장 id · 번호(arsId) — 옆 정류장 안내에 번호를 붙인다; optional
BUS_SEOUL_ROUTES = ROOT / "data/bus/routes.json"   # 서울 버스 노선마다 서는 정류장(stopIds) — 탐색 자료(KTDB) 정류장이 지금도 그 노선 정류장인지 맞춘다; optional
BUS_SHAPES = ROOT / "data/bus-shapes.json"   # pipeline/build_bus_shapes.py; optional


def read(path: Path) -> Any:   # JSON 그대로
    return json.loads(path.read_text(encoding="utf-8"))


def read_optional(path: Path, default: Any = None) -> Any:
    """없는 파일이면 default(있는데 깨졌으면 예외 — 옛 코드와 같다)."""
    return read(path) if path.exists() else default
