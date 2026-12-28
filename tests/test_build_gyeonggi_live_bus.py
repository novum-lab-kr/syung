"""지도의 경기 실시간 버스 노선 자료(pipeline/build_gyeonggi_live_bus.py) — 만드는 규칙은 작은 가짜 자료로, 담긴 자료는 모양만."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
import build_gyeonggi_live_bus as live  # noqa: E402

NAMES = {"1": "가", "2": "나IC(미정차)", "3": "다"}


def route(rid, name="1", kind="13", up=("05:00", "23:00"), down=("", "")):
    return {"ROUTE_ID": rid, "ROUTE_NM": name, "ROUTE_TP": kind, "ST_STA_NM": "가", "ED_STA_NM": "다", "REGION_NAME": "성남",
            "UP_FIRST_TIME": up[0], "UP_LAST_TIME": up[1], "DOWN_FIRST_TIME": down[0], "DOWN_LAST_TIME": down[1]}


def world(routes, orders=(1, 2, 3)):
    line = [(1, "1", 0, 127.1, 37.40), (2, "", 500, 127.11, 37.40), (3, "2", 900, 127.11, 37.41), (4, "3", 9000, 127.11, 37.49)]
    tables = {"route": routes, "station": [{"STATION_ID": sid, "STATION_NM": name} for sid, name in NAMES.items()],
              "routestation": [{"ROUTE_ID": r["ROUTE_ID"], "STATION_ID": sid, "STA_ORDER": str(n)} for r in routes for n, sid in zip(orders, NAMES)]}
    return tables, {r["ROUTE_ID"]: line for r in routes}


def points(flat):
    lng = lat = 0
    out = []
    for k in range(0, len(flat), 2):
        lng, lat = lng + flat[k], lat + flat[k + 1]
        out.append([lng / 1e5, lat / 1e5])
    return out


class Rules(unittest.TestCase):
    def test_route_file(self):
        index, files, skipped = live.build("20261228", *world([route("222000233", kind="11")]))
        self.assertEqual(index["routes"], [{"id": "g222000233", "name": "1", "type": "express", "region": "성남", "start": "가", "end": "다"}])
        self.assertFalse(skipped)
        path = points(files[0]["path"])
        self.assertEqual(path, [[127.1, 37.4], [127.11, 37.4], [127.11, 37.41], [127.11, 37.49]])
        # 지나는 지점도 순번(2)을 차지한 채 표시만 붙는다
        self.assertEqual(files[0]["stops"], [[0, "1", "가"], [2, "2", "나IC(미정차)", 1], [3, "3", "다"]])
        self.assertEqual(files[0]["bbox"], [127.1, 37.4, 127.11, 37.49])

    def test_cells_cover_long_gaps(self):
        index, _, _ = live.build("20261228", *world([route("222000233")]))
        lat, lng = index["cell"]
        self.assertEqual({f"{int(y / lat)}_{int(127.11 / lng)}" for y in (37.41, 37.43, 37.45, 37.47, 37.485)} - set(index["cells"]), set())

    def test_left_out_and_broken_order(self):
        _, files, skipped = live.build("20261228", *world([route("1", "7(통학)")]))
        self.assertEqual((files, dict(skipped)), ([], {"통학": 1}))
        for orders in ((1, 2, 4), (2, 3, 4), (3, 2, 1)):
            _, files, skipped = live.build("20261228", *world([route("1")], orders))
            self.assertEqual((files, dict(skipped)), ([], {"정류장 차례 어긋남": 1}), orders)

    def test_all_night(self):
        for up, down, want in [(("05:00", "23:00"), ("", ""), False), (("05:00", "01:59"), ("", ""), False), (("05:30", "02:00"), ("", ""), True),
                               (("23:00", "05:00"), ("", ""), True), (("04:00", "23:00"), ("", ""), False), (("03:50", "22:00"), ("", ""), True),
                               (("05:00", "23:00"), ("00:10", "03:50"), True)]:
            self.assertEqual(live.all_night(route("1", up=up, down=down)), want, (up, down))

    def test_write_drops_old_routes(self):
        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder) / "gyeonggi"
            for rid in ("1", "2"):
                index, files, _ = live.build("20261228", *world([route(rid)]))
                live.write(index, files, out)
            self.assertEqual(sorted(p.name for p in out.iterdir()), ["g2.json", "index.json"])


class Data(unittest.TestCase):
    def test_index_matches_files(self):
        folder = ROOT / "data/bus/gyeonggi"
        index = json.loads((folder / "index.json").read_text(encoding="utf-8"))
        ids = [row["id"] for row in index["routes"]]
        self.assertEqual(sorted(ids + ["index"]), sorted(p.stem for p in folder.iterdir()))
        self.assertTrue(all(0 <= n < len(ids) for numbers in index["cells"].values() for n in numbers))
        for rid in ids:
            made = json.loads((folder / f"{rid}.json").read_text(encoding="utf-8"))
            marks = [stop[0] for stop in made["stops"]]
            self.assertRegex(rid, r"^g\d{9}$")
            self.assertEqual((made["id"], marks), (rid, sorted(marks)))
            self.assertEqual((marks[0], marks[-1]), (0, len(made["path"]) // 2 - 1), rid)
            self.assertTrue(124 < made["bbox"][0] < made["bbox"][2] < 132 and 33 < made["bbox"][1] < made["bbox"][3] < 40, rid)


if __name__ == "__main__":
    unittest.main()
