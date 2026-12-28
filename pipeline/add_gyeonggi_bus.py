#!/usr/bin/env python3
"""KTDB GTFS(2025-03)에 없거나 크게 달라진 경기 버스 노선을 길찾기 자료 끝에 덧붙인다 → data/bus.json · data/bus-shapes.json.

자료: 경기도 「경기도_기반정보 관리」(공공데이터포털 15080658 · 이용허락범위 제한 없음)의 내려받기 파일 —
노선(route) · 노선별 정류장(routestation) · 노선 선형(routeline) · 정류장(station). 날마다 새 파일이 나온다.
경기버스정보 누리집(gbis.go.kr)의 엑셀은 약관이 상업적 이용 · 수정 배포를 막아 쓰지 않는다.

KTDB 의 경기 노선 · 정류장 id 는 이 자료의 id 앞에 BR_TAGO_GGB · BS_TAGO_GGB 를 붙인 것이라 id 로 맞춘다.
- 정류장 차례가 SAME(0.9) 이상 같은 노선은 KTDB 그대로 둔다. 서울 · 인천 노선으로 이미 있는 것도 그대로 둔다.
- 없는 노선은 더하고, 달라진 노선은 새 패턴을 더한 뒤 옛 패턴의 운행("d")만 비운다. 정류장 · 노선 · 패턴 번호는
  밀리지 않는다(bus-stop-fix.json · bus-shapes.json 이 번호로 찾는다).
- 똑버스(부르면 오는 버스) · 예약 · 출퇴근 · 통학 전용과 시외 · 공항버스, 배차간격이나 첫차 · 막차가 빈 노선은 넣지 않는다.

운행표: KTDB 가 경기 노선에 쓴 규칙 그대로 — 상행 · 하행을 한 바퀴로 잇고 상행 첫차부터 막차까지 (최소 + 최대 배차) / 2 분마다
(두 자료에 다 있는 546 노선에서 KTDB 평균 배차 ÷ 이 값의 중앙 1.00 · 첫차 차이 중앙 0분 · 2026-12-28).
정류장 사이 시간(이 자료에 없다): ① 같은 두 정류장을 잇는 KTDB 버스의 시간 ② 앞뒤 가까운 정류장을 함께 지나는 KTDB 버스의 시간을
도로 거리로 나눔 ③ 노선 선형의 도로 거리 × 그 동네 KTDB 버스 빠르기.

Usage: add_gyeonggi_bus.py --fetch YYYYMMDD   (data/gbis/YYYYMMDD/ 에 받기만)
       add_gyeonggi_bus.py YYYYMMDD [--check] (받아 둔 파일로 만들기 · --check 는 구간 시간 오차도 재고 쓰지 않는다)
넣은 노선마다 구간 시간의 근거 수(바로 · 앞뒤 · 거리 = 어림)는 data/gbis/YYYYMMDD/added.json 에 남는다.
"""

from __future__ import annotations

import argparse
import bisect
import hashlib
import json
import re
import shutil
import statistics
import sys
import urllib.request
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_bus_data  # noqa: E402
from build_bus_shapes import encode, metres, simplify  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SHAPES = ROOT / "data" / "bus-shapes.json"
SOURCE = ROOT / "data" / "gbis"
IDS = ROOT / "data" / "bus-gbis.json"   # {"bus": 짝 bus.json 의 sha256, "patterns": {패턴 번호: [GBIS 노선 id, 자리마다 [정류장 id, 원본 STA_ORDER] 또는 null]}}
URL = "http://openapi.gbis.go.kr/ws/download?{table}{day}.txt"   # https 는 열려 있지 않다
TABLES = ("route", "routestation", "routeline", "station")
ROUTE_ID, STOP_ID = "BR_TAGO_GGB", "BS_TAGO_GGB"
SAME = 0.9            # 정류장 차례가 이만큼 같으면 KTDB 노선을 그대로 둔다
RENUMBERED = 0.5      # 지금 자료에 없는 id 의 같은 이름 KTDB 노선과 이만큼 겹치면 그 노선이 바뀐 것으로 본다
TWIN_NAME_M, TWIN_M = 120, 25   # 같은 곳으로 보는 정류장: 이름이 같고 120 m 안(KTDB 좌표가 100 m 로 반올림된 곳이 있다) · 이름이 달라도 25 m 안
TRUST = (0.5, 2.0)    # KTDB 시간 ÷ 거리로 어림한 시간이 이 밖이면 근거로 쓰지 않는다(13 km 를 319분에 가는 노선 · 돌아가는 다른 길이 섞여 있다)
ODD = 3               # 빠르기를 배울 때 같은 거리의 가운데 값보다 이 배수 넘게 다른 시간은 뺀다(KTDB 에 7 km 를 두 시간에 가는 구간이 있다)
PASSING = "미정차"
WINDOW = 4            # ②에서 앞뒤로 살피는 정류장 수
KIND = {"11": "express", "14": "express", "21": "express", "12": "trunk", "22": "trunk", "30": "maeul"}   # 나머지(일반 · 농어촌)는 branch
CELL = (0.009, 0.0113)   # 빠르기를 모으는 약 1 km 칸(위도 · 경도)
CELL_MIN = 8          # 둘레 칸에 표본이 이보다 적으면 전체 빠르기를 쓴다


def parse(text: str) -> list[dict[str, str]]:
    """'^' 로 줄, '|' 로 칸을 나눈 표(첫 줄이 칸 이름)."""
    rows = [row for row in text.lstrip("\ufeff").strip("^\r\n").split("^") if row]
    head = rows[0].strip("|").split("|")
    return [dict(zip(head, row.split("|"))) for row in rows[1:]]


def fetch(day: str) -> None:
    folder = SOURCE / day
    folder.mkdir(parents=True, exist_ok=True)
    for table in TABLES:
        part = folder / f"{table}.part"
        with urllib.request.urlopen(URL.format(table=table, day=day), timeout=120) as got, part.open("wb") as out:
            shutil.copyfileobj(got, out)
        with part.open("rb") as file:
            head = file.read(64)
        if b"_ID|" not in head:   # 파일이 없는 날짜도 200 에 0 바이트로 온다
            part.unlink()
            raise SystemExit(f"{table}{day}: 자료가 아니다(그 날짜 파일이 없을 수 있다)")
        part.rename(folder / f"{table}.txt")
        print(table, (folder / f"{table}.txt").stat().st_size)


def left_out(route: dict[str, str]) -> str | None:
    """길찾기에 넣지 않는 까닭 — 넣을 노선이면 None."""
    name, kind = route["ROUTE_NM"], route["ROUTE_TP"]
    if kind == "50" or re.search(r"똑버스|콜버스|DRT", name + " " + route.get("COMPANY_NM", "")):   # 불러야 오는 버스
        return "똑버스 · 콜버스"
    if "예약" in name or re.match(r"P\d", name):
        return "예약"
    if re.search(r"출근|퇴근", name):
        return "출퇴근"
    if re.search(r"통학|학통|학생|등교|하교", name):
        return "통학"
    if kind in ("41", "42", "43", "51", "52", "53"):
        return "시외 · 공항"
    return None


def minutes(clock: str) -> int | None:
    found = re.fullmatch(r"(\d{1,2}):(\d{2})", clock.strip())
    return int(found[1]) * 60 + int(found[2]) if found else None


def departures(route: dict[str, str]) -> list[int] | None:
    """기점을 떠나는 때(초) — 첫차 · 막차나 배차간격이 비었으면 None(지어 넣지 않는다)."""
    first, last = minutes(route["UP_FIRST_TIME"]), minutes(route["UP_LAST_TIME"])
    low, high = int(route["PEEK_ALLOC"] or 0), int(route["NPEEK_ALLOC"] or 0)
    if first is None or last is None or low <= 0 or high <= 0:
        return None
    if last < first:   # 자정을 넘긴 막차
        last += 24 * 60
    return list(range(first * 60, last * 60 + 1, (low + high) * 30))


def likeness(stops: list[str], runs: list[list[str]]) -> float:
    """KTDB 패턴들과 정류장 차례가 얼마나 같은가(0~1). KTDB 가 상행 · 하행을 나눠 둔 노선은 이어 붙여서도 본다."""
    tries = runs + [a + b for a in runs for b in runs if a is not b]
    return max((SequenceMatcher(None, stops, run, autojunk=False).ratio() for run in tries), default=0.0)


def spots(run: list[str], calls: list[tuple[int, str]]) -> list[list | None]:
    """KTDB 패턴의 자리마다 경기 노선의 [정류장 id, STA_ORDER] — 어느 자리인지 확실하지 않으면 None.
    노선이 두 번 지나는 정류장은 바로 앞이나 뒤 정류장까지 이어 맞고, 그 이어진 둘이 한 번만 나올 때만 적는다."""
    ids = [STOP_ID + sid for _, sid in calls]
    once, pairs = Counter(ids), Counter(zip(ids, ids[1:]))
    out: list[list | None] = [None] * len(run)
    for a, b, size in SequenceMatcher(None, run, ids, autojunk=False).get_matching_blocks():
        for k in range(size):
            before = k > 0 and pairs[ids[b + k - 1], ids[b + k]] == 1
            after = k + 1 < size and pairs[ids[b + k], ids[b + k + 1]] == 1
            if once[ids[b + k]] == 1 or before or after:
                out[a + k] = [calls[b + k][1], calls[b + k][0]]
    return out


def plain(name: str) -> str:
    return re.sub(r"\(.*?\)|[\s.·,]", "", name)


class Twins:
    """경기 정류장 → 같은 곳인 bus.json 정류장 번호들(서울 · 인천 자료가 따로 적은 같은 정류장까지)."""

    def __init__(self, stops: list[list]) -> None:
        self.stops, self.cells, self.seen = stops, defaultdict(list), {}
        for i, (_, lat, lng) in enumerate(stops):
            self.cells[int(lat / 0.0027), int(lng / 0.0034)].append(i)

    def of(self, name: str, lat: float, lng: float) -> frozenset[int]:
        key = (name, lat, lng)
        if key not in self.seen:
            cy, cx, same = int(lat / 0.0027), int(lng / 0.0034), []
            for y in (cy - 1, cy, cy + 1):
                for x in (cx - 1, cx, cx + 1):
                    for i in self.cells.get((y, x), ()):
                        far = metres((lng, lat), (self.stops[i][2], self.stops[i][1]))
                        if far <= TWIN_M or far <= TWIN_NAME_M and plain(self.stops[i][0]) == plain(name):
                            same.append(i)
            self.seen[key] = frozenset(same)
        return self.seen[key]


class Pace:
    """정류장 사이 시간 — 모두 KTDB 시간표에서 나온다."""

    def __init__(self, patterns: list[dict]) -> None:
        self.patterns = patterns
        self.at: dict[int, list[tuple[int, int]]] = defaultdict(list)   # 정류장 → [(패턴, 자리)]
        for pi, p in enumerate(patterns):
            for k, stop in enumerate(p["s"]):
                self.at[stop].append((pi, k))
        self.curve: list[tuple[float, float]] = []
        self.cells: dict[tuple[int, int], list[tuple[float, float, int]]] = defaultdict(list)
        self.whole = 1.0

    def learn(self, hops: list[tuple[float, float, float, float, int]]) -> None:
        """hops = [(도로 거리 m, 시간 s, 위도, 경도, 노선)] — 두 자료에 다 있는 노선에서."""
        ordered = sorted(hops)
        size = max(1, len(ordered) // 40)
        groups = []
        for i in range(0, len(ordered), size):
            group = ordered[i:i + size]
            middle = statistics.median(h[1] / h[0] for h in group)
            groups.append([h for h in group if middle / ODD <= h[1] / h[0] <= middle * ODD])
        hops = [h for group in groups for h in group]
        for group in groups:   # 거리 차례로 같은 수씩 묶은 평균. 멀수록 빨라지지는 않게(늘기만) 한다
            far, took = statistics.fmean(h[0] for h in group), statistics.fmean(h[1] for h in group)
            if not self.curve or far > self.curve[-1][0]:
                self.curve.append((far, max(took, self.curve[-1][1] if self.curve else 0)))
        for far, took, lat, lng, route in hops:
            self.cells[int(lat / CELL[0]), int(lng / CELL[1])].append((took, self.usual(far), route))
        self.whole = sum(h[1] for h in hops) / sum(self.usual(h[0]) for h in hops)

    def usual(self, far: float) -> float:
        """도로 거리 → 보통 걸리는 시간."""
        xs = [x for x, _ in self.curve]
        i = bisect.bisect_left(xs, far)
        if i == 0:
            return self.curve[0][1] * max(0.4, far / self.curve[0][0])
        if i == len(xs):
            return self.curve[-1][1] * far / self.curve[-1][0]
        (ax, ay), (bx, by) = self.curve[i - 1], self.curve[i]
        return ay + (by - ay) * (far - ax) / (bx - ax)

    def by_distance(self, far: float, lat: float, lng: float, skip: int = -1) -> float:
        cy, cx = int(lat / CELL[0]), int(lng / CELL[1])
        near = [h for y in (cy - 1, cy, cy + 1) for x in (cx - 1, cx, cx + 1) for h in self.cells.get((y, x), ()) if h[2] != skip]
        rate = sum(h[0] for h in near) / sum(h[1] for h in near) if len(near) >= CELL_MIN else self.whole
        return self.usual(far) * rate

    def between(self, a: frozenset[int], b: frozenset[int], most: int, skip: int = -1) -> float | None:
        """정류장 a 다음 most 자리 안에 b 를 지나는 KTDB 버스가 걸리는 시간(중앙값)."""
        later: dict[int, list[int]] = defaultdict(list)
        for stop in b:
            for pi, k in self.at.get(stop, ()):
                later[pi].append(k)
        took = []
        for stop in a:
            for pi, k in self.at.get(stop, ()):
                p = self.patterns[pi]
                if p["r"] != skip:
                    ends = [j for j in later.get(pi, ()) if k < j <= k + most]
                    if ends:
                        took.append(p["t"][min(ends)] - p["t"][k])
        return statistics.median(took) if took else None

    def times(self, twins: list[frozenset[int]], far: list[float], at: list[tuple[float, float]],
              skip: int = -1) -> tuple[list[int], Counter]:
        """첫 정류장부터 걸리는 시간들과 구간 근거 수(바로 · 앞뒤 · 거리). far = 정류장마다 쌓인 도로 거리."""
        guess = [self.by_distance(max(0.0, b - a), *spot, skip) for a, b, spot in zip(far, far[1:], at)]
        hops: list[float | None] = [self.between(a, b, 1, skip) for a, b in zip(twins, twins[1:])]
        hops = [took if took is not None and TRUST[0] <= took / usual <= TRUST[1] else None for took, usual in zip(hops, guess)]
        how = Counter({"바로": sum(h is not None for h in hops)})
        for k, known in enumerate(list(hops)):
            if known is not None:
                continue
            spans = sorted((hi - lo, lo, hi) for lo in range(max(0, k - WINDOW + 1), k + 1)
                           for hi in range(k + 1, min(len(twins), k + WINDOW + 1)) if hi - lo > 1 or lo == k)
            for _, lo, hi in spans:
                took = self.between(twins[lo], twins[hi], 2 * WINDOW, skip)
                total = sum(guess[lo:hi])
                if took is not None and TRUST[0] <= took / total <= TRUST[1]:
                    hops[k] = took * guess[k] / total
                    how["앞뒤"] += 1
                    break
            else:
                hops[k] = guess[k]
                how["거리"] += 1
        out, now = [0], 0.0
        for hop in hops:
            now += hop or 0
            out.append(round(now))
        return out, how


def read_lines(path: Path, wanted: set[str]) -> dict[str, list[tuple[int, str, int, float, float]]]:
    """노선 id → [(차례, 정류장 id 또는 '', 쌓인 거리 m, 경도, 위도)] — 150 MB 라 필요한 노선만 남긴다."""
    lines: dict[str, list[tuple[int, str, int, float, float]]] = defaultdict(list)
    for row in path.read_text(encoding="utf-8").split("^")[1:]:
        cells = row.split("|")
        if cells[0] in wanted:
            _, seq, kind, place, _, total, lng, lat = cells[:8]
            lines[cells[0]].append((int(seq), place if kind == "1" else "", int(total), float(lng), float(lat)))
    for line in lines.values():
        line.sort()
    return lines


def along(line: list[tuple[int, str, int, float, float]], stops: list[str]) -> list[int] | None:
    """선형에서 정류장마다의 자리 — 정류장 차례가 어긋나거나 거리가 거꾸로 가면 None."""
    at = [i for i, point in enumerate(line) if point[1]]
    if [line[i][1] for i in at] != stops or any(line[a][2] > line[b][2] for a, b in zip(at, at[1:])):
        return None
    return at


def shape(line: list[tuple[int, str, int, float, float]], at: list[int]) -> list:
    """bus-shapes.json 한 칸: [선(polyline6), 정류장마다의 점 번호]."""
    points, marks = [[line[at[0]][3], line[at[0]][4]]], [0]
    for a, b in zip(at, at[1:]):
        leg = [[point[3], point[4]] for point in line[a:b + 1]]
        points += [leg[i] for i in simplify(leg)[1:]]
        marks.append(len(points) - 1)
    return [encode(points), marks]


def add(base: dict, stop_ids: list[str], route_ids: list[str], tables: dict[str, list[dict[str, str]]],
        lines: dict[str, list[tuple[int, str, int, float, float]]], check: bool = False) -> tuple[dict[int, list], dict]:
    """base(bus.json 내용)에 덧붙이고 (새 패턴 번호 → 도로 모양, 보고)를 준다. check 면 구간 시간 오차도 잰다."""
    stops, routes, patterns = base["stops"], base["routes"], base["patterns"]
    index = {sid: i for i, sid in enumerate(stop_ids)}
    station = {row["STATION_ID"]: row for row in tables["station"] if row["X"] and row["Y"]}
    order: dict[str, list[tuple[int, str]]] = defaultdict(list)
    for row in tables["routestation"]:
        order[row["ROUTE_ID"]].append((int(row["STA_ORDER"]), row["STATION_ID"]))
    # 서지 않고 지나는 지점(IC · 교차로)도 정류장처럼 들어 있다 — 타고 내리는 곳이 아니라 길 모양의 점으로만 쓴다
    passing = {sid for sid, row in station.items() if PASSING in row["STATION_NM"]}
    numbered = {rid: [(n, sid) for n, sid in sorted(rows) if sid not in passing] for rid, rows in order.items()}
    calls = {rid: [sid for _, sid in rows] for rid, rows in numbered.items()}
    lines = {rid: [(k, "" if place in passing else place, far, lng, lat) for k, place, far, lng, lat in line] for rid, line in lines.items()}

    old: dict[str, list[int]] = defaultdict(list)     # KTDB 노선 id(꼬리 _U · _D 는 뗀다) → 패턴 번호
    named: dict[str, set[str]] = defaultdict(set)     # 노선 이름 → KTDB 노선 id
    for pi, p in enumerate(patterns):
        rid = re.sub(r"_[UD]$", "", route_ids[p["r"]])
        old[rid].append(pi)
        named[routes[p["r"]][0].strip()].add(rid)
    now = {ROUTE_ID + row["ROUTE_ID"] for row in tables["route"]}

    twins = Twins([list(s) for s in stops])
    pace = Pace(list(patterns))

    def spot(sid: str) -> tuple[float, float]:
        return float(station[sid]["Y"]), float(station[sid]["X"])

    def same_place(sid: str) -> frozenset[int]:
        own = index.get(STOP_ID + sid)
        near = twins.of(station[sid]["STATION_NM"], *spot(sid))
        return near | {own} if own is not None and own < len(twins.stops) else near

    # 두 자료에 다 있는 노선으로 거리 → 시간을 배운다
    lessons: list[tuple[float, float, float, float, int]] = []
    samples: list[tuple[str, int, list[tuple[int, int]]]] = []
    for row in tables["route"]:
        rid, line = row["ROUTE_ID"], lines.get(row["ROUTE_ID"])
        at = along(line, calls.get(rid, [])) if line else None
        if line is None or at is None:
            continue
        far = {STOP_ID + sid: [] for sid in calls[rid]}
        for k, sid in enumerate(calls[rid]):
            far[STOP_ID + sid].append(k)
        for pi in old.get(ROUTE_ID + rid, ()):
            p, k0, pairs = patterns[pi], -1, []
            for k, (a, b) in enumerate(zip(p["s"], p["s"][1:])):
                for n in far.get(stop_ids[a], ()):
                    if n > k0 and n + 1 < len(at) and STOP_ID + calls[rid][n + 1] == stop_ids[b]:
                        lessons.append((line[at[n + 1]][2] - line[at[n]][2], p["t"][k + 1] - p["t"][k],
                                        line[at[n]][4], line[at[n]][3], p["r"]))
                        pairs.append((n, k))
                        k0 = n
                        break
            if len(pairs) >= 0.8 * (len(p["s"]) - 1):
                samples.append((rid, pi, pairs))
    pace.learn([h for h in lessons if h[0] > 0])

    report: dict = {"처리": Counter(), "시군": defaultdict(Counter), "근거": Counter(), "표본": [], "넣은 노선": [], "번호": {}}
    for rid, pi, pairs in samples if check else ():
        if not all(sid in station for sid in calls[rid]):
            continue
        p, line = patterns[pi], lines[rid]
        guess, how = pace.times([same_place(sid) for sid in calls[rid]], [line[i][2] for i in along(line, calls[rid]) or []],
                                [spot(sid) for sid in calls[rid]], skip=p["r"])
        for (n, k), (n2, k2) in zip(pairs[::10], pairs[9::10]):   # 이어진 정류장 10구간씩
            if n2 - n == k2 - k == 9:
                report["표본"].append((guess[n2 + 1] - guess[n], p["t"][k2 + 1] - p["t"][k]))

    shapes: dict[int, list] = {}
    dropped: set[int] = set()
    for row in tables["route"]:
        rid, name = row["ROUTE_ID"], row["ROUTE_NM"].strip()
        seq = calls.get(rid, [])
        town = station.get(seq[0], {}).get("REGION_NAME", "") if seq else ""
        why = left_out(row)
        if why:
            report["처리"]["안 넣음 · " + why] += 1
            continue
        mine = old.get(ROUTE_ID + rid, [])
        ids = [STOP_ID + sid for sid in seq]
        alike = likeness(ids, [[stop_ids[s] for s in patterns[pi]["s"]] for pi in mine])
        gone: list[int] = mine
        known = all(sid in station for sid in seq) and len(seq) >= 2
        if alike < SAME and known:   # id 가 달라도 같은 이름으로 같은 곳들을 지나는 노선이 있나
            places = [same_place(sid) for sid in seq]
            anywhere = frozenset().union(*places)
            for other in named.get(name, ()):
                if other == ROUTE_ID + rid or other in now:   # 지금도 있는 경기 노선은 제 id 로 맞춘다
                    continue
                theirs = {s for pi in old[other] for s in patterns[pi]["s"]}
                share = min(sum(1 for place in places if place & theirs) / len(places), len(theirs & anywhere) / len(theirs))
                if share >= (SAME if other.startswith(ROUTE_ID) else RENUMBERED):   # 서울 · 인천 노선은 그쪽 자료를 지킨다
                    alike = max(alike, SAME)
                elif share >= RENUMBERED:
                    gone = gone + old[other]
        before = "같음" if alike >= SAME else "달라짐" if gone else "없음"
        tally = report["시군"][town or "모름"]
        tally["지금"] += 1
        tally["전 " + before] += 1
        if before == "같음":
            continue
        line, starts = lines.get(rid), departures(row)
        at = along(line, seq) if line and known else None
        if starts is None or line is None or at is None:
            report["처리"][f"{before} · 못 넣음 · " + ("배차 · 첫막차 빔" if starts is None else "정류장 · 선형 어긋남")] += 1
            tally["못 넣음"] += 1
            continue
        t, how = pace.times([same_place(sid) for sid in seq], [line[i][2] for i in at], [spot(sid) for sid in seq])
        for sid in seq:
            if STOP_ID + sid not in index:
                index[STOP_ID + sid] = len(stops)
                lat, lng = spot(sid)
                stops.append([station[sid]["STATION_NM"].strip(), round(lat, 6), round(lng, 6)])
        dropped.update(gone)
        shapes[len(patterns)] = shape(line, at)
        report["번호"][len(patterns)] = [rid, [[sid, n] for n, sid in numbered[rid]]]
        patterns.append({"r": len(routes), "s": [index[STOP_ID + sid] for sid in seq], "t": t, "d": [[s, 1] for s in starts]})
        routes.append([name, KIND.get(row["ROUTE_TP"], "branch")])
        report["처리"][before + " · 넣음"] += 1
        report["근거"] += how
        report["넣은 노선"].append({"id": rid, "name": name, "town": town, "before": before, "trips": len(starts), "seconds": t[-1],
                               "hops": dict(how)})   # hops: 구간 시간의 근거 — "거리"가 어림한 구간 수
        tally["넣음"] += 1
    for pi in dropped:
        patterns[pi]["d"] = []
    report["운행 비운 옛 패턴"] = len(dropped)
    for rid, mine in old.items():
        for pi in mine if rid.startswith(ROUTE_ID) and rid in now else ():
            if pi not in dropped:
                found = spots([stop_ids[s] for s in patterns[pi]["s"]], numbered.get(rid[len(ROUTE_ID):], []))
                if any(found):
                    report["번호"][pi] = [rid[len(ROUTE_ID):], found]
    report["지금 경기 자료에 없는 KTDB 노선"] = len({r for r in old if r.startswith(ROUTE_ID)} - now)
    base["walk"] = build_bus_data.walk_links(stops)
    return shapes, report


def show(report: dict) -> None:
    pairs = [(g, t) for g, t in report["표본"] if t > 0]
    if pairs:
        off = sorted(abs(g - t) for g, t in pairs)
        rel = sorted(abs(g - t) / t for g, t in pairs)
        print(f"구간 시간 시험(제 시간표를 빼고 맞힘 · 10구간씩 {len(pairs)}): 중앙 {off[len(off) // 2] / 60:.1f}분 {rel[len(rel) // 2]:.1%}"
              f" · 90% 안 {off[int(len(off) * .9)] / 60:.1f}분 {rel[int(len(rel) * .9)]:.1%}"
              f" · 치우침(중앙) {statistics.median(g / t for g, t in pairs) - 1:+.1%}")
    for key in ("처리", "근거"):
        print(key, dict(sorted(report[key].items())))
    print("운행 비운 옛 패턴", report["운행 비운 옛 패턴"], "· 지금 경기 자료에 없는 KTDB 노선(그대로 둠)", report["지금 경기 자료에 없는 KTDB 노선"])
    print("\n| 시군(기점) | 지금 노선 | 전 같음 | 전 달라짐 | 전 없음 | 넣음 | 후에도 빠짐 |\n|---|---|---|---|---|---|---|")
    total: Counter = Counter()
    for town, c in [*sorted(report["시군"].items(), key=lambda item: -item[1]["지금"]), ("합계", total)]:
        print("|", town, "|", " | ".join(str(c[k]) for k in ("지금", "전 같음", "전 달라짐", "전 없음", "넣음", "못 넣음")), "|")
        if c is not total:
            total.update(c)


def write(base: dict, roads: dict[str, list], numbers: dict[int, list]) -> None:
    def put(path: Path, body: object) -> str:
        data = json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode()
        part = path.with_suffix(".part")
        part.write_bytes(data)
        part.replace(path)
        return hashlib.sha256(data).hexdigest()

    pair = put(build_bus_data.OUT, base)
    put(SHAPES, roads)
    put(IDS, {"bus": pair, "patterns": dict(sorted(numbers.items()))})   # 패턴 번호는 이 bus.json 에서만 맞다


def main() -> None:
    args = argparse.ArgumentParser(description="경기 버스 노선을 길찾기 자료에 덧붙인다")
    args.add_argument("day", help="경기 파일 날짜 YYYYMMDD")
    args.add_argument("--fetch", action="store_true", help="파일만 받는다")
    args.add_argument("--check", action="store_true", help="재기만 하고 쓰지 않는다")
    got = args.parse_args()
    if not re.fullmatch(r"\d{8}", got.day):
        raise SystemExit("날짜는 YYYYMMDD")
    if got.fetch:
        fetch(got.day)
        return
    folder = SOURCE / got.day
    tables = {name: parse((folder / f"{name}.txt").read_text(encoding="utf-8")) for name in TABLES if name != "routeline"}
    lines = read_lines(folder / "routeline.txt", {row["ROUTE_ID"] for row in tables["route"]})
    base, stop_ids, route_ids = build_bus_data.build()
    count = len(base["patterns"])
    shapes, report = add(base, stop_ids, route_ids, tables, lines, got.check)
    show(report)
    if got.check:
        return
    roads = json.loads(SHAPES.read_text(encoding="utf-8")) if SHAPES.exists() else {}
    roads = {k: v for k, v in roads.items() if int(k) < count} | {str(k): v for k, v in shapes.items()}   # 다시 돌려도 같은 결과
    write(base, roads, report["번호"])
    (folder / "added.json").write_text(json.dumps(report["넣은 노선"], ensure_ascii=False, indent=0), encoding="utf-8")
    print(json.dumps({"stops": len(base["stops"]), "routes": len(base["routes"]), "patterns": len(base["patterns"])}))


if __name__ == "__main__":
    main()
