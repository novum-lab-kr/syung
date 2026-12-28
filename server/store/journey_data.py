"""길찾기 정적 자료(data/ 아래 JSON) 읽기. 무엇을 어떻게 쓰는지는 services/journey_graph.py 가 정한다."""
from __future__ import annotations

import hashlib
import json
import threading
from pathlib import Path
from typing import Any

from server.config import ROOT

METRO = ROOT / "data/ktdb-gtfs-2025/capital-metro.json"   # 역 · 노선 순서(KTDB)
JOURNEY = ROOT / "data/journey.json"   # 역 사이 시간 · 배차 · 환승(pipeline/build_journey_data.py)
TIMING = ROOT / "data/live-timing.json"
EDGE_TIMES = ROOT / "data/ktdb-gtfs-2025/edge_times.json"   # 이웃 역 사이 달리는 초(pipeline/build_edge_times.py) — 웹 지도가 받는 것과 같은 파일
EXITS = ROOT / "data/osm-tracks/exits.json"
EXIT_ROADS = ROOT / "data/osm-tracks/exit_roads.json"   # 출구 옆 큰길(pipeline/build_exit_roads.py); optional
TRACK_SHAPES = ROOT / "data/osm-tracks/track_shapes.json"   # 노선별 승강장 점(stops — "노선:역" → [lng, lat], pipeline/build_track_shapes.py); optional
BUS = ROOT / "data/bus.json"   # pipeline/build_bus_data.py; optional
BUS_GBIS = ROOT / "data/bus-gbis.json"   # bus.json 의 경기 패턴마다 경기 버스 노선 · 정류소 id · 순번(pipeline/add_gyeonggi_bus.py); optional
BUS_STOP_FIX = ROOT / "data/bus-stop-fix.json"   # pipeline/fix_bus_stops.py; optional
BUS_RIDE_TIME = ROOT / "data/bus-ride-time.json"   # 시간표의 타는 시간을 실제 운행 기록에 맞추는 계수(pipeline/build_bus_ride_time.mjs); optional
BUS_MAEUL_TIME = ROOT / "data/bus-maeul-time.json"   # 서울 마을버스 노선마다 실제 타는 시간(pipeline/build_maeul_ride_time.py); optional
BUS_CATALOG = ROOT / "data/bus/stops.json"   # 정류장 id · 번호(arsId) — 옆 정류장 안내에 번호를 붙인다; optional
BUS_SEOUL_ROUTES = ROOT / "data/bus/routes.json"   # 서울 버스 노선마다 서는 정류장(stopIds) — 탐색 자료(KTDB) 정류장이 지금도 그 노선 정류장인지 맞춘다; optional
BUS_SHAPES = ROOT / "data/bus-shapes.json"   # pipeline/build_bus_shapes.py; optional


def read(path: Path) -> Any:   # JSON 그대로
    return json.loads(path.read_text(encoding="utf-8"))


def read_optional(path: Path, default: Any = None) -> Any:
    """없는 파일이면 default(있는데 깨졌으면 예외 — 옛 코드와 같다)."""
    return read(path) if path.exists() else default


def digest(path: Path) -> str:
    """파일 내용의 sha256(16진) — 짝이 맞는 자료인지 볼 때."""
    return hashlib.sha256(path.read_bytes()).hexdigest()


_lock = threading.Lock()
_held: dict[Path, tuple[tuple[int, int, int], Any]] = {}   # 파일 → (수정 시각 ns · 크기 · inode, 내용)


def read_fresh(path: Path) -> Any:
    """바뀌면 다시 읽는 JSON: 서버는 data/ 만 바뀐 배포에 다시 시작하지 않고, 학습 값은 밤마다 바뀐다.
    파일이 없으면 None · 있는데 못 읽으면(쓰는 중 · 깨짐) 앞에 읽은 것."""
    try:
        info = path.stat()
    except OSError:
        return None
    stamp = (info.st_mtime_ns, info.st_size, info.st_ino)
    with _lock:
        held = _held.get(path)
        if held and held[0] == stamp:
            return held[1]
        try:
            data = read(path)
        except (OSError, ValueError):
            return held[1] if held else None
        _held[path] = (stamp, data)
        return data
