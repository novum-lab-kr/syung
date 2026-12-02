"""출발 · 도착 역의 출구는 그 노선 승강장에서 출구까지 역 안 거리도 더해 고른다(2026-11-30 아테나 결정 A).

재현 건: 종로5가 → 1호선 → 종로3가 → 인사동 미림아트갤러리(운영 /api/route 2026-11-30).
종로3가는 1 · 3 · 5호선이 한 역이라 출구 16개가 다 이 역에 붙고, 출구는 땅 위 걷기만으로 골라졌다 —
5번(5호선 쪽 · 땅 위 211초)이 1번(1호선 쪽 · 421초)을 이겨 1호선 승강장에서 약 363 m 떨어진 5번으로 나갔다.
땅 위 초는 운영 /api/route?walk=1 로 잰 값(출구 → 갤러리).
"""

import unittest
from datetime import datetime
from unittest.mock import patch

from server.clock import KST
from server.services import journey_graph as graph

WHEN = datetime(2026, 11, 30, 10, 0, tzinfo=KST)
JONGNO3 = next(sid for sid, s in graph.STATIONS.items() if s["name"] == "종로3가")
JONGNO5 = next(sid for sid, s in graph.STATIONS.items() if s["name"] == "종로5가")
GALLERY = (37.571843925949, 126.986676575953)   # 미림아트갤러리(운영 /api/place)
ORIGIN = (37.570926, 127.001849)                # 종로5가역 근처
STREET = {"1": 421, "2": 607, "2-1": 468, "3": 363, "4": 254, "5": 211, "6": 357, "7": 407, "8": 393,
          "9": 499, "10": 505, "11": 520, "12": 517, "13": 501, "14": 488, "15": 421}
EXIT_AT = {(lat, lng): ref for lat, lng, ref in graph._points(JONGNO3)}


def _straight(a, b):
    return graph._meters(a, b) * 1.3


class _Osrm:
    """OSRM 흉내: 종로3가 출구 ↔ 갤러리는 운영 값, 나머지는 직선 × 1.3 을 1.2 m/s 로."""
    def cell(self, here, there):
        ref = EXIT_AT.get(there) if graph._meters(here, GALLERY) < 1 else None
        if ref is not None:
            return STREET[ref], STREET[ref] * 1.39
        metres = _straight(here, there)
        return metres / 1.2, metres

    def nearest(self, p, number):   # 길 후보 비교(_snaps)는 안 본다 — 못 부른 것처럼(그때는 끝점을 그대로 넘긴다)
        raise OSError("가짜 OSRM: nearest 없음")

    def table(self, coords, query):
        pts = [tuple(map(float, c.split(",")))[::-1] for c in coords]
        cells = [self.cell(pts[0], p) for p in pts[1:]]
        dur, dist = [c[0] for c in cells], [c[1] for c in cells]
        if query.startswith("sources=0"):
            return {"durations": [dur], "distances": [dist]}
        return {"durations": [[d] for d in dur], "distances": [[m] for m in dist]}

    def route(self, a, b):
        metres = _straight(a, b)
        return {"geometry": {"coordinates": [[a[1], a[0]], [b[1], b[0]]]}, "duration": metres / 1.2, "distance": metres}


def _run(jobs, seconds):
    return [graph._search(*job) for job in jobs]


def _inside(line, sid, ref):
    lat, lng, _ = next(p for p in graph._points(sid) if p[2] == ref)
    return graph._meters(graph.PLATFORM[(line, sid)], (lat, lng)) * graph.WALK_DETOUR / graph.WALK_SPEED


class JongnoSamgaTest(unittest.TestCase):
    def setUp(self):
        for active in (patch.object(graph, "OSRM", _Osrm()), patch.object(graph, "BUS", False)):
            active.start()
            self.addCleanup(active.stop)

    def line1_plan(self):
        plans = graph.plan(ORIGIN, GALLERY, WHEN, {}, _run, 2)["plans"]
        return next(p for p in plans if [(l["line"], l["to"]) for l in p["legs"] if l["type"] == "ride"] == [("1호선", "종로3가")])

    def test_data_has_line_platforms(self):
        self.assertIn(("1호선", JONGNO3), graph.PLATFORM)
        self.assertLess(_inside("1호선", JONGNO3, "1"), _inside("1호선", JONGNO3, "5"))

    def test_line_1_leaves_by_exit_1(self):
        last = self.line1_plan()["legs"][-1]
        self.assertEqual(last["exit"], "1")
        self.assertEqual(last["label"], "종로3가역 1번 출구에서 목적지까지")
        self.assertEqual(last["seconds"], STREET["1"] + round(_inside("1호선", JONGNO3, "1")))
        self.assertEqual(last["metres"], round(STREET["1"] * 1.39), "미터는 땅 위 그대로")

    def test_arrival_follows_the_new_walk(self):
        plan = self.line1_plan()
        ride = next(l for l in plan["legs"] if l["type"] == "ride")
        arrive = datetime.strptime(f"{WHEN:%Y-%m-%d} {ride['arrives']}", "%Y-%m-%d %H:%M")
        end = datetime.strptime(f"{WHEN:%Y-%m-%d} {plan['arrives']}", "%Y-%m-%d %H:%M")
        self.assertAlmostEqual((end - arrive).total_seconds(), plan["legs"][-1]["seconds"], delta=60)

    def test_first_walk_uses_the_boarding_line_platform(self):
        first = self.line1_plan()["legs"][0]
        sid = JONGNO5
        lat, lng, _ = next(p for p in graph._points(sid) if p[2] == first["exit"])
        street = _straight(ORIGIN, (lat, lng)) / 1.2
        self.assertEqual(first["seconds"], round(street) + round(_inside("1호선", sid, first["exit"])))


class NoPlatformTest(unittest.TestCase):
    def test_station_without_a_platform_point_keeps_access(self):
        walk = (100, 140, "1", 37.0, 127.0)
        ways = {("at", JONGNO3): [(100.0, walk)]}
        row = {"legs": [{"type": "ride", "line": "없는선", "stations": [JONGNO5, JONGNO3], "to": "종로3가"},
                        {"type": "walk", "seconds": 100 + graph.STATION_ACCESS, "metres": 140, "exit": "1", "from": "종로3가",
                         "point": (37.0, 127.0), "label": "종로3가역 1번 출구에서 목적지까지"}],
               "leave": 0.0, "arrive": 1000.0}
        graph._platform_exits([row], {}, ways, GALLERY, GALLERY, 0.0)
        self.assertEqual(row["legs"][-1]["seconds"], 100 + graph.STATION_ACCESS)
        self.assertEqual(row["arrive"], 1000.0)


if __name__ == "__main__":
    unittest.main()
