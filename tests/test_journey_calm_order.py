"""길찾기 결과 고르기(2026-12-28 천중로 → 금토로): 도착이 비슷하면 환승 · 걷기 적은 길을 위로, 나을 것 없는 길은 빼고,
버스로 갈아탈 땐 여유를 두고, 환승 적은 길은 갈아탄 버스를 놓쳐도 나온다. 버스 자료는 git 에 없어 작은 가짜 자료로 돌린다."""

import unittest
from datetime import datetime
from unittest.mock import patch

from server.clock import KST
from server.services import journey_graph as graph

WHEN = datetime(2026, 12, 28, 10, 0, tzinfo=KST)
T0 = WHEN.timestamp()
TEN = 10 * 3600
BOTH = frozenset({"subway", "bus"})


def way(arrive_min: float, rides: int, walk_sec: int = 300, metres: int = 300, kind: str = "bus") -> dict[str, object]:
    """가짜 탐색 결과: 걷기 하나 + 탈것 rides 개."""
    legs: list[dict[str, object]] = [{"type": "walk", "seconds": walk_sec, "metres": metres}]
    legs += [{"type": kind, "route": f"{arrive_min}-{i}", "from": "가", "to": "나"} for i in range(rides)]
    return {"legs": legs, "leave": T0, "arrive": T0 + arrive_min * 60}


def shown(arrive_min: float, transfers: int, walk_sec: int = 300, kind: str = "mixed") -> dict[str, object]:
    return {"kind": kind, "transfers": transfers, "_arrive": T0 + arrive_min * 60, "legs": [{"type": "walk", "seconds": walk_sec}]}


class UndominatedTest(unittest.TestCase):
    def test_a_way_no_better_in_anything_goes(self):
        best, later, more_changes = way(66, 2), way(70, 2), way(66, 4)
        self.assertEqual(graph._undominated([best, later, more_changes]), [best])

    def test_one_better_thing_is_enough(self):
        ways = [way(66, 4), way(86, 2), way(90, 4, walk_sec=60, metres=60)]
        self.assertEqual(graph._undominated(ways), ways)

    def test_a_difference_too_small_to_see_does_not_count(self):
        best, almost = way(66, 2, walk_sec=300, metres=300), way(76, 2, walk_sec=295, metres=295)
        self.assertEqual(graph._undominated([best, almost]), [best])

    def test_the_same_on_every_count_both_stay(self):
        ways = [way(66, 2), way(66, 2)]
        self.assertEqual(len(graph._undominated(ways)), 2)

    def test_subway_only_way_is_not_dropped_for_a_bus_way(self):
        ways = [way(40, 1), way(60, 3, kind="ride")]
        self.assertEqual(graph._undominated(ways), ways)


class CalmFirstTest(unittest.TestCase):
    def test_fewer_changes_lead_when_arrivals_are_close(self):
        hard, easy = shown(66, 3), shown(70, 1)
        self.assertEqual(graph._calm_first([hard, easy]), [easy, hard])

    def test_less_walking_leads_when_changes_are_equal(self):
        far, near = shown(66, 1, walk_sec=900), shown(68, 1, walk_sec=200)
        self.assertEqual(graph._calm_first([far, near]), [near, far])

    def test_a_much_later_way_does_not_jump_ahead(self):
        hard, late = shown(66, 3), shown(77, 0)
        self.assertEqual(graph._calm_first([hard, late]), [hard, late])

    def test_walking_all_the_way_keeps_its_place(self):
        hard, foot, easy = shown(20, 2), shown(22, 0, kind="walk"), shown(25, 0)
        self.assertEqual(graph._calm_first([hard, foot, easy]), [easy, foot, hard])
        self.assertEqual(graph._calm_first([foot]), [foot])


class BusNetwork(unittest.TestCase):
    """정류장 넷(집 앞 0 · 갈아타는 곳 1 · 목적지 앞 2 · 중간 3)과 분 단위 시간표."""

    def use(self, patterns: list[tuple[str, list[int], list[int], list[int]]]) -> None:
        """patterns: (노선, 정류장들, 자리마다 걸리는 초, 첫 정류장을 떠나는 때들 — 10시부터 초)."""
        stops = [("집앞", 37.50, 127.00), ("갈아타는곳", 37.55, 127.05), ("목적지앞", 37.60, 127.10), ("중간", 37.57, 127.07)]
        routes = [(name, "branch") for name, *_ in patterns]
        pats = [{"r": i, "s": s, "t": t, "starts": [TEN + d for d in deps], "d": [(TEN + d, 1.0) for d in deps]}
                for i, (_name, s, t, deps) in enumerate(patterns)]
        at: dict[int, list[tuple[int, int]]] = {}
        for pi, p in enumerate(pats):
            for k, stop in enumerate(p["s"][:-1]):
                at.setdefault(stop, []).append((pi, k))
        for name, value in (("BSTOPS", stops), ("BROUTES", routes), ("BPATS", pats), ("BUS_AT", at), ("BUS_WALK", [[] for _ in stops]),
                            ("_back_kept", {}), ("_least_kept", {}), ("BUS_STATION", {}), ("STATION_BUS", {}),
                            ("_alights", lambda pi, j: True), ("_bus_path", lambda pi, k, j: []),
                            ("_bus_shaped", lambda pi: False), ("_seoul_ids", lambda pi, k, j: {})):
            active = patch.object(graph, name, value)
            active.start()
            self.addCleanup(active.stop)

    def search(self, penalty: int = graph.TIE_PENALTY, margin: float = 0.0, start: int = 0):
        return graph._search(WHEN, {("bs", start): (0, 0, "", 37.5, 127.0)}, {("bs", 2): (60, 60, "", 37.6, 127.1)}, {}, penalty,
                             modes=BOTH, start_margin=margin)

    @staticmethod
    def rides(row) -> list[str]:
        return [leg["route"] for leg in row["legs"] if leg["type"] == "bus"]


class BusMarginTest(BusNetwork):
    def test_changing_to_a_bus_leaves_a_margin(self):
        # 1번이 10:10 에 닿는다. 2번은 20초 뒤 차와 10분 뒤 차 — 20초 환승은 고르지 않는다
        self.use([("1", [0, 1], [0, 600], [0]), ("2", [1, 2], [0, 600], [620, 1200])])
        row = self.search()
        self.assertEqual(self.rides(row), ["1", "2"])
        self.assertEqual([leg["wait"] for leg in row["legs"] if leg["type"] == "bus"], [0, 600])

    def test_exactly_the_margin_is_enough(self):
        self.use([("1", [0, 1], [0, 600], [0]), ("2", [1, 2], [0, 600], [600 + graph.BUS_CHANGE_MARGIN, 1200])])
        self.assertEqual(self.search()["legs"][2]["wait"], graph.BUS_CHANGE_MARGIN)

    def test_first_bus_has_no_margin_unless_it_follows_a_ride(self):
        self.use([("2", [1, 2], [0, 600], [20, 900])])
        self.assertEqual(self.search(start=1)["legs"][1]["wait"], 20)
        self.assertEqual(self.search(start=1, margin=graph.BUS_CHANGE_MARGIN)["legs"][1]["wait"], 900)   # 경유지까지 타고 온 뒤


class FewTransfersTest(BusNetwork):
    def test_one_change_is_found_even_when_it_misses_the_bus(self):
        # 천중로 → 금토로 꼴: 두 번 갈아타면 231 을 잡고, 한 번이면 놓쳐 20분 뒤 231 — 벌점 8분으로는 안 나온다
        self.use([("빠른", [0, 3], [0, 200], [0]), ("이음", [3, 1], [0, 100], [300]), ("바로", [0, 1], [0, 1000], [0]),
                  ("231", [1, 2], [0, 1200], [700, 1900])])
        self.assertEqual(self.rides(self.search()), ["빠른", "이음", "231"])
        self.assertEqual(self.rides(self.search(graph.TRANSFER_PENALTY)), ["빠른", "이음", "231"])
        self.assertEqual(self.rides(self.search(graph.FEW_TRANSFERS_PENALTY)), ["바로", "231"])

    def test_gather_asks_for_it_before_barring_lines(self):
        asked: list[tuple[int, int]] = []

        def run_batch(jobs, seconds):
            asked.extend((job[4], len(job[5])) for job in jobs)
            return [None for _ in jobs]
        with patch.object(graph, "BUS", True):
            graph._gather(WHEN, {}, {}, (37.6, 127.1), {}, graph._BatchStream(run_batch), 2, 60.0)
        self.assertIn((graph.FEW_TRANSFERS_PENALTY, 0), asked[:4])


if __name__ == "__main__":
    unittest.main()
