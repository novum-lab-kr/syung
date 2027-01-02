"""Journey planner: from a place to a place at a time, by walking and the 수도권 subway.

- walking: OSRM foot routing on OpenStreetMap (OSRM_URL, default http://127.0.0.1:5000), to and
  from each station's exits (exits.json), so a result names the exit
- riding: stations and line order from the KTDB network (capital-metro.json), stop-to-stop times
  and live direction labels, headways and transfer times from data/journey.json
  (pipeline/build_journey_data.py)
- the first train at a boarding station comes from the live feed when one is on its way; otherwise
  (and for later legs) the wait is half the line's headway at that hour
plan(...) returns the earliest arrival and, when different, the one with fewest transfers.

탐색 자료는 이 모듈을 import 할 때 한 번 읽는 읽기 전용 자료다(파일은 store/journey_data.py, 걷기는 sources/osrm.py).
탐색 일꾼 풀 · 실시간 열차 붙이기는 services/journey.py 의 JourneyPlanner 가 맡는다(장소 검색은 services/places.py).
"""

from __future__ import annotations

import bisect
import heapq
import math
import re
import sys
import threading
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from functools import lru_cache
from typing import TYPE_CHECKING, Any, NamedTuple, cast

from server.clock import HOLIDAYS, KST
from server.config import JourneyConfig
from server.services.bus import GYEONGGI_STOP
from server.services.journey_limits import MAX_ALTERNATIVES
from server.services.walk_turns import Turn, path_metres, step_marks, turns
from server.sources.osrm import OsrmSource
from server.store import journey_data

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable
    from typing import Protocol

    Row = dict[str, Any]   # JSON 한 줄(실시간 열차 · 버스 패턴 · 구간 · 결과)
    Pt = tuple[float, float]   # (lat, lng)
    Node = tuple[Any, ...]   # 탐색 상태 — ("at", 역) · ("bs", 정류장[, "w"]) · (노선, 출발, 다음, 종점) · ("goal",)
    Walk = tuple[int, int, str, float, float]   # 걷기 (초, 미터, 출구, lat, lng)
    Live = dict[str, list[Row]]   # 노선 → 실시간 열차(SubwayLiveService.all_lines)
    BusTimes = dict[str, dict[str, list[float]]]   # _bus_live_key 의 정류장 → 노선 → 버스가 닿는 때(epoch 초, 이른 차례)
    Job = tuple[Any, ...]   # _search 인자 한 벌(일꾼에 피클로 보낸다)

    class SearchStream(Protocol):
        """탐색을 하나씩 넣고 끝나는 대로 받는 통로(JourneyPlanner.open_stream · 대역은 _BatchStream)."""
        def submit(self, job: Job, stop_at: float) -> int: ...   # stop_at: time.time() 기준 — 넘기면 찾다 만다
        def next(self, timeout: float) -> tuple[int, Row | None] | None: ...   # (submit 번호, 결과) · timeout 안에 끝난 것이 없으면 None
        def close(self) -> None: ...   # 아직 안 돈 것은 버리고 돌고 있는 것은 멈추게 한다


_config = JourneyConfig.from_env()
OSRM = OsrmSource(_config.osrm_url)
LIVE_TIMING = _config.live_timing_file   # 밤마다 다시 배운 빠르기(내릴 역 시각만 — _web_timing)
WALK_RADIUS_M = 1600          # stations considered at either end
MAX_STATIONS = 6
TRANSFER_PENALTY = 8 * 60     # 도착이 비슷한 길의 차례를 매길 때 환승 하나를 8분 늦는 것으로 친다(_calm_first) · 늦게 닿는 길을 자르는 여유(_gather)
FEW_TRANSFERS_PENALTY = 30 * 60   # 환승 적은 길 탐색(_gather): 갈아탄 버스를 놓쳐 다음 차를 타도 환승이 적은 길이 나오게 배차 한 번보다 무겁게 — 낮(7~21시) 배차의 가운데값 22분 · 30분이면 64% 를 덮는다(2026-12-28 잼)
BUS_CHANGE_MARGIN = 60        # 버스로 갈아탈 때 정류장에 닿고 적어도 이만큼 뒤에 떠나는 차만(초 — 우리 자료의 가장 짧은 갈아타기와 같은 값). 첫 승차 · 같은 버스로 계속에는 안 붙인다
NEAR_ARRIVE = 10 * 60         # 가장 빨리 닿는 탈것 길보다 이 안으로 늦으면 도착이 비슷한 길 — 환승 · 걷기 적은 것을 앞에(_calm_first · 폭은 _walk_competes 와 같다)
TIE_PENALTY = 3 * 60          # fastest plan: a change must save 3 minutes to be worth it
# 덜 걷는 길 탐색(_gather — 지하철만 하나 + 버스 자료가 있으면 섞어 타기 · 버스만 하나씩): 걷는 초를 이만큼 곱해 친다(탐색 비용에만 · 결과의 시각은 그대로).
# 먼 역까지 걸어가는 길과 가까운 역에서 한 정거장 타고 가는 길이 같은 열차를 타면 도착이 같아 환승 벌점만큼 걷는 길이 이기고,
# 노선을 빼고 다시 찾기로는 못 나온다(2026-11-29 용두 → 개봉: 신설동까지 1010m 걷기만 나오고 2호선 용두 → 신설동 길이 없었다)
LESS_WALK_WEIGHT = 2.0
WALK_PLAN_M = 30000           # 두 곳이 직선으로 이보다 가까우면 결과에 걸어가기를 늘 하나 넣는다(경유지면 구간마다 — 2026-12-23 사용자 결정)
WALK_RIVAL_M = 2500           # 걷기가 탈것을 대신할 만한 직선 거리: 이 안에서만 걷기보다 늦은 탈것 길을 빼고, 경유지 앞뒤 구간을 걷기로 바꾼다
WAY_GAP = 120                  # 타는 시간으로 방향을 가를 때 두 방향이 이만큼은 달라야 한다(초 — _ride_way)
REALTIME_HORIZON = 45 * 60    # use the live feed for boardings up to this far ahead
BUS_LIVE_STOPS = 4            # 검색 한 번이 실시간 도착을 묻는 정류장 수 — 찾은 길에서 이른 승차부터(20분 안 승차는 대개 이 안에 든다 · 2026-12-28 다섯 길 잼)
BUS_LIVE_SECONDS = 1.0        # 도착을 받은 뒤 그 길들의 시각을 다시 맞추는 탐색의 상한(초)
BUS_RADIUS_M = 600            # bus stops considered at either end
MAX_BUS_STOPS = 24
STATION_BUS_M = 250           # bus stops this close to a station exit are a transfer
STATION_ACCESS = 90           # extra seconds to get between street and platform(출발 · 도착 역은 탐색 뒤 _platform_exits 가 승강장 점 → 출구 거리로 바꾼다)
WALK_DETOUR, WALK_SPEED = 1.3, 1.2   # straight line × detour at m/s, for short transfer walks
# 같은 역 출구들의 걷는 시간이 가장 빠른 것과 이 안이면 비긴 것 — 그 가운데 큰길 건너편 출구는 뺀다(2026-11-06 사용자 결정 A,
# 시청 서쪽 → 아현이 길 건너 9번으로: 걷기 길 자료가 큰길을 중앙선 한 줄로만 알아 건너는 데 드는 시간이 없다)
EXIT_TIE_S = 20
EXIT_SIDE_NEAR_M = 500        # 출발점(도착점)이 출구에서 이보다 멀면 쪽을 따지지 않는다(길이 휘면 늘린 선의 쪽이 틀린다)
EXIT_SIDE_MIN_M = 3           # 큰길 선에서 이보다 가까우면 어느 쪽인지 모른다
# 걷기 끝점(출발 · 목적지 · 출구)을 붙일 길 후보: OSRM 은 가장 가까운 길 하나에만 붙여, 그 길이 막다른 끝(OSM 에서 끊긴 산길 ·
# 공원 길)이면 크게 돌아 들어간다(2026-12-02 「아차산 입구」 구의동 3-16: 3.1 m 옆 산길 끝에 붙어 학교를 돌아 1838 m — 13.5 m 옆
# 영화사로로는 872 m · 사용자 결정 「근본을 고쳐」). 가장 가까운 길보다 SNAP_EXTRA_M 안으로 먼 길까지 후보로 두고, 후보 짝마다
# 걷는 시간 + 끝점 → 후보 직선을 비교해 가장 빠른 짝으로 간다.
SNAP_CANDIDATES = 5           # OSRM nearest 로 받을 길 위 점 수
SNAP_KEEP = 3                 # 그 가운데 후보로 둘 수(같은 점은 하나로) — 후보마다 OSRM 표를 하나씩 더 묻는다
SNAP_EXTRA_M = 20.0
MAX_TRIP = 4 * 3600
SLOWEST_BUS = 1.6             # 정류장을 지났는지 가를 때 보는 버스 배율의 위쪽 — 시간표보다 이만큼 넘게 늦는 차(드묾)는 찾지 않는다(_bus_next)
NEXT_RUNS = 20                # 다음 버스를 찾을 때 훑는 운행 수(_bus_next) — 보정한 노선은 최대 14대가 든다(2026-12-28 자료로 6만 번 셈). 모자라면 버스를 놓친다
ASTAR_SPEED = 35.0            # m/s
MAX_PLANS = 12                # routes shown(2026-10-29 사용자 결정 — #87 의 5개·일찍 멈추기를 되돌림). 태그 붙은 길은 늘 남긴다
MAX_FOUND = 24                # 모아 둘 길 상한
ROUTE_SLACK = 60 * 60         # at most this much later than the fastest
MAX_SEARCHES, SEARCH_SECONDS = 24, 4.0
EMPTY_GRACE = 2.0             # 예산 안에 길을 하나도 못 찾았으면 돌고 있는 탐색을 이만큼 더 기다린다(_gather — 동시 요청이 몰릴 때 '경로 없음' 대신)
MAX_EASY_TRANSFERS = 3        # 환승이 이보다 많은 길(탈 것 5개 이상)은 빼지 않고 목록 맨 뒤로(2026-10-29 사용자 결정)
# 같은 구간 다른 버스: 같은 정류장(같은 번호)에서 타서 같은 정류장에 내리는 노선만(옆 정류장은 어디서 타고 내리는지 안내가 따로 있어야 해서 뺐다 — Codex 리뷰 2026-10-29)
ALT_DEPART_WITHIN = 20 * 60   # 고른 버스보다 이 안에 떠나는 것만
ALT_SAME_NAME_M = 300         # 옆 정류장 후보: 이름이 같은 정류장(길 건너 · 옆 승강장)은 BUS_WALK 상한까지(걷기 약 4분 — 직선 132 m 여도 길 건너 돌면 150 m 를 넘었다, 2026-10-29 2415)
ALT_OTHER_NAME_M = 80         # 이름이 다르면 이보다 가까울 때만(걷기 1분 안팎)
STOP_NUMBER_M = 120           # 탐색 자료 정류장(KTDB 좌표 — 일부는 반올림)에 번호를 붙일 때 같은 이름 정류장을 찾는 범위
BOARD_GAP_M = 30              # 서울 자료에 없는 노선(경기 · 광역)의 탈 정류장 번호: 가장 가까운 같은 이름 정류장이 다음 것보다 이만큼은 가까워야 고른다(길 양쪽 — 2026-11-08 잼)
# 탐색 자료(KTDB) 패턴을 서울 버스 자료 노선에 맞추기(seoul_runs): KTDB 좌표는 일부가 반올림(경도 소수 셋째 — 최대 약 45 m)이다
SEOUL_NAME_M = 120            # 이름(조각)이 같은 정류장을 찾는 범위
SEOUL_NEAR_M = 60             # 이름이 달라도 같은 정류장으로 보는 범위(이름만 바뀐 정류장 — 남대문세무서 → 명동성당.남대문세무서 41 m)
SEOUL_MIN_SHARE = 0.6         # 자리의 이만큼은 맞아야 같은 노선으로 본다
SEOUL_BACK_M = 500            # 서울 노선 차례를 거꾸로 가는 후보는 이만큼 먼 것으로 친다(같은 이름 반대 방향 정류장 가르기)
STOP_MOVED_M = 15             # 버스 구간 끝이 탐색 때 걷기 끝에서 이보다 옮겨졌으면 그 걷기를 다시 잰다(_bus_stop_walks)
ALT_ARRIVE_LATE = 15 * 60     # 고른 버스보다 이보다 늦게 닿지 않는 것만
# MAX_ALTERNATIVES(같은 구간 다른 버스 상한)는 승차권 저장(members)과 같이 쓰려고 journey_limits 에 있다(위 import)
BUS_COLORS = {"trunk": "#3d5bab", "branch": "#5bb025", "express": "#e60012", "circular": "#f2b70a",
              "maeul": "#7bc043", "night": "#4a4f8c"}

_metro = journey_data.read(journey_data.METRO)
_data = journey_data.read(journey_data.JOURNEY)
_timing = journey_data.read(journey_data.TIMING)
_exits = journey_data.read(journey_data.EXITS)
# 출구 (lat, lng) → 옆 큰길을 늘린 선의 두 점 ((lat, lng), (lat, lng)) — pipeline/build_exit_roads.py, 없으면 쪽을 안 따진다
EXIT_ROAD: dict[tuple[float, float], tuple[tuple[float, float], tuple[float, float]]] = {
    (row[1], row[0]): ((row[3], row[2]), (row[5], row[4]))
    for rows in cast("dict[str, list[list[float]]]", journey_data.read_optional(journey_data.EXIT_ROADS, {})).values() for row in rows}
_shapes = cast("dict[str, dict[str, Any]]", journey_data.read_optional(journey_data.TRACK_SHAPES, {}) or {})


def _line_sid(key: str) -> tuple[str, int]:
    line, sid = key.rsplit(":", 1)
    return line, int(sid)


# (노선, 역) → 그 노선 승강장 점 (lat, lng) — 출발 · 도착 역의 출구를 탈(내린) 노선 승강장에서 가까운 쪽으로 다시 고를 때(_platform_exits)
PLATFORM: dict[tuple[str, int], tuple[float, float]] = {
    _line_sid(key): (pt[1], pt[0]) for key, pt in cast("dict[str, list[float]]", _shapes.get("stops", {})).items()}
# 승강장은 점이 아니라 길쭉하다(2026-12-05 먹골 7호선 — 가운데 점에서 재니 북쪽 끝 1번 출구가 2번보다 역 안 46초 더 걸려 2번으로 안내했다):
# 방향(동 · 북 단위 벡터 — stopDirs)과 반 길이(m — platformHalf, OSM 승강장 면 · 없으면 편성 길이)로 승강장 선분을 만든다
PLATFORM_DIR: dict[tuple[str, int], tuple[float, float]] = {
    _line_sid(key): (d[0], d[1]) for key, d in cast("dict[str, list[float]]", _shapes.get("stopDirs", {})).items()}
PLATFORM_HALF: dict[tuple[str, int], float] = {
    _line_sid(key): float(half) for key, half in cast("dict[str, float]", _shapes.get("platformHalf", {})).items()}
STATIONS = {n["id"]: n for n in _metro["nodes"]}
ADJ: dict[str, dict[int, set[int]]] = defaultdict(lambda: defaultdict(set))
for key in _data["hops"]:
    line, a, b = key.split("|")
    ADJ[line][int(a)].add(int(b))


# Stations renamed after the GTFS snapshot (GTFS name → current name), as in web/lib/routing.mjs.
NEW_NAMES = {"당고개": "불암산", "초성리": "청산", "뚝섬유원지": "자양", "총신대입구": "이수", "화전": "한국항공대",
             "운동장·송담대": "용인중앙시장", "서구청": "서해구청"}
_OLD = {v: k for k, v in NEW_NAMES.items()}
RING_SWAP_STATION = "성수"   # 2호선 순환열차가 번호를 바꾸는 역(행선지로는 이 이름이 오지만 계속 돈다 — _ride_end)


def _key(name: str) -> str:
    import re
    name = re.sub(r"\([^)]*\)", "", name or "")
    name = re.sub(r"(종착|지선|역)$", "", name).replace(" ", "").lower()
    return _OLD.get(name, name)


for _n in STATIONS.values():   # riders see the current name
    _n["name"] = NEW_NAMES.get(_n["name"], _n["name"])


BY_NAME = {(line, _key(n["name"])): n["id"] for n in _metro["nodes"] for line in n["lines"]}


def through_rides(lines: dict[str, list[Row]], adj: dict[str, dict[int, set[int]]]) -> set[tuple[str, int, int, int]]:
    """같은 열차로 a → b → c 를 계속 갈 수 있는 (노선, a, b, c): 운행 계통 하나에서 a 가 b 보다 앞이고 c 가 뒤(또는 반대 방향).
    방향 이름(dirs)이 없는 급행 · 지선 이음(1호선 서울↔금천구청 · 9호선 노량진↔동작 …)에서 지나쳤다 되돌아오거나
    지선에서 꺾는 길(독산-금천구청-서울 · 광명-금천구청-안양)을 막는다 — 2026-11-04. 순환 계통(2호선 본선 — 처음 = 끝이고 나머지는 한 번씩)은
    한 바퀴 더 이어 본다(이음매 시청을 지나 계속). 6호선처럼 갔다 오는 계통(처음 = 끝이지만 역이 두 번 나옴)은 잇지 않는다."""
    out: set[tuple[str, int, int, int]] = set()
    for line, variants in lines.items():
        near = adj.get(line, {})
        for variant in variants:
            stops: list[int] = variant["stops"]
            circle = len(stops) > 2 and stops[0] == stops[-1] and len(set(stops)) == len(stops) - 1
            seq = stops + stops[1:] if circle else stops
            first: dict[int, int] = {}
            last: dict[int, int] = {}
            for at, stop in enumerate(seq):
                first.setdefault(stop, at)
                last[stop] = at
            for at, mid in enumerate(seq):
                before = [x for x in near.get(mid, ()) if first.get(x, at) < at]
                after = [x for x in near.get(mid, ()) if last.get(x, at) > at]
                for prev in before:
                    for nxt in after:
                        if prev != nxt:
                            out.add((line, prev, mid, nxt))
                            out.add((line, nxt, mid, prev))
    return out


THROUGH = through_rides(_metro["lines"], ADJ)


def _rides_on(line: str, a: int, b: int, c: int) -> bool:
    """a → b 로 온 열차가 그대로 c 까지 가나(THROUGH)."""
    return (line, a, b, c) in THROUGH


def service_runs(lines: dict[str, list[Row]]) -> dict[str, list[tuple[list[int], dict[int, list[int]]]]]:
    """노선 → 운행 계통마다 (역 차례, 역 → 그 차례 자리들). 양 방향(뒤집은 차례)을 다 넣고, 순환 계통은 한 바퀴 더 잇는다(through_rides 와 같다)."""
    out: dict[str, list[tuple[list[int], dict[int, list[int]]]]] = defaultdict(list)
    for line, variants in lines.items():
        for variant in variants:
            stops: list[int] = variant["stops"]
            circle = len(stops) > 2 and stops[0] == stops[-1] and len(set(stops)) == len(stops) - 1
            seq = stops + stops[1:] if circle else stops
            for order in (seq, seq[::-1]):
                where: dict[int, list[int]] = defaultdict(list)
                for at, stop in enumerate(order):
                    where[stop].append(at)
                out[line].append((order, where))
    return out


RUNS = service_runs(_metro["lines"])
_runs_cache: dict[tuple[str, tuple[int, ...]], bool] = {}


def _runs_in_order(line: str, stops: tuple[int, ...]) -> bool:
    """운행 계통 하나가 stops 를 이 차례대로 지나나(사이에 다른 역이 있어도 된다 — 급행이 건너뛰는 역)."""
    key = (line, stops)
    hit = _runs_cache.get(key)
    if hit is None:
        hit = False
        for _, where in RUNS.get(line, ()):
            pos = -1
            for stop in stops:
                pos = next((at for at in where.get(stop, ()) if at > pos), -1)
                if pos < 0:
                    break
            if pos >= 0:
                hit = True
                break
        _runs_cache[key] = hit
    return hit


def _in_order(order: list[int], stops: tuple[int, ...]) -> bool:
    """order 안에 stops 가 이 차례대로 있나(사이에 다른 역이 있어도 된다)."""
    pos = 0
    for stop in stops:
        try:
            pos = order.index(stop, pos) + 1
        except ValueError:
            return False
    return True


def _run_to(order: list[int], end: int) -> list[int]:
    """order[end] 에서 끝나는 한 방향 구간: 뒤로 가며 역이 다시 나오기 직전까지(order[end] 포함).
    6호선처럼 갔다 오는 계통(신내 → 응암 고리 → 신내)에서 반대편(돌아오는 쪽) 구간을 같은 방향으로 보지 않게 한다."""
    seen: set[int] = set()
    start = end + 1
    while start > 0 and order[start - 1] not in seen:
        start -= 1
        seen.add(order[start])
    return order[start:end + 1]


def _back_on_run(order: list[int], at: int, want: tuple[int, ...], c: int) -> bool:
    """order[at](갈아탄 역)에서 끝나는 한 방향 구간에 want(「c … a → s」)가 있고, c 가 같은 방향으로 바로 앞(다음 역)이 아니다.
    6호선 응암 고리는 응암이 고리 처음과 끝에 다 있어 연신내 → 구산 뒤 구산 → 응암(앞으로 감)도 「응암 … 연신내 → 구산」이 된다 —
    c 가 이 차례의 다음 역이면 앞으로 가는 것이다(c = a 인 바로 되돌아감은 다음 역일 수 없다)."""
    return _in_order(_run_to(order, at), want) and not (at + 1 < len(order) and order[at + 1] == c)


_turn_cache: dict[tuple[str, int, int, int], bool] = {}


def _turns_back(line: str, a: int, s: int, c: int) -> bool:
    """a → s 로 와서 s 에서 갈아탄 열차가 다음 역 c 로 가면 왔던 쪽으로 되돌아가나: 운행 계통 하나(어느 방향이든)에
    「c … a → s」 차례가 있다 — c 가 a 이거나 a 너머(독산 → 금천구청 뒤 금천구청 → 서울 급행: 서울 … 독산 → 금천구청).
    지선으로 꺾는 갈아타기(광명 → 금천구청 → 안양)는 한 계통에 셋이 같이 없어 되돌아감이 아니다.
    순환 계통은 s 가 끝에 오게 돌린 뒤 s 뒤쪽 반 바퀴만 본다 — 이음매(시청)에서 앞으로 가는 역이 한 바퀴 뒤로도 잡히지 않게.
    나머지 계통은 s 에서 끝나는 한 방향 구간(_run_to)만 본다 — 6호선 화랑대 → 봉화산 뒤 봉화산 → 신내를 돌아오는 쪽 구간
    「신내 … 화랑대 → 봉화산」으로 잡아 되돌아감으로 보던 것(Codex 리뷰 2026-11-04)."""
    key = (line, a, s, c)
    hit = _turn_cache.get(key)
    if hit is None:
        hit = False
        want = (a, s) if c == a else (c, a, s)
        for variant in _metro["lines"].get(line, ()):
            stops: list[int] = variant["stops"]
            lap = len(set(stops))
            # 순환: 처음 = 끝이고 한 바퀴(서로 다른 역 수)가 그대로 되풀이 — 2호선 본선 자료는 12바퀴(517역)다
            circle = len(stops) > 2 and stops[0] == stops[-1] and (len(stops) - 1) % lap == 0 and \
                stops[:-1] == stops[:lap] * ((len(stops) - 1) // lap)
            base = stops[:lap] if circle else stops
            for order in (base, base[::-1]):
                if circle:
                    if s not in order:
                        continue
                    k = order.index(s)
                    hit = _in_order((order[k + 1:] + order[:k + 1])[-(len(order) // 2):], want)
                else:
                    hit = any(_back_on_run(order, at, want, c) for at, stop in enumerate(order) if stop == s)
                if hit:
                    break
            if hit:
                break
        _turn_cache[key] = hit
    return hit


def _train_goes(line: str, x: int, at: int, toward: int, end: int | None) -> bool:
    """지금 x 에 있는 열차(종점 end — 모르면 None)가 at 에서 toward 로 가나: 운행 계통 하나에 x → at → toward → end 차례로 있다.
    방향 이름(상행 · 하행)만 같은 다른 갈래 열차를 거른다 — 금천구청 → 석수(안양 쪽)에 광명셔틀(금천구청에서 광명으로 꺾는다) ·
    용산-동인천(금천구청을 안 지난다)을 고르던 것(2026-11-04 운영 광명 → 안양).
    지금 역 · 탈 역에서 끝나는 열차는 차례와 상관없이 뺀다 — 순환 계통은 한 바퀴 더 이어 보아 「성수 → 뚝섬 → 성수」도 차례로 있어서,
    성수에 도착해 끝나는 열차(성수종착)를 성수 → 뚝섬에 골랐다(Codex 리뷰 2026-11-04)."""
    if end in (x, at):
        return False
    stops = [x, at, toward] + ([end] if end is not None else [])
    return _runs_in_order(line, tuple(stop for k, stop in enumerate(stops) if k == 0 or stop != stops[k - 1]))


def _meters(a: tuple[float, float], b: tuple[float, float]) -> float:
    (lat1, lon1), (lat2, lon2) = a, b
    x = math.radians(lon2 - lon1) * math.cos(math.radians((lat1 + lat2) / 2))
    return 6371000 * math.hypot(x, math.radians(lat2 - lat1))


# ---- buses (data/bus.json, pipeline/build_bus_data.py; optional) ---------------------------

BUS = journey_data.read_optional(journey_data.BUS)
BSTOPS = BUS["stops"] if BUS else cast("list[Any]", [])
BROUTES = BUS["routes"] if BUS else cast("list[Any]", [])
BPATS = BUS["patterns"] if BUS else cast("list[Any]", [])
BUS_WALK = BUS["walk"] if BUS else cast("list[Any]", [])
# stops whose KTDB coordinates are rounded, put on their OSM stop (pipeline/fix_bus_stops.py)
BSTOPS_RAW: dict[int, tuple[float, float]] = {}   # 옮기기 전 KTDB 좌표 — 서울 노선 정류장 맞추기(seoul_runs)가 같이 본다
for _i, (_la, _lo) in (journey_data.read_optional(journey_data.BUS_STOP_FIX, {}).items() if BUS else ()):
    if int(_i) < len(BSTOPS):
        BSTOPS_RAW[int(_i)] = (BSTOPS[int(_i)][1], BSTOPS[int(_i)][2])
        BSTOPS[int(_i)] = [BSTOPS[int(_i)][0], _la, _lo]
# 경기 프리미엄버스(이름이 P + 숫자 — 예 "P9601(출근)"): 앱으로 좌석을 예약해야 타고 하루 한두 번이라
# 시간표가 맞아도 길찾기 결과로 쓸 수 없다(2026-10-29 사용자 결정). 자료에 노선 종류 칸이 없어(build_bus_data.py 는
# route_short_name 만 싣는다) 이름으로 가린다. 버스 층 · /bus 는 따로라 그대로 보인다
PREMIUM_BUS = re.compile(r"P\d")


def bookable_only(name: str) -> bool:
    """예약해야만 타는 노선(경기 프리미엄버스)인가 — 길찾기에서 타지 않는다."""
    return PREMIUM_BUS.match(name.strip()) is not None


SeoulStop = tuple[str, str]   # 서울 버스 자료 정류장 (id, 번호 arsId)
SeoulRun = tuple[str, list["SeoulStop | None"]]   # 패턴 하나: (서울 노선 id, 자리마다 서울 정류장 — 그 노선이 지금 서지 않는 자리는 None)


def _stop_words(name: str) -> set[str]:
    """정류장 이름을 '.' 으로 나눈 조각(괄호 꼬리 '(중)' · '(경유)' 는 뗀다) — KTDB 「남대문세무서」 · 서울 「명동성당.남대문세무서」를 같은 곳으로 본다."""
    return {re.sub(r"\(.*?\)$", "", word).strip() for word in name.split(".")} - {""}


def seoul_runs(patterns: list[Row], routes: list[Any], stops: list[Any],
               seoul_routes: list[Row], seoul_stops: dict[str, Row],
               raw: dict[int, tuple[float, float]] | None = None) -> dict[int, SeoulRun]:
    """탐색 자료(KTDB 2025-03) 패턴을 서울 버스 자료(data/bus/routes.json · stops.json — 실시간 도착 · 위치가 쓰는 자료)의 같은 이름 노선에 맞춘다.
    KTDB 노선은 그 뒤 바뀐 것이 있다 — 472 · 172 가 KTDB 로는 경찰청 → 시청역9번출구(02133)를 지나지만 서울 자료 · 도착 정보로는
    경찰청 → 숭례문 → 소공동주민센터(02128)로 가고 02133 에는 101 만 선다(2026-11-07 운영 재현). 그런 자리에서 타라고 내지 않게
    자리마다 그 노선의 서울 정류장을 찾는다: 이름(조각)이 같고 SEOUL_NAME_M 안이거나, 이름이 달라도 SEOUL_NEAR_M 안(이름만 바뀐 정류장).
    같은 이름이 양쪽 방향에 있으니 서울 노선의 정류장 차례를 따라가며(DP) 고른다. 맞은 자리가 SEOUL_MIN_SHARE 보다 적은 패턴은
    이름만 같은 다른 노선(경기 · 인천)이거나 통째로 바뀐 노선이라 맞추지 않는다(그대로 다 타고 내린다 · 번호 없음).
    raw = bus-stop-fix 로 옮기기 전 KTDB 좌표: 옮긴 OSM 자리가 서울 정류장에서 멀어진 곳이 있어(운영 245 자리 · 2026-11-07)
    두 좌표 중 가까운 쪽으로 본다."""
    by_name = {str(row["name"]): row for row in seoul_routes}
    grids: dict[str, dict[tuple[int, int], list[tuple[int, Row, set[str]]]]] = {}   # 서울 노선 id → 칸 → [(차례, 정류장, 이름 조각)]
    out: dict[int, SeoulRun] = {}
    for pi, pat in enumerate(patterns):
        seoul = by_name.get(str(routes[pat["r"]][0]).strip())
        if not seoul:
            continue
        rid = str(seoul["id"])
        if rid not in grids:
            grids[rid] = defaultdict(list)
            for n, sid in enumerate(seoul["stopIds"]):
                row = seoul_stops.get(sid)
                if row:
                    grids[rid][(int(row["lat"] / 0.0027), int(row["lng"] / 0.0034))].append((n, row, _stop_words(str(row["name"]))))
        grid = grids[rid]
        # 자리마다 후보: [(서울 노선 차례, 미터, (id, 번호))]
        options: list[list[tuple[int, float, SeoulStop]]] = []
        for stop in pat["s"]:
            name, lat, lng = stops[stop][:3]
            mine, near = _stop_words(str(name)), cast("dict[int, tuple[float, SeoulStop]]", {})   # 서울 차례 → (미터, 정류장)
            for point in ((lat, lng), *((raw[stop],) if raw and stop in raw else ())):
                cy, cx = int(point[0] / 0.0027), int(point[1] / 0.0034)   # 칸 하나 약 300 m — 옆 칸까지 보면 SEOUL_NAME_M 을 다 덮는다
                for n, row, theirs in (hit for dy in (-1, 0, 1) for dx in (-1, 0, 1) for hit in grid.get((cy + dy, cx + dx), ())):
                    metres = _meters(point, (row["lat"], row["lng"]))
                    if (metres <= SEOUL_NEAR_M or (metres <= SEOUL_NAME_M and mine & theirs)) and (n not in near or metres < near[n][0]):
                        near[n] = (metres, (str(row["id"]), str(row.get("arsId") or "")))
            options.append([(n, metres, spot) for n, (metres, spot) in near.items()])
        if sum(1 for found in options if found) < SEOUL_MIN_SHARE * len(options):
            continue
        out[pi] = (str(seoul["id"]), _follow_order(options))
    return out


def _follow_order(options: list[list[tuple[int, float, SeoulStop]]]) -> list[SeoulStop | None]:
    """자리마다 후보 하나 — 서울 노선 차례가 앞으로만 가게(거꾸로 · 제자리면 SEOUL_BACK_M 만큼 더 먼 것으로 친다), 그 안에서 거리 합이 가장 작게."""
    best: list[tuple[float, int, int]] = []   # 앞 자리 후보마다 (지금까지 합, 서울 차례, 그 후보를 고른 앞 자리 후보 번호 | -1)
    chain: list[list[tuple[float, int, int]]] = []
    for found in options:
        if not found:
            chain.append([])
            continue
        now: list[tuple[float, int, int]] = []
        for order, metres, _ in found:
            if not best:
                now.append((metres, order, -1))
                continue
            back = min(range(len(best)), key=lambda c: best[c][0] + (0 if order > best[c][1] else SEOUL_BACK_M))
            now.append((best[back][0] + (0 if order > best[back][1] else SEOUL_BACK_M) + metres, order, back))
        chain.append(now)
        best = now
    picked: list[SeoulStop | None] = [None] * len(options)
    pick = min(range(len(best)), key=lambda c: best[c][0]) if best else -1
    for k in range(len(options) - 1, -1, -1):
        if not chain[k] or pick < 0:
            continue
        picked[k] = options[k][pick][2]
        pick = chain[k][pick][2]
    return picked


def bus_boardings(patterns: list[Row], routes: list[Any], seoul: dict[int, SeoulRun] | None = None) -> dict[int, list[tuple[int, int]]]:
    """stop → [(pattern, position)] 탈 수 있는 자리. 프리미엄버스 패턴은 넣지 않는다(패턴 번호는 그대로 — BUS_SHAPES 가 번호로 찾는다).
    서울 버스 자료에 맞춘 패턴(seoul)은 그 노선이 지금 서지 않는 자리에서 타지 않는다."""
    at: dict[int, list[tuple[int, int]]] = defaultdict(list)
    for pi, pat in enumerate(patterns):
        if bookable_only(routes[pat["r"]][0]):
            continue
        run = (seoul or {}).get(pi)
        for k, stop in enumerate(pat["s"][:-1]):
            if run is None or run[1][k] is not None:
                at[stop].append((pi, k))
    return at


def _alights(pi: int, j: int) -> bool:
    """패턴 pi 의 j 번째 자리에서 내릴 수 있나 — 서울 버스 자료로 그 노선이 지금 서지 않는 자리면 아니다."""
    run = SEOUL.get(pi)
    return run is None or run[1][j] is not None


def _seoul_ids(pi: int, k: int, j: int) -> Row:
    """버스 구간 응답에 싣는 서울 버스 자료 번호: 노선 id(routeId) · 타는 정류장(fromId · fromArs) · 내리는 정류장(toId · toArs) — 맞춘 패턴.
    맞추지 못한 패턴(서울 자료에 없는 노선)은 타는 정류장(fromId · fromArs)만 _board_ids 로."""
    run = SEOUL.get(pi)
    if run is None:   # 서울 자료에 없는 노선(M4403 · 6001 같은 경기 · 광역): 타는 정류장 번호만 이름 · 거리로(못 찾으면 비움)
        stop_id, ars = _board_ids(BPATS[pi]["s"][k])
        return {"fromId": stop_id, "fromArs": ars} if ars else {}
    ids: Row = {"routeId": run[0]}
    for side, spot in (("from", run[1][k]), ("to", run[1][j])):
        if spot is not None:
            ids[f"{side}Id"], ids[f"{side}Ars"] = spot
    return ids


for _p in BPATS:
    _p["starts"] = [d[0] for d in _p["d"]]
    _p["slowest"] = min(SLOWEST_BUS, max((d[1] for d in _p["d"]), default=1.0))   # 지난 정류장을 가를 때 볼 배율 — 노선마다 좁혀 훑는 차를 줄인다(_bus_next)
_catalog = cast("dict[str, Any]", journey_data.read_optional(journey_data.BUS_CATALOG, {}) or {})
_seoul_routes = cast("dict[str, Any]", journey_data.read_optional(journey_data.BUS_SEOUL_ROUTES, {}) or {}) if BUS else {}
SEOUL: dict[int, SeoulRun] = seoul_runs(
    BPATS, BROUTES, BSTOPS, cast("list[Row]", _seoul_routes.get("routes", [])),
    {str(row["id"]): row for row in cast("list[Row]", _catalog.get("stops", ()))} if BUS else {}, BSTOPS_RAW)
SEOUL_TWICE: set[tuple[str, str]] = {   # (서울 노선 id, 정류장 id): 그 노선이 두 번 서는 정류장
    (str(row["id"]), str(stop)) for row in cast("list[Row]", _seoul_routes.get("routes", [])) for stop, times in Counter(cast("list[str]", row["stopIds"])).items() if times > 1}


def pace_runs(patterns: list[Row], seoul: dict[int, SeoulRun], pace: Row | None) -> None:
    """시간표의 타는 시간을 실제 운행 기록에 맞춘다(pace — pipeline/build_bus_ride_time.mjs, 없으면 시간표 그대로). 시간표는 신호 · 정류장에
    서는 시간이 모자라 서울 버스가 실제로는 1.7배쯤 걸린다(2026-10 ~ 12월 82일 기록). 이웃한 정류장 사이마다 a × 시간표 + b 로 t 를 다시 쌓고
    (서울 in · 양 끝이 모두 서울 밖이면 out), 운행의 배율은 요일 × 시간대 표(hours)로 바꾼다(_run_scales).
    기록이 있는 서울 버스 노선(seoul)만 — 경기 · 인천 노선은 견줄 기록이 없어 시간표 그대로다."""
    if not pace:
        return
    slowest, quickest = max(max(day) for day in pace["hours"]), min(min(day) for day in pace["hours"])
    for pi, (_route, spots) in seoul.items():
        pat = patterns[pi]
        known = next((spot[0] for spot in spots if spot), "1")
        beyond: list[bool] = []   # 자리마다 서울 밖인가(서울 정류장 id 는 1로 시작) — 못 맞춘 자리는 앞 자리를 따른다
        for spot in spots:
            known = spot[0] if spot else known
            beyond.append(not known.startswith("1"))
        at, times = 0.0, [0]
        for k, (leave, reach) in enumerate(zip(pat["t"], pat["t"][1:])):
            share, stop_sec = pace["out"] if beyond[k] and beyond[k + 1] else pace["in"]
            at += (reach - leave) * share + stop_sec
            times.append(round(at))
        pat["t"], pat["hours"], pat["slowest"], pat["quickest"] = times, pace["hours"], slowest, quickest


pace_runs(BPATS, SEOUL, cast("Row | None", journey_data.read_optional(journey_data.BUS_RIDE_TIME)) if BUS else None)


def maeul_runs(patterns: list[Row], routes: list[list[Any]], seoul: dict[int, SeoulRun], pace: Row | None) -> None:
    """서울 마을버스의 타는 시간을 공개 운행 통계의 실제 값으로 바꾼다(pace — pipeline/build_maeul_ride_time.py, 없으면 시간표 그대로).
    다른 서울 버스의 계수(pace_runs)는 쓰지 않는다: 운행 기록이 있는 노선(seoul)은 건너뛰어 두 번 걸리지 않는다. 노선 이름과 시간표가 모두 만들 때와
    같은 패턴만 — 탐색 자료가 바뀌어 달라진 노선은 다시 만들 때까지 시간표 그대로다."""
    if not pace:
        return
    slowest, quickest = max(max(day) for day in pace["hours"]), min(min(day) for day in pace["hours"])
    measured = cast("dict[str, list[Row]]", pace["routes"])
    real = {(name, tuple(cast("list[int]", run["t"]))): cast("list[int]", run["real"]) for name, runs in measured.items() for run in runs}
    for pi, pat in enumerate(patterns):
        times = real.get((str(routes[pat["r"]][0]), tuple(cast("list[int]", pat["t"])))) if pi not in seoul and routes[pat["r"]][1] == "maeul" else None
        if times:
            pat["t"], pat["hours"], pat["slowest"], pat["quickest"] = times, pace["hours"], slowest, quickest


maeul_runs(BPATS, BROUTES, SEOUL, cast("Row | None", journey_data.read_optional(journey_data.BUS_MAEUL_TIME)) if BUS else None)
BUS_AT = bus_boardings(BPATS, BROUTES, SEOUL)


def gyeonggi_runs(ids: Row | None, bus_digest: str) -> dict[int, SeoulRun]:
    """패턴 번호 → (경기 버스 노선 id, 자리마다 (정류소 id, 순번) | None). 패턴 번호로 이어지니 지금 bus.json 과 짝이 아니면 비운다(시간표를 쓴다)."""
    if not ids or ids["bus"] != bus_digest:
        return {}
    # intern: 19만 자리에 같은 정류소 id · 순번이 되풀이된다 — 글자를 한 벌만 둔다(일꾼마다 이 표를 하나씩 갖는다)
    return {int(pi): (route, [(sys.intern(spot[0]), sys.intern(str(spot[1]))) if spot else None for spot in spots])
            for pi, (route, spots) in ids["patterns"].items()}


_gbis = cast("Row | None", journey_data.read_optional(journey_data.BUS_GBIS)) if BUS else None
GBIS = gyeonggi_runs(_gbis, journey_data.digest(journey_data.BUS) if _gbis else "")
del _gbis
GBIS_TWICE: set[tuple[str, str]] = {   # (노선 id, 정류소 id): 그 노선이 두 번 서는 정류소
    stop for stop, times in Counter((route, spot[0]) for route, spot in {
        (route, spot) for route, spots in GBIS.values() for spot in spots if spot}).items() if times > 1}
SEOUL_ARS: dict[str, str] = {str(row["id"]): str(row.get("arsId") or "") for row in cast("list[Row]", _catalog.get("stops", ()))}
# 서울 정류장 id → (lat, lng): 버스가 실제로 서는 자리. KTDB 는 길 양쪽 정류장을 하나로 합친 곳이 있어(노들섬 — 03340 · 03341 이
# 한 점, bus-stop-fix 가 동쪽 03341 자리에 옮겨 둠) 그 점으로 그리면 남쪽 가는 버스도 길 건너편에 내린다(2026-11-30 운영 재현)
SEOUL_AT: dict[str, tuple[float, float]] = {str(row["id"]): (row["lat"], row["lng"]) for row in cast("list[Row]", _catalog.get("stops", ()))}
_bgrid: dict[tuple[int, int], list[int]] = defaultdict(list)
for _i, (_, _la, _lo) in enumerate(BSTOPS):
    _bgrid[(int(_la / 0.0027), int(_lo / 0.0034))].append(_i)


BUS_SHAPES = journey_data.read_optional(journey_data.BUS_SHAPES, {}) if BUS else cast("dict[str, Any]", {})   # pipeline/build_bus_shapes.py; optional


def _decode(s: str) -> list[list[float]]:
    """Polyline (precision 6) → [[lng, lat], ...]."""
    pts, i, lat, lng = cast("list[list[float]]", []), 0, 0, 0
    while i < len(s):
        for which in (0, 1):
            shift = result = 0
            while True:
                b = ord(s[i]) - 63
                i += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            d = ~(result >> 1) if result & 1 else result >> 1
            if which == 0:
                lat += d
            else:
                lng += d
        pts.append([lng / 1e6, lat / 1e6])
    return pts


def _bus_shaped(pi: int) -> bool:
    """이 패턴에 도로를 따르는 모양(BUS_SHAPES)이 있나 — 없으면 _bus_path 가 정류장끼리 곧게 잇는다."""
    sh = BUS_SHAPES.get(str(pi))
    return bool(sh and len(sh[1]) == len(BPATS[pi]["s"]))


def _stop_point(pi: int, pos: int) -> tuple[float, float]:
    """패턴 pi 의 pos 번째 자리에서 버스가 서는 곳 (lat, lng): 서울 버스 자료로 맞춘 정류장이 있으면 그 좌표(방향마다 다른 정류장),
    없으면 탐색 자료(KTDB) 정류장 좌표."""
    run = SEOUL.get(pi)
    spot = run[1][pos] if run is not None else None
    at = SEOUL_AT.get(spot[0]) if spot is not None else None
    if at is not None:
        return at
    stop = BSTOPS[BPATS[pi]["s"][pos]]
    return (stop[1], stop[2])


def _bus_path(pi: int, k: int, j: int) -> list[list[float]]:
    """Where the bus goes from its k-th to its j-th stop: along the roads when shaped, else stop to stop.

    Starts and ends at the stops themselves: the shape's own stop points came from matching the
    (often rounded) coordinates onto the road and sat up to ~140 m off (643 at 사당역), so the road
    path is cut where it passes closest to each stop, between its neighbouring stops' points.
    타는 · 내리는 정류장은 _stop_point(그 방향 서울 정류장 — 길 양쪽이 합쳐진 KTDB 정류장이면 바른 쪽), 사이 정류장은 KTDB 그대로."""
    p, sh = BPATS[pi], BUS_SHAPES.get(str(pi))
    (alat, alng), (blat, blng) = _stop_point(pi, k), _stop_point(pi, j)
    a, b = [alng, alat], [blng, blat]
    if not (sh and len(sh[1]) == len(p["s"])):
        return [a, *[[BSTOPS[i][2], BSTOPS[i][1]] for i in p["s"][k + 1:j]], b]
    line, at = _decode(sh[0]), sh[1]

    def closest(stop: list[float], lo: int, hi: int) -> int:
        return min(range(lo, hi + 1), key=lambda n: (line[n][0] - stop[0]) ** 2 * 0.63 + (line[n][1] - stop[1]) ** 2)

    s0 = closest(a, at[k - 1] if k else 0, at[k + 1] if k + 1 < len(at) else len(line) - 1)
    s1 = closest(b, max(s0, at[j - 1]), at[j + 1] if j + 1 < len(at) else len(line) - 1)
    return [a, *line[s0:s1 + 1], b]


def _stops_near(p: tuple[float, float], radius: float) -> list[tuple[float, int]]:
    r = int(radius / 300) + 1
    cy, cx = int(p[0] / 0.0027), int(p[1] / 0.0034)
    out: list[tuple[float, int]] = []
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            for i in _bgrid.get((cy + dy, cx + dx), ()):
                m = _meters(p, (BSTOPS[i][1], BSTOPS[i][2]))
                if m <= radius:
                    out.append((m, i))
    return sorted(out)


def _walk_sec(m: float) -> int:
    return round(m * WALK_DETOUR / WALK_SPEED)


@lru_cache(maxsize=64)
def _day_kind(day0: float) -> int:
    """그날(자정 epoch)의 요일 종류: 0 평일 · 1 토 · 2 일 · 공휴일."""
    day = datetime.fromtimestamp(day0, KST)
    if day.weekday() == 6 or day.strftime("%Y-%m-%d") in HOLIDAYS:
        return 2
    return 1 if day.weekday() == 5 else 0


def _run_scales(p: Row, low: int, high: int, kind: int) -> list[tuple[int, float]]:
    """패턴 p 의 low ~ high 번째 운행 [(시작, 배율)]. 기록에 맞춘 패턴(pace_runs)의 배율은 요일 종류 × 운행 한가운데 시간대의 값이다."""
    runs = p["d"][low:high]
    if "hours" not in p:
        return runs
    table, half = p["hours"][kind], p["t"][-1] / 2
    return [(start, table[int((start + half) // 3600) % 24]) for start, _scale in runs]


def _bus_next(p: Row, k: int, ready: float, kind: int = 0) -> tuple[int, float, float] | None:
    """The first trip of pattern p leaving its k-th stop at or after `ready` (seconds from the query
    day's midnight; GTFS times run past 24:00): (trip start, scale, departure). kind: 그날의 요일 종류(_day_kind)."""
    tk, found = p["t"][k], cast("tuple[int, float, float] | None", None)
    table = p["hours"][kind] if "hours" in p else None
    for shift in (0, 86400):   # today's trips, and yesterday's still running after midnight
        r = ready + shift
        starts = p["starts"]
        i = bisect.bisect_left(starts, r - tk * p.get("slowest", SLOWEST_BUS))
        if table is None:
            for st, scale in p["d"][i:i + NEXT_RUNS]:
                dep = st + tk * scale
                if dep >= r and (found is None or dep - shift < found[2]):
                    found = (st - shift, scale, dep - shift)
                if st > r:
                    break
            continue
        # 기록에 맞춘 패턴: 배율은 _run_scales 와 같은 값 — 탐색에서 가장 자주 도는 곳이라 목록을 만들지 않고, 뒤차가 더 이를 수 없으면 멈춘다
        half, least = p["t"][-1] / 2, tk * p["quickest"]
        for st in starts[i:i + NEXT_RUNS]:
            if found is not None and st - shift + least >= found[2]:
                break
            scale = table[int((st + half) // 3600) % 24]
            dep = st + tk * scale
            if dep >= r and (found is None or dep - shift < found[2]):
                found = (st - shift, scale, dep - shift)
    return found


def _bus_live_key(pi: int, k: int) -> tuple[str, str] | None:
    """패턴 pi 의 k 번째 자리의 실시간 도착을 찾는 열쇠 (정류장, 노선): 서울 API 는 (정류장 번호, 노선 id), 경기 API 는 (g + 정류소 id, 노선 id:순번).
    자료에 맞추지 못한 자리와, 서울 API 에서 노선이 두 번 서는 정류장(도착 줄이 어느 방향 버스인지 가를 수 없다)은 None — 시간표를 쓴다."""
    if pi in GBIS:
        return _gyeonggi_key(pi, k)
    run = SEOUL.get(pi)
    spot = run[1][k] if run else None
    if run is None or spot is None or not spot[1] or (run[0], spot[0]) in SEOUL_TWICE:
        return None
    return spot[1], run[0]


def _gyeonggi_key(pi: int, k: int) -> tuple[str, str] | None:
    """경기 노선: 서울 정류장(id 가 1로 시작 · 서울 목록에 있음)은 서울 API 가 같은 노선 id 로 답하고, 경기 정류소(2로 시작)는 경기 API 로 묻는다.
    그 밖(인천 …)은 어느 쪽이 답하는지 확인하지 못해 시간표를 쓴다."""
    route, spots = GBIS[pi]
    spot = spots[k]
    if spot is None:
        return None
    station, order = spot
    if station.startswith("2"):
        return GYEONGGI_STOP + station, f"{route}:{order}"
    ars = SEOUL_ARS.get(station) if station.startswith("1") else None
    return (ars, route) if ars and (route, station) not in GBIS_TWICE else None


def _bus_board(pi: int, k: int, ready: float, day0: float, arrivals: BusTimes | None) -> tuple[float, float, float, bool] | None:
    """ready(그날 자정부터 초) 뒤에 패턴 pi 의 k 번째 자리를 처음 떠나는 버스: (운행 시작, 배율, 떠나는 때, 실시간인가).
    실시간 도착이 있으면 ready 뒤에 닿는 첫 버스(운행 시작은 닿는 때에서 거꾸로 — 뒤 정류장 시각이 그 버스를 따라 밀린다),
    아는 버스가 모두 ready 전에 지나가면 마지막 버스보다 뒤의 시간표."""
    p = BPATS[pi]
    key = _bus_live_key(pi, k) if arrivals else None
    times = arrivals.get(key[0], {}).get(key[1], []) if arrivals and key else []
    kind = _day_kind(day0)
    if times:
        coming = next((at - day0 for at in times if at - day0 >= ready), None)
        if coming is not None:
            near = _bus_next(p, k, coming, kind)   # 그 시각 시간표의 빠르기(막히는 때는 느리다)
            scale = near[1] if near else _run_scales(p, len(p["d"]) - 1, len(p["d"]), kind)[0][1]
            return coming - p["t"][k] * scale, scale, coming, True
        ready = max(ready, times[-1] - day0 + 1)
    nxt = _bus_next(p, k, ready, kind)
    return (*nxt, False) if nxt else None


def _hop(line: str, a: int, b: int) -> int | None:
    return _data["hops"].get(f"{line}|{a}|{b}")


def _label(line: str, a: int, b: int) -> str | None:
    return _data["dirs"].get(f"{line}|{a}|{b}")


def _headway(line: str, label: str | None, t: datetime) -> int | None:
    """Median gap between trains at that hour; None when the samples show no service then
    (after the last train, before the first) for a line observed most of the day."""
    h: dict[str, int] = _data["headway"].get(f"{line}|{label}") or {}
    if str(t.hour) in h:
        return h[str(t.hour)]
    if len(h) - 1 >= 12:   # well observed ("*" plus 12+ hours) and nothing at this hour
        return None
    return h.get("*") or 480


def _stand(line: str) -> int:
    tm = {**_timing["default"], **_timing["lines"].get(line, {})}
    return max(15, tm["zone"] - 10)


# ---- walking -------------------------------------------------------------------------------

def _points(sid: int) -> list[tuple[float, float, str]]:
    """Where a station is entered: its exits (lat, lng, ref), else its centre."""
    ex: list[Any] = _exits.get(str(sid)) or []
    if ex:
        return [(e[1], e[0], str(e[2] or "")) for e in ex]
    s = STATIONS[sid]
    return [(s["lat"], s["lon"], "")]


def _near_stations(p: tuple[float, float]) -> list[int]:
    d = sorted((_meters(p, (s["lat"], s["lon"])), sid) for sid, s in STATIONS.items())
    near = [sid for m, sid in d if m <= WALK_RADIUS_M][:MAX_STATIONS]
    return near or [sid for _, sid in d[:2]]


def _near_nodes(p: tuple[float, float]) -> list[Node]:
    """Stations and bus stops to walk to or from: [("at", sid) | ("bs", stop)]."""
    return [("at", sid) for sid in _near_stations(p)] + \
           [("bs", i) for _, i in _stops_near(p, BUS_RADIUS_M)[:MAX_BUS_STOPS]]


# stations ↔ bus stops close to one of their exits: sid → [(stop, metres, (lat, lng) of that exit)]
STATION_BUS: dict[int, list[tuple[int, float, Pt]]] = defaultdict(list)
BUS_STATION: dict[int, list[tuple[int, float, Pt]]] = defaultdict(list)
# (역, 정류장) → 갈아탈 때 나가는 출구 번호("11" · "2-1"). 출구 자료가 없는 역은 칸이 없다(= 빈 글자)
EXIT_REF: dict[tuple[int, int], str] = {}
for _sid in STATIONS:
    _best: dict[int, tuple[float, Pt, str]] = {}
    for _lat, _lng, _ref in _points(_sid):
        for _m, _i in _stops_near((_lat, _lng), STATION_BUS_M):
            if _i not in _best or _m < _best[_i][0]:
                _best[_i] = (_m, (_lat, _lng), _ref)
    for _i, (_m, _pt, _ref) in _best.items():
        STATION_BUS[_sid].append((_i, _m, _pt))
        BUS_STATION[_i].append((_sid, _m, _pt))
        if _ref:
            EXIT_REF[(_sid, _i)] = _ref


def fastest_scales(patterns: list[Row], hour: int, kind: int = 0) -> list[float]:
    """패턴마다 (요일 종류 kind 인 날) hour 시에 떠난 사람이 탈 수 있는 차(그때부터 MAX_TRIP 안에 다니는 차) 가운데 가장 빨리 달리는 차의 배율 —
    하루 전체로 보면 새벽 · 밤차 때문에 낮의 하한이 느슨하다. 창 바로 뒤의 차 하나도 본다(실시간 버스는 다음 차의 배율을 쓴다 — _bus_board).
    창에 다니는 차가 없으면 하루 전체에서."""
    out: list[float] = []
    for pat in patterns:
        starts, near = pat["starts"], cast("list[float]", [])
        for shift in (0, 86400):   # 오늘 차와, 자정 뒤에도 다니는 어제 차(_bus_next)
            begin = hour * 3600 + shift
            low = bisect.bisect_left(starts, begin - pat["t"][-1] * pat.get("slowest", SLOWEST_BUS))
            high = bisect.bisect_right(starts, begin + 3600 + MAX_TRIP)
            near += [scale for _start, scale in _run_scales(pat, low, high + 1, kind)]
        out.append(min(near or [scale for _start, scale in _run_scales(pat, 0, len(starts), kind)], default=1.0))
    return out


def back_links(patterns: list[Row], walks: list[list[tuple[int, float]]], fastest: list[float]) -> list[list[int]]:
    """정류장마다 거꾸로 가는 길 [앞 정류장, 초, 앞 정류장, 초, …] — 앞 정류장에서 여기까지 아무리 빨라도 걸리는 초(_least_seconds).
    버스는 이웃한 두 자리를 가장 빠른 배율로, 걷기(BUS_WALK)는 그대로. 초는 내림한다(하한이 실제보다 커지지 않게).
    일꾼마다 이 표를 하나씩 가져 한 줄로 편다(45만 칸 — 짝마다 튜플로 두면 수십 MB)."""
    least: list[dict[int, int]] = [{} for _ in walks]
    ids = list(range(len(walks)))   # 정류장 번호 객체를 같이 쓴다
    for pat, scale in zip(patterns, fastest):
        stops, times = cast("list[int]", pat["s"]), cast("list[int]", pat["t"])
        for a, b, leave, reach in zip(stops, stops[1:], times, times[1:]):
            sec = int((reach - leave) * scale)
            if sec < least[b].get(a, sec + 1):
                least[b][ids[a]] = sec
    for a, near in enumerate(walks):
        for b, metres in near:
            sec = _walk_sec(metres)
            if sec < least[b].get(a, sec + 1):
                least[b][ids[a]] = sec
    return [[value for link in links.items() for value in link] for links in least]


BusBack = tuple[list[float], list[list[int]]]   # (패턴 → 가장 빠른 배율, 정류장 → 거꾸로 가는 길)
_back_kept: dict[tuple[int, int], BusBack] = {}   # (떠나는 시, 요일 종류) → 표. 하나 만드는 데 0.2초쯤 · 십몇 MB 라 이 프로세스가 마지막으로 쓴 것 몇 개만
BACK_KEPT = 2


def _bus_back(hour: int, kind: int) -> BusBack:
    """그 요일 종류의 그 시에 떠나는 탐색의 버스 하한 표(fastest_scales · back_links)."""
    kept = _back_kept.get((hour, kind))
    if kept is None:
        fastest = fastest_scales(BPATS, hour, kind)
        kept = fastest, back_links(BPATS, BUS_WALK, fastest)
        while len(_back_kept) >= BACK_KEPT:
            _back_kept.pop(next(iter(_back_kept)), None)
        _back_kept[(hour, kind)] = kept
    return kept


RAIL_BACK: dict[int, dict[int, int]] = defaultdict(dict)   # 역 → {앞 역: 가장 짧은 초}
for _hop_key, _sec in _data["hops"].items():
    _, _a, _b = _hop_key.rsplit("|", 2)
    if _sec:
        RAIL_BACK[int(_b)][int(_a)] = min(_sec, RAIL_BACK[int(_b)].get(int(_a), _sec))

Least = tuple[list[float], dict[int, float], float]   # (정류장마다 초, 역 → 초, 그 밖의 초)
_least_kept: dict[tuple[Any, ...], Least] = {}   # 이 프로세스가 마지막으로 구한 것들 — 요청 하나의 탐색 24개가 같은 도착지를 쓴다
LEAST_KEPT = 6


def _least_seconds(start: dict[Node, Walk], goal: dict[Node, Walk], rail: bool, hour: int, kind: int = 0) -> Least:
    """정류장 · 역마다 도착지까지 아무리 빨라도 걸리는 초 — _search 의 A* 하한. 도착지에서 거꾸로 다익스트라: 기다림 · 환승 벌점 없이
    구간마다 가장 짧은 초로만 간다. 출발 자리들까지 다 구하면 멈추고, 그보다 먼 곳은 멈춘 때의 초(그보다 가까울 수 없다).
    rail: 지하철도 타는 탐색인가 — 버스만이면 지하철 없이 구해야 하한이 바짝 붙는다. hour · kind: 떠나는 시와 그날의 요일 종류(_bus_back)."""
    want = {(node[0], node[1]) for node in start if node[0] == "bs" or rail and node[0] == "at"}
    key = (hour, kind, rail, frozenset(want), frozenset((node, w[0]) for node, w in goal.items()))
    kept = _least_kept.get(key)
    if kept is not None:
        return kept
    bus_back = _bus_back(hour, kind)[1]
    count = len(BSTOPS)   # 정류장은 번호 그대로, 역은 count + 역 번호
    best: dict[int, float] = {node[1] + (count if node[0] == "at" else 0): w[0] for node, w in goal.items()}
    heap = [(sec, spot) for spot, sec in best.items()]
    heapq.heapify(heap)
    left = {node[1] + (count if node[0] == "at" else 0) for node in want}
    done: dict[int, float] = {}
    radius = 0.0
    while heap and left:
        radius, spot = heapq.heappop(heap)
        if spot in done:
            continue
        done[spot] = radius
        left.discard(spot)
        if spot < count:
            links = bus_back[spot]
            nexts = list(zip(links[::2], links[1::2]))
            if rail:
                nexts += [(count + sid, _walk_sec(m) + STATION_ACCESS) for sid, m, _pt in BUS_STATION.get(spot, ())]
        elif not rail:
            continue
        else:
            nexts = [*((count + sid, sec) for sid, sec in RAIL_BACK.get(spot - count, {}).items()),
                     *((stop, _walk_sec(m) + STATION_ACCESS) for stop, m, _pt in STATION_BUS.get(spot - count, ()))]
        for before, sec in nexts:
            total = radius + sec
            if total < best.get(before, math.inf):
                best[before] = total
                heapq.heappush(heap, (total, before))
    if left:   # 이어지지 않는 출발 자리가 있어 다 돌았다 — 못 닿은 곳은 도착지에 갈 수 없다
        radius = math.inf
    stops = [radius] * count
    stations: dict[int, float] = {}
    for spot, sec in done.items():
        if spot < count:
            stops[spot] = sec
        else:
            stations[spot - count] = sec
    while len(_least_kept) >= LEAST_KEPT:
        _least_kept.pop(next(iter(_least_kept)), None)
    _least_kept[key] = (stops, stations, radius)
    return stops, stations, radius


def _snaps(p: tuple[float, float]) -> list[tuple[float, float, float]]:
    """p 를 붙일 걷는 길 후보 [(lat, lng, p 에서 m)]: 가장 가까운 길 점과, 그보다 SNAP_EXTRA_M 안으로 먼 다른 길 점들(가까운 차례 ·
    같은 점은 하나로 · SNAP_KEEP 개까지). 후보가 하나뿐이거나 OSRM nearest 를 못 부르면 [] — 그때는 지금처럼 p 를 그대로 OSRM 에 넘긴다."""
    try:
        res = OSRM.nearest(p, SNAP_CANDIDATES)
        rows = sorted(((float(w["location"][1]), float(w["location"][0]), float(w["distance"])) for w in res["waypoints"]),
                      key=lambda row: row[2])
    except (OSError, ValueError, KeyError, IndexError, TypeError):
        return []
    out: list[tuple[float, float, float]] = []
    seen: set[tuple[float, float]] = set()
    for lat, lng, metres in rows:
        key = (round(lat, 6), round(lng, 6))
        if metres <= rows[0][2] + SNAP_EXTRA_M and key not in seen and len(out) < SNAP_KEEP:
            seen.add(key)
            out.append((lat, lng, metres))
    return out if len(out) > 1 else []


def _tables(ends: list[tuple[float, float, float]], targets: list[tuple[float, float]], reverse: bool) -> list[tuple[list[float | None], list[float | None]]]:
    """후보(ends)마다 OSRM 표 한 줄: [(초 목록, m 목록)] — targets 차례(못 가는 칸은 None). reverse 면 targets → 후보.
    후보 여럿을 표 하나에 넣으면 OSRM(MLD)이 1 × N 의 10배 넘게 걸려(운영 2026-12-02: 1 × 60 약 25 ms · 3 × 60 약 590 ms)
    후보마다 1 × N 표를 따로 · 동시에 묻는다. 하나라도 못 받으면 예외(부르는 쪽이 지금처럼 대신한다)."""
    far = [f"{lng:.6f},{lat:.6f}" for lat, lng in targets]
    rest = ";".join(str(i) for i in range(1, len(far) + 1))
    query = f"sources={rest}&destinations=0" if reverse else f"sources=0&destinations={rest}"

    def one(end: tuple[float, float, float]) -> tuple[list[float | None], list[float | None]]:
        res = OSRM.table([f"{end[1]:.6f},{end[0]:.6f}", *far], query)
        durations = cast("list[list[float | None]]", res["durations"])
        distances = cast("list[list[float | None]]", res["distances"])
        if reverse:
            return [row[0] for row in durations], [row[0] for row in distances]
        return durations[0], distances[0]
    if len(ends) == 1:
        return [one(ends[0])]
    with ThreadPoolExecutor(max_workers=len(ends)) as pool:
        return list(pool.map(one, ends))


def _snap_pair(a: tuple[float, float], b: tuple[float, float]) -> tuple[tuple[float, float], tuple[float, float]]:
    """walk_path 의 OSRM 경로 끝점 둘: 두 끝의 길 후보(_snaps) 짝 가운데 걷는 초 + 끝점 → 후보 직선 초가 가장 작은 짝.
    후보가 없거나(둘 다 하나뿐) 표를 못 받으면 (a, b) 그대로."""
    starts, ends = _snaps(a), _snaps(b)
    if not starts and not ends:
        return a, b
    starts, ends = starts or [(a[0], a[1], 0.0)], ends or [(b[0], b[1], 0.0)]
    try:
        rows = _tables(starts, [(lat, lng) for lat, lng, _ in ends], reverse=False)
    except (OSError, ValueError, KeyError, IndexError, TypeError):
        return a, b
    costs = [(sec + (start[2] + end[2]) / WALK_SPEED, i, j)
             for i, (start, (secs, _)) in enumerate(zip(starts, rows)) for j, (end, sec) in enumerate(zip(ends, secs)) if sec is not None]
    if not costs:
        return a, b
    _, i, j = min(costs)
    return (starts[i][0], starts[i][1]), (ends[j][0], ends[j][1])


def _walk_ways(origin: tuple[float, float], nodes: list[Node], reverse: bool = False) -> dict[Node, list[tuple[float, Walk]]]:
    """Walking between a place and every way into each node (each exit of a station, or a bus stop):
    {node: [(OSRM 초, (seconds, metres, exit, lat, lng))]} — 못 가는 칸은 뺀다.
    place 쪽 끝을 붙일 길 후보가 여럿이면(_snaps) 노드 점마다 걷는 초 + place → 후보 직선 초가 가장 작은 후보의 값."""
    pts = [(n, p) for n in nodes for p in (_points(n[1]) if n[0] == "at" else [(BSTOPS[n[1]][1], BSTOPS[n[1]][2], "")])]
    ends = _snaps(origin) or [(origin[0], origin[1], 0.0)]
    try:
        rows = _tables(ends, [(p[0], p[1]) for _, p in pts], reverse)
        dur, dist = cast("list[float | None]", []), cast("list[float | None]", [])
        for i in range(len(pts)):
            ok = [(secs[i], metres[i], end[2]) for end, (secs, metres) in zip(ends, rows) if secs[i] is not None]
            best = min(ok, key=lambda row: cast("float", row[0]) + row[2] / WALK_SPEED) if ok else (None, None, 0.0)
            dur.append(best[0])
            dist.append(best[1])
    except (OSError, ValueError, KeyError, IndexError, TypeError):
        # no router: straight line × 1.3 at 1.2 m/s
        dist = [_meters(origin, p[:2]) * WALK_DETOUR for _, p in pts]
        dur = cast("list[float | None]", [m / WALK_SPEED for m in dist])   # OSRM 표는 못 가는 칸이 null
    found: dict[Node, list[tuple[float, Walk]]] = defaultdict(list)
    for (n, p), s, m in zip(pts, dur, dist):
        if s is not None:
            found[n].append((s, (round(s), round(m or 0), p[2], p[0], p[1])))
    return dict(found)


def _picked(origin: tuple[float, float], ways: dict[Node, list[tuple[float, Walk]]]) -> dict[Node, Walk]:
    """_walk_ways → 노드마다 걷기 하나(_pick_exit)."""
    return {n: _pick_exit(origin, w) for n, w in ways.items()}


def _walk_table(origin: tuple[float, float], nodes: list[Node], reverse: bool = False) -> dict[Node, Walk]:
    """Walking seconds between a place and each node (a station's best exit, or a bus stop):
    {node: (seconds, metres, exit, lat, lng)}."""
    return _picked(origin, _walk_ways(origin, nodes, reverse))


def _with_access(table: dict[Node, Walk]) -> dict[Node, Walk]:
    """길찾기의 출발 · 도착 걷기 표: 역(출구)까지 걷기에 땅 위 ↔ 승강장(STATION_ACCESS)을 더한다 — 미터는 그대로, 정류장은 그대로
    (2026-11-29 사용자 결정 — 전엔 갈아타기 · 경유지 역에서 목적지까지 걷기에만 들었다). 다시 찾은 걷기 한 구간(walk_leg)은 _walk_table 그대로."""
    return {n: (w[0] + STATION_ACCESS, *w[1:]) if n[0] == "at" else w for n, w in table.items()}


def _road_side(road: tuple[tuple[float, float], tuple[float, float]], p: tuple[float, float]) -> int:
    """p 가 큰길 선(두 점을 늘린 직선)의 왼쪽이면 1, 오른쪽이면 -1, 선에서 EXIT_SIDE_MIN_M 안이면 0."""
    (alat, alng), (blat, blng) = road
    k = math.cos(math.radians(alat))
    dx, dy = (blng - alng) * k, blat - alat
    px, py = (p[1] - alng) * k, p[0] - alat
    span = math.hypot(dx, dy)
    if span == 0:
        return 0
    cross = dx * py - dy * px
    if abs(cross) / span * 111320 < EXIT_SIDE_MIN_M:
        return 0
    return 1 if cross > 0 else -1


def _across(place: tuple[float, float], exit_pt: tuple[float, float]) -> bool:
    """출구가 place 에서 큰길 건너편인가(옆 큰길을 모르거나 멀면 False)."""
    road = EXIT_ROAD.get(exit_pt)
    if road is None or _meters(place, exit_pt) > EXIT_SIDE_NEAR_M:
        return False
    here, there = _road_side(road, place), _road_side(road, exit_pt)
    return here != 0 and there != 0 and here != there


def _pick_exit(place: tuple[float, float], ways: list[tuple[float, Walk]]) -> Walk:
    """한 역(정류장)으로 가는 걷기 가운데 하나: 가장 빠른 것. 다만 그와 EXIT_TIE_S 안으로 비기는 것 가운데
    place 에서 큰길 건너편인 출구는 빼고 고른다(다 건너편이면 가장 빠른 것). ways 는 (OSRM 초, 걷기)."""
    fastest = min(ways, key=lambda sw: sw[0])
    near = [sw for sw in ways if sw[0] <= fastest[0] + EXIT_TIE_S and not _across(place, (sw[1][3], sw[1][4]))]
    return min(near, key=lambda sw: sw[0])[1] if near else fastest[1]


def _inside_sec(line: str, sid: int, exit_pt: tuple[float, float]) -> float | None:
    """그 노선 승강장 → 출구 역 안 걷기 초(직선 × WALK_DETOUR ÷ WALK_SPEED — 역 안 통로 자료가 없다). 승강장 점을 모르면 None.
    승강장 방향 · 반 길이를 알면 승강장 선분에서 가장 가까운 곳부터 잰다(옆 출구는 옆 거리만), 모르면 가운데 점부터."""
    platform = PLATFORM.get((line, sid))
    if platform is None:
        return None
    direction, half = PLATFORM_DIR.get((line, sid)), PLATFORM_HALF.get((line, sid))
    if direction is None or half is None:
        return _meters(platform, exit_pt) * WALK_DETOUR / WALK_SPEED
    # 승강장 가운데 기준 동 · 북 m(_meters 와 같은 근사)
    east = math.radians(exit_pt[1] - platform[1]) * math.cos(math.radians((platform[0] + exit_pt[0]) / 2)) * 6371000
    north = math.radians(exit_pt[0] - platform[0]) * 6371000
    along = east * direction[0] + north * direction[1]
    across = north * direction[0] - east * direction[1]
    past = max(0.0, abs(along) - half)
    return math.hypot(past, across) * WALK_DETOUR / WALK_SPEED


def _repick(place: tuple[float, float], ways: list[tuple[float, Walk]], line: str, sid: int) -> tuple[int, Walk] | None:
    """한 역 출구들 가운데 땅 위 걷기 + 그 노선 승강장에서 역 안 걷기가 가장 빠른 것(큰길 건너편 비김 규칙은 _pick_exit 그대로)
    → (땅 위 초 + 역 안 초, 고른 걷기). 승강장 점을 모르거나 출구 걷기가 없으면 None(탐색의 STATION_ACCESS 그대로)."""
    if (line, sid) not in PLATFORM or not ways:   # 걷기 표에 없는 역(경유지 뒤를 다시 잰 걷기 등)도 그대로
        return None
    # 출구 번호가 같은 출구가 한 역에 둘 이상일 수 있어(서울역 1번 · 1호선 쪽과 공항철도 쪽) 자리(lat, lng)로 짝짓는다
    inside = {(w[3], w[4]): cast("float", _inside_sec(line, sid, (w[3], w[4]))) for _, w in ways}
    walk = _pick_exit(place, [(sec + inside[(w[3], w[4])], w) for sec, w in ways])
    return walk[0] + round(inside[(walk[3], walk[4])]), walk


def _platform_exits(rows: list[Row], start_ways: dict[Node, list[tuple[float, Walk]]], goal_ways: dict[Node, list[tuple[float, Walk]]],
                    origin: tuple[float, float], dest: tuple[float, float], t0: float) -> list[Row]:
    """길을 정한 뒤 첫 걷기(→ 타는 역) · 끝 걷기(내린 역 →)의 출구를 그 노선 승강장 기준으로 다시 고른다(2026-11-30 아테나 결정 A —
    종로3가 1호선에서 내려 인사동으로 가는데 5호선 쪽 5번 출구로 나갔다). 걷기 초는 땅 위 + 역 안(STATION_ACCESS 90초 대신),
    미터는 땅 위 그대로. 끝 걷기가 바뀌면 도착 시각도 그만큼, 첫 걷기가 바뀌면 떠날 때 · 첫 열차 기다림도 고친다 — 다만 첫 걷기가 늘어
    고른 열차를 놓치게 되면(기다림보다 더 늘면) 그 걷기는 그대로 둔다. 탐색 비용에는 넣지 않는다(작은 변경 먼저). rows 를 고쳐 그대로 돌려준다."""
    for r in rows:
        legs = r["legs"]
        if len(legs) < 2:
            continue
        first, ride = legs[0], legs[1]
        if first["type"] == "walk" and "to" in first and "point" in first and ride["type"] == "ride":
            sid = ride["stations"][0]
            picked = _repick(origin, start_ways.get(("at", sid), []), ride["line"], sid)
            if picked is not None:
                seconds, walk = picked
                grow = seconds - first["seconds"]
                if grow <= ride.get("wait", 0):
                    name = first["to"]
                    first.update(seconds=seconds, metres=walk[1], exit=walk[2], point=(walk[3], walk[4]),
                                 label=f"{name}역{f' {walk[2]}번 출구' if walk[2] else ''}까지")
                    ride["wait"] = ride.get("wait", 0) - grow
                    r["leave"] = max(t0, ride["_dep"] - seconds)
        last, ride = legs[-1], legs[-2]
        if last["type"] == "walk" and "from" in last and "point" in last and ride["type"] == "ride":
            sid = ride["stations"][-1]
            picked = _repick(dest, goal_ways.get(("at", sid), []), ride["line"], sid)
            if picked is not None:
                seconds, walk = picked
                name = last["from"]
                r["arrive"] += seconds - last["seconds"]
                last.update(seconds=seconds, metres=walk[1], exit=walk[2], point=(walk[3], walk[4]),
                            label=f"{name}역{f' {walk[2]}번 출구' if walk[2] else ''}에서 목적지까지")
    return rows


# ---- live trains ---------------------------------------------------------------------------

def _event_time(t: Row, field: str = "receivedAt") -> datetime | None:
    try:
        return datetime.strptime(str(t.get(field)), "%Y-%m-%d %H:%M:%S").replace(tzinfo=KST)
    except ValueError:
        return None


def _next_live(live: Live, line: str, at: int, toward: int, after: datetime) -> tuple[datetime, Row] | None:
    """The first live train on `line` leaving station `at` toward `toward` no earlier than `after`."""
    label = _label(line, at, toward)
    if not label:
        return None
    # stations upstream of `at` in this direction, with the seconds from leaving each to leaving `at`
    up, frontier = {at: 0}, [at]
    while frontier:
        nxt: list[int] = []
        for b in frontier:
            for a in ADJ[line][b]:
                if a not in up and _label(line, a, b) == label and (h := _hop(line, a, b)):
                    up[a] = up[b] + h
                    nxt.append(a)
        frontier = nxt
    best = cast("tuple[datetime, Row] | None", None)
    for t in live.get(line) or []:
        if t.get("direction") != label:
            continue
        x, ev = BY_NAME.get((line, _key(t.get("station", "")))), _event_time(t)
        if x not in up or ev is None:
            continue
        status = str(t.get("status", "")).replace(" ", "")
        leave_x = ev + timedelta(seconds={"도착": _stand(line), "진입": 25 + _stand(line)}.get(status, 0))
        if x == at and status == "출발":
            continue   # already gone
        end = BY_NAME.get((line, _key(t.get("destination", ""))))
        if end in up and up[end] < up[x]:
            continue   # it terminates before reaching `at`
        if not _train_goes(line, x, at, toward, end):
            continue   # 같은 방향 이름이어도 at → toward 로 안 가는 갈래(지선 · 다른 계통) 열차
        dep = leave_x + timedelta(seconds=up[x])
        if dep >= after and (best is None or dep < best[0]):
            best = (dep, t)
    return best


def _ride_end(line: str, destination: str) -> int | None:
    """탄 실시간 열차가 내려야 하는 역(행선지) — 모르면 · 계속 가면 None(그 너머로도 타고 간다).
    2호선 순환열차의 행선지 「성수」(위치 피드 「성수종착」)는 종착이 아니다: 성수에서 번호만 바꿔 계속 돈다(web/lib/ride-along.mts
    RING_SWAP_STATION — 2026-11-25 녹화 성수에서 끝난 번호 246 가운데 173 이 5분 안에 새 번호로 성수를 떠남). 종착으로 보면
    성수 너머로 가는 길이 「성수에서 내려 갈아타기 180초 · 다음 열차」가 됐다(2026-12-04 운영 건대입구 → 뚝섬 — 외선 열차가 다 「성수」행).
    성수지선 열차(신설동 → 성수)도 행선지가 같지만 성수에서 본선으로 이어 가는 길이 THROUGH 에 없어 거기서 내린다."""
    end = BY_NAME.get((line, _key(destination)))
    if line == "2호선" and end == BY_NAME.get((line, _key(RING_SWAP_STATION))) and "지선" not in destination:
        return None
    return end


def next_live_train(live: Live, line: str, at: int, toward: int, after: datetime) -> Row | None:
    """타고 가기 Live Activity(services/ride_activity.py): at 역을 toward 쪽으로 after 뒤에 떠날 첫 실시간 열차(길찾기와 같은 셈)."""
    found = _next_live(live, line, at, toward, after)
    return found[1] if found else None


class _Way(NamedTuple):
    """열차 한 대로 a → b 를 가는 길 하나."""
    label: str           # 방향 이름(위치 피드의 상행 · 하행 · 내선 · 외선)
    path: tuple[int, ...]   # a 부터 b 까지 서는 역
    seconds: int
    local: bool          # 방향 이름이 다 있다 — 역을 건너뛰는 급행 차례 · 지선 이음이 끼지 않아 정거장 수를 셀 수 있다


@lru_cache(maxsize=4096)
def _ways(line: str, a: int, b: int) -> tuple[_Way, ...]:
    """운행 계통에서 a 를 떠나 b 에 닿는 길들(같은 길은 하나로). 2호선 본선처럼 도는 노선은 두 방향이 다 나온다."""
    found: dict[tuple[int, ...], _Way] = {}
    for order, where in RUNS.get(line, ()):
        for start in where.get(a, ()):
            path = [a]
            for stop in order[start + 1:]:
                if stop == a:
                    break   # 한 바퀴 돌아왔다
                path.append(stop)
                if stop == b:
                    break
            if path[-1] != b or len(path) < 2 or tuple(path) in found:
                continue
            pairs = list(zip(path, path[1:]))
            hops = [hop for hop in (_hop(line, x, y) for x, y in pairs) if hop is not None]
            labels = [_label(line, x, y) for x, y in pairs]
            label = labels[0]
            if label is None or len(hops) != len(pairs) or any(name not in (label, None) for name in labels):
                continue
            found[tuple(path)] = _Way(label, tuple(path), sum(hops), None not in labels)
    return tuple(found.values())


def _ride_way(line: str, board: int, alight: int, seconds: float) -> _Way | None:
    """board 에서 타 alight 에서 내리는 길. 저장된 승차권에는 두 역과 타는 시간만 있어, 방향이 둘이면 타는 시간이 가까운 쪽으로 고른다
    (두 쪽 차이가 WAY_GAP 안이면 모른다 — None). 한 방향에서는 역마다 서는 차례(가장 긴 길)를 쓴다."""
    best: dict[str, _Way] = {}
    for way in _ways(line, board, alight):
        old = best.get(way.label)
        if old is None or (not way.local, -len(way.path)) < (not old.local, -len(old.path)):
            best[way.label] = way
    ranked = sorted(best.values(), key=lambda way: abs(way.seconds - seconds))
    if not ranked or (len(ranked) > 1 and abs(ranked[1].seconds - seconds) - abs(ranked[0].seconds - seconds) < WAY_GAP):
        return None
    return ranked[0]


def _reaches(line: str, way: _Way, end: int | None) -> bool:
    """행선지 end 인 열차가 way 의 내릴 역까지 가나(모르는 행선지는 거르지 않는다 — 고른 뒤 boarding_train 이 모름으로 본다)."""
    if end is None or end == way.path[-1]:
        return True
    return end not in way.path and _runs_in_order(line, (way.path[0], way.path[-1], end))


def boarding_train(live: Live, line: str, board: int, alight: int, seconds: float, after: datetime) -> tuple[int, int] | None:
    """매일 출근길 알림(services/commute_alert.py): board 역에서 after 뒤에 처음 탈 열차가 (지금 있는 역, board 까지 남은 정거장).
    seconds 는 board → alight 타는 시간. 확실하지 않으면 None — 급행 · 행선지를 모르는 열차 · 이미 그 역에 있는 열차 · 갈래마다 정거장 수가
    다른 자리 · 2호선에서 열차와 타는 역 사이에 성수가 끼는 자리(번호가 바뀌어 같은 열차인지 모른다)."""
    way = _ride_way(line, board, alight, seconds)
    if way is None:
        return None
    trains = [row for row in live.get(line) or [] if _reaches(line, way, _ride_end(line, str(row.get("destination", ""))))]
    found = _next_live({line: trains}, line, board, way.path[1], after)
    if found is None:
        return None
    train = found[1]
    at, status = station_id(line, str(train.get("station", ""))), str(train.get("status", "")).replace(" ", "")
    if at is None or train.get("express") or station_id(line, str(train.get("destination", ""))) is None or status not in ("진입", "도착", "출발", "전역출발"):
        return None
    ahead = 0
    if status == "전역출발":   # 그 역이 아니라 앞 역을 떠났다는 소식 — 앞 역에 있는 것으로 센다
        before = [stop for stop in ADJ[line] if _label(line, stop, at) == way.label]
        if len(before) != 1:
            return None
        if at == board:
            return before[0], 1
        ahead, last = 1, before[0]
    else:
        last = at
    if at == board:
        return None
    paths = [up.path for up in _ways(line, at, board) if up.local and up.label == way.label]
    longest = max(paths, key=len, default=())   # 역마다 서는 차례 — 나머지는 그 역 몇을 건너뛰는 급행 차례여야 한다(아니면 갈래)
    if not longest or any(not set(path) <= set(longest) for path in paths):
        return None
    if line == "2호선" and station_id(line, RING_SWAP_STATION) in longest[0 if ahead else 1:]:
        return None
    return last, len(longest) - 1 + ahead


def _web_timing(line: str) -> tuple[float, int]:
    """웹 지도가 지금 쓰는 그 노선의 (pace, 역에 서 있는 초) — web/trains/plan.mts dayTiming · alightNews 와 같은 값.
    웹은 밤마다 다시 배운 live-timing.json 을 받으므로(deploy/deploy.sh) 그 파일이 있으면 그것을, 없으면 data/ 의 것을 본다."""
    timing = journey_data.read_fresh(LIVE_TIMING) or _timing
    tm = {**timing["default"], **timing["lines"].get(line, {})}
    return tm["pace"], max(15, tm["zone"] - 10)


def _web_hop(line: str, a: int, b: int, pace: float) -> int | None:
    """a 역을 떠나 이웃 b 역을 떠날 때까지의 초 — web/trains/plan.mts hopSeconds 와 같은 값 · 같은 반올림(.5 는 올림).
    길찾기의 _hop(data/journey.json)은 옛 시간표로 만든 값이라 쌓이면 웹과 몇 분 어긋난다(2026-12-17 3호선 지축 → 교대 377초)."""
    edges = cast("dict[str, dict[str, int]]", journey_data.read_fresh(journey_data.EDGE_TIMES) or {}).get("edges", {})
    run = edges.get(f"{line}:{min(a, b)}:{max(a, b)}")
    return math.floor(pace * (run + 30) + 0.5) if run else None


def alight_time(line: str, row: Row, stations: list[int], now: datetime) -> datetime | None:
    """타고 가기(services/ride_activity.py): 탄 실시간 열차 row 가 구간 stations(탄 역 → 내릴 역)의 내릴 역에 닿을 시각.
    웹 · 앱 카드(web/lib/ride-along.mts alightMs)와 같은 규칙 · 같은 값이라 한쪽을 고치면 같이 고친다.
    마지막 소식 + 서 있는 시간 + 남은 역 사이 시간. 종착역에서 출발을 기다리는 열차(departsAt)는 그때 떠난다.
    「전역 출발」은 그 역이 아니라 앞 역을 떠났다는 소식이다. 다음 역 소식이 아직 없으면 다음 역 도착을 지금보다 앞으로 잡지 않는다. 급행(역 사이 시간이 완행 기준) · 구간 밖 · 모르는 역 사이 · 어디쯤인지
    모르는 상태(「운행 중」)면 None."""
    at, event = BY_NAME.get((line, _key(str(row.get("station", ""))))), _event_time(row)
    status = str(row.get("status", "")).replace(" ", "")
    pace, stand = _web_timing(line)
    waits = {"진입": 25 + stand, "도착": stand, "출발": 0, "전역출발": 0}   # 소식부터 그 역(전역출발은 앞 역)을 떠날 때까지
    if row.get("express") or event is None or at not in stations or status not in waits:
        return None
    event = min(event, now)   # 앞선 시각이 섞여 온다 — 지금으로 본다(stabilize 와 같다)
    where = stations.index(at) - (1 if status == "전역출발" else 0)
    if where < 0:
        return None   # 탄 역에 아직 안 온 열차
    if where == len(stations) - 1:
        return max(now, event + timedelta(seconds=25)) if status == "진입" else event
    hops = [_web_hop(line, a, b, pace) for a, b in zip(stations[where:], stations[where + 1:])]
    known = [hop for hop in hops if hop is not None]
    if len(known) != len(hops):
        return None
    leave = event + timedelta(seconds=waits[status])
    departs = _event_time(row, "departsAt") if status == "도착" else None
    if departs is not None:
        leave = max(leave, departs)
    return max(now, leave + timedelta(seconds=known[0])) + timedelta(seconds=sum(known[1:]))


def station_id(line: str, name: str) -> int | None:
    """노선 · 역 이름(실시간 자료의 이름) → 역 번호(모르면 None)."""
    return BY_NAME.get((line, _key(name)))


def station_name(station: int) -> str | None:
    """역 번호 → 지금 이름(모르면 None)."""
    node = STATIONS.get(station)
    return str(node["name"]) if node else None


# ---- search --------------------------------------------------------------------------------

def _unhook_kept(pts: list[list[float]], min_leg: float = 12.0) -> list[int]:
    """Indices (in order) of the [lng, lat] path's vertices to keep: drop vertices where it doubles back
    (legs within ~30° of each other, one of them min_leg or longer), and repeated points — 번호로 돌려줘
    walk_path 가 길 위 구간(road)을 최종 path 기준으로 센다."""
    idx = [i for i, q in enumerate(pts) if i == 0 or q != pts[i - 1]]

    def near(q: list[float], r: list[float], m: float = 12.0) -> bool:
        return math.hypot((q[0] - r[0]) * math.cos(math.radians(r[1])), q[1] - r[1]) * 111320 < m
    # once the path is within 12 m of where it ends, go straight there (it curled round an exit to
    # reach the footway point OSRM snapped it to); the same from where it starts.
    # 12 m 안에 처음(시작은 마지막) 들어온 점은 남긴다 — 그 점까지 지우면 끝 점 · 시작 점과 그 밖의 점이 직선으로 이어져
    # 이음이 건물 위로 길어진다(2026-11-07 시청 덕수궁길: 11 m 옆 길에 붙은 점을 지워 59 m 직선). 남기면 이음은 12 m 를 넘지 않는다
    if len(idx) > 2:
        end = next(i for i in range(len(idx)) if near(pts[idx[i]], pts[idx[-1]]))
        if end == 0:
            idx = [idx[0], idx[-1]]
        elif end < len(idx) - 1:
            idx = idx[:end + 1] + [idx[-1]]
        start = max(i for i in range(len(idx)) if near(pts[idx[i]], pts[idx[0]]))
        if start == len(idx) - 1:
            idx = [idx[0], idx[-1]]
        elif start > 0:
            idx = [idx[0]] + idx[start:]
    changed = True
    while changed and len(idx) > 2:
        changed = False
        for i in range(1, len(idx) - 1):
            p, q, r = pts[idx[i - 1]], pts[idx[i]], pts[idx[i + 1]]
            k = math.cos(math.radians(q[1]))
            ax, ay = (p[0] - q[0]) * k, p[1] - q[1]
            bx, by = (r[0] - q[0]) * k, r[1] - q[1]
            la, lb = math.hypot(ax, ay) * 111320, math.hypot(bx, by) * 111320
            if la < 0.5 or lb < 0.5 or max(la, lb) < min_leg:
                continue
            if (ax * bx + ay * by) / (math.hypot(ax, ay) * math.hypot(bx, by)) > 0.85:
                del idx[i]
                changed = True
                break
    return idx


# walk_path 의 답: (그릴 길, 초, 미터, 길 위 구간, 회전 목록 | 모름)
WalkPath = tuple[list[list[float]], int, int, list[int], "list[Turn] | None"]


def _path_turns(route: Row, path: list[list[float]], kept: list[int], road: list[int]) -> list[Turn] | None:
    """OSRM 의 회전 자리를 그릴 길(path)의 번호로 옮겨 회전 목록으로. 그릴 때 뺀 점(끝에서 감긴 곳 · 갔다 되돌아온 곳)의 회전은 같이 빠진다.
    회전을 못 읽어도 길은 그대로 쓴다 — 그때는 None."""
    try:
        where = {k: p for p, k in enumerate(kept)}
        return turns(path, road, [(where[k + 1], came, name) for k, came, name in step_marks(route) if k + 1 in where])   # 길의 0번은 OSRM 길 앞의 시작 점
    except (KeyError, IndexError, TypeError):
        return None


def _with_turns(leg: Row, found: list[Turn] | None) -> Row:
    """걷기 구간에 회전 목록 칸(turns)을 붙인다 — 모르면 칸을 만들지 않는다(옛 화면 · 앱은 이 칸을 모른다)."""
    if found is not None:
        leg["turns"] = found
    return leg


def walk_path(a: tuple[float, float], b: tuple[float, float]) -> WalkPath:
    """OSRM foot route a→b: ([[lng, lat], ...], seconds, metres, road, turns); a straight line when unavailable.
    road = [i, j]: path[i] … path[j] 가 OSRM 길을 따라가는 부분, path[0]→path[i] · path[j]→path[-1] 은 길 밖 직선 이음
    (내 위치 → 가장 가까운 길 · 길 → 끝 점 — 웹이 흐리게 그린다, 2026-11-07). 길 위 마디가 하나도 없으면(직선 하나 · 두 점으로 접힘) [0, 0].
    metres: 그릴 길(path)의 길이 — OSRM distance 는 길 밖 이음이 빠지고 path 에서 뺀 감긴 곳이 들어, 회전까지의 거리가 총 거리보다 길었다(2027-01-02).
    turns: 좌 · 우회전 목록(_path_turns — 2026-12-18). 모르면 None(응답에 칸이 없다), 꺾는 곳이 없으면 []."""
    try:
        route = OSRM.route(*_snap_pair(a, b))   # 막다른 길 끝에 붙어 돌아가지 않게 두 끝을 붙일 길을 고른다(_snaps)
        # from the very point to the very point (OSRM starts and ends where it snapped them onto a
        # footway), without the hook where it ran past an exit or stop and came back to it
        coords = route["geometry"]["coordinates"]
        pts = [[a[1], a[0]], *coords, [b[1], b[0]]]
        n = len(coords)
        kept = _unhook_kept(pts)
        # 길 위 점: OSRM 의 점(1 … n). 시작 · 끝 점이 OSRM 첫 · 끝 점과 같으면(이미 길 위) 그 점도 — 겹친 점은 하나만 남는다
        lo, hi = (0 if n and pts[0] == pts[1] else 1), (n + 1 if n and pts[n + 1] == pts[n] else n)
        on_road = [p for p, k in enumerate(kept) if lo <= k <= hi]
        road = [on_road[0], on_road[-1]] if on_road and on_road[0] < on_road[-1] else [0, 0]
        path = [pts[k] for k in kept]
        return path, round(route["duration"]), round(path_metres(path)), road, _path_turns(route, path, kept, road)
    except (OSError, ValueError, KeyError, IndexError):
        m = _meters(a, b) * 1.3
        return [[a[1], a[0]], [b[1], b[0]]], round(m / 1.2), round(m), [0, 0], None


def _measured(walk: WalkPath) -> bool:
    """walk_path 가 OSRM 의 실제 길인지(못 불러 직선으로 대신한 답은 길 위 구간도 회전도 없다)."""
    return walk[3] != [0, 0] or walk[4] is not None


def _fmt(ts: float) -> str:
    return datetime.fromtimestamp(ts, KST).strftime("%H:%M")


def _node_name(n: Node) -> str:
    return STATIONS[n[1]]["name"] if n[0] == "at" else BSTOPS[n[1]][0]


def _search(t0: datetime, start: dict[Node, Walk], goal: dict[Node, Walk], live: Live, penalty: int,
            banned: frozenset[Node] = frozenset(), modes: frozenset[str] = frozenset({"subway", "bus"}),
            ceiling: float = math.inf, toward: tuple[float, float] | None = None, walk_weight: float = 1.0,
            start_margin: float = 0.0, arrivals: BusTimes | None = None, only: frozenset[Node] | None = None,
            stop_at: float = math.inf, cancelled: Callable[[], bool] | None = None) -> Row | None:
    """arrivals: 정류장 실시간 도착(_bus_board) — 없으면 버스는 시간표로. only: 이 지하철 노선 · (버스, 타는 정류장)만 탄다(찾은 길의 시각 다시 맞추기 — _with_bus_live).
    stop_at: 이 시각(time.time())을 넘기면 찾다 말고 None — 요청이 이미 끝난 탐색이 일꾼을 붙잡지 않게.
    cancelled: 참이 되면 stop_at 전이라도 찾다 말고 None — 응답을 이미 보낸 요청(스트림을 닫음)의 탐색(services/journey.py 취소 깃발).
    start_margin: 출발 자리에서 바로 타는 버스에도 둘 여유 초(경유지까지 탈것으로 온 뒤 구간 — plan_via). 보통은 0.
    walk_weight: 걷는 초(출발 · 도착 · 갈아타며 걷기)를 비용에 이만큼 곱해 넣는다(LESS_WALK_WEIGHT — 시각은 실제 초 그대로).
    A* (Dijkstra when `toward`, the destination, is not given) over stations ("at", sid), bus stops ("bs", stop) and subway riding states
    (line, from, to, end); cost = arrival time (epoch seconds) + a penalty per boarding after the first.
    ("at"/"bs", id) is getting off there; ("at"/"bs", id, "w") is arriving on foot, which may board
    but neither walks on (no chains of walks) nor ends the trip. The A* bound: 버스가 들면 _least_seconds(도착지까지 아무리 빨라도 걸리는 초 —
    직선거리보다 훨씬 바짝 붙어 펼치는 자리가 크게 준다 · 2026-12-28), 지하철만이면 the straight line to
    the destination at ASTAR_SPEED, faster than anything runs (GTX-A averages ~28 m/s)."""
    T0 = t0.timestamp()
    day0 = t0.replace(hour=0, minute=0, second=0, microsecond=0).timestamp()
    heap, best, back, tick = cast("list[tuple[float, int, int, float, Node]]", []), cast("dict[Node, tuple[float, float]]", {}), cast("dict[Node, tuple[str, Node | None, Row]]", {}), [0]
    bbest = [math.inf] * len(BSTOPS)   # best cost per bus stop, to turn down most bus pushes cheaply
    scanned: dict[tuple[int, float], tuple[int, float]] = {}   # (pattern, trip start) → (from position, cost offset)
    ahead: dict[int, tuple[int, float, float]] = {}   # 패턴 → 마지막으로 훑은 버스 (탄 자리, 운행 시작 + 비용 덧셈, 배율)

    hcache: dict[Node, float] = {}
    least = _least_seconds(start, goal, "subway" in modes, t0.hour, _day_kind(day0)) if toward is not None and "bus" in modes else None
    fastest = _bus_back(t0.hour, _day_kind(day0))[0] if "bus" in modes else []
    limit = min(ceiling, T0 + MAX_TRIP)   # 비용 + 하한이 이보다 크면 넣지 않는다(꺼내도 거기서 끝난다). 도착지에 닿으면 그 비용으로 줄인다

    def h(s: Node) -> float:
        if toward is None or s[0] == "goal":
            return 0.0
        if least is not None:
            if s[0] == "bs":
                return least[0][cast("int", s[1])]
            sid = cast("int", s[1] if s[0] == "at" else s[2])
            return least[1].get(sid, least[2])
        k = (s[0], s[1]) if s[0] in ("at", "bs") else ("at", s[2])
        v = hcache.get(k)
        if v is None:
            if k[0] == "at":
                n = STATIONS[k[1]]
                v = _meters((n["lat"], n["lon"]), toward) / ASTAR_SPEED
            else:
                v = _meters((BSTOPS[k[1]][1], BSTOPS[k[1]][2]), toward) / ASTAR_SPEED
            hcache[k] = v
        return v

    def push(s: Node, c: float, t: float, info: tuple[str, Node | None, Row], ch: int) -> None:
        nonlocal limit
        if c < best.get(s, (math.inf,))[0]:
            bound = c + h(s)
            if bound > limit:
                return
            if s[0] == "goal":
                limit = c
            best[s] = (c, t)
            if len(s) == 2 and s[0] == "bs":
                bbest[s[1]] = c
            back[s] = info
            tick[0] += 1
            heapq.heappush(heap, (bound, ch, tick[0], c, s))

    for node, w in start.items():
        if node[0] == "stay":   # 경유지 역에서 내리지 않고 같은 열차로 계속(plan_via — ("stay", 노선, 앞 역, 경유지 역, 종점)): 기다림 · 환승 없이 다음 역부터
            _, line, a, b, end = node
            label = _label(line, a, b)
            for c_ in (ADJ[line][b] if "subway" in modes and b != end else ()):
                hop = _hop(line, b, c_)
                if c_ != a and hop and not (label and _label(line, b, c_) not in (label, None)) and _rides_on(line, a, b, c_):
                    push((line, b, c_, end), T0 + hop, T0 + hop, ("board", None, {"departs": T0, "train": None, "ready": T0, "stay": True}), 0)
            continue
        if node[0] == "bstay":   # 경유지 정류장에서 내리지 않고 같은 버스로 계속(plan_via — ("bstay", 패턴, 운행 시작 epoch, 배율, 내린 자리)): 시간표를 다시 찾지 않는다
            _, pi, base, scale, k = node
            p, here = BPATS[pi], base + BPATS[pi]["t"][k] * scale
            for j in (range(k + 1, len(p["s"])) if "bus" in modes else ()):
                if not _alights(pi, j):
                    continue
                arr = base + p["t"][j] * scale
                push(("bs", p["s"][j]), arr, arr, ("bus", None, {"p": pi, "k": k, "j": j, "base": base, "sc": scale, "departs": here, "ready": here,
                                                                "stay": True}), 0)
            continue
        if node[0] == "bs" and "bus" not in modes or node[0] == "at" and "subway" not in modes:
            continue
        push((*node, "w"), T0 + w[0] * walk_weight, T0 + w[0], ("start", None, {"w": w}), 0)
    finish, pops = False, 0
    while heap:
        pops += 1
        if not pops & 1023 and (time.time() > stop_at or cancelled is not None and cancelled()):   # 시계 · 취소는 1024번에 한 번만 본다
            return None
        _bound, changes, _, cost, s = heapq.heappop(heap)
        if best[s][0] < cost:
            continue
        t = best[s][1]
        if s == ("goal",):
            finish = True
            break
        kind = back[s][0]
        if kind in ("alight", "bus") and s in goal:   # walk to the goal straight off a train or bus
            g = goal[s]
            push(("goal",), cost + g[0] * walk_weight, t + g[0], ("end", s, {"w": g}), changes)
        if s[0] == "at":
            sid = s[1]
            if "subway" in modes:
                for line in STATIONS[sid]["lines"]:
                    if (line, sid) in banned or (line,) in banned or only is not None and (line,) not in only:
                        continue
                    change = _data["transfer"].get(str(sid), _data["defaultTransfer"]) if kind == "alight" else 0   # 같은 역 지하철 갈아타기 초
                    ready = t + change
                    pen = 0 if kind == "start" else penalty
                    ready_dt = datetime.fromtimestamp(ready, KST)
                    came = cast("Node", back[s][1]) if kind == "alight" else None   # 내리기 전에 탄 구간 (노선, 앞 역, 이 역, 종점)
                    for b in ADJ[line][sid]:
                        hop = _hop(line, sid, b)
                        if not hop:
                            continue
                        lv = _next_live(live, line, sid, b, ready_dt) if ready - T0 < REALTIME_HORIZON else None
                        if lv:
                            dep, train = lv[0].timestamp(), lv[1]
                        elif came is not None and came[0] == line and _turns_back(line, came[1], sid, b):
                            # 반대로 갔다가 같은 노선으로 되돌아오며 갈아타기는 갈아탈 열차가 실시간으로 확인될 때만(2026-11-04 사용자 결정 —
                            # 독산 → 금천구청 → 급행 서울이 급행 기다림을 기본 간격 절반 4분으로 셈해 앞섰다)
                            continue
                        else:
                            gap = _headway(line, _label(line, sid, b), ready_dt)
                            if gap is None:
                                continue   # no trains at that hour
                            dep, train = ready + gap / 2, None
                        end = _ride_end(line, train.get("destination", "")) if train else None
                        if end == sid:
                            continue
                        arr = dep + hop
                        push((line, sid, b, end), cost + (arr - t) + pen, arr,
                             ("board", s, {"departs": dep, "train": train, "ready": ready, **({"transfer": change} if kind == "alight" else {})}),
                             changes + (kind != "start"))
            if kind == "alight" and "bus" in modes:
                for stop, m, pt in STATION_BUS.get(sid, ()):
                    w = _walk_sec(m) + STATION_ACCESS
                    push(("bs", stop, "w"), cost + w * walk_weight, t + w, ("walk", s, {"seconds": w, "metres": round(m * WALK_DETOUR), "access": STATION_ACCESS, "a": pt,
                                                                     "b": (BSTOPS[stop][1], BSTOPS[stop][2]),
                                                                     "exit": EXIT_REF.get((sid, stop), "")}), changes)
        elif s[0] == "bs":
            stop = s[1]
            if "bus" in modes:
                pen = 0 if kind == "start" else penalty
                ready = t - day0 + (start_margin if kind == "start" else BUS_CHANGE_MARGIN)
                for pi, k in BUS_AT.get(stop, ()):
                    p = BPATS[pi]
                    if ("bus", p["r"]) in banned or ("bus", p["r"], stop) in banned or only is not None and ("bus", p["r"], stop) not in only:
                        continue
                    extra, pt = cost - t + pen, p["t"]
                    # 이미 훑은 이 노선 버스가 여기서도 종점에서도 앞서면(이제 탈 차가 가장 빨리 달려도) 그 사이 어디도 더 낫게 닿지 못한다 — 시간표를 찾지 않는다
                    led = ahead.get(pi)
                    if led and led[0] <= k:
                        lead = day0 + ready + extra - led[1] - pt[k] * led[2]
                        if lead >= 0 and lead >= (pt[-1] - pt[k]) * (led[2] - fastest[pi]):
                            continue
                    nxt = _bus_board(pi, k, ready, day0, arrivals)
                    if not nxt:
                        continue
                    st, scale, dep, now_live = nxt
                    base, ps = day0 + st, p["s"]
                    # this very bus already boarded upstream at no higher cost: what lies ahead is done
                    seen_ = scanned.get((pi, st))
                    if seen_ and seen_[0] <= k and seen_[1] <= extra:
                        continue
                    scanned[(pi, st)] = (k, extra)
                    ahead[pi] = (k, base + extra, scale)
                    for j in range(k + 1, len(ps)):
                        arr = base + pt[j] * scale
                        if arr + extra < bbest[ps[j]] and _alights(pi, j):
                            push(("bs", ps[j]), arr + extra, arr,
                                 ("bus", s, {"p": pi, "k": k, "j": j, "base": base, "sc": scale, "departs": day0 + dep, "ready": t, "live": now_live}), changes + (kind != "start"))
            if kind == "bus":
                for j, m in BUS_WALK[stop]:
                    w = _walk_sec(m)
                    push(("bs", j, "w"), cost + w * walk_weight, t + w, ("walk", s, {"seconds": w, "metres": round(m * WALK_DETOUR),
                         "a": (BSTOPS[stop][1], BSTOPS[stop][2]), "b": (BSTOPS[j][1], BSTOPS[j][2])}), changes)
                if "subway" in modes:
                    for sid, m, pt in BUS_STATION.get(stop, ()):
                        w = _walk_sec(m) + STATION_ACCESS
                        push(("at", sid, "w"), cost + w * walk_weight, t + w, ("walk", s, {"seconds": w, "metres": round(m * WALK_DETOUR),
                             "access": STATION_ACCESS, "a": (BSTOPS[stop][1], BSTOPS[stop][2]), "b": pt,
                             "exit": EXIT_REF.get((sid, stop), "")}), changes)
        else:
            line, a, b, end = s
            push(("at", b), cost, t, ("alight", s, {}), changes)
            # ride on, same direction and along a real service (THROUGH); a live train goes no further than its destination
            label = _label(line, a, b)
            for c_ in (ADJ[line][b] if b != end else ()):
                if c_ == a or (label and _label(line, b, c_) not in (label, None)) or not _rides_on(line, a, b, c_):
                    continue
                hop = _hop(line, b, c_)
                if hop:
                    push((line, b, c_, end), cost + hop, t + hop, ("ride", s, {}), changes)
    if not finish:
        return None

    path, s = cast("list[tuple[str, Node, Row]]", []), cast("Node | None", ("goal",))
    while s is not None:
        kind, prev, info = back[s]
        path.append((kind, s, info))
        s = prev
    path.reverse()
    legs: list[Row] = []
    for kind, s, info in path:
        if kind == "start":
            sec_, m, ex, lat, lng = info["w"]
            name = _node_name(s)
            legs.append({"type": "walk", "seconds": sec_, "metres": m, "exit": ex, "to": name, "point": (lat, lng),
                         "label": f"{name}역{f' {ex}번 출구' if ex else ''}까지" if s[0] == "at" else f"{name} 정류장까지"})
        elif kind == "end":
            sec_, m, ex, lat, lng = info["w"]
            node = cast("Node", back[s][1])   # end 의 앞은 늘 있다
            name = _node_name(node)
            legs.append({"type": "walk", "seconds": sec_, "metres": m, "exit": ex, "from": name, "point": (lat, lng),
                         "label": f"{name}역{f' {ex}번 출구' if ex else ''}에서 목적지까지" if node[0] == "at" else f"{name} 정류장에서 목적지까지"})
        elif kind == "walk":
            prev = cast("Node", back[s][1])   # walk 의 앞은 늘 있다
            legs.append({"type": "walk", "seconds": info["seconds"], "metres": info["metres"], "exit": info.get("exit", ""),
                         "label": f"{_node_name(prev)}{'역' if prev[0] == 'at' else ' 정류장'}에서 {_node_name(s)}{'역' if s[0] == 'at' else ' 정류장'}으로",
                         "a": info["a"], "b": info["b"], "_rough": info.get("access", 0)})
        elif kind == "board":
            train = info["train"]
            legs.append({"type": "ride", "line": s[0], "from": STATIONS[s[1]]["name"], "departs": _fmt(info["departs"]),
                         "direction": _label(s[0], s[1], s[2]), "stops": 1, "realtime": bool(train),
                         "trainNo": train.get("trainNo") if train else None,
                         "destination": (train.get("destination") if train else None),
                         "trainNow": f"{train.get('station')} {train.get('status')}" if train else None,
                         "wait": round(info["departs"] - info["ready"]), "stations": [s[1], s[2]],
                         # 바로 앞도 지하철이고 같은 역에서 갈아타면 탐색이 ready 에 더한 갈아타기 초 — 웹이 분 단위 시각 대신 이 값으로 걷기를 잰다
                         **({"transfer": info["transfer"]} if "transfer" in info else {}),
                         "_dep": info["departs"], "_ban": [(s[0], s[1]), (s[0],)], **({"_stay": True} if info.get("stay") else {})})
        elif kind == "ride":
            legs[-1]["stops"] += 1
            legs[-1]["stations"].append(s[2])
            # 첫 역 쌍의 방향을 dirs 가 모르면(9호선 노량진 → 다음 역 · 2026-11-08 운영 시험) 같은 구간 뒤 쌍으로 — 웹은 방향이 없으면 곧 올 열차를 못 고른다
            legs[-1]["direction"] = legs[-1]["direction"] or _label(s[0], s[1], s[2])
        elif kind == "alight":
            legs[-1]["to"] = STATIONS[s[1]]["name"]   # s is ("at", station) here
            legs[-1]["arrives"] = _fmt(best[s][1])
        elif kind == "bus":
            p = BPATS[info["p"]]
            route, rkind = BROUTES[p["r"]]
            ids = p["s"][info["k"]:info["j"] + 1]
            legs.append({"type": "bus", "route": route, "kind": rkind, "color": BUS_COLORS.get(rkind, "#3d5bab"),
                         "from": BSTOPS[ids[0]][0], "to": BSTOPS[ids[-1]][0], "departs": _fmt(info["departs"]),
                         "arrives": _fmt(best[s][1]), "stops": len(ids) - 1, "wait": round(info["departs"] - info["ready"]),
                         "realtime": bool(info.get("live")), "toward": BSTOPS[p["s"][-1]][0],
                         "path": _bus_path(info["p"], info["k"], info["j"]), "shaped": _bus_shaped(info["p"]),
                         **_seoul_ids(info["p"], info["k"], info["j"]),
                         "_dep": info["departs"], "_arr": best[s][1], "_ban": [("bus", p["r"], ids[0]), ("bus", p["r"])], "_stop": ids[-1],
                         "_run": (info["p"], info["base"], info["sc"], info["j"]), "_at": info["k"], **({"_stay": True} if info.get("stay") else {})})
    transit = [l for l in legs if l["type"] != "walk"]
    leave = transit[0]["_dep"] - (legs[0]["seconds"] if legs[0]["type"] == "walk" else 0) if transit else T0
    return {"legs": legs, "leave": max(T0, leave), "arrive": best[("goal",)][1]}


def _signature(r: Row) -> tuple[Any, ...]:
    return tuple((l.get("line") or l.get("route"), l["from"], l["to"]) for l in r["legs"] if l["type"] != "walk")


def _search_job(args: Job, stop_at: float = math.inf, cancelled: Callable[[], bool] | None = None) -> Row | None:   # pyright: ignore[reportUnusedFunction] — services/journey.py 가 일꾼에 넘긴다
    """일꾼 프로세스가 부르는 탐색 하나(모듈 함수라야 forkserver 로 피클된다). stop_at · cancelled: _search 와 같다."""
    return _search(*args, stop_at=stop_at, cancelled=cancelled)


def _kind(r: Row) -> str:
    """subway, bus or mixed: what a plan rides."""
    ks = {l["type"] for l in r["legs"] if l["type"] != "walk"}
    return "mixed" if len(ks) > 1 else "bus" if ks == {"bus"} else "subway"


def _transfers(r: Row) -> int:
    return sum(l["type"] != "walk" for l in r["legs"]) - 1


def _walking(r: Row) -> int:
    return sum(l["seconds"] for l in r["legs"] if l["type"] == "walk")


def _walk_metres(r: Row) -> float:
    """걷기 구간 미터 합 — 화면이 구간마다 보여 주는 걷는 거리(같은 역 지하철 갈아타기는 걷기 구간이 아니라 안 든다)."""
    return sum(l["metres"] for l in r["legs"] if l["type"] == "walk")


def _ride_key(r: Row) -> tuple[Any, ...]:
    """같은 두 정류장 사이를 타는 길은 한 가지(버스 번호만 다르면 묶는다)."""
    return tuple((l["type"], l.get("line") or "", l["from"], l["to"]) for l in r["legs"] if l["type"] != "walk")


def _worth(r: Row) -> tuple[float, int, int, int]:
    """길의 좋고 나쁨(모두 작을수록 좋다): 도착 분 · 환승 · 걷는 분 · 걷는 거리(100 m) — 화면에서 차이가 보이는 만큼만 가른다."""
    return (r["arrive"] // 60, _transfers(r), round(_walking(r) / 60), round(_walk_metres(r) / 100))


def _undominated(found: list[Row]) -> list[Row]:
    """같은 종류 안에서 도착 · 환승 · 걷기(분 · 거리)가 모두 다른 길보다 나을 게 없는 길은 뺀다(넷이 다 같으면 둘 다 남긴다)."""
    worth = [(_kind(r), _worth(r)) for r in found]
    return [r for r, (kind, mine) in zip(found, worth)
            if not any(other_kind == kind and other != mine and all(o <= m for o, m in zip(other, mine)) for other_kind, other in worth)]


def _pick_shown(plans: list[Row]) -> list[Row]:
    """도착 차례로 놓인 plans 에서 보여 줄 MAX_PLANS 개: 태그 붙은 길(가장 빠른 · 환승 적은 · 덜 걷는 · 걸어가기)을 먼저 남기고
    나머지는 일찍 닿는 차례 — 남긴 것의 차례는 그대로(늦게 닿는 '환승 적은 길'이 잘리지 않게)."""
    keep = sorted(range(len(plans)), key=lambda i: (plans[i]["tag"] == "", plans[i]["_arrive"]))[:MAX_PLANS]
    return [plans[i] for i in sorted(keep)]


def _calm_first(plans: list[Row]) -> list[Row]:
    """도착 차례로 놓인 plans 에서 가장 빠른 탈것 길보다 NEAR_ARRIVE 안으로 늦은 탈것 길끼리만 도착 + 환승(하나에 TRANSFER_PENALTY) + 걷는 초
    차례로 바꿔 놓는다. 걸어가기와 그보다 늦은 길은 자리 그대로."""
    rides = [i for i, p in enumerate(plans) if p["kind"] != "walk"]
    if not rides:
        return plans
    limit = min(plans[i]["_arrive"] for i in rides) + NEAR_ARRIVE
    near = [i for i in rides if plans[i]["_arrive"] <= limit]
    out = list(plans)
    for i, p in zip(near, sorted((plans[i] for i in near), key=lambda p: p["_arrive"] + p["transfers"] * TRANSFER_PENALTY + _walking(p))):
        out[i] = p
    return out


def _easy_first(plans: list[Row]) -> list[Row]:
    """환승이 MAX_EASY_TRANSFERS 넘는 길을 맨 뒤로 — 그 안끼리 · 나머지끼리 차례와 태그는 그대로.
    고르기(_pick_shown) 뒤에 보여 주는 차례만 바꾼다. 환승이 적은 탈것 길이 하나도 없으면 차례 그대로 — 몇 시간짜리 걸어가기가 탈것 앞에 오지 않게."""
    if not any(p.get("kind") != "walk" and p["transfers"] <= MAX_EASY_TRANSFERS for p in plans):
        return plans
    return sorted(plans, key=lambda p: p["transfers"] > MAX_EASY_TRANSFERS)   # sorted 는 안정 정렬


def _walk_competes(arrives: list[float], walk_sec: int, t0: float) -> bool:
    """걷기가 탈것과 겨룰 만한지: 탈것 길이 없거나, 걷기가 가장 빨리 닿는 탈것보다 10분 넘게 늦지 않으면.
    (걸어가기를 보여 줄지가 아니라, 걷기보다 늦은 탈것 길을 뺄지 · 경유지 앞뒤 구간을 걷기로 대신할지를 가른다)"""
    return not arrives or walk_sec <= min(arrives) - t0 + 10 * 60


class _BatchStream:
    """run_batch(탐색 목록 → 결과 목록)를 SearchStream 처럼 쓰기: 기다릴 때 그때까지 받은 것을 한꺼번에 돌린다
    (시험 대역 · 일꾼 풀이 없을 때). stop_at 은 run_batch 가 예산(seconds)으로 대신한다."""

    def __init__(self, run_batch: Callable[[list[Job], float], list[Row | None]]):
        self.run_batch = run_batch
        self.waiting: list[tuple[int, Job]] = []
        self.ready: list[tuple[int, Row | None]] = []
        self.next_id = 0

    def submit(self, job: Job, stop_at: float) -> int:
        self.next_id += 1
        self.waiting.append((self.next_id, job))
        return self.next_id

    def next(self, timeout: float) -> tuple[int, Row | None] | None:
        if not self.ready and self.waiting:
            ids = [i for i, _job in self.waiting]
            self.ready = list(zip(ids, self.run_batch([job for _i, job in self.waiting], timeout)))
            self.waiting = []
        return self.ready.pop(0) if self.ready else None

    def close(self) -> None:
        self.waiting, self.ready = [], []


def _gather(when: datetime, start: dict[Node, Walk], goal: dict[Node, Walk], dest: tuple[float, float], live: Live,
            stream: SearchStream, workers: int, seconds: float, grace: float = 0.0, on_found: Callable[[list[Row]], None] | None = None) -> tuple[list[Row], int]:
    """탐색 결과 모으기 → (가장 빠른 것보다 ROUTE_SLACK 안에 닿는 길들, 탐색 수). seconds: 이 모으기의 예산(상한).
    grace: 예산이 끝날 때까지 길을 하나도 못 찾았으면 돌고 있는 탐색을 이만큼 더 기다린다(새 탐색은 더 넣지 않는다).
    on_found: 노선을 빼지 않은 첫 탐색들이 끝난 뒤로 길을 찾을 때마다 그때까지 찾은 길로 부른다(버스 실시간 도착을 탐색과 나란히 묻기 — _BusLive.ask)."""
    both, subway, bus = frozenset({"subway", "bus"}), frozenset({"subway"}), frozenset({"bus"})

    # Many routes: the fastest by each mode, then, breadth first, the same search with one more
    # line (or bus route) of an earlier result barred — each of those finds the next best way
    # round it. Kept: different rides, arriving at most ROUTE_SLACK after the fastest; bounded in searches
    # and time.
    # 탐색은 끝나는 대로 받되(2026-11-09 — 묶음의 가장 느린 탐색을 기다리지 않는다) 결과는 낸 차례대로만 반영한다(2026-12-28):
    # 다음에 돌릴 탐색 · 도착 상한 · 그만둘 때가 앞 차례 결과로만 정해져, 서버가 바빠 끝나는 차례가 바뀌어도 같은 탐색을 돌고 같은 답이 나온다.
    # 시간(seconds)은 안전장치다 — 넘기면 그때까지 이어진 앞 차례에 이미 끝난 뒤 차례까지 더해 답한다.
    got: list[tuple[int, Row]] = []   # (낸 차례, 결과)
    early: dict[int, Row | None] = {}   # 앞 차례가 아직 안 끝나 기다리는 결과
    turn = 0   # 다음에 반영할 차례
    seen_sigs, tried = cast("set[tuple[Any, ...]]", set()), cast("set[tuple[frozenset[str], frozenset[Node], int, float]]", set())
    t_start, best_arrive = time.monotonic(), math.inf
    end = t_start + seconds
    # 줄 한 칸: (탈것, 뺀 노선, 환승 벌점, 걷기 가중치)
    less_walk: tuple[frozenset[str], frozenset[Node], int, float] = (subway, frozenset(), TIE_PENALTY, LESS_WALK_WEIGHT)   # 덜 걷는 길(지하철만 — 싸다)
    # 버스 든 덜 걷는 길(2026-12-03 사용자 결정): 버스로 한두 정거장 타서 역 · 목적지까지 걷기를 줄이는 길은 노선을 빼고 다시 찾기로는 안 나온다
    less_walk_bus: list[tuple[frozenset[str], frozenset[Node], int, float]] = [
        (both, frozenset(), TIE_PENALTY, LESS_WALK_WEIGHT), (bus, frozenset(), TIE_PENALTY, LESS_WALK_WEIGHT)]
    firsts: list[tuple[frozenset[str], frozenset[Node], int, float]] = [
        (both, frozenset(), TIE_PENALTY, 1.0), (both, frozenset(), FEW_TRANSFERS_PENALTY, 1.0), less_walk]
    if BUS:
        # 지하철만 탐색을 맨 앞에(2026-11-27): 버스 든 탐색 1회는 수백 ms, 지하철만은 수십 ms 라 동시 요청이 몰려도
        # 요청마다 첫 차례(rank 0)로 이것부터 끝나 '경로 없음'이 되지 않는다(동시 8개 재현 — 계획서 20261127 route-budget).
        # 덜 걷는 길도 지하철만이라 바로 뒤에 — 버스 든 탐색이 예산을 다 써도 돈다
        # 버스 든 덜 걷는 길 둘은 그 뒤에 — 앞의 다섯이 먼저 일꾼을 잡는다(노선을 빼고 다시 찾기보다는 앞)
        firsts = [(subway, frozenset(), TIE_PENALTY, 1.0), less_walk, *firsts[:2], (bus, frozenset(), TIE_PENALTY, 1.0), *less_walk_bus]
    # 줄에 넣을 때 도착 시각 상한도 같이 정한다 — 낼 때의 가장 빠른 도착으로 정하면 낸 때에 따라 달라진다
    queue: list[tuple[tuple[frozenset[str], frozenset[Node], int, float], float]] = [(item, math.inf) for item in firsts]
    searches = 0
    running: dict[int, int] = {}   # 스트림 번호 → 낸 차례
    asked: list[tuple[frozenset[str], frozenset[Node], int, float]] = []   # 낸 차례 → 탐색
    firsts_left = len(queue)   # 아직 반영하지 않은 첫 탐색

    def keep(order: int, r: Row | None) -> bool:
        """쓸 만한 결과(가장 빠른 것보다 ROUTE_SLACK 안)면 모은다."""
        nonlocal best_arrive
        if r is None or r["arrive"] > best_arrive + ROUTE_SLACK:
            return False
        _modes, _banned, pen, weight = asked[order]
        r["_cost"] = (pen, weight)   # 시각을 다시 맞출 때 같은 기준으로(_with_bus_live)
        got.append((order, r))
        best_arrive = min(best_arrive, r["arrive"])
        seen_sigs.add(_signature(r))
        return True

    try:
        while len(seen_sigs) < MAX_FOUND:
            now = time.monotonic()
            wait_until = end if seen_sigs or any(early.values()) else end + grace
            while now < end and queue and len(running) < max(1, workers) * 2 and searches < MAX_SEARCHES:   # 일꾼 0(차례로)도 둘씩
                item, ceiling = queue.pop(0)
                if item in tried:
                    continue
                tried.add(item)
                modes, banned, pen, weight = item
                job = (when, start, goal, live, pen, banned, modes, ceiling, dest, weight, 0.0)
                running[stream.submit(job, time.time() + (wait_until - now))] = searches
                asked.append(item)
                searches += 1
            if not running or now >= wait_until:
                break
            done = stream.next(wait_until - now)
            if done is None:   # 기다리는 동안 끝난 것이 없다
                break
            early[running.pop(done[0])] = done[1]
            while turn in early and len(seen_sigs) < MAX_FOUND:
                r, (modes, banned, _pen, _weight) = early.pop(turn), asked[turn]
                useful = keep(turn, r)
                turn += 1
                if not banned:
                    firsts_left -= 1
                if on_found and firsts_left <= 0:
                    on_found([row for _order, row in got])
                if r is None or not useful or len(banned) >= 3:
                    continue
                # 노선을 뺀 탐색은 걷기 가중치 1 이라 비용이 곧 시각 + 벌점 — 이보다 늦으면 아래 ROUTE_SLACK 이 어차피 거른다
                ceiling = best_arrive + ROUTE_SLACK + 2 * TRANSFER_PENALTY
                for l in r["legs"]:   # route around each line or bus of this one
                    if l["type"] != "walk":
                        queue.append(((modes, banned | {l["_ban"][1]}, TIE_PENALTY, 1.0), ceiling))
    finally:
        stream.close()
    for order in sorted(early):   # 시간이 다 돼 앞 차례를 못 기다린 결과도 버리지 않는다
        keep(order, early[order])
    found: list[Row] = []
    sigs: set[tuple[Any, ...]] = set()
    for _order, r in got:
        if r["arrive"] <= best_arrive + ROUTE_SLACK and _signature(r) not in sigs:
            sigs.add(_signature(r))
            found.append(r)
    return found, searches


def _bus_boards(rows: list[Row], when: datetime) -> list[str]:
    """그 길들이 REALTIME_HORIZON 안에 타는, 실시간을 붙일 수 있는 정류장(_bus_live_key) — 이른 승차부터."""
    boards: list[tuple[float, str]] = []
    for r in rows:
        for l in r["legs"]:
            if l["type"] == "bus" and l["_dep"] - when.timestamp() < REALTIME_HORIZON:
                pi, _base, _scale, _j = l["_run"]
                key = _bus_live_key(pi, l["_at"])
                if key:
                    boards.append((l["_dep"], key[0]))
    return list(dict.fromkeys(ars for _dep, ars in sorted(boards)))


class _BusLive:
    """검색 하나의 버스 실시간 도착: 탐색이 도는 동안 뒤에서 묻고(ask), 탐색이 끝나면 받은 것을 쓴다(times).
    ask_stops(정류장들) 는 스스로 기다리는 상한이 있고 오류를 내지 않는다(RegionArrivals.coming). None 이면 묻지 않는다."""

    def __init__(self, ask_stops: Callable[[list[str]], BusTimes] | None, when: datetime):
        self.ask_stops, self.when = ask_stops, when
        self.got: BusTimes = {}
        self.asked: list[str] = []
        self.threads: list[threading.Thread] = []

    def ask(self, rows: list[Row]) -> None:
        """아직 안 물은 승차 정류장을 묻는다 — 검색 하나에 모두 합쳐 BUS_LIVE_STOPS 곳까지."""
        if self.ask_stops is None or len(self.asked) >= BUS_LIVE_STOPS:
            return
        stops = [ars for ars in _bus_boards(rows, self.when) if ars not in self.asked][:BUS_LIVE_STOPS - len(self.asked)]
        if stops:
            self.asked += stops
            thread = threading.Thread(target=self._run, args=(self.ask_stops, stops), daemon=True)
            self.threads.append(thread)
            thread.start()

    def _run(self, ask_stops: Callable[[list[str]], BusTimes], stops: list[str]) -> None:
        self.got.update(ask_stops(stops))

    def times(self, rows: list[Row]) -> BusTimes:
        if not self.asked:   # 첫 탐색들이 예산 안에 다 끝나지 않아 아직 묻지 않았으면 지금
            self.ask(rows)
        for thread in self.threads:
            thread.join()
        return self.got


def _same_ride(leg: Row) -> set[Node]:
    """이 탈것 구간 대신 탈 수 있는 것(_search only): 지하철은 그 노선, 버스는 타는 정류장에서 내리는 정류장까지 가는 모든 노선 —
    고른 버스가 실시간으로 늦으면 같은 정류장에 먼저 오는 다른 번호로 바꾼다."""
    if leg["type"] != "bus":
        return {leg["_ban"][1]}
    board, alight = BPATS[leg["_run"][0]]["s"][leg["_at"]], leg["_stop"]
    rides: set[Node] = {leg["_ban"][0]}
    for pi, k in BUS_AT.get(board, ()):
        stops = BPATS[pi]["s"]
        if any(stops[j] == alight and _alights(pi, j) for j in range(k + 1, len(stops))):
            rides.add(("bus", BPATS[pi]["r"], board))
    return rides


def _with_bus_live(found: list[Row], arrivals: BusTimes, when: datetime, start: dict[Node, Walk], goal: dict[Node, Walk],
                   dest: tuple[float, float], live: Live, run_batch: Callable[[list[Job], float], list[Row | None]]) -> list[Row]:
    """실시간 도착이 온 정류장에서 버스를 타는 길마다, 그 길이 탄 지하철 노선 · 같은 두 정류장 사이 버스(_same_ride)만으로 다시 찾아 시각을 맞춘다(뒤 갈아타기까지 따라 밀린다).
    모든 길을 다시 찾지 않는다 — 버스 든 탐색 하나가 0.1~0.75초(2026-12-28)이고, 묻지 않은 정류장의 시간표 버스로 옮겨 갈 뿐이다.
    시간 안에 못 맞춘 길은 시간표 그대로 둔다. 다 돌았는데 길이 없으면(막차가 이미 지나갔다) 뺀다."""
    def touched(r: Row) -> bool:
        keys = [_bus_live_key(l["_run"][0], l["_at"]) for l in r["legs"] if l["type"] == "bus"]
        return any(key and key[1] in arrivals.get(key[0], {}) for key in keys)

    again = [i for i, r in enumerate(found) if touched(r)] if arrivals else []
    if not again:
        return found
    jobs: list[Job] = [(when, start, goal, live, found[i]["_cost"][0], frozenset(), frozenset({"subway", "bus"}), math.inf, dest, found[i]["_cost"][1], 0.0,
             arrivals, frozenset(ride for l in found[i]["legs"] if l["type"] != "walk" for ride in _same_ride(l))) for i in again]
    begin = time.monotonic()
    results = run_batch(jobs, BUS_LIVE_SECONDS)
    in_time = time.monotonic() - begin < BUS_LIVE_SECONDS and any(results)   # 하나도 없으면 일꾼이 죽은 것일 수 있다
    fixed = dict(zip(again, results))
    rows: list[Row] = []
    sigs: set[tuple[Any, ...]] = set()
    for i, r in enumerate(found):
        row = fixed.get(i) or (None if i in fixed and in_time else r)
        if row is not None and _signature(row) not in sigs:
            sigs.add(_signature(row))
            rows.append(row)
    best = min((r["arrive"] for r in rows), default=math.inf)
    return [r for r in rows if r["arrive"] <= best + ROUTE_SLACK]


def _distinct(found: list[Row]) -> list[Row]:
    """같은 두 정류장 사이 버스는 한 길로 묶고(_grouped) 같은 종류에서 나을 게 없는 길은 뺀다."""
    return _undominated(_grouped(found))


def _grouped(found: list[Row]) -> list[Row]:
    """같은 두 정류장 사이 버스는 한 길(먼저 닿는 것 + 다른 번호는 alts)."""
    # buses between the same two stops are one way to go: keep the first to arrive, list the others
    groups: dict[tuple[Any, ...], Row] = {}
    for r in sorted(found, key=lambda r: r["arrive"]):
        key = _ride_key(r)
        if key not in groups:
            groups[key] = r
            continue
        kept = [l for l in groups[key]["legs"] if l["type"] != "walk"]
        for k, l in zip(kept, [l for l in r["legs"] if l["type"] != "walk"]):
            if l["type"] == "bus" and l["route"] != k["route"] and l["route"] not in k.setdefault("alts", []):
                k["alts"].append(l["route"])
    return list(groups.values())


def _walk_ends(legs: list[Row], i: int, origin: tuple[float, float], dest: tuple[float, float]) -> tuple[tuple[float, float], tuple[float, float], bool]:
    """걷기 legs[i] 의 그릴 끝 (a, b, 버스 끝 때문에 탐색 때 끝에서 STOP_MOVED_M 넘게 옮겨졌나). 버스와 이어지면 그 버스 선의 끝 ·
    처음(정류장이 선 위에 있다 — KTDB 의 사분의 일은 좌표가 반올림이라 정류장 좌표로 잇으면 ~100 m 떨어졌다, 643 사당역 132 m)."""
    leg = legs[i]
    if "a" in leg:
        a, b = cast("tuple[float, float]", leg["a"]), cast("tuple[float, float]", leg["b"])
    elif "to" in leg:
        a, b = origin, cast("tuple[float, float]", leg["point"])
    else:
        a, b = cast("tuple[float, float]", leg["point"]), dest
    moved = False
    nxt, prv = (legs[i + 1] if i + 1 < len(legs) else None), (legs[i - 1] if i else None)
    if nxt and nxt["type"] == "bus" and nxt.get("path"):
        there = (nxt["path"][0][1], nxt["path"][0][0])
        moved, b = _meters(b, there) > STOP_MOVED_M, there
    if prv and prv["type"] == "bus" and prv.get("path"):
        there = (prv["path"][-1][1], prv["path"][-1][0])
        moved, a = moved or _meters(a, there) > STOP_MOVED_M, there
    return a, b, moved


def _bus_stop_walks(rows: list[Row], origin: tuple[float, float], dest: tuple[float, float], t0: float) -> list[Row]:
    """걷기마다 그릴 길을 재서 미터를 그 길의 길이로 맞춘다(2027-01-02 — 회전까지의 거리가 구간 거리보다 길었다). 실제 길을 못 받으면 그대로.
    초는 둘만 다시 잰다: 버스 선 끝이 탐색 때 걷기 끝과 다른 걷기(_stop_point 가 바른 쪽 서울 정류장으로 옮긴 곳 — 2026-11-30 사용자 결정 A)와
    탐색이 직선으로 어림한 갈아타기 걷기(_rough = 더할 역 오르내리기 초). 마지막 걷기면 도착 시각도 그만큼, 다음이 탈것이면 그 기다림에서 빼고
    (첫 걷기는 떠날 때도) — 늘어 고른 탈것을 놓치게 되면(기다림보다 더 늘면) 초는 그대로 둔다(_platform_exits 와 같은 규칙). 잰 길은 _shaped 가 쓴다.
    rows 를 고쳐 그대로 돌려준다."""
    walks: dict[tuple[Pt, Pt], WalkPath] = {}   # 여러 길이 같은 걷기를 쓴다 — 한 번만 잰다
    for r in rows:
        legs = r["legs"]
        for i, leg in enumerate(legs):
            if leg["type"] != "walk":
                continue
            a, b, moved = _walk_ends(legs, i, origin, dest)
            walk = walks.get((a, b)) or walks.setdefault((a, b), walk_path(a, b))
            path, seconds, metres, road, found = walk
            leg["_walk"] = (path, road, found)
            real = _measured(walk)
            if real:
                leg["metres"] = metres
            if not moved and not (real and "_rough" in leg):
                continue
            seconds += leg.get("_rough", 0)
            grow = seconds - leg["seconds"]
            nxt = legs[i + 1] if i + 1 < len(legs) else None
            ridden = any(l["type"] != "walk" for l in legs[:i])   # 갈아타며 걷기 — 버스를 탈 여유(BUS_CHANGE_MARGIN)를 남긴다
            if nxt is None:
                r["arrive"] += grow
            elif nxt["type"] != "walk" and grow <= nxt.get("wait", 0) - (BUS_CHANGE_MARGIN if nxt["type"] == "bus" and ridden else 0):
                nxt["wait"] = nxt.get("wait", 0) - grow
                if i == 0:
                    r["leave"] = max(t0, nxt["_dep"] - seconds)
            else:
                continue
            leg.update(seconds=seconds, metres=metres)
    return rows


def _shaped(found: list[Row], origin: tuple[float, float], dest: tuple[float, float], when: datetime,
            goal: dict[Node, Walk] | None = None) -> list[Row]:
    """길들 → 응답의 plans 칸(태그 · 걷기 모양 · 분 · 환승 …, 차례를 고를 때 쓰는 _arrive 붙임). goal: 목적지 걷기 표 — 마지막 탈것의 다른 버스 후보를 가를 때."""
    transfers, walked = _transfers, _walk_metres
    # tags: the fastest, the fewest changes, the least walking — 한 길이 여럿에 들면 다 붙인다(2026-12-03 사용자 결정 · 응답 tags, 옛 tag 는 그 첫째)
    # 덜 걷는 길은 걷는 미터 합으로(화면에 보이는 거리 — 걷는 초에는 역 안 오르내리기가 들어 화면의 거리와 어긋났다)
    tags: dict[int, list[str]] = {}
    if found:
        for tag, rank in (("가장 빠른 길", lambda r: (r["arrive"], transfers(r))),  # pyright: ignore[reportUnknownLambdaType, reportUnknownArgumentType, reportUnknownVariableType] — 순위 람다(r 은 결과 한 줄 Row) — 실행 코드를 바꾸지 않고는 람다 인자에 타입을 못 준다
                         ("환승 적은 길", lambda r: (transfers(r), r["arrive"])),  # pyright: ignore[reportUnknownLambdaType, reportUnknownArgumentType] — 위와 같음
                         ("덜 걷는 길", lambda r: (walked(r), r["arrive"]))):  # pyright: ignore[reportUnknownLambdaType, reportUnknownArgumentType] — 위와 같음
            k = min(range(len(found)), key=lambda i: cast("tuple[float, float]", rank(found[i])))   # 순위 = (작을수록 앞, 동점 가르기)
            tags.setdefault(k, []).append(tag)
    tagged = [(tags.get(i, []), r) for i, r in enumerate(found)]

    plans: list[Row] = []
    for names, r in tagged:
        legs = r["legs"]
        first_ride = next((l for l in legs if l["type"] != "walk"), None)
        for i, l in enumerate(legs):
            if l["type"] == "walk":   # walking geometry — 버스와 이어지면 그 버스 선 끝에서(_walk_ends)
                measured = l.pop("_walk", None)   # _bus_stop_walks 가 이미 잰 길
                if measured is not None:
                    l["path"], l["road"], found_turns = measured
                else:
                    a, b, _ = _walk_ends(legs, i, origin, dest)
                    l["path"], _, _, l["road"], found_turns = walk_path(a, b)
                _with_turns(l, found_turns)
                l.pop("a", None)
                l.pop("b", None)
                l.pop("point", None)
                l.pop("_rough", None)
            else:
                if l["type"] == "bus" and l.get("_arr") is not None and not l.get("_stay"):   # 같은 구간 다른 버스는 보여 줄 길을 고른 뒤 _finish 에서 찾는다(타는 정류장 · 내리는 정류장 · 정류장에 닿은 때 · 떠난 때 · 닿은 때)
                    # 첫 탈것은 보이는 출발 일정(leaveBy)대로 가면 고른 버스가 떠나는 때에 정류장에 닿는다 — 탐색 때 닿은 때가 아니다
                    ready = l["_dep"] if l is first_ride else l["_dep"] - max(0, l["wait"] - BUS_CHANGE_MARGIN)   # 갈아탈 땐 다른 버스에도 같은 여유
                    # 앞 · 뒤가 지하철 갈아타기(걷기 하나 사이)면 그 역 — 옆 정류장 안내의 가까운 출구를 찾는 데 쓴다
                    before = legs[i - 2]["stations"][-1] if i >= 2 and legs[i - 1]["type"] == "walk" and legs[i - 2]["type"] == "ride" else None
                    after = legs[i + 2]["stations"][0] if i + 2 < len(legs) and legs[i + 1]["type"] == "walk" and legs[i + 2]["type"] == "ride" else None
                    last_ride = goal is not None and all(x["type"] == "walk" for x in legs[i + 1:])   # 뒤에 목적지까지 걷기만 남은 마지막 탈것
                    l["_alt"] = (l["_ban"][0][2], (*l.get("_via", ()), l["_stop"]), ready, l["_dep"], l["_arr"], before, after, r["arrive"] if last_ride else None)
                l.pop("_dep")
                l.pop("_ban")
                for k in ("_stop", "_run", "_at", "_stay", "_arr", "_via"):   # 경유지 역 · 정류장에서 이어 갈 자리 · 같은 차량 알아보기(plan_via) — 응답에는 안 싣는다
                    l.pop(k, None)
        transit = [l for l in legs if l["type"] != "walk"]
        plans.append({"tag": names[0] if names else "", "tags": names, "kind": _kind(r) if transit else "walk", "leaveBy": _fmt(r["leave"]), "arrives": _fmt(r["arrive"]),
                      "minutes": round((r["arrive"] - when.timestamp()) / 60), "transfers": max(0, len(transit) - 1),
                      "walkMinutes": round(sum(l["seconds"] for l in legs if l["type"] == "walk") / 60), "legs": legs,
                      "_arrive": r["arrive"]})
    return plans


def _nearby(stop: int) -> list[tuple[int, float]]:
    """그 정류장과 걸어서 이어지는 옆 정류장들: [(정류장, 미터)] — 그 정류장 자신이 맨 앞(0 m).
    이름이 같으면 ALT_SAME_NAME_M 까지, 다르면 ALT_OTHER_NAME_M 까지(걷기 1분 안팎)."""
    name = BSTOPS[stop][0] if stop < len(BSTOPS) else None
    near = [(j, m) for j, m in (BUS_WALK[stop] if stop < len(BUS_WALK) else ())
            if m <= (ALT_SAME_NAME_M if BSTOPS[j][0] == name else ALT_OTHER_NAME_M)]
    return [(stop, 0.0), *near]


_catalog_by_name: dict[str, list[tuple[float, float, str, str]]] = defaultdict(list)   # 정류장 이름 → [(lat, lng, id, 번호)]
for _row in cast("list[Row]", _catalog.get("stops", ())):
    _catalog_by_name[_row["name"]].append((_row["lat"], _row["lng"], str(_row["id"]), str(_row.get("arsId") or "")))


def _stop_ids(stop: int) -> tuple[str, str]:
    """탐색 자료 정류장 → (정류장 id, 정류장 번호). 같은 이름 가장 가까운 정류장(STOP_NUMBER_M 안)에서 찾고, 없으면 빈 글자."""
    name, lat, lng = BSTOPS[stop][:3]
    near = [(_meters((lat, lng), (la, lo)), sid, ars) for la, lo, sid, ars in _catalog_by_name.get(name, ())]
    best = min(near, default=None)
    return (best[1], best[2]) if best and best[0] <= STOP_NUMBER_M else ("", "")


def _board_ids(stop: int) -> tuple[str, str]:
    """서울 자료에 없는 노선의 탈 정류장 → (정류장 id, 번호) — 웹이 그 정류장 도착 정보에서 노선을 고른다.
    같은 이름 정류장 중 가장 가까운 것(옮기기 전 KTDB 좌표도 같이 본다)이 STOP_NUMBER_M 안이고, 다음 같은 이름 정류장보다 BOARD_GAP_M 넘게
    가까울 때만. 길 양쪽 같은 이름 둘이 비슷하게 가까우면 가까운 쪽이 틀린 때가 28% 라 비운다(서울 자료로 맞춘 운영 패턴으로 잰 값 ·
    이 규칙으로는 탈 자리 61% 를 채우고 2.6% 가 다르다 · 2026-11-08)."""
    name, lat, lng = BSTOPS[stop][:3]
    points = [(lat, lng), *((BSTOPS_RAW[stop],) if stop in BSTOPS_RAW else ())]
    near = sorted((min(_meters(point, (la, lo)) for point in points), sid, ars) for la, lo, sid, ars in _catalog_by_name.get(name, ()))
    if not near or near[0][0] > STOP_NUMBER_M or (len(near) > 1 and near[1][0] - near[0][0] < BOARD_GAP_M):
        return ("", "")
    return (near[0][1], near[0][2])


def _stop_note(stop: int, metres: float, sid: int | None) -> Row:
    """옆 정류장 안내: 이름 · 정류장 id · 번호 · 걷는 거리 · 걷는 분 · 갈아타는 역의 가까운 출구(자료가 있을 때만)."""
    stop_id, ars = _stop_ids(stop)
    note: Row = {"name": BSTOPS[stop][0], "metres": round(metres), "walkMinutes": max(1, round(_walk_sec(metres) / 60))}
    if stop_id:   # 같은 이름 다른 정류장을 가르는 번호
        note["id"], note["ars"] = stop_id, ars
    ref = EXIT_REF.get((sid, stop)) if sid is not None else None
    if ref:
        note["exit"] = ref
    return note


def _alternatives(alt: tuple[Any, ...], route: str, day0: float, goal: dict[Node, Walk] | None = None,
                  arrivals: BusTimes | None = None) -> list[Row]:
    """고른 버스 구간(alt = 타는 정류장, 지나 내리는 정류장들(경유지에서 이어 탔으면 경유 정류장 포함 · 차례대로), 정류장에 닿은 때, 떠난 때, 닿은 때,
    [앞 구간에서 내린 역 | None, 뒤 구간에서 탈 역 | None, 길이 목적지에 닿는 때 | None(마지막 탈것일 때만)])과 같은 구간을 가는 다른 노선(노선마다 가장 먼저 떠나는 한 대 · 먼저 떠나는 순 · MAX_ALTERNATIVES 개까지).
    타는 정류장 · (경유지 없는 구간의) 내리는 정류장은 걸어서 이어지는 옆 정류장도 된다 — 옆 정류장은 걷는 시간만큼 늦게 닿는 것으로 보고
    (이미 떠난 버스는 뺀다), 응답에 boardAt · alightAt(이름 · 정류장 번호 · 거리 · 출구)을 싣는다. 같은 정류장이면 칸이 없다.
    마지막 탈것(뒤에 목적지까지 걷기만 남음)이면 내리는 정류장 후보를 거리 대신 '내려서 목적지까지 걸어 닿는 때'로 가른다 —
    goal 표에 든 정류장 어디든, 닿는 때가 고른 길보다 ALT_ARRIVE_LATE 안이면 후보(응답 alightAt 에 목적지까지 걷는 분 destMinutes).
    arrivals: 고른 버스를 맞춘 것과 같은 실시간 도착 — 실시간으로 본 버스는 응답에 realtime: true."""
    from_stop, onward, ready, dep, arr = alt[:5]
    board_sid, alight_sid = (alt[5], alt[6]) if len(alt) >= 7 else (None, None)
    final = alt[7] if len(alt) >= 8 else None
    ends = _nearby(onward[-1]) if len(onward) == 1 else [(onward[-1], 0.0)]   # 경유지가 있으면 내리는 곳은 그 정류장 그대로
    tails: dict[int, int] = {}   # 내리는 정류장 → 거기서 목적지까지 걷는 초(마지막 탈것일 때만)
    if final is not None and goal:
        tails = {node[1]: walk[0] for node, walk in goal.items() if node[0] == "bs"}
        here = (BSTOPS[onward[-1]][1], BSTOPS[onward[-1]][2])
        ends = [*ends, *((stop, _meters(here, (BSTOPS[stop][1], BSTOPS[stop][2]))) for stop in tails if all(stop != e for e, _ in ends))]
    best: dict[str, tuple[float, float, float, str, int, float, int, float, bool]] = {}
    for board, board_m in _nearby(from_stop):
        for pi, k in BUS_AT.get(board, ()):
            p = BPATS[pi]
            name, rkind = BROUTES[p["r"]]
            if name == route:
                continue
            for end, end_m in ends:
                at, j = k, 0
                for stop in (*onward[:-1], end):   # 정류장들을 차례로 지나는가 — 마지막이 내리는 자리(j)
                    j = next((n for n in range(at + 1, len(p["s"])) if p["s"][n] == stop and _alights(pi, n)), -1)
                    if j < 0:
                        break
                    at = j
                nxt = _bus_board(pi, k, ready + (_walk_sec(board_m) if board_m else 0) - day0, day0, arrivals) if j > 0 else None
                if not nxt:
                    continue
                start, scale, left, now_live = nxt
                leaves, gets = day0 + left, day0 + start + p["t"][j] * scale
                if leaves > dep + ALT_DEPART_WITHIN:
                    continue
                if end in tails:   # 마지막 탈것: 내려서 목적지에 닿는 때로 본다
                    if gets + tails[end] > cast("float", final) + ALT_ARRIVE_LATE:   # tails 가 있으면 final 도 있다
                        continue
                elif gets + (_walk_sec(end_m) if end_m else 0) > arr + ALT_ARRIVE_LATE:
                    continue
                key = (leaves, gets, board_m + end_m)   # 같은 노선이 여럿이면 먼저 떠나는 것 · 같으면 덜 걷는 것
                if name not in best or key < best[name][:3]:
                    best[name] = (leaves, gets, board_m + end_m, BUS_COLORS.get(rkind, "#3d5bab"), board, board_m, end, end_m, now_live)
    ordered = sorted(best.items(), key=lambda item: item[1][:3])[:MAX_ALTERNATIVES]
    out: list[Row] = []
    for name, (leaves, gets, _w, color, board, board_m, end, end_m, now_live) in ordered:
        row: Row = {"route": name, "color": color, "departs": _fmt(leaves), "arrives": _fmt(gets), **({"realtime": True} if now_live else {})}
        if board != from_stop:
            row["boardAt"] = _stop_note(board, board_m, board_sid)
        if end != onward[-1]:
            row["alightAt"] = _stop_note(end, end_m, alight_sid)
            if end in tails:
                row["alightAt"]["destMinutes"] = round(tails[end] / 60)
        out.append(row)
    return out


def _finish(plans: list[Row], when: datetime, straight: float, searches: int, t_begin: float, goal: dict[Node, Walk] | None = None,
            arrivals: BusTimes | None = None) -> Row:
    """도착 차례 → 보여 줄 MAX_PLANS 개 → 도착이 비슷하면 환승 · 걷기 적은 길 앞으로 → 환승 많은 길 뒤로 → 응답."""
    plans.sort(key=lambda p: p["_arrive"])
    plans = _easy_first(_calm_first(_pick_shown(plans)))
    day0 = when.replace(hour=0, minute=0, second=0, microsecond=0).timestamp()
    for p in plans:
        del p["_arrive"]
        for l in p["legs"]:
            alt = l.pop("_alt", None)   # 버스 구간만(_shaped 가 달았다)
            if alt:
                found_alts = _alternatives(alt, l["route"], day0, goal, arrivals)
                if found_alts:
                    l["alternatives"] = found_alts
    out = {"ok": bool(plans), "at": when.strftime("%Y-%m-%d %H:%M"), "straightMetres": round(straight), "plans": plans,
           "searched": {"searches": searches, "seconds": round(time.monotonic() - t_begin, 1)}}
    if not plans:
        out["error"] = "이 시각에는 다니는 열차·버스가 없거나, 가까운 역·정류장에서 이어지는 경로를 찾지 못했어요."
    return out


def plan(origin: tuple[float, float], dest: tuple[float, float], when: datetime, live: Live,
         run_batch: Callable[[list[Job], float], list[Row | None]], workers: int,
         open_stream: Callable[[], SearchStream] | None = None, bus_arrivals: Callable[[list[str]], BusTimes] | None = None) -> Row:
    """run_batch(jobs, seconds): 탐색 여럿을 나란히(JourneyPlanner._run_batch), workers: 늘 workers*2 개씩 돌린다.
    open_stream: 끝나는 대로 받는 통로(JourneyPlanner.open_stream) — 없으면 run_batch 로 묶어 돌린다(_BatchStream).
    bus_arrivals: 정류장들 → 실시간 도착(RegionArrivals.coming) — 없으면 버스는 시간표로."""
    start_ways, goal_ways = _walk_ways(origin, _near_nodes(origin)), _walk_ways(dest, _near_nodes(dest), reverse=True)
    start, goal = _with_access(_picked(origin, start_ways)), _with_access(_picked(dest, goal_ways))
    straight = _meters(origin, dest)
    t_begin = time.monotonic()
    # close enough to just walk
    walk = walk_path(origin, dest) if straight < WALK_PLAN_M else None
    stream, bus_live = open_stream() if open_stream else _BatchStream(run_batch), _BusLive(bus_arrivals, when)
    found, searches = _gather(when, start, goal, dest, live, stream, workers, SEARCH_SECONDS, EMPTY_GRACE, bus_live.ask)
    arrivals = bus_live.times(found)
    found = _with_bus_live(found, arrivals, when, start, goal, dest, live, run_batch)
    found = _distinct(_platform_exits(found, start_ways, goal_ways, origin, dest, when.timestamp()))
    plans = _shaped(_undominated(_bus_stop_walks(found, origin, dest, when.timestamp())), origin, dest, when, goal)
    if walk and _measured(walk):   # 늘 하나(2026-12-23 사용자 요청) — 실제 길을 못 받았으면(OSRM 실패) 넣지 않는다
        path, sec, metres, road, found_turns = walk
        arrive = when.timestamp() + sec
        on_foot: Row = {"tag": "걸어가기", "tags": ["걸어가기"], "kind": "walk", "leaveBy": when.strftime("%H:%M"), "arrives": _fmt(arrive),
                        "minutes": round(sec / 60), "transfers": 0, "walkMinutes": round(sec / 60), "_arrive": arrive,
                        "legs": [_with_turns({"type": "walk", "seconds": sec, "metres": metres, "exit": "", "direct": True,
                                              "label": "목적지까지 걸어서", "path": path, "road": road}, found_turns)]}
        good_walk = straight < WALK_RIVAL_M and _walk_competes([p["_arrive"] for p in plans], sec, when.timestamp())
        plans.append(on_foot)
        if good_walk:   # riding that gets there later than walking is no use(걷기가 많이 늦거나 먼 길이면 탈것 길은 모두 그대로)
            # — 단 덜 걷는 탈것 길 하나는 걸어가기보다 늦어도 남긴다(2026-12-03 사용자 결정 「시간은 좀 걸려도 대중교통을 많이 타는 길」):
            # 걸어가기보다 걷는 거리가 짧을 때만, 이름표는 「덜 걷는 길」 하나로(걸어가기보다 늦은 길에 「가장 빠른 길」이 붙지 않게)
            spare = next((p for p in plans if "덜 걷는 길" in p["tags"] and p["_arrive"] >= on_foot["_arrive"]
                          and _walk_metres(p) < _walk_metres(on_foot)), None)
            if spare is not None:
                spare["tag"], spare["tags"] = "덜 걷는 길", ["덜 걷는 길"]
            plans = [p for p in plans if p is on_foot or p is spare or p["_arrive"] < on_foot["_arrive"]]
    return _finish(plans, when, straight, searches, t_begin, goal, arrivals)


def walk_leg(origin: tuple[float, float], dest: tuple[float, float] | None = None, station: int | None = None) -> Row | None:
    """걷기 한 구간만(타고 가기에서 길을 벗어났을 때 탈 것은 그대로 두고 걷는 길만 다시 — 2026-11-06 결정 D1). 거리 제한 없음.
    station: 그 역 출구 가운데 _walk_table · _pick_exit 가 고른 곳까지 — plan 의 첫 걷기와 같은 모양(to · exit · label).
    dest: 그 좌표까지 — plan 의 '걸어가기' 걷기와 같은 모양(direct). 모르는 역이면 None."""
    if station is not None:
        if station not in STATIONS:
            return None
        node = ("at", station)
        walk = _walk_table(origin, [node]).get(node)
        if walk is None:   # 걸어서 닿는 출구가 없다(OSRM 표가 모두 null)
            return None
        sec, metres, ex, lat, lng = walk
        name = STATIONS[station]["name"]
        walked = walk_path(origin, (lat, lng))
        path, _, length, road, found = walked
        if _measured(walked):
            metres = length   # 회전 거리와 같은 길로 잰 값
        return _with_turns({"type": "walk", "seconds": sec, "metres": metres, "exit": ex, "to": name,
                "label": f"{name}역{f' {ex}번 출구' if ex else ''}까지", "path": path, "road": road}, found)
    if dest is None:
        return None
    path, sec, metres, road, found = walk_path(origin, dest)
    return _with_turns({"type": "walk", "seconds": sec, "metres": metres, "exit": "", "direct": True, "label": "목적지까지 걸어서",
                        "path": path, "road": road}, found)


# ---- 경유지(via): 출발 → 경유지 길 몇 개 × 그 길이 닿은 시각부터 경유지 → 도착 가장 빠른 길(2026-10-29 사용자 결정 A) ----
VIA_FIRST = 4                 # 이어 붙일 앞 구간 길 수(종류마다 가장 빠른 것 먼저, 나머지는 일찍 닿는 차례)
VIA_FIRST_SHARE = 0.6         # 앞 구간 모으기가 쓸 탐색 예산 몫(나머지는 뒤 구간 — 둘 합쳐 SEARCH_SECONDS 를 넘지 않는다)
_MODES = {"subway": frozenset({"subway"}), "bus": frozenset({"bus"})}   # 앞 구간 종류 → 뒤 구간을 찾을 탈것(섞어 · 걷기는 둘 다)
# 경유지가 역 · 정류장이면 좌표까지 걷지 않고 그 역 · 정류장에서 갈아탄다(2026-10-29 사용자 결정). 장소 검색(카카오)의 '○○역' 좌표는
# 역 중심(capital-metro)에서 수십 m(청담 20 m)라 VIA_STATION_M 안이면 그 역, 아니고 정류장에서 VIA_STOP_M 안이면 그 정류장
VIA_STATION_M = 120
VIA_STOP_M = 40
VIA_STOP_PAIR_M = 150         # 경유 정류장과 이름이 같은 길 건너편 정류장도 같은 경유지


def _via_firsts(found: list[Row]) -> list[Row]:
    """이어 붙일 앞 구간 길(도착 차례 · 많아야 VIA_FIRST 개): 종류(지하철만 · 버스만 · 섞어)마다 가장 빨리 닿는 것을 먼저 넣고 나머지는 일찍 닿는 차례
    — 뒤 구간을 같은 탈것으로 찾아 붙이니 이어 붙인 길에도 지하철만 · 버스만 길이 남는다(조건 바꾸기)."""
    ordered = sorted(found, key=lambda r: r["arrive"])
    picked: list[Row] = []
    for kind in ("subway", "bus", "mixed"):
        first = next((r for r in ordered if _kind(r) == kind), None)
        if first is not None:
            picked.append(first)
    picked += [r for r in ordered if all(r is not p for p in picked)]
    return sorted(picked[:VIA_FIRST], key=lambda r: r["arrive"])


def _via_ready(r: Row) -> float:
    """앞 구간이 경유지에 닿은 뒤 뒤 구간을 찾을 시각: 지하철에서 내렸으면 그 역의 갈아타기 여유(탐색의 환승 시간 규칙과 같은 값)를 더한다."""
    rides = [l for l in r["legs"] if l["type"] != "walk"]
    if rides and rides[-1]["type"] == "ride":
        return r["arrive"] + _data["transfer"].get(str(rides[-1]["stations"][-1]), _data["defaultTransfer"])
    return r["arrive"]


def _walk_row(walk: WalkPath, a: tuple[float, float], b: tuple[float, float], t0: float, label: str) -> Row:
    """걸어서만 가는 구간 하나(탐색 결과와 같은 모양 — 걷기 모양은 _shaped 가 a · b 로 다시 잰다)."""
    _path, sec, metres, _road, _turns = walk
    return {"legs": [{"type": "walk", "seconds": sec, "metres": metres, "exit": "", "direct": True, "label": label, "a": a, "b": b}],
            "leave": t0, "arrive": t0 + sec}


def _via_nodes(via: tuple[float, float]) -> list[Node]:
    """경유지가 역 · 정류장이면 '닿으면 경유'인 자리들, 아니면 [] (좌표까지 걷는 지금 동작).
    역: 그 역 + 출구 가까운 정류장(STATION_BUS — 탐색의 역 ↔ 정류장 갈아타기와 같은 범위). 정류장: 그 정류장 + 길 건너 같은 이름 정류장."""
    sid = _near_stations(via)[0]
    if _meters(via, (STATIONS[sid]["lat"], STATIONS[sid]["lon"])) <= VIA_STATION_M:
        return [("at", sid)] + [("bs", stop) for stop, _m, _pt in STATION_BUS.get(sid, ())]
    near = _stops_near(via, VIA_STOP_M)
    if not near:
        return []
    name = BSTOPS[near[0][1]][0]
    return [("bs", i) for _m, i in _stops_near(via, VIA_STOP_PAIR_M) if BSTOPS[i][0] == name]


def _node_point(n: Node) -> Pt:
    return (STATIONS[n[1]]["lat"], STATIONS[n[1]]["lon"]) if n[0] == "at" else (BSTOPS[n[1]][1], BSTOPS[n[1]][2])


def _transfer_leg(a_node: Node, b_node: Node, seconds: int, metres: float, a: Pt, b: Pt, exit_ref: str = "") -> Row:
    """탐색 안 갈아타기 걷기 구간과 같은 모양(_search 의 walk)."""
    def named(n: Node) -> str:
        return f"{_node_name(n)}{'역' if n[0] == 'at' else ' 정류장'}"
    return {"type": "walk", "seconds": seconds, "metres": round(metres * WALK_DETOUR), "exit": exit_ref,
            "label": f"{named(a_node)}에서 {named(b_node)}으로", "a": a, "b": b,
            "_rough": STATION_ACCESS if "at" in (a_node[0], b_node[0]) else 0}


def _via_arrival(first: Row) -> Node | None:
    """앞 구간이 경유지 역 · 정류장에 닿은 자리(마지막에 탄 것에서 내린 곳). 걷기만 한 길이면 None."""
    rides = [l for l in first["legs"] if l["type"] != "walk"]
    if not rides:
        return None
    last = rides[-1]
    if last["type"] == "ride":
        return ("at", last["stations"][-1])
    return ("bs", last["_stop"]) if "_stop" in last else None


def _via_start(node: Node, first: Row) -> dict[Node, tuple[Walk, Row | None]]:
    """경유지 역 · 정류장에 내린 자리에서 뒤 구간을 시작할 곳 → (걷기, 보여 줄 갈아타기 구간 | 없음). 탐색 안 갈아타기 규칙 그대로:
    지하철에서 내렸으면 같은 열차로 계속(내리지 않음 — 기다림 · 환승 없이) · 그 역(갈아타기 시간) · 출구 가까운 정류장(걷기 + 오르내리기),
    버스에서 내렸으면 그 정류장(같은 버스도 바로 이어 탄다) · 이어 걷는 정류장 · 가까운 역."""
    out: dict[Node, tuple[Walk, Row | None]] = {}
    here = _node_point(node)
    if node[0] == "at":
        sid = node[1]
        last = [l for l in first["legs"] if l["type"] != "walk"][-1]
        if len(last["stations"]) >= 2:
            dest_name = last.get("destination")
            end = _ride_end(last["line"], dest_name) if dest_name else None
            out[("stay", last["line"], last["stations"][-2], sid, end)] = ((0, 0, "", *here), None)
        out[node] = ((_data["transfer"].get(str(sid), _data["defaultTransfer"]), 0, "", *here), None)
        for stop, m, pt in STATION_BUS.get(sid, ()):
            w, b = _walk_sec(m) + STATION_ACCESS, _node_point(("bs", stop))
            out[("bs", stop)] = ((w, round(m * WALK_DETOUR), "", *b), _transfer_leg(node, ("bs", stop), w, m, pt, b, EXIT_REF.get((sid, stop), "")))
        return out
    stop = node[1]
    last = [l for l in first["legs"] if l["type"] != "walk"][-1]
    if "_run" in last:   # 같은 버스로 계속 — 운행 · 내린 자리를 그대로 넘긴다(도착 시각으로 시간표를 다시 찾으면 소수 배율 반올림에 그 차를 놓친다)
        out[("bstay", *last["_run"])] = ((0, 0, "", *here), None)
    out[node] = ((0, 0, "", *here), None)
    for j, m in BUS_WALK[stop] if stop < len(BUS_WALK) else ():
        w, b = _walk_sec(m), _node_point(("bs", j))
        out.setdefault(("bs", j), ((w, round(m * WALK_DETOUR), "", *b), _transfer_leg(node, ("bs", j), w, m, here, b)))
    for sid, m, pt in BUS_STATION.get(stop, ()):
        w = _walk_sec(m) + STATION_ACCESS
        out.setdefault(("at", sid), ((w, round(m * WALK_DETOUR), "", *pt), _transfer_leg(node, ("at", sid), w, m, here, pt, EXIT_REF.get((sid, stop), ""))))
    return out


def _first_ride_node(r: Row) -> Node | None:
    """뒤 구간이 처음 탄 자리(지하철 역 · 버스 정류장) — 그 구간이 어느 시작 자리에서 출발했는지."""
    rides = [l for l in r["legs"] if l["type"] != "walk"]
    if not rides:
        return None
    l = rides[0]
    return ("at", l["stations"][0]) if l["type"] == "ride" else ("bs", l["_ban"][0][2])


def _same_vehicle(a: Row, b: Row) -> bool:
    """경유지에서 내리지 않고 같은 차량을 그대로 탔는가(바로 이어진 두 탈 것 구간): 뒤 구간이 탐색 시작의 '같은 열차 · 버스로 계속'
    (stay · bstay → _stay)에서 나온 것. 노선만 같고 다른 열차 · 버스면 실제 환승이라 나눠 둔다."""
    if a["type"] != b["type"]:
        return False
    if a["type"] == "ride":
        return bool(b.get("_stay")) and a["line"] == b["line"] and a["stations"][-1] == b["stations"][0]
    return bool(b.get("_stay")) and a.get("_stop") == b["_ban"][0][2]


def _merged(a: Row, b: Row) -> Row:
    """같은 열차 · 버스를 이어 탄 두 구간 → 한 구간(탄 곳 · 떠난 시각 · 열차 정보는 앞, 내린 곳 · 닿은 시각은 뒤)."""
    out = {**a, "to": b["to"], "arrives": b["arrives"], "stops": a["stops"] + b["stops"]}
    if a["type"] == "ride":
        out["stations"] = a["stations"] + b["stations"][1:]
    else:
        out["path"] = a.get("path", []) + b.get("path", [])[1:]
        out["_stop"] = b.get("_stop")
        out["_via"] = [*a.get("_via", []), a.get("_stop")]   # 이어 탄 경유 정류장들(같은 구간 다른 버스가 이곳들을 차례로 지나는지 볼 때)
        out["_arr"] = b.get("_arr")
        out.pop("alts", None)   # 앞 구간 두 정류장 사이 다른 번호 — 이어 탄 길 전체와는 맞지 않는다
    return out


def _via_walk_on(node: Node, goal: dict[Node, Walk], dest: tuple[float, float], ready: float) -> Row | None:
    """경유지 역 · 정류장에 내린 자리에서 목적지까지 걸어가기(뒤 구간을 걷기로 대신할 때): 그 역 출구 · 정류장이 목적지 걷기 표(goal)에 있으면
    탐색의 '내려서 목적지까지 걷기'와 같은 구간, 없으면 그 정류장 · 목적지에 가장 가까운 역 출구에서 목적지까지 다시 잰다
    (걸어갈 만한 거리 — WALK_RIVAL_M 안. 역이면 오르내리기를 더한다)."""
    if node in goal:
        sec, m, ex, lat, lng = goal[node]
        name = _node_name(node)
        label = f"{name}역{f' {ex}번 출구' if ex else ''}에서 목적지까지" if node[0] == "at" else f"{name} 정류장에서 목적지까지"
        return {"legs": [{"type": "walk", "seconds": sec, "metres": m, "exit": ex, "from": name, "point": (lat, lng), "label": label}],
                "leave": ready, "arrive": ready + sec}
    point = min((p[:2] for p in _points(node[1])), key=lambda q: _meters(q, dest)) if node[0] == "at" else _node_point(node)
    if _meters(point, dest) >= WALK_RIVAL_M:
        return None
    row = _walk_row(walk_path(point, dest), point, dest, ready, "목적지까지 걸어서")
    access = STATION_ACCESS if node[0] == "at" else 0
    row["legs"][0]["seconds"] += access
    row["arrive"] += access
    return row


def _via_join(first: Row, second: Row, via: tuple[float, float], start: dict[Node, tuple[Walk, Row | None]] | None = None) -> Row:
    """앞 구간 + 뒤 구간 → 한 길. 경유지 쪽 걷기는 경유지 좌표로 잇고(a · b) 이름표는 '경유지까지'.
    start(경유지가 역 · 정류장일 때 _via_start): 경유지에서 끝나는 0초 걷기와 뒤 구간의 시작 걷기를 갈아타기 구간으로 바꾸고,
    경유지에서 내리지 않고 같은 차량을 계속 탔으면(_same_vehicle) 한 구간으로 합친다."""
    legs = [dict(l) for l in first["legs"]] + [dict(l) for l in second["legs"]]   # 구간마다 따로 고쳐 쓴다(같은 앞 구간을 여러 길이 같이 쓴다)
    head = len(first["legs"])
    last, nxt = legs[head - 1], legs[head]
    if start is not None:
        if last["type"] == "walk" and "point" in last and "to" not in last:   # 역 · 정류장에 닿으면 끝(0초 걷기)
            legs.pop(head - 1)
            head -= 1
        node = _first_ride_node(second)
        if nxt["type"] == "walk" and "point" in nxt and "to" in nxt and node in start:   # 뒤 구간 시작 걷기 → 갈아타기 구간 | 없음
            shown = start[node][1]
            if shown is None:
                legs.pop(head)
            else:
                legs[head] = dict(shown)
        if 0 < head < len(legs) and legs[head - 1]["type"] != "walk" and legs[head]["type"] != "walk" \
                and _same_vehicle(legs[head - 1], legs[head]):
            legs[head - 1:head + 1] = [_merged(legs[head - 1], legs[head])]
        elif 0 < head < len(legs) and legs[head - 1]["type"] == "ride" and legs[head]["type"] == "ride" and node is not None \
                and node[0] == "at" and node in start and legs[head - 1]["stations"][-1] == node[1] == legs[head]["stations"][0]:
            legs[head]["transfer"] = start[node][0][0]   # 경유지 역 지하철 갈아타기 — 뒤 구간 시작 걷기로 넣은 갈아타기 초(탐색 안 갈아타기와 같은 칸)
        return {"legs": legs, "leave": first["leave"], "arrive": second["arrive"]}
    if last["type"] == "walk" and "point" in last and "to" not in last:   # 앞 구간 끝 걷기(역 · 정류장 → 경유지)
        last["a"], last["b"] = last.pop("point"), via
        last["label"] = str(last["label"]).replace("목적지까지", "경유지까지")
    if nxt["type"] == "walk" and "point" in nxt and "to" in nxt:   # 뒤 구간 첫 걷기(경유지 → 역 · 정류장)
        nxt["a"], nxt["b"] = via, nxt.pop("point")
    return {"legs": legs, "leave": first["leave"], "arrive": second["arrive"]}


def plan_via(origin: tuple[float, float], via: tuple[float, float], dest: tuple[float, float], when: datetime, live: Live,
             run_batch: Callable[[list[Job], float], list[Row | None]], workers: int,
             open_stream: Callable[[], SearchStream] | None = None, bus_arrivals: Callable[[list[str]], BusTimes] | None = None) -> Row:
    """출발 → 경유지 → 도착. 앞 구간은 plan 과 같은 모으기(예산 VIA_FIRST_SHARE 몫)로 찾고, 그 가운데 VIA_FIRST 개마다
    그 길이 경유지에 닿은 시각(+ 갈아타기 여유)부터 뒤 구간 가장 빠른 길을 같은 탈것으로(없으면 둘 다로) 찾아 이어 붙인다.
    경유지가 역 · 정류장이면(_via_nodes) 앞 구간은 그 역 · 정류장에 닿으면 끝, 뒤 구간은 내린 자리에서 탐색의 갈아타기 규칙대로 출발한다.
    이어 붙인 길에 거르기 · 태그 · 5개 고르기 · 환승 많은 길 뒤로를 그대로 쓴다. 응답 모양은 plan 과 같다."""
    start_ways = _walk_ways(origin, _near_nodes(origin))
    start = _with_access(_picked(origin, start_ways))
    stops = _via_nodes(via)
    to_via = {n: cast("Walk", (0, 0, "", *_node_point(n))) for n in stops} if stops else \
        _with_access(_walk_table(via, _near_nodes(via), reverse=True))
    from_via = _with_access(_walk_table(via, _near_nodes(via)))
    goal_ways = _walk_ways(dest, _near_nodes(dest), reverse=True)
    goal = _with_access(_picked(dest, goal_ways))
    t_begin = time.monotonic()
    t0 = when.timestamp()
    # far_a · far_b: 걷기만 하는 길에 쓸 두 구간(WALK_PLAN_M 안). walk_a · walk_b: 그 가운데 걸어갈 만큼 가까워(WALK_RIVAL_M) 탈것 구간과 섞는 것. 걷기 조회(OSRM)는 탐색 전에 다 하고
    # 탐색 예산(SEARCH_SECONDS)은 그 뒤부터 잰다 — 조회가 느려도 뒤 구간 탐색 몫을 먹지 않게(Codex 리뷰 2026-10-29)
    metres_a, metres_b = _meters(origin, via), _meters(via, dest)
    all_walk = max(metres_a, metres_b) < WALK_PLAN_M
    far_a = walk_path(origin, via) if all_walk or metres_a < WALK_RIVAL_M else None
    far_b = walk_path(via, dest) if all_walk or metres_b < WALK_RIVAL_M else None
    walk_a = far_a if metres_a < WALK_RIVAL_M else None
    walk_b = far_b if metres_b < WALK_RIVAL_M else None
    # 한 구간이라도 실제 길을 못 받았으면(OSRM 실패) 걷기끼리 잇지 않고, 그 걷기 때문에 탈것 길을 빼지도 않는다 — 걷기만 하는 길만 빠지게
    real_walks = all(walk is None or _measured(walk) for walk in (walk_a, walk_b))
    t_search = time.monotonic()
    stream, bus_live = open_stream() if open_stream else _BatchStream(run_batch), _BusLive(bus_arrivals, when)
    found, searches = _gather(when, start, to_via, via, live, stream, workers, SEARCH_SECONDS * VIA_FIRST_SHARE, 0.0, bus_live.ask)
    t_live = time.monotonic()
    bus_times = bus_live.times(found)   # 뒤 구간도 같은 정류장이면 이 도착을 쓴다(새로 묻지는 않는다)
    found = _with_bus_live(found, bus_times, when, start, to_via, via, live, run_batch)
    t_search += time.monotonic() - t_live   # 도착 기다림 · 다시 맞추기(저마다 상한이 있다)는 뒤 구간 탐색 몫을 먹지 않게
    # 나을 것 없는 길 빼기는 이어 붙인 뒤에만: 경유지에 늦게 닿는 버스도 내리지 않고 계속 타면 환승이 하나 적다
    firsts = _via_firsts(_grouped(found))
    if walk_a and _walk_competes([r["arrive"] for r in firsts], walk_a[1], t0):
        firsts = [r for r in firsts if r["arrive"] < t0 + walk_a[1] or not real_walks] + [_walk_row(walk_a, origin, via, t0, "경유지까지 걸어서")]
    # 앞 구간마다 뒤 구간을 시작할 자리와 시각: 역 · 정류장 경유지에 내렸으면 그 자리에서(갈아타기 시간은 시작 걷기에 들었다), 아니면 경유지 좌표에서
    arrivals = [_via_arrival(r) if stops else None for r in firsts]
    starts = [_via_start(n, r) if n is not None else None for n, r in zip(arrivals, firsts)]
    readies = [r["arrive"] if n is not None else _via_ready(r) for r, n in zip(firsts, arrivals)]
    both = frozenset({"subway", "bus"})
    # 뒤 구간: 앞 구간마다 같은 탈것으로 먼저(종류 그대로 남게), 못 찾은 것만 남은 예산에서 둘 다로 한 번 더.
    # 역 · 정류장 경유지면 처음부터 둘 다로도 찾는다 — 지하철로 와서 그 역 근처 정류장 버스로 갈아타는 길(7호선 청담 → 143)이 빠지지 않게
    backs: list[list[Row]] = [[] for _ in firsts]   # 앞 구간 번호 → 이어 붙일 뒤 구간들
    modes_of = [_MODES.get(_kind(r), both) if any(l["type"] != "walk" for l in r["legs"]) else both for r in firsts]
    asked = [(i, modes_of[i]) for i in range(len(firsts))] + [(i, both) for i in range(len(firsts)) if starts[i] is not None and modes_of[i] != both]
    for round_no in (0, 1):
        todo = asked if round_no == 0 else [(i, both) for i in range(len(firsts)) if not backs[i] and (i, both) not in asked]
        left = SEARCH_SECONDS - (time.monotonic() - t_search)   # 앞 · 뒤 탐색에 쓴 시간만
        if not todo or left <= 0:
            continue
        jobs = [(at, _start_walks(starts[i]) or from_via, goal, live if (at - when).total_seconds() < REALTIME_HORIZON else {}, TIE_PENALTY,
                 cast("frozenset[Node]", frozenset()), modes, math.inf, dest, 1.0,
                 BUS_CHANGE_MARGIN if any(l["type"] != "walk" for l in firsts[i]["legs"]) else 0.0, *((bus_times,) if bus_times else ()))   # 경유지까지 타고 왔으면 이어 타는 버스도 갈아타기
                for (i, modes), at in ((item, datetime.fromtimestamp(readies[item[0]], KST)) for item in todo)]
        searches += len(jobs)
        for (i, _modes), r in zip(todo, run_batch(jobs, left)):
            if r is not None:
                backs[i].append(r)
    joined: list[Row] = []
    for i, first in enumerate(firsts):
        ready = readies[i]
        node = arrivals[i]
        walk_on = _via_walk_on(node, goal, dest, ready) if node is not None else \
            _walk_row(walk_b, via, dest, ready, "목적지까지 걸어서") if walk_b else None
        if not real_walks and all(l["type"] == "walk" for l in first["legs"]):
            walk_on = None
        seconds_ = backs[i]
        if walk_on and (not seconds_ or _walk_competes([r["arrive"] for r in seconds_], round(walk_on["arrive"] - ready), ready)):
            seconds_ = [r for r in seconds_ if r["arrive"] < walk_on["arrive"]] or [walk_on]
        joined += [_via_join(first, second, via, starts[i]) for second in seconds_]
    best = min((r["arrive"] for r in joined), default=math.inf)
    joined = [r for r in joined if r["arrive"] <= best + ROUTE_SLACK]
    joined = _platform_exits(joined, start_ways, goal_ways, origin, dest, t0)
    plans = _shaped(_undominated(_bus_stop_walks(_distinct(joined), origin, dest, t0)), origin, dest, when, goal)
    if all_walk and far_a and far_b:   # 두 구간이 저마다 WALK_PLAN_M 안이면 걸어가기도 늘 하나(plan 과 같다)
        _add_via_walk(plans, far_a, far_b, origin, via, dest, when)
    return _finish(plans, when, _meters(origin, dest), searches, t_begin, goal, bus_times)


def _add_via_walk(plans: list[Row], walk_a: WalkPath, walk_b: WalkPath, origin: tuple[float, float], via: tuple[float, float],
                  dest: tuple[float, float], when: datetime) -> None:
    """경유지를 거쳐 걷기만 하는 길을 plans 에 하나 둔다. 이미 있으면 더하지 않고, 이름표가 없을 때만 붙인다(보여 줄 개수에서 안 잘리게).
    실제 길을 못 받은 구간이 있으면 넣지 않는다."""
    on_foot = next((p for p in plans if p["kind"] == "walk"), None)
    if on_foot is None:
        if not (_measured(walk_a) and _measured(walk_b)):
            return
        t0 = when.timestamp()
        first = _walk_row(walk_a, origin, via, t0, "경유지까지 걸어서")
        second = _walk_row(walk_b, via, dest, first["arrive"], "목적지까지 걸어서")
        for row, walk in ((first, walk_a), (second, walk_b)):
            row["legs"][0]["_walk"] = (walk[0], walk[3], walk[4])   # 이미 잰 길 — _shaped 가 다시 재지 않는다
        on_foot = _shaped([_via_join(first, second, via)], origin, dest, when)[0]
        on_foot["tag"], on_foot["tags"] = "", []   # 혼자 매긴 이름표는 버린다
        plans.append(on_foot)
    if not on_foot["tags"]:
        on_foot["tag"], on_foot["tags"] = "걸어가기", ["걸어가기"]


def _start_walks(start: dict[Node, tuple[Walk, Row | None]] | None) -> dict[Node, Walk]:
    """_via_start → 탐색의 출발 걷기 표(없으면 빈 표 — 경유지 좌표에서 출발)."""
    return {n: w for n, (w, _leg) in start.items()} if start else {}
