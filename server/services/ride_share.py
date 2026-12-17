"""타고 가기 위치 공유 링크(2026-12-04 계획서 plans/feature/20261204-슝-위치-공유-링크-웹 · 결정 D1~D7 A).

로그인한 회원이 타고 가기 중 공유를 만들면 링크(<SYUNG_SHARE_URL>/share/<번호> — 옛 /s/<번호> 도 같은 화면으로 열린다)가 생기고, 링크를 가진 누구나 로그인 없이
친구가 탄 열차 · 지금 역 → 다음 역 · 남은 정거장 · 갈아탈 역 · 도착 시각을 본다(D1 — 좌표는 받지도 내지도 않는다).

- 따라가기: Live Activity 와 같은 셈(services/ride_activity.py parse_ride · advance · content_state)을 푸시 없이 돌린다 —
  APNs 가 꺼져 있어도, Android · 웹에서 보내도 서버가 탄 열차를 15초마다 따라간다(D5 · jobs/ride_share.py). 기존 Live Activity 장부와 따로다.
- 끝: 도착(마지막 구간을 지남 · 또는 폰이 PUT arrived:true 로 실제 도착을 알림) · 보낸 사람이 끄기 · 만든 때부터 3시간 중 먼저(D3). 한 사람에 공유 하나 — 새로 만들면 앞 것은 끝난다.
- 저장: 회원 DB ride_shares(마이그레이션 12) — 링크 번호는 해시로만. 서버를 다시 켜도 DB 에서 다시 읽어 잇는다.
  끝나면 맡긴 길을 지우고 줄은 하루 뒤 지운다. 탈퇴하면 줄이 같이 지워지고 다음 차례에 메모리에서도 빠진다.
- 도착 시각 arrivesAt: 타는 중이면 지금 탄 구간의 내릴 역(정류장 — legs 의 "now" 줄 to) 시각, 그 밖에는 목적지 계획 시각 —
  마지막 걷기부터는 남은 걷기로 셈한 목적지 시각(ride_activity.walk_home)
  (2026-12-17 사용자 「내릴 역 시각으로 맞추자」 — D7 「계획 시각 그대로」를 바꿈). 본문에 alightAt 칸이 있으면 탄 열차를 따라가고
  (ride_activity.py 머리글 「도착 시각」) 칸이 없는 옛 앱 · 웹은 계획의 내릴 역 시각이다. 남은 정거장은 지금 구간(지하철)의 내릴 역까지.
  경로 전체(지나온 · 지금 · 남은)의 탈 구간 역 이름은 legs(2026-12-08 추가 — 기존 칸은 그대로).
- 버스 구간(2026-12-13 추가 — 받는 화면에서 버스 줄이 회색 한 줄 · 정류장이 안 나오던 것): 보내는 쪽이 버스 구간에 실은
  정류장 이름(stations · 한국어 그대로)을 맡겨 두었다 stations(legs · board · 지금 구간)로 돌려주고, 노선 색(color #rrggbb)을
  line 옆 color 로 돌려준다(지하철 · 모르면 null — 받는 쪽이 노선 이름으로 칠한다). 칸을 안 싣는 옛 앱 · 웹은 지금처럼 null.
- 없는 번호 · 끝난 번호 · 꺼진 기능은 같은 답({"status":"ended"}). 도착으로 끝난 뒤 30분은 「도착」을 보여 준다
  (그 경로 legs 는 메모리에만 30분 — DB 의 맡긴 길은 그대로 지운다 · 서버를 다시 켜면 []).
- 한도: 동시 300(Live Activity 와 따로 센다) · 새로 만들기 1분 60 · 한 사람 1시간 10 · 조회 주소 하나 1분 60 · 맞지 않는 번호 조회 10분 60.
  요청한 쪽 주소는 메모리에만(찍지 않는다).
"""
from __future__ import annotations

import hashlib
import json
import re
import secrets
import threading
import time
from collections import deque
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, cast

from server.config import RideShareConfig
from server.services.ride_activity import ALIGHT_RANGE, HOLD_FOR, MAX_TEXT, RideActivityError, advance, content_state, keep_display, parse_ride, ride_alight, walks_home

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    from server.services.ride_activity import Activity, Leg, RailView, RideRequest
    from server.store.members import MemberStore

    Row = dict[str, Any]

SHARE_ID = re.compile(r"[A-Za-z0-9_-]{22}")   # secrets.token_urlsafe(16) — 128비트
LIFE = 3 * 3600             # 만든 때부터 3시간이면 끝(D3)
ARRIVED_SHOW = 30 * 60      # 도착으로 끝난 뒤 받는 화면에 「도착」을 보여 주는 시간
KEEP_ENDED = 86400          # 끝난 줄은 하루 뒤 지운다
PRUNE_EVERY = 600
MAX_SHARES = 300            # 동시에 따라가는 공유 수
NEW_PER_MINUTE = 60         # 새로 만들기(전체 · 1분)
NEW_PER_USER = 10           # 새로 만들기(한 사람 · 1시간)
USER_WINDOW = 3600
VIEW_PER_MINUTE = 60        # 조회(주소 하나 · 1분) — 받는 화면은 20초마다 묻는다
MISS_PER_WINDOW = 60        # 맞지 않는 번호 조회(주소 하나 · 10분) — 번호 맞히기를 막는다
MISS_WINDOW = 600
CLIENTS_MAX = 10000         # 조회 한도를 세는 주소 수 상한(넘치면 비운다 — 메모리가 끝없이 늘지 않게)
# 맡긴 길에서 남기는 칸(앱 app/src/map/liveActivity.ts LEG_KEYS 와 같다) — 그림 자리(path · point …) 좌표는 저장하지 않는다(D1)
LEG_KEYS = ("type", "seconds", "label", "departs", "arrives", "wait", "from", "to", "stations", "line", "trainNo", "route", "toward", "color")
ENDED: dict[str, Any] = {"ok": True, "status": "ended"}


class RideShareError(Exception):
    """만들기 · 바로잡기가 틀렸다 — routes 가 {"error": {code, message}} 로 답한다."""

    def __init__(self, status: int, code: str, message: str):
        super().__init__(code)
        self.status, self.code, self.message = status, code, message


def share_hash(share_id: str) -> str:
    return hashlib.sha256(share_id.encode()).hexdigest()


class _NoTrains:
    """열차 자료가 없을 때(차례가 아직 안 돌았다 · 개발 서버) — 걷기 · 버스 · 지하철 모두 계획 시각으로만 넘어간다."""

    def trains(self, line: str) -> list[Row]:
        return []

    def guess(self, line: str, at: int, toward: int, after: float) -> str | None:
        return None

    def station_id(self, line: str, name: str) -> int | None:
        return None

    def station_name(self, station: int) -> str | None:
        from server.services import journey_graph   # 역 이름은 들고 있는 자료(바깥을 부르지 않는다) — 첫 차례 전에도 이름이 나오게
        return journey_graph.station_name(station)

    def alight_at(self, line: str, row: Row, stations: list[int], now: float) -> float | None:
        return None


@dataclass
class Share:
    id_hash: str
    user_id: int
    name: str                   # 보낸 사람 닉네임(만들 때 · 다시 켤 때 읽는다)
    from_name: str | None       # 출발 이름(웹 · 앱이 검색한 장소를 출발로 골랐을 때만 — 내 위치 · 주소면 null)
    activity: Activity
    created_at: float
    expires_at: float
    saved: tuple[int, str, str | None]   # DB 에 적은 지금 자리(leg, step, train)


def _from_name(value: object) -> str | None:
    """맡기기 본문의 from(출발 이름) — 없거나 빈 글이면 null, 글이 아니거나 너무 길면 RideActivityError(400).
    서버는 장소인지 주소인지 다시 가르지 못한다 — 웹 · 앱이 /place 결과 kind "place" 를 출발로 골랐을 때만 싣는다(계약)."""
    if value is None:
        return None
    if not isinstance(value, str) or len(value) > MAX_TEXT:
        raise RideActivityError(400, "bad_request", "from 이 맞지 않아요")
    return value.strip() or None


def _clean_request(row: Row) -> dict[str, Any]:
    """저장할 맡기기 본문 — 서버가 읽는 칸만(좌표가 든 그림 자리는 버린다)."""
    plan = cast("Row", row.get("plan")) if isinstance(row.get("plan"), dict) else {}
    legs: object = plan.get("legs")
    items = cast("list[object]", legs) if isinstance(legs, list) else []
    kept = [{key: leg[key] for key in LEG_KEYS if key in leg} for leg in (cast("Row", item) for item in items if isinstance(item, dict))]
    clean_plan: dict[str, Any] = {"legs": kept}
    if isinstance(plan.get("arrives"), str):
        clean_plan["arrives"] = plan["arrives"]
    return {key: row[key] for key in ("to", "from", "leg", "step", "trainNo", "hold", "alightAt") if key in row} | {"plan": clean_plan}


def _saved_request(request: Row, activity: Activity, ref_at: int) -> str:
    """DB 에 적을 맡기기 본문. 마지막 걷기면 지금 목적지 도착 시각을 alightAt 에 실어 서버를 다시 켜도 걷기 시작한 때부터 센 그대로 잇는다.
    ref_at(같이 적는 때)에서 ALIGHT_RANGE 밖의 수는 null 로 — 그대로 두면 다시 켤 때 틀린 본문이 되어 공유가 끝난다(_from_row)."""
    at = activity.arrival_at if walks_home(activity.legs, activity.leg) else request.get("alightAt")
    if at is not None:
        request = {**request, "alightAt": at if abs(at - ref_at) <= ALIGHT_RANGE else None}
    return json.dumps(request, ensure_ascii=False, separators=(",", ":"))


def _progress_of(activity: Activity) -> tuple[int, str, str | None]:
    return activity.leg, activity.step, activity.train


def _stops_left(activity: Activity) -> int | None:
    """지금 지하철 구간의 내릴 역까지 남은 정거장(타는 중이면 이번 역부터, 기다리는 중이면 탈 역부터)."""
    leg = activity.legs[activity.leg]
    if leg.kind != "ride":
        return None
    last = len(leg.stations) - 1
    if activity.step == "ride" and activity.now_at in leg.stations:
        return last - leg.stations.index(activity.now_at)
    return last


def _vehicle(kind: str) -> str | None:
    return {"ride": "subway", "bus": "bus"}.get(kind)


def _transfer(activity: Activity) -> dict[str, Any] | None:
    """다음에 갈아탈 곳 — 지금(또는 곧 탈) 탈 것에서 내린 뒤 또 탈 것이 있으면 {station: 내릴 역 · 정류장, line, vehicle, color: 그 버스 색 | null}."""
    rides = [index for index in range(activity.leg, len(activity.legs)) if activity.legs[index].kind != "walk"]
    if len(rides) < 2:
        return None
    here, following = activity.legs[rides[0]], activity.legs[rides[1]]
    return {"station": here.to, "line": following.line, "vehicle": _vehicle(following.kind), "color": following.color}


def _stations(activity: Activity, view: RailView) -> list[str] | None:
    """지금 탈 구간(기다리는 중 · 타는 중)의 역 · 정류장 이름 — 탄 곳 → 내릴 곳 차례. 이름을 하나라도 모르면 null(번호 · 좌표는 내지 않는다)."""
    return _station_names(activity.legs[activity.leg], view)


def _station_names(leg: Leg, view: RailView) -> list[str] | None:
    """탈 구간의 역 · 정류장 이름(탄 곳 → 내릴 곳 · 양 끝 포함). 지하철은 역 번호를 이름으로(하나라도 모르면 null),
    버스는 보내는 쪽이 실은 정류장 이름 그대로(안 실었으면 null). 걷기는 null."""
    if leg.kind == "bus":
        return list(leg.stops) or None
    if leg.kind != "ride":
        return None
    names = [view.station_name(station) for station in leg.stations]
    return [name for name in names if name is not None] if None not in names else None


def _board(activity: Activity, view: RailView) -> dict[str, Any] | None:
    """걷는 중이면 다음에 탈 곳 {station: 탈 역 · 정류장 이름, line, vehicle, color: 버스 색 | null, stations: 그 구간의 역 · 정류장 이름 | null}
    (뒤에 탈 것이 없으면 null)."""
    if activity.legs[activity.leg].kind != "walk":
        return None
    following = next((leg for leg in activity.legs[activity.leg + 1:] if leg.kind != "walk"), None)
    if following is None:
        return None
    return {"station": following.origin, "line": following.line, "vehicle": _vehicle(following.kind), "color": following.color,
            "stations": _station_names(following, view)}


def _legs(activity: Activity, view: RailView) -> list[dict[str, Any]]:
    """출발 → 도착 경로 전체의 탈 구간(걷기는 뺀다) 차례대로
    {line, vehicle, color: 버스 색 | null, from: 탈 역 · 정류장 이름, to: 내릴 역 · 정류장 이름, stations: 그 구간의 역 · 정류장 이름 | null,
     status: "done"(지나옴) | "now"(지금 기다리는 · 타는 구간) | "later"(아직)}.
    걷는 중에는 "now" 가 없다(다음 탈 구간이 "later"). 갈아탄 뒤 구간의 역까지 보이게(2026-12-08 건대입구 → 2호선 뒤 역이 안 보임 ·
    사용자 「경로 전체를 보내서 다 보여지게」). 좌표 · 역 번호는 내지 않는다."""
    def status(index: int) -> str:
        if index < activity.leg:
            return "done"
        return "now" if index == activity.leg else "later"
    return [{"line": leg.line, "vehicle": _vehicle(leg.kind), "color": leg.color, "from": leg.origin, "to": leg.to, "stations": _station_names(leg, view),
             "status": status(index)}
            for index, leg in enumerate(activity.legs) if leg.kind != "walk"]


def share_view(share: Share, view: RailView) -> dict[str, Any]:
    """받는 화면 응답(따라가는 중). 좌표는 없다."""
    activity = share.activity
    content = content_state(activity, view)
    leg = activity.legs[activity.leg]
    subway, alight = leg.kind == "ride", ride_alight(activity)
    return {"ok": True, "status": content["step"], "name": share.name, "from": share.from_name, "to": activity.to_name,
            "vehicle": _vehicle(leg.kind), "line": content["line"], "color": leg.color,
            "train": activity.train if subway and activity.step != "walk" else None,
            "now": content["now"], "next": content["next"], "stopsLeft": _stops_left(activity), "transfer": _transfer(activity),
            "stations": _stations(activity, view), "board": _board(activity, view), "legs": _legs(activity, view),
            "arrivesAt": activity.arrival_at if alight is None else alight, "live": subway and activity.step == "ride" and activity.tracked}


class RideShareService:
    """공유 장부(메모리 + 회원 DB) + 차례(tick)마다 탄 열차를 따라간다."""

    def __init__(self, store: MemberStore, config: RideShareConfig | None = None, *, members_on: Callable[[], bool] = lambda: True,
                 rail: Callable[[list[str]], RailView] | None = None, clock: Callable[[], float] = time.time):
        self.store, self.config = store, config or RideShareConfig.from_env()
        self.members_on = members_on   # 회원 기능이 꺼져 있으면 아무도 못 만든다(조회는 늘 같은 답)
        self.rail, self.clock = rail, clock
        self.wake = threading.Event()   # 새로 만들면 다음 차례를 바로
        self._lock = threading.Lock()
        self._create_lock = threading.Lock()   # 만들기는 하나씩(같은 회원이 동시에 두 번 만들 때 DB · 메모리가 어긋나지 않게)
        self._loaded = False
        self._shares: dict[str, Share] = {}     # id_hash → 공유
        self._by_user: dict[int, str] = {}      # 회원 → 지금 공유의 id_hash
        self._view: RailView = _NoTrains()      # 마지막 차례의 열차 자료(조회는 이것으로 그린다)
        self._recent: deque[tuple[float, int]] = deque()   # 새로 만든 때 · 회원
        self._views: dict[str, deque[float]] = {}          # 주소 → 조회 시각(1분)
        self._misses: dict[str, deque[float]] = {}         # 주소 → 맞지 않는 번호 조회 시각(10분)
        self._pruned_at = 0.0
        self._arrived: dict[str, tuple[float, list[dict[str, Any]]]] = {}   # id_hash → (도착한 때, 경로 전체 legs) — 메모리에만 ARRIVED_SHOW 동안

    @property
    def enabled(self) -> bool:
        return self.config.enabled and self.members_on()

    def count(self) -> int:
        with self._lock:
            return len(self._shares)

    # ---- 다시 켤 때
    def _load(self) -> None:
        """처음 한 번: DB 의 끝나지 않은 공유를 메모리로. 읽지 못하는 줄은 끝낸다."""
        with self._lock:
            if self._loaded:
                return
        rows = self.store.open_ride_shares()
        broken: list[str] = []
        with self._lock:
            if self._loaded:
                return
            for row in rows:
                share = self._from_row(row)
                if share is None:
                    broken.append(row["id_hash"])
                    continue
                self._put(share)
            self._loaded = True
        for id_hash in broken:
            self.store.end_ride_share(id_hash, int(self.clock()), "expired")

    def _from_row(self, row: Row) -> Share | None:
        try:
            request = cast("Row", json.loads(row["request"]))
            ride = parse_ride(request, float(row["ref_at"]))
            from_name = _from_name(request.get("from"))
        except (ValueError, TypeError, KeyError, AttributeError, RideActivityError):
            return None
        activity = ride.activity(row["id_hash"], "", float(row["created_at"]), float(row["expires_at"]), self.clock())
        leg, step = int(row["leg"]), str(row["step"])
        if 0 <= leg < len(activity.legs) and (step == "walk") == (activity.legs[leg].kind == "walk"):
            if (activity.leg, activity.step, activity.train) != (leg, step, row["train"]):
                activity.alight_at, activity.alight_phone = None, False   # 폰이 준 내릴 역 시각은 알린 자리의 것 — 옮긴 자리에는 쓰지 않는다
            activity.leg, activity.step, activity.train = leg, step, row["train"]
        # 폰 따르기: 붙든 시간은 다시 켠 때가 아니라 마지막 알림(ref_at — 맡기기 · 바로잡기 때 적는다)부터 센다
        activity.held_until = float(row["ref_at"]) + HOLD_FOR if ride.hold else 0.0
        return Share(row["id_hash"], int(row["user_id"]), str(row["display_name"]), from_name, activity, float(row["created_at"]),
                     float(row["expires_at"]), _progress_of(activity))

    def _put(self, share: Share) -> None:
        """잠근 채 부른다."""
        old = self._by_user.get(share.user_id)
        if old and old != share.id_hash:
            self._shares.pop(old, None)
        self._shares[share.id_hash] = share
        self._by_user[share.user_id] = share.id_hash

    def _drop(self, id_hash: str) -> Share | None:
        """잠근 채 부른다."""
        share = self._shares.pop(id_hash, None)
        if share and self._by_user.get(share.user_id) == id_hash:
            del self._by_user[share.user_id]
        return share

    # ---- 보내는 사람(로그인)
    def _parse(self, body: object, now: float) -> tuple[RideRequest, str | None, dict[str, Any]]:
        if not isinstance(body, dict):
            raise RideShareError(400, "bad_request", "본문이 맞지 않아요")
        row = cast("Row", body)
        try:
            ride, from_name = parse_ride(row, now), _from_name(row.get("from"))
        except RideActivityError as error:
            raise RideShareError(error.status, error.code, error.message) from None
        return ride, from_name, _clean_request(row)

    def create(self, user_id: int, name: str, body: object) -> dict[str, Any]:
        """새 공유 → {id, url, expiresAt}. 그 사람의 앞 공유는 끝난다."""
        if not self.enabled:
            raise RideShareError(404, "not_found", "위치 공유가 꺼져 있어요")
        self._load()
        now = self.clock()
        ride, from_name, request = self._parse(body, now)
        with self._create_lock:
            with self._lock:
                self._admit(now, user_id)
            share_id = secrets.token_urlsafe(16)
            id_hash = share_hash(share_id)
            expires = now + LIFE
            activity = ride.activity(id_hash, "", now, expires, now)
            progress = _progress_of(activity)
            if not self.store.add_ride_share(id_hash, user_id, _saved_request(request, activity, int(now)), int(now),
                                             progress, int(now), int(expires)):
                raise RideShareError(401, "login", "로그인이 필요해요")   # 그사이 탈퇴했다
            with self._lock:
                self._put(Share(id_hash, user_id, name, from_name, activity, now, expires, progress))
        self.wake.set()
        return {"id": share_id, "url": f"{self.config.base_url}/share/{share_id}", "expiresAt": round(expires)}

    def _admit(self, now: float, user_id: int) -> None:
        """새로 만들기 한도(잠근 채 부른다): 동시 MAX_SHARES(바꿔 끼우는 내 공유는 빼고) · 1분 NEW_PER_MINUTE · 한 사람 1시간 NEW_PER_USER."""
        while self._recent and now - self._recent[0][0] >= USER_WINDOW:
            self._recent.popleft()
        busy = len(self._shares) - (1 if user_id in self._by_user else 0)
        if (busy >= MAX_SHARES or sum(1 for when, _ in self._recent if now - when < 60) >= NEW_PER_MINUTE
                or sum(1 for _, who in self._recent if who == user_id) >= NEW_PER_USER):
            raise RideShareError(429, "limit", "지금은 공유를 더 만들 수 없어요")
        self._recent.append((now, user_id))

    def update(self, user_id: int, body: object) -> dict[str, Any]:
        """지금 공유의 길 · 자리를 바로잡는다(앱 · 웹이 앞에 와서 다시 알릴 때 · 다른 길로 바꿨을 때) → {ok, expiresAt}.
        hold:true 면 그 자리를 붙든다(폰 따르기 · ride_activity HOLD_FOR — 보내는 쪽은 1분마다 같은 자리를 다시 보낸다).
        arrived:true 면 폰이 실제로 도착했다 — 계획 시각 · 붙들기를 기다리지 않고 지금 「도착」으로 끝낸다(도착 시각 = 지금 ·
        2026-12-10 노원: 계획 시각 + 붙들기 3분 동안 받는 쪽이 「걷는 중」). 칸이 없는 옛 앱은 그대로."""
        if not self.enabled:
            raise RideShareError(404, "not_found", "위치 공유가 꺼져 있어요")
        self._load()
        now = self.clock()
        ride, from_name, request = self._parse(body, now)
        arrived = cast("Row", body).get("arrived", False)
        if not isinstance(arrived, bool):
            raise RideShareError(400, "bad_request", "arrived 가 맞지 않아요")
        done: list[dict[str, Any]] = []   # 도착이면 도착 화면 경로
        with self._lock:
            id_hash = self._by_user.get(user_id)
            share = self._shares.get(id_hash) if id_hash else None
            if share is None:
                raise RideShareError(404, "not_found", "지금 공유가 없어요")
            activity = ride.activity(share.id_hash, "", share.created_at, share.expires_at, now)
            keep_display(activity, share.activity, ride.alight)
            saved = _saved_request(request, activity, int(now))
            if arrived:   # 차례(tick)의 도착과 같이 끝낸다 — 경로는 모두 지나옴. 메모리는 DB 에 끝을 적은 뒤에 바꾼다
                activity.leg = len(activity.legs)
                done = _legs(activity, self._view)
            else:
                share.activity, share.from_name = activity, from_name
                share.saved = _progress_of(activity)
        if arrived:
            self._end(share.id_hash, int(now), "arrived", done)
            return {"ok": True, "expiresAt": round(share.expires_at)}
        self.store.update_ride_share(share.id_hash, saved, int(now), share.saved)
        self.wake.set()
        return {"ok": True, "expiresAt": round(share.expires_at)}

    def stop(self, user_id: int) -> bool:
        """보낸 사람이 끈다 → 끈 공유가 있었나."""
        self._load()
        with self._lock:
            id_hash = self._by_user.get(user_id)
        return id_hash is not None and self._end(id_hash, int(self.clock()), "stopped")

    def _end(self, id_hash: str, now: int, reason: str, legs: list[dict[str, Any]] | None = None) -> bool:
        """DB 에 끝을 적은 뒤에만 메모리에서 뺀다(잠그지 않고 부른다) → DB 에서 끝낸 줄이 있었나.
        DB 쓰기가 실패하면(예외) 메모리에 그대로 남아 — 서버를 다시 켜도 DB 와 같다 · 차례가 다음에 다시 끝낸다(PR #321 리뷰).
        legs: 도착이면 도착 화면의 경로 전체(메모리에만 ARRIVED_SHOW 동안)."""
        ended = self.store.end_ride_share(id_hash, now, reason)
        with self._lock:
            if legs is not None:
                self._arrived[id_hash] = (now, legs)
            self._drop(id_hash)
        return ended

    def mine(self, user_id: int | None) -> dict[str, Any]:
        """{enabled, share: {createdAt, expiresAt} | null, kakaoKey?} — 링크 번호는 해시로만 두어 다시 줄 수 없다(만들 때 받은 url 을 쓴다).
        kakaoKey: 카카오 JavaScript 키(KAKAO_JS_KEY) — 켜져 있고 키가 있을 때만 싣는다(없으면 칸 없음 = 카카오톡 단추 끔)."""
        if not self.enabled:
            return {"enabled": False, "share": None}
        extra: dict[str, Any] = {"kakaoKey": self.config.kakao_js_key} if self.config.kakao_js_key else {}
        if user_id is None:
            return {"enabled": True, "share": None, **extra}
        self._load()
        with self._lock:
            id_hash = self._by_user.get(user_id)
            share = self._shares.get(id_hash) if id_hash else None
            found = {"createdAt": round(share.created_at), "expiresAt": round(share.expires_at)} if share else None
        return {"enabled": True, "share": found, **extra}

    # ---- 받는 사람(로그인 없음)
    def _count(self, book: dict[str, deque[float]], client: str, now: float, window: float, most: int) -> bool:
        """잠근 채 부른다: 이 주소의 window 초 안 횟수가 most 보다 적으면 하나 세고 True."""
        if len(book) > CLIENTS_MAX:
            book.clear()
        times = book.setdefault(client, deque())
        while times and now - times[0] >= window:
            times.popleft()
        if len(times) >= most:
            return False
        times.append(now)
        return True

    def view(self, share_id: str, client: str = "") -> dict[str, Any]:
        """받는 화면 응답. 없는 · 끝난 번호는 ENDED. 한도를 넘으면 RideShareError(429)."""
        now = self.clock()
        with self._lock:
            if not self._count(self._views, client, now, 60, VIEW_PER_MINUTE):
                raise RideShareError(429, "limit", "잠시 뒤에 다시 볼 수 있어요")
        if not self.enabled:
            return dict(ENDED)
        self._load()
        id_hash = share_hash(share_id) if SHARE_ID.fullmatch(share_id) else ""
        with self._lock:
            share = self._shares.get(id_hash) if id_hash else None
            if share is not None and share.activity.leg >= len(share.activity.legs):   # 차례가 도착으로 끝내는 중(DB 끝 기록 전 · 실패하면 다음 차례까지)
                kept = self._arrived.get(id_hash)
                return ({"ok": True, "status": "arrived", "name": share.name, "arrivedAt": round(kept[0]), "legs": kept[1]}
                        if kept else dict(ENDED))
            if share is not None and now < share.expires_at:   # 차례가 늦어도 3시간을 넘겨 보이지 않는다
                return share_view(share, self._view)
            if share is not None:
                return dict(ENDED)
            if not self._count(self._misses, client, now, MISS_WINDOW, MISS_PER_WINDOW):
                raise RideShareError(429, "limit", "잠시 뒤에 다시 볼 수 있어요")
        row = self.store.ride_share(id_hash) if id_hash else None
        if row and row["end_reason"] == "arrived" and row["ended_at"] is not None and now - row["ended_at"] < ARRIVED_SHOW:
            with self._lock:   # 도착 화면에도 경로 전체(메모리에만 30분 — 사용자 답 2026-12-08 · 그사이 서버를 다시 켰으면 [])
                kept = self._arrived.get(id_hash)
            return {"ok": True, "status": "arrived", "name": row["display_name"], "arrivedAt": row["ended_at"],
                    "legs": kept[1] if kept else []}
        return dict(ENDED)

    # ---- 차례
    def tick(self) -> int:
        """한 차례: 탄 열차를 따라가 자리를 옮기고, 도착 · 만료는 끝낸다. 끝낸 수."""
        self._load()
        now = self.clock()
        if now - self._pruned_at >= PRUNE_EVERY:
            self._pruned_at = now
            self.store.prune_ride_shares(int(now) - KEEP_ENDED)
        with self._create_lock:   # 만드는 중(DB 에 넣고 메모리에 넣기 전)인 공유를 빼지 않게
            alive = self.store.open_ride_share_ids()   # 탈퇴 · 다른 곳에서 끝난 줄은 메모리에서도 뺀다
            with self._lock:
                for id_hash in [key for key in self._shares if key not in alive]:
                    self._drop(id_hash)
        with self._lock:
            lines = sorted({leg.line for share in self._shares.values() for leg in share.activity.legs[share.activity.leg:]
                            if leg.kind == "ride"})
        view: RailView = self.rail(lines) if self.rail and lines else _NoTrains()   # 바깥 자료는 잠그지 않고 받는다
        ended: list[tuple[str, str]] = []
        moved: list[tuple[int, str, str | None, str]] = []
        with self._lock:
            self._view = view
            for id_hash in [key for key, (when, _) in self._arrived.items() if now - when >= ARRIVED_SHOW]:
                del self._arrived[id_hash]
            for share in list(self._shares.values()):
                activity = share.activity
                if now >= share.expires_at:
                    ended.append((share.id_hash, "expired"))
                    continue
                advance(activity, now, view)
                if activity.leg >= len(activity.legs):
                    ended.append((share.id_hash, "arrived"))
                    self._arrived[share.id_hash] = (now, _legs(activity, view))   # 모든 구간 done — DB 에 끝을 적는 동안에도 「도착」
                    continue
                progress = _progress_of(activity)
                if progress != share.saved:
                    share.saved = progress
                    moved.append((*progress, share.id_hash))
        self.store.save_ride_share_progress(moved)
        for id_hash, reason in ended:   # 하나씩 DB 에 끝을 적고 메모리에서 뺀다 — 실패하면 남은 것은 다음 차례에 다시
            self._end(id_hash, int(now), reason)
        return len(ended)
