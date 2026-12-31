"""Demand-driven Seoul bus positions, with a separate durable daily quota.

BUS_LIVE_MODE=mock: 예시 버스(정적 노선을 따라 오가는 한 대). No key means unavailable, never an implicit simulation.
정류장 도착 정보(BusArrivalService)는 같은 키를 쓰지만 하루 한도를 따로 받아서 장부도 따로 쓴다(BUS_ARRIVAL_*).
Background polling (jobs/bus_samples.py), one call per turn of the shared gate: first the routes someone
is watching (asked in the last WATCH_SECONDS) whose cache is stale, so a watched route is fresh before the
map asks again; only when none is due and BUS_LIVE_SAMPLE=1 (off by default), the learning routes (rotated daily) in turn, 05:00–24:00
KST, spread so they never use the last BUS_LIVE_SAMPLE_RESERVE calls of the day (the map's). On
2026-10-06 the map made 2 calls of 950, too few to learn from; 2026-10-07 the watchers came first
instead of the collection pausing while anyone watched (행님 · 덕배: 정확도가 먼저).
Every successful upstream answer is also appended to <BUS_LIVE_RECORD_DIR>/YYYYMMDD.jsonl (KST day,
default /var/lib/subway-live/bus; empty disables) for learning bus timing later (store/records.py).
"""
from __future__ import annotations

import math
import re
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import TYPE_CHECKING, Any, Literal, cast

from server.clock import KST, day_bounds, iso
from server.config import ArrivalConfig, BusConfig
from server.errors import MESSAGES, BusError
from server.sources import gyeonggi_bus
from server.sources.seoul_bus import fetch_arrivals, fetch_positions
from server.store.bus_catalog import file_stamp, read_route_list, read_routes, read_stops
from server.store.bus_quota import ARRIVAL, CHECK, COLD, FOLLOW, WATCH, QuotaLedger
from server.store.records import record_bus

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    from server.store.bus_quota import Lane

    Row = dict[str, Any]   # 바깥 API · 응답의 JSON 한 줄

# 누가 묻나(routes/bus.py caller). person = 지도를 보는 사람. program = 측정 · 점검 프로그램: 받아 둔 것만 주고 새로 부르지 않는다
# (2026-12-29 하루 호출의 절반 넘게를 측정이 써 지도 버스가 멈춰 보였다). check = 새 자료가 필요하다고 밝힌 확인: CHECK 몫으로만 부른다
Caller = Literal["person", "program", "check"]
# 도착정보의 routeType → 지도 버스 종류. 우리 노선 자료에 없는 노선(공항버스 등)의 이름표에만 쓴다
ARRIVAL_ROUTE_TYPES = {"1": "airport", "2": "village", "3": "trunk", "4": "branch", "5": "circular", "6": "express"}
# 서울시 서버는 같은 키 · 같은 요청에 401 을 섞어 돌려준다(2026-10-07 운영 서버에서 8번 중 3번, 6번 중 4번).
# 401 은 5초 뒤 다시 묻고, 연속 AUTH_STRIKES 번이면서 AUTH_SILENT_SECONDS 동안 한 번도 못 받았을 때만
# 진짜 인증 문제로 보고 5분 쉰다(키가 막혔다면 성공이 아예 없다)
AUTH_RETRY_SECONDS, AUTH_STRIKES, AUTH_SILENT_SECONDS = 5, 5, 600
FRESH_SECONDS = 5   # 정류장 팝업의 새로고침이 서울시에 새로 묻는 최소 간격
SAMPLE_HOURS = (5 * 60, 24 * 60)   # KST 분: 버스가 다니는 동안만 모은다
# 길찾기가 여러 정류장을 한꺼번에 물을 때(BusArrivalService.coming). 서울시 응답은 대개 1초 안, 14번 중 한 번 2초 넘음(2026-12-28)
GYEONGGI_STOP = "g"       # 길찾기가 쓰는 정류장 열쇠에서 경기 정류소(g + stationId)를 가르는 앞글자 — 서울은 정류장 번호 그대로
JOURNEY_WAIT = 1.0        # 길찾기가 기다리는 상한(초). 늦은 답은 뒤에서 마저 받아 다음 검색이 쓴다
JOURNEY_STOPS = 4         # 검색 한 번이 묻는 정류장 수 상한
JOURNEY_REST = 30         # 새로 부른 정류장이 하나도 제때 안 오면 이만큼은 길찾기가 새로 묻지 않는다
JOURNEY_PENDING = 8       # 답을 기다리는 호출이 이만큼 쌓이면 길찾기는 더 부르지 않는다
JOURNEY_RESERVE = 0.2     # 하루 한도의 이 몫은 정류장을 누른 사람에게 남긴다
# 달리는 버스의 문구만 믿는다. 출발대기 · 회차대기 · [차고지출발] · 운행종료는 초가 있어도 언제 올지 모른다
RUNNING_MESSAGE = re.compile(r"곧 도착|\d+분후\[\d+번째 전\]")
# 지도에서 누른 버스의 노선(follow)을 새로 받는 간격. 서울시 위치는 중앙 15초 · p90 21초마다 바뀐다(101번 18대 3분, 2026-12-28)
FOLLOW_SECONDS = 10
# 새벽에는 심야버스만 받는다(사용자 결정 2026-12-29): 이 시간(KST 시, 끝은 안 듦)에 일반 노선은 거의 안 다닌다
# (KTDB 2025-03 시간표로 02:15 10대 · 03:15 1대 · 04:15 289대). 누른 버스 · 방금 고른 노선도 같고, 정류장 도착정보는 그대로다
REST_HOURS = (2, 4)
WATCH_SECONDS = 90   # 지도가 이 안에 물은 노선은 '보는 중': 수집보다 먼저 새로 받아 둔다


def rest_until(route: Row, now: float) -> float | None:
    """이 노선의 위치를 받지 않는 시간이면 다시 받는 때(04:00), 아니면 None.
    심야버스는 노선 자료의 type 으로 가른다: 서울시 자료의 유형 칸이 비어 typeCode 가 없다. 새벽A 는 유형이 간선이라 일반 노선이다.
    경기 목록은 이 시간에 다니는 노선에 allNight 를 적어 둔다(pipeline/build_gyeonggi_live_bus.py)."""
    local = datetime.fromtimestamp(now, KST)
    if route.get("type") == "night" or route.get("allNight") or not REST_HOURS[0] <= local.hour < REST_HOURS[1]:
        return None
    return local.replace(hour=REST_HOURS[1], minute=0, second=0, microsecond=0).timestamp()


def note_failure(proxy: BusLiveService | BusArrivalService, key: str, code: str, retry: float) -> None:
    """실패 기록. proxy.lock 안에서 부른다. 한도 초과는 바로, 401 은 연속일 때만 전체를 쉰다."""
    now = proxy.clock()
    if code == "upstream_auth":
        proxy.auth_strikes += 1
        if proxy.auth_strikes < AUTH_STRIKES or now - proxy.last_ok < AUTH_SILENT_SECONDS:
            proxy.failures[key] = (now + AUTH_RETRY_SECONDS, code)
            return
    proxy.failures[key] = (now + retry, code)
    if code in ("upstream_auth", "upstream_quota"):
        proxy.backoff_until = now + 300


def retry_reserve(proxy: BusLiveService | BusArrivalService, key: str, lane: Lane | None) -> bool:
    """방금 부른 게 섞여 온 401 이면 바로 한 번 더 부를 자리를 잡는다(장부에 센다). lane: 처음 부를 때 쓴 몫(None = 평소 간격).
    사람이 누른 그 응답에서 바로 보이게: 안 그러면 지도가 다시 물을 때(15초)까지 비어 있다."""
    with proxy.lock:
        failure = proxy.failures.get(key)
        if not failure or failure[1] != "upstream_auth" or proxy.backoff_until > proxy.clock() or key in proxy.pending:
            return False
        try:
            allowed, _, _ = proxy.ledger.reserve(proxy.clock(), paced=False, lane=lane)
        except BusError:
            return False
        if allowed:
            if isinstance(proxy.pending, dict):
                proxy.pending[key] = threading.Event()
            else:
                proxy.pending.add(key)
        return allowed


def number(value: Any) -> float | None:   # JSON 값을 float() 에 그대로 넘긴다(못 바꾸면 None)
    try:
        value = float(value)
        return value if math.isfinite(value) else None
    except (ValueError, TypeError):
        return None


def measurement_time(value: object) -> str | None:
    text = str(value or "").strip()
    try:
        if re.fullmatch(r"\d{14}", text):
            dt = datetime.strptime(text, "%Y%m%d%H%M%S").replace(tzinfo=KST)
        else:
            dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=KST)
        return dt.astimezone(timezone.utc).isoformat()
    except ValueError:
        return None


def normalize_positions(items: list[Row], route_id: str) -> list[Row]:
    vehicles: dict[str, Row] = {}
    for row in items:
        vid = str(row.get("vehId") or "").strip()
        lng, lat = number(row.get("gpsX")), number(row.get("gpsY"))
        # posX/posY are projected GRS80 metres, NEVER longitude/latitude.
        if (not re.fullmatch(r"\d{1,20}", vid) or lng is None or lat is None
                or not 124 < lng < 132 or not 33 < lat < 40
                or str(row.get("isrunyn", "")).upper() in ("0", "N")):
            continue
        if row.get("routeId") and str(row["routeId"]) != route_id:
            continue
        seq = number(row.get("sectOrd"))
        bus: Row = {"id": f"{route_id}:{vid}", "vehicleId": vid, "routeId": route_id,
               "lng": round(lng, 6), "lat": round(lat, 6), "heading": None, "speedKph": None,
               "stopSequence": int(seq) if seq is not None and seq >= 1 and seq.is_integer() else None,
               "atStop": str(row.get("stopFlag", "0")) == "1",
               "lastBus": str(row.get("islastyn", "0")).upper() in ("1", "Y"),
               "receivedAt": measurement_time(row.get("dataTm")), "mock": False,
               "remainingSeats": None}   # 서울은 아직 모름(경기만 준다 — region_bus.remaining_seats)
        previous = vehicles.get(vid)
        if not previous or (bus["receivedAt"] or "") >= (previous["receivedAt"] or ""):
            vehicles[vid] = bus
    return sorted(vehicles.values(), key=lambda bus: bus["id"])


def normalize_arrivals(items: list[Row]) -> list[Row]:
    """노선마다 다가오는 버스 두 대의 안내 문구 · 남은 초 · 막차 여부. 차량 번호는 내보내지 않는다."""
    rows: dict[str, Row] = {}
    for item in items:
        rid, name = str(item.get("busRouteId") or "").strip(), str(item.get("rtNm") or "").strip()
        if not re.fullmatch(r"\d{9}", rid) or not name or rid in rows:
            continue
        buses: list[Row] = []
        for n in ("1", "2"):
            message = str(item.get(f"arrmsg{n}") or "").strip()
            if not message:
                continue
            seconds = number(item.get(f"traTime{n}"))
            buses.append({"message": message[:40], "seconds": int(seconds) if seconds is not None and seconds >= 0 else None,
                          "last": str(item.get(f"isLast{n}", "0")).upper() in ("1", "Y")})
        rows[rid] = {"routeId": rid, "name": name[:20], "type": ARRIVAL_ROUTE_TYPES.get(str(item.get("routeType")), "other"),
                     "direction": str(item.get("adirection") or "").strip()[:30] or None, "buses": buses}
    return list(rows.values())


def running_times(stamp: float, rows: list[Row]) -> dict[str, list[float]]:
    """정류장 도착 줄 → 노선 id 마다 달리는 버스가 닿는 때(epoch 초, 이른 차례). 받은 때 + 남은 초."""
    times: dict[str, list[float]] = {}
    for row in rows:
        coming = sorted(stamp + bus["seconds"] for bus in row["buses"]
                        if bus["seconds"] and RUNNING_MESSAGE.fullmatch(bus["message"]))
        if coming:
            times[row["routeId"]] = coming
    return times


def gyeonggi_rows(items: list[Row]) -> list[Row]:
    """경기 도착 줄 → {"key": "노선 id:정류소 순번", "seconds": [달리는 버스의 남은 초]}. 순번이 있어 같은 정류소를 두 번 지나는 노선도 방향이 갈린다.
    flag 가 RUN · PASS(운행중)인 줄만 — STOP(운행종료) · WAIT(회차지 대기)는 초가 있어도 떠난 버스가 아니다."""
    rows: list[Row] = []
    for item in items:
        if item.get("flag") not in ("RUN", "PASS"):
            continue
        left = [number(item.get(f"predictTimeSec{n}")) for n in ("1", "2")]
        rows.append({"key": f"{item.get('routeId')}:{item.get('staOrder')}", "seconds": [sec for sec in left if sec is not None and sec > 0]})
    return rows


def gyeonggi_times(stamp: float, rows: list[Row]) -> dict[str, list[float]]:
    return {row["key"]: sorted(stamp + sec for sec in row["seconds"]) for row in rows if row["seconds"]}


def error_entry(route_id: str | None, code: str) -> Row:
    return {"routeId": route_id, "code": code, "message": MESSAGES[code]}


def status_entry(status: str, stamp: float | None, now: float, buses: list[Row], retry: float) -> Row:
    return {"status": status, "fetchedAt": iso(stamp) if stamp is not None else None,
            "ageSeconds": max(0, round(now - stamp, 1)) if stamp is not None else None,
            "busCount": len(buses), "retryAfterSeconds": retry}


class BusLiveService:
    """노선별 버스 위치. 지도가 묻는 노선을 하루 장부 안에서 골고루 새로 받는다. 옛 이름 BusProxy."""
    def __init__(self, config: BusConfig | None = None, *, routes: dict[str, Any] | None = None,
                 fetch: Callable[[str, BusConfig], list[Row]] | None = None, clock: Callable[[], float] | None = None):
        self.config = config or BusConfig.from_env()
        self.clock, self.fetch = clock or time.time, fetch or fetch_positions
        self.ledger = QuotaLedger(self.config)
        self.data_error = False
        if routes is None:
            try:
                routes = read_routes(self.config.routes_file)
            except (OSError, ValueError, KeyError, TypeError):
                self.data_error, routes = True, {}
        self.routes = routes
        self.cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}
        self.failures: dict[str, tuple[float, str]] = {}
        self.pending: set[str] = set()
        self.lock = threading.Lock()
        self.backoff_until: float = 0
        self.auth_strikes = 0   # 연속 401 수
        self.last_ok = self.clock()   # 마지막으로 받은 때(띄운 때부터 센다)
        self.next_at: float = 0
        self.last_block = "paced"
        self.watched: dict[str, float] = {}   # 노선 → 지도가 마지막으로 물은 때
        self.sample_at: float = 0   # 다음 수집 호출을 해도 되는 때

    @property
    def mode(self) -> str:
        if self.config.mode == "mock":
            return "mock"
        return "live" if self.config.key and self.config.mode != "disabled" else "unavailable"

    def catalog_error(self, now: float) -> Row:
        """정적 노선 자료를 못 읽었을 때의 응답 본문."""
        return self._body([], now, errors=[error_entry(None, "data_unavailable")])

    def _follow_next(self, now: float) -> float | None:
        try:
            return self.ledger.lane_next(now, FOLLOW)
        except BusError:
            return None

    def _reserve_watched(self, now: float) -> tuple[bool, Lane | None, str, float]:
        """보는 중인 노선 하나를 받을 자리: 평소 간격이 됐으면 그것으로, 아직이면 남는 하루치(bus_quota WATCH)로.
        (잡았나, 쓴 몫, 막힌 까닭, 평소 간격의 다음 때)"""
        allowed, block, next_at = self.ledger.reserve(now)
        if allowed or block != "paced":
            return allowed, None, block, next_at
        allowed, _, _ = self.ledger.reserve(now, lane=WATCH)
        return allowed, WATCH if allowed else None, "" if allowed else block, next_at

    def _watched_turns(self, now: float) -> dict[str, float]:
        """보는 중인 노선마다 새로 받을 차례가 오는 때(오래된 것부터 WATCH.gap 초에 하나). 남는 하루치가 없으면 빈 dict."""
        try:
            ready = self.ledger.lane_next(now, WATCH)
        except BusError:
            ready = None
        if ready is None:
            return {}
        with self.lock:
            waiting = sorted((self.cache.get(rid, (-math.inf, []))[0], rid) for rid in self.watched
                             if rid not in self.pending and rest_until(self.routes[rid], now) is None)
        turns: dict[str, float] = {}
        for stamp, rid in waiting:
            turns[rid] = max(ready, stamp + self.config.cache_seconds)
            ready = turns[rid] + WATCH.gap
        return turns

    def snapshot(self, ids: list[str], focus: str, now: float, follow: str = "", caller: Caller = "person") -> Row:
        """검사를 마친 노선들(routes/bus.py)의 버스 · 노선별 상태. 필요하면 한 노선을 새로 받는다.
        follow: 지도에서 버스를 눌러 따라 보는 노선 — FOLLOW_SECONDS 마다 받는다. 같은 노선을 여럿이 봐도 캐시 · pending 을
        같이 써서 호출은 하나다. 하루 몫을 다 쓰면(bus_quota FOLLOW) follow 가 없는 것과 같다.
        now: 요청을 받은 때(routes 가 검사 전에 잡는다).
        caller: 사람이 아니면 '보는 중'에 넣지 않고 사람 몫(평소 간격 · FOLLOW · COLD · WATCH)도 쓰지 않는다."""
        person = caller == "person"
        if person:
            with self.lock:
                for rid in ids:
                    self.watched[rid] = now
        if self.mode == "unavailable":
            code = "disabled" if self.config.mode == "disabled" else "missing_key"
            statuses = {rid: status_entry("unavailable", None, now, [], 60) for rid in ids}
            return self._body(ids, now, statuses=statuses, errors=[error_entry(None, code)])
        if self.mode == "mock":
            buses = [bus for rid in ids for bus in self._mock(rid, now)]
            statuses = {rid: status_entry("mock", now, now, [b for b in buses if b["routeId"] == rid], 15)
                        for rid in ids}
            return self._body(ids, now, buses=buses, statuses=statuses)

        chosen: str | None = None
        storage_error: str | None = None
        lane: Lane | None = None   # 이번 호출이 쓴 몫(None = 평소 간격)
        follow_seconds = min(FOLLOW_SECONDS, self.config.cache_seconds)
        with self.lock:
            if (person and follow and follow not in self.pending and rest_until(self.routes[follow], now) is None and now >= self.backoff_until
                    and now - self.cache.get(follow, (-math.inf, []))[0] >= follow_seconds
                    and now >= self.failures.get(follow, (0, ""))[0]):
                try:
                    allowed, _, gate = self.ledger.reserve(now, lane=FOLLOW)
                    if allowed:
                        chosen, lane, self.next_at = follow, FOLLOW, gate   # 같이 물은 다른 노선에 공용 차례를 맞게 알린다
                        self.pending.add(follow)
                except BusError as error:
                    storage_error = error.code
            due = [] if chosen or caller == "program" else [rid for rid in ids if rid not in self.pending and rest_until(self.routes[rid], now) is None
                                       and now - self.cache.get(rid, (-math.inf, []))[0] >= self.config.cache_seconds
                                       and now >= self.failures.get(rid, (0, ""))[0]]
            # Unknown/oldest first prevents the first visible route starving its neighbours.
            due.sort(key=lambda rid: (0 if rid == focus else 1, self.cache.get(rid, (-math.inf, []))[0], ids.index(rid)))
            if due and now >= self.backoff_until:
                # 사람이 방금 고른 노선(focus)을 처음(또는 오래 안 받다가) 물으면 하루치를 나눠 쓰는 간격을 기다리지 않는다:
                # 기다리면 지도가 다시 물을 때(15초, 밤엔 40초 넘게)까지 버스가 0대였다(2026-10-08 덕배).
                # 노선을 바꿔 가며 물어 하루 한도를 바닥내지 못하게 몫 · 속도 상한(COLD)을 두고, 넘으면 평소 간격으로 받는다
                cold = person and due[0] == focus and now - self.cache.get(focus, (-math.inf, []))[0] > self.config.stale_seconds
                try:
                    allowed = False
                    if cold:
                        allowed, self.last_block, self.next_at = self.ledger.reserve(now, lane=COLD)
                        lane = COLD if allowed else None
                    if not person:
                        allowed, _, _ = self.ledger.reserve(now, lane=CHECK)
                        lane = CHECK
                    elif not allowed:
                        allowed, lane, self.last_block, self.next_at = self._reserve_watched(now)
                    if allowed:
                        chosen = due[0]
                        self.pending.add(chosen)
                except BusError as error:
                    storage_error = error.code
        if chosen:
            self._refresh(chosen, lane)
        now = self.clock()
        follow_at = self._follow_next(now) if follow and person else None   # 자주 받는 호출을 또 해도 되는 때(None = 평소 간격으로)
        turns = self._watched_turns(now)
        buses, statuses, errors = cast("list[Row]", []), cast("dict[str, Row]", {}), cast("list[Row]", [])
        with self.lock:
            for rid in ids:
                stamp, cached = self.cache.get(rid, cast("tuple[None, list[Row]]", (None, [])))
                age = now - stamp if stamp is not None else None
                rest = rest_until(self.routes[rid], now)
                if rest is not None and (age is None or age >= self.config.cache_seconds):
                    # 쉬는 노선은 늦은 것이 아니다: stale · deferred 로 답하면 지도가 '버스 위치 갱신 지연'을 띄우고 멈춘 버스를 남긴다
                    statuses[rid] = status_entry("unavailable", stamp, now, [], max(1, math.ceil(rest - now)))
                    if rid == follow:
                        statuses[rid]["refreshSeconds"] = math.ceil(self.config.cache_seconds)
                    continue
                failure = self.failures.get(rid)
                retry = max(min(self.next_at, turns.get(rid, math.inf)), self.backoff_until, failure[0] if failure else 0)
                if stamp is not None and age is not None and age < self.config.cache_seconds:   # age 는 stamp 가 있을 때만 있다
                    status = "fresh" if rid == chosen else "cached"
                    retry = max(retry, stamp + self.config.cache_seconds)
                elif stamp is not None:
                    status = "stale"
                else:
                    status = "error" if failure or storage_error else "deferred"
                if rid == follow and follow_at is not None:   # 하루치를 나눠 쓰는 간격(next_at)은 기다리지 않는다
                    retry = max(self.backoff_until, failure[0] if failure else 0, (stamp or 0) + follow_seconds, follow_at)
                reason = storage_error or (failure[1] if failure else "in_flight" if rid in self.pending
                                          else "backoff" if now < self.backoff_until else self.last_block or "paced")
                # Keep recent stale observations for display, but never resurrect old buses.
                visible = cached if stamp is not None and age is not None and age <= self.config.stale_seconds else []
                buses.extend(visible)
                statuses[rid] = status_entry(status, stamp, now, visible, max(1, math.ceil(retry - now)))
                if rid == follow:
                    statuses[rid]["refreshSeconds"] = math.ceil(follow_seconds if follow_at is not None else self.config.cache_seconds)
                if status in ("stale", "deferred", "error"):
                    statuses[rid]["reason"] = reason
                if failure:
                    errors.append(error_entry(rid, failure[1]))
        if storage_error:
            errors.append(error_entry(None, storage_error))
        return self._body(ids, now, buses=buses, statuses=statuses, errors=errors)

    def _observe(self, rid: str) -> list[Row]:
        """바깥에 한 번 물어 버스 줄로 푼다(지역마다 다른 부분 — services/region_bus.py)."""
        items = self.fetch(rid, self.config)
        buses = normalize_positions(items, rid)
        record_bus(items, rid, self.clock(), self.config.record_dir)
        return buses

    def _refresh(self, rid: str, lane: Lane | None) -> None:
        """지도 요청 안에서 노선 하나를 새로 받는다(자리는 이미 잡았다 — pending). 섞여 온 401 이면 바로 한 번 더."""
        if not self._fetch(rid) and retry_reserve(self, rid, lane):
            self._fetch(rid)

    def _fetch(self, rid: str) -> bool:
        """One reserved upstream call (rid already in pending): cache, record, or note the failure."""
        try:
            buses = self._observe(rid)
            with self.lock:
                self.cache[rid] = (self.clock(), buses)
                self.failures.pop(rid, None)
                self.auth_strikes, self.last_ok = 0, self.clock()
            return True
        except Exception as error:
            # Never expose urllib exceptions: they may contain a key-bearing URL.
            code = error.code if isinstance(error, BusError) else "upstream_error"
            with self.lock:
                note_failure(self, rid, code, 60)
            return False
        finally:
            with self.lock:
                self.pending.discard(rid)

    def _watched_due(self, now: float) -> list[str]:
        """보는 중인 노선 중 캐시가 지난 것, 가장 오래된 것부터."""
        with self.lock:
            for rid, at in list(self.watched.items()):
                if now - at >= WATCH_SECONDS:
                    del self.watched[rid]
            return [rid for _, rid in sorted(
                (self.cache.get(rid, (-math.inf, []))[0], rid) for rid in self.watched
                if rid not in self.pending and rest_until(self.routes[rid], now) is None
                and now - self.cache.get(rid, (-math.inf, []))[0] >= self.config.cache_seconds
                and now >= self.failures.get(rid, (0, ""))[0])]

    def background_once(self, sample_rid: str | None) -> tuple[float, bool]:
        """One background turn: (seconds to wait, whether the learning route sample_rid had its turn).
        A route someone watches comes first at any hour; the learning call only when none is due."""
        now, config = self.clock(), self.config
        if self.mode != "live":
            return 3600, False
        if now < self.backoff_until:
            return self.backoff_until - now, False
        due = self._watched_due(now)
        if due:
            try:
                allowed, _, _, next_at = self._reserve_watched(now)
                if not allowed:
                    next_at = min(next_at, self.ledger.lane_next(now, WATCH) or math.inf)
            except BusError:
                return 60, False
            if not allowed:
                return max(0.5, min(5, next_at - now)), False
            with self.lock:
                self.pending.add(due[0])
            self._fetch(due[0])
            return 0.5, False
        local = datetime.fromtimestamp(now, KST)
        minute = local.hour * 60 + local.minute
        if sample_rid not in self.routes or not SAMPLE_HOURS[0] <= minute < SAMPLE_HOURS[1]:
            return 5, False   # 밤에도 보는 중인 노선은 5초마다 살핀다
        if now < self.sample_at:
            return max(0.5, min(1, self.sample_at - now)), False   # 그 사이 보는 노선이 생기면 먼저
        if now - self.cache.get(sample_rid, (-math.inf, []))[0] < config.cache_seconds:
            # 누가 보고 있어 방금 받은 노선(그 응답도 기록돼 학습에 쓰인다): 또 부르면 호출만 쓰고 캐시 시각이 흔들려
            # 그 노선을 보는 지도의 새 자리가 늦게 왔다(2026-10-11 143번, 76초마다 14초 만에 또 불러 다음 갱신이 44초 뒤로). 다음 노선 차례로
            return 0.5, True
        try:
            left = config.daily_limit - config.sample_reserve - self.ledger.view(now)["used"]
            if left <= 0:
                return 5, False
            allowed, _, next_at = self.ledger.reserve(now, reserve_calls=config.sample_reserve)
        except BusError:
            return 60, False
        if not allowed:
            return max(0.5, min(5, next_at - now)), False
        with self.lock:
            self.pending.add(sample_rid)
        self._fetch(sample_rid)
        # 남은 수집 몫을 오늘 모으는 시간 끝까지 고르게
        end = local.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(minutes=SAMPLE_HOURS[1])
        self.sample_at = now + max(config.min_interval, (end.timestamp() - now) / left)
        return 0.5, True

    def _body(self, ids: list[str], now: float, *, buses: list[Row] | None = None, statuses: dict[str, Row] | None = None,
              errors: list[Row] | None = None) -> Row:
        errors, buses, statuses = list(errors or []), buses or [], statuses or {}
        try:
            quota = self.ledger.view(now)
        except BusError:
            quota = {"day": day_bounds(now)[0], "used": None, "limit": self.config.daily_limit, "remaining": None}
            if not any(error["code"] == "quota_storage" for error in errors):
                errors.append(error_entry(None, "quota_storage"))
        settled = ("fresh", "cached", "mock") + (("unavailable",) if self.mode == "live" else ())   # live 의 unavailable = 새벽에 쉬는 노선
        ready = all(statuses.get(rid, {}).get("status") in settled for rid in ids)
        return {"schemaVersion": 1, "ok": ready and not errors, "mode": self.mode,
                "fetchedAt": iso(now), "pollAfterSeconds": 15 if self.mode == "mock" or not ready else 30,   # 못 받은 노선은 15초 뒤 다시
                "busCount": len(buses), "buses": buses, "routes": statuses, "quota": quota, "errors": errors}

    def _mock(self, rid: str, now: float) -> list[Row]:
        path = self.routes[rid].get("path", [])
        if len(path) < 2:
            return []
        # Ping-pong, not a synthetic final→first segment across an open path.
        duration = (len(path) - 1) * 25
        phase = (now + int(rid[-3:])) % (2 * duration)
        step = min(phase, 2 * duration - phase) / 25
        index = min(len(path) - 2, int(step))
        fraction = step - index
        a, b = path[index:index + 2]
        lng, lat = (a[k] + (b[k] - a[k]) * fraction for k in (0, 1))
        return [{"id": f"mock:{rid}:1", "vehicleId": f"mock:{rid}:1", "routeId": rid,
                 "lng": round(lng, 6), "lat": round(lat, 6), "heading": None, "speedKph": None,
                 "stopSequence": None, "atStop": False, "lastBus": False,
                 "receivedAt": iso(now), "mock": True, "remainingSeats": None}]


class BusArrivalService:
    """정류장을 누른 사람이 있거나(snapshot) 길찾기가 곧 탈 정류장을 물을 때만(coming) 부른다(정류장 하나 = 호출 1번).
    옛 이름 ArrivalProxy."""
    def __init__(self, config: ArrivalConfig | None = None, *, stops: dict[str, Any] | None = None,
                 fetch: Callable[[str, ArrivalConfig], list[Row]] | None = None, clock: Callable[[], float] | None = None):
        self.config = config or ArrivalConfig.from_env()
        self.clock, self.fetch = clock or time.time, fetch or fetch_arrivals
        self.ledger = QuotaLedger(self.config)
        self.data_error = False
        self.stops_stamp: tuple[int, int] | None = None   # 파일에서 읽었으면 그 파일의 (수정 시각, 크기): 배포로 바뀌면 다시 읽는다
        self.stops = stops or {}   # arsId → 정류장
        if stops is None:
            self._load_stops()
        self.cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}   # arsId → (받은 때, 줄)
        self.failures: dict[str, tuple[float, str]] = {}   # arsId → (다시 물어도 되는 때, 코드)
        self.pending: dict[str, threading.Event] = {}   # arsId → Event: 같은 정류장을 동시에 물으면 한 번만 부르고 함께 기다린다
        self.lock = threading.Lock()
        self.next_at: float = 0
        self.backoff_until: float = 0
        self.journey_rest: float = 0   # 이때까지 길찾기는 받아 둔 것만 쓴다
        self.auth_strikes = 0   # 연속 401 수
        self.last_ok = self.clock()   # 마지막으로 받은 때(띄운 때부터 센다)
        self.mock_routes: list[Any] | None = None

    @property
    def mode(self) -> str:
        if self.config.mode == "mock":
            return "mock"
        return "live" if self.config.key and self.config.mode != "disabled" else "unavailable"

    def _load_stops(self) -> None:
        try:
            stamp = file_stamp(self.config.stops_file)
            if stamp == self.stops_stamp:
                return
            self.stops = read_stops(self.config.stops_file)
            self.stops_stamp, self.data_error = stamp, False
        except (OSError, ValueError, KeyError, TypeError):
            # 읽던 목록이 있으면 그대로 쓴다(배포 중 반쯤 쓴 파일 등). 처음부터 못 읽었을 때만 오류
            self.data_error = not self.stops

    def refresh_stops(self) -> None:
        """파일에서 읽은 목록이면 바뀌었는지 보고 다시 읽는다(요청마다 routes 가 먼저 부른다)."""
        if self.stops_stamp is not None or self.data_error:
            self._load_stops()

    def catalog_error(self, now: float) -> Row:
        return self._body("", now, "error", None, [], [error_entry(None, "data_unavailable")])

    def snapshot(self, stop: str, now: float, fresh: bool = False, caller: Caller = "person") -> Row:
        """검사를 마친 정류장(routes/bus.py) 하나의 도착 정보. now: 요청을 받은 때, fresh: 팝업의 새로고침.
        caller: 프로그램은 받아 둔 것만, 확인(check)은 CHECK 몫으로만."""
        # 새로고침(fresh=1): 받은 지 FRESH_SECONDS 가 지났으면 새로 묻는다. 연타로 하루 한도를 쓰지 않게 그보다 짧으면 받아 둔 것
        window = min(self.config.cache_seconds, FRESH_SECONDS) if fresh else self.config.cache_seconds
        if self.mode == "unavailable":
            code = "disabled" if self.config.mode == "disabled" else "missing_key"
            return self._body(stop, now, "unavailable", None, [], [error_entry(None, code)])
        if self.mode == "mock":
            return self._body(stop, now, "mock", now, self._mock(stop, now), [])

        call, waiting, block = False, cast("threading.Event | None", None), ""
        lane: Lane | None = CHECK if caller == "check" else ARRIVAL   # 이번 호출이 쓴 몫(None = 평소 간격)
        with self.lock:
            stamp = self.cache.get(stop, cast("tuple[None, list[Row]]", (None, [])))[0]
            if stamp is None or now - stamp >= window:
                waiting = self.pending.get(stop)
                failure = self.failures.get(stop, (0, ""))
                if waiting:
                    pass
                elif now < failure[0]:
                    block = failure[1]
                elif now < self.backoff_until:
                    block = "backoff"
                elif now < self.next_at or caller == "program":
                    block = "paced"
                else:
                    try:
                        # 누른 만큼만 부르니 하루치를 나눠 쓰는 간격을 기다리지 않는다. 정류장을 바꿔 가며 물어
                        # 하루 한도를 바닥내지 못하게 몫 · 속도 상한(ARRIVAL)을 두고, 넘으면 그 간격으로 받는다
                        allowed, reason, _ = self.ledger.reserve(now, lane=lane)
                        if not allowed and caller == "check":
                            reason = reason if reason == "daily_limit" else "paced"   # 확인 몫을 다 써도 사람 몫으로 넘어가지 않는다
                        elif not allowed:
                            lane = None
                            allowed, reason, _ = self.ledger.reserve(now)
                    except BusError as error:
                        allowed, reason = False, error.code
                    if allowed:
                        call = True
                        if caller == "person":   # 확인이 사람의 1초 간격을 밀지 않는다
                            self.next_at = now + self.config.min_interval
                        waiting = self.pending[stop] = threading.Event()
                    else:
                        block = reason
        if call:
            self._fetch(stop, cast("threading.Event", waiting))   # 부르기로 했으면 위에서 Event 를 만들었다
            if retry_reserve(self, stop, lane):
                self._fetch(stop, self.pending[stop])
        elif waiting:
            waiting.wait(self.config.timeout + 1)
        now = self.clock()
        with self.lock:
            stamp, rows = self.cache.get(stop, cast("tuple[None, list[Row]]", (None, [])))
            failure = self.failures.get(stop)
        age = now - stamp if stamp is not None else None
        if age is not None and age < self.config.cache_seconds:
            status = "fresh" if call else "cached"
        elif age is not None and age <= self.config.stale_seconds:
            status = "stale"
        else:
            status, rows = "error", []
        code = (failure[1] if failure else block) if status in ("stale", "error") else ""
        if status == "error" and not code:
            code = "in_flight" if waiting else "upstream_error"
        return self._body(stop, now, status, stamp, rows, [error_entry(None, code)] if code else [])

    def coming(self, stops: list[str], wait: float = JOURNEY_WAIT) -> dict[str, dict[str, list[float]]]:
        """길찾기용: 정류장(arsId)마다 {노선 id: 버스가 닿는 때(epoch 초)들}. 제때 못 받은 정류장은 빠진다(시간표를 쓴다).

        앞에 적은 정류장부터 JOURNEY_STOPS 곳까지, 한꺼번에 물어 모두 합쳐 wait 초만 기다린다. 오류를 내지 않는다.
        받아 둔 것 · 부르는 중인 것은 정류장 팝업과 함께 쓰고, 팝업의 1초 간격(next_at)은 건드리지 않는다."""
        if self.mode != "live":
            return {}
        wanted = [stop for stop in dict.fromkeys(stops) if self._known(stop)][:JOURNEY_STOPS]
        started: list[str] = []
        waiting: dict[str, threading.Event] = {}
        with self.lock:
            now = self.clock()
            for stop in wanted:
                cached = self.cache.get(stop)
                if cached and now - cached[0] < self.config.cache_seconds:
                    continue
                if stop in self.pending:
                    if now >= self.journey_rest:
                        waiting[stop] = self.pending[stop]
                    continue
                if (now < max(self.journey_rest, self.backoff_until, self.failures.get(stop, (0, ""))[0])
                        or len(self.pending) >= JOURNEY_PENDING):
                    continue
                try:
                    allowed, _, _ = self.ledger.reserve(now, lane=ARRIVAL,   # 넘으면 시간표를 쓴다
                                                        reserve_calls=math.ceil(self.config.daily_limit * JOURNEY_RESERVE))
                except BusError:
                    break
                if not allowed:
                    break
                self.pending[stop] = threading.Event()
                waiting[stop] = threading.Event()   # 섞여 온 401 을 다시 부른 것까지 끝난 때
                started.append(stop)
        for stop in started:
            threading.Thread(target=self._fetch_for_journey, args=(stop, waiting[stop]), daemon=True).start()
        deadline = time.monotonic() + wait
        for event in waiting.values():
            event.wait(max(0.0, deadline - time.monotonic()))
        with self.lock:
            now = self.clock()
            if started and not any(waiting[stop].is_set() for stop in started):
                self.journey_rest = now + JOURNEY_REST
            fresh = {stop: self.cache[stop] for stop in wanted
                     if stop in self.cache and now - self.cache[stop][0] < self.config.cache_seconds}
        return {stop: self._times(stamp, rows) for stop, (stamp, rows) in fresh.items()}

    def _known(self, stop: str) -> bool:
        return stop in self.stops

    def _rows(self, items: list[Row]) -> list[Row]:
        return normalize_arrivals(items)

    def _times(self, stamp: float, rows: list[Row]) -> dict[str, list[float]]:
        return running_times(stamp, rows)

    def _fetch_for_journey(self, stop: str, done: threading.Event) -> None:
        try:
            self._fetch(stop, self.pending[stop])
            if retry_reserve(self, stop, ARRIVAL):
                self._fetch(stop, self.pending[stop])
        finally:
            done.set()

    def _fetch(self, stop: str, done: threading.Event) -> None:
        try:
            rows = self._rows(self.fetch(stop, self.config))
            with self.lock:
                self.cache[stop] = (self.clock(), rows)
                self.failures.pop(stop, None)
                self.auth_strikes, self.last_ok = 0, self.clock()
                if len(self.cache) > 5000:   # 정류장 8천여 곳: 오래된 것부터 버린다
                    for old in sorted(self.cache, key=lambda k: self.cache[k][0])[:1000]:
                        del self.cache[old]
        except Exception as error:
            # urllib 예외에는 키가 든 주소가 있을 수 있다: 코드만 남긴다
            code = error.code if isinstance(error, BusError) else "upstream_error"
            with self.lock:
                note_failure(self, stop, code, 30)
        finally:
            with self.lock:
                self.pending.pop(stop, None)
            done.set()

    def _mock(self, stop: str, now: float) -> list[Row]:
        if self.mock_routes is None:
            try:
                self.mock_routes = read_route_list(self.config.routes_file)
            except (OSError, ValueError, KeyError, TypeError):
                self.mock_routes = []
        sid, rows = self.stops[stop].get("id"), cast("list[Row]", [])
        for i, route in enumerate(r for r in self.mock_routes if sid in r.get("stopIds", [])):
            wait = int((now / 7 + i * 97) % 900)
            rows.append({"routeId": route["id"], "name": route["name"], "type": route.get("type", "other"), "direction": None,
                         "buses": [{"message": f"{wait // 60}분후[예시]", "seconds": wait, "last": False}]})
        return rows

    def _body(self, stop: str, now: float, status: str, stamp: float | None, rows: list[Row], errors: list[Row]) -> Row:
        try:
            quota = self.ledger.view(now)
        except BusError:
            quota = {"day": day_bounds(now)[0], "used": None, "limit": self.config.daily_limit, "remaining": None}
        return {"schemaVersion": 1, "ok": status in ("fresh", "cached", "mock") and not errors, "mode": self.mode,
                "stop": stop, "status": status, "fetchedAt": iso(stamp) if stamp is not None else None,
                "ageSeconds": max(0, round(now - stamp, 1)) if stamp is not None else None,
                "pollAfterSeconds": 30, "arrivals": rows, "quota": quota, "errors": errors}


class GyeonggiArrivalService(BusArrivalService):
    """경기 정류소(stationId) 도착 — 길찾기(coming)만 쓴다. 정류소 id 는 길찾기 자료(bus-gbis.json)에서만 오니 목록으로 거르지 않는다."""

    def __init__(self, config: ArrivalConfig | None = None, *, fetch: Callable[[str, ArrivalConfig], list[Row]] | None = None,
                 clock: Callable[[], float] | None = None):
        super().__init__(config or ArrivalConfig.gyeonggi_from_env(), stops={}, fetch=fetch or gyeonggi_bus.fetch_arrivals, clock=clock)

    def _known(self, stop: str) -> bool:
        return True

    def _rows(self, items: list[Row]) -> list[Row]:
        return gyeonggi_rows(items)

    def _times(self, stamp: float, rows: list[Row]) -> dict[str, list[float]]:
        return gyeonggi_times(stamp, rows)


class RegionArrivals:
    """길찾기가 묻는 정류장을 지역 서비스에 나눠 묻는다: GYEONGGI_STOP 으로 시작하면 경기, 아니면 서울."""

    def __init__(self, seoul: BusArrivalService, gyeonggi: GyeonggiArrivalService):
        self.seoul, self.gyeonggi = seoul, gyeonggi

    def coming(self, stops: list[str], wait: float = JOURNEY_WAIT) -> dict[str, dict[str, list[float]]]:
        """BusArrivalService.coming 과 같다. 두 지역을 나란히 물어 모두 합쳐 wait 초만 기다린다."""
        gyeonggi = [stop.removeprefix(GYEONGGI_STOP) for stop in stops if stop.startswith(GYEONGGI_STOP)]
        seoul = [stop for stop in stops if not stop.startswith(GYEONGGI_STOP)]
        if not gyeonggi:
            return self.seoul.coming(seoul, wait)
        got: dict[str, dict[str, list[float]]] = {}
        asking = threading.Thread(target=lambda: got.update(self.seoul.coming(seoul, wait)), daemon=True)
        if seoul:
            asking.start()
        theirs = self.gyeonggi.coming(gyeonggi, wait)
        if seoul:
            asking.join()
        return {**got, **{GYEONGGI_STOP + stop: times for stop, times in theirs.items()}}
