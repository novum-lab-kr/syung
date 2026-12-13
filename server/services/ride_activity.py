"""길찾기 Live Activity 서버 푸시(2026-12-01 · 계획서 20261130 D1 B): 앱이 「이 길로 출발」 때 맡긴 길과 푸시 토큰으로
앱이 뒤에 있어도 잠금 화면 · 다이내믹 아일랜드의 「지금 단계 · 이번 역 · 다음 역」을 APNs 로 고친다.

정한 것(2026-12-01 사용자 · 아테나 전달 Q1~Q5 모두 A):
- 앱이 지금 구간 차례 · 단계 · 붙든 열차 번호를 같이 보낸다(없으면 구간 0 · 길찾기 때 짐작한 열차). 앱이 앞에 오면 다시 보내 바로잡는다.
- 기다리기 · 갈아타기: 서버가 길찾기 셈(journey_graph.next_live_train)으로 탈 열차를 짐작 — 그 열차가 탈 역을 떠나면 타는 중.
- 탄 열차를 못 찾으면 마지막 표시 그대로, 3분 넘으면 live:false 한 번.
- 버스 · 걷기는 따라가지 않고 계획 시각으로 넘긴다(버스는 구간 시작 · 출발 때).
  버스 구간은 정류장 이름 목록 stations(글 · 탄 정류장 → 내릴 정류장)과 노선 색 color(#rrggbb)를 받아 둔다(2026-12-13 위치 공유 —
  길찾기 답에 정류장 이름이 없어 보내는 쪽이 버스 층에서 읽어 싣는다 · 없으면 빈 목록 · 색 null). 지하철 stations 는 역 번호 그대로.
- 로그인 없이 받고 한꺼번에 300개까지. 바뀐 것이 있을 때만 보낸다.
- 내릴 역(갈아타기 · 마지막) 바로 앞 역에서 한 번 소리 · 진동 알림(alert)을 같이 싣는다(2026-12-01 사용자 「자고 있으면 깨워야」 ·
  일반 알림 · 앱 설정으로 끔 alerts:false). 탄 열차를 그 차례에 실제로 봤을 때만 — 계획 시각 짐작으로는 깨우지 않는다(틀린 깨움 방지). 장부는 메모리(서버를 다시 띄우면 앱이 앞에 올 때 다시 맡긴다).
- 폰 따르기(2026-12-08 사용자 「폰이 살아 있으면 폰 따르기」): 맡기기 본문에 hold:true 가 있으면 그때부터 HOLD_FOR 동안
  서버는 구간 · 단계를 스스로 옮기지 않는다(폰이 걷는 중이라 하면 계획 시각이 지나도 걷는 중). 보내는 쪽은 약 1분마다 지금 자리를
  같은 모양으로 다시 보낸다. 알림이 끊기면(앱이 뒤로 가 멈춤 · 화면 꺼짐) HOLD_FOR 뒤 지금처럼 시각 · 실시간으로 넘긴다.
  hold 가 없는 옛 앱은 그대로다. 타는 중이면 붙든 동안에도 이번 역 · 다음 역은 실시간으로 고친다(단계는 그대로).
카드 글은 웹 카드 셈(web/lib/ride-along.mts walkTitle · waitTitle · rideTitle) 그대로다 — 고치면 같이 고친다.
언어(2026-12-09 다국어): 맡기기 본문 lang(ko · en · ja · zh-Hans · zh-Hant — 언어 태그도 받는다 · 모르면 en · 없으면 ko).
  ko 는 위 글 그대로, 그 밖은 services/i18n_messages.py LIVE 글 + 역 · 노선 이름 번역(title · now · next · 알림). line 은 한국어 그대로.
  위치 공유(ride_share.py)는 lang 을 읽지 않는다 — 받는 화면이 이름을 바꾼다.
푸시 토큰은 기록하지 않는다.
"""
from __future__ import annotations

import re
import threading
import time
from collections import Counter, deque
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any, Protocol, cast

from server.clock import KST
from server.config import ApnsConfig
from server.services.i18n import body_lang, live, station_place
from server.services.i18n import line as line_name
from server.services.i18n import place as place_name
from server.services.i18n import station as station_name
from server.sources.apns import DEVICE_TOKEN, ApnsClient, ApnsError, ProviderToken, PushResult

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    from server.services.live import SubwayLiveService

    Row = dict[str, Any]

ACTIVITY_ID = re.compile(r"[A-Za-z0-9-]{8,64}")
CLOCK = re.compile(r"([01]\d|2[0-3]):([0-5]\d)")
COLOR = re.compile(r"#[0-9A-Fa-f]{6}")
MAX_ACTIVITIES = 300
MAX_LEGS = 40
MAX_STATIONS = 300
MAX_TEXT = 100
LOST_AFTER = 180            # 탄 열차를 이만큼 못 보면 live:false(Q3)
TIME_GRACE = 120            # 실시간으로 못 넘길 때 계획 시각에서 이만큼 더 기다린 뒤 넘긴다(자료가 20초~1분 늦다)
LIFE_AFTER_ARRIVAL = 3600   # 계획 도착 + 1시간이면 끝
LIFE_MAX = 6 * 3600         # 맡긴 때부터 6시간이면 끝
DISMISS_AFTER = 5 * 60      # 도착 뒤 잠금 화면에 남기는 시간
NEW_PER_MINUTE = 60         # 새로 맡기기 상한(전체 · 1분) — 로그인 없이 받으니 가짜 토큰으로 APNs 를 두드리지 못하게
NEW_PER_CLIENT = 10         # 새로 맡기기 상한(요청한 쪽 주소 하나 · 10분). 바로잡기(같은 activityId)는 세지 않는다
CLIENT_WINDOW = 600
HOLD_FOR = 180             # hold:true 알림 하나가 단계를 붙드는 시간 — 1분마다 오니 두 번까지 놓쳐도 붙든다(LOST_AFTER 와 같은 3분)
MAX_FAILURES = 20           # 보내기가 계속 실패하면(까닭이 토큰이 아니어도) 버린다
STEPS = ("walk", "wait", "ride")
DONE_TITLE = "슝 도착!"      # 웹 도착 카드 제목과 같다(ride_along.mts view)


class RideActivityError(Exception):
    """맡기기가 틀렸다 — routes 가 {"error": {code, message}} 로 답한다."""

    def __init__(self, status: int, code: str, message: str):
        super().__init__(code)
        self.status, self.code, self.message = status, code, message


# ---- 실시간 열차 · 역 자료(시험은 가짜를 넣는다) ------------------------------------------------------------------
class RailView(Protocol):
    """한 차례(tick) 동안 쓰는 열차 자료 — 바깥을 부르지 않는다."""

    def trains(self, line: str) -> list[Row]: ...
    def guess(self, line: str, at: int, toward: int, after: float) -> str | None: ...
    def station_id(self, line: str, name: str) -> int | None: ...
    def station_name(self, station: int) -> str | None: ...


class LiveRail:
    """SubwayLiveService 로 노선마다 지금 열차를 한 번씩 받아 둔다 — 지도의 /live 와 같은 snapshot 이되 watch=False
    (위치 피드를 새로 부르지 않고 이미 읽어 둔 것만 덧씌운다 · 학습 기록기와 같다 — 맡긴 수만큼 하루 호출이 늘지 않게)."""

    def __init__(self, live: Callable[[], SubwayLiveService]):
        self._live = live

    def __call__(self, lines: list[str]) -> RailView:
        live = self._live()
        trains: dict[str, list[Row]] = {}
        for line in lines:
            body = live.snapshot([line], watch=False)
            rows: object = body.get("trains") if body.get("ok") else None
            trains[line] = [cast("Row", row) for row in cast("list[Any]", rows) if isinstance(row, dict)] if isinstance(rows, list) else []
        return _LiveView(trains, cast("dict[str, list[Row]]", live.all_lines_now()) if lines else {})


class _LiveView:
    def __init__(self, trains: dict[str, list[Row]], all_lines: dict[str, list[Row]]):
        self._trains, self._all = trains, all_lines

    def trains(self, line: str) -> list[Row]:
        return [row for row in self._trains.get(line, []) if row.get("line") == line]

    def guess(self, line: str, at: int, toward: int, after: float) -> str | None:
        from server.services import journey_graph   # 길찾기 자료(처음 한 번 읽는다)
        row = journey_graph.next_live_train(self._all, line, at, toward, datetime.fromtimestamp(after, KST))
        number: object = row.get("trainNo") if row else None
        return str(number) if number else None

    def station_id(self, line: str, name: str) -> int | None:
        from server.services import journey_graph
        return journey_graph.station_id(line, name)

    def station_name(self, station: int) -> str | None:
        from server.services import journey_graph
        return journey_graph.station_name(station)


class Pusher(Protocol):
    def send_live_activity(self, device_token: str, payload: dict[str, Any], priority: int = 10) -> PushResult: ...


# ---- 맡긴 길 ------------------------------------------------------------------------------------------------
@dataclass
class Leg:
    """구간 하나. 시각은 유닉스 초 — 걷기는 start · end, 탈 것은 departs · arrives(+ 기다리기 wait 초)."""
    kind: str                   # walk · ride(지하철) · bus
    start: float = 0.0
    end: float = 0.0
    departs: float = 0.0        # 탈 것의 계획 출발(start 는 기다리기 시작)
    line: str = ""              # 지하철 노선 · 버스 번호
    origin: str = ""            # 탈 역(정류장) 이름
    to: str = ""                # 내릴 역(정류장) 이름
    toward: str = ""            # 버스 방면
    label: str = ""             # 걷기 글(서버 길찾기가 준 「서울역 15번 출구까지」 등)
    stations: list[int] = field(default_factory=lambda: cast("list[int]", []))
    train: str | None = None    # 길찾기 때 짐작한 열차 번호
    stops: list[str] = field(default_factory=lambda: cast("list[str]", []))   # 버스 정류장 이름(탄 → 내릴 · 양 끝 포함) — 모르면 빈 목록
    color: str | None = None    # 버스 노선 색(#rrggbb · 길찾기 답 color) — 지하철은 받는 쪽이 노선 이름으로 안다


@dataclass
class Activity:
    activity_id: str
    token: str
    to_name: str
    legs: list[Leg]
    arrival_at: int
    created_at: float
    expires_at: float
    leg: int = 0
    step: str = "walk"
    train: str | None = None
    pinned: bool = False        # 앱이 붙든 열차라 서버가 다시 짐작하지 않는다
    seen_at: float = 0.0        # 탄 열차를 마지막으로 본 때
    now_at: int | None = None   # 이번 역 · 다음 역(역 번호)
    next_at: int | None = None
    live: bool = True
    tracked: bool = False       # 이번 차례에 탄 열차를 실시간으로 봤다(_follow)
    held_until: float = 0.0     # 이때까지는 폰이 알린 구간 · 단계를 서버가 옮기지 않는다(hold:true 알림 + HOLD_FOR)
    alerts: bool = True         # 내리기 전 역 알림(앱 설정 · 없으면 켜짐)
    alerted: set[tuple[int, int]] = field(default_factory=lambda: cast("set[tuple[int, int]]", set()))   # 알린 (구간, 역)
    lang: str = "ko"            # 카드 · 알림 글 언어(맡기기 본문 lang · 없으면 ko · services/i18n.py)
    sent: dict[str, Any] | None = None
    failures: int = 0


def _text(value: object, name: str, required: bool = True) -> str:
    if value is None and not required:
        return ""
    if not isinstance(value, str) or (required and not value.strip()) or len(value) > MAX_TEXT:
        raise RideActivityError(400, "bad_request", f"{name} 이 맞지 않아요")
    return value.strip()


def _number(value: object, name: str, low: float, high: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not low <= value <= high:
        raise RideActivityError(400, "bad_request", f"{name} 이 맞지 않아요")
    return float(value)


def clock_at(text: object, ref: float) -> float:
    """「HH:MM」(서울 시각) → ref 에서 12시간 안의 그 시각(유닉스 초). 자정을 넘는 길도 맞는 날로."""
    found = CLOCK.fullmatch(text) if isinstance(text, str) else None
    if not found:
        raise RideActivityError(400, "bad_request", "시각이 맞지 않아요")
    local = datetime.fromtimestamp(ref, KST)
    when = local.replace(hour=int(found.group(1)), minute=int(found.group(2)), second=0, microsecond=0)
    if (when - local).total_seconds() > 12 * 3600:
        when -= timedelta(days=1)
    elif (local - when).total_seconds() > 12 * 3600:
        when += timedelta(days=1)
    return when.timestamp()


def _bus_stops(value: object) -> list[str]:
    """버스 구간 stations(정류장 이름 목록) — 없으면 빈 목록(옛 앱 · 웹). 글 2~MAX_STATIONS 개 · 하나하나 빈 글이 아니고
    MAX_TEXT 자 안이 아니면 RideActivityError(400)."""
    if value is None:
        return []
    if not isinstance(value, list) or not 2 <= len(cast("list[Any]", value)) <= MAX_STATIONS:
        raise RideActivityError(400, "bad_request", "stations 가 맞지 않아요")
    return [_text(name, "stations") for name in cast("list[Any]", value)]


def _bus_color(value: object) -> str | None:
    """버스 노선 색 — #rrggbb 가 아니면 null. 옛 앱 · 웹도 길찾기 구간을 통째로 보내 이 칸을 싣고 있었다(서버가 읽지 않았다) —
    모양이 다르다고 맡기기를 막지 않는다."""
    return value.lower() if isinstance(value, str) and COLOR.fullmatch(value) else None


def parse_legs(raw: object, ref: float) -> list[Leg]:
    """길찾기 plan.legs(웹 ride.legs 와 같다) → Leg 목록. 그림 자리(path · point …)는 버린다."""
    if not isinstance(raw, list) or not raw or len(cast("list[Any]", raw)) > MAX_LEGS:
        raise RideActivityError(400, "bad_request", "plan.legs 가 맞지 않아요")
    legs: list[Leg] = []
    walk_seconds: list[float] = []
    for item in cast("list[Any]", raw):
        if not isinstance(item, dict):
            raise RideActivityError(400, "bad_request", "plan.legs 가 맞지 않아요")
        row = cast("Row", item)
        kind = row.get("type")
        if kind == "walk":
            walk_seconds.append(_number(row.get("seconds", 0), "seconds", 0, LIFE_MAX))
            legs.append(Leg("walk", label=_text(row.get("label"), "label", required=False)))
            continue
        if kind not in ("ride", "bus"):
            raise RideActivityError(400, "bad_request", "plan.legs 가 맞지 않아요")
        departs, arrives = clock_at(row.get("departs"), ref), clock_at(row.get("arrives"), ref)
        if arrives < departs:
            arrives += 86400
        wait = _number(row.get("wait", 0), "wait", 0, LIFE_MAX)
        leg = Leg(cast("str", kind), start=departs - wait, end=arrives, departs=departs, origin=_text(row.get("from"), "from"), to=_text(row.get("to"), "to"))
        if kind == "ride":
            stations: object = row.get("stations")
            if (not isinstance(stations, list) or not 2 <= len(cast("list[Any]", stations)) <= MAX_STATIONS
                    or not all(isinstance(one, int) and not isinstance(one, bool) for one in cast("list[Any]", stations))):
                raise RideActivityError(400, "bad_request", "stations 가 맞지 않아요")
            leg.line, leg.stations = _text(row.get("line"), "line"), cast("list[int]", stations)
            leg.train = _train_number(row.get("trainNo"))
        else:
            leg.line, leg.toward = _text(row.get("route"), "route"), _text(row.get("toward"), "toward")
            leg.stops, leg.color = _bus_stops(row.get("stations")), _bus_color(row.get("color"))
        legs.append(leg)
        walk_seconds.append(0.0)
    # 걷기 시각: 앞 구간이 끝난 때부터 — 다음이 탈 것이면 그 기다리기 시작까지, 아니면 걷는 시간만큼(Q5 계획 시각)
    moment = ref
    for index, leg in enumerate(legs):
        if leg.kind != "walk":
            moment = leg.end
            continue
        following = legs[index + 1] if index + 1 < len(legs) else None
        leg.start = moment
        leg.end = max(moment, following.start) if following and following.kind != "walk" else moment + walk_seconds[index]
        moment = leg.end
    return legs


@dataclass
class RideRequest:
    """앱 · 웹이 맡긴 길 + 지금 자리(맡기기 본문의 to · plan · leg · step · trainNo) — Live Activity 와 위치 공유가 같이 쓴다."""
    to_name: str
    legs: list[Leg]
    arrival: float
    leg: int
    step: str
    train: str | None
    hold: bool = False          # 폰이 살아 있다 — 이 자리를 HOLD_FOR 동안 붙든다

    def activity(self, activity_id: str, token: str, created: float, expires: float, now: float) -> Activity:
        """이 길로 따라가기 장부 한 줄을 만든다(앱이 붙든 열차가 있으면 서버가 다시 짐작하지 않는다)."""
        leg = self.legs[self.leg]
        return Activity(activity_id, token, self.to_name, self.legs, round(self.arrival), created, expires, leg=self.leg, step=self.step,
                        train=self.train or (leg.train if leg.kind == "ride" else None), pinned=bool(self.train), seen_at=now,
                        held_until=now + HOLD_FOR if self.hold else 0.0)


def parse_ride(row: Row, now: float) -> RideRequest:
    """맡기기 본문 → RideRequest. 틀리면 RideActivityError(400)."""
    plan: object = row.get("plan")
    if not isinstance(plan, dict):
        raise RideActivityError(400, "bad_request", "plan 이 맞지 않아요")
    plan_row = cast("Row", plan)
    legs = parse_legs(plan_row.get("legs"), now)
    to_name = _text(row.get("to"), "to")
    arrival = clock_at(plan_row["arrives"], now) if CLOCK.fullmatch(str(plan_row.get("arrives", ""))) else legs[-1].end
    leg_index = int(_number(row.get("leg", 0), "leg", 0, len(legs) - 1))
    if leg_index != row.get("leg", 0):
        raise RideActivityError(400, "bad_request", "leg 가 맞지 않아요")
    leg = legs[leg_index]
    step = row.get("step") or ("walk" if leg.kind == "walk" else "wait")
    if step not in STEPS or (step == "walk") != (leg.kind == "walk"):
        raise RideActivityError(400, "bad_request", "step 이 맞지 않아요")
    hold = row.get("hold", False)
    if not isinstance(hold, bool):
        raise RideActivityError(400, "bad_request", "hold 가 맞지 않아요")
    return RideRequest(to_name, legs, arrival, leg_index, cast("str", step), _train_number(row.get("trainNo")), hold)


def keep_display(activity: Activity, old: Activity) -> None:
    """같은 길 · 같은 자리를 다시 알렸으면(폰 따르기 · 1분마다) 실시간으로 고친 이번 역 · 다음 역을 이어 받는다 —
    다음 차례까지 탄 역으로 되돌아가 보이지 않게."""
    if (activity.leg, activity.step, activity.train) != (old.leg, old.step, old.train) or activity.leg >= len(old.legs):
        return
    # 구간 시각은 맡긴 때마다 달라진다(첫 걷기는 맡긴 때부터) — 같은 구간인지는 탈 것 · 역으로만 본다
    new_leg, old_leg = activity.legs[activity.leg], old.legs[activity.leg]
    if (new_leg.kind, new_leg.line, new_leg.origin, new_leg.to, new_leg.stations) == (old_leg.kind, old_leg.line, old_leg.origin, old_leg.to, old_leg.stations):
        activity.now_at, activity.next_at, activity.live, activity.tracked = old.now_at, old.next_at, old.live, old.tracked
        activity.seen_at = old.seen_at


def _train_number(value: object) -> str | None:
    """열차 번호 — 웹의 「노선:번호」 꼴이면 번호만."""
    if value is None or value == "":
        return None
    if not isinstance(value, str) or len(value) > 40:
        raise RideActivityError(400, "bad_request", "trainNo 가 맞지 않아요")
    number = value.rsplit(":", 1)[-1].strip()
    if not number or len(number) > 16:
        raise RideActivityError(400, "bad_request", "trainNo 가 맞지 않아요")
    return number


# ---- 카드 글(웹 web/lib/ride-along.mts 와 같은 셈) -----------------------------------------------------------
def _place(leg: Leg, lang: str = "ko") -> str:
    if lang != "ko":
        return live("bus_stop", lang, leg.origin) if leg.kind == "bus" else station_place(leg.origin, lang)
    return f"{leg.origin} 정류장" if leg.kind == "bus" else f"{leg.origin}역"


def walk_title(legs: list[Leg], index: int, to_name: str, lang: str = "ko") -> str:
    leg, following = legs[index], legs[index + 1] if index + 1 < len(legs) else None
    if lang != "ko":   # 걷기 글(label)은 길찾기가 준 한국어라 쓰지 않는다
        if following is None:
            return live("walk_to", lang, place_name(to_name, lang))
        return live("walk_next", lang) if following.kind == "walk" else live("walk_to", lang, _place(following, lang))
    if following is None:
        return f"{to_name}까지 걸어요"
    if following.kind == "walk":
        return f"{leg.label} 걸어요" if leg.label else "다음 곳까지 걸어요"
    if index == 0 and leg.label:
        return f"{leg.label} 걸어요"
    return f"{_place(following)}까지 걸어요"


def wait_title(leg: Leg, lang: str = "ko") -> str:
    if lang != "ko":
        return (live("wait_bus", lang, leg.line, station_name(leg.toward, lang)) if leg.kind == "bus"
                else live("wait", lang, line_name(leg.line, lang), station_name(leg.to, lang)))
    return f"{leg.line} {leg.toward} 방면 타는 곳으로" if leg.kind == "bus" else f"{leg.line} {leg.to} 방면 타는 곳으로"


def ride_title(leg: Leg, lang: str = "ko") -> str:
    if lang != "ko":
        return live("ride", lang, station_name(leg.to, lang))
    return f"{leg.to}에서 내려요"


def _toward(word: str) -> str:
    """「…로 / …으로」: 받침이 없거나 ㄹ 받침이면 로(웹 ride-along.mts toward 와 같다). 한글로 끝나지 않으면 로."""
    code = ord(word[-1]) - 0xAC00 if word else -1
    if not 0 <= code <= 11171:
        return "로"
    return "로" if code % 28 in (0, 8) else "으로"


def stop_alert(legs: list[Leg], index: int, to_name: str, lang: str = "ko") -> dict[str, str]:
    """내릴 역 바로 앞 역 알림 글(웹 rideTalk 「다음 역에서 내려요!」 · rideNextText 「내리면 2호선으로 갈아타요」 말투)."""
    leg = legs[index]
    following = legs[index + 1] if index + 1 < len(legs) else None
    board = legs[index + 2] if following and following.kind == "walk" and index + 2 < len(legs) else following
    if lang != "ko":
        title = live("alert_title", lang, station_name(leg.to, lang))
        if board is None or board.kind == "walk":
            return {"title": title, "body": live("alert_arrive", lang, place_name(to_name, lang))}
        name = live("bus_line", lang, board.line) if board.kind == "bus" else line_name(board.line, lang)
        return {"title": title, "body": live("alert_transfer", lang, name)}
    title = f"다음 역 {leg.to}에서 내려요!"
    if board is None or board.kind == "walk":
        return {"title": title, "body": f"{to_name}에 거의 다 왔어요"}
    name = f"{board.line}번" if board.kind == "bus" else board.line
    return {"title": title, "body": f"내리면 {name}{_toward(name)} 갈아타요"}


def _alert(activity: Activity) -> tuple[tuple[int, int], dict[str, str]] | None:
    """지금 보낼 내리기 전 역 알림 — (구간, 역) 열쇠와 글. 없으면 None."""
    if not activity.alerts or activity.step != "ride" or activity.leg >= len(activity.legs):
        return None
    leg = activity.legs[activity.leg]
    if leg.kind != "ride" or not (activity.tracked and activity.live) or activity.next_at != leg.stations[-1]:
        return None
    key = (activity.leg, leg.stations[-1])
    return None if key in activity.alerted else (key, stop_alert(activity.legs, activity.leg, activity.to_name, activity.lang))


# ---- 서비스 --------------------------------------------------------------------------------------------------
class RideActivityService:
    """맡긴 Live Activity 장부 + 차례(tick)마다 단계를 셈해 바뀐 것만 APNs 로 보낸다."""

    def __init__(self, config: ApnsConfig | None = None, *, pusher: Pusher | None = None,
                 rail: Callable[[list[str]], RailView] | None = None, clock: Callable[[], float] = time.time):
        self.config = config or ApnsConfig.from_env()
        self.pusher = pusher
        if pusher is None and self.config.enabled:
            try:
                self.pusher = ApnsClient(ProviderToken(self.config.key_pem, self.config.key_id, self.config.team_id),
                                         self.config.bundle_id, self.config.sandbox)
            except ApnsError as error:   # 열쇠가 틀렸다 — 꺼 둔다(값은 찍지 않는다)
                print(f"ride activity push off: {error}", flush=True)
            else:   # 켜졌는지 · 어느 APNs 서버인지 운영 로그로 알 수 있게(값은 찍지 않는다)
                print(f"ride activity push on: {'sandbox' if self.config.sandbox else 'production'}", flush=True)
        elif pusher is None:   # 열쇠가 없어 꺼졌다 — 빠진 환경 변수 이름만
            missing = [name for name, value in (("APNS_KEY_FILE", self.config.key_pem), ("APNS_KEY_ID", self.config.key_id),
                                                ("APNS_TEAM_ID", self.config.team_id)) if not value]
            print(f"ride activity push off: missing {' '.join(missing)}", flush=True)
        self.rail = rail
        self.clock = clock
        self.wake = threading.Event()   # 새로 맡기면 다음 차례를 바로
        self._lock = threading.Lock()
        self._activities: dict[str, Activity] = {}
        self._recent: deque[tuple[float, str]] = deque()   # 새로 맡긴 때 · 요청한 쪽(메모리만 · 찍지 않는다)

    @property
    def enabled(self) -> bool:
        return self.pusher is not None and self.rail is not None

    def count(self) -> int:
        with self._lock:
            return len(self._activities)

    # ---- 맡기기 · 바로잡기 · 지우기
    def register(self, body: object, client: str = "") -> dict[str, Any]:
        if not self.enabled:
            raise RideActivityError(404, "not_found", "Live Activity 푸시가 꺼져 있어요")
        if not isinstance(body, dict):
            raise RideActivityError(400, "bad_request", "본문이 맞지 않아요")
        row = cast("Row", body)
        activity_id, token = row.get("activityId"), row.get("pushToken")
        if not isinstance(activity_id, str) or not ACTIVITY_ID.fullmatch(activity_id):
            raise RideActivityError(400, "bad_request", "activityId 가 맞지 않아요")
        if not isinstance(token, str) or not DEVICE_TOKEN.fullmatch(token.lower()):
            raise RideActivityError(400, "bad_request", "pushToken 이 맞지 않아요")
        now = self.clock()
        ride = parse_ride(row, now)
        alerts = row.get("alerts", True)
        if not isinstance(alerts, bool):
            raise RideActivityError(400, "bad_request", "alerts 가 맞지 않아요")
        lang = body_lang(row.get("lang"))
        if lang is None:
            raise RideActivityError(400, "bad_request", "lang 이 맞지 않아요")
        with self._lock:
            old = self._activities.get(activity_id)
            if old is None:
                self._admit(now, client)
            created = old.created_at if old else now
            activity = ride.activity(activity_id, token.lower(), created, min(created + LIFE_MAX, ride.arrival + LIFE_AFTER_ARRIVAL), now)
            activity.sent, activity.alerts, activity.lang = (old.sent if old else None), alerts, lang
            if old:
                keep_display(activity, old)
                activity.alerted = old.alerted   # 바로잡아도 같은 역을 두 번 깨우지 않는다
            self._activities[activity_id] = activity
        self.wake.set()
        return {"ok": True, "expiresAt": round(activity.expires_at)}

    def _admit(self, now: float, client: str) -> None:
        """새로 맡기기 한도(잠근 채 부른다): 동시 MAX_ACTIVITIES · 1분 NEW_PER_MINUTE · 주소 하나 10분 NEW_PER_CLIENT."""
        while self._recent and now - self._recent[0][0] >= CLIENT_WINDOW:
            self._recent.popleft()
        if (len(self._activities) >= MAX_ACTIVITIES or sum(1 for when, _ in self._recent if now - when < 60) >= NEW_PER_MINUTE
                or sum(1 for _, who in self._recent if who == client) >= NEW_PER_CLIENT):
            raise RideActivityError(429, "limit", "지금은 더 받을 수 없어요")
        self._recent.append((now, client))

    def remove(self, activity_id: str) -> bool:
        """앱이 스스로 끝냈다 — 보내지 않고 지우기만."""
        with self._lock:
            return self._activities.pop(activity_id, None) is not None

    # ---- 차례
    def tick(self) -> int:
        """한 차례: 단계를 셈하고 바뀐 것을 보낸다. 보낸 수."""
        if not self.enabled:
            return 0
        now = self.clock()
        with self._lock:
            lines = sorted({leg.line for activity in self._activities.values() for leg in activity.legs[activity.leg:] if leg.kind == "ride"})
        view = cast("Callable[[list[str]], RailView]", self.rail)(lines)   # 바깥 자료는 잠그지 않고 받는다
        jobs: list[tuple[str, str, dict[str, Any], dict[str, Any], bool, tuple[int, int] | None]] = []
        with self._lock:
            for activity in list(self._activities.values()):
                ended = now >= activity.expires_at
                if not ended:
                    advance(activity, now, view)
                content = content_state(activity, view)
                done = ended or content["step"] == "done"
                alert = None if done else _alert(activity)
                if content == activity.sent and not done and alert is None:
                    continue
                aps: dict[str, Any] = {"timestamp": int(now), "event": "end" if done else "update", "content-state": content}
                if done:
                    aps["dismissal-date"] = int(now) + (DISMISS_AFTER if content["step"] == "done" else 0)
                if alert:
                    aps["alert"] = {**alert[1], "sound": "default"}   # Live Activity 는 sound 를 alert 안에 둔다
                jobs.append((activity.activity_id, activity.token, content, {"aps": aps}, done, alert[0] if alert else None))
        sent = 0
        failed: list[PushResult] = []
        for activity_id, token, content, payload, done, alert_key in jobs:
            try:
                result = cast("Pusher", self.pusher).send_live_activity(token, payload)
            except (ApnsError, OSError, ValueError) as error:   # 이 건만 실패로 — 다른 건은 계속 보낸다(토큰 · 내용은 찍지 않는다)
                result = PushResult(0, type(error).__name__)
            sent += int(result.ok)
            if not result.ok:
                failed.append(result)
            with self._lock:
                activity = self._activities.get(activity_id)
                if activity is None or activity.token != token:
                    continue   # 그사이 지웠거나 바로잡았다
                if result.ok:
                    activity.sent, activity.failures = content, 0
                    if alert_key:
                        activity.alerted.add(alert_key)   # 못 보냈으면 다음 차례에 다시
                else:
                    activity.failures += 1
                if (done and result.ok) or result.gone or activity.failures >= MAX_FAILURES:
                    del self._activities[activity_id]
        if jobs:   # 보낸 차례만 한 줄 — 운영 로그로 푸시가 닿는지 본다(토큰 · id · 내용은 찍지 않는다)
            print(push_summary(sent, failed), flush=True)
        return sent


def push_summary(sent: int, failed: list[PushResult]) -> str:
    """한 차례 보내기 결과 한 줄: 'ride activity push: 2 ok · 1 failed (410 Unregistered x1)'. APNs 상태 · 까닭만."""
    reasons = Counter(f"{result.status} {result.reason}".strip() for result in failed)
    detail = ", ".join(f"{reason} x{count}" for reason, count in sorted(reasons.items()))
    return f"ride activity push: {sent} ok · {len(failed)} failed" + (f" ({detail})" if detail else "")


def _next_leg(activity: Activity, now: float) -> None:
    activity.leg += 1
    following = activity.legs[activity.leg] if activity.leg < len(activity.legs) else None
    after = activity.legs[activity.leg + 1] if activity.leg + 1 < len(activity.legs) else None
    if following and following.kind == "walk" and (after is None or after.kind == "walk"):
        # 탈 것으로 이어지지 않는 걷기(마지막 걷기 등)는 실제로 내린 때부터 걷는 시간만큼(일찍 내렸으면 일찍 끝난다)
        following.start, following.end = now, now + (following.end - following.start)
    activity.step = "walk" if following is None or following.kind == "walk" else "wait"
    activity.train = following.train if following and following.kind == "ride" else None
    activity.pinned, activity.seen_at, activity.live, activity.tracked = False, now, True, False
    activity.now_at = activity.next_at = None


def _find(view: RailView, line: str, number: str | None) -> Row | None:
    if not number:
        return None
    return next((row for row in view.trains(line) if str(row.get("trainNo", "")) == number), None)


def _index(view: RailView, leg: Leg, row: Row) -> int | None:
    station = view.station_id(leg.line, str(row.get("station", "")))
    return leg.stations.index(station) if station is not None and station in leg.stations else None


def _status(row: Row) -> str:
    return str(row.get("status", "")).replace(" ", "")


def _board(activity: Activity, leg: Leg, now: float, view: RailView) -> bool:
    """기다리기 → 타는 중인가(Q2). 탈 열차가 탈 역을 떠났으면 탔다. 탈 역에 아직 안 왔으면(앱이 붙든 열차가 아니면)
    길찾기 셈으로 걸어서 탈 첫 열차를 다시 짐작한다(앞 열차를 놓쳤을 수 있다). 탈 열차를 실시간으로 아예 못 보면 계획 출발 + 여유."""
    row = _find(view, leg.line, activity.train)
    where = _index(view, leg, row) if row else None
    if where is None and not activity.pinned:
        guessed = view.guess(leg.line, leg.stations[0], leg.stations[1], now)
        if guessed and guessed != activity.train:
            activity.train = guessed
            row = _find(view, leg.line, guessed)
            where = _index(view, leg, row) if row else None
    if row and where is not None and (where >= 1 or _status(row) == "출발"):
        return True
    return row is None and now >= leg.departs + TIME_GRACE


def _follow(activity: Activity, leg: Leg, now: float, view: RailView) -> bool:
    """타는 중(지하철): 탄 열차로 이번 역 · 다음 역을 고친다. 내릴 역에 닿았으면(또는 지났으면) True."""
    row = _find(view, leg.line, activity.train)
    last = len(leg.stations) - 1
    activity.tracked = row is not None
    if row is None:
        if now - activity.seen_at > LOST_AFTER:
            activity.live = False   # 마지막 표시는 그대로(Q3)
        return now >= leg.end + TIME_GRACE
    activity.seen_at, activity.live = now, True
    where = _index(view, leg, row)
    if where is None:   # 이 구간 밖 — 이미 내릴 역 바로 앞까지 왔었다면 지난 것이다
        passed = activity.now_at is not None and activity.now_at in leg.stations and leg.stations.index(activity.now_at) >= last - 1
        return passed and activity.next_at == leg.stations[last]
    status = _status(row)
    if where == last and status in ("도착", "출발"):
        return True
    here = max(0, where - 1) if status == "진입" else where
    activity.now_at, activity.next_at = leg.stations[here], leg.stations[min(last, here + 1)]
    return False


def advance(activity: Activity, now: float, view: RailView) -> None:
    """지금 구간 · 단계를 앞으로만 옮긴다(걷기 · 버스는 계획 시각 Q4 Q5, 지하철은 실시간).
    폰이 붙든 동안(held_until)은 옮기지 않고, 지하철을 타는 중이면 이번 역 · 다음 역만 고친다."""
    if now < activity.held_until:
        if activity.leg < len(activity.legs) and activity.step == "ride" and activity.legs[activity.leg].kind == "ride":
            leg = activity.legs[activity.leg]
            if _follow(activity, leg, now, view):   # 내릴 역에 닿았다 — 단계는 폰이 알릴 때 옮기고 표시만 내릴 역으로
                activity.now_at = activity.next_at = leg.stations[-1]
        return
    while activity.leg < len(activity.legs):
        leg = activity.legs[activity.leg]
        if leg.kind == "walk":
            if now < leg.end:
                return
        elif leg.kind == "bus":
            if activity.step == "wait" and now >= leg.departs:
                activity.step = "ride"
            if now < leg.end:
                return
        else:
            if activity.step == "wait":
                if not _board(activity, leg, now, view):
                    return
                activity.step, activity.seen_at = "ride", now
            if not _follow(activity, leg, now, view):
                return
        _next_leg(activity, now)


def content_state(activity: Activity, view: RailView) -> dict[str, Any]:
    """APNs content-state — 앱 ActivityAttributes.ContentState 와 같은 키(늘 모든 키 · 없으면 null)."""
    lang = activity.lang
    content: dict[str, Any] = {"title": DONE_TITLE if lang == "ko" else live("done", lang), "step": "done", "leg": activity.leg, "line": None, "now": None,
                               "next": None, "arrivalAt": activity.arrival_at, "live": True}
    if activity.leg >= len(activity.legs):
        return content
    leg = activity.legs[activity.leg]
    content["step"] = activity.step
    if leg.kind == "walk":
        content["title"] = walk_title(activity.legs, activity.leg, activity.to_name, lang)
        return content
    content["line"] = leg.line
    if activity.step == "wait":
        content.update(title=wait_title(leg, lang), now=station_name(leg.origin, lang) if leg.kind == "ride" else leg.origin)
        return content
    content["title"] = ride_title(leg, lang)
    if leg.kind == "bus":
        content["next"] = leg.to
        return content
    now_name = view.station_name(activity.now_at) if activity.now_at is not None else None
    next_name = view.station_name(activity.next_at) if activity.next_at is not None else None
    if lang != "ko":   # 역 이름은 그 언어로(line 은 앱이 색을 고르는 열쇠라 한국어 그대로)
        now_name, next_name = station_name(now_name or leg.origin, lang), next_name and station_name(next_name, lang)
    content.update(now=now_name or leg.origin, next=next_name, live=activity.live)
    return content
