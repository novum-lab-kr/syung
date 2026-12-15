#!/usr/bin/env python3
"""소상공인 상가(상권)정보 전국 zip → 가게 벡터 타일 한 파일(MBTiles).

    python3 pipeline/build_kr_shops.py [--out build/kr-shops.mbtiles] [--regions 서울,인천,경기,강원,충남] <상가정보 zip>
    예) python3 pipeline/build_kr_shops.py ~/Downloads/소상공인시장진흥공단_상가(상권)정보_20260930.zip

- 출처: 공공데이터포털 「소상공인시장진흥공단_상가(상권)정보」 https://www.data.go.kr/data/15083033/fileData.do
  (이용허락범위 제한 없음 · 분기마다 새 판 — 2026-09-30 판 349 MB). 이 스크립트는 받지 않는다 — 화면에서 받은 zip 경로를 넘긴다.
- zip 안은 시도마다 CSV 하나(소상공인시장진흥공단_상가(상권)정보_<시도>_<기준월>.csv · UTF-8(BOM) · 좌표 WGS84 경도 · 위도).
  쓰는 칸: 상호명 · 지점명 · 상권업종대분류코드(2자 — I2 음식 · G2 소매 · M1 과학·기술 · S2 수리·개인 · P1 교육 · N1 시설관리·임대 ·
  R1 예술·스포츠 · L1 부동산 · Q1 보건의료 · I1 숙박) · 상권업종소분류코드(6자 — 앞 4자가 중분류) · 층정보 · 경도 · 위도.
  2026-09 판 서울 552,422 · 인천 136,379 · 경기 666,254 · 강원 109,517 · 충남 123,567 곳(층정보 빈 칸 46%).
- 고를 시도(--regions): 파일 이름에 그 글자가 든 CSV 만 읽는다. 기본은 지하철이 지나는 다섯(서울 · 인천 · 경기 · 강원 · 충남).
- 같은 가게가 두 줄(상호명 · 지점명 · 소분류 · 좌표가 다 같음)이면 한 번만 싣는다(서울 앞 30만 줄에 762). 좌표가 없거나 한국 밖이면 뺀다.
- 결과 층 하나 `shop`(Point · 가게 하나), 칸(값이 있을 때만 — 웹 가게 층이 읽는 계약 · server/services/shops.py):
    name    상호명(늘)        branch 지점명
    cat     대분류 코드(늘)   kind   소분류 코드(늘)
    floor   층정보 원본 글자("1" · "2" · "B1" · "지"(지하) … — 고치지 않는다)
- 줌 15~16. z16 은 가게를 하나도 버리지 않는다(타일당 최대 약 2,800곳 · 99% 600곳). z15 는 타일이 Z15_BYTES(gzip)를 넘으면
  촘촘한 곳부터 덜어 낸다 — 두 번 지어 tile-join 으로 합친다. 그 위 줌은 지도가 z16 타일을 키워 쓴다.
- 도구 · 중간 파일 · 바꿔 끼우기는 pipeline/build_kr_buildings.py 와 같다(tippecanoe · tile-join, 중간 파일 <결과>.work/, 기본 출력 build/ 는 git 무시).
- 서버에 싣기: 결과는 git · 릴리스에 넣지 않는다. 서버가 SYUNG_SHOPS_MBTILES(기본 /var/lib/subway-live/kr-shops.mbtiles)를 읽어
  /api/shops/{z}/{x}/{y}.pbf 로 낸다(server/routes/shops.py). 옆 이름으로 올린 뒤 mv 로 바꿔 끼우면 서버가 다음 요청부터 새 파일을 연다(재시작 없음 ·
  판 번호가 바뀌어 웹의 판 주소 캐시도 새로 받는다):
      scp build/kr-shops.mbtiles <서버>:/var/lib/subway-live/kr-shops.mbtiles.new
      ssh <서버> 'mv /var/lib/subway-live/kr-shops.mbtiles.new /var/lib/subway-live/kr-shops.mbtiles'
- 분기 갱신(3 · 6 · 9 · 12월 말 기준 판이 다음 달쯤 올라온다): 위 페이지에서 새 zip 을 받는다 → 이 스크립트에 넘겨 다시 짓는다 →
  시도별 수가 전 판과 크게 다르지 않은지 본다(끝에 찍힌다) → 위처럼 바꿔 끼운다 → 운영 /api/shops/tiles.json 의 version 이 바뀌었는지 본다.
- 출처 표시(지도에 꼭): 「소상공인시장진흥공단 상가(상권)정보」 — 타일 metadata attribution 에도 넣는다(ATTRIBUTION).
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import shutil
import sys
import zipfile
from pathlib import Path
from typing import IO

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from pipeline.build_kr_buildings import run, tool  # noqa: E402

OUT = ROOT / "build" / "kr-shops.mbtiles"
LAYER = "shop"
MIN_ZOOM, MAX_ZOOM = 15, 16
Z15_BYTES = 200_000   # z15 타일 하나의 gzip 크기 상한(z16 은 한도 없음)
REGIONS = ("서울", "인천", "경기", "강원", "충남")
ATTRIBUTION = "소상공인시장진흥공단 상가(상권)정보"
KOREA = (124.0, 33.0, 132.0, 39.0)   # 서 · 남 · 동 · 북 — 이 밖 좌표는 입력 오류로 본다
COLUMNS = {"name": "상호명", "branch": "지점명", "cat": "상권업종대분류코드", "kind": "상권업종소분류코드",
           "floor": "층정보", "lon": "경도", "lat": "위도"}


def csvs_in(path: Path, regions: tuple[str, ...]) -> list[str]:
    """zip 안 CSV 중 이름에 고른 시도 글자가 든 것(이름 차례)."""
    with zipfile.ZipFile(path) as archive:
        names = sorted(info.filename for info in archive.infolist() if info.filename.lower().endswith(".csv"))
    picked = [name for name in names if any(region in Path(name).stem for region in regions)]
    missing = [region for region in regions if not any(region in Path(name).stem for name in picked)]
    if missing:
        raise SystemExit(f"{path.name}: 이 시도 CSV 가 없어요 — {', '.join(missing)}")
    return picked


def shop_of(row: dict[str, str]) -> tuple[list[float], dict[str, str]] | None:
    """CSV 한 줄 → ([경도, 위도], 칸 — 값이 있는 것만). 좌표 · 상호명 · 업종 코드가 없거나 한국 밖이면 None."""
    try:
        lon, lat = float(row.get(COLUMNS["lon"]) or ""), float(row.get(COLUMNS["lat"]) or "")
    except ValueError:
        return None
    west, south, east, north = KOREA
    if not (west <= lon <= east and south <= lat <= north):
        return None
    props: dict[str, str] = {}
    for key in ("name", "branch", "cat", "kind", "floor"):
        value = (row.get(COLUMNS[key]) or "").strip()
        if value:
            props[key] = value
    if not all(key in props for key in ("name", "cat", "kind")):
        return None
    return [round(lon, 7), round(lat, 7)], props


def feed(path: Path, member: str, sink: IO[str], seen: set[tuple[object, ...]]) -> tuple[int, int, int]:
    """zip 안 CSV 하나 → sink(GeoJSON 줄). (쓴 가게, 겹쳐 건너뜀, 좌표 · 칸이 없어 뺌)."""
    written = skipped = dropped = 0
    with zipfile.ZipFile(path) as archive, archive.open(member) as raw:
        for row in csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")):
            shop = shop_of(row)
            if shop is None:
                dropped += 1
                continue
            point, props = shop
            key = (props.get("name"), props.get("branch"), props.get("kind"), *point)
            if key in seen:
                skipped += 1
                continue
            seen.add(key)
            feature = {"type": "Feature", "geometry": {"type": "Point", "coordinates": point}, "properties": props}
            sink.write(json.dumps(feature, ensure_ascii=False, separators=(",", ":")) + "\n")
            written += 1
    return written, skipped, dropped


def main() -> None:
    parser = argparse.ArgumentParser(description="소상공인 상가(상권)정보 zip → 가게 벡터 타일(MBTiles)")
    parser.add_argument("zip", type=Path, help="공공데이터포털에서 받은 전국 zip(시도별 CSV)")
    parser.add_argument("--out", type=Path, default=OUT, help=f"결과 파일(기본 {OUT.relative_to(ROOT)})")
    parser.add_argument("--regions", default=",".join(REGIONS), help=f"싣는 시도(쉼표 · 기본 {','.join(REGIONS)})")
    args = parser.parse_args()
    if not args.zip.is_file():
        raise SystemExit(f"없는 파일: {args.zip}")
    regions = tuple(region.strip() for region in args.regions.split(",") if region.strip())
    members = csvs_in(args.zip, regions)
    tippecanoe, tile_join = tool("TIPPECANOE", "tippecanoe"), tool("TILE_JOIN", "tile-join")
    out: Path = args.out
    out.parent.mkdir(parents=True, exist_ok=True)
    work = out.with_name(out.name + ".work")
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir()
    try:
        # 1) 시도 CSV 를 GeoJSON 줄로 한 파일에(타일을 두 번 짓는다)
        features, total, seen = work / "shops.geojsonl", 0, set[tuple[object, ...]]()
        with features.open("w", encoding="utf-8") as sink:
            for member in members:
                count, skipped, dropped = feed(args.zip, member, sink, seen)
                total += count
                print(f"{Path(member).stem}: 가게 {count:,} · 겹쳐 건너뜀 {skipped:,} · 좌표 · 칸 없어 뺌 {dropped:,}", file=sys.stderr, flush=True)
        common = [tippecanoe, "-l", LAYER, "-P", "--no-tile-stats", "--quiet", str(features)]
        # 2) z16: 가게를 하나도 버리지 않는다(크기 · 개수 한도 없음)
        run([*common, "-o", str(work / "z16.mbtiles"), "-Z", str(MAX_ZOOM), "-z", str(MAX_ZOOM), "-r1",
             "--no-feature-limit", "--no-tile-size-limit"], "tippecanoe(z16)")
        # 3) z15: 타일이 Z15_BYTES(gzip)를 넘으면 촘촘한 곳부터 덜어 낸다
        run([*common, "-o", str(work / "z15.mbtiles"), "-Z", str(MIN_ZOOM), "-z", str(MIN_ZOOM), "-r1",
             "--drop-densest-as-needed", "-M", str(Z15_BYTES)], "tippecanoe(z15)")
        # 4) 한 파일로 합친다 → 다 쓴 뒤 이름을 바꿔 끼운다
        joined = work / "joined.mbtiles"
        run([tile_join, "-q", "-pk", "-n", "kr-shops", "-N", f"상가(상권)정보 가게({args.zip.stem} · {', '.join(regions)})", "-A", ATTRIBUTION,
             "-o", str(joined), str(work / "z15.mbtiles"), str(work / "z16.mbtiles")], "tile-join")
        joined.replace(out)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    print(f"{out}: 가게 {total:,} · {out.stat().st_size / 1e6:.1f} MB", file=sys.stderr)


if __name__ == "__main__":
    main()
