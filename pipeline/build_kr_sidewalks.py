#!/usr/bin/env python3
"""국토지리정보원 국가기본도 보도경계면(V-World dsId=20250121DS00018) 시도 zip 들 → 인도 면 벡터 타일 한 파일(MBTiles).

    python3 pipeline/build_kr_sidewalks.py [--out build/kr-sidewalks.mbtiles] <시도 zip>…
    예) python3 pipeline/build_kr_sidewalks.py ~/Downloads/kr-sidewalks/국가기본도_보도경계면_{서울,인천,경기,강원특별자치도,충남}.zip

- 출처: V-World 「국가기본도_보도경계면」 https://www.vworld.kr/dtmk/dtmk_ntads_s002.do?dsId=20250121DS00018 (국토지리정보원 · CC BY — 출처 표시).
  받기는 V-World 로그인이 있어야 해서 이 스크립트는 받지 않는다 — 화면에서 받은 시도 zip 경로를 넘긴다. 갱신은 연 1회(2026-07 판).
- zip 안은 shp 한 벌(ngii_tn_ftpth_bndry_<시도코드>_<기준월>.shp · .dbf · .shx · .prj · .cst(EUC-KR) · .fix — EPSG:5179).
  도형은 Polygon(인도 한 조각 — 교차로 · 횡단보도에서 끊긴다 · 드물게 구멍), 칸은 관리용뿐이다(gid · nf_id 고유번호 · 등록 · 변경 일자 ·
  cschg_se 변경 구분 · mesrmth_se 측정 방법 P/F · mnent_nm "최초배포") — 폭 · 종류 칸이 없다.
  2026-07 판: 서울 26,557 · 인천 14,811 · 경기 67,139 · 강원 21,923 · 충남 21,347 면(넓이 서울 11.7 km² · 면 하나 중앙 약 270 m²).
- 겹친 면: 시도 경계에서 같은 면이 두 번 들 수 있어 도로와 같은 열쇠(테두리 상자 약 1 m + 넓이 2% 단계 · build_kr_roads.same_shape_key)로 한 번만 싣는다.
  고리 방향은 믿지 않고 포함 관계로 바깥 · 구멍을 다시 가른다(OGR_ORGANIZE_POLYGONS=DEFAULT — 실폭도로에서 면이 빠진 적이 있다).
- 결과 층 하나 `sidewalk`, 칸 없음(도형만 — 원본에 그릴 때 쓸 칸이 없다).
- 줌 14 하나. 인도(폭 2~5 m)는 z14 에서도 1픽셀이 안 된다 — 그 위 줌은 지도가 z14 타일을 키워 쓴다(실폭도로 z14 와 같은 자리).
  면을 하나도 버리지 않고 작은 면도 뭉개지 않는다. 맞닿은 면의 경계를 똑같이 줄인다(--detect-shared-borders — 따로 줄이면 조각 사이에 틈이 난다).
- 도구 · 중간 파일 · 바꿔 끼우기는 pipeline/build_kr_buildings.py 와 같다(ogr2ogr · tippecanoe, 중간 파일 <결과>.work/, 기본 출력 build/ 는 git 무시).
- 서버에 싣기: 결과는 git · 릴리스에 넣지 않는다. 서버가 SYUNG_SIDEWALKS_MBTILES(기본 /var/lib/subway-live/kr-sidewalks.mbtiles)를 읽어
  /api/sidewalks/{z}/{x}/{y}.pbf 로 낸다(server/routes/sidewalks.py). 옆 이름으로 올린 뒤 mv 로 바꿔 끼우면 서버가 다음 요청부터 새 파일을 연다(재시작 없음):
      scp build/kr-sidewalks.mbtiles <서버>:/var/lib/subway-live/kr-sidewalks.mbtiles.new
      ssh <서버> 'mv /var/lib/subway-live/kr-sidewalks.mbtiles.new /var/lib/subway-live/kr-sidewalks.mbtiles'
- 연간 갱신: V-World 에 로그인해 다섯 시도 zip 을 새 기준월로 받는다 → 이 스크립트로 다시 짓는다 → 위처럼 바꿔 끼운다.
- 출처 표시(CC BY — 지도에 꼭): 「국토지리정보원 국가기본도 보도경계면(V-World)」 — 타일 metadata attribution 에도 넣는다(ATTRIBUTION).
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import IO

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from pipeline.build_kr_buildings import GDAL_FALLBACK, run, shps_in, tool  # noqa: E402
from pipeline.build_kr_roads import measure, rings_of, same_shape_key  # noqa: E402

OUT = ROOT / "build" / "kr-sidewalks.mbtiles"
LAYER = "sidewalk"
ZOOM = 14
ATTRIBUTION = "국토지리정보원 국가기본도 보도경계면(V-World)"


def feed(ogr2ogr: str, path: Path, sink: IO[str], seen: set[tuple[int, ...]]) -> tuple[int, int]:
    """시도 zip 하나 → WGS84 GeoJSON 줄(칸 없음)로 sink 에. (쓴 면 수, 겹쳐 건너뛴 수 — 넓이 0 인 면 포함)."""
    written = skipped = 0
    for shp in shps_in(path):
        command = [ogr2ogr, "--config", "OGR_ORGANIZE_POLYGONS", "DEFAULT",
                   "-f", "GeoJSONSeq", "/vsistdout/", f"/vsizip/{path.resolve()}/{shp}",
                   "-oo", "ENCODING=CP949", "-t_srs", "EPSG:4326", "-lco", "COORDINATE_PRECISION=7",
                   "-sql", f'SELECT gid FROM "{Path(shp).stem}"']
        with subprocess.Popen(command, stdout=subprocess.PIPE, text=True, encoding="utf-8") as proc:
            assert proc.stdout is not None
            for line in proc.stdout:
                line = line.strip().lstrip("\x1e")   # GeoJSONSeq 는 줄 앞에 RS 를 붙일 수 있다
                if not line:
                    continue
                geometry = json.loads(line).get("geometry")
                if not geometry or not rings_of(geometry):
                    continue
                area = measure(geometry)[0]
                key = same_shape_key(geometry, area)
                if area <= 0 or key in seen:
                    skipped += 1
                    continue
                seen.add(key)
                sink.write(json.dumps({"type": "Feature", "geometry": geometry, "properties": {}}, separators=(",", ":")) + "\n")
                written += 1
        if proc.returncode:
            raise SystemExit(f"{path.name}/{shp}: ogr2ogr 가 실패했어요(종료 코드 {proc.returncode})")
    return written, skipped


def main() -> None:
    parser = argparse.ArgumentParser(description="국가기본도 보도경계면 시도 zip → 인도 면 벡터 타일(MBTiles)")
    parser.add_argument("zips", nargs="+", type=Path, help="V-World 에서 받은 시도 zip(국가기본도_보도경계면_<시도>.zip)")
    parser.add_argument("--out", type=Path, default=OUT, help=f"결과 파일(기본 {OUT.relative_to(ROOT)})")
    args = parser.parse_args()
    missing = [str(path) for path in args.zips if not path.is_file()]
    if missing:
        raise SystemExit("없는 파일: " + ", ".join(missing))
    ogr2ogr = tool("OGR2OGR", "ogr2ogr", GDAL_FALLBACK)
    tippecanoe = tool("TIPPECANOE", "tippecanoe")
    out: Path = args.out
    out.parent.mkdir(parents=True, exist_ok=True)
    work = out.with_name(out.name + ".work")
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir()
    try:
        # 1) 시도마다 WGS84 GeoJSON 줄로 한 파일에. 겹친 면은 시도를 넘어서도 한 번만
        features, total, seen = work / "sidewalks.geojsonl", 0, set[tuple[int, ...]]()
        with features.open("w", encoding="utf-8") as sink:
            for path in args.zips:
                count, skipped = feed(ogr2ogr, path, sink, seen)
                total += count
                print(f"{path.name}: 면 {count:,} · 겹침 · 빈 면 건너뜀 {skipped:,}", file=sys.stderr, flush=True)
        # 2) z14 하나: 면을 하나도 버리지 않고(크기 · 개수 한도 없음 · 아주 작은 면도 뭉개지 않음) → 다 쓴 뒤 이름을 바꿔 끼운다
        sources = ", ".join(path.stem for path in args.zips)
        built = work / "z14.mbtiles"
        run([tippecanoe, "-l", LAYER, "-P", "--no-tile-stats", "--quiet", "--detect-shared-borders",
             "-n", "kr-sidewalks", "-N", f"국가기본도 보도경계면({sources})", "-A", ATTRIBUTION,
             "-o", str(built), "-Z", str(ZOOM), "-z", str(ZOOM),
             "--no-feature-limit", "--no-tile-size-limit", "--no-tiny-polygon-reduction-at-maximum-zoom", str(features)], "tippecanoe(z14)")
        built.replace(out)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    print(f"{out}: 면 {total:,} · {out.stat().st_size / 1e6:.1f} MB", file=sys.stderr)


if __name__ == "__main__":
    main()
