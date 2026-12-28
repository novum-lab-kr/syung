#!/usr/bin/env python3
"""국토부 GIS건물통합정보(V-World dsId=18) 시도 zip 들 → 건물 벡터 타일 한 파일(MBTiles).

    python3 pipeline/build_kr_buildings.py [--out build/kr-buildings.mbtiles] <시도 zip>…
    예) python3 pipeline/build_kr_buildings.py ~/Downloads/kr-buildings/AL_D010_{11,28,41,51,44}_20261209.zip
    운영 파일은 다섯 시도(서울 11 · 인천 28 · 경기 41 · 강원 51 · 충남 44)다 — 하나라도 빼고 지어 바꿔 끼우면 그 시도 건물이 지도에서 사라진다.

- 출처: V-World 「GIS건물통합정보」 https://www.vworld.kr/dtmk/dtmk_ntads_s002.do?svcCde=NA&dsId=18
  (CC BY — 영리 · 변경 가능 · 출처 표시). 받기는 V-World 로그인이 있어야 해서 이 스크립트는 받지 않는다 — 화면에서 받은 시도 zip 경로를 넘긴다.
  시도 단위 파일뿐이다(서울 11 · 인천 28 · 경기 41 · 강원 51 · 충남 44). 월간 「전체데이터」를 받아 다시 돌린다.
- zip 안은 shp 한 벌(AL_D010_<시도>_<기준일>.shp · .dbf · .shx · .prj — .cpg 없음 · 글자 CP949 · EPSG:5186).
  큰 시도는 100만 건씩 조각(경기: …(2).shp · …(3).shp 더)이라 zip 안 shp 를 모두 읽는다. 고유번호(A1)와 도형이 다 같은 줄(원본 중복)은 한 번만 싣는다.
  칸 뜻은 V-World 「컬럼 정의서」(국가중점데이터_컬럼정의서_배포용.xlsx · AL_D010): A24 건물명 · A26 지상층_수 · A16 높이(m).
  A8 주용도 코드 · A9 주용도 이름은 원본 값으로 확인했다(정의서 원본은 못 봄 · 2026-12-12 3시도 330만 건: "02000" ↔ 공동주택 · "01000" ↔ 단독주택 …).
- 결과 층 하나 `building`, 칸(값이 있을 때만 싣는다):
    name   건물명(A24 — 빈 글자 · null 은 뺀다)
    floors 지상층수(A26 — 0 이하는 뺀다)
    height 높이 m(A16 — 0 이하는 뺀다, 소수 1자리). 원본 그대로라 입력 오류가 섞여 있다(예: 서울 1층 건물에 404 m)
    use    주용도 코드(A8 — 원본 글자 그대로 · 앞뒤 공백만 뗀다 · 빈 칸은 뺀다). 대분류 5자리만 온다("01000" 단독 · "02000" 공동 ·
           "04000" 2종근생 · "14000" 업무 · "Z3000" …) — 세부 코드(02001 아파트 등)는 사실상 없다. 채움 서울 78.5% · 인천 61.3% · 경기 44.2%.
           5자리가 아닌 값이 아주 조금 섞여 있다(3시도 "JY" 16 · "b0000" 4 · "000" 1) — 걸러 내지 않고 그대로 싣는다(묶음은 웹이 앞 두 자리로 가름
           · web/map/building_use.mts, 모르는 코드는 용도 없음으로 본다)
- 뺄 건물(EXCLUDE): 원본에 건물이 아닌 땅 윤곽이 건물로 든 것 — 고유번호(A1)로 뺀다. 이유 · 확인한 날을 같이 적는다.
  달마다 다시 받을 때 고유번호가 원본에서 사라지면 끝에 알린다(목록을 다시 볼 때).
- 재건축 · 재개발로 사라진 옛 건물(REBUILT): 원본에 새 동 없이 옛 건물만 남아 OSM 새 동을 가리는 단지 — 고유번호가 많아
  pipeline/kr_buildings_rebuilt.txt 에 단지별로 둔다(고른 법 · 확인한 날은 그 파일 머리).
- 줌 13~14. 웹 도시 엔진이 바탕 타일을 z14 까지만 읽는다(web/city/buildings.mts). z14 는 건물을 하나도 버리지 않고 모양도 그대로,
  z13 은 타일이 Z13_BYTES(gzip)를 넘으면 작은 건물부터 덜어 낸다 — 두 번 지어 tile-join 으로 합친다.
- 도구: ogr2ogr(GDAL — PATH 에 없으면 OGR2OGR=<경로>) · tippecanoe · tile-join(tippecanoe 2.x 에 같이 온다 — brew install tippecanoe).
  중간 파일은 <결과>.work/ 에 두고 지운다. 결과는 다 쓴 뒤 이름을 바꿔 끼운다(돌던 서버가 반쯤 쓴 파일을 읽지 않게). 기본 출력 build/ 는 git 이 무시한다.
- 서버에 싣기: 결과는 git · 릴리스에 넣지 않는다(크다 · 달마다 바뀐다). 서버가 SYUNG_BUILDINGS_MBTILES(기본 /var/lib/subway-live/kr-buildings.mbtiles)를 읽어
  /api/buildings/{z}/{x}/{y}.pbf 로 낸다(server/routes/buildings.py). 옆 이름으로 올린 뒤 mv 로 바꿔 끼우면 서버가 다음 요청부터 새 파일을 연다(재시작 없음):
      scp build/kr-buildings.mbtiles <서버>:/var/lib/subway-live/kr-buildings.mbtiles.new
      ssh <서버> 'mv /var/lib/subway-live/kr-buildings.mbtiles.new /var/lib/subway-live/kr-buildings.mbtiles'
- 월간 갱신: V-World 에 로그인해 서울 · 인천 · 경기 · 강원 · 충남 「전체데이터」 zip 을 새 기준일로 받는다 → 다섯을 이 스크립트에 넘겨 다시 짓는다 → 위처럼 바꿔 끼운다.
- 출처 표시(CC BY — 지도에 꼭): 「국토교통부 GIS건물통합정보(V-World)」 — 타일 metadata attribution 에도 넣는다(ATTRIBUTION).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path
from typing import IO, Any

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "build" / "kr-buildings.mbtiles"
LAYER = "building"
MIN_ZOOM, MAX_ZOOM = 13, 14
Z13_BYTES = 250_000   # z13 타일 하나의 gzip 크기 상한(z14 는 한도 없음)
ATTRIBUTION = "국토교통부 GIS건물통합정보(V-World)"
# 뺄 건물: 고유번호(A1) → 이유(확인한 날 · 근거). 넓이 · 용도로 한꺼번에 거르지 않는다 — 실제 큰 저층 건물(창고 · 체육관)까지 빠진다
EXCLUDE: dict[str, str] = {
    "2015207990824522353300000000": "중랑스포츠클라이밍경기장(중랑구 면목동 · 용마폭포공원) — 약 3만 m² · 2층 도형이 채석장 바닥 · 절벽 윤곽이다."
                                    " 항공사진에 지붕 없음 · OSM 에 건물 없음(2026-12-14 확인)",
    # 아래: 1만 m² 넘고 2층 이하 · OSM 건물과 10% 미만 겹치는 122개를 Esri 항공사진으로 하나씩 본 것 중 지붕이 없는 땅 윤곽(2026-12-14 확인).
    # 지붕이 있는 창고 · 공장 · 비닐하우스는 남겼고, 흐리거나 짓는 중이라 판단이 갈리는 것도 남겼다
    "2020225741763882883500000000": "안성 옥산동 「아양도서관」 — 약 90만 m² 도형이 논밭 · 마을 전체 윤곽이다. 항공사진에 그 넓이의 지붕 없음",
    "2018225741113882886600000000": "안성 옥산동 — 위 아양도서관 자리와 거의 같은 약 90만 m² 윤곽(제1종근린생활시설). 논밭 · 마을",
    "2021209792343903927800000000": "평택 죽백동 — 약 5.5만 m² · 2층 도형이 논밭 윤곽이다. 항공사진에 지붕 없음",
    "2016176883634623711100000000": "고양 일산서구 대화동 「1동」 — 약 3.9만 m² 도형이 캠핑장 · 주차장 윤곽이다. 항공사진에 지붕 없음",
    "1986202237433922584800000000": "평택 고덕면 해창리 옛 공장 — 약 3.1만 m² 도형이 지금은 아파트 가장자리 빈 땅 띠다. 항공사진에 지붕 없음",
    "1973220854754221814400000000": "용인 처인구 포곡읍 삼계리 공장 — 약 2.8만 m² 도형이 빈 풀밭이다. 항공사진에 지붕 없음",
    "2016203510664839215000000000": "양주 은현면 용암리 서정대학교 — 약 2.7만 m² 도형이 숲 띠다. 항공사진에 지붕 없음",
    "1973220967234221587800000000": "용인 처인구 포곡읍 삼계리 공장 — 약 2.5만 m² 도형이 빈 땅이다. 항공사진에 지붕 없음",
    "1979202176093922121400000000": "평택 고덕면 해창리 옛 공장 — 약 2.3만 m² 도형이 지금은 아파트 · 빈 땅 띠다. 항공사진에 지붕 없음",
    "0000248266954205036200000000": "여주 세종대왕면 용은리 — 약 1.8만 m² · 0층 도형이 잔디밭 · 자갈 마당이다. 항공사진에 지붕 없음",
    "1977174259654471595300000000": "인천 계양구 효성동 (주)풍산부평공장 — 약 1.3만 m² 옛 공장 자리가 지금은 아파트 단지다",
    "2002206393724986698500000000": "연천 청산면 초성리 「214」 교정및군사시설 — 약 1.3만 m² 도형이 연병장 풀밭이다. 항공사진에 지붕 없음",
    "0000330126364156477000000000": "인천 옹진군 영흥면 외리 — 약 1.3만 m² · 0층 도형이 물 위다. 항공사진에 지붕 없음",
    "1980167923974374742200000000": "인천 미추홀구 학익동 공장 — 약 1.2만 m² 도형이 물웅덩이 · 흙 · 숲(매립 · 공사 땅)이다. 항공사진에 지붕 없음",
    "1979166916114380935900000000": "인천 제물포구 신흥동3가 창고 — 약 1.2만 m² 옛 구획 윤곽이 길과 창고 여러 채를 덮는다."
                                    " 안쪽 건물 11채(2018년 공장 등)가 원본에 따로 있다",
    "1973182355884418894600000000": "부천 소사구 소사본동 공장 — 약 1.1만 m² 옛 공장 자리가 지금은 아파트 공사장이다",
}


def read_rebuilt(path: Path) -> frozenset[str]:
    """사라진 옛 건물 목록 파일 → 고유번호 묶음(# 줄 · 빈 줄은 설명)."""
    lines = (line.strip() for line in path.read_text(encoding="utf-8").splitlines())
    return frozenset(line for line in lines if line and not line.startswith("#"))


REBUILT = read_rebuilt(Path(__file__).with_name("kr_buildings_rebuilt.txt"))
GDAL_FALLBACK = "/Applications/Postgres.app/Contents/Versions/latest/bin/ogr2ogr"   # 맥 Postgres.app 에 딸린 GDAL


def tool(env_name: str, name: str, fallback: str = "") -> str:
    """도구 경로: 환경 변수 → PATH → 알려진 자리. 없으면 멈춘다."""
    found = os.environ.get(env_name) or shutil.which(name) or (fallback if fallback and Path(fallback).exists() else "")
    if not found:
        raise SystemExit(f"{name} 가 없어요 — 설치하거나 {env_name}=<경로> 로 알려 주세요")
    return found


def shps_in(path: Path) -> list[str]:
    """zip 안 .shp 이름들. 큰 시도는 dbf 2 GB 한도로 조각이 난다(경기: AL_D010_41_<기준일>.shp · …(2).shp · …(3).shp — 100만 건씩)."""
    with zipfile.ZipFile(path) as archive:
        names = sorted(info.filename for info in archive.infolist() if info.filename.lower().endswith(".shp"))
    if not names:
        raise SystemExit(f"{path.name}: zip 안에 .shp 가 없어요")
    return names


def clean(props: dict[str, Any]) -> dict[str, Any]:
    """원본 칸 → 결과 칸(값이 있는 것만)."""
    out: dict[str, Any] = {}
    name = props.get("name")
    if isinstance(name, str) and name.strip():
        out["name"] = name.strip()
    floors = props.get("floors")
    if isinstance(floors, int) and floors > 0:
        out["floors"] = floors
    height = props.get("height")
    if isinstance(height, (int, float)) and height > 0:
        out["height"] = round(float(height), 1)
    use = props.get("use")
    if isinstance(use, str) and use.strip():
        out["use"] = use.strip()
    return out


def feed(ogr2ogr: str, path: Path, sink: IO[str], seen: set[str], dropped: set[str]) -> tuple[int, int]:
    """시도 zip 하나(조각 모두)를 WGS84 GeoJSON 줄로 바꿔 sink 에 쓴다. (쓴 건물 수, 이미 본 고유번호라 건너뛴 수).
    EXCLUDE · REBUILT 에 든 고유번호를 만나면 싣지 않고 dropped 에 넣는다."""
    written = skipped = 0
    for shp in shps_in(path):
        count, again = feed_shp(ogr2ogr, path, shp, sink, seen, dropped)
        written, skipped = written + count, skipped + again
    return written, skipped


def feed_shp(ogr2ogr: str, path: Path, shp: str, sink: IO[str], seen: set[str],
             dropped: set[str] | None = None) -> tuple[int, int]:
    """zip 안 shp 한 조각 → sink. 같은 건물(A1 GIS건물통합식별번호 + 도형)이 두 번 들면 한 번만."""
    layer = Path(shp).stem
    command = [ogr2ogr, "-f", "GeoJSONSeq", "/vsistdout/", f"/vsizip/{path.resolve()}/{shp}",
               "-oo", "ENCODING=CP949", "-t_srs", "EPSG:4326", "-lco", "COORDINATE_PRECISION=7",
               "-sql", f'SELECT A1 AS uid, A24 AS name, A26 AS floors, A16 AS height, A8 AS use FROM "{layer}"']
    count = skipped = 0
    with subprocess.Popen(command, stdout=subprocess.PIPE, text=True, encoding="utf-8") as proc:
        assert proc.stdout is not None
        for line in proc.stdout:
            line = line.strip().lstrip("\x1e")   # GeoJSONSeq 는 줄 앞에 RS 를 붙일 수 있다
            if not line:
                continue
            feature = json.loads(line)
            if not feature.get("geometry"):
                continue
            props = feature.get("properties") or {}
            uid = props.get("uid") or ""
            if uid in EXCLUDE or uid in REBUILT:
                if dropped is not None:
                    dropped.add(uid)
                continue
            # 원본에 같은 건물이 두 번 든 줄이 있다(인천 한 파일 안 14,205 · 경기 조각 사이) — 고유번호 + 도형이 같으면 한 번만.
            # 고유번호가 같아도 도형이 다르면(인천 15) 다른 건물로 보고 싣는다
            geometry = json.dumps(feature["geometry"], separators=(",", ":"))
            key = f"{uid}|{hashlib.blake2b(geometry.encode(), digest_size=12).hexdigest()}"
            if key in seen:
                skipped += 1
                continue
            seen.add(key)
            sink.write(json.dumps({"type": "Feature", "geometry": feature["geometry"], "properties": clean(props)},
                                  ensure_ascii=False, separators=(",", ":")) + "\n")
            count += 1
    if proc.returncode:
        raise SystemExit(f"{path.name}/{shp}: ogr2ogr 가 실패했어요(종료 코드 {proc.returncode})")
    return count, skipped


def run(command: list[str], what: str) -> None:
    done = subprocess.run(command, check=False)
    if done.returncode:
        raise SystemExit(f"{what} 가 실패했어요(종료 코드 {done.returncode})")


def main() -> None:
    parser = argparse.ArgumentParser(description="GIS건물통합정보 시도 zip → 건물 벡터 타일(MBTiles)")
    parser.add_argument("zips", nargs="+", type=Path, help="V-World 에서 받은 시도 zip(AL_D010_<시도>_<기준일>.zip)")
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
        # 1) 시도마다 WGS84 GeoJSON 줄로 한 파일에(타일을 두 번 짓는다)
        features, total, seen, dropped = work / "buildings.geojsonl", 0, set[str](), set[str]()
        with features.open("w", encoding="utf-8") as sink:
            for path in args.zips:
                count, skipped = feed(ogr2ogr, path, sink, seen, dropped)
                total += count
                print(f"{path.name}: 건물 {count:,} · 겹쳐 건너뜀 {skipped:,}", file=sys.stderr, flush=True)
        print(f"뺄 건물: 목록 {len(EXCLUDE)} · 뺌 {len(dropped & set(EXCLUDE))}", file=sys.stderr, flush=True)
        print(f"재건축된 자리의 옛 건물: 목록 {len(REBUILT)} · 뺌 {len(dropped & REBUILT)}(나머지는 원본에서 사라짐)",
              file=sys.stderr, flush=True)
        for uid in sorted(set(EXCLUDE) - dropped):
            print(f"  원본에 없음(목록 다시 보기): {uid} {EXCLUDE[uid]}", file=sys.stderr, flush=True)
        common = [tippecanoe, "-l", LAYER, "-P", "--no-tile-stats", "--quiet", str(features)]
        # 2) z14: 건물을 하나도 버리지 않고 모양도 그대로(크기 · 개수 한도 없음 · 아주 작은 도형도 뭉개지 않음)
        run([*common, "-o", str(work / "z14.mbtiles"), "-Z", str(MAX_ZOOM), "-z", str(MAX_ZOOM),
             "--no-feature-limit", "--no-tile-size-limit", "--no-tiny-polygon-reduction-at-maximum-zoom"], "tippecanoe(z14)")
        # 3) z13: 한 화면에 타일이 4배로 넓다 — 타일이 Z13_BYTES(gzip)를 넘으면 작은 건물부터 덜어 낸다
        run([*common, "-o", str(work / "z13.mbtiles"), "-Z", str(MIN_ZOOM), "-z", str(MIN_ZOOM),
             "--drop-smallest-as-needed", "-M", str(Z13_BYTES)], "tippecanoe(z13)")
        # 4) 한 파일로 합친다 → 다 쓴 뒤 이름을 바꿔 끼운다
        sources = ", ".join(path.stem for path in args.zips)
        joined = work / "joined.mbtiles"
        run([tile_join, "-pk", "-n", "kr-buildings", "-N", f"GIS건물통합정보 건물({sources})", "-A", ATTRIBUTION,
             "-o", str(joined), str(work / "z13.mbtiles"), str(work / "z14.mbtiles")], "tile-join")
        joined.replace(out)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    print(f"{out}: 건물 {total:,} · {out.stat().st_size / 1e6:.1f} MB", file=sys.stderr)

if __name__ == "__main__":
    main()
