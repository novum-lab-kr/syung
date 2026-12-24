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
- 몇 역 전 · 어느 역(2026-12-13 사용자 · 계획서 20261213 확정): 맡기기 본문 alertBefore(1~3 · 없으면 1 = 위 그대로)면 남은 역이
  그 수 이하가 될 때(구간이 더 짧으면 탄 열차를 처음 봤을 때) 구간마다 한 번. alertStops "final" 이면 뒤에 탈 것(지하철 · 버스)이 없는
  구간에서만(없으면 "all" — 갈아타는 역도). 앱 알람(iOS AlarmKit 등)이 알아보게 content-state 에 마지막으로 보낸 알림
  alarm("<구간>:<내릴 역 번호>") · alarmTitle · alarmBody 를 늘 싣는다(없으면 null · 위치 공유 ride_share 응답에는 싣지 않는다).
- Android(2026-12-13 사용자 경로 P → 같은 날 FCM 으로 바꿈 · 계획서 20261213): 맡기기 본문 platform "android" 면 pushToken 대신
  fcmToken(FCM 등록 토큰)을 받고, 차례 셈은 iOS 와 같되 카드는 보내지 않고 내리기 전 알림이 생길 때만 FCM data 메시지(우선순위 높음 ·
  ttl ALARM_TTL · {type, activityId, alarm, title, body, sentAt})를 보낸다 — 앱이 받아 알람 · 알림으로 울린다. FCM 열쇠가 없으면
  Android 맡기기는 404(iOS 맡기기는 APNs 열쇠가 있어야 하는 것과 같다). FCM 이 토큰을 거절하면(UNREGISTERED 등) 맡기기를 지운다.
  맡기기 응답 readKey 가 주인 열쇠다(머리말 X-Ride-Key) — Android activityId 는 앱이 만든 UUID(32자 이상)만 받고,
  이미 있는 Android 길은 열쇠 없이 · 틀린 열쇠로 다시 맡기면 409 conflict(갈아 끼우지 못한다) · 지우기(DELETE)도 열쇠가 맞아야 한다
  (iOS 는 옛 앱 그대로 열쇠 없이 — 푸시 토큰이 바뀌면 옛 앱이 열쇠 없이 다시 맡긴다). 도착한 길은 DISMISS_AFTER 동안 남겨 늦은 바로잡기로
  되살리지 않는다. Android 자리는 동시 ANDROID_MAX(공용 300 중 절반) · 주소 하나 ANDROID_PER_CLIENT 까지(PR #344 리뷰 · 보안 검토).
- 폰 따르기(2026-12-08 사용자 「폰이 살아 있으면 폰 따르기」): 맡기기 본문에 hold:true 가 있으면 그때부터 HOLD_FOR 동안
  서버는 구간 · 단계를 스스로 옮기지 않는다(폰이 걷는 중이라 하면 계획 시각이 지나도 걷는 중). 보내는 쪽은 약 1분마다 지금 자리를
  같은 모양으로 다시 보낸다. 알림이 끊기면(앱이 뒤로 가 멈춤 · 화면 꺼짐) HOLD_FOR 뒤 지금처럼 시각 · 실시간으로 넘긴다.
  hold 가 없는 옛 앱은 그대로다. 타는 중이면 붙든 동안에도 이번 역 · 다음 역은 실시간으로 고친다(단계는 그대로).
카드 글은 웹 카드 셈(web/lib/ride-along.mts walkTitle · waitTitle · rideTitle) 그대로다 — 고치면 같이 고친다.
도착 시각(2026-12-17 사용자 「내릴 역 시각으로 맞추자」): 본문에 alightAt 칸이 있으면 타는 중 arrivalAt 은 지금 탄 구간의 내릴 역
  시각 · arrivalName 은 그 이름(그대로 보일 글 「강남역」 · 카드 언어)이고, 그 밖에는 목적지 시각 · null(앱이 목적지 이름을 쓴다).
  alightAt 이 수(유닉스 초 · 지금 앞뒤 12시간)면 폰이 셈한 값이라 hold 동안 그대로, null 이면 서버가 탄 지하철의 마지막 소식으로
  셈한다(journey_graph.alight_time). 열차를 못 보거나 급행 · 낡은 자료 · 버스면 마지막 값(처음이면 계획 시각). 칸이 없는 옛 앱은
  늘 목적지 시각이다. 목적지 시각은 계획 시각이지만 마지막 걷기(뒤에 탈 것 없음 · 2026-12-17 2차)부터는 폰이 준 alightAt(앱 카드의
  남은 걷기로 셈한 목적지 시각), 없으면 앞 값, 처음이면 내린 때 + 걷는 시간이다(칸이 없는 옛 앱도 · walk_home). 위치 공유(ride_share.py)는 칸이 없어도 타는 중이면 계획의 내릴 역 시각을 낸다.
언어(2026-12-09 다국어): 맡기기 본문 lang(ko · en · ja · zh-Hans · zh-Hant — 언어 태그도 받는다 · 모르면 en · 없으면 ko).
  ko 는 위 글 그대로, 그 밖은 services/i18n_messages.py LIVE 글 + 역 · 노선 이름 번역(title · now · next · 알림). line 은 한국어 그대로.
  위치 공유(ride_share.py)는 lang 을 읽지 않는다 — 받는 화면이 이름을 바꾼다.
표시 이름(2026-12-24 외국어 카드에 남은 한국어): 버스 정류장 · 버스 번호 · 목적지는 번역표에 없는 이름이 많아 앱이 화면과 같은 셈
  (web/lib/place-name.mts — 로마자 · 가타카나)으로 만든 글을 원문 옆에 같이 보낸다: 본문 toLabel, 버스 구간 fromLabel · toLabel ·
  towardLabel · routeLabel. 외국어 카드 · 알림은 그 글을 그대로 쓰고(앱이 arrivalName 을 같은 글인지 견준다), 칸이 없으면(옛 앱)
  전과 같다. 한국어 카드 · 위치 공유 · 같은 길인지 견주기는 늘 원문(to · from …)이다.
푸시 토큰은 기록하지 않는다.
"""
from __future__ import annotations

import hmac
import re
import secrets
import threading
import time
from collections import Counter, deque
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any, Protocol, cast

from server.clock import KST
from server.config import ApnsConfig, FcmConfig
from server.services.i18n import body_lang, live, station_place
from server.services.i18n import line as line_name
from server.services.i18n import place as place_name
from server.services.i18n import station as station_name
from server.sources.apns import DEVICE_TOKEN, ApnsClient, ApnsError, ProviderToken, PushResult
from server.sources.fcm import REGISTRATION_TOKEN, FcmClient, FcmError, FcmResult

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
MAX_LABEL = 200             # 표시 이름 — 로마자는 한글보다 길다
CONTROL = re.compile(r"[\x00-\x1f\x7f-\x9f\u2028\u2029]")   # 줄바꿈 · 제어 글자(표시 이름에는 받지 않는다)
LOST_AFTER = 180            # 탄 열차를 이만큼 못 보면 live:false(Q3)
TIME_GRACE = 120            # 실시간으로 못 넘길 때 계획 시각에서 이만큼 더 기다린 뒤 넘긴다(자료가 20초~1분 늦다)
STALE_AFTER = 180           # 받은 지 이만큼 지난 열차 자료로는 내릴 역 시각을 셈하지 않는다(받기 실패 · 하루 한도 — 근거 없이 밀린다)
ALIGHT_STEP = 60            # 새로 셈한 내릴 역 시각이 앞 값과 이만큼은 달라야 바꾼다(웹 · 서버 셈 차이로 흔들리지 않게)
ALIGHT_RANGE = 12 * 3600    # 본문 alightAt 은 지금 앞뒤 이 안의 수만
LIFE_AFTER_ARRIVAL = 3600   # 계획 도착 + 1시간이면 끝
LIFE_MAX = 6 * 3600         # 맡긴 때부터 6시간이면 끝
DISMISS_AFTER = 5 * 60      # 도착 뒤 잠금 화면에 남기는 시간
ALARM_TTL = 120             # Android 알람 data 메시지를 FCM 이 붙들고 있는 시간(초) — 그보다 늦게 닿는 「N역 전」은 틀린 깨움이라 버린다
NEW_PER_MINUTE = 60         # 새로 맡기기 상한(전체 · 1분) — 로그인 없이 받으니 가짜 토큰으로 APNs 를 두드리지 못하게
ANDROID_MAX = MAX_ACTIVITIES // 2   # Android 몫 동시 상한 — FCM 토큰은 맡길 때 확인하지 않으니(보낼 때 거절되면 지운다) 공용 자리를 다 붙들지 못하게
ANDROID_PER_CLIENT = 10     # 주소 하나가 동시에 붙드는 Android 자리(2026-12-13 보안 검토 p2en)
NEW_PER_CLIENT = 10         # 새로 맡기기 상한(요청한 쪽 주소 하나 · 10분). 바로잡기(같은 activityId)는 세지 않는다
CLIENT_WINDOW = 600
HOLD_FOR = 180             # hold:true 알림 하나가 단계를 붙드는 시간 — 1분마다 오니 두 번까지 놓쳐도 붙든다(LOST_AFTER 와 같은 3분)
MAX_FAILURES = 20           # 보내기가 계속 실패하면(까닭이 토큰이 아니어도) 버린다
STEPS = ("walk", "wait", "ride")
ALERT_BEFORE = (1, 2, 3)    # 몇 역 전에 알릴지(맡기기 본문 alertBefore)
ALERT_STOPS = ("all", "final")   # 갈아타는 역도 · 도착역만(맡기기 본문 alertStops)
PLATFORMS = ("ios", "android")
ANDROID = "android"
ANDROID_ID_MIN = 32         # Android activityId 는 앱이 만든 UUID — 짧은 id 는 받지 않는다(id 가 맡긴 길의 이름표라)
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
    def alight_at(self, line: str, row: Row, stations: list[int], now: float) -> float | None: ...


class LiveRail:
    """SubwayLiveService 로 노선마다 지금 열차를 한 번씩 받아 둔다 — 지도의 /live 와 같은 snapshot 이되 watch=False
    (위치 피드를 새로 부르지 않고 이미 읽어 둔 것만 덧씌운다 · 학습 기록기와 같다 — 맡긴 수만큼 하루 호출이 늘지 않게)."""

    def __init__(self, live: Callable[[], SubwayLiveService]):
        self._live = live

    def __call__(self, lines: list[str]) -> RailView:
        live = self._live()
        trains: dict[str, list[Row]] = {}
        fetched: dict[str, float] = {}
        for line in lines:
            body = live.snapshot([line], watch=False)
            rows: object = body.get("trains") if body.get("ok") else None
            trains[line] = [cast("Row", row) for row in cast("list[Any]", rows) if isinstance(row, dict)] if isinstance(rows, list) else []
            fetched[line] = fetched_at(body)
        return _LiveView(trains, fetched, cast("dict[str, list[Row]]", live.all_lines_now()) if lines else {})


def fetched_at(body: Row) -> float:
    """snapshot 을 바깥에서 받은 때(유닉스 초) — 모르면 0(낡은 것으로 본다). 노선별 받기(viewport)는 옛 자료를 줘도 fetchedAt 이
    지금이라 warnings 로 가른다."""
    if body.get("mode") == "viewport" and body.get("warnings"):
        return 0.0
    try:
        return datetime.fromisoformat(str(body.get("fetchedAt"))).timestamp()
    except ValueError:
        return 0.0


class _LiveView:
    def __init__(self, trains: dict[str, list[Row]], fetched: dict[str, float], all_lines: dict[str, list[Row]]):
        self._trains, self._fetched, self._all = trains, fetched, all_lines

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

    def alight_at(self, line: str, row: Row, stations: list[int], now: float) -> float | None:
        if now - self._fetched.get(line, 0.0) > STALE_AFTER:
            return None
        from server.services import journey_graph
        when = journey_graph.alight_time(line, row, stations, datetime.fromtimestamp(now, KST))
        return when.timestamp() if when else None


class Pusher(Protocol):
    def send_live_activity(self, device_token: str, payload: dict[str, Any], priority: int = 10) -> PushResult: ...
    def send_alert(self, device_token: str, payload: dict[str, Any], expires_at: int, collapse_id: str) -> PushResult: ...   # 매일 출근길 알림이 같이 쓴다


class AndroidPusher(Protocol):
    def send_data(self, device_token: str, data: dict[str, str], ttl: int, collapse_key: str) -> FcmResult: ...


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
    seconds: float = 0.0        # 걷는 시간(길찾기 답 seconds)
    color: str | None = None    # 버스 노선 색(#rrggbb · 길찾기 답 color) — 지하철은 받는 쪽이 노선 이름으로 안다
    origin_label: str = ""      # 버스 구간의 외국어 표시 이름(앱이 만든 글 · 없으면 빈 글) — 카드 · 알림 글에만 쓴다
    to_label: str = ""
    toward_label: str = ""
    line_label: str = ""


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
    follow: bool = False        # 본문에 alightAt 칸이 있었다 — 내릴 역 시각이 탄 열차를 따라간다(없으면 옛 앱 · 계획 시각)
    alight_at: float | None = None   # 지금 탄 구간의 내릴 역 시각(마지막 값) — 없으면 계획 시각
    alight_phone: bool = False  # alight_at 을 폰이 셈해 줬다 — 붙든 동안 서버가 덮지 않는다
    alerts: bool = True         # 내리기 전 역 알림(앱 설정 · 없으면 켜짐)
    alert_before: int = 1       # 남은 역이 이 수 이하가 되면 알림(ALERT_BEFORE)
    alert_stops: str = "all"    # all: 구간마다 · final: 뒤에 탈 것이 없는 구간만
    platform: str = "ios"
    alarm: tuple[str, str, str] | None = None   # 마지막으로 보낸 알림(열쇠 · 제목 · 본문) — content-state alarm 칸
    alerted: set[tuple[int, int]] = field(default_factory=lambda: cast("set[tuple[int, int]]", set()))   # 알린 (구간, 역)
    to_label: str = ""          # 목적지의 외국어 표시 이름(앱이 만든 글 · 없으면 빈 글)
    lang: str = "ko"            # 카드 · 알림 글 언어(맡기기 본문 lang · 없으면 ko · services/i18n.py)
    sent: dict[str, Any] | None = None
    read_key: str = ""          # 주인 열쇠(맡길 때 돌려준다 · 바로잡기 · 지우기 머리말 X-Ride-Key · 찍지 않는다)
    finished_at: float = 0.0    # 도착(step done)을 마친 때 — 이때부터 DISMISS_AFTER 동안 남겨 늦은 바로잡기로 되살리지 않는다
    client: str = ""            # 처음 맡긴 쪽 주소(Android 주소별 동시 상한 · 찍지 않는다)
    failures: int = 0


def _text(value: object, name: str, required: bool = True) -> str:
    if value is None and not required:
        return ""
    if not isinstance(value, str) or (required and not value.strip()) or len(value) > MAX_TEXT:
        raise RideActivityError(400, "bad_request", f"{name} 이 맞지 않아요")
    return value.strip()


def _label(row: Row, name: str) -> str:
    """표시 이름 칸 — 없거나 null 이면 빈 글(옛 앱). 빈 글 · MAX_LABEL 자 넘음 · 제어 글자면 RideActivityError(400)."""
    value: object = row.get(name)
    if value is None:
        return ""
    if not isinstance(value, str) or not value.strip() or len(value) > MAX_LABEL or CONTROL.search(value):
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
    for item in cast("list[Any]", raw):
        if not isinstance(item, dict):
            raise RideActivityError(400, "bad_request", "plan.legs 가 맞지 않아요")
        row = cast("Row", item)
        kind = row.get("type")
        if kind == "walk":
            legs.append(Leg("walk", seconds=_number(row.get("seconds", 0), "seconds", 0, LIFE_MAX), label=_text(row.get("label"), "label", required=False)))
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
            leg.origin_label, leg.to_label = _label(row, "fromLabel"), _label(row, "toLabel")
            leg.toward_label, leg.line_label = _label(row, "towardLabel"), _label(row, "routeLabel")
        legs.append(leg)
    # 걷기 시각: 앞 구간이 끝난 때부터 — 다음이 탈 것이면 그 기다리기 시작까지, 아니면 걷는 시간만큼(Q5 계획 시각)
    moment = ref
    for index, leg in enumerate(legs):
        if leg.kind != "walk":
            moment = leg.end
            continue
        following = legs[index + 1] if index + 1 < len(legs) else None
        leg.start = moment
        leg.end = max(moment, following.start) if following and following.kind != "walk" else moment + leg.seconds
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
    follow: bool = False        # 본문에 alightAt 칸이 있다(null 이어도)
    alight: float | None = None   # 폰이 셈한 시각 — 타는 중이면 내릴 역, 마지막 걷기면 목적지(그 밖의 자리면 버린다)
    to_label: str = ""          # 목적지의 외국어 표시 이름(본문 toLabel)

    def activity(self, activity_id: str, token: str, created: float, expires: float, now: float) -> Activity:
        """이 길로 따라가기 장부 한 줄을 만든다(앱이 붙든 열차가 있으면 서버가 다시 짐작하지 않는다)."""
        leg, riding = self.legs[self.leg], self.alight if self.step == "ride" else None
        activity = Activity(activity_id, token, self.to_name, self.legs, round(self.arrival), created, expires, leg=self.leg, step=self.step,
                            train=self.train or (leg.train if leg.kind == "ride" else None), pinned=bool(self.train), seen_at=now,
                            held_until=now + HOLD_FOR if self.hold else 0.0, follow=self.follow, alight_at=riding,
                            alight_phone=riding is not None, to_label=self.to_label)
        if walks_home(self.legs, self.leg):
            walk_home(activity, now, self.alight)
        return activity


def walks_home(legs: list[Leg], index: int) -> bool:
    """마지막 걷기인가 — 이 구간부터 끝까지 탈 것이 없다."""
    return index < len(legs) and all(leg.kind == "walk" for leg in legs[index:])


def walk_home(activity: Activity, now: float, goal: float | None = None) -> None:
    """마지막 걷기의 목적지 도착 시각을 새로 정한다: goal(폰이 셈한 값), 없으면 지금(내린 때)부터 걷는 시간만큼.
    arrival_at 하나를 고쳐 잠금 화면 · 공유 · 도착 글이 같은 시각을 쓰고, 이 걷기도 그때 끝난다."""
    leg, after = activity.legs[activity.leg], sum(later.seconds for later in activity.legs[activity.leg + 1:])
    leg.start = now
    leg.end = now + leg.seconds if goal is None else goal - after
    activity.arrival_at = round(leg.end + after)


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
    raw_alight = row.get("alightAt")
    alight = None if raw_alight is None else _number(raw_alight, "alightAt", now - ALIGHT_RANGE, now + ALIGHT_RANGE)
    return RideRequest(to_name, legs, arrival, leg_index, cast("str", step), _train_number(row.get("trainNo")), hold,
                       follow="alightAt" in row, alight=alight if step == "ride" or walks_home(legs, leg_index) else None,
                       to_label=_label(row, "toLabel"))


def keep_display(activity: Activity, old: Activity, alight: float | None = None) -> bool:
    """같은 길 · 같은 자리를 다시 알렸으면(폰 따르기 · 1분마다) 실시간으로 고친 이번 역 · 다음 역을 이어 받는다 —
    다음 차례까지 탄 역으로 되돌아가 보이지 않게. 이어 받았으면 True. alight: 이번 본문이 준 시각(RideRequest.alight)."""
    if (activity.leg, activity.step, activity.train) != (old.leg, old.step, old.train) or activity.leg >= len(old.legs):
        return False
    # 구간 시각은 맡긴 때마다 달라진다(첫 걷기는 맡긴 때부터) — 같은 구간인지는 탈 것 · 역으로만 본다
    new_leg, old_leg = activity.legs[activity.leg], old.legs[activity.leg]
    if (new_leg.kind, new_leg.line, new_leg.origin, new_leg.to, new_leg.stations) == (old_leg.kind, old_leg.line, old_leg.origin, old_leg.to, old_leg.stations):
        activity.now_at, activity.next_at, activity.live, activity.tracked = old.now_at, old.next_at, old.live, old.tracked
        activity.seen_at = old.seen_at
        if activity.follow and old.follow and old.alight_at is not None and (
                activity.alight_at is None or activity.alight_at // 60 == old.alight_at // 60):
            activity.alight_at = old.alight_at   # 폰이 안 줬으면 마지막 값 · 같은 분이면 앞 값 그대로(초만 달라 푸시가 늘지 않게)
        if walks_home(activity.legs, activity.leg) and [leg.seconds for leg in activity.legs[activity.leg:]] == [leg.seconds for leg in old.legs[old.leg:]] and (
                alight is None or activity.arrival_at // 60 == old.arrival_at // 60):
            # 마지막 걷기도 같다 — 다시 알릴 때마다 지금부터 새로 세지 않는다(걷는 시간이 달라졌으면 다시 찾은 길이라 새로)
            new_leg.start, new_leg.end, activity.arrival_at = old_leg.start, old_leg.end, old.arrival_at
        return True
    return False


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
        return live("bus_stop", lang, leg.origin_label or leg.origin) if leg.kind == "bus" else station_place(leg.origin, lang)
    return f"{leg.origin} 정류장" if leg.kind == "bus" else f"{leg.origin}역"


def _bus_to(leg: Leg, lang: str) -> str:
    """카드에 이름만 보일 버스 내릴 정류장 — 외국어면 앱이 준 표시 이름, 없으면 원문(옛 앱이 원문과 견준다)."""
    return leg.to_label or leg.to if lang != "ko" else leg.to


def _alight_name(leg: Leg, lang: str) -> str:
    """도착 시각 옆에 그대로 보일 내릴 역(정류장) 이름 — 「강남역」."""
    if leg.kind == "bus":
        return _bus_to(leg, lang)
    return station_place(leg.to, lang) if lang != "ko" else f"{leg.to}역"


def walk_title(legs: list[Leg], index: int, to_name: str, lang: str = "ko", to_label: str = "") -> str:
    leg, following = legs[index], legs[index + 1] if index + 1 < len(legs) else None
    if lang != "ko":   # 걷기 글(label)은 길찾기가 준 한국어라 쓰지 않는다
        if following is None:
            return live("walk_to", lang, to_label or place_name(to_name, lang))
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
        return (live("wait_bus", lang, leg.line_label or leg.line, leg.toward_label or station_name(leg.toward, lang)) if leg.kind == "bus"
                else live("wait", lang, line_name(leg.line, lang), station_name(leg.to, lang)))
    return f"{leg.line} {leg.toward} 방면 타는 곳으로" if leg.kind == "bus" else f"{leg.line} {leg.to} 방면 타는 곳으로"


def ride_title(leg: Leg, lang: str = "ko") -> str:
    if lang != "ko":
        return live("ride", lang, leg.to_label or station_name(leg.to, lang))
    return f"{leg.to}에서 내려요"


def _toward(word: str) -> str:
    """「…로 / …으로」: 받침이 없거나 ㄹ 받침이면 로(웹 ride-along.mts toward 와 같다). 한글로 끝나지 않으면 로."""
    code = ord(word[-1]) - 0xAC00 if word else -1
    if not 0 <= code <= 11171:
        return "로"
    return "로" if code % 28 in (0, 8) else "으로"


def stop_alert(legs: list[Leg], index: int, to_name: str, lang: str = "ko", left: int = 1,
               to_label: str = "") -> dict[str, str]:
    """내리기 전 알림 글(웹 rideTalk 「다음 역에서 내려요!」 · rideNextText 「내리면 2호선으로 갈아타요」 말투).
    left: 내릴 역까지 남은 역 수 — 2 이상이면 제목만 「교대까지 2역 남았어요」(본문은 같다)."""
    leg = legs[index]
    following = legs[index + 1] if index + 1 < len(legs) else None
    board = legs[index + 2] if following and following.kind == "walk" and index + 2 < len(legs) else following
    if lang != "ko":
        title = live("alert_title", lang, station_name(leg.to, lang)) if left <= 1 else live("alert_left", lang, station_name(leg.to, lang), str(left))
        if board is None or board.kind == "walk":
            return {"title": title, "body": live("alert_arrive", lang, to_label or place_name(to_name, lang))}
        name = live("bus_line", lang, board.line_label or board.line) if board.kind == "bus" else line_name(board.line, lang)
        return {"title": title, "body": live("alert_transfer", lang, name)}
    title = f"다음 역 {leg.to}에서 내려요!" if left <= 1 else f"{leg.to}까지 {left}역 남았어요"
    if board is None or board.kind == "walk":
        return {"title": title, "body": f"{to_name}에 거의 다 왔어요"}
    name = f"{board.line}번" if board.kind == "bus" else board.line
    return {"title": title, "body": f"내리면 {name}{_toward(name)} 갈아타요"}


def _alert(activity: Activity) -> tuple[tuple[int, int], dict[str, str]] | None:
    """지금 보낼 내리기 전 알림 — (구간, 내릴 역) 열쇠와 글. 없으면 None.
    다음 역이 내릴 역에서 alert_before 역 안쪽이면(1 이면 다음 역 = 내릴 역) 구간마다 한 번 — 탄 열차를 실시간으로 봤을 때만."""
    if not activity.alerts or activity.step != "ride" or activity.leg >= len(activity.legs):
        return None
    leg = activity.legs[activity.leg]
    if leg.kind != "ride" or not (activity.tracked and activity.live) or activity.next_at not in leg.stations:
        return None
    if activity.alert_stops == "final" and any(later.kind != "walk" for later in activity.legs[activity.leg + 1:]):
        return None   # 도착역만 — 내린 뒤 또 탈 것이 있으면 갈아타는 역이다
    left = len(leg.stations) - leg.stations.index(activity.next_at)   # 다음 역부터 내릴 역까지 역 수
    key = (activity.leg, leg.stations[-1])
    if left > activity.alert_before or key in activity.alerted:
        return None
    return key, stop_alert(activity.legs, activity.leg, activity.to_name, activity.lang, left, activity.to_label)


def _alarm_fields(alarm: tuple[str, str, str] | None) -> dict[str, str | None]:
    """content-state 의 알람 칸(늘 셋 다 · 없으면 null) — 앱은 처음 보는 alarm 열쇠면 알람을 울린다."""
    return {"alarm": alarm[0], "alarmTitle": alarm[1], "alarmBody": alarm[2]} if alarm else {"alarm": None, "alarmTitle": None, "alarmBody": None}


# ---- 서비스 --------------------------------------------------------------------------------------------------
class RideActivityService:
    """맡긴 Live Activity 장부 + 차례(tick)마다 단계를 셈해 바뀐 것만 APNs 로 보낸다."""

    def __init__(self, config: ApnsConfig | None = None, *, pusher: Pusher | None = None,
                 rail: Callable[[list[str]], RailView] | None = None, clock: Callable[[], float] = time.time,
                 fcm: FcmConfig | None = None, android_pusher: AndroidPusher | None = None):
        self.config = config or ApnsConfig.from_env()
        self.android_pusher = android_pusher
        if android_pusher is None:
            fcm_config = fcm or FcmConfig.from_env()
            if fcm_config.enabled:
                try:
                    self.android_pusher = FcmClient(fcm_config.service_account)
                except FcmError as error:   # 열쇠가 틀렸다 — 꺼 둔다(값은 찍지 않는다)
                    print(f"ride activity android push off: {error}", flush=True)
                else:
                    print("ride activity android push on", flush=True)
            else:   # 열쇠가 없어 꺼졌다 — 빠진 환경 변수 이름만
                print("ride activity android push off: missing FCM_SERVICE_ACCOUNT_FILE", flush=True)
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
        """APNs 로 보낼 수 있다(iOS 맡기기)."""
        return self.pusher is not None and self.rail is not None

    @property
    def android_enabled(self) -> bool:
        """FCM 으로 보낼 수 있다(Android 맡기기)."""
        return self.android_pusher is not None and self.rail is not None

    @property
    def ready(self) -> bool:
        """어느 한쪽이라도 보낼 수 있다 — 차례 일꾼 · 주소가 돈다(맡기기는 register 가 플랫폼마다 본다)."""
        return self.enabled or self.android_enabled

    def count(self) -> int:
        with self._lock:
            return len(self._activities)

    # ---- 맡기기 · 바로잡기 · 지우기
    def register(self, body: object, client: str = "", read_key: str = "") -> dict[str, Any]:
        android = isinstance(body, dict) and cast("Row", body).get("platform") == ANDROID
        if not (self.android_enabled if android else self.enabled):
            raise RideActivityError(404, "not_found", "Live Activity 푸시가 꺼져 있어요")
        if not isinstance(body, dict):
            raise RideActivityError(400, "bad_request", "본문이 맞지 않아요")
        row = cast("Row", body)
        activity_id, token = row.get("activityId"), row.get("pushToken")
        if not isinstance(activity_id, str) or not ACTIVITY_ID.fullmatch(activity_id):
            raise RideActivityError(400, "bad_request", "activityId 가 맞지 않아요")
        if android and len(activity_id) < ANDROID_ID_MIN:
            raise RideActivityError(400, "bad_request", "activityId 가 맞지 않아요")
        if android:
            token = row.get("fcmToken")   # pushToken 은 와도 쓰지 않는다
            if not isinstance(token, str) or not REGISTRATION_TOKEN.fullmatch(token):
                raise RideActivityError(400, "bad_request", "fcmToken 이 맞지 않아요")
        elif not isinstance(token, str) or not DEVICE_TOKEN.fullmatch(token.lower()):
            raise RideActivityError(400, "bad_request", "pushToken 이 맞지 않아요")
        else:
            token = token.lower()
        now = self.clock()
        ride = parse_ride(row, now)
        alerts = row.get("alerts", True)
        if not isinstance(alerts, bool):
            raise RideActivityError(400, "bad_request", "alerts 가 맞지 않아요")
        lang = body_lang(row.get("lang"))
        if lang is None:
            raise RideActivityError(400, "bad_request", "lang 이 맞지 않아요")
        before = row.get("alertBefore", 1)
        if not isinstance(before, int) or isinstance(before, bool) or before not in ALERT_BEFORE:   # 2.0 · true 는 받지 않는다
            raise RideActivityError(400, "bad_request", "alertBefore 가 맞지 않아요")
        stops, platform = row.get("alertStops", "all"), row.get("platform", "ios")
        if stops not in ALERT_STOPS:
            raise RideActivityError(400, "bad_request", "alertStops 가 맞지 않아요")
        if platform not in PLATFORMS:
            raise RideActivityError(400, "bad_request", "platform 이 맞지 않아요")
        with self._lock:
            old = self._activities.get(activity_id)
            # 끝난 길(차례가 아직 안 치웠다) — 새로 맡긴다(앱은 404 뒤 열쇠 없이 다시 맡긴다). 도착한 길은 expires_at 이 지나도
            # DISMISS_AFTER 동안은 남은 것으로 본다 — 늦은 바로잡기로 되살리지 않게(PR #344 리뷰 2/3 ⑦)
            if old and (now - old.finished_at >= DISMISS_AFTER if old.finished_at else now >= old.expires_at):
                old = None
            if old and old.platform != platform:
                # 다른 플랫폼이 같은 id 를 갈아 끼우지 못한다 — 맡긴 길 · 열쇠 그대로(PR #344 리뷰 2/3 ⑥)
                raise RideActivityError(409, "conflict", "이미 맡긴 길이에요")
            # 같은 주인(열쇠가 맞거나 · iOS 면 같은 pushToken)인가 — id 만 아는 남이 옛 열쇠 · 길을 가져가지 못하게
            owner = old is not None and ((old.platform != ANDROID and hmac.compare_digest(old.token, token))
                                         or hmac.compare_digest(old.read_key.encode(), read_key.encode()))
            if old and not owner and old.platform == ANDROID:
                # Android 는 열쇠가 곧 주인 — 열쇠 없이 · 틀린 열쇠로 갈아 끼우지 못한다(iOS 는 푸시 토큰이 바뀌면 옛 앱이 열쇠 없이
                # 다시 맡기므로 지금처럼 받는다 · PR #344 리뷰)
                raise RideActivityError(409, "conflict", "이미 맡긴 길이에요")
            if old and old.finished_at:
                # 도착한 길(DISMISS_AFTER 동안 남김)은 늦게 온 바로잡기로 되살리지 않는다
                return {"ok": True, "expiresAt": round(old.expires_at), "readKey": old.read_key if owner else ""}
            if android and not alerts:
                # Android 는 내리기 전 알림만 보낸다 — 끈 길은 장부에 두지 않는다(확인 안 된 fcmToken 으로 자리를 붙들지 못하게 ·
                # 보안 검토 p2et 낮음 1). 주인이 끄면 맡긴 길을 지운다
                if old:
                    del self._activities[activity_id]
                return {"ok": True, "expiresAt": round(ride.arrival + LIFE_AFTER_ARRIVAL), "readKey": ""}
            if old is None:
                self._admit(now, client, android)
            created = old.created_at if old else now
            activity = ride.activity(activity_id, token, created, min(created + LIFE_MAX, ride.arrival + LIFE_AFTER_ARRIVAL), now)
            activity.sent, activity.alerts, activity.lang = (old.sent if old else None), alerts, lang
            activity.alert_before, activity.alert_stops, activity.platform = cast("int", before), cast("str", stops), cast("str", platform)
            if old:
                activity.alerted = old.alerted   # 바로잡아도 같은 역을 두 번 깨우지 않는다
            if old and owner:
                activity.alarm = old.alarm
                keep_display(activity, old, ride.alight)
            activity.read_key = old.read_key if old and owner else secrets.token_urlsafe(24)
            activity.client = old.client if old else client
            self._activities[activity_id] = activity
        self.wake.set()
        return {"ok": True, "expiresAt": round(activity.expires_at), "readKey": activity.read_key}

    def _admit(self, now: float, client: str, android: bool = False) -> None:
        """새로 맡기기 한도(잠근 채 부른다): 동시 MAX_ACTIVITIES · 1분 NEW_PER_MINUTE · 주소 하나 10분 NEW_PER_CLIENT.
        Android 는 더해 동시 ANDROID_MAX · 주소 하나 동시 ANDROID_PER_CLIENT(iOS 자리를 남겨 둔다)."""
        if android:
            phones = [activity.client for activity in self._activities.values() if activity.platform == ANDROID]
            if len(phones) >= ANDROID_MAX or phones.count(client) >= ANDROID_PER_CLIENT:
                raise RideActivityError(429, "limit", "지금은 더 받을 수 없어요")
        while self._recent and now - self._recent[0][0] >= CLIENT_WINDOW:
            self._recent.popleft()
        if (len(self._activities) >= MAX_ACTIVITIES or sum(1 for when, _ in self._recent if now - when < 60) >= NEW_PER_MINUTE
                or sum(1 for _, who in self._recent if who == client) >= NEW_PER_CLIENT):
            raise RideActivityError(429, "limit", "지금은 더 받을 수 없어요")
        self._recent.append((now, client))

    def remove(self, activity_id: str, read_key: str = "") -> bool:
        """앱이 스스로 끝냈다 — 보내지 않고 지우기만. Android(푸시 토큰 없음)는 열쇠가 맞아야 지운다(id 만 아는 남이 지우지 못하게).
        iOS 는 지금처럼 열쇠 없이 지운다 — 옛 앱 · 지금 앱의 DELETE 에 열쇠가 없다(하위 호환)."""
        with self._lock:
            activity = self._activities.get(activity_id)
            if activity is None or (activity.platform == ANDROID and not hmac.compare_digest(activity.read_key.encode(), read_key.encode())):
                return False
            del self._activities[activity_id]
            return True

    # ---- 차례
    def tick(self) -> int:
        """한 차례: 단계를 셈하고 바뀐 것을 보낸다. 보낸 수."""
        if not self.ready:
            return 0
        now = self.clock()
        with self._lock:
            for activity_id, activity in list(self._activities.items()):   # 도착을 알린 지 DISMISS_AFTER 지난 것은 버린다
                if activity.finished_at and now - activity.finished_at >= DISMISS_AFTER:
                    del self._activities[activity_id]
            lines = sorted({leg.line for activity in self._activities.values() for leg in activity.legs[activity.leg:] if leg.kind == "ride"})
        view = cast("Callable[[list[str]], RailView]", self.rail)(lines)   # 바깥 자료는 잠그지 않고 받는다
        # (셈한 맡기기, 카드, 보낼 몸통, 끝, 울린 알림) — Android 몸통은 FCM data 칸
        jobs: list[tuple[Activity, dict[str, Any], dict[str, Any], bool, tuple[tuple[int, int], tuple[str, str, str]] | None]] = []
        with self._lock:
            for activity in list(self._activities.values()):
                if activity.finished_at:
                    continue
                ended = now >= activity.expires_at
                if not ended:
                    advance(activity, now, view)
                content = content_state(activity, view)
                done = ended or content["step"] == "done"
                alert = None if done else _alert(activity)
                alarm = (f"{alert[0][0]}:{alert[0][1]}", alert[1]["title"], alert[1]["body"]) if alert else activity.alarm
                content.update(_alarm_fields(alarm))
                rung = (alert[0], alarm) if alert and alarm else None
                if activity.platform == ANDROID:   # 카드는 보내지 않는다 — 내리기 전 알림이 생길 때만 FCM data 메시지
                    if done:
                        _finish(self._activities, activity, now, content)
                    elif rung:
                        jobs.append((activity, content, alarm_data(activity, rung[1], now), False, rung))
                    continue
                if content == activity.sent and not done and alert is None:
                    continue
                aps: dict[str, Any] = {"timestamp": int(now), "event": "end" if done else "update", "content-state": content}
                if done:
                    aps["dismissal-date"] = int(now) + (DISMISS_AFTER if content["step"] == "done" else 0)
                if alert:
                    aps["alert"] = {**alert[1], "sound": "default"}   # Live Activity 는 sound 를 alert 안에 둔다
                jobs.append((activity, content, {"aps": aps}, done, rung))
        sent = 0
        failed: list[PushResult | FcmResult] = []
        for job, content, payload, done, rung in jobs:
            activity_id, token = job.activity_id, job.token
            with self._lock:   # 앞 건을 보내는 사이 지웠거나 바로잡았으면(새 맡기기 객체) 옛 셈은 보내지 않는다(PR #344 리뷰 2/3 ⑧)
                if self._activities.get(activity_id) is not job or job.finished_at:
                    continue
            result: PushResult | FcmResult
            try:
                if job.platform == ANDROID:
                    result = self._send_android(token, cast("dict[str, str]", payload), activity_id)
                else:
                    result = cast("Pusher", self.pusher).send_live_activity(token, payload)
            except (ApnsError, FcmError, OSError, ValueError) as error:   # 이 건만 실패로 — 다른 건은 계속 보낸다(토큰 · 내용은 찍지 않는다)
                result = PushResult(0, type(error).__name__)
            sent += int(result.ok)
            if not result.ok:
                failed.append(result)
            with self._lock:
                current = self._activities.get(activity_id)
                if current is not job:
                    # 그사이 지웠거나 바로잡았다. 이미 닿은 알림은 다시 울리지 않게, 같은 기기(같은 토큰)가 바로잡은 새 맡기기에
                    # 울린 역 · 알람 열쇠를 넘긴다(PR #344 Claude 리뷰 — 넘기지 않으면 다음 차례에 한 번 더 울린다)
                    if result.ok and rung and current is not None and hmac.compare_digest(current.token, token):
                        current.alerted.add(rung[0])
                        current.alarm = rung[1]
                    continue
                activity = job
                if result.ok:
                    _delivered(activity, content, rung)   # 못 보냈으면 다음 차례에 다시
                    activity.failures = 0
                else:
                    activity.failures += 1
                if result.gone or activity.failures >= MAX_FAILURES:
                    del self._activities[activity_id]
                elif done and result.ok:
                    _finish(self._activities, activity, now, content)
        if jobs:   # 보낸 차례만 한 줄 — 운영 로그로 푸시가 닿는지 본다(토큰 · id · 내용은 찍지 않는다)
            print(push_summary(sent, failed), flush=True)
        return sent

    def _send_android(self, token: str, data: dict[str, str], activity_id: str) -> FcmResult:
        if self.android_pusher is None:   # 맡길 때 켜져 있었으니 없을 일은 없다 — 있으면 다음 차례에 다시
            return FcmResult(0, "off")
        return self.android_pusher.send_data(token, data, ALARM_TTL, activity_id)


def alarm_data(activity: Activity, alarm: tuple[str, str, str], now: float) -> dict[str, str]:
    """Android 알람 FCM data 칸(값은 모두 글자 — FCM 규칙). alarm 은 iOS content-state alarm 과 같은 열쇠 —
    앱은 같은 열쇠를 다시 울리지 않고, sentAt 으로 늦게 닿은 것을 거른다."""
    return {"type": "stop-alarm", "activityId": activity.activity_id, "alarm": alarm[0], "title": alarm[1], "body": alarm[2],
            "sentAt": str(int(now))}


def _delivered(activity: Activity, content: dict[str, Any], rung: tuple[tuple[int, int], tuple[str, str, str]] | None) -> None:
    """보냈다 — 같은 카드는 다시 안 보내고, 알림은 그 구간에서 다시 안 울린다."""
    activity.sent = content
    if rung:
        activity.alerted.add(rung[0])
        activity.alarm = rung[1]


def _finish(activities: dict[str, Activity], activity: Activity, now: float, content: dict[str, Any]) -> None:
    """끝냈다: 도착(step done)이면 늦은 바로잡기로 되살리지 않게 DISMISS_AFTER 동안 남기고, 시간이 다 돼 끝났으면 바로 버린다."""
    if content["step"] == "done":
        activity.finished_at = now
    else:
        activities.pop(activity.activity_id, None)


def push_summary(sent: int, failed: list[PushResult | FcmResult]) -> str:
    """한 차례 보내기 결과 한 줄: 'ride activity push: 2 ok · 1 failed (410 Unregistered x1)'. APNs · FCM 상태 · 까닭만."""
    reasons = Counter(f"{result.status} {result.reason}".strip() for result in failed)
    detail = ", ".join(f"{reason} x{count}" for reason, count in sorted(reasons.items()))
    return f"ride activity push: {sent} ok · {len(failed)} failed" + (f" ({detail})" if detail else "")


def _next_leg(activity: Activity, now: float) -> None:
    if activity.follow and activity.leg == len(activity.legs) - 1:
        activity.arrival_at = ride_alight(activity) or activity.arrival_at   # 내린 역이 목적지 — 도착 글도 보이던 시각 그대로
    activity.leg += 1
    following = activity.legs[activity.leg] if activity.leg < len(activity.legs) else None
    after = activity.legs[activity.leg + 1] if activity.leg + 1 < len(activity.legs) else None
    if walks_home(activity.legs, activity.leg):
        walk_home(activity, now)   # 실제로 내린 때부터 걷는 시간만큼(일찍 내렸으면 일찍 끝난다)
    elif following and following.kind == "walk" and after and after.kind == "walk":
        following.start, following.end = now, now + following.seconds
    activity.step = "walk" if following is None or following.kind == "walk" else "wait"
    activity.train = following.train if following and following.kind == "ride" else None
    activity.pinned, activity.seen_at, activity.live, activity.tracked = False, now, True, False
    activity.now_at = activity.next_at = activity.alight_at = None
    activity.alight_phone = False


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


def _update_alight(activity: Activity, leg: Leg, row: Row, now: float, view: RailView) -> None:
    """탄 열차로 내릴 역 시각을 다시 셈한다 — 낼 수 없거나 앞 값(처음이면 계획)과 ALIGHT_STEP 미만 차이면 그대로."""
    if not activity.follow or (activity.alight_phone and now < activity.held_until):
        return
    fresh = view.alight_at(leg.line, row, leg.stations, now)
    if fresh is not None and abs(fresh - (leg.end if activity.alight_at is None else activity.alight_at)) >= ALIGHT_STEP:
        activity.alight_at = fresh


def ride_alight(activity: Activity) -> int | None:
    """타는 중이면 지금 구간의 내릴 역(정류장) 시각(유닉스 초) — 마지막 값, 없으면 계획 시각. 타는 중이 아니면 None."""
    if activity.step != "ride" or activity.leg >= len(activity.legs):
        return None
    return round(activity.legs[activity.leg].end if activity.alight_at is None else activity.alight_at)


def _follow(activity: Activity, leg: Leg, now: float, view: RailView) -> bool:
    """타는 중(지하철): 탄 열차로 이번 역 · 다음 역을 고친다. 내릴 역에 닿았으면(또는 지났으면) True."""
    row = _find(view, leg.line, activity.train)
    last = len(leg.stations) - 1
    activity.tracked = row is not None
    if row is None:
        if now - activity.seen_at > LOST_AFTER:
            activity.live = False   # 마지막 표시는 그대로(Q3)
        return now >= max(leg.end, activity.alight_at or 0.0) + TIME_GRACE   # 늦은 열차가 잠깐 안 보인다고 계획 시각으로 내리지 않는다
    activity.seen_at, activity.live = now, True
    _update_alight(activity, leg, row, now, view)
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
                               "next": None, "arrivalAt": activity.arrival_at, "arrivalName": None, "live": True}
    if activity.leg >= len(activity.legs):
        return content
    leg = activity.legs[activity.leg]
    content["step"] = activity.step
    if leg.kind == "walk":
        content["title"] = walk_title(activity.legs, activity.leg, activity.to_name, lang, activity.to_label)
        return content
    content["line"] = leg.line
    if activity.step == "wait":
        bus_from = leg.origin_label or leg.origin if lang != "ko" else leg.origin
        content.update(title=wait_title(leg, lang), now=station_name(leg.origin, lang) if leg.kind == "ride" else bus_from)
        return content
    content["title"] = ride_title(leg, lang)
    if activity.follow:   # 옛 앱(15 · 16번)은 시각 옆 이름이 목적지로 박혀 있어 목적지 시각 그대로 둔다
        content["arrivalAt"] = ride_alight(activity)
        content["arrivalName"] = _alight_name(leg, lang)
    if leg.kind == "bus":
        content["next"] = _bus_to(leg, lang)
        return content
    now_name = view.station_name(activity.now_at) if activity.now_at is not None else None
    next_name = view.station_name(activity.next_at) if activity.next_at is not None else None
    if lang != "ko":   # 역 이름은 그 언어로(line 은 앱이 색을 고르는 열쇠라 한국어 그대로)
        now_name, next_name = station_name(now_name or leg.origin, lang), next_name and station_name(next_name, lang)
    content.update(now=now_name or leg.origin, next=next_name, live=activity.live)
    return content
