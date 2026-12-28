"""길찾기 — 같은 검색은 서버가 바쁘든 아니든 같은 답(2026-12-28): 탐색 하한(_least_seconds)이 답을 바꾸지 않고, _gather 는 탐색이 끝나는 차례를 타지 않는다."""
import random
import unittest
from datetime import datetime
from unittest.mock import patch

from server.clock import KST
from server.services import journey_graph as graph

WHEN = datetime(2026, 12, 29, 10, 9, tzinfo=KST)
TEN = 10 * 3600
BUS = frozenset({"bus"})


def pattern(route: int, stops: list[int], times: list[int], runs: list[tuple[int, float]]):
    runs = sorted(runs)
    return {"r": route, "s": stops, "t": times, "d": runs, "starts": [start for start, _scale in runs]}


class FastestScalesTest(unittest.TestCase):
    def fastest(self, runs, hour=10):
        return graph.fastest_scales([pattern(0, [0, 1], [0, 600], runs)], hour)[0]

    def test_a_fast_dawn_bus_does_not_loosen_the_day(self):
        self.assertEqual(self.fastest([(5 * 3600, 0.5), (TEN + 600, 0.9), (TEN + 1200, 1.1)]), 0.9)

    def test_the_next_bus_after_the_window_counts(self):
        """실시간 버스는 다음 차의 배율로 달린다 — 그 차가 창 밖이어도 하한이 실제보다 크면 안 된다."""
        self.assertEqual(self.fastest([(TEN, 1.0), (20 * 3600, 0.7), (22 * 3600, 0.4)]), 0.7)

    def test_yesterdays_bus_still_running_after_midnight_counts(self):
        self.assertEqual(self.fastest([(12 * 3600, 1.0), (86400 + 600, 0.6)], hour=0), 0.6)

    def test_no_bus_near_that_hour_uses_the_whole_day(self):
        self.assertEqual(self.fastest([(5 * 3600, 0.5), (6 * 3600, 0.8)]), 0.5)


class LeastSecondsTest(unittest.TestCase):
    """하한을 쓴 탐색(A*)과 쓰지 않은 탐색(다익스트라)의 도착이 같다 — 하한이 실제보다 크면 더 빠른 길을 놓친다."""

    def network(self, seed: int):
        rand = random.Random(seed)
        count = 14
        pats = []
        for route in range(12):
            stops = rand.sample(range(count), rand.randint(3, 7))
            times = [0]
            for _ in stops[1:]:
                times.append(times[-1] + rand.randint(60, 700))
            pats.append(pattern(route, stops, times, [(TEN + rand.randint(-1800, 7200), rand.choice([0.6, 0.8, 1.0, 1.3])) for _ in range(10)]))
        at: dict[int, list[tuple[int, int]]] = {}
        for pi, pat in enumerate(pats):
            for k, stop in enumerate(pat["s"][:-1]):
                at.setdefault(stop, []).append((pi, k))
        walks: list[list[tuple[int, float]]] = [[] for _ in range(count)]
        for _ in range(5):
            a, b = rand.sample(range(count), 2)
            metres = rand.randint(80, 400)
            walks[a].append((b, metres))
            walks[b].append((a, metres))
        values = {"BSTOPS": [[f"정류장{i}", 37.5, 127.0] for i in range(count)], "BROUTES": [[str(i), "branch"] for i in range(12)], "BPATS": pats, "BUS_AT": at,
                  "BUS_WALK": walks, "BUS_STATION": {}, "STATION_BUS": {}, "_back_kept": {}, "_least_kept": {}, "_alights": lambda pi, j: True,
                  "_bus_path": lambda pi, k, j: [], "_bus_shaped": lambda pi: False, "_seoul_ids": lambda pi, k, j: {}, "_bus_live_key": lambda pi, k: (str(pi), str(k))}
        return patch.multiple(graph, **values)

    def test_same_arrival_with_and_without_the_bound(self):
        reached = 0
        for seed in range(150):
            with self.subTest(seed=seed), self.network(seed):
                start, goal = {("bs", 0): (60, 60, "", 37.5, 127.0)}, {("bs", 1): (90, 90, "", 37.5, 127.0), ("bs", 2): (600, 700, "", 37.5, 127.0)}
                late = {str(pi): {str(k): [WHEN.timestamp() + 700 + 60 * pi]} for pi in range(0, 12, 3) for k in range(6)}   # 셋에 하나는 실시간 도착
                for arrivals in (None, late):
                    plain = graph._search(WHEN, start, goal, {}, graph.TIE_PENALTY, modes=BUS, arrivals=arrivals)
                    bound = graph._search(WHEN, start, goal, {}, graph.TIE_PENALTY, modes=BUS, arrivals=arrivals, toward=(37.5, 127.0))
                    self.assertEqual(plain is None, bound is None)
                    if plain and bound:
                        reached += 1
                        cost = [row["arrive"] + graph.TIE_PENALTY * graph._transfers(row) for row in (plain, bound)]
                        self.assertAlmostEqual(cost[0], cost[1], places=3)
        self.assertGreater(reached, 100)   # 빈 자료로 지나가지 않게


class ShuffledStream:
    """맡긴 탐색을 아무 차례로나 끝내는 통로. 답은 탐색 내용으로만 정해진다."""

    def __init__(self, seed: int):
        self.rand, self.waiting, self.jobs = random.Random(seed), {}, []

    def submit(self, job, stop_at):
        self.jobs.append((job[6], job[5], job[4], job[9], job[7]))
        self.waiting[len(self.jobs)] = job
        return len(self.jobs)

    def next(self, timeout):
        if not self.waiting:
            return None
        number = self.rand.choice(sorted(self.waiting))
        job = self.waiting.pop(number)
        dice = random.Random(repr((sorted(job[6]), sorted(job[5]), job[4], job[9])))
        if dice.random() < 0.15:
            return number, None
        legs = [{"type": "bus", "route": name, "from": "가", "to": "나", "_ban": [("bus", name, 0), ("bus", name)]}
                for name in dice.sample("abcdefghij", 2)]
        return number, {"legs": legs, "arrive": WHEN.timestamp() + dice.randint(1800, 7200)}

    def close(self):
        pass


class SameGatherTest(unittest.TestCase):
    def test_the_order_searches_finish_in_changes_nothing(self):
        seen = set()
        for seed in range(40):
            stream = ShuffledStream(seed)
            asked: list[int] = []
            with patch.object(graph, "BUS", True):
                found, searches = graph._gather(WHEN, {}, {}, (37.5, 127.0), {}, stream, 3, 60.0, on_found=lambda rows, asked=asked: asked.append(len(rows)))
            self.assertGreater(searches, 7)
            seen.add((repr([(sorted(modes), sorted(banned), *rest) for modes, banned, *rest in stream.jobs]),
                      repr([(graph._signature(row), row["arrive"], row["_cost"]) for row in found]), tuple(asked)))
        self.assertEqual(len(seen), 1)


if __name__ == "__main__":
    unittest.main()
