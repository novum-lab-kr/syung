#!/usr/bin/env python3
"""길찾기 서울 마을버스 시간 보정: 시간표(KTDB GTFS)의 타는 시간을 실제 운행 통계로 → data/bus-maeul-time.json (journey_graph.py 가 읽는다)

    python3 pipeline/build_maeul_ride_time.py <83번 정류장 운행 통계> <84번 차량 운행 통계> [--check]      (--check 는 채점만 하고 파일을 쓰지 않는다)

원본: 서울 교통빅데이터플랫폼 t-data.seoul.go.kr 의 공개 파일 둘(로그인 없이 받음 · 저작자표시) — data_id=83(노선 · 정류장마다 하루의
여행시간 합과 건수) · data_id=84(운행마다 출발 · 최종 정류장과 시각). data/bus.json 도 있어야 한다. 바깥에서 받는 것은 없다.
버스ID · 차량번호는 읽지도 쓰지도 않는다.
1. 83번 정류장을 번호와 자리(60 m)로 탐색 자료의 정류장에 차례대로 잇고, 구간마다 「여행시간 ÷ 건수」(정류장에 서는 시간까지 든 값)를 얻는다
2. 날마다 다른 수준(평일 · 토 · 휴일)을 평일에 맞춘 뒤 구간마다 날들의 가운데 값 — 한 날만 크게 튄 구간(세 날 6,780곳 중 29곳)이 걸러진다
3. 값이 없는 구간(하루 10건 · 합쳐 30건 미만 · 종점 대기가 섞이는 첫 구간 · 앞 정류장이 절반도 안 찍힌 구간)은 a × 시간표 + b 에 그 노선의 배율을 곱한다. 파일에 없는 노선은 배율 없이.
   근거가 약한 노선(UNSURE)은 결과에 쓰지 않는다 — 시간표 그대로 둔다
4. 84번 운행 시간으로 요일 3종 × 시간대 배율(마을버스 공통 — 노선마다 나누면 더 나빴다)
"""
from __future__ import annotations

import csv
import json
import math
import re
import sys
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from statistics import mean, median

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from server.clock import HOLIDAYS  # noqa: E402

OUT = ROOT / "data/bus-maeul-time.json"
MAEUL = "2"            # 83번 「노선유형」
SAME_STOP_M = 60       # 이 안에 있는 서울 정류장 번호는 같은 정류장 후보
MAX_GAP = 3            # 두 자료의 정류장 차례가 이만큼까지 어긋나면 그 사이 시간을 시간표 비율로 나눈다
MIN_COUNT = 10         # 하루에 이만큼은 지나간 구간만
MIN_TOTAL = 30         # 날들을 합쳐 이만큼은 — 하루만 겨우 넘긴 구간은 튄 값을 거를 다른 날이 없다(마포13: 13건에 1,067초)
MIN_BEFORE = 0.5       # 앞 정류장 건수가 이 비율은 되어야 — 앞이 덜 찍히면 여행시간에 찍히지 않은 구간과 종점 대기까지 든다
MIN_CELLS = 5          # 노선의 배율은 구간이 이만큼은 있어야
MIN_HOUR = 100         # 시간대 표본이 이보다 적으면 가장 가까운 시간대 값(밤 0~5시)
UNSURE = {"마포13", "동작05-1", "관악02", "노원13",   # 차례로: 완주 시간의 약 2배로 나옴 · 한 방향만 있음 · 파일에 없음 · 파일에 없음(2026-12-28 사용자 결정)
          "동대문01", "동작19", "성동12", "성북22"}   # 실제 값이 있는 구간이 절반 미만: 0% · 31% · 48% · 48%(2026-12-28 사용자 결정)
MIN_REAL = 0.5         # 노선의 구간 중 실제 값이 이 비율보다 적은데 UNSURE 에 없으면 이름을 알린다
MIN_SHARE = 0.6        # 운행이 노선의 이만큼은 달려야 시간대를 배운다


def rows(path: str):
    """파일은 칸마다 BOM 이 붙어 온다."""
    with open(path, encoding="utf-8", errors="replace", newline="") as file:
        reader = csv.reader((line.replace("\ufeff", "") for line in file), quoting=csv.QUOTE_NONE)
        head = next(reader)
        for row in reader:
            yield dict(zip(head, row))


def day_kind(day: str) -> int:
    """0 평일 · 1 토 · 2 일 · 공휴일 — journey_graph._day_kind 와 같다."""
    date = datetime.strptime(day, "%Y%m%d")
    if date.weekday() == 6 or date.strftime("%Y-%m-%d") in HOLIDAYS:
        return 2
    return 1 if date.weekday() == 5 else 0


def common_order(left: list[str], right: list[set[str]]) -> list[tuple[int, int]]:
    """두 정류장 차례에서 같은 정류장끼리 순서를 지켜 가장 많이 이은 짝."""
    best = [[0] * (len(right) + 1) for _ in range(len(left) + 1)]
    for i in range(len(left) - 1, -1, -1):
        for j in range(len(right) - 1, -1, -1):
            best[i][j] = best[i + 1][j + 1] + 1 if left[i] in right[j] else max(best[i + 1][j], best[i][j + 1])
    i = j = 0
    pairs: list[tuple[int, int]] = []
    while i < len(left) and j < len(right):
        if left[i] in right[j] and best[i][j] == best[i + 1][j + 1] + 1:
            pairs.append((i, j))
            i, j = i + 1, j + 1
        elif best[i + 1][j] >= best[i][j + 1]:
            i += 1
        else:
            j += 1
    return pairs


def align(times: list[int], numbers: list[set[str]], stops: list[tuple[str, float, float]]) -> list[tuple[float, float] | None]:
    """시간표 구간마다 (실제 평균 초, 건수) | None. stops: 83번의 (정류장 번호, 여행시간 합, 건수). 첫 구간은 종점 대기가 섞여 뺀다."""
    cells: list[tuple[float, float] | None] = [None] * (len(times) - 1)
    pairs = common_order([number for number, _sum, _count in stops], numbers)
    for (i, j), (i2, j2) in zip(pairs, pairs[1:]):
        between = stops[i + 1:i2 + 1]
        if any(now[2] and before[2] < MIN_BEFORE * now[2] for before, now in zip(stops[i:i2], between)):
            continue
        if i == 0 or j == 0 or i2 - i > MAX_GAP or j2 - j > MAX_GAP or min(count for *_x, count in between) < MIN_COUNT:
            continue
        seconds, count = sum(total / n for _number, total, n in between), min(n for *_x, n in between)
        planned = times[j2] - times[j]
        for k in range(j, j2):
            cells[k] = (seconds * ((times[k + 1] - times[k]) / planned if planned else 1 / (j2 - j)), count)
    return cells


def line(points: list[tuple[float, float, float]]) -> tuple[float, float]:
    """실제 = a × 시간표 + b(건수를 무게로)."""
    weight = sum(n for *_x, n in points)
    mid_x, mid_y = sum(x * n for x, _y, n in points) / weight, sum(y * n for _x, y, n in points) / weight
    slope = sum(n * (x - mid_x) * (y - mid_y) for x, y, n in points) / sum(n * (x - mid_x) ** 2 for x, _y, n in points)
    return slope, mid_y - slope * mid_x


class Pattern:
    def __init__(self, name: str, times: list[int], days: dict[str, list[tuple[float, float] | None]]) -> None:
        self.name, self.times, self.days = name, times, days
        self.steps = [b - a for a, b in zip(times, times[1:])]


def levels(patterns: list[Pattern], days: list[str]) -> dict[str, float]:
    """날마다 실제 ÷ 시간표 — 모든 날에 값이 있는 구간만 더해 견준다."""
    total = dict.fromkeys(days, 0.0)
    for pattern in patterns:
        for k in range(len(pattern.steps)):
            cells = [pattern.days[day][k] if day in pattern.days else None for day in days]
            if None not in cells:
                for day, cell in zip(days, cells):
                    total[day] += cell[0]   # type: ignore[index]
    return total


def common_line(patterns: list[Pattern], level: dict[str, float], days: list[str], to: float) -> tuple[float, float]:
    return line([(step, cell[0] * to / level[day], cell[1]) for pattern in patterns for day in days if day in pattern.days
                 for step, cell in zip(pattern.steps, pattern.days[day]) if cell])


def ride_steps(pattern: Pattern, level: dict[str, float], days: list[str], to: float, base: tuple[float, float]) -> list[float]:
    """구간마다 타는 초(to 수준의 날): 날들의 가운데 값, 없으면 base 직선 × 그 노선의 배율."""
    seen = [median(values) if (values := [cells[k][0] * to / level[day] for day, cells in pattern.days.items() if day in days and cells[k]]) else None   # type: ignore[index]
            for k in range(len(pattern.steps))]
    plain = [base[0] * step + base[1] for step in pattern.steps]
    known = [k for k, value in enumerate(seen) if value is not None]
    # 구간 배율의 가운데 값 — 합끼리 나누면 회차지에서 쉬는 한 구간(성북05 614초)이 나머지 구간까지 부풀린다
    share = median(seen[k] / plain[k] for k in known) if len(known) >= MIN_CELLS else 1.0   # type: ignore[operator]
    return [value if value is not None else plain[k] * share for k, value in enumerate(seen)]


def hour_table(trips: list[tuple[int, float, float]]) -> list[float]:
    """시간대마다 운행 시간 ÷ 그 구간의 하루 평균(전체가 1 이 되게). 시간대는 운행 한가운데(journey_graph._run_scales 와 같다)."""
    cells: dict[int, list[float]] = defaultdict(lambda: [0.0, 0.0, 0.0])
    for hour, took, usual in trips:
        cell = cells[hour]
        cell[0], cell[1], cell[2] = cell[0] + took, cell[1] + usual, cell[2] + 1
    whole = sum(cell[0] for cell in cells.values()) / sum(cell[1] for cell in cells.values())
    enough = [hour for hour, cell in cells.items() if cell[2] >= MIN_HOUR]
    near = [min(enough, key=lambda other: min((other - hour) % 24, (hour - other) % 24)) for hour in range(24)]
    return [cells[hour][0] / cells[hour][1] / whole for hour in near]


def read_stops(path: str) -> dict[tuple[str, str], list[tuple[str, float, float]]]:
    """(노선 이름, 날) → 순번대로 [(정류장 번호, 여행시간 합, 건수)] — 마을버스만."""
    found: dict[tuple[str, str], list[tuple[int, str, float, float]]] = defaultdict(list)
    for row in rows(path):
        if row["노선유형"] == MAEUL:
            found[row["노선명"], row["기준일"]].append((int(row["노드순번"]), row["정류장번호"], float(row["여행시간"] or 0), float(row["누계건수"] or 0)))
    return {key: [stop[1:] for stop in sorted(stops)] for key, stops in found.items()}


def read_trips(path: str, stops: dict[tuple[str, str], list[tuple[str, float, float]]]) -> dict[str, list[tuple[int, float, float]]]:
    """날 → [(운행 한가운데 시, 걸린 초, 같은 구간의 그날 평균 초)]."""
    found: dict[str, list[tuple[int, float, float]]] = defaultdict(list)
    for row in rows(path):
        mine = stops.get((row["노선명"], row["기준일"]))
        if not mine:
            continue
        first, last = int(row["출발정류장순번"]), int(row["최종정류장순번"])
        if first < 1 or last > len(mine) or last - first < max(MIN_CELLS, MIN_SHARE * (len(mine) - 1)):
            continue
        between = mine[first:last]
        if min(count for *_x, count in between) < MIN_COUNT:
            continue
        try:
            leave, reach = (datetime.strptime(row[key], "%Y%m%d%H%M%S") for key in ("SSTTN_DT", "최종정류장일시"))
        except ValueError:
            continue
        took, usual = (reach - leave).total_seconds(), sum(total / count for _number, total, count in between)
        if 0.4 < took / usual < 2.5:   # 단말기가 켜진 채 쉰 운행(몇 시간짜리)은 뺀다
            found[row["기준일"]].append(((leave + timedelta(seconds=took / 2)).hour, took, usual))
    return found


def load_patterns(stops: dict[tuple[str, str], list[tuple[str, float, float]]]) -> list[Pattern]:
    """data/bus.json 의 서울 마을버스 패턴. 이름만 보지 않고 정류장도 서울인지 본다(인천 영종도 「중구N」 · 경기 마을버스는 아니다)."""
    bus = json.loads((ROOT / "data/bus.json").read_text(encoding="utf-8"))
    grid: dict[tuple[int, int], list[tuple[str, float, float]]] = defaultdict(list)
    for row in json.loads((ROOT / "data/bus/stops.json").read_text(encoding="utf-8"))["stops"]:
        grid[int(row["lat"] * 1000), int(row["lng"] * 1000)].append((str(row.get("arsId") or "").zfill(5), row["lat"], row["lng"]))

    def numbers(stop: int) -> set[str]:
        lat, lng = bus["stops"][stop][1:3]
        cy, cx = int(lat * 1000), int(lng * 1000)
        return {number for dy in (-1, 0, 1) for dx in (-1, 0, 1) for number, y, x in grid.get((cy + dy, cx + dx), ())
                if math.hypot((y - lat) * 111000, (x - lng) * 88000) < SAME_STOP_M}

    names, dates = {name for name, _day in stops}, sorted({day for _name, day in stops})
    districts = {re.sub(r"\d.*", "", name) for name in names}
    out: list[Pattern] = []
    for pattern in bus["patterns"]:
        name, kind = str(bus["routes"][pattern["r"]][0]), bus["routes"][pattern["r"]][1]
        if kind != "maeul" or (name not in names and re.sub(r"\d.*", "", name) not in districts):
            continue
        spots = [numbers(stop) for stop in pattern["s"]]
        if sum(map(bool, spots)) * 2 < len(spots):
            continue
        cells = {day: align(pattern["t"], spots, stops[name, day]) for day in dates if (name, day) in stops}
        for k in range(len(pattern["t"]) - 1):
            if sum(cell[1] for day in cells.values() if (cell := day[k])) < MIN_TOTAL:
                for day in cells.values():
                    day[k] = None
        out.append(Pattern(name, pattern["t"], cells))
    return out


def grade(patterns: list[Pattern], days: list[str]) -> None:
    """그 노선의 그 날을 빼고 배워 10구간 타는 시간을 맞힌다: 날의 수준은 다른 노선에서, 구간 값은 그 노선의 다른 날에서."""
    errors: dict[str, list[tuple[float, float]]] = defaultdict(list)
    fold = {name: i % 5 for i, name in enumerate(sorted({pattern.name for pattern in patterns}))}
    for part in range(5):
        learn = [pattern for pattern in patterns if fold[pattern.name] != part]
        level = levels(learn, days)
        for day in days:
            others = [other for other in days if other != day]
            base = common_line(learn, level, days, level[day])
            points = [(step, cell[0]) for p in learn if day in p.days for step, cell in zip(p.steps, p.days[day]) if cell]
            one = sum(real for _step, real in points) / sum(step for step, _real in points)
            for pattern in patterns:
                if fold[pattern.name] != part or day not in pattern.days:
                    continue
                truth, plain = pattern.days[day], [base[0] * step + base[1] for step in pattern.steps]
                steps = ride_steps(pattern, level, others, level[day], base)
                known = [k for k in range(len(plain)) if any(pattern.days[other][k] for other in others if other in pattern.days)]
                share = sum(steps[k] for k in known) / sum(plain[k] for k in known) if len(known) >= MIN_CELLS else 1.0
                guesses = {"시간표": pattern.steps, "배율 하나": [one * step for step in pattern.steps], "배율 + 정류장": plain,
                           "노선별 배율": [share * step for step in plain], "구간별": steps}
                for start in range(0, len(truth) - 9, 2):
                    window = truth[start:start + 10]
                    if None in window:
                        continue
                    real = sum(cell[0] for cell in window)   # type: ignore[index]
                    for name, guess in guesses.items():
                        errors[name].append((sum(guess[start:start + 10]) - real, real))
    print("10구간 타는 시간 · 배우지 않은 노선 · 날 | 표본", len(errors["시간표"]))
    for name, found in errors.items():
        print(f"  {name}: 평균 오차 {mean(abs(e) for e, _r in found):.1f}초 · 치우침 {mean(e for e, _r in found):+.1f}초 · 비율 가운데 {median(abs(e) / r for e, r in found):.1%}")


def main() -> int:
    files = [arg for arg in sys.argv[1:] if not arg.startswith("--")]
    if len(files) != 2:
        print("쓰는 법: python3 pipeline/build_maeul_ride_time.py <83번 파일> <84번 파일> [--check]", file=sys.stderr)
        return 2
    stops = read_stops(files[0])
    days = sorted({day for _name, day in stops})
    kinds = {kind: [day for day in days if day_kind(day) == kind] for kind in range(3)}
    if not all(kinds.values()):
        print("평일 · 토 · 휴일이 하루씩은 있어야 한다:", days, file=sys.stderr)
        return 1
    patterns, trips = load_patterns(stops), read_trips(files[1], stops)
    names = {pattern.name for pattern in patterns}
    print("날", days, "| 서울 마을버스 패턴", len(patterns), "· 노선", len(names), "| 파일에 없음", sorted(p.name for p in patterns if not p.days),
          "| 탐색 자료에 없음", sorted({name for name, _day in stops} - names))
    print("구간", sum(len(p.steps) for p in patterns), "· 실제 값", sum(any(cells[k] for cells in p.days.values()) for p in patterns for k in range(len(p.steps))))
    seen: dict[str, list[bool]] = defaultdict(list)
    for pattern in patterns:
        seen[pattern.name] += [any(cells[k] for cells in pattern.days.values()) for k in range(len(pattern.steps))]
    print(f"실제 값이 {MIN_REAL:.0%} 미만인데 UNSURE 에 없음", [f"{name} {mean(cells):.0%}" for name, cells in seen.items() if mean(cells) < MIN_REAL and name not in UNSURE])
    grade(patterns, days)
    if "--check" in sys.argv:
        return 0
    level = levels(patterns, days)
    weekday = mean(level[day] for day in kinds[0])
    base = common_line(patterns, level, days, weekday)
    hours = [[round(value * mean(level[day] for day in kinds[kind]) / weekday, 3) for value in hour_table([trip for day in kinds[kind] for trip in trips[day]])]
             for kind in range(3)]
    routes: dict[str, list[dict[str, list[int]]]] = defaultdict(list)
    for pattern in patterns:
        if pattern.name in UNSURE:
            continue
        at, real = 0.0, [0]
        for step in ride_steps(pattern, level, days, weekday, base):
            at += step
            real.append(round(at))
        routes[pattern.name].append({"t": pattern.times, "real": real})
    out = {"source": "서울 교통빅데이터플랫폼(t-data.seoul.go.kr) 정류장 운행 통계 · 차량 운행 통계(저작자표시)", "days": days, "hours": hours, "routes": dict(sorted(routes.items()))}
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print("직선", [round(value, 3) for value in base], "| 요일 수준", {day: round(level[day] / weekday, 3) for day in days}, "| 쓴 파일", OUT.name, OUT.stat().st_size)
    return 0


if __name__ == "__main__":
    sys.exit(main())
