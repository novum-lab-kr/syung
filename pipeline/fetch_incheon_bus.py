#!/usr/bin/env python3
"""인천 버스 노선 · 경유 정류장 받기 → data/incheon-bus/(git 에 없음). 길찾기 자료에 넣는 것은 다음 단계다.

자료: 인천광역시_버스노선 조회(공공데이터포털 15058487 · 공공누리 1유형 — 출처표시). 기능마다 하루 1,000건이라
받은 노선은 파일로 남기고 다시 돌리면 이어 받는다. 노선 목록은 "그 번호가 들어간 노선"을 주는 getBusRouteNo 에 0~9 를 물어 모은다.
오류도 HTTP 200 으로 온다(2026-12-28 returnReasonCode 04 HTTP_ERROR) — resultCode 0 이고 받은 수가 totalCount 와 같을 때만
저장하고, 아니면 멈춘다. 인증키(SEOUL_BUS_SERVICE_KEY)와 키가 든 주소는 어디에도 찍지 않는다.

Usage: fetch_incheon_bus.py [--env-file /etc/subway-live.env] [--max-calls 900]
"""

from __future__ import annotations

import argparse
import json
import math
import os
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections.abc import Callable
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "incheon-bus"
API = "https://apis.data.go.kr/6280000/busRouteService/"
PAGE = 1000
PAUSE = 0.2   # 초당 한도 30건보다 넉넉히 느리게


class IncheonError(Exception):
    """받은 것이 자료가 아니다 — 저장하지 않는다. 글에 주소(키)를 담지 않는다."""


class Empty(IncheonError):
    """정상 응답인데 항목이 0개."""


def read(body: bytes) -> tuple[list[dict[str, str]], int]:
    """응답 → (항목들, 전체 수). 정상 응답이 아니면 IncheonError."""
    try:
        root = ET.fromstring(body)
    except ET.ParseError:
        raise IncheonError("XML 이 아니다") from None
    reason = (root.findtext(".//returnReasonCode") or "").strip()
    code = (root.findtext(".//resultCode") or "").strip()
    if reason or code not in ("0", "00"):
        raise IncheonError(f"오류 응답 returnReasonCode={reason or '없음'} resultCode={code or '없음'}")
    try:
        total = int(root.findtext(".//totalCount") or "")
    except ValueError:
        raise IncheonError("totalCount 가 없다") from None
    return [{cell.tag: (cell.text or "").strip() for cell in item} for item in root.iter("itemList")], total


def everything(get: Callable[[str, dict[str, str]], bytes], name: str, asked: dict[str, str]) -> list[dict[str, str]]:
    """모든 쪽을 받아 잇는다. 하나도 없거나 수가 모자라면 IncheonError(빈 노선으로 저장하지 않는다)."""
    rows: list[dict[str, str]] = []
    page = 1
    while True:
        got, total = read(get(name, {**asked, "numOfRows": str(PAGE), "pageNo": str(page)}))
        rows += got
        if len(rows) >= total or not got:
            break
        page += 1
    if not rows and total == 0:
        raise Empty("항목이 0개")
    if not rows or len(rows) != total:
        raise IncheonError(f"받은 수 {len(rows)} · 전체 {total}")
    return rows


def wgs84(x: float, y: float) -> tuple[float, float]:
    """Bessel 타원체 TM 중부원점(127° 00′ 10.405″ · 38° · 200000 · 500000) → WGS84 (위도, 경도)."""
    a, f = 6377397.155, 1 / 299.1528128
    e2 = 2 * f - f * f
    ep2 = e2 / (1 - e2)

    def arc(lat: float) -> float:
        return a * ((1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256) * lat - (3 * e2 / 8 + 3 * e2**2 / 32 + 45 * e2**3 / 1024) * math.sin(2 * lat)
                    + (15 * e2**2 / 256 + 45 * e2**3 / 1024) * math.sin(4 * lat) - 35 * e2**3 / 3072 * math.sin(6 * lat))

    along = arc(math.radians(38)) + y - 500000
    foot = math.radians(38)
    for _ in range(8):
        foot += (along - arc(foot)) / a
    sin, cos, tan = math.sin(foot), math.cos(foot), math.tan(foot)
    n, r = a / math.sqrt(1 - e2 * sin**2), a * (1 - e2) / (1 - e2 * sin**2) ** 1.5
    c, t, d = ep2 * cos**2, tan**2, (x - 200000) / n
    lat = foot - n * tan / r * (d**2 / 2 - (5 + 3 * t + 10 * c - 4 * c**2 - 9 * ep2) * d**4 / 24)
    lng = math.radians(127 + 10.405 / 3600) + (d - (1 + 2 * t + c) * d**3 / 6) / cos
    # 타원체 옮기기: 국토지리정보원 7 매개변수(Bessel → WGS84, 회전 부호는 좌표계 회전)
    sin, cos = math.sin(lat), math.cos(lat)
    n = a / math.sqrt(1 - e2 * sin**2)
    px, py, pz = n * cos * math.cos(lng), n * cos * math.sin(lng), n * (1 - e2) * sin
    rx, ry, rz = (math.radians(v / 3600) for v in (-1.16, 2.31, 1.63))
    k = 1 + 6.43e-6
    px, py, pz = (-115.80 + k * (px + rz * py - ry * pz), 474.99 + k * (-rz * px + py + rx * pz), 674.11 + k * (ry * px - rx * py + pz))
    a, f = 6378137.0, 1 / 298.257223563
    e2 = 2 * f - f * f
    flat = math.hypot(px, py)
    lat = math.atan2(pz, flat * (1 - e2))
    for _ in range(6):
        n = a / math.sqrt(1 - e2 * math.sin(lat) ** 2)
        lat = math.atan2(pz + e2 * n * math.sin(lat), flat)
    return round(math.degrees(lat), 6), round(math.degrees(math.atan2(py, px)), 6)


def save(path: Path, body: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(".part")
    part.write_text(json.dumps(body, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    part.replace(path)


def collect(get: Callable[[str, dict[str, str]], bytes], out: Path) -> dict[str, object]:
    """노선 목록 → 노선마다 경유 정류장. 이미 받은 것은 다시 부르지 않는다. 정류장이 0개인 노선은 저장하지 않고 empty 로 알린다."""
    listing = out / "routes.json"
    if not listing.exists():
        found: dict[str, dict[str, str]] = {}
        for digit in "0123456789":
            for row in everything(get, "getBusRouteNo", {"routeNo": digit}):
                found[row["ROUTEID"]] = row
        save(listing, sorted(found.values(), key=lambda row: row["ROUTEID"]))
    routes = json.loads(listing.read_text(encoding="utf-8"))
    fresh = 0
    empty: list[str] = []
    for route in routes:
        path = out / "stops" / f"{int(route['ROUTEID'])}.json"
        if path.exists():
            continue
        try:
            rows = everything(get, "getBusRouteSectionList", {"routeId": route["ROUTEID"]})
        except Empty:
            empty.append(route["ROUTEID"])
            continue
        rows.sort(key=lambda row: int(row["BSTOPSEQ"]))
        for row in rows:
            row["LAT"], row["LNG"] = map(str, wgs84(float(row["POSX"]), float(row["POSY"])))
        save(path, rows)
        fresh += 1
    return {"routes": len(routes), "fetched": fresh, "empty": empty}


def service_key(env_file: str | None) -> str:
    raw = os.environ.get("SEOUL_BUS_SERVICE_KEY", "")
    if env_file:
        for line in Path(env_file).read_text(encoding="utf-8").splitlines():
            name, eq, value = line.strip().partition("=")
            if eq and name.strip() == "SEOUL_BUS_SERVICE_KEY":
                raw = value.strip().strip("\"'")
    if not raw:
        raise SystemExit("SEOUL_BUS_SERVICE_KEY 가 없다")
    return urllib.parse.unquote(raw) if "%" in raw else raw


def main() -> None:
    args = argparse.ArgumentParser(description="인천 버스 노선 받기")
    args.add_argument("--env-file")
    args.add_argument("--max-calls", type=int, default=900)
    got = args.parse_args()
    key, calls = service_key(got.env_file), 0

    def get(name: str, asked: dict[str, str]) -> bytes:
        nonlocal calls
        if calls >= got.max_calls:
            raise IncheonError("이번에 부를 수를 다 썼다 — 내일 다시 돌리면 이어 받는다")
        calls += 1
        time.sleep(PAUSE)
        try:
            with urllib.request.urlopen(API + name + "?" + urllib.parse.urlencode({"serviceKey": key, **asked}), timeout=30) as reply:
                return reply.read()
        except urllib.error.HTTPError as error:
            raise IncheonError(f"HTTP {error.code}") from None
        except (OSError, ValueError) as error:   # 오류 글에 주소(키)가 섞일 수 있어 종류만
            raise IncheonError(type(error).__name__) from None

    try:
        done = collect(get, OUT)
    except IncheonError as error:
        raise SystemExit(f"멈춤({calls}번 부름): {error}") from None
    print(json.dumps({**done, "calls": calls}))


if __name__ == "__main__":
    main()
