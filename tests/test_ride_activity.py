"""길찾기 Live Activity 서버 푸시(services/ride_activity.py · routes/ride_activity.py): 단계 넘기기 · 카드 글 · 맡기기 주소.

열차 자료와 APNs · FCM 은 가짜를 넣는다(바깥을 부르지 않는다). 마지막 시험만 실제 길찾기 자료(git 에 있는 것)로 공개 함수를 본다.
"""
from __future__ import annotations

import json
import tempfile
import unittest
from datetime import datetime, timezone
from email.message import Message
from pathlib import Path
from typing import Any
from unittest import mock

from server.clock import KST
from server.config import ApnsConfig
from server.routes import ride_activity as ride_routes
from server.services import ride_activity as rides
from server.sources.apns import PushResult
from server.sources.fcm import GONE_REASONS, FcmResult

T0 = datetime(2026, 12, 1, 8, 0, tzinfo=KST).timestamp()
NAMES = {1: "역삼", 2: "강남", 3: "교대"}
TOKEN = "ab" * 32


def repo_timing() -> Any:
    """밤 재학습 값(/var/lib/subway-live — 운영 서버에서 도는 배포 시험에는 있다) 대신 data/ 의 값으로 센다."""
    from server.services import journey_graph as graph
    return mock.patch.object(graph, "LIVE_TIMING", graph.journey_data.TIMING)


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

    def alight_at(self, line: str, row: dict[str, Any], stations: list[int], now: float) -> float | None:
        """진짜 셈 — 시험의 역 번호 1~3 만 진짜 번호로 바꾼다."""
        from server.services import journey_graph as graph
        real = [graph.station_id(line, NAMES[station]) or 0 for station in stations]
        with repo_timing():
            when = graph.alight_time(line, row, real, datetime.fromtimestamp(now, KST))
        return when.timestamp() if when else None


class FakePusher:
    def __init__(self) -> None:
        self.sent: list[tuple[str, dict[str, Any]]] = []
        self.result = PushResult(200, "")

    def send_live_activity(self, device_token: str, payload: dict[str, Any], priority: int = 10) -> PushResult:
        self.sent.append((device_token, payload))
        return self.result


class FakeFcm:
    def __init__(self) -> None:
        self.sent: list[tuple[str, dict[str, str], int, str]] = []
        self.result = FcmResult(200, "")

    def send_data(self, device_token: str, data: dict[str, str], ttl: int, collapse_key: str) -> FcmResult:
        self.sent.append((device_token, data, ttl, collapse_key))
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
        self.fcm = FakeFcm()
        self.service = rides.RideActivityService(ApnsConfig(), pusher=self.pusher, rail=lambda lines: self.view,
                                                 clock=lambda: self.now, android_pusher=self.fcm)

    def at(self, hour: int, minute: int, second: int = 0) -> None:
        self.now = datetime(2026, 12, 1, hour, minute, second, tzinfo=KST).timestamp()

    def last(self) -> dict[str, Any]:
        return self.pusher.sent[-1][1]["aps"]


class WalkHomeTest(unittest.TestCase):
    """마지막 걷기(뒤에 탈 것 없음)의 도착 시각(2026-12-17 실탑승 2차 — 내린 뒤 앱은 남은 걷기로 다시 세는데 잠금 화면 · 공유는 계획 시각).
    계획: 08:14 교대 → 걷기 120초 → 08:16(계획 도착 08:17)."""
    WALK: dict[str, Any] = {"leg": 2, "step": "walk"}

    def at(self, hour: int, minute: int, second: int = 0) -> int:
        return round(datetime(2026, 12, 1, hour, minute, second, tzinfo=KST).timestamp())

    def state(self, box: Harness) -> dict[str, Any]:
        box.service.tick()
        return box.last()["content-state"]

    def test_server_alight_counts_from_real_alighting(self):
        """늦게 내렸다: 폰 소식 없이 서버가 내림을 넘겨도 내린 때 + 걷는 시간 · 도착 뒤에도 그 시각."""
        for extra in ({}, {"alightAt": None}):   # 옛 앱(칸 없음) · 17번(null)
            box = Harness()
            box.at(8, 10, 20)
            box.view.rows = [train("2233", "강남", "출발")]
            box.service.register(body(leg=1, step="ride", trainNo="2:2233", **extra))
            box.service.tick()
            box.at(8, 20)
            box.view.rows = [train("2233", "교대", "도착")]
            state = self.state(box)
            self.assertEqual((state["step"], state["arrivalAt"], state["arrivalName"]), ("walk", self.at(8, 22), None))
            box.at(8, 22)
            state = self.state(box)
            self.assertEqual((state["step"], state["arrivalAt"]), ("done", self.at(8, 22)), "도착에서 계획 시각으로 튀지 않는다")

    def test_phone_walk_time(self):
        """폰이 셈한 시각: 빨리 · 천천히 걷기를 따라가고, 같은 분이면 푸시가 늘지 않고, null 이면 마지막 값."""
        box = Harness()
        box.at(8, 20)
        box.service.register(body(**self.WALK, hold=True, alightAt=self.at(8, 24)))
        state = self.state(box)
        self.assertEqual((state["arrivalAt"], state["arrivalName"]), (self.at(8, 24), None))
        box.at(8, 21)
        box.service.register(body(**self.WALK, hold=True, alightAt=self.at(8, 24, 30)))
        self.assertEqual(box.service.tick(), 0)
        box.service.register(body(**self.WALK, hold=True, alightAt=self.at(8, 22, 10)))
        self.assertEqual(self.state(box)["arrivalAt"], self.at(8, 22, 10))
        box.service.register(body(**self.WALK, hold=True, alightAt=None))
        self.assertEqual(box.service.tick(), 0)
        box.at(8, 25)   # 붙들기가 끝나면 그 시각에 도착
        self.assertEqual(self.state(box)["step"], "done")
        self.assertEqual(box.last()["content-state"]["arrivalAt"], self.at(8, 22, 10))

    def test_old_phone_repeats_walk(self):
        """17번 앱(null) · 옛 앱(칸 없음)이 걷는 동안 1분마다 같은 자리를 알려도 처음 걷기 시작한 때부터 센 값 그대로 · 길이 바뀌면 새로."""
        for extra in ({}, {"alightAt": None}):
            box = Harness()
            box.at(8, 20)
            box.service.register(body(**self.WALK, hold=True, **extra))
            self.assertEqual(self.state(box)["arrivalAt"], self.at(8, 22))
            box.at(8, 21)
            box.service.register(body(**self.WALK, hold=True, **extra))
            self.assertEqual(box.service.tick(), 0)
            longer = plan()
            longer["legs"][2]["seconds"] = 300
            box.service.register(body(**self.WALK, hold=True, **{**extra, "plan": longer}))
            self.assertEqual(self.state(box)["arrivalAt"], self.at(8, 26), "다시 찾은 길")

    def test_transfer_walk_keeps_plan(self):
        """탈 것이 남은 걷기는 폰이 수를 줘도 목적지 계획 시각 그대로(이번 범위 밖)."""
        box = Harness()
        box.service.register(body(leg=0, step="walk", hold=True, alightAt=self.at(8, 5)))
        self.assertEqual(self.state(box)["arrivalAt"], self.at(8, 17))


class LabelTest(unittest.TestCase):
    """외국어 표시 이름(toLabel · fromLabel · towardLabel · routeLabel) — 앱이 보낸 글이 카드에 그대로 나온다."""
    LABELS = {
        "en": {"from": "Yeoksamchogyo", "to": "Sejongmunhwahoegwan", "toward": "Sanggye-dong", "route": "65 Namyangju", "goal": "Gwanghwamun Gyobomungo"},
        "ja": {"from": "ヨクサムチョギョ", "to": "セジョンムンファフェグァン", "toward": "サンゲドン", "route": "65 ナミャンジュ", "goal": "クァンファムン キョボムンゴ"},
        "zh-Hans": {"from": "Yeoksamchogyo", "to": "Sejongmunhwahoegwan", "toward": "Sanggye-dong", "route": "65 南杨州", "goal": "Gwanghwamun Gyobomungo"},
    }

    def request(self, lang: str, labels: dict[str, str] | None) -> dict[str, Any]:
        bus: dict[str, Any] = {"type": "bus", "route": "65남양주", "from": "역삼초교", "to": "세종문화회관", "toward": "상계동",
                               "departs": "08:05", "arrives": "08:20", "wait": 60}
        more: dict[str, Any] = {}
        if labels:
            bus.update({f"{key}Label": labels[key] for key in ("from", "to", "toward", "route")})
            more["toLabel"] = labels["goal"]
        return {**body(alightAt=None, lang=lang, **more), "to": "광화문 교보문고",
                "plan": {"legs": [{"type": "walk", "seconds": 60}, bus, {"type": "walk", "seconds": 120}]}}

    def cards(self, lang: str, labels: dict[str, str] | None) -> list[dict[str, Any]]:
        """걷기 · 기다리기 · 타는 중 · 마지막 걷기 카드."""
        box = Harness()
        box.at(8, 0)
        box.service.register(self.request(lang, labels))
        out: list[dict[str, Any]] = []
        for minute in (0, 4, 10, 21):
            box.at(8, minute)
            box.service.tick()
            out.append(box.last()["content-state"])
        self.assertEqual([card["step"] for card in out], ["walk", "wait", "ride", "walk"])
        return out

    def test_labels_are_shown_as_sent(self):
        for lang, labels in self.LABELS.items():
            with self.subTest(lang):
                cards = self.cards(lang, labels)
                walk, wait, ride, home = cards
                self.assertIn(labels["from"], walk["title"])
                self.assertEqual(wait["now"], labels["from"])
                self.assertIn(labels["route"], wait["title"])
                self.assertIn(labels["toward"], wait["title"])
                self.assertIn(labels["to"], ride["title"])
                self.assertEqual((ride["next"], ride["arrivalName"]), (labels["to"], labels["to"]))   # 앱이 같은 글인지 견준다
                self.assertIn(labels["goal"], home["title"])
                for card in cards:
                    self.assertNotRegex(" ".join(str(card[key]) for key in ("title", "now", "next", "arrivalName")), "[가-힣]")

    def test_old_app_without_labels_is_unchanged(self):
        _, wait, ride, home = self.cards("en", None)
        self.assertEqual((wait["title"], wait["now"]), ("To the Bus 65남양주 stop toward 상계동", "역삼초교"))
        self.assertEqual((ride["title"], ride["next"], ride["arrivalName"]), ("Get off at 세종문화회관", "세종문화회관", "세종문화회관"))
        self.assertEqual(home["title"], "Walk to 광화문 교보문고")

    def test_korean_ignores_labels(self):
        self.assertEqual(self.cards("ko", self.LABELS["en"]), self.cards("ko", None))

    def test_alert_uses_labels(self):
        legs = [rides.Leg("ride", line="2호선", origin="역삼", to="교대", stations=[1, 2, 3]), rides.Leg("bus", line="65남양주", line_label="65 Namyangju")]
        self.assertEqual(rides.stop_alert(legs, 0, "회사", "en")["body"], "Transfer to Bus 65 Namyangju after you get off")
        self.assertEqual(rides.stop_alert(legs[:1], 0, "회사", "en", to_label="Hoesa")["body"], "You're almost at Hoesa")
        self.assertEqual(rides.stop_alert(legs[:1], 0, "회사", to_label="Hoesa")["body"], "회사에 거의 다 왔어요")
        # 맡긴 toLabel 이 실제 알림까지 간다
        box = Harness()
        box.at(8, 12)
        box.view.rows = [train("2233", "강남", "출발")]
        box.service.register(body(leg=1, step="ride", trainNo="2233", lang="en", toLabel="Hoesa"))
        box.service.tick()
        self.assertEqual(box.last()["alert"]["body"], "You're almost at Hoesa")

    def test_bad_labels(self):
        for bad in ("", "  ", "a" * (rides.MAX_LABEL + 1), "a\nb", "a\u2028b", 3, ["a"]):
            for where in ("goal", "from", "to", "toward", "route"):
                with self.subTest(bad=bad, where=where):
                    request = self.request("en", self.LABELS["en"])
                    if where == "goal":
                        request["toLabel"] = bad
                    else:
                        request["plan"]["legs"][1][f"{where}Label"] = bad
                    box = Harness()
                    with self.assertRaises(rides.RideActivityError) as caught:
                        box.service.register(request)
                    self.assertEqual((caught.exception.status, box.service.count()), (400, 0))
        request = self.request("en", {**self.LABELS["en"], "goal": "a" * rides.MAX_LABEL})
        request["plan"]["legs"][1]["toLabel"] = None   # null 은 없는 것과 같다
        Harness().service.register(request)


class ProgressTest(unittest.TestCase):
    def test_walk_wait_ride_walk_done(self):
        box = Harness()
        answer = box.service.register(body())
        self.assertEqual(answer["expiresAt"], round(datetime(2026, 12, 1, 9, 17, tzinfo=KST).timestamp()))
        self.assertEqual(box.service.tick(), 1)
        aps = box.last()
        self.assertEqual(aps["event"], "update")
        self.assertEqual(aps["content-state"], {"title": "역삼역 2번 출구까지 걸어요", "step": "walk", "leg": 0, "line": None,
                                                "now": None, "next": None, "live": True, "arrivalName": None,
                                                "arrivalAt": round(datetime(2026, 12, 1, 8, 17, tzinfo=KST).timestamp()),
                                                "alarm": None, "alarmTitle": None, "alarmBody": None})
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
        sent = len(box.pusher.sent)
        box.now += 60
        box.service.tick()
        self.assertEqual(len(box.pusher.sent), sent)   # 끝낸 것은 다시 안 보낸다
        self.assertEqual(box.service.count(), 1)   # 늦게 온 바로잡기로 되살리지 않게 5분 남긴다
        box.now += rides.DISMISS_AFTER
        box.service.tick()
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


def clock(hour: int, minute: int, second: int = 0) -> float:
    return datetime(2026, 12, 1, hour, minute, second, tzinfo=KST).timestamp()


def seen(no: str, station: str, status: str, when: str, **more: Any) -> dict[str, Any]:
    """소식 시각이 있는 열차 줄."""
    return {**train(no, station, status), "receivedAt": f"2026-12-01 {when}", "express": False, **more}


def shown(stamp: object) -> str:
    return datetime.fromtimestamp(float(str(stamp)), KST).strftime("%H:%M:%S")


class AlightTest(unittest.TestCase):
    """타는 중 도착 시각 = 지금 탄 구간의 내릴 역(2026-12-17 — 앱 카드 08:14 · 잠금 화면 08:17 로 갈라지던 것)."""

    def ride(self, minute: int, rows: list[dict[str, Any]], **more: Any) -> Harness:
        box = Harness()
        box.at(8, minute)
        box.view.rows = rows
        box.service.register(body(**{"leg": 1, "step": "ride", "trainNo": "2:2233", "alightAt": None, **more}))
        box.service.tick()
        return box

    def state(self, box: Harness) -> tuple[str, str | None]:
        content = box.last()["content-state"]
        return shown(content["arrivalAt"]), content["arrivalName"]

    def test_on_time_keeps_plan(self):
        self.assertEqual(self.state(self.ride(11, [seen("2233", "역삼", "출발", "08:10:10")])), ("08:14:00", "교대역"))

    def test_late_train(self):
        box = self.ride(15, [seen("2233", "역삼", "출발", "08:14:00")])
        self.assertEqual(self.state(box), ("08:17:26", "교대역"))
        box.service.register(body(leg=1, step="ride", trainNo="2:2233", alightAt=None))   # 같은 자리를 다시 — 계획으로 되돌아가지 않는다
        self.assertEqual(box.service.tick(), 0)
        box.view.rows = []   # 열차가 안 보인다 — 마지막 값
        box.at(8, 19)   # 계획(08:14)이 한참 지나도 셈한 시각 + 2분 전이면 타는 중 그대로
        box.service.tick()
        self.assertEqual((box.last()["content-state"]["step"], *self.state(box)), ("ride", "08:17:26", "교대역"))
        box.at(8, 19, 27)
        box.service.tick()
        self.assertEqual(box.last()["content-state"]["step"], "walk")

    def test_standing_train_slides(self):
        box = self.ride(11, [seen("2233", "역삼", "출발", "08:10:10")])
        box.at(8, 20)   # 다음 역 소식이 없다 — 다음 역 도착은 지금보다 앞일 수 없다
        box.service.tick()
        self.assertGreater(box.last()["content-state"]["arrivalAt"], box.now)

    def test_other_train(self):
        box = self.ride(19, [seen("2233", "역삼", "출발", "08:10:10"), seen("4455", "역삼", "출발", "08:18:00")], trainNo="2:4455")
        self.assertEqual(self.state(box), ("08:21:26", "교대역"))
        box.at(8, 15)
        box.service.register(body(leg=1, step="ride", trainNo="2:9999", alightAt=None))   # 모르는 열차 — 앞 열차의 값을 쓰지 않는다
        box.service.tick()
        self.assertEqual(self.state(box)[0], "08:14:00")

    def test_transfer_and_bus(self):
        two = plan()
        two["arrives"] = "08:50"
        two["legs"] = [*two["legs"][:2], {"type": "walk", "seconds": 120}, {
            "type": "bus", "route": "146", "from": "교대역", "to": "서울역", "toward": "상계동", "departs": "08:20", "arrives": "08:45"},
            {"type": "walk", "seconds": 300}]
        box = self.ride(15, [seen("2233", "역삼", "출발", "08:14:00")], plan=two)
        self.assertEqual(self.state(box), ("08:17:26", "교대역"))
        box.at(8, 17, 30)
        box.view.rows = [seen("2233", "교대", "도착", "08:17:20")]
        box.service.tick()
        self.assertEqual(self.state(box), ("08:50:00", None))   # 내려서 걷는 중 — 목적지 시각
        box.at(8, 21)
        box.service.tick()
        self.assertEqual(self.state(box), ("08:45:00", "서울역"))   # 버스는 계획 시각 · 앞 구간 값이 남지 않는다

    def test_express_and_unknown_keep_plan(self):
        for rows in ([seen("2233", "역삼", "출발", "08:14:00", express=True)], [], [seen("2233", "잠실", "출발", "08:14:00")],
                     [train("2233", "역삼", "출발")]):
            with self.subTest(rows=rows):
                self.assertEqual(self.state(self.ride(15, rows)), ("08:14:00", "교대역"))

    def test_left_previous_station(self):
        """「전역 출발」은 앞 역을 떠난 것 — 「강남 전역 출발」 = 「역삼 출발」, 「교대 전역 출발」은 아직 안 닿았다."""
        self.assertEqual(self.state(self.ride(15, [seen("2233", "강남", "전역 출발", "08:14:00")])), ("08:17:26", "교대역"))
        box = self.ride(16, [seen("2233", "교대", "전역 출발", "08:15:50")])
        self.assertGreater(box.last()["content-state"]["arrivalAt"], box.now + 60)
        self.assertEqual(box.last()["content-state"]["step"], "ride")

    def test_unclear_position_keeps_plan(self):
        for row in (seen("2233", "역삼", "전역 출발", "08:14:00"), seen("2233", "강남", "운행 중", "08:14:50")):
            with self.subTest(row=row):
                self.assertEqual(self.state(self.ride(15, [row])), ("08:14:00", "교대역"))

    def test_old_app_keeps_destination_time(self):
        box = Harness()
        box.at(8, 15)
        box.view.rows = [seen("2233", "역삼", "출발", "08:14:00")]
        box.service.register(body(leg=1, step="ride", trainNo="2:2233"))
        box.service.tick()
        self.assertEqual(self.state(box), ("08:17:00", None))

    def test_phone_value(self):
        rows = [seen("2233", "역삼", "출발", "08:14:00")]
        box = self.ride(15, rows, alightAt=round(clock(8, 19, 5)), hold=True)
        self.assertEqual(self.state(box)[0], "08:19:05")   # 폰이 붙든 동안은 폰 값
        box.service.register(body(leg=1, step="ride", trainNo="2:2233", hold=True, alightAt=round(clock(8, 19, 40))))
        self.assertEqual(box.service.tick(), 0)   # 같은 분이면 다시 보내지 않는다
        box.service.register(body(leg=1, step="ride", trainNo="2:2233", hold=True, alightAt=None))   # 앱이 뒤로 — 서버가 셈한다
        box.service.tick()
        self.assertEqual(self.state(box)[0], "08:17:26")

    def test_name_in_card_language(self):
        content = self.ride(11, [], lang="en").last()["content-state"]
        self.assertEqual(content["arrivalName"], rides.station_place("교대", "en"))

    def test_bad_alight(self):
        box = Harness()
        for bad in ("08:14", True, [], float("nan"), float("inf"), T0 + 13 * 3600, T0 - 13 * 3600, 0):
            with self.subTest(bad=bad), self.assertRaises(rides.RideActivityError) as raised:
                box.service.register(body(alightAt=bad))
            self.assertEqual(raised.exception.status, 400)

    def test_stale_feed_gives_nothing(self):
        """받기가 실패해 옛 자료를 계속 줄 때 — 「지금보다 앞으로 잡지 않기」로 근거 없이 밀리지 않게 셈하지 않는다."""
        from server.services import journey_graph as graph
        row, now = seen("2233", "역삼", "출발", "08:14:00"), clock(8, 15)
        stations = [graph.station_id("2호선", name) or 0 for name in NAMES.values()]

        def value(**more: Any) -> float | None:
            live = mock.Mock()
            live.snapshot.return_value = {"ok": True, "mode": "all", "trains": [row], **more}
            live.all_lines_now.return_value = {}
            with repo_timing():
                return rides.LiveRail(lambda: live)(["2호선"]).alight_at("2호선", row, stations, now)

        def fetched(ago: float) -> str:
            return datetime.fromtimestamp(now - ago, timezone.utc).isoformat()
        self.assertEqual(shown(value(fetchedAt=fetched(60))), "08:17:26")
        self.assertIsNone(value(fetchedAt=fetched(rides.STALE_AFTER + 1)))
        self.assertIsNone(value())
        self.assertIsNone(value(mode="viewport", fetchedAt=fetched(0), warnings=["2호선: 이전 자료 표시 중"]))

    def sinnae(self, **more: Any) -> str:
        """6호선 신내(종착) → 봉화산 — 08:00 에 본 08:00:00 소식."""
        from server.services import journey_graph as graph
        row = {**seen("6001", "신내", "도착", "08:00:00"), "line": "6호선", **more}
        stations = [graph.station_id("6호선", name) or 0 for name in ("신내", "봉화산")]
        with repo_timing():
            when = graph.alight_time("6호선", row, stations, datetime.fromtimestamp(clock(8, 0), KST))
        return shown(when.timestamp() if when else None)

    def test_waiting_at_terminus(self):
        """종착역에서 출발을 기다리는 열차는 departsAt 에 떠난다(2026-12-17 신내 08:12 출발이 봉화산 08:05 로 나왔다)."""
        day = datetime.fromtimestamp(clock(8, 0), KST).strftime("%Y-%m-%d")
        usual, left = self.sinnae(), self.sinnae(status="출발")
        run = clock(*(int(part) for part in left.split(":"))) - clock(8, 0)   # 떠나서 봉화산까지
        self.assertEqual(self.sinnae(departsAt=f"{day} 08:12:00"), shown(clock(8, 12) + run))
        self.assertEqual(self.sinnae(departsAt=f"{day} 07:55:00"), usual)   # 서 있는 시간보다 이르면 서 있는 시간
        self.assertEqual(self.sinnae(departsAt="모름"), usual)
        self.assertEqual(self.sinnae(status="출발", departsAt=f"{day} 08:12:00"), left)   # 이미 떠났다

    def test_learned_timing_and_missing_edges(self):
        """웹이 받는 밤 재학습 값이 있으면 그 값으로 · 바뀌면 다시 읽고 · 역 사이 시간 파일이 없으면 셈하지 않는다."""
        from server.services import journey_graph as graph
        stations = [graph.station_id("2호선", name) or 0 for name in NAMES.values()]
        row, now = seen("2233", "역삼", "출발", "08:15:00"), datetime.fromtimestamp(clock(8, 15), KST)
        with tempfile.TemporaryDirectory() as folder:
            learned, edges = Path(folder) / "live-timing.json", Path(folder) / "edge_times.json"
            edges.write_text(json.dumps({"edges": {f"2호선:{min(a, b)}:{max(a, b)}": 70 for a, b in zip(stations, stations[1:])}}), encoding="utf-8")

            def seconds() -> float | None:
                with mock.patch.object(graph, "LIVE_TIMING", learned), mock.patch.object(graph.journey_data, "EDGE_TIMES", edges):
                    when = graph.alight_time("2호선", row, stations, now)
                return (when - now).total_seconds() if when else None
            for pace, want in ((1, 200), (1.25, 250), (1.125, 226)):   # 1.125 × 100 = 112.5 → 웹 Math.round 처럼 올림(파이썬 round 는 112)
                learned.write_text(json.dumps({"default": {"pace": 9, "zone": 60}, "lines": {"2호선": {"pace": pace}}}), encoding="utf-8")
                self.assertEqual(seconds(), want, pace)
            learned.write_text("{", encoding="utf-8")   # 깨졌으면 앞에 읽은 것
            self.assertEqual(seconds(), 226)
            edges.unlink()
            self.assertIsNone(seconds())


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


class AlertSettingTest(unittest.TestCase):
    """몇 역 전(alertBefore) · 도착역만(alertStops) · content-state 알람 칸(2026-12-13 계획서 20261213 S2)."""

    def test_old_body_gets_alarm_fields_and_same_alert(self):
        box = Harness()
        box.service.register(body(leg=1, step="ride", trainNo="2233"))   # 새 칸 없는 옛 앱
        box.view.rows = [train("2233", "역삼", "출발")]
        box.service.tick()
        state = box.last()["content-state"]
        self.assertEqual((state["alarm"], state["alarmTitle"], state["alarmBody"]), (None, None, None))
        self.assertNotIn("alert", box.last())
        box.now += 60
        box.view.rows = [train("2233", "교대", "진입")]
        box.service.tick()
        aps = box.last()
        self.assertEqual(aps["alert"], {"title": "다음 역 교대에서 내려요!", "body": "회사에 거의 다 왔어요", "sound": "default"})
        self.assertEqual((aps["content-state"]["alarm"], aps["content-state"]["alarmTitle"], aps["content-state"]["alarmBody"]),
                         ("1:3", "다음 역 교대에서 내려요!", "회사에 거의 다 왔어요"))
        box.now += 15
        box.view.rows = [train("2233", "교대", "도착")]   # 내렸다 — 걷기 카드에도 마지막 알람은 남는다(다시 울리지 않게 열쇠 그대로)
        box.service.tick()
        self.assertNotIn("alert", box.last())
        self.assertEqual((box.last()["content-state"]["step"], box.last()["content-state"]["alarm"]), ("walk", "1:3"))

    def test_two_stops_before_once(self):
        box = Harness()
        box.service.register(body(leg=1, step="ride", trainNo="2233", alertBefore=2))
        box.view.rows = [train("2233", "역삼", "출발")]   # 다음 역 강남 — 교대까지 2역
        box.service.tick()
        aps = box.last()
        self.assertEqual(aps["alert"], {"title": "교대까지 2역 남았어요", "body": "회사에 거의 다 왔어요", "sound": "default"})
        self.assertEqual(aps["content-state"]["alarm"], "1:3")
        box.now += 60
        box.view.rows = [train("2233", "교대", "진입")]   # 다음 역 교대 — 구간마다 한 번이라 다시 안 깨운다
        box.service.tick()
        self.assertNotIn("alert", box.last())
        self.assertEqual((box.last()["content-state"]["next"], box.last()["content-state"]["alarm"]), ("교대", "1:3"))

    def test_short_leg_alerts_when_first_seen(self):
        box = Harness()
        box.service.register(body(leg=1, step="ride", trainNo="2233", alertBefore=3))   # 구간이 2역뿐
        box.service.tick()
        self.assertNotIn("alert", box.last())   # 탄 열차를 아직 못 봤다
        box.view.rows = [train("2233", "역삼", "출발")]
        box.now += 15
        box.service.tick()
        self.assertEqual(box.last()["alert"]["title"], "교대까지 2역 남았어요")   # 남은 역 수 그대로

    def test_correction_changes_setting_but_keeps_alerted(self):
        box = Harness()
        box.service.register(body(leg=1, step="ride", trainNo="2233"))
        box.view.rows = [train("2233", "역삼", "출발")]
        box.service.tick()
        self.assertNotIn("alert", box.last())
        box.service.register(body(leg=1, step="ride", trainNo="2233", alertBefore=2))   # 앱에서 2역 전으로(바로잡기)
        box.now += 15
        box.service.tick()
        self.assertEqual(box.last()["alert"]["title"], "교대까지 2역 남았어요")
        box.service.register(body(leg=1, step="ride", trainNo="2233", alertBefore=3))
        box.now += 15
        self.assertEqual(box.service.tick(), 0)   # 이미 울린 구간은 다시 안 울린다(알람 열쇠도 이어받아 카드가 같다)
        box.view.rows = [train("2233", "교대", "진입")]
        box.now += 15
        box.service.tick()
        self.assertNotIn("alert", box.last())
        self.assertEqual(box.last()["content-state"]["alarm"], "1:3")

    def two_rides(self, last: dict[str, Any]) -> dict[str, Any]:
        legs = plan()["legs"][:2] + [{"type": "walk", "seconds": 120}, last, {"type": "walk", "seconds": 60}]
        return {**plan(), "arrives": "08:40", "legs": legs}

    def test_final_only_skips_transfer_legs(self):
        subway = {**plan()["legs"][1], "line": "3호선", "from": "교대", "to": "양재", "departs": "08:20", "arrives": "08:25",
                  "trainNo": "3301", "stations": [3, 4]}
        bus = {"type": "bus", "route": "146", "from": "교대역", "to": "서울역", "toward": "상계동", "departs": "08:20", "arrives": "08:30"}
        for last, stops, expected in ((subway, "final", False), (bus, "final", False), (subway, "all", True), (subway, None, True)):
            with self.subTest(last=last["type"], stops=stops):
                box = Harness()
                more = {"alertStops": stops} if stops else {}
                box.service.register({**body(leg=1, step="ride", trainNo="2233", **more), "plan": self.two_rides(last)})
                box.view.rows = [train("2233", "교대", "진입")]
                box.service.tick()
                self.assertEqual("alert" in box.last(), expected)

    def test_final_only_alerts_last_ride(self):
        box = Harness()
        box.service.register(body(leg=1, step="ride", trainNo="2233", alertStops="final"))   # 내린 뒤 걷기만 — 도착역
        box.view.rows = [train("2233", "교대", "진입")]
        box.service.tick()
        self.assertEqual(box.last()["alert"]["title"], "다음 역 교대에서 내려요!")

    def test_left_texts(self):
        legs = [rides.Leg("ride", line="2호선", origin="역삼", to="교대", stations=[1, 2, 3])]
        self.assertEqual(rides.stop_alert(legs, 0, "회사", left=3), {"title": "교대까지 3역 남았어요", "body": "회사에 거의 다 왔어요"})
        self.assertEqual(rides.stop_alert(legs, 0, "회사", left=1)["title"], "다음 역 교대에서 내려요!")


UUID = "6f1c2b9e-3a4d-4e5f-8a7b-1c2d3e4f5a6b"
FCM_TOKEN = "fcm-Token_1:" + "x" * 40


def android_body(**more: Any) -> dict[str, Any]:
    row = {**body(platform="android", **{"fcmToken": FCM_TOKEN, **more}), "activityId": UUID}
    del row["pushToken"]
    return row


class AndroidTest(unittest.TestCase):
    """Android 맡기기(fcmToken · 카드 없이 내리기 전 알림만 FCM data 메시지 — 2026-12-13 FCM 으로 바꿈 · 계획서 20261213)."""

    def test_android_alarm_by_fcm_without_apns(self):
        box = Harness()
        box.service.pusher = None   # APNs 열쇠가 없는 서버
        self.assertFalse(box.service.enabled)
        self.assertTrue(box.service.ready)
        with self.assertRaises(rides.RideActivityError) as raised:   # iOS 는 지금처럼 404
            box.service.register(body())
        self.assertEqual(raised.exception.status, 404)
        box.service.register(android_body(leg=1, step="ride", trainNo="2233", alertBefore=2))
        box.service.tick()   # 열차가 아직 안 보인다 — 알림 없음
        self.assertEqual(box.fcm.sent, [])
        box.view.rows = [train("2233", "역삼", "출발")]
        self.assertEqual(box.service.tick(), 1)
        token, data, ttl, collapse = box.fcm.sent[-1]
        self.assertEqual((token, ttl, collapse), (FCM_TOKEN, rides.ALARM_TTL, UUID))
        self.assertEqual(data, {"type": "stop-alarm", "activityId": UUID, "alarm": "1:3", "title": "교대까지 2역 남았어요",
                                "body": "회사에 거의 다 왔어요", "sentAt": str(int(box.now))})
        self.assertTrue(all(isinstance(value, str) for value in data.values()))   # FCM data 는 글자만
        box.now += 60
        box.view.rows = [train("2233", "교대", "진입")]
        box.service.tick()
        self.assertEqual(len(box.fcm.sent), 1)   # 구간마다 한 번
        self.assertEqual(box.pusher.sent, [])

    def test_android_and_ios_side_by_side(self):
        box = Harness()
        box.service.register(body(leg=1, step="ride", trainNo="2233"))   # iOS 하나는 그대로 APNs
        box.service.register(android_body(leg=1, step="ride", trainNo="2233", pushToken=TOKEN))   # pushToken 이 와도 쓰지 않는다
        box.view.rows = [train("2233", "교대", "진입")]
        self.assertEqual(box.service.tick(), 2)
        self.assertEqual([token for token, _ in box.pusher.sent], [TOKEN])
        self.assertEqual(box.last()["content-state"]["alarm"], "1:3")
        self.assertEqual([(token, data["title"]) for token, data, _, _ in box.fcm.sent], [(FCM_TOKEN, "다음 역 교대에서 내려요!")])
        box.now += 30
        box.service.tick()
        self.assertEqual(len(box.fcm.sent), 1)   # 카드가 바뀌어도 Android 에는 안 보낸다

    def test_android_without_fcm_is_404(self):
        box = Harness()
        box.service.android_pusher = None   # FCM 열쇠가 없는 서버 — 알림 없이 404
        self.assertFalse(box.service.android_enabled)
        with self.assertRaises(rides.RideActivityError) as raised:
            box.service.register(android_body())
        self.assertEqual((raised.exception.status, raised.exception.code), (404, "not_found"))
        box.service.register(body())   # iOS 는 그대로

    def test_failed_alarm_retries_then_gone_drops(self):
        box = Harness()
        box.service.register(android_body(leg=1, step="ride", trainNo="2233"))
        box.view.rows = [train("2233", "교대", "진입")]
        box.fcm.result = FcmResult(503, "UNAVAILABLE")
        self.assertEqual(box.service.tick(), 0)
        box.fcm.result = FcmResult(200, "")
        self.assertEqual(box.service.tick(), 1)   # 못 보낸 알림은 다음 차례에 다시
        self.assertEqual([data["alarm"] for _, data, _, _ in box.fcm.sent], ["1:3", "1:3"])
        for reason in sorted(GONE_REASONS):
            with self.subTest(reason=reason):
                box.service.register({**android_body(leg=1, step="ride", trainNo="2233"), "activityId": UUID.replace("6f", "7f")})
                box.fcm.result = FcmResult(404 if reason == "UNREGISTERED" else 400, reason)
                with mock.patch("builtins.print"):
                    box.service.tick()
                self.assertNotIn(UUID.replace("6f", "7f"), box.service._activities)   # pyright: ignore[reportPrivateUsage]

    def test_android_done_kept_then_gone(self):
        box = Harness()
        box.service.register(android_body(leg=2, step="walk"))
        box.at(8, 30)
        box.service.tick()
        self.assertEqual(box.fcm.sent, [])   # 도착은 알리지 않는다(앱이 스스로 끝낸다)
        self.assertEqual(box.service.count(), 1)
        box.now += rides.DISMISS_AFTER
        box.service.tick()
        self.assertEqual(box.service.count(), 0)

    def test_correction_needs_owner_to_keep_key(self):
        box = Harness()
        key = box.service.register(android_body(leg=1, step="ride", trainNo="2233"))["readKey"]
        self.assertEqual(box.service.register(android_body(leg=1, step="ride", trainNo="2233"), "", key)["readKey"], key)   # 열쇠를 보이면 같은 열쇠
        box.service._activities[UUID].alerted.add((1, 222))   # pyright: ignore[reportPrivateUsage]
        for stranger in ("", key[:-1]):   # id 만 아는 남(열쇠 없음 · 틀림)은 갈아 끼우지 못한다 — 같은 fcmToken 이어도(PR #344 리뷰 ①)
            with self.subTest(stranger=stranger), self.assertRaises(rides.RideActivityError) as raised:
                box.service.register(android_body(leg=2, step="walk", alertBefore=3), "", stranger)
            self.assertEqual((raised.exception.status, raised.exception.code), (409, "conflict"))
        kept = box.service._activities[UUID]   # pyright: ignore[reportPrivateUsage]
        self.assertEqual((kept.leg, kept.alert_before, kept.read_key, kept.token), (1, 1, key, FCM_TOKEN))   # 주인의 길 · 열쇠 그대로
        self.assertIn((1, 222), kept.alerted)
        other = "new-" + FCM_TOKEN
        box.service.register(android_body(leg=1, step="ride", trainNo="2233", fcmToken=other), "", key)   # 주인은 토큰을 바꿀 수 있다
        self.assertEqual(box.service._activities[UUID].token, other)   # pyright: ignore[reportPrivateUsage]
        box.now += rides.LIFE_MAX   # 시간이 끝난 길은 새로 맡길 수 있다(앱이 409 · 404 뒤 열쇠 없이 다시 맡긴다)
        self.assertNotEqual(box.service.register(android_body(leg=1, step="ride", trainNo="2233"))["readKey"], key)

    def test_other_platform_cannot_take_id(self):
        box = Harness()
        ios = {**body(leg=1, step="ride", trainNo="2233"), "activityId": UUID}
        key = box.service.register(ios)["readKey"]
        for stranger in ("", key):   # 열쇠를 보여도 플랫폼이 다르면 갈아 끼우지 못한다(PR #344 리뷰 2/3 ⑥)
            with self.subTest(key=bool(stranger)), self.assertRaises(rides.RideActivityError) as raised:
                box.service.register(android_body(leg=2, step="walk"), "", stranger)
            self.assertEqual((raised.exception.status, raised.exception.code), (409, "conflict"))
        kept = box.service._activities[UUID]   # pyright: ignore[reportPrivateUsage]
        self.assertEqual((kept.platform, kept.token, kept.leg, kept.read_key), ("ios", TOKEN, 1, key))
        android_id = UUID.replace("6f", "8f")
        box.service.register({**android_body(), "activityId": android_id})
        with self.assertRaises(rides.RideActivityError) as raised:   # 거꾸로도
            box.service.register({**body(), "activityId": android_id})
        self.assertEqual(raised.exception.status, 409)

    def test_finished_after_expiry_not_revived(self):
        box = Harness()
        key = box.service.register(android_body(leg=2, step="walk"))["readKey"]
        kept = box.service._activities[UUID]   # pyright: ignore[reportPrivateUsage]
        box.now = kept.expires_at - 60
        box.service.tick()
        self.assertTrue(kept.finished_at)
        box.now = kept.expires_at + 60   # 시간이 끝났어도 도착 뒤 5분 안이면 남은 것(PR #344 리뷰 2/3 ⑦)
        box.service.register(android_body(leg=1, step="ride", trainNo="2233"), "", key)
        self.assertIs(box.service._activities[UUID], kept)   # pyright: ignore[reportPrivateUsage]
        self.assertTrue(kept.finished_at)
        box.now = kept.finished_at + rides.DISMISS_AFTER
        box.service.register(android_body(leg=1, step="ride", trainNo="2233"))   # 5분 지나면 새로 맡긴다
        self.assertFalse(box.service._activities[UUID].finished_at)   # pyright: ignore[reportPrivateUsage]

    def test_correction_during_send_drops_old_alarm(self):
        box = Harness()
        first, second = UUID, UUID.replace("6f", "9f")
        box.service.register({**android_body(leg=1, step="ride", trainNo="2233"), "activityId": first})
        keys = {second: box.service.register({**android_body(leg=1, step="ride", trainNo="2233"), "activityId": second})["readKey"]}
        box.view.rows = [train("2233", "교대", "진입")]
        send = box.fcm.send_data
        def slow(device_token: str, data: dict[str, str], ttl: int, collapse_key: str) -> FcmResult:
            if not box.fcm.sent:   # 첫 건을 보내는 사이 둘째 길을 앱이 도보로 바로잡았다(PR #344 리뷰 2/3 ⑧)
                box.service.register({**android_body(leg=2, step="walk"), "activityId": second}, "", keys[second])
            return send(device_token, data, ttl, collapse_key)
        box.fcm.send_data = slow   # type: ignore[method-assign]
        self.assertEqual(box.service.tick(), 1)
        self.assertEqual([data["activityId"] for _, data, _, _ in box.fcm.sent], [first])   # 옛 셈의 알람은 안 보냈다
        box.service.tick()
        self.assertEqual(len(box.fcm.sent), 1)   # 바로잡은 자리(도보)는 알릴 것이 없다

    def test_correction_during_alert_send_keeps_alerted(self):
        box = Harness()
        box.service.register(body(leg=1, step="ride", trainNo="2233"))
        box.view.rows = [train("2233", "교대", "진입")]
        send = box.pusher.send_live_activity
        def slow(device_token: str, payload: dict[str, Any], priority: int = 10) -> PushResult:
            if not box.pusher.sent:   # 알림을 보내는 사이 같은 기기가 같은 길을 바로잡았다(PR #344 Claude 리뷰)
                box.service.register(body(leg=1, step="ride", trainNo="2233"))
            return send(device_token, payload, priority)
        box.pusher.send_live_activity = slow   # type: ignore[method-assign]
        box.service.tick()
        self.assertEqual(box.last()["alert"]["title"], "다음 역 교대에서 내려요!")
        box.now += 15
        box.service.tick()
        self.assertEqual(len([sent for sent in box.pusher.sent if "alert" in sent[1]["aps"]]), 1)   # 같은 역을 다시 안 울린다
        self.assertEqual(box.last()["content-state"]["alarm"], "1:3")   # 새 맡기기도 울린 알람 열쇠를 안다

    def test_android_alerts_off_is_not_kept(self):
        box = Harness()
        answer = box.service.register(android_body(alerts=False))   # 보낼 것이 없다 — 자리를 붙들지 않는다(보안 검토 p2et 낮음 1)
        self.assertEqual((answer["ok"], answer["readKey"], box.service.count()), (True, "", 0))
        key = box.service.register(android_body())["readKey"]
        with self.assertRaises(rides.RideActivityError) as raised:   # 주인 아닌 끄기는 409
            box.service.register(android_body(alerts=False), "", "wrong")
        self.assertEqual(raised.exception.status, 409)
        self.assertEqual(box.service.count(), 1)
        box.service.register(android_body(alerts=False), "", key)   # 주인이 끄면 지운다
        self.assertEqual(box.service.count(), 0)

    def test_android_seat_limits(self):
        box = Harness()
        ids = iter(f"{number:032d}" for number in range(1000))
        def android(client: str) -> dict[str, Any]:
            return box.service.register({**android_body(), "activityId": next(ids)}, client)
        for _ in range(rides.ANDROID_PER_CLIENT):
            android("10.0.0.1")
            box.now += 61   # 10분 한도(NEW_PER_CLIENT)가 아니라 동시 자리 상한을 본다
            box.service._recent.clear()   # pyright: ignore[reportPrivateUsage]
        with self.assertRaises(rides.RideActivityError) as raised:   # 주소 하나가 붙드는 Android 자리(보안 검토 p2en)
            android("10.0.0.1")
        self.assertEqual(raised.exception.status, 429)
        for index in range(rides.ANDROID_MAX - rides.ANDROID_PER_CLIENT):
            android(f"10.1.{index // 200}.{index % 200}")
            box.service._recent.clear()   # pyright: ignore[reportPrivateUsage]
        with self.assertRaises(rides.RideActivityError):   # Android 몫이 찼다
            android("10.9.9.9")
        box.service.register(body(), "10.9.9.9")   # iOS 자리는 남아 있다
        self.assertEqual(box.service.count(), rides.ANDROID_MAX + 1)

    def test_correction_to_other_step_resets_alarm_place(self):
        box = Harness()
        key = box.service.register(android_body(leg=1, step="ride", trainNo="2233"))["readKey"]
        box.view.rows = [train("2233", "역삼", "출발")]
        box.service.tick()
        box.service.register(android_body(leg=2, step="walk"), "", key)   # 앱이 앞에 와 바로잡음 — 앱 자리를 따른다
        kept = box.service._activities[UUID]   # pyright: ignore[reportPrivateUsage]
        self.assertEqual((kept.leg, kept.step), (2, "walk"))
        box.view.rows = [train("2233", "교대", "진입")]
        box.service.tick()
        self.assertEqual(box.fcm.sent, [])   # 이미 내린 구간 알림은 울리지 않는다

    def test_late_put_after_done_keeps_finished(self):
        box = Harness()
        key = box.service.register(android_body(leg=2, step="walk"))["readKey"]
        box.at(8, 30)
        box.service.tick()
        answer = box.service.register(android_body(leg=1, step="ride", trainNo="2233"), "", key)   # 도착 뒤 늦게 온 바로잡기(리뷰 ③)
        self.assertEqual(answer["readKey"], key)
        kept = box.service._activities[UUID]   # pyright: ignore[reportPrivateUsage]
        self.assertTrue(kept.finished_at)   # 도착 그대로 · 다시 타는 중으로 돌아가지 않는다
        box.view.rows = [train("2233", "교대", "진입")]
        box.service.tick()
        self.assertEqual(box.fcm.sent, [])
        box.now += rides.DISMISS_AFTER
        box.service.tick()
        self.assertEqual(box.service.count(), 0)   # 5분 뒤 지금처럼 버린다

    def test_read_key_keeps_on_correction(self):
        box = Harness()
        key = box.service.register(body())["readKey"]   # iOS 도 열쇠를 받는다(쓰지 않아도)
        self.assertGreaterEqual(len(key), 32)
        self.assertEqual(box.service.register(body(leg=1))["readKey"], key)   # 바로잡아도 같은 열쇠
        self.assertNotEqual(box.service.register({**body(), "activityId": "ACT-0002"})["readKey"], key)

    def test_android_delete_needs_key(self):
        box = Harness()
        key = box.service.register(android_body())["readKey"]
        self.assertFalse(box.service.remove(UUID))   # 열쇠 없음 · 틀림은 못 지운다
        self.assertFalse(box.service.remove(UUID, key[:-1]))
        self.assertTrue(box.service.remove(UUID, key))
        box.service.register(body())
        self.assertTrue(box.service.remove("ACT-0001"))   # iOS 는 지금처럼 열쇠 없이(옛 앱)

    def test_android_body_checks(self):
        box = Harness()
        bads = ({**android_body(), "activityId": "ACT-0001"}, android_body(alertBefore=5), {**body(platform="ios"), "pushToken": None},
                android_body(fcmToken=None), android_body(fcmToken="short"), android_body(fcmToken="x" * 40 + " y"),
                android_body(fcmToken="x" * 1025), android_body(fcmToken=["x" * 40]))
        for bad in bads:
            with self.subTest(bad=json.dumps(bad)[:60]), self.assertRaises(rides.RideActivityError) as raised:
                box.service.register(bad)
            self.assertEqual(raised.exception.status, 400)
        self.assertEqual(box.service.count(), 0)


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
               body(hold="yes"), body(hold=1), body(alertBefore=0), body(alertBefore=4), body(alertBefore=2.0), body(alertBefore=True),
               body(alertBefore="2"), body(alertStops="last"), body(alertStops=None), body(platform="windows"), body(platform=None)]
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

    def test_android_delete_route_needs_key(self):
        box = Harness()
        key = self.call(box.service, "PUT", "/api/ride/activity", json.dumps(android_body()).encode())[1]["readKey"]
        self.assertEqual(self.call(box.service, "DELETE", f"/api/ride/activity/{UUID}"), (204, None))   # 틀려도 204 — 있는지 알리지 않는다
        self.assertEqual(box.service.count(), 1)
        good = headers(True)
        good["X-Ride-Key"] = key
        response = ride_routes.handle(lambda: box.service, "DELETE", f"/api/ride/activity/{UUID}", good, lambda limit: None)
        self.assertEqual((response.status if response else None, box.service.count()), (204, 0))

    def test_android_route_and_no_get(self):
        box = Harness()
        key = self.call(box.service, "PUT", "/api/ride/activity", json.dumps(android_body()).encode())[1]["readKey"]
        good = headers(True)
        good["X-Ride-Key"] = key
        response = ride_routes.handle(lambda: box.service, "GET", f"/api/ride/activity/{UUID}", good, lambda limit: None)
        self.assertEqual(response.status if response else None, 404)   # 묻기 주소는 없다(FCM 으로 바꿈)
        apns_only = rides.RideActivityService(ApnsConfig(), pusher=FakePusher(), rail=lambda lines: FakeView([]),
                                              android_pusher=None, fcm=rides.FcmConfig())   # FCM 없음 — Android 는 404 · iOS 는 받는다
        self.assertEqual(self.call(apns_only, "PUT", "/api/ride/activity", json.dumps(android_body()).encode())[1]["error"]["code"], "not_found")
        self.assertEqual(self.call(apns_only, "PUT", "/api/ride/activity", json.dumps(body()).encode())[0], 200)
        fcm_only = rides.RideActivityService(ApnsConfig(), rail=lambda lines: FakeView([]), android_pusher=FakeFcm())
        self.assertEqual(self.call(fcm_only, "PUT", "/api/ride/activity", json.dumps(android_body()).encode())[0], 200)
        none = rides.RideActivityService(ApnsConfig(), fcm=rides.FcmConfig())   # 열쇠 둘 다 없음
        self.assertEqual(self.call(none, "PUT", "/api/ride/activity", json.dumps(android_body()).encode())[0], 404)

    def test_errors(self):
        box = Harness()
        self.assertEqual(self.call(box.service, "PUT", "/api/ride/activity", b"{}", csrf=False)[1]["error"]["code"], "forbidden")
        self.assertEqual(self.call(box.service, "PUT", "/api/ride/activity", None)[0], 413)
        self.assertEqual(self.call(box.service, "PUT", "/api/ride/activity", b"{")[0], 400)
        self.assertEqual(self.call(box.service, "PUT", "/api/ride/activity", b"{}")[1]["error"]["code"], "bad_request")
        self.assertEqual(self.call(box.service, "GET", "/api/ride/activity")[0], 404)
        self.assertEqual(self.call(box.service, "DELETE", "/api/ride/activity")[0], 404)
        off = rides.RideActivityService(ApnsConfig(), rail=lambda lines: FakeView([]), android_pusher=FakeFcm())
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
