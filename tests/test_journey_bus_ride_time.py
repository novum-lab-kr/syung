"""길찾기 — 서울 버스의 타는 시간을 실제 운행 기록에 맞춘 계수(data/bus-ride-time.json · pace_runs)로 셈한다. 자료가 없으면 시간표 그대로."""
import json
import unittest
from datetime import datetime
from unittest.mock import patch

from server.clock import KST
from server.services import journey_graph as graph
from server.store import journey_data

TEN = 10 * 3600
SEOUL_STOP, OUTSIDE = ("100000001", "01001"), ("200000001", "20001")
HOURS = [[1.0] * 24, [0.9] * 24, [0.8] * 24]
PACE = {"in": [1.1, 40], "out": [1.0, 30], "hours": HOURS}


def pattern(times, runs):
    return {"r": 0, "s": list(range(len(times))), "t": times, "d": runs, "starts": [start for start, _scale in runs]}


def midnight(*day):
    return datetime(*day, tzinfo=KST).timestamp()


class PaceRunsTest(unittest.TestCase):
    def test_seoul_and_outside_pieces_use_their_own_numbers(self):
        """두 정류장이 모두 서울 밖일 때만 out. 못 맞춘 자리(None)는 앞 자리를 따른다."""
        pat = pattern([0, 100, 200, 300, 400], [[TEN, 1.0]])
        graph.pace_runs([pat], {0: ("r", [SEOUL_STOP, SEOUL_STOP, OUTSIDE, None, OUTSIDE])}, PACE)
        self.assertEqual(pat["t"], [0, 150, 300, 430, 560])
        self.assertIs(pat["hours"], HOURS)

    def test_routes_without_records_keep_the_timetable(self):
        seoul, other = pattern([0, 100], [[TEN, 1.3]]), pattern([0, 100], [[TEN, 1.3]])
        graph.pace_runs([seoul, other], {0: ("r", [SEOUL_STOP, SEOUL_STOP])}, PACE)
        self.assertEqual((other["t"], graph._bus_next(other, 1, TEN)), ([0, 100], (TEN, 1.3, TEN + 130)))
        self.assertNotIn("hours", other)

    def test_no_file_keeps_the_timetable(self):
        pat = pattern([0, 100], [[TEN, 1.3]])
        graph.pace_runs([pat], {0: ("r", [SEOUL_STOP, SEOUL_STOP])}, None)
        self.assertEqual(graph._bus_next(pat, 1, TEN, 2), (TEN, 1.3, TEN + 130))

    def test_the_file_in_the_repo_is_complete(self):
        pace = json.loads(journey_data.BUS_RIDE_TIME.read_text(encoding="utf-8"))
        self.assertEqual([len(day) for day in pace["hours"]], [24, 24, 24])
        self.assertTrue(all(0.5 < value < graph.SLOWEST_BUS for day in pace["hours"] for value in day))
        self.assertTrue(all(share > 0 and stop >= 0 for share, stop in (pace["in"], pace["out"])))


class PacedBusTest(unittest.TestCase):
    def paced(self, times, runs, hours=HOURS):
        scales = [scale for day in hours for scale in day]
        return {**pattern(times, runs), "hours": hours, "slowest": max(scales), "quickest": min(scales)}

    def test_day_kinds(self):
        days = {(2026, 12, 28): 0, (2026, 12, 26): 1, (2026, 12, 27): 2, (2026, 12, 25): 2,   # 월 · 토 · 일 · 성탄절(금)
                (2027, 1, 1): 2, (2027, 2, 9): 2, (2027, 2, 10): 0}   # 새해 첫날(금) · 설 대체 공휴일(화) · 그다음 날
        self.assertEqual({day: graph._day_kind(midnight(*day)) for day in days}, days)

    def test_scale_is_the_hour_in_the_middle_of_the_run(self):
        hours = [[1.0] * 24 for _ in range(3)]
        hours[0][11] = 1.2
        pat = self.paced([0, 3600], [[TEN + 1800, 9.9], [TEN + 5400, 9.9]], hours)   # 한가운데 11:00 · 12:00 — 시간표의 배율(9.9)은 안 쓴다
        self.assertEqual(graph._run_scales(pat, 0, 2, 0), [(TEN + 1800, 1.2), (TEN + 5400, 1.0)])
        self.assertEqual(graph.fastest_scales([pat], 10, 0), [1.0])

    def test_a_long_frequent_route_does_not_lose_its_next_bus(self):
        """종점 가까이에서는 아직 안 온 차 앞에 이미 지나간 차가 많이 끼어 있다 — 훑는 수가 모자라면 버스가 없다고 나왔다."""
        times, runs = [0, 9000, 9100], [[start, 1.0] for start in range(5 * 3600, 23 * 3600, 240)]
        pat = self.paced(times, runs, [[0.82] * 24] * 3)
        ready = 15 * 3600
        first = min(start + 9000 * 0.82 for start, _ in runs if start + 9000 * 0.82 >= ready)
        self.assertEqual(graph._bus_next(pat, 1, ready)[2], first)

    def test_next_bus_is_the_earliest_even_when_a_later_run_is_faster(self):
        """시간대가 바뀌어 뒤차가 먼저 닿는 때도, 훑다 말고 멈춘 답이 운행을 모두 본 답과 같다."""
        hours = [[1.2 if hour % 2 else 0.8 for hour in range(24)]] * 3
        pat = self.paced([0, 3000, 6000], [[start, 1.0] for start in range(5 * 3600, 23 * 3600, 700)], hours)
        runs = graph._run_scales(pat, 0, len(pat["d"]), 0)
        overtaken = 0
        for ready in range(7 * 3600, 22 * 3600, 170):
            leaves = [start + 6000 * scale for start, scale in runs if start + 6000 * scale >= ready]
            self.assertEqual(graph._bus_next(pat, 2, ready)[2], min(leaves))
            overtaken += leaves[0] != min(leaves)
        self.assertGreater(overtaken, 0)

    def test_live_bus_rides_on_at_the_paced_speed_of_that_day(self):
        """실시간 도착은 닿는 때 그대로, 뒤 정류장은 그날(일요일) 배율로."""
        pat, sunday = self.paced([0, 600, 1200], [[TEN, 9.9], [TEN + 1800, 9.9]]), midnight(2026, 12, 27)
        with patch.object(graph, "BPATS", [pat]), patch.object(graph, "_bus_live_key", return_value=("01001", "r")):
            start, scale, leaves, live = graph._bus_board(0, 1, TEN + 100, sunday, {"01001": {"r": [sunday + TEN + 300]}})
        self.assertEqual((scale, leaves, live), (0.8, TEN + 300, True))
        self.assertEqual(start + 1200 * scale, TEN + 300 + 480)


if __name__ == "__main__":
    unittest.main()
