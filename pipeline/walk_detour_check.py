#!/usr/bin/env python3
"""걷기 우회 점검: 역 출구 ↔ 근처 버스 정류장(· 장소 목록) 걷기 거리가 직선보다 크게 긴 곳을 찾는다.

OSM 걷기 자료에서 끊긴 길(막다른 산길 · 안 이어진 보도 · 덜 그린 역 앞)을 찾는 자동 점검이다(2026-12-02 「아차산 입구」 뒤 · 계획서
plans/task/20261202-syung-be-버그-조사-아차산-입구까지-걷기-길-1570m-12분-이-서울동의초등학교.md 「범위 넓힘」 2).
같은 곳을 두 번 잰다:
  before — 끝점을 OSRM 에 그대로(가장 가까운 길 하나에 붙음 · 2026-12-02 전 셈)
  after  — 서버 걷기 셈(server/services/journey_graph.py _snaps · _tables — 가까운 길 후보 가운데 가장 빠른 것)
after 에도 남는 곳이 자료(끊긴 길)를 메워야 할 후보다(server/osrm-foot-extra.osm).

OSRM 에 묻기만 한다(쓰기 없음) — OSRM_URL(기본 http://127.0.0.1:5000)이 닿는 곳, 곧 운영 서버의 릴리스 폴더에서 돌린다:
  python3 pipeline/walk_detour_check.py --out /tmp/walk-detour.json                  # 전체(역 출구마다 300 m 안 정류장)
  python3 pipeline/walk_detour_check.py --near 37.5544,127.0971 --radius 2000 --out x.json   # 한 동네만
  python3 pipeline/walk_detour_check.py --places places.json --out x.json            # 장소 목록([{name, lat, lng}]) ↔ 1 km 안 역 출구
결과: JSON {"rows": [...], "summary": {...}} — 비율(걷기 m ÷ 직선 m)이 큰 차례. 화면에는 위 몇 줄만 찍는다.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from server.services import journey_graph as graph  # noqa: E402 — 레포 뿌리를 경로에 넣은 뒤

STOP_RADIUS_M = 300      # 역 출구에서 이 안의 정류장
PLACE_RADIUS_M = 1000    # 장소에서 이 안의 역 출구
MIN_STRAIGHT_M = 40      # 이보다 가까운 짝은 비율이 커도 뜻이 없다(출구 바로 앞 정류장)
RATIO = 2.0              # 걷기 ÷ 직선이 이 이상이고
EXTRA_M = 150            # 직선보다 이만큼 넘게 길면 「우회」


def walks(point: tuple[float, float], targets: list[tuple[float, float]], fixed: bool) -> list[float | None]:
    """point → targets 걷기 m(못 가면 None). fixed 면 point 를 그대로(before), 아니면 서버 셈의 후보 고르기(after)."""
    ends = [(point[0], point[1], 0.0)] if fixed else (graph._snaps(point) or [(point[0], point[1], 0.0)])
    rows = graph._tables(ends, targets, reverse=False)
    out: list[float | None] = []
    for i in range(len(targets)):
        ok = [(secs[i], metres[i], end[2]) for end, (secs, metres) in zip(ends, rows) if secs[i] is not None]
        best = min(ok, key=lambda row: float(row[0] or 0) + row[2] / graph.WALK_SPEED) if ok else None
        out.append(None if best is None or best[1] is None else float(best[1]) + best[2])
    return out


def pairs_exit_stop(near: tuple[float, float] | None, radius: float) -> list[tuple[str, tuple[float, float], list[tuple[str, tuple[float, float]]]]]:
    """[(출구 이름, 출구 점, [(정류장 이름, 정류장 점)])] — 출구마다 STOP_RADIUS_M 안 정류장."""
    out: list[tuple[str, tuple[float, float], list[tuple[str, tuple[float, float]]]]] = []
    for sid, station in graph.STATIONS.items():
        for lat, lng, ref in graph._points(sid):
            if near and graph._meters(near, (lat, lng)) > radius:
                continue
            stops = [(str(graph.BSTOPS[i][0]), (graph.BSTOPS[i][1], graph.BSTOPS[i][2]))
                     for metres, i in graph._stops_near((lat, lng), STOP_RADIUS_M) if metres >= MIN_STRAIGHT_M]
            if stops:
                out.append((f"{station['name']} {ref}번 출구" if ref else f"{station['name']}역", (lat, lng), stops))
    return out


def pairs_place_exit(places: list[dict[str, Any]]) -> list[tuple[str, tuple[float, float], list[tuple[str, tuple[float, float]]]]]:
    """[(장소 이름, 장소 점, [(출구 이름, 출구 점)])] — 장소마다 PLACE_RADIUS_M 안 역 출구."""
    out: list[tuple[str, tuple[float, float], list[tuple[str, tuple[float, float]]]]] = []
    for place in places:
        here = (float(place["lat"]), float(place["lng"]))
        exits = [(f"{s['name']} {ref}번 출구" if ref else f"{s['name']}역", (lat, lng))
                 for sid, s in graph.STATIONS.items() for lat, lng, ref in graph._points(sid)
                 if MIN_STRAIGHT_M <= graph._meters(here, (lat, lng)) <= PLACE_RADIUS_M]
        if exits:
            out.append((str(place["name"]), here, exits))
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--out", required=True, help="결과 JSON 파일")
    parser.add_argument("--near", help="lat,lng — 이 둘레 출구만")
    parser.add_argument("--radius", type=float, default=2000, help="--near 반경 m")
    parser.add_argument("--places", help="장소 목록 JSON([{name, lat, lng}]) — 주면 출구 ↔ 정류장 대신 장소 ↔ 출구")
    parser.add_argument("--top", type=int, default=20, help="화면에 찍을 줄 수")
    args = parser.parse_args()
    near = tuple(float(v) for v in args.near.split(",")) if args.near else None
    if not args.places and not graph.BSTOPS:
        print("버스 정류장 자료가 없다(journey_data 버스) — 운영 서버 릴리스 폴더에서 돌리거나 --places 를 준다", file=sys.stderr)
        return 1
    groups = pairs_place_exit(json.loads(Path(args.places).read_text(encoding="utf-8"))) if args.places else \
        pairs_exit_stop((near[0], near[1]) if near else None, args.radius)
    rows: list[dict[str, Any]] = []
    started, failed = time.time(), 0
    for name, point, targets in groups:
        spots = [spot for _, spot in targets]
        try:
            before, after = walks(point, spots, fixed=True), walks(point, spots, fixed=False)
        except (OSError, ValueError, KeyError, IndexError, TypeError) as err:
            failed += 1
            print(f"건너뜀 {name}: {err!r}", file=sys.stderr)
            continue
        for (target, spot), old, new in zip(targets, before, after):
            straight = graph._meters(point, spot)
            rows.append({"from": name, "to": target, "from_pt": [round(point[0], 6), round(point[1], 6)],
                         "to_pt": [round(spot[0], 6), round(spot[1], 6)], "straight": round(straight),
                         "before": None if old is None else round(old), "after": None if new is None else round(new),
                         "ratio_before": None if old is None else round(old / straight, 2),
                         "ratio_after": None if new is None else round(new / straight, 2)})

    def detour(row: dict[str, Any], key: str) -> bool:
        metres = row[key]
        return metres is not None and metres >= row["straight"] * RATIO and metres - row["straight"] >= EXTRA_M
    rows.sort(key=lambda row: -(row["ratio_after"] or 0))
    summary = {"pairs": len(rows), "groups": len(groups), "failed": failed, "seconds": round(time.time() - started),
               "detour_before": sum(detour(row, "before") for row in rows), "detour_after": sum(detour(row, "after") for row in rows),
               "fixed_by_snap": sum(detour(row, "before") and not detour(row, "after") for row in rows),
               "rule": f"걷기 ≥ 직선 × {RATIO} 이고 직선보다 {EXTRA_M} m 넘게 김 · 직선 {MIN_STRAIGHT_M} m 이상"}
    Path(args.out).write_text(json.dumps({"summary": summary, "rows": rows}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False))
    for row in [row for row in rows if detour(row, "after")][:args.top]:
        print(f"{row['ratio_after']:>5} {row['from']} → {row['to']}: 직선 {row['straight']} · 전 {row['before']} · 후 {row['after']} m")
    return 0


if __name__ == "__main__":
    sys.exit(main())
