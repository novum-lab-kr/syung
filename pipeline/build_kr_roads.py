#!/usr/bin/env python3
"""행정안전부 도로명주소 실폭도로(V-World dsId=30057) 시도 zip 들 → 도로 면 벡터 타일 한 파일(MBTiles).

    python3 pipeline/build_kr_roads.py [--out build/kr-roads.mbtiles] <시도 zip>…
    예) python3 pipeline/build_kr_roads.py ~/Downloads/"(도로명주소)실폭도로_서울.zip" …_인천.zip …_경기.zip

- 출처: V-World 「(도로명주소)실폭도로」 https://www.vworld.kr/dtmk/dtmk_ntads_s002.do?dsId=30057 (행정안전부).
  V-World 화면의 이용 조건은 "지정 안 됨"이고, 같은 자료의 공공데이터포털 판은 공공누리 1유형(출처 표시)이다 — 출처를 지도에 적는다.
  받기는 V-World 로그인이 있어야 해서 이 스크립트는 받지 않는다 — 화면에서 받은 시도 zip 경로를 넘긴다(서울 11 · 인천 28 · 경기 41).
- zip 안은 shp 한 벌(TL_SPRD_RW_<시도>[_<기준월>].shp · .dbf · .shx · .prj · .cpg — 글자 EUC-KR · EPSG:5179).
  도형은 Polygon(드물게 MultiPolygon), 칸은 OPERT_DE(작업 일시) · RW_SN(도로 일련번호) · SIG_CD(시군구) 뿐이다 — 폭 · 등급 · 차로 수 ·
  차도/보도 구분이 없다. 면은 길 한 토막(교차로에서 잘린다) 단위이고 인도까지 들어 있다(강남대로 면 폭 약 52~55 m · 계획 폭 50 m).
  2026-11 기준: 서울 65,518 · 인천 39,946 · 경기 221,011 면. 일부 고리 감는 방향이 틀려 ogr2ogr 가 고치며 경고를 찍는다(그대로 둔다).
- 겹친 면: 두 구(區)의 경계 길은 구마다 같은 면을 따로 등록했다(강남대로 — 서초 11650 · 강남 11680 각각, 꼭짓점 수가 조금 다르다).
  테두리 상자(약 1 m 격자)와 넓이(2% 단계)가 같은 면은 처음 것 하나만 싣는다(서울 1,143개 · 3.8 km² 덜어 냄). 일부만 겹친 면은 그대로 둔다.
- 결과 층 하나 `road`, 칸 하나:
    w  그 면(길 토막)의 폭 m(소수 1자리). 면을 넓이 A · 둘레 P 가 같은 직사각형으로 보고 짧은 변을 푼 값 (P − √(P² − 16A)) / 4.
       곧은 · 굽은 길 토막은 실제 폭에 가깝고(강남대로 53.9 m), 교차로 · 갈래가 많은 토막은 작게 나온다. P² < 16A(정사각형보다 뭉툭)면 √A.
       인도를 포함한 폭이다(원본에 차도/보도 구분이 없다).
- 줌 13~14. 심시티 도로는 z14 부터 칠한다(web/city/style.mts — 골목은 z15 · 밤 빛만 z13). 그 위 줌은 지도가 z14 타일을 키워 쓴다.
  z14 는 면을 하나도 버리지 않고(작은 면도 뭉개지 않음), z13 은 타일이 Z13_BYTES(gzip)를 넘으면 작은 면부터 덜어 낸다 — 두 번 지어 tile-join 으로 합친다.
  두 줌 모두 맞닿은 면의 경계를 똑같이 줄인다(--detect-shared-borders — 따로 줄이면 토막 사이에 틈이 난다).
- 도구 · 중간 파일 · 바꿔 끼우기는 pipeline/build_kr_buildings.py 와 같다(ogr2ogr · tippecanoe · tile-join, 중간 파일 <결과>.work/, 기본 출력 build/ 는 git 무시).
- 서버에 싣기: 결과는 git · 릴리스에 넣지 않는다. 서버가 SYUNG_ROADS_MBTILES(기본 /var/lib/subway-live/kr-roads.mbtiles)를 읽어
  /api/roads/{z}/{x}/{y}.pbf 로 낸다(server/routes/roads.py). 옆 이름으로 올린 뒤 mv 로 바꿔 끼우면 서버가 다음 요청부터 새 파일을 연다(재시작 없음):
      scp build/kr-roads.mbtiles <서버>:/var/lib/subway-live/kr-roads.mbtiles.new
      ssh <서버> 'mv /var/lib/subway-live/kr-roads.mbtiles.new /var/lib/subway-live/kr-roads.mbtiles'
- 출처 표시(지도에 꼭): 「행정안전부 도로명주소 실폭도로(V-World)」 — 타일 metadata attribution 에도 넣는다(ATTRIBUTION).
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
from pathlib import Path
from typing import IO, Any

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from pipeline.build_kr_buildings import GDAL_FALLBACK, run, shps_in, tool  # noqa: E402

OUT = ROOT / "build" / "kr-roads.mbtiles"
LAYER = "road"
MIN_ZOOM, MAX_ZOOM = 13, 14
Z13_BYTES = 60_000   # z13 타일 하나의 gzip 크기 상한(z14 는 한도 없음) — z13 에선 골목(약 3 m)이 1픽셀도 안 된다
ATTRIBUTION = "행정안전부 도로명주소 실폭도로(V-World)"
METERS_PER_DEGREE = 111_320.0   # 위도 1도(경도는 cos(위도)를 곱한다) — 길 토막 크기에선 평면으로 봐도 된다


def rings_of(geometry: dict[str, Any]) -> list[list[list[list[float]]]]:
    """Polygon · MultiPolygon → 다각형마다 [바깥 고리, 구멍…]. 다른 도형은 빈 목록."""
    if geometry.get("type") == "Polygon":
        return [geometry["coordinates"]]
    if geometry.get("type") == "MultiPolygon":
        return list(geometry["coordinates"])
    return []


def measure(geometry: dict[str, Any]) -> tuple[float, float]:
    """(넓이 m², 둘레 m — 구멍 둘레 포함). 위경도를 첫 꼭짓점 위도의 평면 m 로 펴서 잰다."""
    polygons = rings_of(geometry)
    if not polygons or not polygons[0] or not polygons[0][0]:
        return 0.0, 0.0
    across = METERS_PER_DEGREE * math.cos(math.radians(polygons[0][0][0][1]))
    area = perimeter = 0.0
    for polygon in polygons:
        for index, ring in enumerate(polygon):
            points = [(lon * across, lat * METERS_PER_DEGREE) for lon, lat, *_ in ring]
            twice = sum(ax * by - bx * ay for (ax, ay), (bx, by) in zip(points, points[1:]))
            area += abs(twice) / 2 * (1 if index == 0 else -1)
            perimeter += sum(math.dist(start, end) for start, end in zip(points, points[1:]))
    return max(area, 0.0), perimeter


def width_of(area: float, perimeter: float) -> float:
    """넓이 · 둘레가 같은 직사각형의 짧은 변(m, 소수 1자리). 정사각형보다 뭉툭하면(P² < 16A) √A."""
    rest = perimeter * perimeter - 16 * area
    width = (perimeter - math.sqrt(rest)) / 4 if rest > 0 else math.sqrt(area)
    return round(width, 1)


def same_shape_key(geometry: dict[str, Any], area: float) -> tuple[int, ...]:
    """겹쳐 등록된 같은 면을 가르는 열쇠: 바깥 고리 테두리 상자(1e-5도 ≈ 1 m 격자) + 넓이(2% 단계)."""
    outer = [point for polygon in rings_of(geometry) for point in polygon[0]]
    lons, lats = [point[0] for point in outer], [point[1] for point in outer]
    box = (round(min(lons) * 1e5), round(min(lats) * 1e5), round(max(lons) * 1e5), round(max(lats) * 1e5))
    return (*box, round(math.log(max(area, 1.0)) * 50))


def feed(ogr2ogr: str, path: Path, sink: IO[str], seen: set[tuple[int, ...]]) -> tuple[int, int]:
    """시도 zip 하나 → WGS84 GeoJSON 줄(칸 w 만)로 sink 에. (쓴 면 수, 겹쳐 건너뛴 수 — 넓이 0 인 면 포함)."""
    written = skipped = 0
    for shp in shps_in(path):
        # OGR_ORGANIZE_POLYGONS=DEFAULT: 고리 방향을 믿지 않고 포함 관계로 바깥 · 구멍을 다시 가른다.
        # 원자료 일부는 감는 방향이 틀려(작은 고리가 바깥 · 큰 고리가 구멍으로 붙어) 넓이가 0 아래로 나와
        # 면 302개(길 약 92 km — 분당내곡로 등)가 빠졌다(2026-12-13 누락 점검).
        command = [ogr2ogr, "--config", "OGR_ORGANIZE_POLYGONS", "DEFAULT",
                   "-f", "GeoJSONSeq", "/vsistdout/", f"/vsizip/{path.resolve()}/{shp}",
                   "-oo", "ENCODING=CP949", "-t_srs", "EPSG:4326", "-lco", "COORDINATE_PRECISION=7",
                   "-sql", f'SELECT RW_SN FROM "{Path(shp).stem}"']
        with subprocess.Popen(command, stdout=subprocess.PIPE, text=True, encoding="utf-8") as proc:
            assert proc.stdout is not None
            for line in proc.stdout:
                line = line.strip().lstrip("\x1e")   # GeoJSONSeq 는 줄 앞에 RS 를 붙일 수 있다
                if not line:
                    continue
                geometry = json.loads(line).get("geometry")
                if not geometry or not rings_of(geometry):
                    continue
                area, perimeter = measure(geometry)
                key = same_shape_key(geometry, area)
                if area <= 0 or key in seen:
                    skipped += 1
                    continue
                seen.add(key)
                sink.write(json.dumps({"type": "Feature", "geometry": geometry, "properties": {"w": width_of(area, perimeter)}},
                                      separators=(",", ":")) + "\n")
                written += 1
        if proc.returncode:
            raise SystemExit(f"{path.name}/{shp}: ogr2ogr 가 실패했어요(종료 코드 {proc.returncode})")
    return written, skipped


def main() -> None:
    parser = argparse.ArgumentParser(description="도로명주소 실폭도로 시도 zip → 도로 면 벡터 타일(MBTiles)")
    parser.add_argument("zips", nargs="+", type=Path, help="V-World 에서 받은 시도 zip((도로명주소)실폭도로_<시도>.zip)")
    parser.add_argument("--out", type=Path, default=OUT, help=f"결과 파일(기본 {OUT.relative_to(ROOT)})")
    args = parser.parse_args()
    missing = [str(path) for path in args.zips if not path.is_file()]
    if missing:
        raise SystemExit("없는 파일: " + ", ".join(missing))
    ogr2ogr = tool("OGR2OGR", "ogr2ogr", GDAL_FALLBACK)
    tippecanoe, tile_join = tool("TIPPECANOE", "tippecanoe"), tool("TILE_JOIN", "tile-join")
    out: Path = args.out
    out.parent.mkdir(parents=True, exist_ok=True)
    work = out.with_name(out.name + ".work")
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir()
    try:
        # 1) 시도마다 WGS84 GeoJSON 줄로 한 파일에(타일을 두 번 짓는다). 겹친 면은 시도를 넘어서도 한 번만(경계 길)
        features, total, seen = work / "roads.geojsonl", 0, set[tuple[int, ...]]()
        with features.open("w", encoding="utf-8") as sink:
            for path in args.zips:
                count, skipped = feed(ogr2ogr, path, sink, seen)
                total += count
                print(f"{path.name}: 면 {count:,} · 겹침 · 빈 면 건너뜀 {skipped:,}", file=sys.stderr, flush=True)
        common = [tippecanoe, "-l", LAYER, "-P", "--no-tile-stats", "--quiet", "--detect-shared-borders", str(features)]
        # 2) z14: 면을 하나도 버리지 않고(크기 · 개수 한도 없음 · 아주 작은 면도 뭉개지 않음)
        run([*common, "-o", str(work / "z14.mbtiles"), "-Z", str(MAX_ZOOM), "-z", str(MAX_ZOOM),
             "--no-feature-limit", "--no-tile-size-limit", "--no-tiny-polygon-reduction-at-maximum-zoom"], "tippecanoe(z14)")
        # 3) z13: 한 화면에 타일이 4배로 넓다 — 타일이 Z13_BYTES(gzip)를 넘으면 작은 면부터 덜어 낸다
        run([*common, "-o", str(work / "z13.mbtiles"), "-Z", str(MIN_ZOOM), "-z", str(MIN_ZOOM),
             "--drop-smallest-as-needed", "-M", str(Z13_BYTES)], "tippecanoe(z13)")
        # 4) 한 파일로 합친다 → 다 쓴 뒤 이름을 바꿔 끼운다
        sources = ", ".join(path.stem for path in args.zips)
        joined = work / "joined.mbtiles"
        run([tile_join, "-pk", "-n", "kr-roads", "-N", f"도로명주소 실폭도로({sources})", "-A", ATTRIBUTION,
             "-o", str(joined), str(work / "z13.mbtiles"), str(work / "z14.mbtiles")], "tile-join")
        joined.replace(out)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    print(f"{out}: 면 {total:,} · {out.stat().st_size / 1e6:.1f} MB", file=sys.stderr)


if __name__ == "__main__":
    main()
