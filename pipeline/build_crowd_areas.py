#!/usr/bin/env python3
"""서울 실시간 혼잡도(/api/crowd)의 장소 영역 모양 → data/crowd/areas.json.

    python3 pipeline/build_crowd_areas.py <받아 둔 zip>

- 출처: 서울 열린데이터광장 「서울시 실시간 인구데이터」(OA-21778) 첨부 「서울시 주요 121장소 영역.zip」
  (https://data.seoul.go.kr/dataList/OA-21778/S/1/datasetView.do → 파일내려받기 2번 · 2026-04-14 판).
  누리집이 파일 목록 화면을 거친 POST 로만 내려 주어 이 스크립트는 받지 않는다 — 화면에서 받은 zip 경로를 넘긴다.
- zip 안은 shp 한 벌(Polygon · WGS84 · .cpg UTF-8 · 필드 AREA_CD / CATEGORY / AREA_NM). 표준 라이브러리로 읽는다.
- 고리 방향: shp 는 바깥 고리가 시계 방향 · 구멍이 반시계 방향이다. GeoJSON(RFC 7946)은 바깥 반시계 · 구멍 시계라 뒤집어 쓴다.
  바깥 고리가 둘 이상인 장소는 MultiPolygon.
- areaM2: 바깥 고리 넓이 − 구멍 넓이(구면 근사, ㎡ 반올림). 겹치는 영역에서 "가장 작은 곳" 을 고를 때 쓴다(계획서 결정).
- 좌표는 원본 그대로(소수 6자리까지). 장소 차례는 AREA_CD 순.
"""

from __future__ import annotations

import json
import math
import struct
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "crowd" / "areas.json"
SOURCE = "서울 열린데이터광장 OA-21778 「서울시 주요 121장소 영역.zip」"
EARTH_RADIUS = 6378137.0


def read_zip(path: Path) -> tuple[bytes, bytes, str]:
    """zip 안의 .shp · .dbf 바이트와 .cpg 글자 인코딩(없으면 utf-8)."""
    with zipfile.ZipFile(path) as archive:
        found: dict[str, bytes] = {}
        for info in archive.infolist():
            suffix = info.filename.rsplit(".", 1)[-1].lower()
            if not info.is_dir() and suffix in ("shp", "dbf", "cpg"):
                if suffix in found:
                    raise SystemExit(f"zip 안에 .{suffix} 가 둘 이상이에요")
                found[suffix] = archive.read(info)
    if "shp" not in found or "dbf" not in found:
        raise SystemExit("zip 안에 .shp · .dbf 가 없어요")
    encoding = found.get("cpg", b"utf-8").decode("ascii").strip() or "utf-8"
    return found["shp"], found["dbf"], encoding


def read_shapes(data: bytes) -> list[list[list[tuple[float, float]]]]:
    """.shp 의 Polygon(5) 레코드마다 고리 목록. 다른 모양 형식은 멈춘다."""
    shape_type = struct.unpack("<i", data[32:36])[0]
    if shape_type != 5:
        raise SystemExit(f"Polygon(5) 이 아니에요: {shape_type}")
    shapes: list[list[list[tuple[float, float]]]] = []
    offset = 100
    while offset < len(data):
        length = struct.unpack(">i", data[offset + 4:offset + 8])[0] * 2
        record = data[offset + 8:offset + 8 + length]
        offset += 8 + length
        if struct.unpack("<i", record[:4])[0] == 0:   # 빈 모양
            shapes.append([])
            continue
        parts_count, points_count = struct.unpack("<2i", record[36:44])
        parts = list(struct.unpack(f"<{parts_count}i", record[44:44 + 4 * parts_count]))
        start = 44 + 4 * parts_count
        flat = struct.unpack(f"<{points_count * 2}d", record[start:start + 16 * points_count])
        points = [(flat[index * 2], flat[index * 2 + 1]) for index in range(points_count)]
        bounds = [*parts, points_count]
        shapes.append([points[bounds[index]:bounds[index + 1]] for index in range(parts_count)])
    return shapes


def read_records(data: bytes, encoding: str) -> list[dict[str, str]]:
    """.dbf 레코드(지운 표시 레코드는 뺀다 — 그러면 shp 와 줄 수가 달라져 아래에서 멈춘다)."""
    count, header_size, record_size = struct.unpack("<IHH", data[4:12])
    fields: list[tuple[str, int]] = []
    offset = 32
    while data[offset] != 0x0D:
        name = data[offset:offset + 11].split(b"\0", 1)[0].decode("ascii")
        fields.append((name, data[offset + 16]))
        offset += 32
    records: list[dict[str, str]] = []
    for index in range(count):
        row = data[header_size + index * record_size:header_size + (index + 1) * record_size]
        if row[:1] == b"*":
            continue
        cursor, values = 1, {}
        for name, size in fields:
            values[name] = row[cursor:cursor + size].decode(encoding).strip()
            cursor += size
        records.append(values)
    return records


def ring_area(ring: list[tuple[float, float]]) -> float:
    """구면 고리 넓이(㎡, 부호 있음 — 반시계가 양수 · 시계 방향이 음수). 작은 영역에 쓰는 구면 근사식
    (이 합은 반시계일 때 음수로 나와 부호를 뒤집어 돌려준다)."""
    total = 0.0
    for index in range(len(ring) - 1):
        lng1, lat1 = ring[index]
        lng2, lat2 = ring[index + 1]
        total += math.radians(lng2 - lng1) * (2 + math.sin(math.radians(lat1)) + math.sin(math.radians(lat2)))
    return -total * EARTH_RADIUS * EARTH_RADIUS / 2


def to_geometry(rings: list[list[tuple[float, float]]]) -> tuple[dict[str, object], float]:
    """shp 고리 → GeoJSON 모양(RFC 7946 방향)과 넓이(㎡)."""
    polygons: list[list[list[tuple[float, float]]]] = []
    area = 0.0
    for ring in rings:
        signed = ring_area(ring)
        if signed < 0:   # 시계 방향 = 바깥 고리 → 반시계로
            polygons.append([ring[::-1]])
            area += -signed
        else:            # 반시계 = 구멍 → 시계로, 바로 앞 바깥 고리에 붙인다
            if not polygons:
                raise SystemExit("바깥 고리보다 구멍이 먼저 나왔어요")
            polygons[-1].append(ring[::-1])
            area -= signed
    coordinates = [[[[round(lng, 6), round(lat, 6)] for lng, lat in ring] for ring in polygon] for polygon in polygons]
    if len(coordinates) == 1:
        return {"type": "Polygon", "coordinates": coordinates[0]}, area
    return {"type": "MultiPolygon", "coordinates": coordinates}, area


def build(zip_path: Path) -> dict[str, object]:
    shp, dbf, encoding = read_zip(zip_path)
    shapes, records = read_shapes(shp), read_records(dbf, encoding)
    if len(shapes) != len(records):
        raise SystemExit(f"모양 {len(shapes)}개 · 속성 {len(records)}줄 — 수가 달라요")
    features: list[dict[str, object]] = []
    for rings, record in zip(shapes, records):
        code = record.get("AREA_CD", "")
        if not code or not rings:
            raise SystemExit(f"코드나 모양이 빈 줄이 있어요: {record}")
        geometry, area = to_geometry(rings)
        features.append({"type": "Feature",
                         "properties": {"code": code, "name": record.get("AREA_NM", ""), "category": record.get("CATEGORY", ""),
                                        "areaM2": round(area)},
                         "geometry": geometry})
    codes = [feature["properties"]["code"] for feature in features]   # type: ignore[index]
    if len(set(codes)) != len(codes):
        raise SystemExit("장소 코드가 겹쳐요")
    features.sort(key=lambda feature: feature["properties"]["code"])   # type: ignore[index]
    return {"source": SOURCE, "builtAt": datetime.now(timezone.utc).strftime("%Y-%m-%d"), "count": len(features),
            "type": "FeatureCollection", "features": features}


def main() -> None:
    if len(sys.argv) != 2 or sys.argv[1].startswith("-"):
        print(__doc__)
        raise SystemExit(2)
    result = build(Path(sys.argv[1]))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{OUT.relative_to(ROOT)}: {result['count']}곳")


if __name__ == "__main__":
    main()
