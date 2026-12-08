"""길찾기 Live Activity 서버 푸시(services/ride_activity.py · routes/ride_activity.py): 단계 넘기기 · 카드 글 · 맡기기 주소.

열차 자료와 APNs 는 가짜를 넣는다(바깥을 부르지 않는다). 마지막 시험만 실제 길찾기 자료(git 에 있는 것)로 공개 함수를 본다.
"""
from __future__ import annotations

import json
import unittest
from datetime import datetime
from email.message import Message
from typing import Any
from unittest import mock

from server.clock import KST
from server.config import ApnsConfig
from server.routes import ride_activity as ride_routes
from server.services import ride_activity as rides
from server.sources.apns import PushResult

T0 = datetime(2026, 12, 1, 8, 0, tzinfo=KST).timestamp()
NAMES = {1: "역삼", 2: "강남", 3: "교대"}
TOKEN = "ab" * 32


class FakeView:
    def __init__(self, trains: list[dict[str, Any]], guess: str | None = None):
        self.rows, self.guessed = trains, guess
        self.guesses: list[tuple[str, int, int, float]] = []

    def trains(self, line: str) -> list[dict[str, Any]]:
        return [row for row in self.rows if row["line"] == line]

    def guess(self, line: str, at: int, toward: int, after: float) -> str | None:
        self.guesses.append((line, at, toward, after))
        return self.guessed

    def station_id(self, line: str, name: str) -> int | None:
        return next((key for key, value in NAMES.items() if value == name), None) if line == "2호선" else None

    def station_name(self, station: int) -> str | None:
        return NAMES.get(station)


class FakePusher:
    def __init__(self) -> None:
        self.sent: list[tuple[str, dict[str, Any]]] = []
        self.result = PushResult(200, "")

    def send_live_activity(self, device_token: str, payload: dict[str, Any], priority: int = 10) -> PushResult:
        self.sent.append((device_token, payload))
        return self.result


def train(no: str, station: str, status: str) -> dict[str, Any]:
    return {"line": "2호선", "trainNo": no, "station": station, "status": status}


def plan(train_no: str | None = "2233") -> dict[str, Any]:
    return {"arrives": "08:17", "legs": [
        {"type": "walk", "seconds": 300, "metres": 350, "label": "역삼역 2번 출구까지", "path": [[127.0, 37.5]]},
        {"type": "ride", "line": "2호선", "from": "역삼", "to": "교대", "departs": "08:10", "arrives": "08:14",
         "direction": "내선", "stops": 2, "trainNo": train_no, "wait": 60, "stations": [1, 2, 3]},
        {"type": "walk", "seconds": 120, "metres": 100}]}


def body(**more: Any) -> dict[str, Any]:
    return {"activityId": "ACT-0001", "pushToken": TOKEN, "to": "회사", "plan": plan(), **more}


class Harness:
    def __init__(self) -> None:
        self.now = T0
        self.view = FakeView([])
        self.pusher = FakePusher()
        self.service = rides.RideActivityService(ApnsConfig(), pusher=self.pusher, rail=lambda lines: self.view,
                                                 clock=lambda: self.now)

    def at(self, hour: int, minute: int, second: int = 0) -> None:
        self.now = datetime(2026, 12, 1, hour, minute, second, tzinfo=KST).timestamp()

    def last(self) -> dict[str, Any]:
        return self.pusher.sent[-1][1]["aps"]


class ProgressTest(unittest.TestCase):
    def test_walk_wait_ride_walk_done(self):
        box = Harness()
        self.assertEqual(box.service.register(body())["expiresAt"], round(datetime(2026, 12, 1, 9, 17, tzinfo=KST).timestamp()))
        self.assertEqual(box.service.tick(), 1)
        aps = box.last()
        self.assertEqual(aps["event"], "update")
        self.assertEqual(aps["content-state"], {"title": "역삼역 2번 출구까지 걸어요", "step": "walk", "leg": 0, "line": None,
                                                "now": None, "next": None, "live": True,
                                                "arrivalAt": round(datetime(2026, 12, 1, 8, 17, tzinfo=KST).timestamp())})
        self.assertEqual(box.service.tick(), 0)   # 바뀐 것이 없으면 안 보낸다

        box.at(8, 9, 30)   # 걷기 끝(기다리기 시작 = 출발 08:10 - 60초)
        box.view.rows = [train("2233", "역삼", "도착")]
        box.service.tick()
        state = box.last()["content-state"]
        self.assertEqual((state["step"], state["title"], state["line"], state["now"]), ("wait", "2호선 교대 방면 타는 곳으로", "2호선", "역삼"))
        self.assertEqual(box.view.guesses, [])   # 붙든 열차가 탈 역에 있으면 다시 짐작하지 않는다

        box.at(8, 10, 20)
        box.view.rows = [train("2233", "역삼", "출발")]
        box.service.tick()
        state = box.last()["content-state"]
        self.assertEqual((state["step"], state["title"], state["now"], state["next"]), ("ride", "교대에서 내려요", "역삼", "강남"))

        box.at(8, 12)
        box.view.rows = [train("2233", "교대", "진입")]
        box.service.tick()
        self.assertEqual((box.last()["content-state"]["now"], box.last()["content-state"]["next"]), ("강남", "교대"))

        box.at(8, 13)
        box.view.rows = [train("2233", "교대", "도착")]
        box.service.tick()
        state = box.last()["content-state"]
        self.assertEqual((state["step"], state["title"], state["leg"]), ("walk", "회사까지 걸어요", 2))

        box.at(8, 15, 1)   # 마지막 걷기(120초) 끝
        box.service.tick()
        aps = box.last()
        self.assertEqual((aps["event"], aps["content-state"]["title"], aps["content-state"]["step"]), ("end", "슝 도착!", "done"))
        self.assertEqual(aps["dismissal-date"], int(box.now) + rides.DISMISS_AFTER)
        self.assertEqual(box.service.count(), 0)

    def test_lost_train_keeps_card_then_live_false_once(self):
        box = Harness()
        box.service.register(body(leg=1, step="ride", trainNo="2호선:2233"))
        box.view.rows = [train("2233", "강남", "도착")]
        box.service.tick()
        self.assertEqual(box.last()["content-state"]["now"], "강남")
        box.view.rows = []
        box.now += 60
        self.assertEqual(box.service.tick(), 0)   # 3분 안: 마지막 표시 그대로
        box.now += rides.LOST_AFTER
        box.service.tick()
        state = box.last()["content-state"]
        self.assertEqual((state["live"], state["now"], state["next"]), (False, "강남", "교대"))
        box.now += 15
        self.assertEqual(box.service.tick(), 0)   # 한 번만

    def test_guess_when_unpinned_and_time_fallback(self):
        box = Harness()
        box.service.register({**body(leg=1), "plan": plan(train_no=None)})
        box.at(8, 9, 30)
        box.view = FakeView([train("3311", "강남", "도착")], guess="3311")
        box.service.tick()
        self.assertEqual(box.view.guesses[0][:3], ("2호선", 1, 2))
        self.assertEqual(box.last()["content-state"]["step"], "ride")   # 짐작한 열차가 이미 다음 역 — 탔다

        box = Harness()
        box.service.register(body(leg=1))
        box.at(8, 11)   # 열차를 못 본다 — 계획 출발 + 2분까지 기다리기
        box.service.tick()
        self.assertEqual(box.last()["content-state"]["step"], "wait")
        box.at(8, 12, 1)
        box.service.tick()
        self.assertEqual(box.last()["content-state"]["step"], "ride")
        box.at(8, 16, 1)   # 계획 도착 + 2분
        box.service.tick()
        self.assertEqual(box.last()["content-state"]["leg"], 2)

    def test_bus_by_planned_times(self):
        box = Harness()
        bus_plan = {"legs": [{"type": "bus", "route": "146", "from": "강남역", "to": "서울역", "toward": "상계동", "departs": "08:05",
                              "arrives": "08:40", "wait": 120, "stops": 20, "path": []}]}
        box.service.register({**body(), "plan": bus_plan})
        box.service.tick()
        state = box.last()["content-state"]
        self.assertEqual((state["step"], state["title"], state["line"], state["now"]), ("wait", "146 상계동 방면 타는 곳으로", "146", "강남역"))
        box.at(8, 5)
        box.service.tick()
        state = box.last()["content-state"]
        self.assertEqual((state["step"], state["title"], state["next"]), ("ride", "서울역에서 내려요", "서울역"))
        box.at(8, 40)
        box.service.tick()
        self.assertEqual(box.last()["event"], "end")

    def test_correction_pins_train_and_keeps_sent(self):
        box = Harness()
        box.service.register(body())
        box.service.tick()
        box.service.register(body())   # 같은 내용 — 다시 보내지 않는다
        self.assertEqual(box.service.tick(), 0)
        box.service.register(body(leg=1, step="wait", trainNo="2호선:9999"))
        box.view = FakeView([train("9999", "역삼", "진입")], guess="1111")
        box.service.tick()
        self.assertEqual(box.view.guesses, [])
        self.assertEqual(box.last()["content-state"]["step"], "wait")
        self.assertEqual(box.service.count(), 1)

    def test_hold_follows_phone(self):
        """폰 따르기(2026-12-08): hold:true 를 1분마다 받는 동안은 계획 시각 · 실시간 열차로 넘기지 않는다 — 끊기면 3분 뒤 지금처럼."""
        box = Harness()
        for minute in range(0, 11):   # 걷는 중이라고 1분마다 알린다(가만히 서 있다)
            box.at(8, minute)
            box.service.register(body(hold=True))
            box.view.rows = [train("2233", "역삼", "출발" if minute >= 10 else "도착")]
            box.service.tick()
            self.assertEqual(box.last()["content-state"]["step"], "walk", f"08:{minute:02d} 계획 걷기 끝(08:09)이 지나도 걷는 중")
        box.at(8, 12, 59)   # 마지막 알림(08:10)에서 3분이 안 됐다
        box.service.tick()
        self.assertEqual(box.last()["content-state"]["step"], "walk")
        box.at(8, 13)   # 알림이 3분 끊겼다 — 지금처럼 계획 시각 · 실시간으로(탈 열차가 떠났으니 타는 중)
        box.view.rows = [train("2233", "강남", "도착")]
        box.service.tick()
        self.assertEqual(box.last()["content-state"]["step"], "ride")

    def test_hold_while_riding_updates_stations_only(self):
        box = Harness()
        box.at(8, 11)
        box.service.register(body(hold=True, leg=1, step="ride", trainNo="2:2233"))
        box.view.rows = [train("2233", "강남", "도착")]
        box.service.tick()
        state = box.last()["content-state"]
        self.assertEqual((state["step"], state["now"], state["next"]), ("ride", "강남", "교대"))
        box.at(8, 12)
        box.service.register(body(hold=True, leg=1, step="ride", trainNo="2:2233"))   # 같은 자리를 다시 — 역 표시가 탄 역으로 돌아가지 않는다
        box.view.rows = []
        self.assertEqual(box.service.tick(), 0)
        box.at(8, 13)
        box.service.register(body(hold=True, leg=1, step="ride", trainNo="2:2233"))
        box.view.rows = [train("2233", "교대", "도착")]   # 내릴 역에 닿아도 붙든 동안은 폰이 알릴 때까지 타는 중(표시는 내릴 역)
        box.service.tick()
        state = box.last()["content-state"]
        self.assertEqual((state["step"], state["now"]), ("ride", "교대"))
        box.at(8, 14)
        box.service.register(body(hold=True, leg=2, step="walk"))
        box.service.tick()
        self.assertEqual((box.last()["content-state"]["step"], box.last()["content-state"]["leg"]), ("walk", 2))

    def test_gone_token_and_expiry(self):
        box = Harness()
        box.service.register(body())
        box.pusher.result = PushResult(410, "Unregistered")
        box.service.tick()
        self.assertEqual(box.service.count(), 0)

        box = Harness()
        box.service.register(body())
        box.service.tick()
        box.now += rides.LIFE_MAX
        box.service.tick()
        aps = box.last()
        self.assertEqual((aps["event"], aps["dismissal-date"]), ("end", int(box.now)))
        self.assertEqual(box.service.count(), 0)

    def test_failures_are_kept_until_limit(self):
        box = Harness()
        box.service.register(body())
        box.pusher.result = PushResult(0, "unreachable")
        for _ in range(rides.MAX_FAILURES - 1):
            box.service.tick()
        self.assertEqual(box.service.count(), 1)
        box.service.tick()
        self.assertEqual(box.service.count(), 0)

    def test_push_log_lines(self):
        """운영 로그로 푸시가 닿는지 본다(2026-12-02 — 열쇠가 없어 꺼진 것을 로그로 몰랐다). 토큰 · id 는 안 찍는다."""
        box = Harness()
        box.service.register(body())
        with mock.patch("builtins.print") as printed:
            box.service.tick()
            box.service.tick()   # 바뀐 것이 없으면 보내지 않고 찍지도 않는다
        self.assertEqual([call.args[0] for call in printed.call_args_list], ["ride activity push: 1 ok · 0 failed"])
        self.assertEqual(rides.push_summary(0, [PushResult(410, "Unregistered"), PushResult(0, "unreachable"),
                                                PushResult(410, "Unregistered")]),
                         "ride activity push: 0 ok · 3 failed (0 unreachable x1, 410 Unregistered x2)")
        self.assertNotIn(TOKEN, str(printed.call_args_list))

        with mock.patch("builtins.print") as printed:
            service = rides.RideActivityService(ApnsConfig(key_id="ABCDEFGHIJ"))
        self.assertFalse(service.enabled)
        self.assertEqual(printed.call_args.args[0], "ride activity push off: missing APNS_KEY_FILE APNS_TEAM_ID")


class AlertTest(unittest.TestCase):
    """내릴 역 바로 앞 역에서 한 번 소리 · 진동 알림(2026-12-01 사용자 「자고 있으면 깨워야」)."""

    def riding(self, **more: Any) -> Harness:
        box = Harness()
        box.service.register(body(leg=1, step="ride", trainNo="2233", **more))
        box.view.rows = [train("2233", "역삼", "출발")]
        box.service.tick()
        self.assertNotIn("alert", box.last())   # 다음 역 강남 — 아직 내릴 역(교대) 앞이 아니다
        return box

    def test_once_before_last_stop(self):
        box = self.riding()
        box.now += 60
        box.view.rows = [train("2233", "교대", "진입")]   # 이번 역 강남 · 다음 역 교대(내릴 역)
        box.service.tick()
        aps = box.last()
        self.assertEqual(aps["alert"], {"title": "다음 역 교대에서 내려요!", "body": "회사에 거의 다 왔어요", "sound": "default"})
        self.assertEqual((aps["event"], aps["content-state"]["next"]), ("update", "교대"))
        box.now += 15
        self.assertEqual(box.service.tick(), 0)   # 같은 역은 한 번만
        box.view.rows = [train("2233", "강남", "출발")]   # 다음 역은 그대로 교대
        box.now += 15
        self.assertEqual(box.service.tick(), 0)

    def test_off_and_correction_and_not_without_live_train(self):
        box = self.riding(alerts=False)
        box.now += 60
        box.view.rows = [train("2233", "강남", "도착")]
        box.service.tick()
        self.assertEqual(box.last()["content-state"]["next"], "교대")
        self.assertNotIn("alert", box.last())   # 꺼 두면 안 깨운다
        box.service.register(body(leg=1, step="ride", trainNo="2233", alerts=True))   # 앱에서 다시 켬(바로잡기)
        box.view.rows = []   # 그사이 열차를 못 본다 — 남은 표시(다음 역 교대)로 짐작해 깨우지 않는다
        box.now += 15
        box.service.tick()   # 바로잡기로 이번 역 · 다음 역을 비웠다 — 카드만 고친다
        self.assertNotIn("alert", box.last())
        box.now += rides.LOST_AFTER
        box.service.tick()
        self.assertNotIn("alert", box.last())   # live:false 로만
        box.view.rows = [train("2233", "강남", "출발")]   # 다시 봤다
        box.now += 15
        box.service.tick()
        self.assertEqual(box.last()["alert"]["title"], "다음 역 교대에서 내려요!")

    def test_failed_send_retries_alert(self):
        box = self.riding()
        box.pusher.result = PushResult(500, "InternalServerError")
        box.view.rows = [train("2233", "교대", "진입")]
        box.now += 60
        box.service.tick()
        box.pusher.result = PushResult(200, "")
        box.now += 15
        box.service.tick()
        self.assertIn("alert", box.last())   # 못 보낸 알림은 다음 차례에 다시
        box.now += 15
        self.assertEqual(box.service.tick(), 0)

    def test_transfer_texts(self):
        def legs(board: dict[str, Any], walk: bool) -> list[rides.Leg]:
            first = plan()["legs"][1]
            middle = [{"type": "walk", "seconds": 120}] if walk else []
            return rides.parse_legs([first, *middle, board], T0)

        subway = {**plan()["legs"][1], "line": "3호선", "from": "교대", "to": "양재", "departs": "08:20", "arrives": "08:25", "stations": [3, 4]}
        bus = {"type": "bus", "route": "146", "from": "교대역", "to": "서울역", "toward": "상계동", "departs": "08:20", "arrives": "08:50"}
        airport = {**subway, "line": "공항철도"}
        self.assertEqual(rides.stop_alert(legs(subway, True), 0, "회사"), {"title": "다음 역 교대에서 내려요!", "body": "내리면 3호선으로 갈아타요"})
        self.assertEqual(rides.stop_alert(legs(subway, False), 0, "회사")["body"], "내리면 3호선으로 갈아타요")
        self.assertEqual(rides.stop_alert(legs(bus, True), 0, "회사")["body"], "내리면 146번으로 갈아타요")
        self.assertEqual(rides.stop_alert(legs(airport, False), 0, "회사")["body"], "내리면 공항철도로 갈아타요")


class ParseTest(unittest.TestCase):
    def test_clock_crosses_midnight(self):
        late = datetime(2026, 12, 1, 23, 50, tzinfo=KST).timestamp()
        self.assertEqual(rides.clock_at("00:10", late), datetime(2026, 12, 2, 0, 10, tzinfo=KST).timestamp())
        early = datetime(2026, 12, 2, 0, 5, tzinfo=KST).timestamp()
        self.assertEqual(rides.clock_at("23:58", early), datetime(2026, 12, 1, 23, 58, tzinfo=KST).timestamp())

    def test_walk_titles(self):
        legs = rides.parse_legs([{"type": "walk", "seconds": 60, "label": "1번 출구까지"}, {"type": "walk", "seconds": 60},
                                 {"type": "bus", "route": "146", "from": "강남역", "to": "서울역", "toward": "상계동",
                                  "departs": "08:05", "arrives": "08:40"}, {"type": "walk", "seconds": 60}], T0)
        self.assertEqual(rides.walk_title(legs, 0, "집"), "1번 출구까지 걸어요")
        self.assertEqual(rides.walk_title(legs, 1, "집"), "강남역 정류장까지 걸어요")
        self.assertEqual(rides.walk_title(legs, 3, "집"), "집까지 걸어요")
        self.assertEqual((legs[1].start, legs[1].end), (T0 + 60, datetime(2026, 12, 1, 8, 5, tzinfo=KST).timestamp()))

    def test_bad_bodies(self):
        box = Harness()
        bad = [[], {**body(), "activityId": "x"}, {**body(), "pushToken": "zz"}, {**body(), "plan": {"legs": []}},
               {**body(), "plan": {"legs": [{"type": "fly"}]}}, body(leg=5), body(leg=1.5), body(step="walk", leg=1),
               body(trainNo=123), {**body(), "plan": {"legs": [{**plan()["legs"][1], "stations": [1]}]}},
               {**body(), "plan": {"legs": [{**plan()["legs"][1], "departs": "8:10"}]}}, body(alerts="yes"), body(alerts=1),
               body(hold="yes"), body(hold=1)]
        for one in bad:
            with self.subTest(one=json.dumps(one, ensure_ascii=False)[:80]), self.assertRaises(rides.RideActivityError) as raised:
                box.service.register(one)
            self.assertEqual(raised.exception.status, 400)

    def test_new_registration_rates(self):
        box = Harness()
        for number in range(rides.NEW_PER_CLIENT):
            box.service.register(body(activityId=f"ACT-{number:04d}"), "1.2.3.4")
        box.service.register(body(activityId="ACT-0000"), "1.2.3.4")   # 바로잡기는 안 센다
        with self.assertRaises(rides.RideActivityError) as raised:
            box.service.register(body(activityId="ACT-0100"), "1.2.3.4")
        self.assertEqual(raised.exception.status, 429)
        box.service.register(body(activityId="ACT-0101"), "5.6.7.8")   # 다른 주소는 된다
        box.now += rides.CLIENT_WINDOW
        box.service.register(body(activityId="ACT-0102"), "1.2.3.4")   # 10분 지나면 다시
        with mock.patch.object(rides, "NEW_PER_MINUTE", 1):
            with self.assertRaises(rides.RideActivityError):
                box.service.register(body(activityId="ACT-0103"), "9.9.9.9")

    def test_send_error_fails_only_that_one(self):
        box = Harness()
        box.service.register(body())
        box.service.register(body(activityId="ACT-0002", pushToken="cd" * 32))
        calls = []

        def send(device_token: str, payload: dict[str, Any], priority: int = 10) -> PushResult:
            calls.append(device_token)
            if device_token == TOKEN:
                raise OSError("boom")
            return PushResult(200, "")
        box.pusher.send_live_activity = send
        self.assertEqual(box.service.tick(), 1)
        self.assertEqual(len(calls), 2)
        self.assertEqual(box.service.count(), 2)

    def test_limit(self):
        box = Harness()
        with mock.patch.object(rides, "MAX_ACTIVITIES", 1):
            box.service.register(body())
            box.service.register(body())   # 바로잡기는 한도에 안 센다
            with self.assertRaises(rides.RideActivityError) as raised:
                box.service.register(body(activityId="ACT-0002"))
        self.assertEqual((raised.exception.status, raised.exception.code), (429, "limit"))


def headers(csrf: bool = True) -> Message:
    message = Message()
    if csrf:
        message["X-Requested-With"] = "syung"
    return message


class RouteTest(unittest.TestCase):
    def call(self, service: rides.RideActivityService, method: str, path: str, raw: bytes | None = b"", csrf: bool = True):
        response = ride_routes.handle(lambda: service, method, path, headers(csrf), lambda limit: raw)
        assert response is not None
        return response.status, json.loads(response.body) if response.body else None

    def test_put_delete(self):
        box = Harness()
        status, answer = self.call(box.service, "PUT", "/api/ride/activity", json.dumps(body()).encode())
        self.assertEqual((status, answer["ok"]), (200, True))
        self.assertEqual(self.call(box.service, "DELETE", "/ride/activity/ACT-0001"), (204, None))
        self.assertEqual(box.service.count(), 0)
        self.assertEqual(self.call(box.service, "DELETE", "/api/ride/activity/ACT-0001")[0], 204)   # 없어도 204

    def test_errors(self):
        box = Harness()
        self.assertEqual(self.call(box.service, "PUT", "/api/ride/activity", b"{}", csrf=False)[1]["error"]["code"], "forbidden")
        self.assertEqual(self.call(box.service, "PUT", "/api/ride/activity", None)[0], 413)
        self.assertEqual(self.call(box.service, "PUT", "/api/ride/activity", b"{")[0], 400)
        self.assertEqual(self.call(box.service, "PUT", "/api/ride/activity", b"{}")[1]["error"]["code"], "bad_request")
        self.assertEqual(self.call(box.service, "GET", "/api/ride/activity")[0], 404)
        self.assertEqual(self.call(box.service, "DELETE", "/api/ride/activity")[0], 404)
        off = rides.RideActivityService(ApnsConfig(), rail=lambda lines: FakeView([]))
        self.assertEqual(self.call(off, "PUT", "/api/ride/activity", json.dumps(body()).encode())[1]["error"]["code"], "not_found")
        self.assertIsNone(ride_routes.handle(lambda: off, "PUT", "/api/me", headers(), lambda limit: b""))


class GraphTest(unittest.TestCase):
    def test_public_station_helpers(self):
        from server.services import journey_graph as graph
        station = graph.station_id("2호선", "강남")
        self.assertIsNotNone(station)
        self.assertEqual(graph.station_name(station or 0), "강남")
        self.assertIsNone(graph.station_id("2호선", "없는역"))
        self.assertIsNone(graph.next_live_train({}, "2호선", station or 0, station or 0, datetime.now(KST)))


if __name__ == "__main__":
    unittest.main()
