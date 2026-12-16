#!/usr/bin/env python3
"""소상공인 상가(상권)정보 전국 zip → 가게 벡터 타일 한 파일(MBTiles).

    python3 pipeline/build_kr_shops.py [--out build/kr-shops.mbtiles] [--regions 서울,인천,경기,강원,충남] <상가정보 zip> [--buildings <국토부 건물 zip>…]
    예) python3 pipeline/build_kr_shops.py ~/Downloads/소상공인시장진흥공단_상가(상권)정보_20260930.zip --buildings ~/Downloads/kr-buildings/AL_D010_*_20261209.zip
    (--buildings · --licenses 는 뒤의 이름을 모두 건물 zip 으로 받는다 — 상가정보 zip 은 그 앞에)
    인허가로 최신화: … <상가정보 zip> --licenses <업종별 전국 CSV…> [--since 2026-10-01] --buildings …

- 출처: 공공데이터포털 「소상공인시장진흥공단_상가(상권)정보」 https://www.data.go.kr/data/15083033/fileData.do
  (이용허락범위 제한 없음 · 분기마다 새 판 — 2026-09-30 판 349 MB). 이 스크립트는 받지 않는다 — 화면에서 받은 zip 경로를 넘긴다.
- zip 안은 시도마다 CSV 하나(소상공인시장진흥공단_상가(상권)정보_<시도>_<기준월>.csv · UTF-8(BOM) · 좌표 WGS84 경도 · 위도).
  쓰는 칸: 상호명 · 지점명 · 상권업종대분류코드(2자 — I2 음식 · G2 소매 · M1 과학·기술 · S2 수리·개인 · P1 교육 · N1 시설관리·임대 ·
  R1 예술·스포츠 · L1 부동산 · Q1 보건의료 · I1 숙박) · 상권업종소분류코드(6자 — 앞 4자가 중분류) · 층정보 · 경도 · 위도.
  2026-09 판 서울 552,422 · 인천 136,379 · 경기 666,254 · 강원 109,517 · 충남 123,567 곳(층정보 빈 칸 46%).
- 고를 시도(--regions): 파일 이름에 그 글자가 든 CSV 만 읽는다. 기본은 지하철이 지나는 다섯(서울 · 인천 · 경기 · 강원 · 충남).
- 같은 가게가 두 줄(상호명 · 지점명 · 소분류 · 좌표가 다 같음)이면 한 번만 싣는다(서울 앞 30만 줄에 762). 좌표가 없거나 한국 밖이면 뺀다.
- 한 점에 겹친 가게 펼치기: 상가정보 좌표는 가게 자리가 아니라 건물 대표점이라 한 건물 가게가 한 점에 겹친다(2026-09 판 157만 곳 중
  약 80% · 한 점에 많게는 1,113곳). 겹친 채면 지도가 점마다 이름표 하나만 놓아 나머지가 안 보인다 — 그래서 겹친 가게를 그 점이 든
  국토부 건물 면(--buildings · pipeline/build_kr_buildings.py 와 같은 V-World 시도 zip · 뺄 건물 EXCLUDE 도 같이) 안에 서로 떨어지게 나눠 놓는다.
  면이 있으면 작은 건물이어도 격자를 다 들어갈 때까지 좁혀 모든 가게를 면 안에 둔다(반올림한 마지막 좌표로 다시 본다).
  점이 어떤 면에도 안 들면(상가정보 점이 건물 밖 길가에 찍힌 곳 — 2026-09 판 서울 점 167,463 중 12,079) 가게마다 붙일 건물을 찾는다:
  그 가게 지번(상가정보 지번코드 19자리 = 국토부 A2 PNU) 건물이 SAME_LOT_M 안이면 그중 가장 가까운 것, 없으면 지번 없이 NEAR_M 안
  가장 가까운 건물(인허가 새 가게는 지번코드가 없어 이것만). 거리는 외곽선 · 안뜰(내곽선) 중 가까운 변까지. 같은 건물로 정해진 가게끼리
  그 면 안 원래 점 가까운 자리부터 펼치고(한 곳이어도), 붙일 건물이 없는 가게는 원래 점에 남는다(여럿이면 작은 원).
  상한 근거(2026-12-16 서울 측정): 면 밖 점에서 가장 가까운 건물이 같은 지번인 비율 0~2 m 80% · 2~5 m 55% · 5~10 m 20% → 지번 없이 5 m.
  같은 지번 건물까지 거리 50% 1.5 · 90% 11 · 95% 17.8 m, 10~30 m 는 백화점 · 큰 단지처럼 넓은 지번 → 같은 지번 30 m.
  붙일 건물도 없으면 그 점 둘레 작은 원(SPIRAL_STEP_M 간격 해바라기 꼴)에 놓는다(한 점짜리는 그대로).
  나눈 자리는 그 건물 안 어딘가일 뿐 실제 가게 자리가 아니다(지도에서 정밀 자리처럼 쓰지 않는다 — 길찾기 · 거리 셈 금지).
  차례: 1층(층 칸 빈 것 포함) · 음식 · 소매가 먼저 원래 점 가까이, 그다음 가게는 앞 가게들과 가장 먼 자리로(웹 가게 층 shopRank 와 같은 차례).
  같은 입력이면 늘 같은 자리다(무작위 없음 — 차례가 같으면 상호 · 지점 · 소분류 글자 차례).
- 인허가로 최신화(--licenses · 행안부 LOCALDATA 업종별 전국 파일 — file.localdata.go.kr · cp949 · 좌표 EPSG:5174 · 매일 갱신 · 칸 이름이 같다):
  일반 · 휴게음식점 · 약국 · 의원 · 병원 · 미용업 · 세탁업 · 숙박업 · 노래연습장업 · 당구장업 · 안경업 · 체육도장업 · 체력단련장업 ·
  제과점영업 · 골프연습장업(2026-12-15 맞추기율: 상가정보 그 업종 중 영업 인허가와 맞음 — 약국 89% · 의원 88% · 노래 80% · 당구 78% ·
  안경 74% · 미용 68% · 병원 63% · 체육도장 63% · 체력단련 57% · 제과 39% · 세탁 38% · 골프 30% · 숙박 27%(펜션은 숙박업이 아니라 낮다)
  — 맞은 가게 업종이 맞는 비율은 대개 80% 넘음). 관광숙박업은 넣지 않는다(상가정보에 호스텔 업종이 없어 새 가게 업종이 32% 만 맞음).
  상가정보는 분기 판이라 그 뒤 연 · 닫은 가게가 빠져 있다. 기준일(--since · 기본 zip 이름 날짜 다음 날) 뒤 변화만 반영한다.
  같은 가게 = 도로명주소 기본부(norm_address)가 같고 이름(norm_name — 상호+지점 또는 상호)이 같거나 한쪽이 다른 쪽을 품을 때.
  빼기: 영업 중 인허가와는 안 맞고 이름이 정확히 같은 기준일 뒤 폐업 인허가가 있을 때만(품기만 하면 빼지 않는다 — 같은 주소 폐업 식당 「부자」가
  「부자공인중개사사무소」를 빼지 않게). 더하기: 기준일 뒤 인허가 · 영업 중 · 맞는 상가정보가 없음 · 좌표 있음 · 고른 시도 안.
  새 가게 소분류는 그 업태(파일 이름 : 업태구분명 [/ 첫 진료과목])가 영업 중 인허가와 맞은 상가정보에서 가장 많은 소분류(짓는 때마다 센다 —
  식당 「기타」는 카페로 가는 등 거칠다), 층은 비운다.
  좌표는 인허가도 건물 대표점이라 아래 펼치기가 나눈다. 2026-09 판 + 2026-12-14 인허가(위 15개 파일): 뺌 5,324 · 더함 9,611.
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
import datetime
import io
import json
import math
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path
from collections.abc import Callable, Iterable, Iterator
from typing import IO, Any

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from pipeline.build_kr_buildings import EXCLUDE, GDAL_FALLBACK, run, shps_in, tool  # noqa: E402

OUT = ROOT / "build" / "kr-shops.mbtiles"
LAYER = "shop"
MIN_ZOOM, MAX_ZOOM = 15, 16
Z15_BYTES = 200_000   # z15 타일 하나의 gzip 크기 상한(z16 은 한도 없음)
REGIONS = ("서울", "인천", "경기", "강원", "충남")
ATTRIBUTION = "소상공인시장진흥공단 상가(상권)정보"
KOREA = (124.0, 33.0, 132.0, 39.0)   # 서 · 남 · 동 · 북 — 이 밖 좌표는 입력 오류로 본다
COLUMNS = {"name": "상호명", "branch": "지점명", "cat": "상권업종대분류코드", "kind": "상권업종소분류코드",
           "floor": "층정보", "lon": "경도", "lat": "위도"}
# 펼치기(spread_group): 미터 셈은 점 둘레 평면 근사(건물 하나 크기라 충분)
M_PER_DEG_LAT = 110_540.0
M_PER_DEG_LON = 111_320.0   # × cos(위도)
SPIRAL_STEP_M = 3.0         # 건물 면이 없을 때 해바라기 꼴 간격(m) — 가게 n 곳이면 반지름 약 3·√n m
GOLDEN_ANGLE = math.pi * (3 - math.sqrt(5))
GRID_MIN_STEP_M = 0.01      # 건물 면 안 격자 간격을 0.85 배씩 줄여 가는 바닥(m) — 면이 있으면 다 들어갈 때까지 줄인다(이 밑은 넓이가 거의 없는 면 · 해바라기 꼴)
INDEX_DEG = 0.002           # 겹친 점 찾기 격자 칸(도) — 약 200 m
GROUND_FLOORS = ("", "1", "01")
# 면 밖 점 붙이기(footprints_for 2차) — 근거는 머리 문서 「상한 근거」
SAME_LOT_M = 30.0           # 같은 지번 건물을 찾는 거리(m)
NEAR_M = 5.0                # 지번 없이 가장 가까운 건물을 찾는 거리(m)
SNAP_GRID = 20              # 붙인 면 안 격자 후보를 이 수 이상으로 — 원래 점(면 밖) 가까운 자리가 면 가장자리 가까이 나오게
LOT_COLUMN = "지번코드"     # 상가정보 지번코드(19자리 — 국토부 A2 PNU 와 같은 꼴)
ADDRESS_COLUMN = "도로명주소"   # 상가정보 · 인허가 둘 다 같은 이름
# 인허가(행안부 식품 일반 · 휴게음식점 · file.localdata.go.kr 시도별 CSV · cp949 · 좌표 EPSG:5174)
LICENSE_COLUMNS = {"state": "영업상태명", "name": "사업장명", "opened": "인허가일자", "closed": "폐업일자",
                   "kind": "업태구분명", "dept": "진료과목내용명", "x": "좌표정보(X)", "y": "좌표정보(Y)"}
LICENSE_OPEN = "영업/정상"
LICENSE_SRS = "EPSG:5174"
NAME_NOISE = re.compile(r"\((?:주|유)\)|주식회사|유한회사|[\s()\[\]{}·.,'\"\-_&/㈜]")
CAT_FIRST, CAT_NEXT = ("I2", "G2"), ("Q1", "I1", "S2", "P1", "R1")
Ring = list[tuple[float, float]]
Point = tuple[float, float]
Building = tuple[dict[str, Any], str]   # (GeoJSON 도형, 지번 PNU — 모르면 "")
Footprint = tuple[list[Ring], str]      # (면, 어떻게 — "lot" 같은 지번 · "near" 가까운 건물)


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


def norm_name(text: str) -> str:
    """가게 이름 맞추기용 — 공백 · 괄호 · 문장부호 · 회사 꼴을 떼고 소문자."""
    return NAME_NOISE.sub("", text or "").lower()


def norm_address(text: str) -> str:
    """도로명주소 맞추기용 기본부 — 괄호(동) · 쉼표(층 · 호) 뒤를 떼고 시도 이름을 두 글자로(서울특별시 → 서울 · 충청남도 → 충남 · 강원특별자치도 → 강원)."""
    words = re.sub(r"\s*\(.*", "", text or "").split(",")[0].split()
    if not words:
        return ""
    head = words[0]
    words[0] = head[0] + head[2] if head[:2] in ("충청", "경상", "전라") and len(head) > 2 else head[:2]
    return " ".join(words)


def same_name(left: str, right: str) -> bool:
    """정규화한 두 이름이 같은 가게인가 — 같거나, 두 글자 넘는 한쪽이 다른 쪽에 들어 있으면(「코블러 연희」 · 「본가마순대국」)."""
    return left == right or (len(left) >= 2 and len(right) >= 2 and (left in right or right in left))


class License:
    """인허가 한 줄 — 맞추기에 쓰는 것만."""
    __slots__ = ("name", "open", "recent_close", "new", "kind", "label", "x", "y", "matched")

    def __init__(self, row: dict[str, str], since: str, group: str = "") -> None:
        def cell(key: str) -> str:
            return (row.get(LICENSE_COLUMNS[key]) or row.get(LICENSE_COLUMNS[key] + " ") or "").strip()
        self.label = cell("name")
        self.name = norm_name(self.label)
        self.open = cell("state") == LICENSE_OPEN
        self.recent_close = not self.open and cell("closed") >= since
        self.new = self.open and cell("opened") >= since
        # 업태 셈 열쇠 = 업종(파일 이름) : 업태 [/ 첫 진료과목] — 다른 업종의 같은 업태 이름(「기타」)이 섞이지 않고, 업태 칸이 없는 업종(약국)도
        # 묶이며, 의원은 진료과목으로 소분류가 갈린다(업태만이면 「의원」 → 내과 30% · 첫 진료과목까지 보면 의원 전체 맞음 63% → 80%)
        dept = cell("dept").split(",")[0].strip()
        self.kind = f"{group}:{cell('kind')}" + (f"/{dept}" if dept else "")
        self.x, self.y = cell("x"), cell("y")
        self.matched = False


def load_licenses(paths: list[Path], since: str) -> dict[str, list[License]]:
    """인허가 CSV 들 → 도로명주소 기본부 → 인허가 목록. 맞추기에 쓸 것만 남긴다(영업 중 전부 · 기준일 뒤 폐업)."""
    by_address: dict[str, list[License]] = {}
    for path in paths:
        with path.open(encoding="cp949", errors="replace", newline="") as file:
            for row in csv.DictReader(file):
                record = License(row, since, path.stem)
                address = norm_address(row.get(ADDRESS_COLUMN) or "")
                if address and record.name and (record.open or record.recent_close):
                    by_address.setdefault(address, []).append(record)
    return by_address


def license_verdict(row: dict[str, str], licenses: dict[str, list[License]]) -> tuple[bool, str]:
    """상가정보 한 줄 ↔ 같은 주소 인허가. (뺄까, 영업 중 맞은 인허가의 업태 · 없으면 "").
    맞춘 인허가(matched)는 새 가게에서 빠지고 업태 셈에 쓰인다. 차례(입력 줄 차례에 기대지 않게):
      1) 상호+지점과 정확히 같은 영업 인허가 → 2) 상호만과 정확히 같은 영업 인허가 — 그것만 맞춘다
         (같은 주소 「미가본점」 · 새 「미가」가 있어도 「미가/본점」 줄은 「미가본점」만 먹는다)
      3) 정확히 같은 영업은 없고 정확히 같은 기준일 뒤 폐업이 있으면 뺀다 — 품기만 하는 영업 인허가(새 「미가약국」)는 새 가게로 남긴다
      4) 그 밖에 한쪽이 다른 쪽을 품는(same_name) 인허가를 맞춘다 — 영업 중이 있으면 그 업태, 빼지는 않는다
         (같은 주소 폐업 식당 「부자」가 「부자공인중개사사무소」를 빼지 않게)."""
    found = licenses.get(norm_address(row.get(ADDRESS_COLUMN) or ""))
    if not found:
        return False, ""
    base = norm_name(row.get(COLUMNS["name"]) or "")
    full = norm_name((row.get(COLUMNS["name"]) or "") + (row.get(COLUMNS["branch"]) or ""))
    names = [name for name in dict.fromkeys((full, base)) if name]
    for name in names:
        exact = [record for record in found if record.open and record.name == name]
        if exact:
            for record in exact:
                record.matched = True
            return False, exact[0].kind
    closed = [record for record in found if record.recent_close and record.name in names]
    if closed:
        for record in closed:
            record.matched = True
        return True, ""
    hits = [record for record in found if any(same_name(name, record.name) for name in names)]
    for record in hits:
        record.matched = True
    opened = [record for record in hits if record.open]
    return False, opened[0].kind if opened else ""


def new_licenses(licenses: dict[str, list[License]], regions: tuple[str, ...]) -> list[License]:
    """기준일 뒤 인허가 · 영업 중 · 상가정보에 맞는 가게가 없고 좌표가 있는 것 · 주소 시도가 regions 안(전국 파일이라) — 파일 차례 그대로."""
    return [record for address, records in licenses.items() if address.split(" ", 1)[0] in regions
            for record in records if record.new and not record.matched and record.x and record.y]


def to_wgs84(gdaltransform: str, records: list[License]) -> list[list[float] | None]:
    """인허가 좌표(EPSG:5174 · m) → [경도, 위도]. 못 바꾸면 None."""
    if not records:
        return []
    text = "".join(f"{record.x} {record.y}\n" for record in records)
    done = subprocess.run([gdaltransform, "-s_srs", LICENSE_SRS, "-t_srs", "EPSG:4326"], input=text, capture_output=True, text=True, check=True)
    points: list[list[float] | None] = []
    for line in done.stdout.splitlines()[:len(records)]:
        try:
            lon, lat = (float(value) for value in line.split()[:2])
        except ValueError:
            points.append(None)
            continue
        points.append([round(lon, 7), round(lat, 7)])
    return points


def licence_shops(records: list[License], points: list[list[float] | None], kinds: dict[str, dict[str, int]]) -> Iterator[dict[str, Any]]:
    """새 인허가 → 가게 GeoJSON. 소분류는 맞춘 쌍에서 그 업태가 가장 많이 맞은 상가정보 소분류(없으면 전체에서 가장 많은 것) —
    짓는 때마다 자료로 센다. 층은 모른다(칸 비움)."""
    overall: dict[str, int] = {}
    for counts in kinds.values():
        for kind, count in counts.items():
            overall[kind] = overall.get(kind, 0) + count
    def top(counts: dict[str, int]) -> str:
        return min(counts.items(), key=lambda item: (-item[1], item[0]))[0]
    fallback = top(overall) if overall else ""
    west, south, east, north = KOREA
    for record, point in zip(records, points):
        kind = top(kinds[record.kind]) if kinds.get(record.kind) else fallback
        if point is None or not kind or not (west <= point[0] <= east and south <= point[1] <= north):
            continue
        yield {"type": "Feature", "geometry": {"type": "Point", "coordinates": point},
               "properties": {"name": record.label, "cat": kind[:2], "kind": kind}}


def feed(path: Path, member: str, sink: IO[str], seen: set[tuple[object, ...]],
         licenses: dict[str, list[License]] | None = None, kinds: dict[str, dict[str, int]] | None = None) -> tuple[int, int, int, int]:
    """zip 안 CSV 하나 → sink(GeoJSON 줄). (쓴 가게, 겹쳐 건너뜀, 좌표 · 칸이 없어 뺌, 인허가로 폐업이라 뺌).
    licenses 가 있으면 같은 주소 · 이름 인허가가 모두 기준일 뒤 폐업인 가게를 빼고, 영업 중으로 맞은 쌍의 업태 → 소분류 수를 kinds 에 센다."""
    written = skipped = dropped = closed = 0
    with zipfile.ZipFile(path) as archive, archive.open(member) as raw:
        for row in csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")):
            shop = shop_of(row)
            if shop is None:
                dropped += 1
                continue
            point, props = shop
            if licenses is not None:
                gone, licence_kind = license_verdict(row, licenses)
                if gone:
                    closed += 1
                    continue
            else:
                licence_kind = ""
            key = (props.get("name"), props.get("branch"), props.get("kind"), *point)
            if key in seen:
                skipped += 1
                continue
            seen.add(key)
            if licence_kind and kinds is not None:   # 같은 가게 두 줄을 두 번 세지 않게 겹침 검사 뒤에 센다
                counts = kinds.setdefault(licence_kind, {})
                counts[props["kind"]] = counts.get(props["kind"], 0) + 1
            feature: dict[str, Any] = {"type": "Feature", "geometry": {"type": "Point", "coordinates": point}, "properties": props}
            lot = (row.get(LOT_COLUMN) or "").strip()
            if lot:
                feature["lot"] = lot   # 타일 칸이 아니다 — 면 밖 점 붙이기에만 쓰고 spread 가 뺀다
            sink.write(json.dumps(feature, ensure_ascii=False, separators=(",", ":")) + "\n")
            written += 1
    return written, skipped, dropped, closed


def write_unseen(features: Iterable[dict[str, Any]], sink: IO[str], seen: set[tuple[object, ...]]) -> int:
    """가게 GeoJSON → sink, feed 와 같은 열쇠(상호 · 지점 · 소분류 · 좌표)로 이미 쓴 것은 건너뛴다 — 같은 인허가가 두 줄이어도
    (같은 파일을 두 번 넘겨도) 한 가게가 두 곳으로 펼쳐지지 않게. 쓴 수를 돌려준다."""
    written = 0
    for feature in features:
        props = feature["properties"]
        key = (props.get("name"), props.get("branch"), props.get("kind"), *feature["geometry"]["coordinates"])
        if key in seen:
            continue
        seen.add(key)
        sink.write(json.dumps(feature, ensure_ascii=False, separators=(",", ":")) + "\n")
        written += 1
    return written


def shop_rank(props: dict[str, str]) -> tuple[int, str, str, str]:
    """겹친 가게 차례(작을수록 앞) — web/map/shops.mts shopRank 와 같은 셈: 1층(빈 칸 포함) 0 · 그 밖 3 + 음식 · 소매 0 · 병원 · 숙박 · 수리 · 교육 · 운동 1 · 그 밖 2.
    같으면 상호 · 지점 · 소분류 글자 차례(입력 줄 차례에 기대지 않게)."""
    floor = 0 if props.get("floor", "") in GROUND_FLOORS else 3
    cat = props.get("cat", "")
    kind = 0 if cat in CAT_FIRST else 1 if cat in CAT_NEXT else 2
    return floor + kind, props.get("name", ""), props.get("branch", ""), props.get("kind", "")


def inside(x: float, y: float, rings: list[Ring]) -> bool:
    """점이 면 안인가(짝홀 규칙 — 첫 고리 바깥 · 나머지 구멍)."""
    hit = False
    for ring in rings:
        count = len(ring)
        for index in range(count):
            (ax, ay), (bx, by) = ring[index], ring[index - 1]
            if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
                hit = not hit
    return hit


def ring_area(ring: Ring) -> float:
    return abs(sum(ax * by - bx * ay for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]))) / 2


def polygons_of(geometry: dict[str, Any]) -> list[list[Ring]]:
    """GeoJSON Polygon · MultiPolygon → 면 목록(면마다 고리 목록 · 경도 · 위도)."""
    kind, coordinates = geometry.get("type"), geometry.get("coordinates") or []
    parts = [coordinates] if kind == "Polygon" else coordinates if kind == "MultiPolygon" else []
    return [[[(float(point[0]), float(point[1])) for point in ring] for ring in part if len(ring) >= 4] for part in parts if part]


def cells_of(west: float, south: float, east: float, north: float) -> list[tuple[int, int]]:
    return [(cx, cy) for cx in range(math.floor(west / INDEX_DEG), math.floor(east / INDEX_DEG) + 1)
            for cy in range(math.floor(south / INDEX_DEG), math.floor(north / INDEX_DEG) + 1)]


def ring_gap_m(point: Point, ring: Ring) -> float:
    """점에서 고리 변까지 가장 짧은 거리(m · 점 둘레 평면 근사)."""
    per_lon, per_lat = M_PER_DEG_LON * math.cos(math.radians(point[1])), M_PER_DEG_LAT
    best = math.inf
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        px, py = (point[0] - ax) * per_lon, (point[1] - ay) * per_lat
        vx, vy = (bx - ax) * per_lon, (by - ay) * per_lat
        length = vx * vx + vy * vy
        along = max(0.0, min(1.0, (px * vx + py * vy) / length)) if length else 0.0
        best = min(best, math.hypot(px - along * vx, py - along * vy))
    return best


def face_gap_m(point: Point, rings: list[Ring]) -> float:
    """점(면 밖)에서 건물 면까지 가장 짧은 거리(m) — 외곽선 · 안뜰(내곽선) 모든 변 중 가장 가까운 것."""
    return min(ring_gap_m(point, ring) for ring in rings)


def footprints_for(points: list[Point], lots: dict[Point, set[str]], buildings: Callable[[], Iterable[Building]]
                   ) -> tuple[dict[Point, list[Ring]], dict[Point, dict[str, Footprint]]]:
    """점마다 펼칠 건물 면. buildings: (도형, 지번)을 하나씩 내는 것을 돌려주는 함수(두 번 부른다). lots: 점에 놓인 가게들의 지번.
    1차(돌려주는 첫째): 점이 든 면(여럿이면 가장 작은 것 — 큰 단지 윤곽보다 실제 건물).
    2차(둘째 · 1차에서 못 찾은 점만): 점 → {가게 지번("" = 지번 없음): 붙일 면} — snap_outside."""
    index: dict[tuple[int, int], list[Point]] = {}
    for point in points:
        index.setdefault(cells_of(point[0], point[1], point[0], point[1])[0], []).append(point)
    found: dict[Point, tuple[float, list[Ring]]] = {}
    for geometry, _ in buildings():
        for rings in polygons_of(geometry):
            outer = rings[0]
            west, east = min(x for x, _ in outer), max(x for x, _ in outer)
            south, north = min(y for _, y in outer), max(y for _, y in outer)
            near = [point for cell in cells_of(west, south, east, north) for point in index.get(cell, ())
                    if west <= point[0] <= east and south <= point[1] <= north]
            if not near:
                continue
            area = ring_area(outer)
            for point in near:
                if inside(point[0], point[1], rings) and (point not in found or area < found[point][0]):
                    found[point] = (area, rings)
    faces = {point: rings for point, (_, rings) in found.items()}
    outside = [point for point in points if point not in found]
    return faces, snap_outside(outside, lots, buildings()) if outside else {}


def snap_outside(points: list[Point], lots: dict[Point, set[str]], buildings: Iterable[Building]) -> dict[Point, dict[str, Footprint]]:
    """면 밖 점 → {가게 지번: 붙일 면}(footprints_for 2차). 지번마다 그 지번 건물 SAME_LOT_M 안 가장 가까운 것("lot")이 먼저,
    없으면 지번 없이 NEAR_M 안 가장 가까운 건물("near") — 지번 "" 는 이것만. 거리가 같으면 먼저 나온 건물(매번 같다). 붙일 곳 없는 지번은 빠진다."""
    index: dict[tuple[int, int], list[Point]] = {}
    for point in points:
        index.setdefault(cells_of(point[0], point[1], point[0], point[1])[0], []).append(point)
    same: dict[tuple[Point, str], tuple[float, list[Ring]]] = {}
    close: dict[Point, tuple[float, list[Ring]]] = {}
    for geometry, pnu in buildings:
        for rings in polygons_of(geometry):
            outer = rings[0]
            west, east = min(x for x, _ in outer), max(x for x, _ in outer)
            south, north = min(y for _, y in outer), max(y for _, y in outer)
            per_lon = M_PER_DEG_LON * math.cos(math.radians(north))
            pad_lon, pad_lat = SAME_LOT_M / per_lon, SAME_LOT_M / M_PER_DEG_LAT
            near_lon, near_lat = NEAR_M / per_lon, NEAR_M / M_PER_DEG_LAT
            for cell in cells_of(west - pad_lon, south - pad_lat, east + pad_lon, north + pad_lat):
                for point in index.get(cell, ()):
                    x, y = point
                    mine = bool(pnu) and pnu in lots.get(point, ()) and \
                        west - pad_lon <= x <= east + pad_lon and south - pad_lat <= y <= north + pad_lat
                    nearby = west - near_lon <= x <= east + near_lon and south - near_lat <= y <= north + near_lat
                    if not (mine or nearby):
                        continue
                    gap = face_gap_m(point, rings)
                    if mine and gap <= SAME_LOT_M and gap < same.get((point, pnu), (math.inf, []))[0]:
                        same[(point, pnu)] = (gap, rings)
                    if nearby and gap <= NEAR_M and gap < close.get(point, (math.inf, []))[0]:
                        close[point] = (gap, rings)
    result: dict[Point, dict[str, Footprint]] = {}
    for point in points:
        targets: dict[str, Footprint] = {}
        for lot in sorted(lots.get(point, set()) | {""}):
            if lot and (point, lot) in same:
                targets[lot] = (same[(point, lot)][1], "lot")
            elif point in close:
                targets[lot] = (close[point][1], "near")
        if targets:
            result[point] = targets
    return result


def spiral(count: int) -> list[tuple[float, float]]:
    """해바라기 꼴 자리(m · 원점 둘레) — 첫 자리가 원점, 바깥으로 SPIRAL_STEP_M 간격."""
    return [(SPIRAL_STEP_M * math.sqrt(step) * math.cos(step * GOLDEN_ANGLE),
             SPIRAL_STEP_M * math.sqrt(step) * math.sin(step * GOLDEN_ANGLE)) for step in range(count)]


def grid_inside(rings: list[Ring], count: int, keep: Callable[[float, float], bool]) -> list[tuple[float, float]] | None:
    """면(m · 원점 기준) 안 격자 자리 count 곳 이상 — 간격은 √(넓이/count) 에서 GRID_MIN_STEP_M 까지 0.85 배씩 줄여 간다. 끝내 모자라면 None.
    격자는 원점(원래 점)에 맞춘다 — 원래 점이 늘 후보다. keep: 자리를 마지막 좌표(반올림한 경도 · 위도)로 바꿔도 면 안인가."""
    outer = rings[0]
    west, east = min(x for x, _ in outer), max(x for x, _ in outer)
    south, north = min(y for _, y in outer), max(y for _, y in outer)
    step = math.sqrt(ring_area(outer) / count) if ring_area(outer) > 0 else GRID_MIN_STEP_M
    while step >= GRID_MIN_STEP_M:
        spots = [(column * step, row * step)
                 for column in range(math.floor(west / step), math.ceil(east / step) + 1)
                 for row in range(math.floor(south / step), math.ceil(north / step) + 1)
                 if inside(column * step, row * step, rings) and keep(column * step, row * step)]
        if len(spots) >= count:
            return spots
        step *= 0.85
    return None


def spread_order(spots: list[tuple[float, float]], count: int) -> list[tuple[float, float]]:
    """후보 중 count 곳: 첫 자리는 원점에 가장 가까운 곳, 그다음은 이미 고른 자리들과 가장 먼 곳(같으면 앞 후보)."""
    first = min(range(len(spots)), key=lambda index: (spots[index][0] ** 2 + spots[index][1] ** 2, index))
    nearest = [math.inf] * len(spots)
    chosen: list[tuple[float, float]] = []
    pick = first
    for _ in range(count):
        px, py = spots[pick]
        chosen.append((px, py))
        nearest = [min(gap, (x - px) ** 2 + (y - py) ** 2) for gap, (x, y) in zip(nearest, spots)]
        pick = max(range(len(spots)), key=lambda index: (nearest[index], -index))
    return chosen


def spread_group(origin: Point, count: int, rings: list[Ring] | None, at_least: int = 0) -> tuple[list[list[float]], bool]:
    """한 점에 겹친 가게 count 곳의 새 자리([경도, 위도] · 차례대로)와 건물 면 안에 놓였는가. rings: 펼칠 건물 면(경도 · 위도) 또는 None.
    면이 있으면 모든 자리가 (반올림한 마지막 좌표로도) 그 면 안이다 — 넓이가 거의 없는 면만 해바라기 꼴로 돌린다.
    at_least: 격자 후보를 이 수 이상으로(면 밖 점을 붙일 때 — 첫 자리가 원래 점에 가까운 면 가장자리로 나오게)."""
    lon0, lat0 = origin
    per_lon, per_lat = M_PER_DEG_LON * math.cos(math.radians(lat0)), M_PER_DEG_LAT
    def place(x: float, y: float) -> list[float]:
        return [round(lon0 + x / per_lon, 7), round(lat0 + y / per_lat, 7)]
    spots = None
    if rings:
        local = [[((x - lon0) * per_lon, (y - lat0) * per_lat) for x, y in ring] for ring in rings]
        spots = grid_inside(local, max(count, at_least), lambda x, y: inside(*place(x, y), rings))
    placed = spread_order(spots, count) if spots else spiral(count)
    return [place(x, y) for x, y in placed], spots is not None


SPREAD_KEYS = ("stacked", "in", "lot", "near", "circle", "single_lot", "single_near")


def dump(feature: dict[str, Any]) -> str:
    return json.dumps(feature, ensure_ascii=False, separators=(",", ":")) + "\n"


def spread(lines: Iterable[str], sink: IO[str], buildings: Callable[[], Iterable[Building]] | None) -> dict[str, int]:
    """GeoJSON 줄(가게) → 겹친 점의 가게를 펼치고 면 밖 점의 가게를 가게마다 붙일 건물로 옮겨 sink 에(줄 바깥 멤버 lot 은 뺀다).
    buildings: (건물 도형, 지번)을 하나씩 내는 것을 돌려주는 함수(없으면 None — 겹친 점은 작은 원 · 한 점은 그대로).
    돌려주는 수(SPREAD_KEYS): stacked 겹친 점 · in 겹친 점을 점이 든 면 안에 펼침 · circle 작은 원으로 남은 묶음 /
    면 밖 점은 같은 건물로 정해진 가게 묶음마다 — lot · near 여러 곳을 같은 지번 · 가까운 건물에 펼침 · single_lot · single_near 한 곳을 옮김.
    쓰는 차례는 점이 처음 나온 차례 · 점 안에선 shop_rank 차례(면 밖 점은 묶음이 처음 나온 차례로 묶음째 · 붙일 곳 없는 가게는 끝에).
    157만 곳을 dict 로 들고 있지 않게 줄 글자로 묶는다(lot 은 쓸 때 뺀다)."""
    groups: dict[Point, list[str]] = {}
    lots: dict[Point, set[str]] = {}
    for line in lines:
        if not line.strip():
            continue
        feature = json.loads(line)
        point = feature["geometry"]["coordinates"]
        key = (point[0], point[1])
        if feature.get("lot"):
            lots.setdefault(key, set()).add(feature["lot"])
        groups.setdefault(key, []).append(line.rstrip("\n"))
    faces, snapped = footprints_for(list(groups), lots, buildings) if buildings and groups else ({}, {})
    del lots
    tally = dict.fromkeys(SPREAD_KEYS, 0)
    for point, members in groups.items():
        targets = snapped.get(point, {})
        if len(members) == 1 and not targets:
            feature = json.loads(members[0])
            if feature.pop("lot", None) is None:
                sink.write(members[0] + "\n")
            else:
                sink.write(dump(feature))
            continue
        features = sorted((json.loads(line) for line in members), key=lambda feature: shop_rank(feature["properties"]))
        lot_of = [str(feature.pop("lot", "")) for feature in features]
        if len(features) > 1:
            tally["stacked"] += 1
        if point in faces or not targets:
            spots, kept = spread_group(point, len(features), faces.get(point))
            tally["in" if kept else "circle"] += 1
            sink.writelines(dump({**feature, "geometry": {**feature["geometry"], "coordinates": spot}}) for feature, spot in zip(features, spots))
            continue
        # 면 밖: 가게마다 제 지번의 붙일 건물 → 같은 건물(같은 면 목록)끼리 묶는다 · 붙일 곳 없는 가게는 한 묶음으로 원래 점에
        bundles: dict[int, tuple[list[Ring] | None, list[str], list[dict[str, Any]]]] = {}
        for feature, lot in zip(features, lot_of):
            target = targets.get(lot)
            rings = target[0] if target else None
            bundle = bundles.setdefault(id(rings) if rings else 0, (rings, [], []))
            bundle[1].append(target[1] if target else "")
            bundle[2].append(feature)
        stay: list[dict[str, Any]] = []
        for rings, hows, shops in bundles.values():
            if rings is None:
                stay.extend(shops)
                continue
            spots, kept = spread_group(point, len(shops), rings, SNAP_GRID)
            if not kept:
                stay.extend(shops)
                continue
            how = "lot" if "lot" in hows else "near"
            tally[how if len(shops) > 1 else "single_" + how] += 1
            sink.writelines(dump({**feature, "geometry": {**feature["geometry"], "coordinates": spot}}) for feature, spot in zip(shops, spots))
        if len(stay) == 1:
            sink.write(dump(stay[0]))   # 혼자 남은 가게는 원래 좌표 그대로
        elif stay:
            spots, _ = spread_group(point, len(stay), None)
            tally["circle"] += 1
            sink.writelines(dump({**feature, "geometry": {**feature["geometry"], "coordinates": spot}}) for feature, spot in zip(stay, spots))
    return tally


def building_shapes(ogr2ogr: str, zips: list[Path]) -> Callable[[], Iterator[Building]]:
    """국토부 건물 시도 zip(조각 모두) → (GeoJSON 도형(WGS84), 지번 A2 PNU)을 하나씩 내는 함수. 뺄 건물(build_kr_buildings.EXCLUDE)은 건너뛴다."""
    def shapes() -> Iterator[Building]:
        for path in zips:
            for shp in shps_in(path):
                command = [ogr2ogr, "-f", "GeoJSONSeq", "/vsistdout/", f"/vsizip/{path.resolve()}/{shp}",
                           "-oo", "ENCODING=CP949", "-t_srs", "EPSG:4326", "-lco", "COORDINATE_PRECISION=7",
                           "-sql", f'SELECT A1 AS uid, A2 AS pnu FROM "{Path(shp).stem}"']
                with subprocess.Popen(command, stdout=subprocess.PIPE, text=True, encoding="utf-8") as proc:
                    assert proc.stdout is not None
                    for line in proc.stdout:
                        line = line.strip().lstrip("\x1e")   # GeoJSONSeq 는 줄 앞에 RS 를 붙일 수 있다
                        if not line:
                            continue
                        feature = json.loads(line)
                        props = feature.get("properties") or {}
                        if feature.get("geometry") and props.get("uid") not in EXCLUDE:
                            yield feature["geometry"], str(props.get("pnu") or "")
                if proc.returncode:
                    raise SystemExit(f"{path.name}/{shp}: ogr2ogr 가 실패했어요(종료 코드 {proc.returncode})")
                print(f"  건물 {path.name}/{shp} 읽음", file=sys.stderr, flush=True)
    return shapes


def since_of(path: Path) -> str:
    """상가정보 zip 이름의 기준일(8자리) 다음 날 — 「…_20260930.zip」 → 2026-10-01. 없으면 멈춘다(--since 로 준다)."""
    found = re.findall(r"(20\d{6})", path.name)
    if not found:
        raise SystemExit("상가정보 zip 이름에 기준일(YYYYMMDD)이 없어요 — --since YYYY-MM-DD 로 알려 주세요")
    day = datetime.datetime.strptime(found[-1], "%Y%m%d").date() + datetime.timedelta(days=1)
    return day.isoformat()


def since_arg(text: str) -> str:
    """--since 값 → ISO 날짜. 꼴은 YYYYMMDD 또는 YYYY-MM-DD 고정 자릿수만(strptime 은 「2026111」도 받아 버린다) —
    인허가 날짜 칸과 글자로 견주므로 꼴을 맞춘다. 못 읽으면 멈춘다."""
    value = text.strip()
    for pattern, form in ((r"\d{8}", "%Y%m%d"), (r"\d{4}-\d{2}-\d{2}", "%Y-%m-%d")):
        if re.fullmatch(pattern, value):
            try:
                return datetime.datetime.strptime(value, form).date().isoformat()
            except ValueError:
                break
    raise SystemExit(f"--since 날짜를 못 읽어요: {text!r} — YYYY-MM-DD 로 주세요")


def main() -> None:
    parser = argparse.ArgumentParser(description="소상공인 상가(상권)정보 zip → 가게 벡터 타일(MBTiles)")
    parser.add_argument("zip", type=Path, help="공공데이터포털에서 받은 전국 zip(시도별 CSV)")
    parser.add_argument("--out", type=Path, default=OUT, help=f"결과 파일(기본 {OUT.relative_to(ROOT)})")
    parser.add_argument("--regions", default=",".join(REGIONS), help=f"싣는 시도(쉼표 · 기본 {','.join(REGIONS)})")
    parser.add_argument("--buildings", nargs="+", type=Path, default=[],
                        help="겹친 가게를 펼칠 국토부 건물 시도 zip(AL_D010_<시도>_<기준일>.zip — 없으면 점 둘레 작은 원에 펼친다)")
    parser.add_argument("--licenses", nargs="+", type=Path, default=[],
                        help="행안부 LOCALDATA 업종별 인허가 전국 CSV(일반 · 휴게음식점 · 미용 · 약국 … file.localdata.go.kr — 기준일 뒤 폐업 빼기 · 새 가게 더하기)")
    parser.add_argument("--since", default="", help="상가정보 기준일 다음 날(YYYY-MM-DD) — 이 날부터의 폐업 · 인허가만 반영. 없으면 zip 이름의 8자리 날짜 다음 날")
    args = parser.parse_args()
    missing = [str(path) for path in [args.zip, *args.buildings, *args.licenses] if not path.is_file()]
    if missing:
        raise SystemExit("없는 파일: " + ", ".join(missing))
    regions = tuple(region.strip() for region in args.regions.split(",") if region.strip())
    members = csvs_in(args.zip, regions)
    tippecanoe, tile_join = tool("TIPPECANOE", "tippecanoe"), tool("TILE_JOIN", "tile-join")
    buildings = building_shapes(tool("OGR2OGR", "ogr2ogr", GDAL_FALLBACK), args.buildings) if args.buildings else None
    licenses: dict[str, list[License]] | None = None
    gdaltransform = ""
    if args.licenses:
        since = since_arg(args.since) if args.since else since_of(args.zip)
        gdaltransform = tool("GDALTRANSFORM", "gdaltransform", str(Path(GDAL_FALLBACK).with_name("gdaltransform")))
        licenses = load_licenses(args.licenses, since)
        print(f"인허가 {sum(len(records) for records in licenses.values()):,}건(영업 중 · {since} 뒤 폐업)", file=sys.stderr, flush=True)
    out: Path = args.out
    out.parent.mkdir(parents=True, exist_ok=True)
    work = out.with_name(out.name + ".work")
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir()
    try:
        # 1) 시도 CSV 를 GeoJSON 줄로 한 파일에(타일을 두 번 짓는다)
        raw, features, total, seen = work / "raw.geojsonl", work / "shops.geojsonl", 0, set[tuple[object, ...]]()
        kinds: dict[str, dict[str, int]] = {}
        with raw.open("w", encoding="utf-8") as sink:
            for member in members:
                count, skipped, dropped, closed = feed(args.zip, member, sink, seen, licenses, kinds)
                total += count
                print(f"{Path(member).stem}: 가게 {count:,} · 겹쳐 건너뜀 {skipped:,} · 좌표 · 칸 없어 뺌 {dropped:,} · 인허가 폐업이라 뺌 {closed:,}", file=sys.stderr, flush=True)
            # 1-1) 기준일 뒤 새로 연 음식점 · 카페(인허가) — 자리는 건물 대표점이라 아래 펼치기가 나눈다
            if licenses is not None:
                fresh = new_licenses(licenses, regions)
                added = write_unseen(licence_shops(fresh, to_wgs84(gdaltransform, fresh), kinds), sink, seen)
                total += added
                print(f"인허가 새 가게 {added:,}", file=sys.stderr, flush=True)
        # 1-2) 한 점에 겹친 가게를 건물 면 안(없으면 작은 원)에 펼치고, 면 밖 한 점 가게는 붙일 건물 면 안으로 옮긴다
        with raw.open(encoding="utf-8") as lines, features.open("w", encoding="utf-8") as sink:
            tally = spread(lines, sink, buildings)
        raw.unlink()
        print(f"겹친 점 {tally['stacked']:,}: 점이 든 면 안에 펼침 {tally['in']:,} · 작은 원 {tally['circle']:,} / "
              f"면 밖 점 → 건물 안: 여러 곳 묶음 같은 지번 {tally['lot']:,} · 가까운 건물 {tally['near']:,} · "
              f"한 곳 같은 지번 {tally['single_lot']:,} · 가까운 건물 {tally['single_near']:,}", file=sys.stderr, flush=True)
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
