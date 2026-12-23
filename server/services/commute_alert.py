"""매일 출근길 알림(2026-12-23 계획서 plans/feature/20261223-슝-매일-출근길-알림 · 결정 D1~D5).

승차권에 알림을 켜 두면 타는 날마다 출발 5 · 10 · 15 · 30분 전에 탈 열차가 지금 어디쯤인지 폰으로 알린다(앱만 · 로그인한 회원만).

- 때: 한국 시각. 타는 날은 출발하는 날이다(00:05 출발의 10분 전 알림은 전날 밤). 요일이 비면 매일, 공휴일에도 보낸다(D5).
  출발 시각이 지났으면 보내지 않고, 알릴 때가 지난 뒤에 만들거나 고친 승차권은 그날은 넘어간다.
- 한 번만: 보내기 전에 회원 DB 에 그날 몫을 적는다(store claim_alert) — 서버를 다시 켜도 두 번 보내지 않는다. 못 닿은 것을 다시 보내지도 않는다.
- 열차: 출발 + 첫 지하철까지 걷는 시간 뒤에 처음 탈 열차(journey_graph.boarding_train). 확실하지 않으면 지어내지 않고 출발 시각만 알린다.
  지하철 앞에 버스를 타면 역에 닿는 때를 몰라 위치를 넣지 않는다. 열차 자료는 이미 받아 둔 것을 읽는다(ride_activity.py LiveRail 과 같다).
- 받는 기기: 살아 있는 로그인에 등록한 기기만. 푸시 서버가 못 쓰는 토큰이라고 하면 지운다. 토큰 · 승차권 내용은 찍지 않는다.
"""
from __future__ import annotations

import json
import math
import re
import time
from collections import Counter
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any, Protocol, cast

from server.clock import KST
from server.config import CommuteAlertConfig
from server.services import i18n
from server.services.ride_activity import STALE_AFTER, clock_at, fetched_at
from server.sources.apns import ApnsError, PushResult
from server.sources.fcm import FcmError, FcmResult

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    from server.services.live import SubwayLiveService
    from server.store.members import MemberStore

Row = dict[str, Any]
LONGEST = 30              # 분 — 가장 이른 알림(services/members.py ALERT_BEFORE 의 끝)
PRUNE_EVERY = 3600        # 초 — 안 쓰는 기기 정리
UNUSED_FOR = 24 * 3600    # 초 — 알림을 켠 승차권 없이 이만큼 지난 기기는 지운다
KIND = "commute"          # 푸시 값 type — 앱이 다른 알림과 가른다


class ApplePusher(Protocol):
    def send_alert(self, device_token: str, payload: dict[str, Any], expires_at: int, collapse_id: str) -> PushResult: ...


class AndroidPusher(Protocol):
    def send_data(self, device_token: str, data: dict[str, str], ttl: int, collapse_key: str) -> FcmResult: ...


def live_trains(live: Callable[[], SubwayLiveService]) -> Callable[[str], tuple[list[Row], float]]:
    """노선 → (지금 열차, 바깥에서 받은 때). 지도의 /live 와 같은 자료를 읽되 위치 피드를 새로 부르지 않는다(watch=False)."""
    def read(line: str) -> tuple[list[Row], float]:
        body = live().snapshot([line], watch=False)
        rows: object = body.get("trains") if body.get("ok") else None
        trains = [cast("Row", row) for row in cast("list[Any]", rows) if isinstance(row, dict)] if isinstance(rows, list) else []
        return [row for row in trains if row.get("line") == line], fetched_at(body)
    return read


def first_ride(route: Row | None) -> tuple[Row, int | None] | None:
    """저장된 경로의 첫 지하철 구간과 그 앞에 걷는 초(앞에 버스가 있으면 None). 지하철이 없으면 None."""
    walk: int | None = 0
    for leg in cast("list[Row]", route.get("legs") or []) if route else []:
        if leg["type"] == "ride":
            return leg, walk
        walk = walk + int(leg["seconds"]) if walk is not None and leg["type"] == "walk" else None
    return None


def _station(name: str, lang: str) -> str:
    """역 이름 → 「봉천역」 · Bongcheon Station. 괄호 속 딴 이름은 뗀다."""
    name = re.sub(r"\([^)]*\)", "", name).strip() or name
    if lang != "ko":
        return i18n.station_place(name, lang)
    return name if name.endswith("역") else f"{name}역"


def notice(name: str, depart: str, minutes: int, ride: Row | None, train: tuple[str, int] | None, lang: str) -> dict[str, str]:
    """알림 글(확정 시안 B). ride 는 첫 지하철 구간, train 은 (열차가 있는 역, 남은 정거장) — 모르면 None."""
    if ride is None:
        if lang == "ko":
            return {"title": f"{name}, {minutes}분 뒤 출발이에요", "body": f"{depart} 출발"}
        return {"title": i18n.live("commute_soon", lang, name, str(minutes)), "body": i18n.live("commute_leave", lang, depart)}
    board, line = _station(str(ride["from"]), lang), i18n.line(str(ride["line"]), lang)
    if train is None:
        if lang == "ko":
            return {"title": f"{name}, {minutes}분 뒤 출발이에요", "body": f"{depart} 출발 · {board}에서 {line}"}
        return {"title": i18n.live("commute_soon", lang, name, str(minutes)), "body": i18n.live("commute_board", lang, depart, board, line)}
    here, away = _station(train[0], lang), train[1]
    if lang == "ko":
        return {"title": f"탈 열차가 지금 {here}에 있어요", "body": f"{board}까지 {away}정거장 · {line}\n{name} {depart} 출발"}
    stops = i18n.live("commute_away_one" if away == 1 else "commute_away", lang, board, str(away), line)
    return {"title": i18n.live("commute_here", lang, here), "body": f"{stops}\n{i18n.live('commute_named', lang, name, depart)}"}


def push_summary(sent: int, failed: list[PushResult | FcmResult]) -> str:
    """한 차례 결과 한 줄 — 수 · 상태 · 까닭만."""
    reasons = Counter(f"{result.status} {result.reason}".strip() for result in failed)
    detail = ", ".join(f"{reason} x{count}" for reason, count in sorted(reasons.items()))
    return f"commute alert push: {sent} ok · {len(failed)} failed" + (f" ({detail})" if detail else "")


class CommuteAlertService:
    """알릴 때가 된 승차권을 찾아 한 번씩 보낸다. 장부는 회원 DB 에만 있다."""

    def __init__(self, store: MemberStore, config: CommuteAlertConfig | None = None, *, members_on: Callable[[], bool] = lambda: True,
                 trains: Callable[[str], tuple[list[Row], float]], apple: ApplePusher | None = None, android: AndroidPusher | None = None,
                 clock: Callable[[], float] = time.time):
        self.store, self.config = store, config or CommuteAlertConfig.from_env()
        self._members_on, self._trains, self._clock = members_on, trains, clock
        self._apple, self._android = apple, android
        self._pruned_at = float("-inf")

    @property
    def platforms(self) -> list[str]:
        """푸시 열쇠가 있어 보낼 수 있는 쪽."""
        return [name for name, pusher in (("ios", self._apple), ("android", self._android)) if pusher is not None]

    @property
    def running(self) -> bool:
        """차례를 돌릴까 — 회원이 켜져 있으면 늘. 보내기가 꺼져도 저장된 기기 정보는 처리방침대로 지워야 한다."""
        return self._members_on()

    @property
    def ready(self) -> bool:
        """알림을 보낼 수 있나."""
        return self.config.enabled and self.running and bool(self.platforms)

    def tick(self) -> int:
        """한 차례: 안 쓰는 기기를 정리하고(보내기가 꺼져도), 알릴 때가 된 승차권마다 그날 몫을 차지하고 보낸다. 닿은 수."""
        if not self.running:
            return 0
        now = self._clock()
        if now - self._pruned_at >= PRUNE_EVERY:
            self._pruned_at = now
            self.store.prune_push_devices(int(now), UNUSED_FOR)
        if not self.ready:
            return 0
        minute = datetime.fromtimestamp(now, KST).replace(second=0, microsecond=0)
        departs = {when.strftime("%H:%M"): when for when in (minute + timedelta(minutes=ahead) for ahead in range(LONGEST + 1))}
        due = [(ticket, departs[ticket["depart_at"]]) for ticket in self.store.alert_tickets(list(departs), self.platforms, int(now))
               if self._is_due(ticket, departs[ticket["depart_at"]], now)]
        feeds: dict[str, tuple[list[Row], float]] = {}   # 노선마다 한 차례에 한 번만 읽는다
        sent, failed = 0, cast("list[PushResult | FcmResult]", [])
        for ticket, when in due:
            route = cast("Row | None", json.loads(ticket["route"])) if ticket["route"] else None
            ride = first_ride(route)
            train = self._train(ride, when, now, feeds) if ride else None
            for device in self.store.claim_alert(ticket, when.strftime("%Y-%m-%d"), self.platforms, int(now)):
                result = self._send(device, ticket, when, ride[0] if ride else None, train)
                sent += int(result.ok)
                if not result.ok:
                    failed.append(result)
                if result.gone:
                    self.store.drop_push_token(device["token"])
        if sent or failed:
            print(push_summary(sent, failed), flush=True)
        return sent

    @staticmethod
    def _is_due(ticket: Row, when: datetime, now: float) -> bool:
        """출발 when 의 알림을 지금 보낼 때인가."""
        alert_at = when.timestamp() - ticket["alert_before"] * 60
        days = (ticket["days"] or "").split(",") if ticket["days"] else []
        return (alert_at <= now < when.timestamp() and (not days or str(when.isoweekday()) in days)
                and ticket["updated_at"] <= alert_at and (ticket["alert_sent"] or "") < when.strftime("%Y-%m-%d"))

    def _train(self, ride: tuple[Row, int | None], when: datetime, now: float,
               feeds: dict[str, tuple[list[Row], float]]) -> tuple[str, int] | None:
        """탈 열차가 (지금 있는 역 이름, 남은 정거장). 모르면 None — 자료 받기가 틀려도 알림은 나간다."""
        leg, walk = ride
        if walk is None:
            return None
        try:
            from server.services import journey_graph   # 길찾기 자료(처음 한 번 읽는다)
            line, after = str(leg["line"]), when + timedelta(seconds=walk)
            board, alight = journey_graph.station_id(line, str(leg["from"])), journey_graph.station_id(line, str(leg["to"]))
            if board is None or alight is None or after.timestamp() - now > journey_graph.REALTIME_HORIZON:
                return None
            if line not in feeds:
                feeds[line] = self._trains(line)
            trains, fetched = feeds[line]
            if now - fetched > STALE_AFTER:
                return None
            departs = clock_at(leg["departs"], when.timestamp())
            found = journey_graph.boarding_train({line: trains}, line, board, alight, clock_at(leg["arrives"], departs) - departs, after)
            name = journey_graph.station_name(found[0]) if found else None
            return (name, found[1]) if found and name else None
        except Exception as error:  # noqa: BLE001 — 바깥 자료가 틀리면 위치만 뺀다
            print(f"commute alert train unknown: {type(error).__name__}", flush=True)
            return None

    def _send(self, device: Row, ticket: Row, when: datetime, ride: Row | None, train: tuple[str, int] | None) -> PushResult | FcmResult:
        now, leaves = self._clock(), int(when.timestamp())
        if now >= leaves:   # 앞 기기들에 보내는 사이 출발 시각이 지났다
            return PushResult(0, "late")
        words = notice(ticket["name"], ticket["depart_at"], math.ceil((leaves - now) / 60), ride, train, device["lang"])
        try:
            if device["platform"] == "ios" and self._apple is not None:
                payload: Row = {"aps": {"alert": words, "sound": "default", "thread-id": KIND}, "type": KIND, "ticketId": ticket["id"]}
                return self._apple.send_alert(device["token"], payload, leaves, f"{KIND}-{ticket['id']}-{when:%Y-%m-%d}")
            if device["platform"] == "android" and self._android is not None:
                data = {"type": KIND, "ticketId": str(ticket["id"]), **words, "departAt": str(leaves), "sentAt": str(int(now))}
                return self._android.send_data(device["token"], data, max(1, int(leaves - now)), f"{KIND}-{ticket['id']}")
        except (ApnsError, FcmError, OSError, ValueError) as error:   # 이 기기만 실패로 — 토큰 · 내용은 찍지 않는다
            return PushResult(0, type(error).__name__)
        return PushResult(0, "off")
