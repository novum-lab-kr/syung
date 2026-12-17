"""타고 가기 위치 공유 링크(services/ride_share.py · routes/ride_share.py · store ride_shares).

회원 DB 는 시험용 Postgres 의 새 스키마(tests/pg_helper.py), 열차 자료는 가짜(바깥을 부르지 않는다). 시각은 2026-12-01 08:00 KST 부터.
"""
from __future__ import annotations

import json
import tempfile
import unittest
from datetime import datetime
from email.message import Message
from pathlib import Path
from typing import Any, cast

from server.clock import KST
from server.config import RideShareConfig
from server.routes import ride_share as share_routes
from server.services import ride_share as shares
from server.errors import MemberDbError

import pg_helper
from test_ride_activity import FakeView, plan, seen, train

T0 = datetime(2026, 12, 1, 8, 0, tzinfo=KST).timestamp()


def at(hour: int, minute: int, second: int = 0) -> float:
    return datetime(2026, 12, 1, hour, minute, second, tzinfo=KST).timestamp()


def body(**more: Any) -> dict[str, Any]:
    return {"to": "회사", "plan": plan(), **more}


class Box:
    """임시 회원 DB + 공유 서비스(시계 · 열차 자료는 손으로 돌린다)."""

    def __init__(self, case: unittest.TestCase, folder: str, config: RideShareConfig | None = None) -> None:
        self.now = T0
        self.view = FakeView([])
        self.store = pg_helper.store(case, Path(folder) / "members.sqlite3")
        self.user, _ = self.store.find_or_create_user("kakao", "42", "민지", int(T0))
        self.other, _ = self.store.find_or_create_user("kakao", "43", "도윤", int(T0))
        self.config = config or RideShareConfig(base_url="https://map.syung.test")
        self.service = self.fresh()

    def fresh(self) -> shares.RideShareService:
        """같은 DB 로 새 서비스(서버를 다시 켠 것과 같다)."""
        return shares.RideShareService(self.store, self.config, rail=lambda lines: self.view, clock=lambda: self.now)

    def row(self, share_id: str) -> dict[str, Any] | None:
        return self.store.ride_share(shares.share_hash(share_id))


class ShareTest(unittest.TestCase):
    def setUp(self) -> None:
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.box = Box(self, self.folder.name)

    def test_create_and_follow_without_coordinates(self):
        box = self.box
        made = box.service.create(box.user, "민지", body())
        self.assertRegex(made["id"], r"^[A-Za-z0-9_-]{22}$")
        self.assertEqual(made["url"], f"https://map.syung.test/share/{made['id']}")
        self.assertEqual(made["expiresAt"], round(T0 + 3 * 3600))
        box.service.tick()   # 열차 자료(가짜)로 역 이름을 읽게 한 차례 — 걷는 중이라 자리는 그대로
        first = box.service.view(made["id"], "1.1.1.1")
        self.assertEqual(first, {"ok": True, "status": "walk", "name": "민지", "from": None, "to": "회사", "vehicle": None, "line": None, "color": None, "train": None,
                                 "now": None, "next": None, "stopsLeft": None, "transfer": None, "stations": None,
                                 "board": {"station": "역삼", "line": "2호선", "vehicle": "subway", "color": None, "stations": ["역삼", "강남", "교대"]},
                                 "legs": [{"line": "2호선", "vehicle": "subway", "color": None, "from": "역삼", "to": "교대", "stations": ["역삼", "강남", "교대"],
                                           "status": "later"}],
                                 "arrivesAt": round(at(8, 17)),
                                 "live": False})
        # 링크 번호는 해시로만 · 맡긴 길에는 좌표(path)가 없다
        with pg_helper.connect(box.store.url) as db:
            stored = db.execute("SELECT id_hash, request FROM ride_shares").fetchall()
        self.assertEqual(stored[0][0], shares.share_hash(made["id"]))
        self.assertNotIn(made["id"], json.dumps(stored))
        self.assertNotIn("path", stored[0][1])
        self.assertNotIn("127.0", stored[0][1])
        box.view.station_name = lambda station: None if station == 2 else "역삼"   # type: ignore[method-assign]
        self.assertIsNone(box.service.view(made["id"])["board"]["stations"], "걷는 중에도 이름을 하나라도 모르면 목록 없이")
        del box.view.station_name

        box.now = at(8, 9, 30)
        box.view.rows = [train("2233", "역삼", "도착")]
        box.service.tick()
        waiting = box.service.view(made["id"])
        self.assertEqual((waiting["status"], waiting["vehicle"], waiting["line"], waiting["train"], waiting["now"], waiting["stopsLeft"]),
                         ("wait", "subway", "2호선", "2233", "역삼", 2))
        self.assertEqual((waiting["stations"], waiting["board"]), (["역삼", "강남", "교대"], None))   # 탄 역 → 내릴 역 이름만

        box.now = at(8, 10, 20)
        box.view.rows = [train("2233", "역삼", "출발")]
        box.service.tick()
        riding = box.service.view(made["id"])
        self.assertEqual((riding["status"], riding["now"], riding["next"], riding["stopsLeft"], riding["live"]), ("ride", "역삼", "강남", 2, True))
        self.assertEqual(riding["stations"], ["역삼", "강남", "교대"])
        box.view.station_name = lambda station: None if station == 2 else "역삼"   # type: ignore[method-assign]
        self.assertIsNone(box.service.view(made["id"])["stations"], "이름을 하나라도 모르면 목록 없이(번호를 내지 않는다)")
        del box.view.station_name

        box.now = at(8, 12)
        box.view.rows = [train("2233", "교대", "진입")]
        box.service.tick()
        self.assertEqual(box.service.view(made["id"])["stopsLeft"], 1)

        box.view.rows = []   # 탄 열차가 자료에서 빠지면 바로 live false(마지막 역 표시는 그대로)
        box.now = at(8, 12, 15)
        box.service.tick()
        lost = box.service.view(made["id"])
        self.assertEqual((lost["status"], lost["now"], lost["live"]), ("ride", "강남", False))

    def test_from_name(self):
        box = self.box
        made = box.service.create(box.user, "민지", body(**{"from": "  스타벅스 역삼점 "}))
        self.assertEqual(box.service.view(made["id"])["from"], "스타벅스 역삼점")
        self.assertEqual(box.fresh().view(made["id"])["from"], "스타벅스 역삼점", "다시 켜도 DB 에서 읽는다")
        box.service.update(box.user, body())   # 바로잡기 본문에 없으면 null(다른 길로 바꿨을 때 옛 출발이 남지 않게)
        self.assertIsNone(box.service.view(made["id"])["from"])
        box.service.update(box.user, body(**{"from": " "}))
        self.assertIsNone(box.service.view(made["id"])["from"])
        for bad in (3, ["역삼"], "가" * 101):
            with self.assertRaises(shares.RideShareError) as wrong:
                box.service.create(box.user, "민지", body(**{"from": bad}))
            self.assertEqual((wrong.exception.status, wrong.exception.code), (400, "bad_request"))

    def test_arrival_shows_then_ends(self):
        box = self.box
        made = box.service.create(box.user, "민지", body())
        box.now = at(8, 30)   # 열차 자료 없이 계획 시각으로 — 내린 뒤 걷기는 내린 때부터 센다
        self.assertEqual(box.service.tick(), 0)
        self.assertEqual(box.service.view(made["id"])["status"], "walk")
        box.now = at(8, 33)
        self.assertEqual(box.service.tick(), 1)
        arrived = box.service.view(made["id"])
        legs = arrived.pop("legs")
        self.assertEqual(arrived, {"ok": True, "status": "arrived", "name": "민지", "arrivedAt": round(at(8, 33))})
        # 도착 화면에도 경로 전체(모두 지나옴) — 이 차례는 남은 지하철이 없어 진짜 역 자료로 이름을 읽으니 역 이름은 비교하지 않는다
        self.assertEqual([{key: value for key, value in leg.items() if key != "stations"} for leg in legs],
                         [{"line": "2호선", "vehicle": "subway", "color": None, "from": "역삼", "to": "교대", "status": "done"}])
        self.assertEqual(box.service.count(), 0)
        self.assertEqual(box.row(made["id"])["end_reason"], "arrived")
        self.assertEqual(box.row(made["id"])["request"], "", "끝나면 맡긴 길을 지운다(도착 경로는 메모리에만)")
        self.assertEqual(box.fresh().view(made["id"])["legs"], [], "서버를 다시 켜면 도착 경로는 없다(빈 목록)")
        box.now = at(9, 4)
        self.assertEqual(box.service.view(made["id"]), {"ok": True, "status": "ended"})
        box.service.tick()
        self.assertEqual(box.service._arrived, {}, "30분이 지나면 메모리에서도 지운다")   # pyright: ignore[reportPrivateUsage]

    def test_expires_after_three_hours_and_prunes(self):
        box = self.box
        made = box.service.create(box.user, "민지", body())
        box.now = T0 + 3 * 3600
        self.assertEqual(box.service.view(made["id"]), {"ok": True, "status": "ended"}, "차례가 아직 안 돌아도 3시간이면 끝")
        self.assertEqual(box.service.tick(), 1)
        self.assertEqual(box.row(made["id"])["end_reason"], "expired")
        self.assertEqual(box.service.view(made["id"]), {"ok": True, "status": "ended"})
        box.now = T0 + 3 * 3600 + 86400 + 1
        box.service.tick()
        self.assertIsNone(box.row(made["id"]), "끝난 줄은 하루 뒤 지운다")

    def test_stop_replace_and_unknown_look_the_same(self):
        box = self.box
        first = box.service.create(box.user, "민지", body())
        second = box.service.create(box.user, "민지", body())
        self.assertEqual(box.row(first["id"])["end_reason"], "replaced")
        self.assertEqual(box.service.count(), 1)
        ended = box.service.view(first["id"])
        self.assertEqual(ended, {"ok": True, "status": "ended"})
        self.assertEqual(box.service.view("A" * 22), ended)
        self.assertEqual(box.service.view("짧다"), ended)
        self.assertEqual(box.service.mine(box.user)["share"], {"createdAt": round(T0), "expiresAt": round(T0 + 3 * 3600)})
        self.assertEqual(box.service.mine(None), {"enabled": True, "share": None})
        self.assertFalse(box.service.stop(box.other), "남의 공유는 못 끈다")
        self.assertTrue(box.service.stop(box.user))
        self.assertEqual(box.service.view(second["id"]), ended)
        self.assertEqual(box.row(second["id"])["end_reason"], "stopped")
        self.assertIsNone(box.service.mine(box.user)["share"])
        self.assertFalse(box.service.stop(box.user))

    def test_update_corrects_my_share(self):
        box = self.box
        with self.assertRaises(shares.RideShareError) as missing:
            box.service.update(box.user, body())
        self.assertEqual((missing.exception.status, missing.exception.code), (404, "not_found"))
        made = box.service.create(box.user, "민지", body())
        box.now = at(8, 9, 30)
        self.assertEqual(box.service.update(box.user, body(leg=1, step="wait", trainNo="2:3311")), {"ok": True, "expiresAt": round(T0 + 3 * 3600)})
        fixed = box.service.view(made["id"])
        self.assertEqual((fixed["status"], fixed["train"]), ("wait", "3311"))
        with self.assertRaises(shares.RideShareError) as bad:
            box.service.update(box.user, {"to": "회사", "plan": {"legs": []}})
        self.assertEqual(bad.exception.code, "bad_request")

    def test_hold_follows_phone(self):
        """폰 따르기(2026-12-08 · 가만히 서 있는데 받는 화면이 기다림 → 탐으로 넘어감): hold:true 를 1분마다 받는 동안은 걷는 중 그대로."""
        box = self.box
        made = box.service.create(box.user, "민지", body(hold=True))
        for minute in range(1, 11):
            box.now = at(8, minute)
            box.service.update(box.user, body(hold=True))
            box.view.rows = [train("2233", "역삼", "출발" if minute >= 10 else "도착")]
            box.service.tick()
            self.assertEqual(box.service.view(made["id"])["status"], "walk", f"08:{minute:02d}")
        box.now = at(8, 13)   # 알림이 3분 끊겼다(앱이 뒤로 감) — 지금처럼 넘긴다
        box.view.rows = [train("2233", "강남", "도착")]
        box.service.tick()
        self.assertEqual(box.service.view(made["id"])["status"], "ride")

    def test_hold_survives_restart(self):
        """서버를 다시 켜도 마지막 알림부터 3분은 붙든다(맡긴 본문에 hold 를 같이 적는다) — 마지막 걷기가 「도착」으로 끝나지 않게."""
        box = self.box
        made = box.service.create(box.user, "민지", body(hold=True, leg=2, step="walk"))
        box.now = at(8, 20)   # 계획 도착(08:17)이 지났다
        box.service.update(box.user, body(hold=True, leg=2, step="walk"))
        box.now = at(8, 21)
        again = box.fresh()
        again.tick()
        self.assertEqual(again.view(made["id"])["status"], "walk")
        self.assertEqual(again.mine(box.user)["share"] is not None, True)
        box.now = at(8, 23)   # 마지막 알림(08:20)에서 3분 — 지금처럼 넘긴다
        again.tick()
        self.assertEqual(again.view(made["id"])["status"], "arrived")

    def test_phone_arrival_ends_at_once(self):
        """앱이 실제로 도착했다고 알리면(arrived:true · 2026-12-10 노원 — 계획 시각 · 붙들기 3분을 기다리지 않는다) 그 자리에서 「도착」 · 도착 시각은 알린 때."""
        box = self.box
        made = box.service.create(box.user, "민지", body(hold=True, leg=2, step="walk"))
        box.now = at(8, 15, 20)   # 계획 도착(08:17)보다 일찍 · 붙든 중
        box.service.update(box.user, body(hold=True, leg=2, step="walk"))
        box.now = at(8, 15, 40)
        self.assertEqual(box.service.update(box.user, body(hold=False, leg=2, step="walk", arrived=True)),
                         {"ok": True, "expiresAt": round(T0 + 3 * 3600)})
        seen = box.service.view(made["id"])
        legs = seen.pop("legs")
        self.assertEqual(seen, {"ok": True, "status": "arrived", "name": "민지", "arrivedAt": round(at(8, 15, 40))})
        self.assertEqual([leg["status"] for leg in legs], ["done"], "도착 화면 경로는 모두 지나옴")
        self.assertEqual(box.service.count(), 0)
        self.assertEqual((box.row(made["id"])["end_reason"], box.row(made["id"])["request"]), ("arrived", ""))
        self.assertIsNone(box.service.mine(box.user)["share"])
        self.assertEqual(box.service.tick(), 0, "이미 끝난 공유는 차례가 다시 끝내지 않는다")
        with self.assertRaises(shares.RideShareError) as again:   # 끝난 뒤 다시 알리면 지금 공유가 없다
            box.service.update(box.user, body(arrived=True))
        self.assertEqual(again.exception.code, "not_found")

    def test_end_kept_in_memory_when_db_fails(self):
        """끝 기록(DB)이 실패하면 메모리에서도 지우지 않는다 — 메모리만 사라지면 서버를 다시 켤 때 되살아난다(PR #321 리뷰)."""
        box = self.box
        real_end = box.store.end_ride_share

        def broken(id_hash: str, now: int, reason: str) -> bool:
            raise MemberDbError("OperationalError")
        box.store.end_ride_share = broken   # type: ignore[method-assign]
        made = box.service.create(box.user, "민지", body(hold=True, leg=2, step="walk"))
        # 폰이 도착을 알림
        with self.assertRaises(MemberDbError):
            box.service.update(box.user, body(leg=2, step="walk", arrived=True))
        self.assertEqual(box.service.count(), 1, "arrived — DB 실패면 메모리에 남는다")
        self.assertEqual(box.service.view(made["id"])["status"], "walk", "되돌린 공유는 아직 걷는 중")
        # 보낸 사람이 끔
        with self.assertRaises(MemberDbError):
            box.service.stop(box.user)
        self.assertEqual(box.service.count(), 1, "stop — DB 실패면 메모리에 남는다")
        # 차례가 도착으로 끝냄
        box.now = at(8, 30)
        with self.assertRaises(MemberDbError):
            box.service.tick()
        self.assertEqual(box.service.count(), 1, "tick — DB 실패면 메모리에 남는다")
        self.assertEqual(box.service.view(made["id"])["status"], "arrived", "끝 기록 전에도 받는 쪽은 「도착」(지난 구간을 잘못 읽지 않는다)")
        self.assertEqual(box.service.view(made["id"])["arrivedAt"], round(at(8, 30)))
        box.store.end_ride_share = real_end   # type: ignore[method-assign]
        box.now = at(8, 30, 15)
        self.assertEqual(box.service.tick(), 1, "다음 차례에 다시 끝낸다")
        self.assertEqual((box.service.count(), box.row(made["id"])["end_reason"]), (0, "arrived"))
        self.assertEqual(box.service.view(made["id"])["status"], "arrived")

    def test_phone_arrival_flag_checked(self):
        """arrived 는 true · false 만 — false 는 지금처럼(바로 끝내지 않는다)."""
        box = self.box
        made = box.service.create(box.user, "민지", body())
        box.service.update(box.user, body(arrived=False))
        self.assertEqual(box.service.view(made["id"])["status"], "walk")
        with self.assertRaises(shares.RideShareError) as bad:
            box.service.update(box.user, body(arrived="yes"))
        self.assertEqual((bad.exception.status, bad.exception.code), (400, "bad_request"))
        self.assertEqual(box.service.view(made["id"])["status"], "walk", "틀린 본문은 공유를 건드리지 않는다")

    def test_without_hold_moves_by_plan(self):
        """hold 가 없는 옛 앱은 그대로 — 같은 자리를 다시 보내도 계획 시각이 지나면 넘어간다."""
        box = self.box
        made = box.service.create(box.user, "민지", body())
        box.now = at(8, 9, 30)
        box.service.update(box.user, body())
        box.view.rows = [train("2233", "역삼", "도착")]
        box.service.tick()
        self.assertEqual(box.service.view(made["id"])["status"], "wait")

    def test_same_spot_again_keeps_stations(self):
        box = self.box
        made = box.service.create(box.user, "민지", body(hold=True, leg=1, step="ride", trainNo="2:2233"))
        box.now = at(8, 11)
        box.view.rows = [train("2233", "강남", "도착")]
        box.service.tick()
        box.service.update(box.user, body(hold=True, leg=1, step="ride", trainNo="2:2233"))
        riding = box.service.view(made["id"])
        self.assertEqual((riding["now"], riding["next"], riding["stopsLeft"], riding["live"]), ("강남", "교대", 1, True), "다음 차례 전에도 탄 역으로 돌아가지 않는다")
        with self.assertRaises(shares.RideShareError) as bad:
            box.service.update(box.user, body(hold="yes"))
        self.assertEqual(bad.exception.code, "bad_request")

    def test_arrival_is_alighting_station_while_riding(self):
        """타는 중 도착 시각은 내릴 역(2026-12-17). 칸이 없는 옛 앱은 계획 시각, alightAt 칸이 있으면 탄 열차를 따라간다."""
        box = self.box
        riding: dict[str, Any] = {"leg": 1, "step": "ride", "trainNo": "2:2233"}
        box.now, box.view.rows = at(8, 15), [seen("2233", "역삼", "출발", "08:14:00")]
        made = box.service.create(box.user, "민지", body(**riding))
        box.service.tick()
        old_app = box.service.view(made["id"])
        self.assertEqual((old_app["arrivesAt"], [leg["to"] for leg in old_app["legs"] if leg["status"] == "now"]), (round(at(8, 14)), ["교대"]))
        box.service.update(box.user, body(**riding, alightAt=None))
        box.service.tick()
        self.assertEqual(box.service.view(made["id"])["arrivesAt"], round(at(8, 17, 26)))
        box.service.update(box.user, body(**riding, alightAt=None))
        self.assertEqual(box.service.view(made["id"])["arrivesAt"], round(at(8, 17, 26)), "다시 알려도 다음 차례 전에 계획으로 안 돌아간다")
        again = box.fresh()   # 서버를 다시 켜도 칸이 있던 것을 안다
        again.tick()
        self.assertEqual(again.view(made["id"])["arrivesAt"], round(at(8, 17, 26)))
        box.service.update(box.user, body(**riding, hold=True, alightAt=round(at(8, 19))))
        box.service.tick()
        self.assertEqual(box.service.view(made["id"])["arrivesAt"], round(at(8, 19)), "폰이 셈한 값은 그대로")
        self.assertEqual(box.fresh().view(made["id"])["arrivesAt"], round(at(8, 19)))
        box.service.update(box.user, body(leg=2, step="walk", alightAt=None))
        self.assertEqual(box.service.view(made["id"])["arrivesAt"], round(at(8, 17)), "내려서 걷는 중 — 목적지 시각")
        with self.assertRaises(shares.RideShareError) as bad:
            box.service.update(box.user, body(**riding, alightAt="08:14"))
        self.assertEqual(bad.exception.code, "bad_request")

    def test_arrival_follows_last_walk(self):
        """내려서 걷는 중 도착 시각은 폰이 셈한 값 · 없으면 걷기 시작한 때 + 걷는 시간(2분) — 서버를 다시 켜도 그대로."""
        box, walk = self.box, {"leg": 2, "step": "walk", "hold": True}
        made = box.service.create(box.user, "민지", body(leg=1, step="ride", trainNo="2:2233"))
        shown = lambda service: service.view(made["id"])["arrivesAt"]
        for extra in ({}, {"alightAt": None}):
            box.service.update(box.user, body(leg=1, step="ride", trainNo="2:2233"))
            box.now = at(8, 20)
            box.service.update(box.user, body(**walk, **extra))
            self.assertEqual(shown(box.service), round(at(8, 22)))
            box.now = at(8, 21)
            box.service.update(box.user, body(**walk, **extra))
            self.assertEqual((shown(box.service), shown(box.fresh())), (round(at(8, 22)), round(at(8, 22))))
        box.service.update(box.user, body(**walk, alightAt=round(at(8, 25))))
        self.assertEqual((shown(box.service), shown(box.fresh())), (round(at(8, 25)), round(at(8, 25))))

    def test_created_while_walking_home_survives_restart(self):
        """마지막 걷기 중에 만든 공유: 첫 바로잡기(PUT) 전에 서버를 다시 켜도 도착 시각이 만든 때부터 센 그대로다."""
        box = self.box
        for extra in ({}, {"alightAt": None}):
            box.now = at(8, 20)
            made = box.service.create(box.user, "민지", body(leg=2, step="walk", **extra))
            box.now = at(8, 21, 30)
            self.assertEqual([service.view(made["id"])["arrivesAt"] for service in (box.service, box.fresh())], [round(at(8, 22))] * 2)

    def test_far_arrival_does_not_end_share_on_restart(self):
        """저장한 도착 시각이 받는 범위(앞뒤 12시간) 밖이면 다시 켤 때 본문이 틀린 것이 되어 공유가 끝났다."""
        box, far = self.box, plan()
        far["legs"] = [*far["legs"][:2], *({"type": "walk", "seconds": 6 * 3600} for _ in range(3))]   # 걷기 셋 — 18시간
        walk = {"plan": far, "leg": 2, "step": "walk"}
        box.now = T0 + 0.9   # DB 의 ref_at 은 초 아래를 버린다 — 범위 끝의 값은 그만큼 밖이 된다
        edge = T0 + 0.9 + 12 * 3600
        for extra in (walk, {"leg": 1, "step": "ride", "alightAt": edge}, {"leg": 2, "step": "walk", "alightAt": edge}):
            made = box.service.create(box.user, "민지", body(**extra))
            self.assertEqual(box.fresh().view(made["id"])["status"], extra["step"])
            box.service.update(box.user, body(**extra))
            self.assertEqual(box.fresh().view(made["id"])["status"], extra["step"])

    def test_restart_reloads_from_db(self):
        box = self.box
        made = box.service.create(box.user, "민지", body())
        box.now = at(8, 10, 20)
        box.view.rows = [train("2233", "역삼", "출발")]
        box.service.tick()
        again = box.fresh()
        view = again.view(made["id"])
        self.assertEqual(again.count(), 1)
        self.assertEqual((view["status"], view["name"], view["train"], view["stopsLeft"]), ("ride", "민지", "2233", 2))
        self.assertIsNone(again.mine(box.other)["share"])
        self.assertIsNotNone(again.mine(box.user)["share"])

    def test_account_deletion_removes_share(self):
        box = self.box
        made = box.service.create(box.user, "민지", body())
        box.store.delete_user(box.user, int(box.now))
        box.service.tick()
        self.assertEqual(box.service.count(), 0)
        self.assertEqual(box.service.view(made["id"]), {"ok": True, "status": "ended"})
        self.assertIsNone(box.row(made["id"]))
        with self.assertRaises(shares.RideShareError) as gone:
            box.service.create(box.user, "민지", body())
        self.assertEqual(gone.exception.code, "login")

    def test_transfer_and_bus(self):
        box = self.box
        bus = {"type": "bus", "route": "146", "from": "교대역", "to": "서울역", "toward": "상계동", "departs": "08:20", "arrives": "08:50"}
        two = plan()
        two["legs"] = [*two["legs"][:2], {"type": "walk", "seconds": 120, "label": "교대역 정류장까지"}, bus, {"type": "walk", "seconds": 60}]
        made = box.service.create(box.user, "민지", {"to": "회사", "plan": two})
        self.assertEqual(box.service.view(made["id"])["transfer"], {"station": "교대", "line": "146", "vehicle": "bus", "color": None})
        box.now = at(8, 17)   # 열차 자료 없이 계획 시각(+2분 여유)으로 — 교대에서 내려 정류장까지 걷는 중
        box.service.tick()
        walking = box.service.view(made["id"])
        self.assertEqual((walking["status"], walking["stations"], walking["board"]),
                         ("walk", None, {"station": "교대역", "line": "146", "vehicle": "bus", "color": None, "stations": None}))   # 버스는 역 목록 없이
        box.now = at(8, 25)
        box.service.tick()
        on_bus = box.service.view(made["id"])
        self.assertEqual((on_bus["status"], on_bus["vehicle"], on_bus["train"], on_bus["stopsLeft"], on_bus["transfer"], on_bus["live"]),
                         ("ride", "bus", None, None, None, False))
        # 남은 지하철이 없으면 차례가 열차 자료 없이 진짜 역 자료로 이름을 읽어(가짜 번호 1~3) 지나온 구간 역 이름은 비교하지 않는다
        self.assertEqual([{key: value for key, value in leg.items() if key != "stations"} for leg in on_bus["legs"]], [
            {"line": "2호선", "vehicle": "subway", "color": None, "from": "역삼", "to": "교대", "status": "done"},
            {"line": "146", "vehicle": "bus", "color": None, "from": "교대역", "to": "서울역", "status": "now"}])
        self.assertIsNone(on_bus["legs"][1]["stations"], "정류장 이름을 안 실은 옛 앱 · 웹은 목록 없이")
        self.assertIsNone(on_bus["color"], "색을 안 실었으면 null")

    def test_bus_stops_and_color(self):
        """버스 구간의 정류장 이름 · 노선 색(2026-12-13 받는 화면에서 1224번 줄이 회색 한 줄 · 정류장이 안 나오던 것) —
        보내는 쪽이 실은 그대로 legs · board · 지금 구간 · transfer 에 돌려주고, 서버를 다시 켜도 DB 에서 다시 읽는다."""
        box = self.box
        stops = ["교대역", "서초역", "서울역"]
        bus = {"type": "bus", "route": "146", "kind": "trunk", "color": "#3D5BAB", "from": "교대역", "to": "서울역", "toward": "상계동",
               "departs": "08:20", "arrives": "08:50", "stops": 2, "stations": [" 교대역 ", "서초역", "서울역"],
               "path": [[127.01, 37.49], [126.97, 37.55]]}
        two = plan()
        two["legs"] = [*two["legs"][:2], {"type": "walk", "seconds": 120, "label": "교대역 정류장까지"}, bus, {"type": "walk", "seconds": 60}]
        made = box.service.create(box.user, "민지", {"to": "회사", "plan": two})
        line = {"line": "146", "vehicle": "bus", "color": "#3d5bab"}
        first = box.service.view(made["id"])
        self.assertEqual(first["transfer"], {"station": "교대", **line})
        self.assertEqual({key: first["legs"][1][key] for key in ("line", "vehicle", "color", "stations", "status")},
                         {**line, "stations": stops, "status": "later"}, "앞뒤 빈칸은 뗀다 · 색은 소문자로")
        self.assertIsNone(first["legs"][0]["color"], "지하철은 색 없이(받는 쪽이 노선 이름으로 칠한다)")
        saved = json.loads(cast("dict[str, Any]", box.row(made["id"]))["request"])["plan"]["legs"][3]
        self.assertEqual((saved["stations"], saved["color"], "path" in saved, "kind" in saved), ([" 교대역 ", "서초역", "서울역"], "#3D5BAB", False, False),
                         "맡긴 길에는 정류장 이름 · 색을 남기고 좌표는 버린다")

        box.now = at(8, 17)
        box.service.tick()
        walking = box.service.view(made["id"])
        self.assertEqual((walking["status"], walking["color"], walking["board"]), ("walk", None, {"station": "교대역", **line, "stations": stops}))
        box.now = at(8, 25)
        box.service.tick()
        for on_bus in (box.service.view(made["id"]), box.fresh().view(made["id"])):   # 서버를 다시 켜도 같다
            self.assertEqual((on_bus["status"], on_bus["vehicle"], on_bus["line"], on_bus["color"], on_bus["stations"], on_bus["stopsLeft"]),
                             ("ride", "bus", "146", "#3d5bab", stops, None), "지금 버스 구간도 정류장 이름 · 색 — 남은 정거장은 모른다(null)")
            self.assertEqual({key: on_bus["legs"][1][key] for key in ("color", "stations", "status")}, {"color": "#3d5bab", "stations": stops, "status": "now"})

    def test_bus_stops_bad(self):
        """정류장 이름 목록이 틀리면 400 · 색 모양이 틀리면 막지 않고 null(옛 앱 · 웹도 길찾기 구간을 통째로 보내 이 칸을 싣고 있었다)."""
        box = self.box
        base = {"type": "bus", "route": "146", "from": "교대역", "to": "서울역", "toward": "상계동", "departs": "08:20", "arrives": "08:50"}
        for stations in ("교대역", ["교대역"], ["교대역", ""], ["교대역", 3], ["교대역", "가" * 101], ["정류장"] * 301):
            with self.subTest(stations=stations), self.assertRaises(shares.RideShareError) as bad:
                box.service.create(box.user, "민지", {"to": "회사", "plan": {"legs": [{**base, "stations": stations}]}})
            self.assertEqual((bad.exception.status, bad.exception.code), (400, "bad_request"))
        for color in ("red", "#3d5bab00", 3, None):
            with self.subTest(color=color):
                made = box.service.create(box.user, "민지", {"to": "회사", "plan": {"legs": [{**base, "color": color, "stations": None}]}})
                view = box.service.view(made["id"])
                self.assertEqual((view["color"], view["stations"], view["legs"][0]["color"]), (None, None, None))

    def test_whole_route_legs_after_subway_transfer(self):
        """경로 전체의 탈 구간과 역이 답에 있다(2026-12-08 건대입구 → 2호선 뒤 역이 안 보이던 것) — 기존 칸은 그대로."""
        box = self.box
        names = {1: "역삼", 2: "강남", 3: "교대", 20: "남부터미널", 21: "양재"}
        box.view.station_name = names.get   # type: ignore[method-assign]
        two = plan()
        two["legs"] = [*two["legs"][:2],
                       {"type": "ride", "line": "3호선", "from": "교대", "to": "양재", "departs": "08:16", "arrives": "08:20",
                        "direction": "하행", "stops": 2, "wait": 60, "stations": [3, 20, 21]},
                       {"type": "walk", "seconds": 60}]
        made = box.service.create(box.user, "민지", {"to": "회사", "plan": two})
        line_two = {"line": "2호선", "vehicle": "subway", "color": None, "from": "역삼", "to": "교대", "stations": ["역삼", "강남", "교대"]}
        line_three = {"line": "3호선", "vehicle": "subway", "color": None, "from": "교대", "to": "양재", "stations": ["교대", "남부터미널", "양재"]}
        box.service.tick()
        walking = box.service.view(made["id"])
        self.assertEqual(walking["transfer"], {"station": "교대", "line": "3호선", "vehicle": "subway", "color": None})
        self.assertEqual(walking["board"]["stations"], ["역삼", "강남", "교대"], "board 는 다음 탈 구간 하나 그대로")
        self.assertEqual(walking["legs"], [{**line_two, "status": "later"}, {**line_three, "status": "later"}], "걷는 중엔 now 가 없다")

        box.now = at(8, 10, 20)
        box.view.rows = [train("2233", "역삼", "출발")]
        box.service.tick()
        riding = box.service.view(made["id"])
        self.assertEqual((riding["status"], riding["stations"]), ("ride", ["역삼", "강남", "교대"]))
        self.assertEqual(riding["legs"], [{**line_two, "status": "now"}, {**line_three, "status": "later"}])

        box.view.rows = []
        box.now = at(8, 17)   # 열차 자료 없이 계획 시각(+2분 여유)으로 — 3호선으로 갈아탐
        box.service.tick()
        second = box.service.view(made["id"])
        self.assertEqual((second["line"], second["stations"]), ("3호선", ["교대", "남부터미널", "양재"]))
        self.assertEqual(second["legs"], [{**line_two, "status": "done"}, {**line_three, "status": "now"}], "지나온 구간도 보낸다")

        box.view.station_name = lambda station: None if station == 20 else names.get(station)   # type: ignore[method-assign]
        self.assertEqual(box.service.view(made["id"])["legs"][1], {**line_three, "stations": None, "status": "now"},
                         "이름을 하나라도 모르면 그 구간만 목록 없이")

    def test_limits(self):
        box = self.box
        for _ in range(shares.NEW_PER_USER):
            box.service.create(box.user, "민지", body())
        with self.assertRaises(shares.RideShareError) as many:
            box.service.create(box.user, "민지", body())
        self.assertEqual((many.exception.status, many.exception.code), (429, "limit"))
        box.service.create(box.other, "도윤", body())   # 다른 사람은 된다
        box.now += 3600
        made = box.service.create(box.user, "민지", body())   # 1시간 뒤 다시 된다

        for _ in range(shares.VIEW_PER_MINUTE):
            box.service.view(made["id"], "2.2.2.2")
        with self.assertRaises(shares.RideShareError):
            box.service.view(made["id"], "2.2.2.2")
        self.assertEqual(box.service.view(made["id"], "3.3.3.3")["status"], "walk")
        box.now += 60
        for _ in range(shares.MISS_PER_WINDOW):
            box.service.view("B" * 22, "4.4.4.4")
            box.now += 1
        with self.assertRaises(shares.RideShareError):
            box.service.view("B" * 22, "4.4.4.4")
        box.now += shares.MISS_WINDOW
        self.assertEqual(box.service.view("B" * 22, "4.4.4.4")["status"], "ended")

    def test_concurrent_cap(self):
        box = self.box
        users = [box.store.find_or_create_user("kakao", f"u{index}", "손님", int(T0))[0] for index in range(shares.MAX_SHARES)]
        for index, user in enumerate(users):
            box.now = T0 + index * 2   # 1분에 30 — 1분 한도에 걸리지 않게 띄운다
            box.service.create(user, "손님", body())
        with self.assertRaises(shares.RideShareError) as full:
            box.service.create(box.user, "민지", body())
        self.assertEqual(full.exception.code, "limit")
        box.service.create(users[0], "손님", body())   # 제 공유를 바꿔 끼우는 것은 된다

    def test_kakao_key_only_when_set(self):
        """카카오 JavaScript 키(KAKAO_JS_KEY)는 있을 때만 kakaoKey 로 싣는다 — 로그인 상관없이 · 꺼졌으면 안 싣는다."""
        self.assertNotIn("kakaoKey", self.box.service.mine(None))
        for name, config in (("kakao", RideShareConfig(kakao_js_key="js-key")), ("kakao-off", RideShareConfig(enabled=False, kakao_js_key="js-key"))):
            folder = Path(self.folder.name, name)
            folder.mkdir()
            box = Box(self, str(folder), config)
            if config.enabled:
                self.assertEqual(box.service.mine(None), {"enabled": True, "share": None, "kakaoKey": "js-key"})
                self.assertEqual(box.service.mine(box.user)["kakaoKey"], "js-key")
            else:
                self.assertNotIn("kakaoKey", box.service.mine(box.user))
        self.assertNotIn("js-key", repr(RideShareConfig(kakao_js_key="js-key")), "repr 로 키가 새지 않는다")

    def test_disabled(self):
        folder = Path(self.folder.name, "off")
        folder.mkdir()
        box = Box(self, str(folder), RideShareConfig(enabled=False))
        with self.assertRaises(shares.RideShareError) as off:
            box.service.create(box.user, "민지", body())
        self.assertEqual((off.exception.status, off.exception.code), (404, "not_found"))
        self.assertEqual(box.service.view("A" * 22), {"ok": True, "status": "ended"})
        self.assertEqual(box.service.mine(box.user), {"enabled": False, "share": None})
        self.assertFalse(shares.RideShareService(box.store, RideShareConfig(), members_on=lambda: False).enabled)


class FakeMembers:
    enabled = True

    def user_id(self, token: str | None) -> int | None:
        return {"good": 1}.get(token or "")

    def me(self, user_id: int) -> dict[str, Any] | None:
        return {"id": user_id, "name": "민지"} if user_id == 1 else None


def headers(token: str | None = "good", csrf: bool = True) -> Message:
    found = Message()
    if token:
        found["Authorization"] = f"Bearer {token}"
    if csrf:
        found["X-Requested-With"] = "syung"
    return found


class RouteTest(unittest.TestCase):
    def setUp(self) -> None:
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.box = Box(self, self.folder.name)
        self.assertEqual(self.box.user, 1)

    def call(self, method: str, path: str, raw: bytes | None = b"", **head: Any) -> tuple[int, Any]:
        response = share_routes.handle(lambda: self.box.service, lambda: FakeMembers(), method, path, headers(**head),  # type: ignore[arg-type,return-value]
                                       lambda limit: raw, "5.5.5.5")
        assert response is not None
        return response.status, json.loads(response.body) if response.body else None

    def test_flow(self):
        self.assertEqual(self.call("GET", "/api/ride/share"), (200, {"enabled": True, "share": None}))
        status, made = self.call("POST", "/api/ride/share", json.dumps(body()).encode())
        self.assertEqual(status, 201)
        self.assertEqual(self.call("GET", "/api/ride/share")[1]["share"]["expiresAt"], made["expiresAt"])
        self.assertEqual(self.call("GET", "/api/ride/share", token=None), (200, {"enabled": True, "share": None}))
        status, seen = self.call("GET", f"/api/ride/share/{made['id']}", token=None, csrf=False)   # 받는 사람은 로그인 · 머리말 없이
        self.assertEqual((status, seen["status"], seen["name"]), (200, "walk", "민지"))
        self.assertEqual(self.call("GET", f"/ride/share/{made['id']}?t=1", token=None)[1]["status"], "walk")
        self.assertEqual(self.call("PUT", "/api/ride/share", json.dumps(body(trainNo="3311")).encode())[0], 200)
        self.assertEqual(self.call("PUT", "/api/ride/share", json.dumps(body(arrived="yes")).encode())[1]["error"]["code"], "bad_request")
        self.assertEqual(self.call("DELETE", "/api/ride/share"), (204, None))
        self.assertEqual(self.call("GET", f"/api/ride/share/{made['id']}", token=None)[1], {"ok": True, "status": "ended"})
        self.assertEqual(self.call("DELETE", "/api/ride/share")[0], 204)   # 없어도 204
        self.assertEqual(self.call("PUT", "/api/ride/share", json.dumps(body()).encode())[1]["error"]["code"], "not_found")

    def test_errors(self):
        good = json.dumps(body()).encode()
        self.assertEqual(self.call("POST", "/api/ride/share", good, token=None)[1]["error"]["code"], "login")
        self.assertEqual(self.call("POST", "/api/ride/share", good, token="bad")[0], 401)
        self.assertEqual(self.call("POST", "/api/ride/share", good, csrf=False)[1]["error"]["code"], "forbidden")
        self.assertEqual(self.call("DELETE", "/api/ride/share", csrf=False)[0], 403)
        self.assertEqual(self.call("POST", "/api/ride/share", None)[0], 413)
        self.assertEqual(self.call("POST", "/api/ride/share", b"{")[0], 400)
        self.assertEqual(self.call("POST", "/api/ride/share", b"{}")[1]["error"]["code"], "bad_request")
        self.assertEqual(self.call("POST", f"/api/ride/share/{'A' * 22}", good)[0], 404)
        self.assertEqual(self.call("GET", "/api/ride/share/a/b")[0], 404)
        self.assertIsNone(share_routes.handle(lambda: self.box.service, lambda: FakeMembers(), "GET", "/api/ride/activity",  # type: ignore[arg-type,return-value]
                                              headers(), lambda limit: b""))
        self.box.service.config = RideShareConfig(enabled=False)
        self.assertEqual(self.call("POST", "/api/ride/share", good)[1]["error"]["code"], "not_found")
        self.assertEqual(self.call("GET", "/api/ride/share")[1], {"enabled": False, "share": None})


if __name__ == "__main__":
    unittest.main()
