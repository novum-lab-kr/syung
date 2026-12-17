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
- 가게를 건물에 붙이기 — 번호로 정해지는 것만 옮긴다(2026-12-16 사용자 결정 「추측으로 하면 안 됨」 · 근거 없는 거리 · 펼치기 규칙은 뺐다).
  상가정보 좌표는 가게 자리가 아니라 건물 대표점이고, 건물 밖 길가에 찍힌 것도 있다. 가게마다 지번(상가정보 지번코드 19자리 = 국토부 A2 PNU)으로
  국토부 건물(--buildings · pipeline/build_kr_buildings.py 와 같은 V-World 시도 zip · 뺄 건물 EXCLUDE 도 같이)을 찾는다:
    그 지번에 건물이 딱 하나(고유번호 A1 하나)면 그 건물이다 — 원래 점이 그 면 안이면 그대로, 밖이면(다른 지번 건물 안이어도) 그 건물
    대표점으로 옮긴다. 대표점 = 면 안에서 변까지 가장 먼 점(polylabel · LABEL_PRECISION_M) — 오목한 건물도 늘 면 안이다(여러 조각 건물은 가장 넓은 조각).
    지번에 건물이 여럿 · 없음 · 지번이 없음(인허가 새 가게): 원래 좌표 그대로(어느 건물인지 번호로 못 가른다 — 거리로 고르지 않는다).
    지번코드와 건물관리번호 앞 19자리가 가리키는 땅이 다르면(lots_differ) 근거가 엇갈리니 원래 좌표 그대로(2026-12-16 사용자 결정 —
    서울에서 원래 점이 건물관리번호 쪽 건물 안인데 지번코드 쪽 다른 건물로 옮겨지던 것이 있었다). 건물관리번호는 행정구역 개편 전
    옛 법정동 코드를 그대로 쓴 것이 많다(강원 42→51 · 인천 · 경기 구 개편 · 면→읍). 옛 코드는 공식 법정동코드 표(--lot-codes)로만
    같은 곳이라 본다: 번지(끝 9자리)가 같고, 옛 코드는 폐지 · 새 코드는 존재, 두 이름의 시도 앞 두 글자와 맨 끝 단위(동 · 리) 이름이 같을 때.
    그 밖(옛 코드가 지금도 있음 · 이름이 다름(리→동 바뀜 등) · 표에 없음 · 표를 안 줌)은 다름이다.
  한 건물 가게는 한 점에 겹친 채 둔다(건물 안 어디인지는 출입구 · 호 자료 없이 알 수 없다 — 이름표 겹침은 웹 가게 층이 다룬다).
  상가정보 건물관리번호(25자리)로 건물 하나를 맞추는 자료(V-World 「도로명주소 건물」 BD_MGT_SN)는 아직 받지 않았다 — 국토부 건물에는 그 번호 칸이 없다.
  옮긴 자리도 실제 가게 자리가 아니다(지도에서 정밀 자리처럼 쓰지 않는다 — 길찾기 · 거리 셈 금지). 같은 입력이면 늘 같은 자리다.
- 인허가로 최신화(--licenses · 행안부 LOCALDATA 업종별 전국 파일 — file.localdata.go.kr · cp949 · 좌표 EPSG:5174 · 매일 갱신 · 칸 이름이 같다):
  일반 · 휴게음식점 · 약국 · 의원 · 병원 · 미용업 · 세탁업 · 숙박업 · 노래연습장업 · 당구장업 · 안경업 · 체육도장업 · 체력단련장업 ·
  제과점영업 · 골프연습장업(2026-12-15 맞추기율: 상가정보 그 업종 중 영업 인허가와 맞음 — 약국 89% · 의원 88% · 노래 80% · 당구 78% ·
  안경 74% · 미용 68% · 병원 63% · 체육도장 63% · 체력단련 57% · 제과 39% · 세탁 38% · 골프 30% · 숙박 27%(펜션은 숙박업이 아니라 낮다)
  — 맞은 가게 업종이 맞는 비율은 대개 80% 넘음). 관광숙박업은 넣지 않는다(상가정보에 호스텔 업종이 없어 새 가게 업종이 32% 만 맞음).
  상가정보는 분기 판이라 그 뒤 연 · 닫은 가게가 빠져 있다. 기준일(--since · 기본 zip 이름 날짜 다음 날) 뒤 변화를 반영하고,
  기준일 전에 이미 닫았는데 상가정보에 남은 가게도 근거가 다 맞을 때 뺀다.
  같은 가게 = 도로명주소 기본부(norm_address)가 같고 이름(norm_name — 상호+지점 또는 상호)이 같거나 한쪽이 다른 쪽을 품을 때.
  빼기(기준일 뒤 폐업): 영업 중 인허가와는 안 맞고 이름이 정확히 같은 기준일 뒤 폐업 인허가가 있을 때만(품기만 하면 빼지 않는다 — 같은 주소 폐업 식당 「부자」가
  「부자공인중개사사무소」를 빼지 않게). 더하기: 기준일 뒤 인허가 · 영업 중 · 맞는 상가정보가 없음 · 좌표 있음 · 고른 시도 안.
  빼기(기준일 전 폐업 · closed_before · 2026-12-17): 폐업 인허가가 있다고 다 문 닫은 것이 아니라(편의점은 휴게음식점 신고만 닫고 영업한다 · 옆 번지로
  옮긴 가게) 다섯 근거가 모두 맞을 때만 — ① 같은 주소 · 정확히 같은 이름 인허가가 모두 「폐업」 + 날짜 ② 그 소분류가 대개 그 인허가로 영업한다(짓는 때마다
  잰다 · trusted_trades — 편의점 · 소매(약국 · 안경점 빼고) · 골프 연습장 · 세탁소 · 숙박은 비율과 상관없이 안 든다) ③ 같은 지번에도 이름 맞는 영업 인허가가 없다
  ④ 상가정보에 폐업보다 앞 달에 올랐다 ⑤ 닫힌 자리 60 m 안에도 이름 맞는 영업 인허가가 없다. 하나라도 엇갈리거나 모르면 남긴다.
  새 가게 소분류는 그 업태(파일 이름 : 업태구분명 [/ 첫 진료과목])가 영업 중 인허가와 맞은 상가정보에서 가장 많은 소분류(짓는 때마다 센다 —
  식당 「기타」는 카페로 가는 등 거칠다), 층은 비운다.
  인허가 새 가게는 지번코드가 없어 원래 좌표 그대로다. 2026-09 판 + 2026-12-14 인허가(위 15개 파일): 뺌 기준일 뒤 5,436 · 전 11,412 · 더함 9,695.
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
import heapq
import json
import math
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path
from collections.abc import Callable, Iterable, Iterator
from typing import IO, Any, NamedTuple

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
# 대표점(label_point): 미터 셈은 건물 둘레 평면 근사(건물 하나 크기라 충분)
M_PER_DEG_LAT = 110_540.0
M_PER_DEG_LON = 111_320.0   # × cos(위도)
LABEL_PRECISION_M = 0.1     # 대표점 찾기 정밀도(m)
LOT_COLUMN = "지번코드"     # 상가정보 지번코드(19자리 — 국토부 A2 PNU 와 같은 꼴)
BUILDING_ID_COLUMN = "건물관리번호"   # 25자리 — 앞 19자리가 지번(지역 코드는 개편 전 것일 수 있다)
LotCodes = dict[str, tuple[str, bool]]   # 법정동코드 10자리 → (법정동명, 지금 있음)
ADDRESS_COLUMN = "도로명주소"   # 상가정보 · 인허가 둘 다 같은 이름
LOT_ADDRESS_COLUMN = "지번주소"   # 상가정보 · 인허가 둘 다 같은 이름
SHOP_ID_COLUMN = "상가업소번호"   # MA + 지역 4자리 + 올린 해 · 달 6자리 + 차례(숫자 또는 글자 A · B … 로 시작) — 공식 설명은 못 찾았고 자료로 쟀다:
#   영업 중으로 맞은 가게에서 이 달이 인허가 달보다 앞인 것은 1~6%뿐. 2022-08 은 전체를 다시 매긴 달(번호의 절반). 빼지 않는 쪽으로만 쓴다
SHOP_ID = re.compile(r"MA\d{4}(20\d{2}(?:0[1-9]|1[0-2]))[0-9A-Z]\d+")
# 인허가(행안부 식품 일반 · 휴게음식점 · file.localdata.go.kr 시도별 CSV · cp949 · 좌표 EPSG:5174)
LICENSE_COLUMNS = {"state": "영업상태명", "name": "사업장명", "opened": "인허가일자", "closed": "폐업일자",
                   "kind": "업태구분명", "dept": "진료과목내용명", "x": "좌표정보(X)", "y": "좌표정보(Y)"}
LICENSE_OPEN = "영업/정상"
LICENSE_CLOSED = "폐업"
# 기준일 전 폐업을 믿는 업종(trusted_trades) — 상가정보 그 소분류가 영업 인허가와 맞는 비율이 이만큼은 되고(아니면 인허가 없이도 영업한다 —
# 편의점 41% · 골프 연습장 35% · 슈퍼마켓 5%), 닫힌 인허가의 업종이 그 소분류가 실제로 받는 인허가일 때(맞은 가게 중 이 비율 넘게)
TRUST_COVER = 0.5
TRUST_TRADE = 0.05
# 닫힌 자리에서 이 거리 안에 이름이 맞는 영업 인허가가 있으면 남긴다 — 바로 옆 번지로 옮겨 영업 중인 가게(2026-12-17 이 조건 없이 12,182곳을 뺐을 때 178곳)
MOVED_M = 60.0
# 맞는 비율이 얼마든 믿지 않는 소분류(앞글자) — 숙박 I1(숙박업을 닫고 관광숙박업으로 바꿔 영업 중인 호텔이 있는데 관광숙박업 파일은 싣지 않는다 ·
# 2026-12-17 호텔티롤) · 소매 G2(편의점 G20405 · 슈퍼마켓 G20404 …) · 골프 연습장 · 세탁소 · 셀프 빨래방. 소매 중 자기 업종 인허가로만 여는 약국 · 안경점은 잰 비율로 본다
UNTRUSTED_KINDS = ("I1", "G2", "R10311", "S20901", "S20902")
LICENSED_RETAIL = ("G21501", "G21602")
LICENSE_SRS = "EPSG:5174"
NAME_NOISE = re.compile(r"\((?:주|유)\)|주식회사|유한회사|[\s()\[\]{}·.,'\"\-_&/㈜]")
LOT_ADDRESS = re.compile(r"(.*?(?:동|리|가|로))\s*(산?)\s*(\d+)(?![\d가])(?:-(\d+))?")   # 「을지로2가 199-39」의 2 는 번지가 아니다
Ring = list[tuple[float, float]]
Point = tuple[float, float]
Building = tuple[str, dict[str, Any], str]   # (고유번호 A1, GeoJSON 도형, 지번 PNU — 모르면 "")
Home = list[list[Ring]]                      # 지번의 하나뿐인 건물 — 조각(면)마다 고리 목록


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


def norm_lot(text: str) -> str:
    """지번주소 맞추기용 — 시도 두 글자 + 동 · 리 + 첫 번지(층 · 호 · 건물 이름은 뗀다 · 「213-0」 = 「213」). 번지를 못 읽으면 ""."""
    found = LOT_ADDRESS.match(norm_address(text))
    if not found:
        return ""
    minor = int(found[4] or 0)
    return f"{found[1].replace(' ', '')} {found[2]}{int(found[3])}" + (f"-{minor}" if minor else "")


def same_name(left: str, right: str) -> bool:
    """정규화한 두 이름이 같은 가게인가 — 같거나, 두 글자 넘는 한쪽이 다른 쪽에 들어 있으면(「코블러 연희」 · 「본가마순대국」)."""
    return left == right or (len(left) >= 2 and len(right) >= 2 and (left in right or right in left))


class License:
    """인허가 한 줄 — 맞추기에 쓰는 것만."""
    __slots__ = ("name", "open", "recent_close", "new", "trade", "kind", "label", "x", "y", "matched")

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
        self.trade = group
        dept = cell("dept").split(",")[0].strip()
        self.kind = f"{group}:{cell('kind')}" + (f"/{dept}" if dept else "")
        self.x, self.y = cell("x"), cell("y")
        self.matched = False


def spot_of(record: License) -> Point | None:
    """인허가 좌표 — 비었거나 숫자가 아니거나 NaN · 무한대면 None."""
    try:
        east, north = float(record.x), float(record.y)
    except ValueError:
        return None
    return (east, north) if math.isfinite(east) and math.isfinite(north) else None


class OldClose(NamedTuple):
    """기준일 뒤 폐업까지 아우른 영업 중이 아닌 인허가 한 줄 — closed 는 「폐업」이고 날짜가 있을 때만, spot 은 좌표(EPSG:5174 · m)를 읽을 수 있을 때만."""
    name: str
    closed: str
    trade: str
    spot: Point | None


class OldCloses:
    """기준일 전 폐업을 가리는 자료 — 폐업 · 지번은 고른 시도만(옛 폐업은 영업 중보다 많아 전국을 들고 있지 않는다), 영업 중 자리는 전국(시도 경계 너머로 옮긴 가게)."""

    def __init__(self, regions: tuple[str, ...]) -> None:
        self.regions = regions
        self.closes: dict[str, list[OldClose]] = {}                           # 도로명주소 → 영업 중이 아닌 인허가
        self.open_lots: dict[str, set[str]] = {}                              # 지번 → 영업 중 인허가 이름
        self.open_spots: dict[tuple[int, int], list[tuple[Point, str]]] = {}  # MOVED_M 칸 → (좌표, 영업 중 인허가 이름)
        self.trusted: set[tuple[str, str]] = set()                            # (상가정보 소분류, 인허가 업종) — trusted_trades 가 채운다

    def add(self, row: dict[str, str], record: License, address: str) -> None:
        spot = spot_of(record)
        if record.open and spot:
            self.open_spots.setdefault((int(spot[0] // MOVED_M), int(spot[1] // MOVED_M)), []).append((spot, record.name))
        lot = row.get(LOT_ADDRESS_COLUMN) or ""
        if (address or norm_address(lot)).split(" ", 1)[0] not in self.regions:
            return
        if record.open:
            key = norm_lot(lot)
            if key:
                self.open_lots.setdefault(key, set()).add(record.name)
        elif address:
            closed = (row.get(LICENSE_COLUMNS["closed"]) or "").strip()[:10]
            done = (row.get(LICENSE_COLUMNS["state"]) or "").strip() == LICENSE_CLOSED
            self.closes.setdefault(address, []).append(OldClose(record.name, closed if done else "", record.trade, spot))

    def open_near(self, spot: Point) -> Iterator[str]:
        """그 자리에서 MOVED_M 안 영업 중 인허가 이름."""
        column, line = int(spot[0] // MOVED_M), int(spot[1] // MOVED_M)
        for key in ((column + east, line + north) for east in (-1, 0, 1) for north in (-1, 0, 1)):
            for other, name in self.open_spots.get(key, ()):
                if math.dist(spot, other) <= MOVED_M:
                    yield name


def load_licenses(paths: list[Path], since: str, old: OldCloses | None = None) -> dict[str, list[License]]:
    """인허가 CSV 들 → 도로명주소 기본부 → 인허가 목록. 맞추기에 쓸 것만 남긴다(영업 중 전부 · 기준일 뒤 폐업). 기준일 전 폐업은 old 에 담는다."""
    by_address: dict[str, list[License]] = {}
    for path in paths:
        with path.open(encoding="cp949", errors="replace", newline="") as file:
            for row in csv.DictReader(file):
                record = License(row, since, path.stem)
                address = norm_address(row.get(ADDRESS_COLUMN) or "")
                if not record.name:
                    continue
                if old is not None:
                    old.add(row, record, address)
                if address and (record.open or record.recent_close):
                    by_address.setdefault(address, []).append(record)
    return by_address


def names_of(row: dict[str, str]) -> list[str]:
    """상가정보 한 줄의 맞추기용 이름 — 상호+지점 먼저, 다음 상호만(빈 것 · 같은 것은 뺀다)."""
    base = norm_name(row.get(COLUMNS["name"]) or "")
    full = norm_name((row.get(COLUMNS["name"]) or "") + (row.get(COLUMNS["branch"]) or ""))
    return [name for name in dict.fromkeys((full, base)) if name]


def trusted_trades(path: Path, members: list[str], licenses: dict[str, list[License]]) -> set[tuple[str, str]]:
    """폐업 인허가를 문 닫음의 근거로 믿을 (상가정보 소분류, 인허가 업종) — 짓는 때마다 상가정보 전체로 잰다(TRUST_COVER · TRUST_TRADE)."""
    shops: dict[str, int] = {}
    opened: dict[str, int] = {}
    trades: dict[tuple[str, str], int] = {}
    with zipfile.ZipFile(path) as archive:
        for member in members:
            with archive.open(member) as raw:
                for row in csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")):
                    kind = (row.get(COLUMNS["kind"]) or "").strip()
                    shops[kind] = shops.get(kind, 0) + 1
                    found = [record for record in licenses.get(norm_address(row.get(ADDRESS_COLUMN) or ""), ()) if record.open]
                    names = names_of(row)
                    exact = {record.trade for record in found if record.name in names}   # 업종마다 한 표 — 인허가 파일 차례에 기대지 않는다
                    for trade in exact:
                        trades[kind, trade] = trades.get((kind, trade), 0) + 1
                    if exact or any(same_name(name, record.name) for record in found for name in names):
                        opened[kind] = opened.get(kind, 0) + 1
    return {(kind, trade) for (kind, trade), count in trades.items()
            if (kind in LICENSED_RETAIL or not kind.startswith(UNTRUSTED_KINDS)) and opened[kind] >= shops[kind] * TRUST_COVER and count >= opened[kind] * TRUST_TRADE}


def closed_before(row: dict[str, str], old: OldCloses) -> bool:
    """기준일 전에 닫은 가게인가 — license_verdict 가 영업 중 인허가를 하나도 못 맞춘 줄에만 묻는다. 아래가 모두 맞을 때만 참(하나라도 엇갈리면 남긴다):
      1) 같은 주소 · 정확히 같은 이름 인허가가 모두 「폐업」이고 폐업일이 있다(휴업 · 전출 · 말소가 섞이면 모른다)
      2) 그중 믿는 업종(trusted_trades)이 있다  3) 같은 지번에 이름이 맞는(품기 포함) 영업 인허가가 없다(도로명이 다르게 적힌 것) — 지번을 못 읽으면 남긴다
      4) 상가정보에 오른 달(상가업소번호)이 마지막 폐업보다 앞 달이다 — 닫은 뒤에 오른 가게는 인허가 없이 계속하는 가게일 수 있다
      5) 닫힌 자리 MOVED_M 안에도 이름이 맞는 영업 인허가가 없다(바로 옆 번지로 옮겨 영업 중) — 닫힌 자리 좌표를 하나라도 모르면 남긴다."""
    names = names_of(row)
    found = [close for close in old.closes.get(norm_address(row.get(ADDRESS_COLUMN) or ""), ()) if close.name in names]
    kind = (row.get(COLUMNS["kind"]) or "").strip()
    if not found or not all(close.closed for close in found) or not any((kind, close.trade) in old.trusted for close in found):
        return False
    listed = SHOP_ID.fullmatch((row.get(SHOP_ID_COLUMN) or "").strip())
    if listed is None or listed[1] >= max(close.closed for close in found)[:7].replace("-", ""):
        return False
    lot = norm_lot(row.get(LOT_ADDRESS_COLUMN) or "")
    if not lot:
        return False
    still = set(old.open_lots.get(lot, ()))
    for spot in {close.spot for close in found}:
        if spot is None:
            return False
        still.update(old.open_near(spot))
    return not any(same_name(name, other) for other in still for name in names)


def license_verdict(row: dict[str, str], licenses: dict[str, list[License]]) -> tuple[bool, str]:
    """상가정보 한 줄 ↔ 같은 주소 인허가. (뺄까, 영업 중 맞은 인허가의 업태 · 없으면 "").
    맞춘 인허가(matched)는 새 가게에서 빠지고 업태 셈에 쓰인다. 차례(입력 줄 차례에 기대지 않게):
      1) 상호+지점과 정확히 같은 영업 인허가 → 2) 상호만과 정확히 같은 영업 인허가 — 그것만 맞춘다
         (같은 주소 「미가본점」 · 새 「미가」가 있어도 「미가/본점」 줄은 「미가본점」만 먹는다)
      3) 정확히 같은 영업은 없고 정확히 같은 기준일 뒤 폐업이 있으면 뺀다 — 품기만 하는 영업 인허가(새 「미가약국」)는 새 가게로 남긴다
      4) 그 밖에 한쪽이 다른 쪽을 품는(same_name) 인허가를 맞춘다 — 영업 중이 있으면 그 업태, 빼지는 않는다
         (같은 주소 폐업 식당 「부자」가 「부자공인중개사사무소」를 빼지 않게).
    기준일 전 폐업은 여기서 보지 않는다 — 맞은 영업 인허가가 없는 줄만 closed_before 가 따로 가린다."""
    found = licenses.get(norm_address(row.get(ADDRESS_COLUMN) or ""))
    if not found:
        return False, ""
    names = names_of(row)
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
         licenses: dict[str, list[License]] | None = None, kinds: dict[str, dict[str, int]] | None = None,
         codes: LotCodes | None = None, old: OldCloses | None = None) -> tuple[int, int, int, int, int]:
    """zip 안 CSV 하나 → sink(GeoJSON 줄). (쓴 가게, 겹쳐 건너뜀, 좌표 · 칸이 없어 뺌, 기준일 뒤 폐업이라 뺌, 기준일 전 폐업이라 뺌).
    licenses 가 있으면 같은 주소 · 이름 인허가가 폐업한 가게를 빼고(기준일 전 폐업은 old 가 있을 때 closed_before 로), 영업 중으로 맞은 쌍의 업태 → 소분류 수를 kinds 에 센다."""
    written = skipped = dropped = closed = closed_old = 0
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
                if old is not None and not licence_kind and closed_before(row, old):
                    closed_old += 1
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
            if lot and lots_differ(lot, (row.get(BUILDING_ID_COLUMN) or "").strip(), codes or {}):
                feature["clash"] = True   # 두 번호의 땅이 달라 붙이지 않는다 — place 가 세고 뺀다
            elif lot:
                feature["lot"] = lot   # 타일 칸이 아니다 — 지번 건물 붙이기에만 쓰고 place 가 뺀다
            sink.write(json.dumps(feature, ensure_ascii=False, separators=(",", ":")) + "\n")
            written += 1
    return written, skipped, dropped, closed, closed_old


def load_lot_codes(path: Path) -> LotCodes:
    """공식 법정동코드 표(국토교통부_법정동코드 — data.go.kr 15123287 · cp949 · 칸 법정동코드 · 법정동명 · 폐지여부) → LotCodes."""
    codes: LotCodes = {}
    with path.open(encoding="cp949", newline="") as source:
        for record in csv.DictReader(source):
            code = (record.get("법정동코드") or "").strip()
            if len(code) == 10:
                codes[code] = ((record.get("법정동명") or "").strip(), (record.get("폐지여부") or "").strip() == "존재")
    return codes


def lots_differ(lot: str, building_id: str, codes: LotCodes) -> bool:
    """지번코드(19자리)와 건물관리번호 앞 19자리가 다른 땅인가. 글자가 같으면 같다. 법정동 코드(앞 10자리)만 다르면 옛 코드가
    개편으로 바뀐 것인지 표로 본다 — 옛 코드 폐지 · 새 코드 존재 · 시도 앞 두 글자와 맨 끝 단위(동 · 리) 이름이 같을 때만 같은 곳.
    건물관리번호가 없거나 짧으면 견줄 것이 없어 다르지 않다고 본다."""
    if len(lot) != 19 or len(building_id) < 19:
        return False
    old = building_id[:19]
    if old == lot:
        return False
    if old[10:] != lot[10:]:
        return True
    before, after = codes.get(old[:10]), codes.get(lot[:10])
    if before is None or after is None or before[1] or not after[1]:
        return True
    old_name, new_name = before[0].split(), after[0].split()
    return not (old_name and new_name and old_name[0][:2] == new_name[0][:2] and old_name[-1] == new_name[-1])


def write_unseen(features: Iterable[dict[str, Any]], sink: IO[str], seen: set[tuple[object, ...]]) -> int:
    """가게 GeoJSON → sink, feed 와 같은 열쇠(상호 · 지점 · 소분류 · 좌표)로 이미 쓴 것은 건너뛴다 — 같은 인허가가 두 줄이어도
    (같은 파일을 두 번 넘겨도) 한 가게가 두 번 실리지 않게. 쓴 수를 돌려준다."""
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


def edge_gap(x: float, y: float, rings: list[Ring]) -> float:
    """점에서 고리 변까지 가장 짧은 거리(고리와 같은 단위) — 면 안이면 +, 밖이면 −."""
    best = math.inf
    for ring in rings:
        for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
            vx, vy = bx - ax, by - ay
            length = vx * vx + vy * vy
            along = max(0.0, min(1.0, ((x - ax) * vx + (y - ay) * vy) / length)) if length else 0.0
            best = min(best, math.hypot(x - ax - along * vx, y - ay - along * vy))
    return best if inside(x, y, rings) else -best


def label_point(rings: list[Ring]) -> Point:
    """면(경도 · 위도) 안 대표점 — 면 안에서 변까지 가장 먼 점(polylabel: 칸을 넷으로 나누며 더 나올 수 없는 칸을 버린다 ·
    LABEL_PRECISION_M 안까지). 오목한 면 · 안뜰이 있는 면도 늘 면 안이다(무게중심은 밖일 수 있다). 같은 면이면 늘 같은 점."""
    lon0, lat0 = rings[0][0]
    per_lon, per_lat = M_PER_DEG_LON * math.cos(math.radians(lat0)), M_PER_DEG_LAT
    local = [[((x - lon0) * per_lon, (y - lat0) * per_lat) for x, y in ring] for ring in rings]
    outer = local[0]
    west, east = min(x for x, _ in outer), max(x for x, _ in outer)
    south, north = min(y for _, y in outer), max(y for _, y in outer)
    size = max(east - west, north - south)
    def cell(x: float, y: float, half: float) -> tuple[float, float, float, float, float]:
        gap = edge_gap(x, y, local)
        return (-(gap + half * math.sqrt(2)), x, y, half, gap)   # 앞 칸: 이 칸에서 나올 수 있는 가장 큰 거리(heapq 는 작은 것부터라 −)
    best = cell(west + (east - west) / 2, south + (north - south) / 2, 0)   # 바깥 상자 가운데에서 시작
    if size <= 0:
        return lon0, lat0
    queue: list[tuple[float, float, float, float, float]] = []
    half = size / 2
    x = west
    while x < east:
        y = south
        while y < north:
            heapq.heappush(queue, cell(x + half, y + half, half))
            y += size
        x += size
    while queue:
        top = heapq.heappop(queue)
        _, cx, cy, half, gap = top
        if gap > best[4]:
            best = top
        if -top[0] - best[4] <= LABEL_PRECISION_M:
            continue
        half /= 2
        for dx in (-half, half):
            for dy in (-half, half):
                heapq.heappush(queue, cell(cx + dx, cy + dy, half))
    return lon0 + best[1] / per_lon, lat0 + best[2] / per_lat


def lots_of(lines: Iterable[str]) -> set[str]:
    """GeoJSON 줄(가게)에 나온 지번 모두 — 건물을 읽을 때 이 지번만 기억한다."""
    found: set[str] = set()
    for line in lines:
        if line.strip():
            lot = json.loads(line).get("lot")
            if lot:
                found.add(str(lot))
    return found


def homes_of(buildings: Iterable[Building], wanted: set[str]) -> tuple[dict[str, Home], dict[str, int]]:
    """국토부 건물 → (지번마다 하나뿐인 건물, 지번마다 건물 수). 건물 하나 = 고유번호(A1) 하나 — 원본 중복 줄(같은 A1 · 같은 도형)은 한 번만,
    같은 A1 의 다른 도형은 그 건물의 조각으로 더한다. wanted 밖 지번 · 도형 없는 줄은 기억하지 않는다."""
    uids: dict[str, set[str]] = {}
    shapes: dict[str, Home] = {}
    for uid, geometry, pnu in buildings:
        if not pnu or pnu not in wanted:
            continue
        parts = polygons_of(geometry)
        if not parts:
            continue
        mine = uids.setdefault(pnu, set())
        mine.add(uid)
        if len(mine) > 1:
            shapes.pop(pnu, None)   # 둘째 건물부터는 수만 센다
            continue
        kept = shapes.setdefault(pnu, [])
        kept.extend(part for part in parts if part not in kept)
    return shapes, {pnu: len(mine) for pnu, mine in uids.items()}


PLACE_KEYS = ("home_in", "home_moved", "many", "none", "no_lot", "clash")


def dump(feature: dict[str, Any]) -> str:
    return json.dumps(feature, ensure_ascii=False, separators=(",", ":")) + "\n"


def place(lines: Iterable[str], sink: IO[str], homes: dict[str, Home], counts: dict[str, int]) -> dict[str, int]:
    """GeoJSON 줄(가게) → 지번에 하나뿐인 건물 밖에 찍힌 가게만 그 건물 대표점으로 옮겨 sink 에(줄 바깥 멤버 lot 은 뺀다 · 차례는 입력 그대로).
    돌려주는 수(PLACE_KEYS · 가게 수): home_in 하나뿐인 건물 안이라 그대로 · home_moved 그 건물 대표점으로 옮김 ·
    many 지번에 건물 여럿이라 그대로 · none 지번에 건물 없어 그대로 · no_lot 지번 없어 그대로 · clash 두 번호의 땅이 달라 그대로."""
    tally = dict.fromkeys(PLACE_KEYS, 0)
    labels: dict[str, list[float]] = {}
    for line in lines:
        if not line.strip():
            continue
        feature = json.loads(line)
        lot = str(feature.pop("lot", "") or "")
        clash = bool(feature.pop("clash", False))
        parts = homes.get(lot) if lot else None
        if clash:
            tally["clash"] += 1
        elif parts is None:
            tally["no_lot" if not lot else "many" if counts.get(lot, 0) > 1 else "none"] += 1
        elif any(inside(*feature["geometry"]["coordinates"][:2], rings) for rings in parts):
            tally["home_in"] += 1
        else:
            if lot not in labels:
                lon, lat = label_point(max(parts, key=lambda rings: ring_area(rings[0])))
                labels[lot] = [round(lon, 7), round(lat, 7)]
            feature["geometry"] = {**feature["geometry"], "coordinates": labels[lot]}
            tally["home_moved"] += 1
        sink.write(dump(feature))
    return tally


def building_shapes(ogr2ogr: str, zips: list[Path]) -> Callable[[], Iterator[Building]]:
    """국토부 건물 시도 zip(조각 모두) → (고유번호 A1, GeoJSON 도형(WGS84), 지번 A2 PNU)을 하나씩 내는 함수. 뺄 건물(build_kr_buildings.EXCLUDE)은 건너뛴다."""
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
                            yield str(props.get("uid") or ""), feature["geometry"], str(props.get("pnu") or "")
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
                        help="가게를 지번 건물로 붙일 국토부 건물 시도 zip(AL_D010_<시도>_<기준일>.zip — 없으면 모든 가게가 원래 좌표 그대로)")
    parser.add_argument("--licenses", nargs="+", type=Path, default=[],
                        help="행안부 LOCALDATA 업종별 인허가 전국 CSV(일반 · 휴게음식점 · 미용 · 약국 … file.localdata.go.kr — 폐업 빼기 · 기준일 뒤 새 가게 더하기)")
    parser.add_argument("--lot-codes", type=Path, default=None,
                        help="공식 법정동코드 표(국토교통부_법정동코드 CSV · data.go.kr 15123287) — 건물관리번호의 옛 법정동 코드를 지번코드와 맞춘다. 없으면 19자리가 글자 그대로 같아야 같은 땅")
    parser.add_argument("--since", default="", help="상가정보 기준일 다음 날(YYYY-MM-DD) — 이 날부터의 폐업은 그대로, 그 전 폐업은 closed_before 조건이 다 맞을 때만 뺀다 · 새 가게는 이 날부터. 없으면 zip 이름의 8자리 날짜 다음 날")
    args = parser.parse_args()
    missing = [str(path) for path in [args.zip, *args.buildings, *args.licenses, *([args.lot_codes] if args.lot_codes else [])] if not path.is_file()]
    if missing:
        raise SystemExit("없는 파일: " + ", ".join(missing))
    regions = tuple(region.strip() for region in args.regions.split(",") if region.strip())
    members = csvs_in(args.zip, regions)
    tippecanoe, tile_join = tool("TIPPECANOE", "tippecanoe"), tool("TILE_JOIN", "tile-join")
    buildings = building_shapes(tool("OGR2OGR", "ogr2ogr", GDAL_FALLBACK), args.buildings) if args.buildings else None
    licenses: dict[str, list[License]] | None = None
    old: OldCloses | None = None
    gdaltransform = ""
    if args.licenses:
        since = since_arg(args.since) if args.since else since_of(args.zip)
        gdaltransform = tool("GDALTRANSFORM", "gdaltransform", str(Path(GDAL_FALLBACK).with_name("gdaltransform")))
        old = OldCloses(regions)
        licenses = load_licenses(args.licenses, since, old)
        old.trusted = trusted_trades(args.zip, members, licenses)
        print(f"인허가 {sum(len(records) for records in licenses.values()):,}건(영업 중 · {since} 뒤 폐업)", file=sys.stderr, flush=True)
    codes = load_lot_codes(args.lot_codes) if args.lot_codes else {}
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
                count, skipped, dropped, closed, closed_old = feed(args.zip, member, sink, seen, licenses, kinds, codes, old)
                total += count
                print(f"{Path(member).stem}: 가게 {count:,} · 겹쳐 건너뜀 {skipped:,} · 좌표 · 칸 없어 뺌 {dropped:,} · 인허가 폐업이라 뺌: 기준일 뒤 {closed:,} · 전 {closed_old:,}", file=sys.stderr, flush=True)
            # 1-1) 기준일 뒤 새로 연 가게(인허가) — 지번코드가 없어 아래 붙이기에서 원래 좌표 그대로
            if licenses is not None:
                fresh = new_licenses(licenses, regions)
                added = write_unseen(licence_shops(fresh, to_wgs84(gdaltransform, fresh), kinds), sink, seen)
                total += added
                print(f"인허가 새 가게 {added:,}", file=sys.stderr, flush=True)
        # 1-2) 지번에 건물이 딱 하나인 가게만, 점이 그 건물 밖이면 그 건물 대표점으로 옮긴다(나머지는 원래 좌표 그대로)
        homes: dict[str, Home] = {}
        counts: dict[str, int] = {}
        if buildings is not None:
            with raw.open(encoding="utf-8") as lines:
                wanted = lots_of(lines)
            homes, counts = homes_of(buildings(), wanted)
        with raw.open(encoding="utf-8") as lines, features.open("w", encoding="utf-8") as sink:
            tally = place(lines, sink, homes, counts)
        raw.unlink()
        print(f"지번 건물 하나: 안이라 그대로 {tally['home_in']:,} · 대표점으로 옮김 {tally['home_moved']:,} / 원래 좌표 그대로: "
              f"지번 건물 여럿 {tally['many']:,} · 없음 {tally['none']:,} · 지번 없음 {tally['no_lot']:,} · 두 번호 땅 다름 {tally['clash']:,}", file=sys.stderr, flush=True)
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
