"""2호선 순환열차의 행선지 「성수」는 종착이 아니다 — 성수에서 번호만 바꿔 계속 돈다(web/lib/ride-along.mts RING_SWAP_STATION ·
2026-11-25 녹화: 성수에서 끝난 번호 246 가운데 173 이 5분 안에 새 번호로 성수를 떠남).

재현 건(2026-12-04 09:24 운영 /api/route?from=37.5404,127.0692&to=37.5472,127.0474 — 건대입구 → 뚝섬):
실시간 외선 2097(행선지 「성수」)을 타면 길찾기가 성수에서 끝나는 열차로 보아
「건대입구 → 성수」 + 성수 갈아타기 180초 + 「성수 → 뚝섬」(다음 열차 · 시간표) 으로 내렸다 다시 타게 했고,
「성수에서 내려 728m 걷기」 길도 같이 나왔다. 바깥(성수 너머)으로 계속 가는 다음 외선 열차도 다 「성수」행이라 다른 열차로는 못 피했다.
탐색 자료(지하철)는 git 에 있는 것을 그대로 쓴다. 걷기는 가짜 OSRM(직선 × 1.3 · 1.2 m/s), 실시간 열차는 운영 피드 모양대로 만든다.
"""

import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

from server.clock import KST
from server.services import journey_graph as graph

NOW = datetime(2026, 12, 4, 9, 24, tzinfo=KST)
ORIGIN, DEST = (37.5404, 127.0692), (37.5472, 127.0474)


def sid(name: str) -> int:
    return graph.BY_NAME[("2호선", graph._key(name))]


def train(no: str, station: str, destination: str, direction: str, status: str = "도착") -> dict[str, object]:
    return {"line": "2호선", "trainNo": no, "station": station, "destination": destination, "direction": direction,
            "status": status, "etaSeconds": None, "express": False, "last": False,
            "receivedAt": (NOW - timedelta(seconds=10)).strftime("%Y-%m-%d %H:%M:%S")}


LIVE = {"2호선": [train("2097", "구의", "성수", "외선"), train("2099", "강변", "성수", "외선")]}


class _Osrm:
    """OSRM 흉내: 표와 경로 모두 직선 × 1.3 을 1.2 m/s 로."""
    def nearest(self, p, number):   # 길 후보 비교(_snaps)는 안 본다 — 못 부른 것처럼(그때는 끝점을 그대로 넘긴다)
        raise OSError("가짜 OSRM: nearest 없음")

    def table(self, coords, query):
        here = tuple(map(float, coords[0].split(",")))[::-1]
        dist = [graph._meters(here, tuple(map(float, c.split(",")))[::-1]) * 1.3 for c in coords[1:]]
        dur = [m / 1.2 for m in dist]
        if query.startswith("sources=0"):
            return {"durations": [dur], "distances": [dist]}
        return {"durations": [[d] for d in dur], "distances": [[m] for m in dist]}

    def route(self, a, b):
        metres = graph._meters(a, b) * 1.3
        return {"geometry": {"coordinates": [[a[1], a[0]], [b[1], b[0]]]}, "duration": metres / 1.2, "distance": metres}


def _run(jobs, seconds):
    return [graph._search_job(job) for job in jobs]


def rides(legs: list[dict[str, object]]) -> list[tuple[object, list[str]]]:
    return [(leg["trainNo"], [graph.STATIONS[s]["name"] for s in leg["stations"]])   # type: ignore[union-attr]
            for leg in legs if leg["type"] == "ride"]


class RingSeongsuTest(unittest.TestCase):
    def test_ring_train_to_seongsu_rides_on_past_it(self):
        a, b = graph.STATIONS[sid("건대입구")], graph.STATIONS[sid("뚝섬")]
        start = {("at", a["id"]): (0, 0, "", a["lat"], a["lon"])}
        goal = {("at", b["id"]): (0, 0, "", b["lat"], b["lon"])}
        r = graph._search(NOW, start, goal, LIVE, graph.TIE_PENALTY, modes=frozenset({"subway"}), toward=(b["lat"], b["lon"]))
        self.assertIsNotNone(r)
        self.assertEqual(rides(r["legs"]), [("2097", ["건대입구", "성수", "뚝섬"])], "성수에서 내렸다 다시 타지 않는다")

    def test_branch_train_still_ends_at_seongsu(self):
        # 성수지선(신설동 → 성수 · 행선지 같은 「성수」) 열차는 성수에서 본선으로 이어 가지 않는다(THROUGH 에 용답 → 성수 → 뚝섬 이 없다)
        a, b = graph.STATIONS[sid("신답")], graph.STATIONS[sid("뚝섬")]
        start = {("at", a["id"]): (0, 0, "", a["lat"], a["lon"])}
        goal = {("at", b["id"]): (0, 0, "", b["lat"], b["lon"])}
        live = {"2호선": [train("2301", "신설동", "성수", "외선")]}
        r = graph._search(NOW, start, goal, live, graph.TIE_PENALTY, modes=frozenset({"subway"}), toward=(b["lat"], b["lon"]))
        self.assertIsNotNone(r)
        self.assertEqual(rides(r["legs"])[0], ("2301", ["신답", "용답", "성수"]))
        self.assertEqual(len(rides(r["legs"])), 2)

    def test_plan_has_no_get_off_and_reboard_at_seongsu(self):
        with patch.object(graph, "OSRM", _Osrm()), patch.object(graph, "BUS", False), \
                patch.object(graph, "_stops_near", lambda point, radius: []), \
                patch.object(graph, "STATION_BUS", {}), patch.object(graph, "BUS_STATION", {}):
            result = graph.plan(ORIGIN, DEST, NOW, LIVE, _run, 2)
        found = [rides(p["legs"]) for p in result["plans"] if p["kind"] != "walk"]
        self.assertIn([("2097", ["건대입구", "성수", "뚝섬"])], found)
        for ride in found:
            with self.subTest(ride):
                self.assertNotEqual([names[-1] for _, names in ride[:1]], ["성수"], "2097 로 성수까지만 가는 길(내려 다시 타기 · 728m 걷기)은 없다")


if __name__ == "__main__":
    unittest.main()
