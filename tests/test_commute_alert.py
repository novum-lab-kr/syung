"""매일 출근길 알림(services/commute_alert.py · store push_devices · tickets.alert_* · /api/me/push-device · journey_graph.boarding_train).

회원 DB 는 시험용 Postgres 의 새 스키마(tests/pg_helper.py), 열차 · 푸시는 가짜(바깥을 부르지 않는다). 2026-12-01 은 화요일.
"""
from __future__ import annotations

import contextlib
import io
import json
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pg_helper
from server.clock import KST
from server.config import CommuteAlertConfig
from server.services import journey_graph as graph
from server.services.commute_alert import CommuteAlertService, first_ride, notice
from server.sources.apns import PushResult
from server.sources.fcm import FcmResult
from test_members import TICKET, MemberHttpTest as _MemberHttp

IOS, ANDROID = "ab" * 32, "fcm-token-" + "x" * 130
ROUTE = {"tag": "", "minutes": 40, "leaveBy": "08:10", "arrives": "08:50", "transfers": 0, "walkMinutes": 6, "legs": [
    {"type": "walk", "seconds": 300},
    {"type": "ride", "line": "2호선", "from": "봉천", "to": "당산", "departs": "08:18", "arrives": "08:36", "wait": 180}]}


def at(hour: int, minute: int, second: int = 0, day: int = 1) -> float:
    return datetime(2026, 12, day, hour, minute, second, tzinfo=KST).timestamp()


def train(station: str, status: str = "도착", *, now: float, direction: str = "내선", destination: str = "성수종착", line: str = "2호선",
          express: bool = False) -> dict[str, Any]:
    return {"line": line, "station": station, "status": status, "direction": direction, "destination": destination, "trainNo": "2101",
            "express": express, "receivedAt": datetime.fromtimestamp(now, KST).strftime("%Y-%m-%d %H:%M:%S")}


class Phones:
    """두 푸시 서버 흉내."""

    def __init__(self) -> None:
        self.apple: list[tuple[str, dict[str, Any], int]] = []
        self.android: list[tuple[str, dict[str, str], int, str]] = []
        self.answer = PushResult(200)
        self.collapse_ids: list[str] = []

    def send_alert(self, device_token: str, payload: dict[str, Any], expires_at: int, collapse_id: str) -> PushResult:
        self.apple.append((device_token, payload, expires_at))
        self.collapse_ids.append(collapse_id)
        return self.answer

    def send_data(self, device_token: str, data: dict[str, str], ttl: int, collapse_key: str) -> FcmResult:
        self.android.append((device_token, data, ttl, collapse_key))
        return FcmResult(200)


class CommuteAlertTest(unittest.TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store = pg_helper.store(self, Path(folder.name) / "members.sqlite3")
        self.made = int(at(7, 0))
        self.now = at(8, 0)
        self.user, _ = self.store.find_or_create_user("kakao", "42", "민지", self.made)
        self.login("s1", self.user)
        self.phones, self.trains, self.fetched = Phones(), [], None
        self.service = self.fresh()
        out = io.StringIO()
        quiet = contextlib.redirect_stdout(out)
        quiet.__enter__()
        self.addCleanup(quiet.__exit__, None, None, None)
        self.out = out

    def fresh(self, enabled: bool = True) -> CommuteAlertService:
        """같은 DB 로 새 서비스(서버를 다시 켠 것과 같다)."""
        return CommuteAlertService(self.store, CommuteAlertConfig(enabled), trains=self.feed, apple=self.phones, android=self.phones,
                                   clock=lambda: self.now)

    def feed(self, line: str) -> tuple[list[dict[str, Any]], float]:
        return self.trains, self.now if self.fetched is None else self.fetched

    def login(self, session: str, user: int, token: str = IOS, platform: str = "ios", lang: str = "ko") -> None:
        self.store.add_session(session, user, self.made, int(at(8, 0, day=30)))
        self.assertTrue(self.store.set_push_device(session, platform, token, lang, self.made))

    def values(self, depart: str = "08:10", before: int | None = 10, days: str = "", route: Any = None) -> dict[str, Any]:
        return {"name": "출근", "from_name": "집", "from_lat": 37.48, "from_lng": 126.94, "to_name": "회사", "to_lat": 37.53, "to_lng": 126.9,
                "depart_at": depart, "days": days, "route": json.dumps(route) if route else None,
                "via_name": None, "via_lat": None, "via_lng": None, "alert_before": before}

    def ticket(self, **values: Any) -> int:
        made = self.store.add_ticket(self.user, self.values(**values), self.made, 20)
        assert made is not None
        return made

    def count(self, table: str = "push_devices") -> int:
        with pg_helper.connect(self.store.url) as conn:
            return conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0]

    # ---- 때
    def test_sends_once_a_day_even_after_a_restart(self) -> None:
        number = self.ticket()
        self.now = at(7, 59, 59)
        self.assertEqual(self.service.tick(), 0, "아직 이르다")
        self.now = at(8, 0, 5)
        self.assertEqual(self.service.tick(), 1)
        self.assertEqual(self.service.tick(), 0)
        self.assertEqual(self.fresh().tick(), 0, "다시 켜도 한 번만")
        token, payload, expires = self.phones.apple[0]
        self.assertEqual((token, expires), (IOS, int(at(8, 10))))
        self.assertEqual(payload, {"aps": {"alert": {"title": "출근, 10분 뒤 출발이에요", "body": "08:10 출발"}, "sound": "default",
                                           "thread-id": "commute"}, "type": "commute", "ticketId": number})
        self.now = at(8, 0, 5, day=2)
        self.assertEqual(self.service.tick(), 1, "다음 날은 다시")
        self.assertEqual(self.phones.collapse_ids, [f"commute-{number}-2026-12-01", f"commute-{number}-2026-12-02"])

    def test_a_late_start_tells_the_minutes_that_are_left_and_never_after_departure(self) -> None:
        self.ticket()
        self.now = at(8, 6, 30)
        self.assertEqual(self.service.tick(), 1)
        self.assertEqual(self.phones.apple[0][1]["aps"]["alert"]["title"], "출근, 4분 뒤 출발이에요")
        self.now = at(8, 10, day=2)
        self.assertEqual(self.service.tick(), 0, "출발 시각이 됐으면 보내지 않는다")

    def test_days_follow_the_departure_date(self) -> None:
        self.ticket(depart="00:05", days="3")   # 수요일
        self.now = at(23, 55)   # 화요일 밤
        self.assertEqual(self.service.tick(), 1, "수요일 00:05 의 10분 전은 화요일 밤")
        self.now = at(23, 55, day=2)
        self.assertEqual(self.service.tick(), 0, "목요일은 타는 날이 아니다")

    def test_ticket_made_or_changed_after_its_alert_time_waits_for_the_next_day(self) -> None:
        number = self.ticket()
        self.store.update_ticket(self.user, number, self.values(), int(at(8, 1)))
        self.now = at(8, 2)
        self.assertEqual(self.service.tick(), 0)
        self.now = at(8, 0, day=2)
        self.assertEqual(self.service.tick(), 1)

    def test_alert_off_or_service_off_sends_nothing(self) -> None:
        self.ticket(before=None)
        self.assertEqual(self.service.tick(), 0)
        self.ticket()
        off = self.fresh(enabled=False)
        self.assertFalse(off.ready)
        self.assertEqual(off.tick(), 0)
        self.assertEqual(self.phones.apple, [])

    def test_a_ticket_changed_between_reading_and_sending_is_not_claimed(self) -> None:
        number = self.ticket()
        seen = self.store.alert_tickets(["08:10"], ["ios"], int(self.now))[0]
        self.store.update_ticket(self.user, number, self.values(before=None), int(self.now))
        self.assertEqual(self.store.claim_alert(seen, "2026-12-01", ["ios"], int(self.now)), [])

    # ---- 열차
    def test_tells_where_the_train_is(self) -> None:
        self.ticket(route=ROUTE)
        # 봉천 → 당산(내선). 08:15 뒤에 봉천을 떠날 첫 열차 = 교대 쪽에서 오는 열차
        ahead = [graph.station_name(stop) for stop in graph._ways("2호선", *(graph.station_id("2호선", name) or 0 for name in ("종합운동장", "봉천")))[0].path]
        self.trains = [train(str(ahead[0]), now=self.now)]
        self.assertEqual(self.service.tick(), 1)
        words = self.phones.apple[0][1]["aps"]["alert"]
        self.assertEqual(words["title"], "탈 열차가 지금 종합운동장역에 있어요")
        self.assertEqual(words["body"], f"봉천역까지 {len(ahead) - 1}정거장 · 2호선\n출근 08:10 출발")

    def test_unknown_train_falls_back_to_the_departure_time(self) -> None:
        plain = {"title": "출근, 10분 뒤 출발이에요", "body": "08:10 출발 · 봉천역에서 2호선"}
        cases: list[tuple[str, list[dict[str, Any]], float | None]] = [
            ("열차가 없다", [], None),
            ("낡은 자료", [train("종합운동장", now=self.now)], self.now - 181),
            ("급행", [train("종합운동장", now=self.now, express=True)], None),
            ("모르는 행선", [train("종합운동장", now=self.now, destination="없는역")], None),
            ("반대 방향", [train("종합운동장", now=self.now, direction="외선")], None),
        ]
        for why, trains, fetched in cases:
            with self.subTest(why):
                number = self.ticket(route=ROUTE)
                self.trains, self.fetched = trains, fetched
                self.phones.apple.clear()
                self.assertEqual(self.service.tick(), 1)
                self.assertEqual(self.phones.apple[0][1]["aps"]["alert"], plain)
                self.store.delete_ticket(self.user, number)
                self.store.set_push_device("s1", "ios", IOS, "ko", self.made)

    def test_a_broken_feed_still_sends_the_departure_time(self) -> None:
        self.ticket(route=ROUTE)
        self.service._trains = lambda line: (_ for _ in ()).throw(OSError("feed"))
        self.assertEqual(self.service.tick(), 1)
        self.assertEqual(self.phones.apple[0][1]["aps"]["alert"]["title"], "출근, 10분 뒤 출발이에요")

    def test_one_ticket_with_broken_route_data_does_not_stop_the_others(self) -> None:
        self.ticket(route=ROUTE)
        self.ticket()
        with patch.object(graph, "station_id", side_effect=KeyError("graph")):
            self.assertEqual(self.service.tick(), 2)
        self.assertEqual({push[1]["aps"]["alert"]["title"] for push in self.phones.apple}, {"출근, 10분 뒤 출발이에요"})
        self.assertIn("commute alert train unknown: KeyError", self.out.getvalue())

    # ---- 기기
    def test_android_gets_text_values_and_the_language_of_each_phone(self) -> None:
        number = self.ticket(route=ROUTE)
        self.login("s2", self.user, ANDROID, "android", "en")
        self.assertEqual(self.service.tick(), 2)
        token, data, ttl, key = self.phones.android[0]
        self.assertEqual((token, ttl, key), (ANDROID, 600, f"commute-{number}"))
        self.assertEqual((data["type"], data["ticketId"], data["departAt"]), ("commute", str(number), str(int(at(8, 10)))))
        self.assertEqual(data["title"], "출근: leave in 10 min")
        self.assertTrue(all(isinstance(value, str) for value in data.values()))

    def test_dead_token_is_forgotten_and_never_logged(self) -> None:
        self.ticket()
        self.phones.answer = PushResult(410, "Unregistered")
        self.assertEqual(self.service.tick(), 0)
        self.assertEqual(self.count(), 0)
        self.assertIn("0 ok · 1 failed (410 Unregistered x1)", self.out.getvalue())
        self.assertNotIn(IOS, self.out.getvalue())
        self.assertNotIn("출근", self.out.getvalue())

    def test_logout_leaving_and_expiry_stop_the_alerts(self) -> None:
        self.ticket()
        self.store.delete_session("s1")
        self.assertEqual((self.service.tick(), self.count()), (0, 0), "로그아웃")
        self.login("s2", self.user)
        self.now = at(8, 0, day=30) + 1
        self.assertEqual(self.service.tick(), 0, "로그인이 끝났다")
        self.assertEqual(self.count(), 0, "끝난 로그인의 기기는 정리된다")
        self.login("s3", self.user, ANDROID, "android")
        self.store.delete_user(self.user, int(self.now))
        self.assertEqual((self.count(), self.count("tickets")), (0, 0), "탈퇴")

    def test_turning_off_the_last_alert_forgets_the_phones(self) -> None:
        first, second = self.ticket(), self.ticket(depart="18:30")
        self.store.update_ticket(self.user, first, self.values(before=None), self.made)
        self.assertEqual(self.count(), 1, "켜진 알림이 남았다")
        self.store.delete_ticket(self.user, second)
        self.assertEqual(self.count(), 0)

    def test_a_phone_that_changes_accounts_moves(self) -> None:
        self.ticket()
        other, _ = self.store.find_or_create_user("kakao", "43", "도윤", self.made)
        self.login("s9", other)   # 같은 토큰
        self.assertEqual(self.count(), 1)
        self.assertEqual(self.service.tick(), 0, "앞 계정의 알림이 새 계정 폰에 오지 않는다")

    def test_unused_phones_are_pruned(self) -> None:
        self.assertEqual(self.store.prune_push_devices(self.made + 100, 24 * 3600), 0, "막 등록한 기기는 둔다")
        self.assertEqual(self.store.prune_push_devices(self.made + 24 * 3600, 24 * 3600), 1)

    def test_unused_phones_are_pruned_even_when_alerts_cannot_be_sent(self) -> None:
        """SYUNG_COMMUTE_ALERT=0 이거나 푸시 열쇠가 없어도 저장된 기기 정보는 처리방침대로 지운다."""
        no_keys = CommuteAlertService(self.store, CommuteAlertConfig(True), trains=self.feed, clock=lambda: self.now)
        for name, service in (("꺼짐", self.fresh(enabled=False)), ("열쇠 없음", no_keys)):
            with self.subTest(name):
                self.assertTrue(self.store.set_push_device("s1", "ios", IOS, "ko", self.made))
                self.now = at(8, 0)
                self.assertEqual(service.tick(), 0)
                self.assertEqual(self.count(), 1, "막 등록한 기기는 둔다")
                self.now = at(8, 0, day=2)
                self.assertEqual(service.tick(), 0)
                self.assertEqual(self.count(), 0)
                self.assertTrue(service.running, "반복 작업은 돈다")
                self.assertFalse(service.ready)

    def test_nothing_runs_without_members(self) -> None:
        service = CommuteAlertService(self.store, CommuteAlertConfig(True), members_on=lambda: False, trains=self.feed, apple=self.phones,
                                      clock=lambda: self.now)
        self.now = at(8, 0, day=2)
        self.assertEqual(service.tick(), 0)
        self.assertEqual(self.count(), 1)
        self.assertFalse(service.running)


class NoticeTest(unittest.TestCase):
    def test_first_ride_counts_the_walk_and_gives_up_after_a_bus(self) -> None:
        ride = ROUTE["legs"][1]
        self.assertEqual(first_ride(ROUTE), (ride, 300))
        self.assertEqual(first_ride({"legs": [{"type": "walk", "seconds": 60}, {"type": "bus"}, {"type": "walk", "seconds": 60}, ride]}), (ride, None))
        self.assertIsNone(first_ride({"legs": [{"type": "bus"}]}))
        self.assertIsNone(first_ride(None))

    def test_words_in_every_language(self) -> None:
        ride = {"line": "2호선", "from": "봉천", "to": "당산"}
        for lang in ("en", "ja", "zh-Hans", "zh-Hant"):
            for train_at in (None, ("당산", 1), ("당산", 8)):
                with self.subTest(lang=lang, train=train_at):
                    words = notice("Work", "08:10", 10, ride, train_at, lang)
                    self.assertNotRegex(words["title"] + words["body"], "[가-힣]|[{}]")
        self.assertEqual(notice("출근", "08:10", 10, {**ride, "from": "서울역"}, None, "ko")["body"], "08:10 출발 · 서울역에서 2호선")


class BoardingTrainTest(unittest.TestCase):
    def find(self, line: str, board: str, alight: str, trains: list[dict[str, Any]], seconds: float = 900) -> tuple[str | None, int] | None:
        found = graph.boarding_train({line: trains}, line, graph.station_id(line, board) or 0, graph.station_id(line, alight) or 0, seconds,
                                     datetime.fromtimestamp(at(8, 0), KST))
        return (graph.station_name(found[0]), found[1]) if found else None

    def test_ring_picks_the_direction_by_the_ride_time(self) -> None:
        both = [train("강남", now=at(8, 0)), train("신림", now=at(8, 0), direction="외선")]
        self.assertEqual(self.find("2호선", "봉천", "당산", both), ("강남", 6 + 1))
        self.assertEqual(self.find("2호선", "봉천", "강남", both), ("신림", 1))

    def test_left_the_station_before_counts_from_there(self) -> None:
        self.assertEqual(self.find("2호선", "봉천", "당산", [train("역삼", "전역출발", now=at(8, 0))]), ("선릉", 9))

    def test_unsure_trains_are_not_told(self) -> None:
        self.assertIsNone(self.find("2호선", "봉천", "당산", [train("봉천", "진입", now=at(8, 0))]), "이미 타는 역")
        self.assertIsNone(self.find("2호선", "강남", "신림", [train("왕십리", now=at(8, 0), destination="신도림")]), "성수에서 번호가 바뀐다")
        self.assertIsNone(self.find("2호선", "봉천", "당산", [train("강남", now=at(8, 0), destination="신림")]), "내릴 역 앞에서 끝난다")


class PushDeviceHttpTest(_MemberHttp):
    """주소: PUT · DELETE /api/me/push-device · 승차권 alert 칸."""

    def devices(self) -> int:
        with pg_helper.connect(self.url) as conn:
            return conn.execute("SELECT count(*) FROM push_devices").fetchone()[0]

    def test_ticket_alert_is_kept_when_an_old_app_edits(self) -> None:
        session = self.login()
        made = self.request("POST", "/api/me/tickets", cookie=session, body=dict(TICKET, alert={"before": 15}))
        self.assertEqual((made.status, made.json["alert"]), (201, {"before": 15}))
        self.assertEqual(self.request("PUT", "/api/me/tickets/1", cookie=session, body=dict(TICKET, depart="07:50")).json["alert"], {"before": 15})
        self.assertIsNone(self.request("PUT", "/api/me/tickets/1", cookie=session, body=dict(TICKET, alert=None)).json["alert"])
        for wrong in ({"before": 7}, {"before": True}, {"before": "10"}, {}, 10, []):
            self.assertEqual(self.request("PUT", "/api/me/tickets/1", cookie=session, body=dict(TICKET, alert=wrong)).status, 400, wrong)

    def test_register_and_remove(self) -> None:
        path, session = "/api/me/push-device", self.login()
        good = {"platform": "ios", "token": IOS, "lang": "en"}
        self.assertEqual(self.request("PUT", path, body=good).status, 401)
        self.assertEqual(self.request("PUT", path, cookie=session, body=good, csrf=False).status, 403)
        for wrong in ({}, dict(good, platform="desktop"), dict(good, token="x"), dict(good, platform=["ios"]), dict(good, lang=3)):
            answer = self.request("PUT", path, cookie=session, body=wrong)
            self.assertEqual(answer.status, 400, wrong)
        self.assertEqual([self.request("PUT", path, cookie=session, body=good).status for _ in range(2)], [204, 204])
        self.assertEqual(self.devices(), 1)
        self.assertEqual(self.request("GET", path, cookie=session).status, 405)
        self.assertEqual(self.request("DELETE", path, cookie=session).status, 204)
        self.assertEqual(self.devices(), 0)
        self.request("PUT", path, cookie=session, body=good)
        self.request("POST", "/api/auth/logout", cookie=session)
        self.assertEqual(self.devices(), 0, "로그아웃하면 토큰도 지운다")


for _name in [name for name in dir(_MemberHttp) if name.startswith("test_")]:   # 틀만 빌린다 — 회원 시험을 두 번 돌리지 않는다
    setattr(PushDeviceHttpTest, _name, None)
del _MemberHttp

if __name__ == "__main__":
    unittest.main()
