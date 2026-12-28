"""길찾기에 붙는 버스 실시간 도착: 탈 정류장의 실시간 도착으로 승차 시각을 맞추고, 모르면 시간표 그대로.
버스 자료는 git 에 없어 작은 가짜 자료로 돌린다(정류장 · 노선 틀은 test_journey_calm_order.BusNetwork)."""

import time
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

from server.clock import KST
from server.config import JourneyConfig
from server.services import journey
from server.services import journey_graph as graph
from tests import test_journey_calm_order as calm

WHEN, T0, DAY0 = calm.WHEN, calm.T0, calm.T0 - calm.TEN
MARGIN = graph.BUS_CHANGE_MARGIN


class LiveNetwork(calm.BusNetwork):
    def connect(self, patterns, twice=()):
        """노선 이름이 곧 서울 노선 id, 정류장 번호는 'A' + 정류장 차례."""
        self.use(patterns)
        seoul = {pi: (name, [(f"s{stop}", f"A{stop}") for stop in stops]) for pi, (name, stops, *_rest) in enumerate(patterns)}
        for name, value in (("SEOUL", seoul), ("SEOUL_TWICE", set(twice)), ("GBIS", {}), ("BUS", True)):
            active = patch.object(graph, name, value)
            active.start()
            self.addCleanup(active.stop)

    def find(self, arrivals=None, start=0, margin=0.0, only=None):
        return graph._search(WHEN, {("bs", start): (0, 0, "", 37.5, 127.0)}, {("bs", 2): (60, 60, "", 37.6, 127.1)}, {}, graph.TIE_PENALTY,
                             modes=calm.BOTH, start_margin=margin, arrivals=arrivals, only=only)

    @staticmethod
    def buses(row):
        """[(노선, 10시부터 떠나는 초, 실시간인가)]"""
        return [(leg["route"], round(leg["_dep"] - T0), leg["realtime"]) for leg in row["legs"] if leg["type"] == "bus"]


class BoardingTest(LiveNetwork):
    def setUp(self):
        self.connect([("1", [1, 3, 2], [0, 300, 600], [120, 1200, 2400])])

    def test_the_first_bus_still_to_come_is_taken(self):
        row = self.find({"A1": {"1": [T0 + 400, T0 + 1500]}}, start=1)
        self.assertEqual(self.buses(row), [("1", 400, True)])
        self.assertEqual(row["arrive"], T0 + 400 + 600 + 60, "내리는 때도 그 버스를 따라 밀린다")

    def test_a_bus_gone_before_reaching_the_stop_is_not_taken(self):
        arrivals = {"A1": {"1": [T0 + 30, T0 + 900]}}
        self.assertEqual(self.buses(self.find(arrivals, start=1, margin=MARGIN)), [("1", 900, True)])

    def test_the_margin_holds_for_live_buses(self):
        self.assertEqual(self.buses(self.find({"A1": {"1": [T0 + MARGIN]}}, start=1, margin=MARGIN)), [("1", MARGIN, True)])
        self.assertEqual(self.buses(self.find({"A1": {"1": [T0 + MARGIN - 1, T0 + 700]}}, start=1, margin=MARGIN)), [("1", 700, True)])

    def test_after_the_known_buses_comes_the_timetable(self):
        # 아는 버스가 모두 지나간 뒤 — 시간표의 10:02 차(아는 마지막 버스보다 앞)는 고르지 않는다
        found = graph._bus_board(0, 0, calm.TEN + 100, DAY0, {"A1": {"1": [T0 + 90]}})
        self.assertEqual(found, (calm.TEN + 120, 1.0, calm.TEN + 120, False))
        self.assertEqual(graph._bus_board(0, 0, calm.TEN + 161, DAY0, {"A1": {"1": [T0 + 160]}})[2:], (calm.TEN + 1200, False))

    def test_unknown_stop_or_route_keeps_the_timetable(self):
        plain = self.find(start=1)
        for arrivals in (None, {}, {"A1": {}}, {"A1": {"9": [T0 + 500]}}, {"A3": {"1": [T0 + 500]}}):
            self.assertEqual(self.find(arrivals, start=1), plain)
        self.assertEqual(self.buses(plain), [("1", 120, False)])

    def test_a_stop_passed_twice_or_unmatched_keeps_the_timetable(self):
        arrivals = {"A1": {"1": [T0 + 500]}}
        with patch.object(graph, "SEOUL_TWICE", {("1", "s1")}):
            self.assertEqual(self.buses(self.find(arrivals, start=1)), [("1", 120, False)])
        for spots in ([None, ("s3", "A3"), ("s2", "A2")], [("s1", ""), ("s3", "A3"), ("s2", "A2")]):
            with patch.object(graph, "SEOUL", {0: ("1", spots)}):
                self.assertEqual(self.buses(self.find(arrivals, start=1)), [("1", 120, False)])


class ChangeTest(LiveNetwork):
    def setUp(self):
        self.connect([("1", [0, 1], [0, 600], [60, 1200]), ("2", [1, 2], [0, 600], [900, 1800])])

    def test_a_late_first_bus_moves_the_next_boarding(self):
        self.assertEqual(self.buses(self.find()), [("1", 60, False), ("2", 900, False)])
        self.assertEqual(self.buses(self.find({"A0": {"1": [T0 + 400]}})), [("1", 400, True), ("2", 1800, False)])

    def test_only_keeps_to_the_given_boardings(self):
        self.assertIsNone(self.find(only=frozenset({("bus", 0, 0)})))
        self.assertIsNone(self.find(only=frozenset({("bus", 0, 0), ("bus", 1, 0)})), "같은 노선이라도 다른 정류장에서는 타지 않는다")
        self.assertEqual(self.find(only=frozenset({("bus", 0, 0), ("bus", 1, 1)})), self.find())


class AlternativesTest(LiveNetwork):
    def test_other_buses_use_the_same_arrivals(self):
        self.connect([("1", [1, 2], [0, 600], [120]), ("2", [1, 2], [0, 600], [180, 1500]), ("3", [1, 2], [0, 600], [240])])
        rows = graph._alternatives((1, (2,), T0 + 120, T0 + 120, T0 + 720), "1", DAY0, None, {"A1": {"2": [T0 + 60, T0 + 420]}})
        self.assertEqual([(row["route"], row["departs"], row.get("realtime")) for row in rows], [("3", "10:04", None), ("2", "10:07", True)])


class PlanTest(LiveNetwork):
    """plan 전체: 걷기 조회 없이 정류장 1 앞에서 출발해 정류장 2 앞에 닿는다."""

    def setUp(self):
        self.connect([("1", [1, 2], [0, 600], [120, 1200, 2400]), ("2", [1, 2], [0, 900], [180, 1300])])
        start, goal = {("bs", 1): (0, 0, "", 37.55, 127.05)}, {("bs", 2): (60, 60, "", 37.6, 127.1)}
        for name, value in (("_near_nodes", lambda point: []), ("_walk_ways", lambda *args, **kwargs: {}), ("_with_access", lambda ways: ways),
                            ("_picked", lambda point, ways: start if point == (37.55, 127.05) else goal),
                            ("_platform_exits", lambda found, *rest: found), ("_nearby", lambda stop: [(stop, 0.0)]),
                            ("walk_path", lambda a, b: ([], 60, 60, False, []))):
            active = patch.object(graph, name, value)
            active.start()
            self.addCleanup(active.stop)
        self.asked: list[list[str]] = []

    def plan(self, answer, **kwargs):
        def ask(stops):
            self.asked.append(stops)
            return answer
        return graph.plan((37.55, 127.05), (37.6, 127.1), WHEN, {}, lambda jobs, seconds: [graph._search_job(job) for job in jobs], 2,
                          bus_arrivals=ask if answer is not None else None, **kwargs)

    @staticmethod
    def first(out):
        bus = next(leg for plan in out["plans"] for leg in plan["legs"] if leg["type"] == "bus")
        return bus["route"], bus["departs"], bus["realtime"]

    def test_the_boarding_follows_the_stop(self):
        out = self.plan({"A1": {"1": [T0 + 420], "2": [T0 + 1000]}})
        self.assertEqual(self.first(out), ("1", "10:07", True))
        self.assertEqual(self.asked, [["A1"]], "검색 한 번에 한 번만 묻는다")
        for leg in out["plans"][0]["legs"]:
            self.assertFalse([key for key in leg if key.startswith("_")], "안에서 쓰는 칸은 응답에 싣지 않는다")

    def test_no_answer_is_the_timetable_plan(self):
        def bare(out):
            return {**out, "searched": None}
        plain = self.plan(None)
        self.assertEqual(self.asked, [])
        self.assertEqual(bare(self.plan({})), bare(plain))
        self.assertEqual(bare(self.plan({"A1": {}})), bare(plain))
        self.assertEqual(self.first(plain), ("1", "10:02", False))

    def test_the_way_through_a_via_point_uses_it_too(self):
        with patch.object(graph, "_via_nodes", lambda via: []), patch.object(graph, "_walk_table", lambda *args, **kwargs: {("bs", 2): (0, 0, "", 37.6, 127.1)}):
            out = graph.plan_via((37.55, 127.05), (37.6, 127.1), (37.601, 127.101), WHEN, {}, lambda jobs, seconds: [graph._search_job(job) for job in jobs], 2,
                                 bus_arrivals=lambda stops: {"A1": {"1": [T0 + 420]}})
        self.assertIn(("1", "10:07", True), [(leg["route"], leg["departs"], leg["realtime"]) for plan in out["plans"] for leg in plan["legs"] if leg["type"] == "bus"])

    def test_slow_arrivals_leave_the_second_half_its_time(self):
        budgets = []

        def ask(stops):
            time.sleep(0.4)
            return {"A1": {"1": [T0 + 420]}}

        def run(jobs, seconds):
            budgets.append((jobs[0][0], seconds))
            return [graph._search_job(job) for job in jobs]
        with patch.object(graph, "_via_nodes", lambda via: []), patch.object(graph, "_walk_table", lambda *args, **kwargs: {("bs", 2): (0, 0, "", 37.6, 127.1)}):
            graph.plan_via((37.55, 127.05), (37.6, 127.1), (37.601, 127.101), WHEN, {}, run, 2, bus_arrivals=ask)
        second = [seconds for at, seconds in budgets if at > WHEN]
        self.assertTrue(second)
        self.assertGreater(second[0], graph.SEARCH_SECONDS - 0.3, "도착을 기다린 시간은 뒤 구간 탐색 몫에서 빼지 않는다")


class AskTest(LiveNetwork):
    """어느 정류장을 묻나 — 이른 승차부터, 검색 하나에 BUS_LIVE_STOPS 곳까지, 같은 곳은 한 번만."""

    def way(self, *boards):
        """boards: (정류장, 10시부터 떠나는 분)"""
        return {"legs": [{"type": "bus", "_dep": T0 + minute * 60, "_run": (stop, T0, 1.0, 1), "_at": 0} for stop, minute in boards]}

    def setUp(self):
        self.connect([(str(stop), [0, 2], [0, 600], [0]) for stop in range(8)])
        active = patch.object(graph, "SEOUL", {pi: (str(pi), [(f"s{pi}", f"A{pi}"), None]) for pi in range(8)})
        active.start()
        self.addCleanup(active.stop)

    def test_early_boardings_first_then_later_finds_up_to_the_cap(self):
        asked = []

        def ask(stops):
            asked.append(stops)
            return {stop: {} for stop in stops}
        live = graph._BusLive(ask, WHEN)
        live.ask([self.way((3, 20), (1, 5)), self.way((2, 60))])
        live.threads[0].join()
        live.ask([self.way((3, 20), (1, 5)), self.way((4, 1), (5, 2), (6, 3))])
        live.ask([self.way((7, 1))])
        self.assertEqual(sorted(live.times([])), ["A1", "A3", "A4", "A5"])
        self.assertEqual(asked, [["A1", "A3"], ["A4", "A5"]], "45분 뒤 승차(2)와 넘친 곳(6 · 7)은 묻지 않는다")


class RetimeTest(LiveNetwork):
    def setUp(self):
        self.connect([("1", [1, 2], [0, 600], [120])])
        self.start, self.goal = {("bs", 1): (0, 0, "", 37.55, 127.05)}, {("bs", 2): (60, 60, "", 37.6, 127.1)}
        self.row = {**self.find(start=1), "_cost": (graph.TIE_PENALTY, 1.0)}

    def retime(self, rows, results):
        return graph._with_bus_live(rows, {"A1": {"1": [T0 + 300]}}, WHEN, self.start, self.goal, (37.6, 127.1), {}, lambda jobs, seconds: results)

    def test_unfinished_searches_keep_the_timetable(self):
        self.assertEqual(self.retime([self.row], [None]), [self.row])

    def test_a_way_with_no_bus_left_goes(self):
        other = {**self.row, "legs": [{**self.row["legs"][1], "to": "딴 곳"}]}
        self.assertEqual(self.retime([self.row, other], [None, other]), [other])

    def test_a_late_bus_is_not_swapped_for_the_timetable_at_the_next_stop(self):
        # 1번이 정류장 1 에 5분 늦게 온다. 다음 정류장 3 은 묻지 않아 시간표로는 제때 오는 같은 버스가 보인다
        self.connect([("1", [1, 3, 2], [0, 300, 600], [120, 1800])])
        row = {**self.find(start=1), "_cost": (graph.TIE_PENALTY, 1.0)}
        start = {**self.start, ("bs", 3): (120, 120, "", 37.57, 127.07)}
        rows = graph._with_bus_live([row], {"A1": {"1": [T0 + 420]}}, WHEN, start, self.goal, (37.6, 127.1), {},
                                    lambda jobs, seconds: [graph._search_job(job) for job in jobs])
        self.assertEqual([(leg["from"], leg["realtime"]) for leg in rows[0]["legs"] if leg["type"] == "bus"], [("갈아타는곳", True)])

    def test_a_late_bus_gives_way_to_another_line_between_the_same_stops(self):
        # 1번을 골랐는데 실시간으로 보니 20분 뒤에 온다. 같은 정류장에서 같은 곳에 가는 2번이 먼저 온다(3번은 내릴 곳에 안 간다)
        self.connect([("1", [1, 2], [0, 600], [120, 1800]), ("2", [1, 3, 2], [0, 300, 600], [300]), ("3", [1, 3], [0, 300], [180])])
        row = {**self.find(start=1), "_cost": (graph.TIE_PENALTY, 1.0)}
        self.assertEqual(self.buses(row), [("1", 120, False)])
        seen = []

        def run(jobs, seconds):
            seen.extend(jobs)
            return [graph._search_job(job) for job in jobs]
        rows = graph._with_bus_live([row], {"A1": {"1": [T0 + 1200]}}, WHEN, self.start, self.goal, (37.6, 127.1), {}, run)
        self.assertEqual([self.buses(r) for r in rows], [[("2", 300, False)]])
        self.assertEqual(seen[0][-1], frozenset({("bus", 0, 1), ("bus", 1, 1)}))


class GyeonggiTest(LiveNetwork):
    """경기 노선(패턴 0)의 자리: 경기 정류소 · 서울 정류장 · 인천 정류소 · 못 맞춘 자리."""
    IDS = {"bus": "짝", "patterns": {"0": ["204000079", [["206000683", 74], ["100000001", 75], ["165000001", 76], None]]}}

    def setUp(self):
        self.connect([("380", [1, 3, 0, 2], [0, 300, 450, 600], [120, 1200])])
        self.use_ids(graph.gyeonggi_runs(self.IDS, "짝"))

    def use_ids(self, runs, twice=()):
        for name, value in (("SEOUL", {}), ("GBIS", runs), ("GBIS_TWICE", set(twice)), ("SEOUL_ARS", {"100000001": "01001", "206000683": "47001"})):
            active = patch.object(graph, name, value)
            active.start()
            self.addCleanup(active.stop)

    def test_each_stop_is_asked_where_it_is_known_to_answer(self):
        self.assertEqual([graph._bus_live_key(0, k) for k in range(4)],
                         [("g206000683", "204000079:74"), ("01001", "204000079"), None, None])

    def test_a_seoul_stop_served_twice_has_no_live_time_but_a_gyeonggi_one_is_told_apart_by_its_order(self):
        ids = {"bus": "짝", "patterns": {"0": ["1", [["100000001", 1], ["206000683", 2], ["206000683", 9], ["100000001", 10]]]}}
        self.use_ids(graph.gyeonggi_runs(ids, "짝"), twice={("1", "100000001")})
        self.assertEqual([graph._bus_live_key(0, k) for k in range(4)], [None, ("g206000683", "1:2"), ("g206000683", "1:9"), None])

    def test_ids_made_for_another_bus_file_are_not_used(self):
        self.assertEqual(graph.gyeonggi_runs(self.IDS, "다른 bus.json"), {})
        self.assertEqual(graph.gyeonggi_runs(None, "짝"), {})

    def test_the_gyeonggi_arrival_moves_the_boarding(self):
        live = {"g206000683": {"204000079:74": [T0 + 400]}}
        self.assertEqual(self.buses(self.find(live, start=1)), [("380", 400, True)])
        self.assertEqual(self.buses(self.find({"g206000683": {"204000079:9": [T0 + 400]}}, start=1)), [("380", 120, False)], "다른 순번의 버스는 쓰지 않는다")


class PlannerTest(unittest.TestCase):
    class Arrivals:
        def coming(self, stops):
            return {}

    def handed(self, when, arrivals):
        calls = []
        planner = journey.JourneyPlanner(JourneyConfig(workers=0), arrivals=arrivals)

        class Graph:
            @staticmethod
            def plan(*args):
                calls.append(args[-1])
                return {}

            @staticmethod
            def plan_via(*args):
                calls.append(args[-1])
                return {}
        with patch.object(planner, "_graph", lambda: Graph):
            planner.plan((0, 0), (0, 0), when)
            planner.plan((0, 0), (0, 0), when, (0, 0))
        return calls

    def test_only_a_search_leaving_now_asks_the_stops(self):
        now, arrivals = datetime.now(KST), self.Arrivals()
        self.assertEqual(self.handed(now, arrivals), [arrivals.coming] * 2)
        self.assertEqual(self.handed(now + timedelta(minutes=30), arrivals), [None, None])
        self.assertEqual(self.handed(now - timedelta(minutes=30), arrivals), [None, None])
        self.assertEqual(self.handed(now, None), [None, None])


if __name__ == "__main__":
    unittest.main()
