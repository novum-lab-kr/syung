#!/usr/bin/env python3
"""지도의 경기 실시간 버스가 쓰는 노선 자료 → data/bus/gyeonggi/index.json · data/bus/gyeonggi/<노선 id>.json.

자료: 경기도 「경기도_기반정보 관리」(공공데이터포털 15080658 · 이용허락범위 제한 없음) — add_gyeonggi_bus.py --fetch 로 받아 둔 파일.
노선이 많아(약 2,800) 한 파일로 두면 13 MB 라, 목록 하나와 노선마다 한 파일로 나눈다. 화면은 목록의 cells 로 보이는 곳의 노선을 골라
그 노선 파일만 받는다. 서버(server/services/bus.py)는 같은 노선 파일로 '지난 정류소 순번'을 선 위의 자리로 바꾼다 —
경기 위치 API 는 좌표를 주지 않는다.

노선 id: g + 경기 노선 id(숫자 9자리) — 서울 id 도 숫자 9자리라 앞글자로 가른다.
index.json: {schemaVersion, day, cell: [위도 칸, 경도 칸], routes: [{id, name, type, region, start, end, allNight?}], cells: {"y_x": [routes 번호]}}
  칸 번호는 floor(위도 / cell[0]) · floor(경도 / cell[1]). allNight: 첫차~막차가 02~04시에 걸치는 노선.
<노선 id>.json: {schemaVersion, id, name, type, start, end, bbox, path: [경도, 위도, 경도 차, 위도 차, …], stops: [[점 번호, 정류소 id, 이름, (서지 않고 지나는 지점이면 1)]]}
  path 는 0.00001도(약 1 m) 단위 정수 — 첫 점 뒤로는 바로 앞 점과의 차이다(좌표를 그대로 적으면 모두 30 MB, 이렇게 적으면 절반쯤).
  stops 의 n 번째가 원본 순번(STA_ORDER) n — 지나는 지점도 순번을 차지하니 빼지 않는다.

Usage: build_gyeonggi_live_bus.py YYYYMMDD [--source 받아 둔 폴더의 위] [--check]   (--check 는 재기만 하고 쓰지 않는다)
"""
from __future__ import annotations

import argparse
import gzip
import json
import math
import shutil
from collections import Counter, defaultdict
from pathlib import Path

from add_gyeonggi_bus import KIND, PASSING, SOURCE, along, left_out, minutes, parse, read_lines
from build_bus_shapes import simplify

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "bus" / "gyeonggi"
CELL = (0.02, 0.025)   # 약 2.2 km 칸
UNIT = 100_000         # path 정수 하나 = 0.00001도
REST = (2 * 60, 4 * 60)   # 서버가 버스 위치를 쉬는 시간(server/services/bus.py REST_HOURS)
DAY = 24 * 60

Line = list[tuple[int, str, int, float, float]]


def all_night(route: dict[str, str]) -> bool:
    """상행이나 하행의 첫차~막차가 쉬는 시간에 걸치는가. 시각이 비었으면 아니라고 본다."""
    for way in ("UP", "DOWN"):
        first, last = minutes(route.get(f"{way}_FIRST_TIME", "")), minutes(route.get(f"{way}_LAST_TIME", ""))
        if first is None or last is None:
            continue
        if last < first:   # 자정을 넘긴 막차
            last += DAY
        if any(first < REST[1] + shift and last >= REST[0] + shift for shift in (0, DAY)):
            return True
    return False


def cells(line: Line) -> set[tuple[int, int]]:
    """선이 지나는 칸. 점 사이가 칸보다 먼 고속도로도 빠지지 않게 사이를 메워 본다."""
    found: set[tuple[int, int]] = set()
    for a, b in zip(line, line[1:] or line):
        steps = max(1, math.ceil(max(abs(b[4] - a[4]) / CELL[0], abs(b[3] - a[3]) / CELL[1]) * 4))
        for k in range(steps + 1):
            lat, lng = a[4] + (b[4] - a[4]) * k / steps, a[3] + (b[3] - a[3]) * k / steps
            found.add((math.floor(lat / CELL[0]), math.floor(lng / CELL[1])))
    return found


def route_file(route: dict[str, str], line: Line, at: list[int], names: list[str]) -> dict:
    first = line[at[0]]
    path, marks = [(round(first[3] * UNIT), round(first[4] * UNIT))], [0]
    for a, b in zip(at, at[1:]):
        leg = [[point[3], point[4]] for point in line[a:b + 1]]
        path += [(round(leg[i][0] * UNIT), round(leg[i][1] * UNIT)) for i in simplify(leg)[1:]]
        marks.append(len(path) - 1)
    lngs, lats = [p[0] for p in path], [p[1] for p in path]
    return {"schemaVersion": 1, "id": "g" + route["ROUTE_ID"], "name": route["ROUTE_NM"], "type": KIND.get(route["ROUTE_TP"], "branch"),
            "start": route["ST_STA_NM"], "end": route["ED_STA_NM"], "bbox": [v / UNIT for v in (min(lngs), min(lats), max(lngs), max(lats))],
            "path": [*path[0], *(d for a, b in zip(path, path[1:]) for d in (b[0] - a[0], b[1] - a[1]))],
            "stops": [[mark, line[i][1], name] + ([1] if PASSING in name else []) for mark, i, name in zip(marks, at, names)]}


def build(day: str, tables: dict[str, list[dict[str, str]]], lines: dict[str, Line]) -> tuple[dict, list[dict], Counter]:
    """(index.json 내용, 노선 파일들, 뺀 까닭별 노선 수)."""
    station = {row["STATION_ID"]: row["STATION_NM"] for row in tables["station"]}
    order: dict[str, list[tuple[int, str]]] = defaultdict(list)
    for row in tables["routestation"]:
        order[row["ROUTE_ID"]].append((int(row["STA_ORDER"]), row["STATION_ID"]))
    listed: list[dict] = []
    files: list[dict] = []
    crossing: dict[tuple[int, int], list[int]] = defaultdict(list)
    skipped: Counter = Counter()
    for route in sorted(tables["route"], key=lambda row: row["ROUTE_ID"]):
        rid = route["ROUTE_ID"]
        why = left_out(route)
        calls, line = sorted(order[rid]), lines.get(rid)
        if why:
            skipped[why] += 1
            continue
        if not line or len(calls) < 2:
            skipped["선형이나 정류장 없음"] += 1
            continue
        at = along(line, [sid for _, sid in calls])
        if at is None or [n for n, _ in calls] != list(range(1, len(calls) + 1)):   # 위치 API 의 순번으로 찾으니 빠진 번호가 있으면 못 쓴다
            skipped["정류장 차례 어긋남"] += 1
            continue
        made = route_file(route, line, at, [station.get(sid, "") for _, sid in calls])
        entry = {key: made[key] for key in ("id", "name", "type")} | {"region": route["REGION_NAME"], "start": made["start"], "end": made["end"]}
        if all_night(route):
            entry["allNight"] = True
        for cell in cells(line[at[0]:at[-1] + 1]):
            crossing[cell].append(len(listed))
        listed.append(entry)
        files.append(made)
    index = {"schemaVersion": 1, "day": day, "source": "경기도_기반정보 관리(공공데이터포털 15080658)", "cell": list(CELL), "routes": listed,
             "cells": {f"{y}_{x}": numbers for (y, x), numbers in sorted(crossing.items())}}
    return index, files, skipped


def dump(value: dict) -> bytes:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()


def write(index: dict, files: list[dict], out: Path) -> None:
    """옆 폴더에 다 쓴 뒤 바꿔 끼운다 — 없어진 노선의 파일이 남지 않는다."""
    part = out.with_name(out.name + ".part")
    shutil.rmtree(part, ignore_errors=True)
    part.mkdir(parents=True)
    (part / "index.json").write_bytes(dump(index))
    for made in files:
        (part / f"{made['id']}.json").write_bytes(dump(made))
    shutil.rmtree(out, ignore_errors=True)
    part.rename(out)


def main() -> None:
    args = argparse.ArgumentParser(description="지도의 경기 실시간 버스 노선 자료를 만든다")
    args.add_argument("day", help="경기 파일 날짜 YYYYMMDD")
    args.add_argument("--source", type=Path, default=SOURCE, help="받아 둔 자료 폴더(기본 data/gbis)")
    args.add_argument("--check", action="store_true", help="재기만 하고 쓰지 않는다")
    got = args.parse_args()
    folder = got.source / got.day
    tables = {name: parse((folder / f"{name}.txt").read_text(encoding="utf-8")) for name in ("route", "routestation", "station")}
    lines = read_lines(folder / "routeline.txt", {row["ROUTE_ID"] for row in tables["route"] if not left_out(row)})
    index, files, skipped = build(got.day, tables, lines)
    raw, packed = dump(index), sorted(len(gzip.compress(dump(made))) for made in files)
    print("노선", len(files), "· 뺀 노선", dict(skipped), "· 밤새 다니는 노선", sum("allNight" in entry for entry in index["routes"]))
    print("목록 KB", len(raw) // 1024, "gzip", len(gzip.compress(raw)) // 1024, "· 칸", len(index["cells"]), "칸당 노선 최대", max(map(len, index["cells"].values())))
    print("노선 파일 gzip B 중앙", packed[len(packed) // 2], "최대", packed[-1], "· 합 raw MB", round(sum(len(dump(made)) for made in files) / 1e6, 1))
    if not got.check:
        write(index, files, OUT)


if __name__ == "__main__":
    main()
