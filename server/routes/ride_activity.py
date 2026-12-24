"""길찾기 Live Activity 맡기기(앱 → 서버 · services/ride_activity.py). 로그인 없이 받는다(2026-12-01 결정).

PUT    /api/ride/activity        {activityId, pushToken, to, plan:{legs, arrives?}, leg?, step?, trainNo?, alerts?, alertBefore?, alertStops?, platform?, hold?, alightAt?, lang?, toLabel?} → 200 {ok, expiresAt, readKey}
                                  alerts: 내리기 전 역 소리 · 진동 알림(bool · 없으면 true)
                                  alertBefore: 몇 역 전에 알릴지(1 · 2 · 3 · 없으면 1) · alertStops: "all"(갈아타는 역도 · 없으면) · "final"(도착역만)
                                  platform: "ios"(없으면) · "android" — android 는 pushToken 대신 fcmToken(FCM 등록 토큰)을 받고 APNs 대신
                                            내리기 전 알림만 FCM data 메시지로 보낸다(activityId 32자 이상 · FCM 열쇠가 없으면 404).
                                  readKey: 주인 열쇠(바로잡기 · 지우기 머리말 X-Ride-Key · 바로잡아도 같다)
                                  hold: 이 자리를 3분 붙든다 — 서버가 시각 · 실시간으로 옮기지 않는다(bool · 없으면 false ·
                                        보내는 쪽이 1분마다 같은 자리를 다시 보낸다 · services/ride_activity.py HOLD_FOR)
                                  alightAt: 지금 탄 구간의 내릴 역 시각 — 수(유닉스 초 · 지금 앞뒤 12시간, 아니면 400)면 폰이 셈한 값을 보이고,
                                        null 이면 서버가 탄 열차로 셈한다. 칸이 있으면 타는 중 arrivalAt 이 내릴 역 시각 · arrivalName 이 그 이름,
                                        없으면(옛 앱) 늘 목적지 시각 · null
                                        마지막 걷기(뒤에 탈 것 없음)면 폰이 셈한 목적지 도착 시각 — null · 없으면 앞 값(처음이면 내린 때 + 걷는 시간)
                                  toLabel · 버스 구간(plan.legs[])의 fromLabel · toLabel · towardLabel · routeLabel: to · from · to · toward · route 의
                                        외국어 표시 이름(앱이 만든 글 · 1~200자 · 줄바꿈 없음, 아니면 400). lang 이 ko 가 아니면 카드 · 알림이 이 글을
                                        그대로 쓰고, 없으면(null · 옛 앱) 전처럼 번역표 · 원문. 원문 칸은 늘 같이 보낸다. 바로잡을 때마다 다시 싣는다
                                  같은 activityId 로 다시 보내면 바로잡기(앱이 앞에 왔을 때 — 앱 값이 맞다)
                                  Android 는 바로잡기에 머리말 X-Ride-Key 가 맞아야 한다(아니면 409 conflict) · 자리가 차면 429 limit
DELETE /api/ride/activity/<id>   앱이 스스로 끝냈다 → 204(없어도 204). Android 맡기기는 머리말 X-Ride-Key 가 맞아야 지운다(틀려도 204)
/api 를 뗀 /ride/activity 도 받는다. 바꾸는 요청이라 X-Requested-With: syung 머리말이 있어야 한다(회원 주소와 같다).
"""
from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING, Any

from server.routes.errors import api_error
from server.routes.response import Response
from server.services.ride_activity import RideActivityError

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable
    from email.message import Message

    from server.services.ride_activity import RideActivityService

    ReadBody = Callable[[int], "bytes | None"]

BASE = "/ride/activity"
ITEM = re.compile(r"/ride/activity/([A-Za-z0-9-]{1,64})")
BODY_LIMIT = 256 * 1024   # 길(구간 · 역 번호 — 앱이 그림 자리를 같이 보내도 들어갈 만큼)
CSRF_HEADER, CSRF_VALUE = "X-Requested-With", "syung"
KEY_HEADER = "X-Ride-Key"   # 주인 열쇠(맡기기 응답 readKey · 찍지 않는다)


def ride_path(path: str) -> str | None:
    """/api/ride/activity[/…] · /ride/activity[/…] → /ride/activity[/…]. 아니면 None."""
    bare = path[4:] if path.startswith("/api/") else path
    return bare if bare == BASE or bare.startswith(BASE + "/") else None


def _json(body: dict[str, Any], status: int = 200) -> Response:
    return Response(status, body=json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode())


def _error(status: int, code: str, message: str) -> Response:
    return _json(api_error(code, message), status)


def handle(service: Callable[[], RideActivityService], method: str, path: str, headers: Message, read_body: ReadBody,
           address: str = "") -> Response | None:
    """맡기기 주소면 응답, 아니면 None. service 는 부를 때 꺼낸다(다른 주소마다 만들지 않게).
    address: 요청한 쪽(http.py client_address) — 새로 맡기기 한도의 열쇠(찍지 않는다)."""
    bare = ride_path(path.split("?", 1)[0])
    if bare is None:
        return None
    item = ITEM.fullmatch(bare)
    if not ((method == "PUT" and bare == BASE) or (method == "DELETE" and item)):
        return _error(404, "not_found", "없는 주소예요")
    if headers.get(CSRF_HEADER) != CSRF_VALUE:
        return _error(403, "forbidden", "이 요청은 슝 앱에서만 할 수 있어요")
    rides = service()
    if not rides.ready:   # APNs · FCM 둘 다 없다(하나만 있으면 다른 쪽 맡기기는 register 가 404)
        return _error(404, "not_found", "Live Activity 푸시가 꺼져 있어요")
    if item:
        rides.remove(item.group(1), headers.get(KEY_HEADER) or "")   # 지웠든 못 지웠든 204 — 있는지 알리지 않는다
        return Response(204, kind="empty")
    raw = read_body(BODY_LIMIT)
    if raw is None:
        return _error(413, "too_large", "본문이 없거나 너무 커요")
    try:
        body = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return _error(400, "bad_request", "본문은 JSON 이에요")
    try:
        return _json(rides.register(body, address, headers.get(KEY_HEADER) or ""))
    except RideActivityError as error:
        return _error(error.status, error.code, error.message)
