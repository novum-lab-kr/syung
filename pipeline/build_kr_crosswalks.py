#!/usr/bin/env python3
"""서울시 교통안전시설물 횡단보도(OA-15554) + OpenStreetMap 횡단선 → 횡단보도 벡터 타일 한 파일(MBTiles).

    python3 pipeline/build_kr_crosswalks.py --faces <횡단보도 위치 및 부착대 정보.zip> --table <횡단보도 정보.csv> --osm <south-korea.osm.pbf>
        [--signals <신호등(부착대).csv>] [--out build/kr-crosswalks.mbtiles]

- 원칙: 근거로 확인된 것만 싣는다. 자리 · 방향 · 길이 가운데 하나라도 확인할 수 없으면 뺀다(지어 넣지 않는다). 뺀 수는 이유별로 끝에 찍는다.
- 출처
    서울  서울 열린데이터광장 OA-15554 https://data.seoul.go.kr/dataList/OA-15554/F/1/datasetView.do (이용허락범위 제한 없음)
          면(zip 안 A004_A.shp · 2021-08)과 최신 표(csv · CP949). 둘 다 EPSG:5186, 관리번호로 잇는다. 받기는 로그인이 있어야 해서 이 스크립트는 받지 않는다.
    그 밖 OpenStreetMap footway=crossing 선(ODbL) — Geofabrik https://download.geofabrik.de/asia/south-korea-latest.osm.pbf (server/osrm-build.sh 와 같은 판)
    신호등 OA-15546 https://data.seoul.go.kr/dataList/OA-15546/S/1/datasetView.do 「신호등(부착대)」
- 최신 표는 이력이 섞여 있다. 지금 상태는 이력ID 가 가장 큰 줄이 아니라 표출구분 002(보기) 줄이다 — 뒤에 끼운 옛 공사 기록이 더 큰 이력ID 를 갖는다.
  002 줄이 없으면 없어진 것(정의서 VIEW_CDE 001 안보기 · FRM_CDE 003 제거).
- 걷는 축(면은 축을 적어 두지 않는다): 면을 감싼 가장 작은 직사각형에서
    1) 찻길(OSM)이 가로지르는 쪽과 직각  2) 찻길로 못 정하면 OSM 횡단선이 지나는 쪽  3) 둘 다 없으면 긴 변이 짧은 변의 LONG_RATIO 배 이상일 때 긴 변
  셋 다 아니거나, 찻길과 횡단선이 어긋나거나, 긴 변이 LONG_RATIO 배 이상인 면을 횡단선만 짧은 변 쪽으로 지나거나, 찻길로는 짧은 변인데 긴 변이 THIN_RATIO 배 이상이고 횡단선이 없으면 뺀다. 찻길로 정한 축은 횡단선과 약 99% 맞는다(2026-12-24 · 겹치는 3,771개 중 어긋남 29).
- OSM 선은 30° 넘게 꺾이는 자리에서 나누고(찻길을 안 지나는 조각은 뺀다), 곧게 이어지는 조각은 하나로 잇는다. 칠 없음 · 육교 · 지하 · 실내,
  2 m 미만 · 60 m 넘는 것은 뺀다. crossing 칸이 없는 선은 싣는다(footway=crossing 자체가 횡단보도라는 근거다).
- 최신 표의 점이 면에서 POINT_GAP 넘게 떨어진 것은 두 자료가 다른 것이라 OSM 횡단선이 확인해 준 것만 싣는다. 면이 없는 새 점도 같다.
- 결과 층 하나 `crosswalk`(Point — 횡단보도 한가운데), 칸:
    dir  걷는 축 방위각(진북 0 · 시계 방향 · 0~179 정수 — 양쪽으로 걸으니 180 을 뗀다)
    len  걷는 길이 m(소수 1자리). 서울은 칠한 면의 길이, OSM 은 선 길이라 보도 쪽으로 중앙값 약 3 m 더 길다
    dep  걷는 축과 직각인 폭 m(소수 1자리). 서울 면에만 있다 — OSM 선에는 폭이 없어 칸을 뺀다
- 줌 14 하나 · 타일 겹침 여백 없음(딱 경계에 놓인 점만 두 타일에 실린다 — 타일 안 좌표가 0 이상 4096 미만인 것만 쓰면 한 번이다) · 하나도 솎지 않는다. z14 격자는 약 0.47 m 라 면 대신 점 + 칸으로 싣는다.
- --signals 를 주면 신호등도 따로 한 파일(kr-signals.mbtiles · 층 `signal`)로 짓는다. 서버 주소는 아직 없다(화면에 세울지 정하지 않음). 칸:
    kind 신호등종류 코드(정의서 SNLP_KND_CDE — "007" 보행등 등) · arm 부착대 길이 m · dir 부착대가 뻗은 방위각(진북 0 · 시계 방향 · 0~359).
    점은 부착대가 기둥에 붙은 자리다. 부착대가 없으면 dir · arm 이 없다. dir 은 등이 보는 쪽이 아니다(정의서에 근거 없음).
- 도구 · 중간 파일 · 바꿔 끼우기는 pipeline/build_kr_buildings.py 와 같다(ogr2ogr(OSM 드라이버) · tippecanoe, 중간 파일 <결과>.work/, 기본 출력 build/ 는 git 무시).
- 서버에 싣기: 결과는 git · 릴리스에 넣지 않는다. 서버가 SYUNG_CROSSWALKS_MBTILES(기본 /var/lib/subway-live/kr-crosswalks.mbtiles)를 읽어
  /api/crosswalks/{z}/{x}/{y}.pbf 로 낸다(server/routes/crosswalks.py). 옆 이름으로 올린 뒤 mv 로 바꿔 끼우면 서버가 다음 요청부터 새 파일을 연다(재시작 없음):
      scp build/kr-crosswalks.mbtiles <서버>:/var/lib/subway-live/kr-crosswalks.mbtiles.new
      ssh <서버> 'mv /var/lib/subway-live/kr-crosswalks.mbtiles.new /var/lib/subway-live/kr-crosswalks.mbtiles'
- 출처 표시(지도에 꼭): 「서울특별시 교통안전시설물 횡단보도 · © OpenStreetMap contributors」 — 타일 metadata attribution 에도 넣는다(ATTRIBUTION).
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import re
import shutil
import sys
import zipfile
from collections import Counter, defaultdict
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from pipeline.build_kr_buildings import GDAL_FALLBACK, run, tool  # noqa: E402

OUT = ROOT / "build" / "kr-crosswalks.mbtiles"
LAYER, SIGNAL_LAYER = "crosswalk", "signal"
ZOOM = 14
ATTRIBUTION = "서울특별시 교통안전시설물 횡단보도 · © OpenStreetMap contributors"
SIGNAL_ATTRIBUTION = "서울특별시 교통안전시설물 신호등"
BOUNDS = ("124.5", "36.8", "127.9", "38.4")   # 수도권(서해 섬 포함) — OSM 을 읽는 범위
OUTSIDE = ("경기도", "인천광역시")   # OSM 횡단선만으로 채우는 시도
ROADS = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service",
         "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link"}
WALKS = {"footway", "path", "cycleway", "pedestrian"}
CELL = 30.0          # 가까운 선 찾기 격자 m
MIN_LEN, MAX_LEN = 2.0, 60.0   # OSM 선 길이 m — 60 m 넘는 선은 보도까지 이어 그린 것이 대부분이다(서울 공식 면은 거의 다 60 m 안)
MIN_DEP = 1.0        # 면 폭 m
BEND = 30.0          # 이보다 꺾이면 다른 횡단보도
ALONG = 30.0         # 축과 이 각도 안이면 그 축을 따라간다고 본다
LONG_RATIO = 2.0
THIN_RATIO = 3.0     # 찻길만 보고 짧은 변을 걷는 길이로 삼을 수 있는 한도(긴 변 / 짧은 변) — 이 위는 OSM 횡단선도 같은 쪽이어야 싣는다
POINT_GAP = 5.0      # 최신 표의 점과 면이 이보다 멀면 어긋난 것
NEAR = 3.0           # 점이 OSM 선 위라고 볼 거리 · 같은 횡단보도라고 볼 여유 m

XY = tuple[float, float]


# ── 좌표: EPSG:5186(중부원점 — 가로 200000 · 세로 600000 m) ↔ 경위도 ─────────────────
_A, _F = 6378137.0, 1 / 298.257222101
_E2 = _F * (2 - _F)
_EP = _E2 / (1 - _E2)
_LON0, _LAT0, _X0, _Y0 = 127.0, 38.0, 200000.0, 600000.0


def _meridian(lat: float) -> float:
    return _A * ((1 - _E2 / 4 - 3 * _E2**2 / 64 - 5 * _E2**3 / 256) * lat
                 - (3 * _E2 / 8 + 3 * _E2**2 / 32 + 45 * _E2**3 / 1024) * math.sin(2 * lat)
                 + (15 * _E2**2 / 256 + 45 * _E2**3 / 1024) * math.sin(4 * lat) - 35 * _E2**3 / 3072 * math.sin(6 * lat))


_M0 = _meridian(math.radians(_LAT0))


def to_meters(lon: float, lat: float) -> XY:
    phi, lam = math.radians(lat), math.radians(lon - _LON0)
    sin, cos = math.sin(phi), math.cos(phi)
    radius = _A / math.sqrt(1 - _E2 * sin * sin)
    tan2, curve, arc = (sin / cos) ** 2, _EP * cos * cos, lam * cos
    return (_X0 + radius * (arc + (1 - tan2 + curve) * arc**3 / 6 + (5 - 18 * tan2 + tan2 * tan2) * arc**5 / 120),
            _Y0 + _meridian(phi) - _M0 + radius * sin / cos * (arc * arc / 2 + (5 - tan2 + 9 * curve + 4 * curve * curve) * arc**4 / 24))


def to_lonlat(point: XY) -> XY:
    """to_meters 의 거꾸로 — 어긋난 만큼 되돌리기를 되풀이한다(수도권에서 1 mm 안)."""
    lon, lat = _LON0, _LAT0
    for _ in range(8):
        x, y = to_meters(lon, lat)
        lat += math.degrees((point[1] - y) / 6_360_000)
        lon += math.degrees((point[0] - x) / (6_385_000 * math.cos(math.radians(lat))))
    return lon, lat


def bearing(angle: float, lon: float, lat: float) -> float:
    """평면 각(동쪽 0 · 반시계 라디안) → 방위각(진북 0 · 시계 방향 도, 0~360). 평면 북쪽과 진북이 어긋난 만큼 고친다."""
    return (90 - math.degrees(angle) + (lon - _LON0) * math.sin(math.radians(lat))) % 360


# ── 도형 ─────────────────────────────────────────────────────────────────────────
@dataclass
class Box:
    """횡단보도 하나: 가운데 · 걷는 축(평면 각 라디안) · 걷는 길이 · 폭(모르면 None)."""
    center: XY
    angle: float
    length: float
    depth: float | None = None


def axis_gap(one: float, other: float) -> float:
    """방향이 없는 두 축 사이 각(도, 0~90)."""
    gap = math.degrees(one - other) % 180
    return min(gap, 180 - gap)


def segment_gap(point: XY, start: XY, end: XY) -> float:
    dx, dy = end[0] - start[0], end[1] - start[1]
    size = dx * dx + dy * dy
    along = 0.0 if size == 0 else max(0.0, min(1.0, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / size))
    return math.hypot(start[0] + along * dx - point[0], start[1] + along * dy - point[1])


def inside(point: XY, ring: list[XY]) -> bool:
    hit = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        if (y1 > point[1]) != (y2 > point[1]) and point[0] < (x2 - x1) * (point[1] - y1) / (y2 - y1) + x1:
            hit = not hit
    return hit


def closed(ring: list[XY]) -> list[XY]:
    """원본에 끝을 안 닫은 고리가 있다."""
    return ring if ring[0] == ring[-1] else [*ring, ring[0]]


def ring_gap(point: XY, ring: list[XY]) -> float:
    return 0.0 if inside(point, ring) else min(segment_gap(point, start, end) for start, end in zip(ring, ring[1:]))


def smallest_box(ring: list[XY]) -> Box | None:
    """면을 감싼 가장 작은 직사각형. angle · length 는 긴 변, depth 는 짧은 변."""
    best: tuple[float, Box] | None = None
    for start, end in zip(ring, ring[1:]):
        side = math.dist(start, end)
        if side < 0.3:   # 너무 짧은 변은 각이 튄다
            continue
        cos, sin = (end[0] - start[0]) / side, (end[1] - start[1]) / side
        along = [x * cos + y * sin for x, y in ring]
        across = [y * cos - x * sin for x, y in ring]
        width, height = max(along) - min(along), max(across) - min(across)
        if best is None or width * height < best[0]:
            mid, off = (max(along) + min(along)) / 2, (max(across) + min(across)) / 2
            angle = math.atan2(sin, cos)
            if width < height:
                width, height, angle = height, width, angle + math.pi / 2
            best = width * height, Box((mid * cos - off * sin, mid * sin + off * cos), angle, width, height)
    return best[1] if best else None


def in_box(point: XY, box: Box, margin: float) -> bool:
    dx, dy = point[0] - box.center[0], point[1] - box.center[1]
    cos, sin = math.cos(box.angle), math.sin(box.angle)
    return (abs(dx * cos + dy * sin) <= box.length / 2 + margin
            and abs(dy * cos - dx * sin) <= (box.depth or 0) / 2 + margin)


def clipped(start: XY, end: XY, box: Box) -> XY | None:
    """선분이 직사각형 안에 든 만큼(긴 변 쪽 m, 짧은 변 쪽 m). 안 들면 None."""
    cos, sin, half_long, half_short = math.cos(box.angle), math.sin(box.angle), box.length / 2, (box.depth or 0) / 2
    (x1, y1), (x2, y2) = (((x - box.center[0]) * cos + (y - box.center[1]) * sin,
                           (y - box.center[1]) * cos - (x - box.center[0]) * sin) for x, y in (start, end))
    low, high, dx, dy = 0.0, 1.0, x2 - x1, y2 - y1
    for step, room in ((-dx, x1 + half_long), (dx, half_long - x1), (-dy, y1 + half_short), (dy, half_short - y1)):
        if step == 0:
            if room < 0:
                return None
        elif step < 0:
            low = max(low, room / step)
        else:
            high = min(high, room / step)
    return None if low >= high else ((high - low) * abs(dx), (high - low) * abs(dy))


class Lines:
    """선분을 격자에 담아 가까운 것을 찾는다. cells 를 주면 그 칸에 걸친 선분만 담는다."""

    def __init__(self, cells: set[tuple[int, int]] | None = None):
        self.cells = cells
        self.grid: dict[tuple[int, int], list[tuple[int, XY, XY]]] = defaultdict(list)

    def add(self, name: int, points: list[XY]) -> None:
        for start, end in zip(points, points[1:]):
            for column in range(int(min(start[0], end[0]) // CELL), int(max(start[0], end[0]) // CELL) + 1):
                for row in range(int(min(start[1], end[1]) // CELL), int(max(start[1], end[1]) // CELL) + 1):
                    if self.cells is None or (column, row) in self.cells:
                        self.grid[column, row].append((name, start, end))

    def near(self, point: XY, reach: float) -> set[tuple[int, XY, XY]]:
        found = {item for cell in cells_around(point, reach) for item in self.grid.get(cell, ())}
        return {item for item in found if segment_gap(point, item[1], item[2]) <= reach}


def cells_around(point: XY, reach: float) -> list[tuple[int, int]]:
    return [(column, row) for column in range(int((point[0] - reach) // CELL), int((point[0] + reach) // CELL) + 1)
            for row in range(int((point[1] - reach) // CELL), int((point[1] + reach) // CELL) + 1)]


def runs_along(lines: Lines, box: Box) -> str:
    """선이 직사각형을 어느 쪽으로 지나나: "long"(긴 변 쪽) · "short" · ""(안 지나거나 둘 다)."""
    through: dict[int, list[float]] = defaultdict(lambda: [0.0, 0.0])
    depth = box.depth or 0
    for name, start, end in lines.near(box.center, math.hypot(box.length, depth) / 2):
        part = clipped(start, end, box)
        if part:
            through[name][0] += part[0]
            through[name][1] += part[1]
    found = set[str]()
    for long_way, short_way in through.values():
        slant = math.degrees(math.atan2(short_way, long_way))
        if long_way >= box.length / 2 and slant < ALONG:
            found.add("long")
        elif short_way >= depth / 2 and slant > 90 - ALONG:
            found.add("short")
    return found.pop() if len(found) == 1 else ""


def walking_box(box: Box, roads: Lines, walks: Lines) -> tuple[Box | None, str]:
    """감싼 직사각형 → 걷는 축으로 돌린 것과 근거(road · walk · shape). 못 정하면 (None, 이유)."""
    by_road = {"long": "short", "short": "long", "": ""}[runs_along(roads, box)]
    by_walk = runs_along(walks, box)
    if by_road and by_walk and by_road != by_walk:
        return None, "찻길과 OSM 횡단선이 어긋남"
    if by_walk == "short" and not by_road and box.length >= (box.depth or 0) * LONG_RATIO:   # 대각선 횡단보도를 가로지르는 반대편 대각선 따위
        return None, "면 모양과 OSM 횡단선이 어긋남"
    if by_road == "short" and not by_walk and box.length >= (box.depth or 0) * THIN_RATIO:   # 옆길을 건너는 긴 횡단보도를 큰길이 따라 지나는 것일 수 있다
        return None, "폭이 길이의 3배 이상인데 OSM 횡단선이 없음"
    side, basis = by_road or by_walk, "road" if by_road else "walk"
    if not side:
        if not box.depth or box.length < box.depth * LONG_RATIO:
            return None, "걷는 방향을 확인 못 함"
        side, basis = "long", "shape"
    if side == "long":
        return box, basis
    return Box(box.center, box.angle + math.pi / 2, box.depth or 0, box.length), basis


class Boxes:
    """이미 실은 횡단보도 — 같은 것을 두 번 싣지 않게."""

    def __init__(self) -> None:
        self.grid: dict[tuple[int, int], list[Box]] = defaultdict(list)
        self.all: list[Box] = []

    def add(self, box: Box) -> None:
        self.all.append(box)
        self.grid[int(box.center[0] // CELL), int(box.center[1] // CELL)].append(box)

    def has(self, box: Box, margin: float) -> bool:
        """가운데가 서로의 안에 들고 방향도 같은 것이 있나(대각선 횡단보도처럼 방향이 다르면 다른 것)."""
        return any((in_box(box.center, other, margin) or in_box(other.center, box, margin)) and axis_gap(box.angle, other.angle) < BEND
                   for cell in cells_around(box.center, MAX_LEN / 2 + margin) for other in self.grid.get(cell, ()))


# ── OSM ──────────────────────────────────────────────────────────────────────────
def tags_of(text: str | None) -> dict[str, str]:
    """ogr2ogr other_tags("k"=>"v",…) → 사전."""
    return dict(re.findall(r'"((?:[^"\\]|\\.)*)"=>"((?:[^"\\]|\\.)*)"', text or ""))


def unmarked(tags: dict[str, str]) -> bool:
    return tags.get("crossing") == "unmarked" or tags.get("crossing:markings") == "no"


def refused(tags: dict[str, str]) -> str:
    """횡단선을 뺄 이유(없으면 빈 글자)."""
    if unmarked(tags):
        return "칠 없음"
    if any(tags.get(key, "no") != "no" for key in ("bridge", "tunnel", "indoor")):
        return "육교 · 지하 · 실내"
    return ""


def turn(first: XY, middle: XY, last: XY) -> float:
    angle = math.atan2(last[1] - middle[1], last[0] - middle[0]) - math.atan2(middle[1] - first[1], middle[0] - first[0])
    return abs(math.degrees(math.atan2(math.sin(angle), math.cos(angle))))


def straight_parts(points: list[XY]) -> list[list[XY]]:
    """BEND 넘게 꺾이는 자리에서 나눈다."""
    points = [point for index, point in enumerate(points) if index == 0 or point != points[index - 1]]
    parts, start = [], 0
    for index in range(1, len(points) - 1):
        if turn(*points[index - 1:index + 2]) > BEND:
            parts.append(points[start:index + 1])
            start = index
    parts.append(points[start:])
    return [part for part in parts if len(part) > 1]


def length_of(points: list[XY]) -> float:
    return sum(math.dist(start, end) for start, end in zip(points, points[1:]))


def joined(parts: list[list[XY]]) -> list[list[XY]]:
    """끝점을 둘이서만 나눠 쓰고 곧게 이어지는 조각을 하나로(가운데 차선에서 끊어 그린 횡단보도). 이어서 MAX_LEN 을 넘으면 잇지 않는다."""
    parts = [list(part) for part in parts]
    ends: dict[XY, list[int]] = defaultdict(list)
    for index, part in enumerate(parts):
        ends[part[0]].append(index)
        ends[part[-1]].append(index)
    alive: dict[int, list[XY]] = dict(enumerate(parts))
    owner = list(range(len(parts)))

    def root(index: int) -> int:
        while owner[index] != index:
            index = owner[index]
        return index

    for point, users in ends.items():
        if len(users) != 2 or (one := root(users[0])) == (two := root(users[1])):
            continue
        left, right = alive[one], alive[two]
        if left[-1] != point:
            left = left[::-1]
        if right[0] != point:
            right = right[::-1]
        if turn(left[-2], point, right[1]) > BEND or length_of(left) + length_of(right) > MAX_LEN:
            continue
        alive[one] = left + right[1:]
        owner[two] = one
        del alive[two]
    return list(alive.values())


def line_box(points: list[XY]) -> Box:
    """거의 곧은 선 → 양 끝을 이은 횡단보도(폭 없음)."""
    (x1, y1), (x2, y2) = points[0], points[-1]
    return Box(((x1 + x2) / 2, (y1 + y2) / 2), math.atan2(y2 - y1, x2 - x1), math.dist(points[0], points[-1]))


class Region:
    """시도 경계 안인지. 위도 띠마다 걸친 변만 본다."""
    BAND = 0.005

    def __init__(self, polygons: list[list[list[list[float]]]]):
        self.bands: dict[int, list[tuple[float, float, float, float]]] = defaultdict(list)
        for ring in (ring for polygon in polygons for ring in polygon):
            for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
                for band in range(int(min(y1, y2) // self.BAND), int(max(y1, y2) // self.BAND) + 1):
                    self.bands[band].append((x1, y1, x2, y2))

    def has(self, lon: float, lat: float) -> bool:
        hits = sum((y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1
                   for x1, y1, x2, y2 in self.bands.get(int(lat // self.BAND), ()))
        return hits % 2 == 1


def features(path: Path) -> Iterator[dict[str, Any]]:
    with path.open(encoding="utf-8") as source:
        for line in source:
            line = line.strip().lstrip("\x1e")   # GeoJSONSeq 는 줄 앞에 RS 를 붙일 수 있다
            if line:
                yield json.loads(line)


def dump(ogr2ogr: str, source: str, out: Path, *options: str) -> Path:
    """ogr2ogr 로 경위도 GeoJSON 줄 파일을 만든다."""
    # OSM 드라이버의 임시 DB 가 기본 100 MB 를 넘으면 파일로 옮기다 멈춘다 — 메모리에 둔다(전국 판에서 약 1 GB)
    run([ogr2ogr, "--config", "OSM_MAX_TMPFILE_SIZE", "4000", "-f", "GeoJSONSeq", str(out), source, "-t_srs", "EPSG:4326", "-lco", "COORDINATE_PRECISION=7", *options], f"ogr2ogr({out.name})")
    return out


def meets(points: list[XY], roads: Lines) -> bool:
    """선이 찻길과 만나나(끝점만 닿아도)."""
    def side(one: XY, two: XY, point: XY) -> float:
        return (two[0] - one[0]) * (point[1] - one[1]) - (two[1] - one[1]) * (point[0] - one[0])

    for start, end in zip(points, points[1:]):
        middle = ((start[0] + end[0]) / 2, (start[1] + end[1]) / 2)
        for _, one, two in roads.near(middle, math.dist(start, end) / 2 + 0.1):
            if side(start, end, one) * side(start, end, two) <= 1e-6 and side(one, two, start) * side(one, two, end) <= 1e-6:
                return True
    return False


def read_crossings(ways: Path, nodes: Path, left: Counter[str]) -> list[tuple[list[XY], bool]]:
    """OSM 횡단선 → (곧은 조각(평면 m), 꺾인 선에서 나뉜 조각인지). 뺀 선은 이유별로 left 에 센다."""
    bare = {tuple(item["geometry"]["coordinates"]) for item in features(nodes) if unmarked(tags_of(item["properties"].get("other_tags")))}
    parts: list[tuple[list[XY], bool]] = []
    for item in features(ways):
        tags = tags_of(item["properties"].get("other_tags"))
        if tags.get("footway") != "crossing" or item["properties"]["highway"] not in WALKS:
            continue
        points = item["geometry"]["coordinates"]
        reason = refused(tags) or ("칠 없음" if any(tuple(point) in bare for point in points) else "")
        if reason:
            left[f"OSM 선 · {reason}"] += 1
            continue
        pieces = straight_parts([to_meters(*point) for point in points])
        parts += [(piece, len(pieces) > 1) for piece in pieces]
    return parts


def crossing_parts(pieces: list[tuple[list[XY], bool]], roads: Lines, left: Counter[str]) -> list[list[XY]]:
    """꺾인 선에서 나뉜 조각은 찻길을 지나는 것만 남기고(보도로 이어 그린 꼬리를 뺀다) 곧게 이어지는 것을 잇는다."""
    kept = [piece for piece, bent in pieces if not bent or meets(piece, roads)]
    left["OSM 선 조각 · 꺾인 선에서 찻길을 안 지나는 쪽"] += len(pieces) - len(kept)
    return joined(kept)


def read_roads(ways: Path, cells: set[tuple[int, int]]) -> Lines:
    roads = Lines(cells)
    for index, item in enumerate(features(ways)):
        if item["properties"]["highway"] in ROADS:
            roads.add(index, [to_meters(*point) for point in item["geometry"]["coordinates"]])
    return roads


# ── 서울 자료 ────────────────────────────────────────────────────────────────────
def shown_rows(rows: Iterable[dict[str, str]], key: str, view: str) -> dict[str, dict[str, str]]:
    """이력 줄들 → 관리번호: 지금 보이는 줄. 보이는 줄이 둘이면 이력ID 가 큰 것."""
    shown: dict[str, dict[str, str]] = {}
    for raw in rows:
        row = {name: (value or "").strip() for name, value in raw.items() if name}
        name = row[key]
        if row[view] == "002" and (name not in shown or int(row["이력ID"] or 0) > int(shown[name]["이력ID"] or 0)):
            shown[name] = row
    return shown


def point_of(row: dict[str, str]) -> XY | None:
    return (float(row["X좌표"]), float(row["Y좌표"])) if row["X좌표"] and row["Y좌표"] else None


def closed_reason(row: dict[str, str] | None, form: str, level: str) -> str:
    """지금 땅 위에 없는 것이면 이유."""
    if row is None or row[form] == "003":
        return "없어짐(안보기 · 제거)"
    return "고가 · 지하" if row[level] in ("002", "003") else ""


def seoul_boxes(faces: dict[str, list[XY]], shown: dict[str, dict[str, str]], roads: Lines, walks: Lines, parts: list[list[XY]],
                done: Boxes, left: Counter[str], put: Counter[str]) -> None:
    """서울 면과 새 점 → done 에. 넣은 수는 근거별로 put, 뺀 수는 이유별로 left."""
    lost: list[tuple[str, XY]] = []   # 면으로 못 정한 점 — OSM 선으로 확인되는지 다시 본다
    for name, ring in faces.items():
        row = shown.get(name)
        reason = closed_reason(row, "공사형태 (공통)", "고가 (공통)")
        box = smallest_box(ring)
        if reason or row is None or box is None:
            left[f"서울 면 · {reason or '빈 면'}"] += 1
            continue
        found, basis = walking_box(box, roads, walks)
        point = point_of(row)
        if point and ring_gap(point, ring) > POINT_GAP and not (found and runs_along(walks, found) == "long"):
            lost.append(("서울 면 · 최신 표의 점과 어긋남", point))
        elif found is None:
            left[f"서울 면 · {basis}"] += 1
        elif found.length < MIN_LEN or (found.depth or 0) < MIN_DEP:
            left["서울 면 · 너무 작음"] += 1
        elif done.has(found, 0):
            left["서울 면 · 겹쳐 등록됨"] += 1
        else:
            done.add(found)
            put[f"서울 면({ {'road': '찻길과 직각', 'walk': 'OSM 횡단선', 'shape': '긴 변'}[basis] })"] += 1
    for name, row in shown.items():
        if name in faces:
            continue
        reason, point = closed_reason(row, "공사형태 (공통)", "고가 (공통)"), point_of(row)
        if reason or point is None:
            left[f"서울 새 점 · {reason or '좌표 없음'}"] += 1
        else:
            lost.append(("서울 새 점 · 방향을 확인할 OSM 선 없음", point))
    for reason, point in lost:
        near = sorted((segment_gap(point, start, end), index) for index, start, end in walks.near(point, NEAR))
        if not near:
            left[reason] += 1
            continue
        box = line_box(parts[near[0][1]])
        if any(axis_gap(box.angle, line_box(parts[index]).angle) >= BEND for _, index in near):   # 대각선 횡단보도의 한가운데 · 모퉁이
            left["서울 점 · 방향이 다른 OSM 선이 둘 이상"] += 1
        elif not MIN_LEN <= box.length <= MAX_LEN:
            left["서울 점 · OSM 선 길이가 범위 밖"] += 1
        elif done.has(box, NEAR):
            left["서울 점 · 이미 실은 횡단보도"] += 1
        else:
            done.add(box)
            put["서울 점(OSM 횡단선으로 확인)"] += 1


def outside_boxes(parts: list[list[XY]], regions: dict[str, Region], done: Boxes, left: Counter[str], put: Counter[str]) -> None:
    """서울 밖 OSM 횡단선 → done 에."""
    for part in sorted(parts, key=length_of, reverse=True):
        box = line_box(part)
        place = to_lonlat(box.center)
        name = next((name for name, region in regions.items() if region.has(*place)), "")
        if not name:
            continue
        if box.length < MIN_LEN:
            left[f"{name} OSM · {MIN_LEN:g} m 미만"] += 1
        elif length_of(part) > MAX_LEN:
            left[f"{name} OSM · {MAX_LEN:g} m 넘음"] += 1
        elif done.has(box, NEAR):
            left[f"{name} OSM · 이미 실은 횡단보도"] += 1
        else:
            done.add(box)
            put[f"{name} OSM"] += 1


def crosswalk_feature(box: Box) -> dict[str, Any]:
    lon, lat = to_lonlat(box.center)
    props: dict[str, float] = {"dir": round(bearing(box.angle, lon, lat)) % 180, "len": round(box.length, 1)}
    if box.depth is not None:
        props["dep"] = round(box.depth, 1)
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(lon, 7), round(lat, 7)]}, "properties": props}


def signal_feature(row: dict[str, str]) -> dict[str, Any] | None:
    """신호등(부착대) 줄 → 점. 좌표가 없으면 None."""
    point = point_of(row)
    if point is None:
        return None
    lon, lat = to_lonlat(point)
    props: dict[str, Any] = {"kind": row["신호등종류"]} if row["신호등종류"] else {}
    numbers = re.search(r"ORDINATE_ARRAY\(([^)]*)\)", row["공간데이터"])
    line = [float(value) for value in numbers.group(1).split(",")] if numbers else []
    if len(line) == 4 and (arm := math.dist(line[:2], line[2:])) >= 0.1:   # 부착대 없는 등은 길이 0~0.005 m 로 적혀 있다
        props["dir"] = round(bearing(math.atan2(line[3] - line[1], line[2] - line[0]), lon, lat)) % 360
        props["arm"] = round(arm, 1)
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(lon, 7), round(lat, 7)]}, "properties": props}


def build_tiles(tippecanoe: str, items: Iterable[dict[str, Any]], out: Path, work: Path, layer: str, about: str, credit: str) -> int:
    """점들 → z14 타일. 하나도 솎지 않고(-r1 · 한도 없음) 타일 둘레에 여백을 두지 않는다(-b0). 다 쓴 뒤 이름을 바꿔 끼운다."""
    source, built, count = work / f"{layer}.geojsonl", work / f"{layer}.mbtiles", 0
    with source.open("w", encoding="utf-8") as sink:
        for item in items:
            sink.write(json.dumps(item, ensure_ascii=False, separators=(",", ":")) + "\n")
            count += 1
    run([tippecanoe, "-l", layer, "-P", "--no-tile-stats", "--quiet", "-n", out.stem, "-N", about, "-A", credit, "-o", str(built),
         "-Z", str(ZOOM), "-z", str(ZOOM), "-r1", "-b0", "--no-feature-limit", "--no-tile-size-limit", str(source)], f"tippecanoe({layer})")
    built.replace(out)
    print(f"{out}: {count:,}개 · {out.stat().st_size / 1e6:.2f} MB", file=sys.stderr)
    return count


def unpack_faces(path: Path, work: Path) -> Path:
    """받은 zip 안의 A004_A(횡단보도) zip 을 푼 자리의 shp. 안쪽 zip 이름은 한글이 깨질 수 있어 앞 글자로 찾는다."""
    with zipfile.ZipFile(path) as archive:
        inner = [name for name in archive.namelist() if name.startswith("A004_A") and name.lower().endswith(".zip")]
        if len(inner) != 1:
            raise SystemExit(f"{path.name}: 안에 A004_A….zip 이 하나 있어야 해요")
        (work / "a004.zip").write_bytes(archive.read(inner[0]))
    with zipfile.ZipFile(work / "a004.zip") as archive:
        for name in archive.namelist():
            if Path(name).stem == "A004_A":
                (work / Path(name).name).write_bytes(archive.read(name))
    return work / "A004_A.shp"


def main() -> None:
    parser = argparse.ArgumentParser(description="서울 횡단보도 면 + OSM 횡단선 → 횡단보도 벡터 타일(MBTiles)")
    parser.add_argument("--faces", type=Path, required=True, help="OA-15554 「횡단보도 위치 및 부착대 정보」 zip")
    parser.add_argument("--table", type=Path, required=True, help="OA-15554 「횡단보도 정보」 최신 csv")
    parser.add_argument("--osm", type=Path, required=True, help="Geofabrik south-korea osm.pbf")
    parser.add_argument("--signals", type=Path, help="OA-15546 「신호등(부착대)」 csv — 주면 <결과 자리>/kr-signals.mbtiles 도 짓는다")
    parser.add_argument("--out", type=Path, default=OUT, help=f"결과 파일(기본 {OUT.relative_to(ROOT)})")
    args = parser.parse_args()
    missing = [str(path) for path in (args.faces, args.table, args.osm, args.signals) if path and not path.is_file()]
    if missing:
        raise SystemExit("없는 파일: " + ", ".join(missing))
    ogr2ogr = tool("OGR2OGR", "ogr2ogr", GDAL_FALLBACK)
    tippecanoe = tool("TIPPECANOE", "tippecanoe")
    out: Path = args.out
    out.parent.mkdir(parents=True, exist_ok=True)
    work = out.with_name(out.name + ".work")
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir()
    left, put = Counter[str](), Counter[str]()
    try:
        # 1) 원자료 → 경위도 줄 파일
        shp = unpack_faces(args.faces, work)
        faces = {item["properties"]["MGRNU"]: closed([to_meters(*point) for point in item["geometry"]["coordinates"][0]])
                 for item in features(dump(ogr2ogr, str(shp), work / "faces.geojsonl", "-s_srs", "EPSG:5186", "-select", "MGRNU"))
                 if item.get("geometry") and item["geometry"]["type"] == "Polygon"}
        pbf, spat = str(args.osm), ("-spat", *BOUNDS)
        ways = dump(ogr2ogr, pbf, work / "ways.geojsonl", *spat, "-sql", "SELECT highway, other_tags FROM lines WHERE highway IS NOT NULL")
        nodes = dump(ogr2ogr, pbf, work / "nodes.geojsonl", *spat, "-sql", "SELECT other_tags FROM points WHERE highway = 'crossing'")
        names = ", ".join(f"'{name}'" for name in OUTSIDE)
        states = dump(ogr2ogr, pbf, work / "states.geojsonl", "-sql",
                      f"SELECT name FROM multipolygons WHERE boundary = 'administrative' AND admin_level = '4' AND name IN ({names})")
        regions = {item["properties"]["name"]: Region(item["geometry"]["coordinates"]) for item in features(states)}
        if set(regions) != set(OUTSIDE):
            raise SystemExit(f"OSM 에서 시도 경계를 못 찾았어요: {sorted(set(OUTSIDE) - set(regions))}")
        with args.table.open(encoding="cp949", newline="") as source:
            shown = shown_rows(csv.DictReader(source), "횡단보도관리번호", "표출구분 (공통)")
        # 2) 횡단보도 고르기
        pieces = read_crossings(ways, nodes, left)
        cells = {cell for ring in faces.values() for cell in cells_around(ring[0], MAX_LEN)}
        cells |= {cell for piece, bent in pieces if bent for point in piece for cell in cells_around(point, MAX_LEN)}
        roads = read_roads(ways, cells)
        parts = crossing_parts(pieces, roads, left)
        walks = Lines()
        for index, part in enumerate(parts):
            walks.add(index, part)
        done = Boxes()
        seoul_boxes(faces, shown, roads, walks, parts, done, left, put)
        outside_boxes(parts, regions, done, left, put)
        for title, counts in (("넣음", put), ("뺌", left)):
            print(f"{title} {sum(counts.values()):,}", file=sys.stderr)
            for reason, count in counts.most_common():
                print(f"  {reason}: {count:,}", file=sys.stderr)
        # 3) 타일
        build_tiles(tippecanoe, map(crosswalk_feature, done.all), out, work, LAYER,
                    f"횡단보도({args.table.stem}, {args.osm.name})", ATTRIBUTION)
        if args.signals:
            with args.signals.open(encoding="cp949", newline="") as source:
                lamps = shown_rows(csv.DictReader(source), "부착대관리번호", "표출구분")
            kept = [row for row in lamps.values() if not closed_reason(row, "공사형태", "고가")]
            build_tiles(tippecanoe, filter(None, map(signal_feature, kept)), out.with_name("kr-signals.mbtiles"), work, SIGNAL_LAYER,
                        f"신호등(부착대)({args.signals.stem})", SIGNAL_ATTRIBUTION)
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
