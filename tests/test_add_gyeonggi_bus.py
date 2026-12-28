"""경기 버스 노선 덧붙이기(pipeline/add_gyeonggi_bus.py) — 작은 가짜 자료로 규칙만 본다."""
import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
import add_gyeonggi_bus as gyeonggi  # noqa: E402
from build_bus_shapes import decode  # noqa: E402

LAT, STEP = 37.4, 0.0045   # 정류장은 남북으로 약 500 m 씩


def route(rid, name, kind="13", first="05:00", last="06:00", low="10", high="20"):
    return {"ROUTE_ID": rid, "ROUTE_NM": name, "ROUTE_TP": kind, "UP_FIRST_TIME": first, "UP_LAST_TIME": last,
            "PEEK_ALLOC": low, "NPEEK_ALLOC": high}


def station(n):
    return {"STATION_ID": str(n), "STATION_NM": f"정류장{n}", "X": "127.1", "Y": str(round(LAT + n * STEP, 6)), "REGION_NAME": "성남"}


def world(routes, calls, ktdb):
    """routes = 경기 노선, calls = {노선: [정류장 번호]}, ktdb = [(노선 id, 이름, [정류장 번호], [시간])]"""
    used = sorted({n for _, _, seq, _ in ktdb for n in seq})
    base = {"stops": [[f"정류장{n}", round(LAT + n * STEP, 6), 127.1] for n in used],
            "routes": [[name, "branch"] for _, name, _, _ in ktdb],
            "patterns": [{"r": r, "s": [used.index(n) for n in seq], "t": t, "d": [[18000, 1]]} for r, (_, _, seq, t) in enumerate(ktdb)]}
    tables = {"route": routes, "station": [station(n) for n in range(1, 30)],
              "routestation": [{"ROUTE_ID": rid, "STATION_ID": str(n), "STA_ORDER": str(k + 1)} for rid, seq in calls.items() for k, n in enumerate(seq)]}
    lines = {rid: [(k, str(n), k * 500, 127.1, LAT + n * STEP) for k, n in enumerate(seq)] for rid, seq in calls.items()}
    return base, [f"BS_TAGO_GGB{n}" for n in used], [rid for rid, _, _, _ in ktdb], tables, lines


KEEP = ("BR_TAGO_GGB1", "1", [1, 2, 3, 4, 5, 6], [0, 60, 120, 180, 240, 300])


class Rules(unittest.TestCase):
    def test_parse(self):
        self.assertEqual(gyeonggi.parse("A|B^1|가^2|^"), [{"A": "1", "B": "가"}, {"A": "2", "B": ""}])

    def test_left_out(self):
        for name, kind, why in [("성남똑버스01", "50", "똑버스 · 콜버스"), ("화성시광역콜버스", "11", "똑버스 · 콜버스"), ("M4455(예약)", "14", "예약"), ("P9601(출근)", "11", "예약"), ("동탄역8(퇴근)", "30", "출퇴근"),
                                ("7(통학)", "13", "통학"), ("8829", "53", "시외 · 공항"), ("87", "30", None), ("M5443", "14", None)]:
            self.assertEqual(gyeonggi.left_out(route("1", name, kind)), why, name)
        self.assertEqual(gyeonggi.left_out({**route("1", "H1"), "COMPANY_NM": "화성여객M-DRT"}), "똑버스 · 콜버스")

    def test_departures(self):
        self.assertEqual(gyeonggi.departures(route("1", "a")), [18000, 18900, 19800, 20700, 21600])   # (10+20)/2 = 15분마다
        self.assertEqual(gyeonggi.departures(route("1", "a", first="23:50", last="00:20"))[-1], 24 * 3600 + 20 * 60)
        for blank in ({"low": ""}, {"high": "0"}, {"first": ""}, {"last": ""}):   # 지어 넣지 않는다
            self.assertIsNone(gyeonggi.departures(route("1", "a", **blank)), blank)

    def test_likeness_joins_directions(self):
        self.assertEqual(gyeonggi.likeness(list("abcdef"), [list("def"), list("abc")]), 1)


class Add(unittest.TestCase):
    def test_keeps_numbers_and_adds_missing_route_at_the_end(self):
        base, sids, rids, tables, lines = world([route("1", "1"), route("2", "87")], {"1": KEEP[2], "2": [2, 3, 4, 9]}, [KEEP])
        first = dict(base["patterns"][0])
        shapes, report = gyeonggi.add(base, sids, rids, tables, lines)
        self.assertEqual(base["patterns"][0], first)
        self.assertEqual([row[0] for row in base["stops"]], [*(f"정류장{n}" for n in range(1, 7)), "정류장9"])
        new = base["patterns"][1]
        self.assertEqual((base["routes"][new["r"]][0], new["s"]), ("87", [1, 2, 3, 6]))
        self.assertEqual(new["t"][:3], [0, 60, 120])   # 같은 구간을 지나는 KTDB 노선의 시간
        self.assertGreater(new["t"][3], 120)
        self.assertEqual((report["근거"]["바로"], report["근거"]["거리"]), (2, 1))
        line, marks = shapes[1]
        self.assertEqual(len(marks), 4)
        self.assertAlmostEqual(decode(line)[marks[-1]][1], LAT + 9 * STEP, places=5)
        self.assertEqual(len(base["walk"]), len(base["stops"]))

    def test_changed_route_empties_the_old_timetable_only(self):
        base, sids, rids, tables, lines = world([route("1", "1")], {"1": [1, 2, 3, 11, 12, 13]}, [KEEP])
        _, report = gyeonggi.add(base, sids, rids, tables, lines)
        self.assertEqual((base["patterns"][0]["s"], base["patterns"][0]["d"]), ([0, 1, 2, 3, 4, 5], []))
        self.assertEqual((len(base["patterns"]), report["운행 비운 옛 패턴"]), (2, 1))

    def test_changed_route_without_headway_keeps_the_old_one(self):
        base, sids, rids, tables, lines = world([route("1", "1", low="")], {"1": [1, 2, 3, 11, 12, 13]}, [KEEP])
        gyeonggi.add(base, sids, rids, tables, lines)
        self.assertEqual([p["d"] for p in base["patterns"]], [[[18000, 1]]])

    def test_seoul_route_with_the_same_name_is_not_doubled(self):
        base, sids, rids, tables, lines = world([route("1", "1"), route("7", "343")], {"1": KEEP[2], "7": [11, 12, 13]},
                                                [KEEP, ("BR_TAGO_SEB9", "343", [11, 12, 13], [0, 60, 120])])
        gyeonggi.add(base, sids, rids, tables, lines)
        self.assertEqual(len(base["patterns"]), 2)

    def test_passing_point_is_road_shape_not_a_stop(self):
        base, sids, rids, tables, lines = world([route("1", "1"), route("2", "87")], {"1": KEEP[2], "2": [2, 3, 7, 9]}, [KEEP])
        next(row for row in tables["station"] if row["STATION_ID"] == "7")["STATION_NM"] = "어디IC(미정차)"
        shapes, _ = gyeonggi.add(base, sids, rids, tables, lines)
        self.assertEqual([base["stops"][s][0] for s in base["patterns"][1]["s"]], ["정류장2", "정류장3", "정류장9"])
        self.assertEqual(len(shapes[1][1]), 3)

    def test_one_absurd_lesson_does_not_slow_the_neighbourhood(self):
        pace = gyeonggi.Pace([])
        pace.learn([(500 + k, 60, LAT, 127.1, k) for k in range(400)] + [(520, 9000, LAT, 127.1, 99)])
        self.assertLess(pace.by_distance(520, LAT, 127.1), 70)

    def test_gbis_numbers_keep_the_original_order(self):
        base, sids, rids, tables, lines = world([route("1", "1"), route("2", "87")], {"1": KEEP[2], "2": [2, 7, 3, 9]}, [KEEP])
        next(row for row in tables["station"] if row["STATION_ID"] == "7")["STATION_NM"] = "어디IC(미정차)"
        _, report = gyeonggi.add(base, sids, rids, tables, lines)
        self.assertEqual(report["번호"][0], ["1", [[str(n), n] for n in range(1, 7)]])
        self.assertEqual(report["번호"][1], ["2", [["2", 1], ["3", 3], ["9", 4]]])

    def test_number_file_names_its_bus_json(self):
        with tempfile.TemporaryDirectory() as folder:
            bus, roads, ids = (Path(folder) / name for name in ("bus.json", "bus-shapes.json", "bus-gbis.json"))
            with patch.object(gyeonggi.build_bus_data, "OUT", bus), patch.object(gyeonggi, "SHAPES", roads), patch.object(gyeonggi, "IDS", ids):
                gyeonggi.write({"stops": [["모란역", 37.4, 127.1]]}, {}, {3: ["1", [["2", 1], None]]})
            self.assertEqual(json.loads(ids.read_text(encoding="utf-8")),
                             {"bus": hashlib.sha256(bus.read_bytes()).hexdigest(), "patterns": {"3": ["1", [["2", 1], None]]}})

    def test_gbis_number_is_empty_when_the_place_is_unclear(self):
        run = [gyeonggi.STOP_ID + c for c in "abx"]
        self.assertEqual(gyeonggi.spots(run, list(enumerate("abcb", 1))), [["a", 1], ["b", 2], None])
        self.assertEqual(gyeonggi.spots([gyeonggi.STOP_ID + "b"], list(enumerate("abcb", 1))), [None])

    def test_absurd_ktdb_time_is_not_evidence(self):
        slow = ("BR_TAGO_GGB3", "3", [20, 21], [0, 9000])   # 500 m 에 두 시간 반
        ok = ("BR_TAGO_GGB1", "1", [1, 2, 3, 4, 5, 6], [0, 60, 120, 180, 240, 300])
        base, sids, rids, tables, lines = world([route("1", "1"), route("2", "87")], {"1": KEEP[2], "2": [20, 21]}, [ok, slow])
        _, report = gyeonggi.add(base, sids, rids, tables, lines)
        self.assertLess(base["patterns"][-1]["t"][-1], 200)
        self.assertEqual(report["근거"]["거리"], 1)


if __name__ == "__main__":
    unittest.main()
