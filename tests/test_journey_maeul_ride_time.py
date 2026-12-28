"""길찾기 — 서울 마을버스의 타는 시간은 공개 운행 통계의 실제 값(data/bus-maeul-time.json · maeul_runs)으로, 다른 버스는 그대로."""
import copy
import json
import re
import unittest

from server.services import journey_graph as graph
from server.store import journey_data

TEN = 10 * 3600
UNSURE = {"마포13", "동작05-1", "관악02", "노원13", "동대문01", "동작19", "성동12", "성북22"}   # 근거가 약해 시간표 그대로 두는 노선
STOP = ("100000001", "01001")
HOURS = [[1.0] * 24, [0.9] * 24, [0.8] * 24]
MAEUL = {"hours": HOURS, "routes": {"종로09": [{"t": [0, 100, 200], "real": [0, 160, 400]}]}}
PACE = {"in": [1.1, 40], "out": [1.0, 30], "hours": [[1.2] * 24] * 3}


def pattern(route, times):
    return {"r": route, "s": list(range(len(times))), "t": times, "d": [[TEN, 1.3]], "starts": [TEN]}


class MaeulRunsTest(unittest.TestCase):
    def test_a_maeul_bus_rides_the_measured_time_of_that_day(self):
        pat = pattern(0, [0, 100, 200])
        graph.maeul_runs([pat], [["종로09", "maeul"]], {}, MAEUL)
        self.assertEqual(graph._bus_next(pat, 2, TEN, 0), (TEN, 1.0, TEN + 400))   # 시간표의 배율(1.3)은 안 쓴다
        self.assertEqual(graph._bus_next(pat, 2, TEN, 2), (TEN, 0.8, TEN + 320))

    def test_other_buses_keep_their_time(self):
        """이름이 다른 마을버스(인천 중구N · 경기) · 이름만 같은 다른 종류 · 시간표가 바뀐 노선."""
        routes = [["중구5-1", "maeul"], ["종로09", "branch"], ["종로09", "maeul"]]
        pats = [pattern(0, [0, 100, 200]), pattern(1, [0, 100, 200]), pattern(2, [0, 100, 210])]
        before = copy.deepcopy(pats)
        graph.maeul_runs(pats, routes, {}, MAEUL)
        self.assertEqual(pats, before)

    def test_a_route_with_its_own_records_is_not_corrected_twice(self):
        pat, seoul = pattern(0, [0, 100, 200]), {0: ("r", [STOP] * 3)}
        graph.pace_runs([pat], seoul, PACE)
        once = copy.deepcopy(pat)
        graph.maeul_runs([pat], [["종로09", "maeul"]], seoul, MAEUL)
        self.assertEqual(pat, once)

    def test_no_file_keeps_the_timetable(self):
        pat = pattern(0, [0, 100, 200])
        graph.maeul_runs([pat], [["종로09", "maeul"]], {}, None)
        self.assertEqual(graph._bus_next(pat, 2, TEN), (TEN, 1.3, TEN + 260))

    def test_the_file_in_the_repo(self):
        text = journey_data.BUS_MAEUL_TIME.read_text(encoding="utf-8")
        pace = json.loads(text)
        self.assertEqual(set(pace), {"source", "days", "hours", "routes"})
        self.assertEqual([len(day) for day in pace["hours"]], [24, 24, 24])
        self.assertTrue(all(0.5 < value < graph.SLOWEST_BUS for day in pace["hours"] for value in day))
        self.assertEqual(len(pace["routes"]), 239)
        self.assertFalse(UNSURE & set(pace["routes"]))
        self.assertFalse([name for name in pace["routes"] if name.startswith("중구")])   # 인천 영종도
        self.assertIsNone(re.search(r"[가-힣]{2}\d{2}[가-힣]\d{4}", text))   # 차량번호
        for runs in pace["routes"].values():
            for run in runs:
                self.assertEqual(set(run), {"t", "real"})
                self.assertEqual((len(run["real"]), run["real"][0]), (len(run["t"]), 0))
                self.assertTrue(all(a < b for a, b in zip(run["real"], run["real"][1:])))

    @unittest.skipUnless(graph.BUS, "data/bus.json 없음")
    def test_only_seoul_maeul_buses_change_in_the_real_data(self):
        """탐색 자료의 원래 시간표와 견줘 바뀐 패턴은 기록 있는 서울 버스(pace_runs)와 서울 마을버스뿐이고, 서로 겹치지 않는다."""
        names = set(json.loads(journey_data.BUS_MAEUL_TIME.read_text(encoding="utf-8"))["routes"])
        raw = json.loads(journey_data.BUS.read_text(encoding="utf-8"))["patterns"]
        paced = {pi for pi, pat in enumerate(graph.BPATS) if "hours" in pat}
        maeul = {pi for pi in paced if graph.BROUTES[graph.BPATS[pi]["r"]][0] in names}
        self.assertEqual(paced - maeul, set(graph.SEOUL))
        self.assertFalse(maeul & set(graph.SEOUL))
        self.assertEqual({graph.BROUTES[graph.BPATS[pi]["r"]][0] for pi in maeul}, names)   # 239개 노선 모두에 들어간다
        for pi, pat in enumerate(graph.BPATS):
            if pi not in paced:
                self.assertEqual(pat["t"], raw[pi]["t"])

    @unittest.skipUnless(graph.BUS, "data/bus.json 없음")
    def test_routes_with_weak_evidence_keep_the_timetable(self):
        raw = json.loads(journey_data.BUS.read_text(encoding="utf-8"))["patterns"]
        kept = [pi for pi, pat in enumerate(graph.BPATS) if graph.BROUTES[pat["r"]][1] == "maeul" and graph.BROUTES[pat["r"]][0] in UNSURE]
        self.assertEqual({graph.BROUTES[graph.BPATS[pi]["r"]][0] for pi in kept}, UNSURE)
        for pi in kept:
            self.assertEqual((graph.BPATS[pi]["t"], graph.BPATS[pi]["d"]), (raw[pi]["t"], raw[pi]["d"]))
            self.assertNotIn("hours", graph.BPATS[pi])


if __name__ == "__main__":
    unittest.main()
