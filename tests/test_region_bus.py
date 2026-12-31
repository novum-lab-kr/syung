"""경기 버스 위치(server/services/region_bus.py): 정류소 순번 → 선 위 자리, 서울과 따로 도는 장부."""
import json
import tempfile
import threading
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

from server.clock import KST
from server.config import BusConfig
from server.errors import BusError
from server.routes import bus as bus_routes
from server.services.bus import BusLiveService
from server.services.region_bus import SEAT_ROUTE_TYPES, GyeonggiLiveService, stop_positions
from server.services.runtime import Services
from server.sources import gyeonggi_bus

G1, G2, SEOUL = "g200000001", "g200000002", "100100001"
# 경도로 0.001도(약 88 m)씩 가는 선: 점 넷, 정류소 셋(점 0 · 2 · 3)
LINE = {"schemaVersion": 1, "path": [12700000, 3750000, 100, 0, 100, 0, 100, 0],
        "stops": [[0, "11", "가"], [2, "22", "나"], [3, "33", "다"]]}
ROW = {"vehId": 7, "plateNo": "경기70아1234", "routeId": 200000001, "stationId": 11, "stationSeq": 1, "stateCd": 2}


def at(hour, minute=0):
    return datetime(2026, 12, 29, hour, minute, tzinfo=KST).timestamp()


class RegionBusTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.now, self.calls, self.rows = at(9), [], [ROW]
        routes = [{"id": G1, "name": "1"}, {"id": G2, "name": "2", "allNight": True}]
        (self.root / "index.json").write_text(json.dumps({"schemaVersion": 1, "routes": routes}))
        for rid in (G1, G2):
            (self.root / f"{rid}.json").write_text(json.dumps({**LINE, "id": rid}))
        self.gyeonggi = self.service()
        self.seoul = BusLiveService(BusConfig(key="test-secret", quota_file=self.root / "seoul-quota.json"),
                                    routes={SEOUL: {"id": SEOUL}}, fetch=lambda rid, config: [], clock=lambda: self.now)
        self.services = Services(bus=self.seoul, gyeonggi_bus=self.gyeonggi)

    def service(self, **kwargs):
        config = BusConfig(**{"key": "test-secret", "routes_file": self.root / "index.json",
                              "quota_file": self.root / "gyeonggi-quota.json", **kwargs})
        return GyeonggiLiveService(config, fetch=self.fetch, clock=lambda: self.now)

    def fetch(self, rid, config):
        self.calls.append(rid)
        if isinstance(self.rows, Exception):
            raise self.rows
        return self.rows

    def ask(self, *ids, **query):
        return bus_routes.snapshot(self.services, {"routes": [",".join(ids)], **{key: [value] for key, value in query.items()}})

    def test_bus_sits_at_the_last_stop_and_says_so(self):
        body, status = self.ask(G1)
        self.assertEqual((status, body["ok"], self.calls), (200, True, ["200000001"]), "부를 때는 앞글자를 뗀다")
        self.assertEqual(body["buses"], [{
            "id": f"{G1}:7", "vehicleId": "7", "routeId": G1, "lng": 127.0, "lat": 37.5, "heading": None, "speedKph": None,
            "stopSequence": 1, "atStop": False, "lastBus": False, "receivedAt": None, "mock": False,
            "precision": "stop", "nextStopMeters": 176, "remainingSeats": None}])
        self.assertNotIn("1234", json.dumps(body, ensure_ascii=False), "번호판은 내보내지 않는다")

    def test_arrived_at_the_last_stop(self):
        route = {**LINE, "id": G1, "path": [(127.0, 37.5), (127.001, 37.5), (127.002, 37.5), (127.003, 37.5)]}
        buses, unmatched = stop_positions([{**ROW, "stationSeq": "3", "stationId": "33", "stateCd": "1"}], route)
        self.assertEqual((buses[0]["lng"], buses[0]["atStop"], buses[0]["nextStopMeters"], unmatched), (127.003, True, None, 0))

    def test_remaining_seats_tell_full_from_unknown(self):
        cases = [({"routeTypeCd": 11, "remainSeatCnt": 24}, 24), ({"routeTypeCd": "11", "remainSeatCnt": "24"}, 24),
                 ({"routeTypeCd": 11, "remainSeatCnt": 0}, 0), ({"routeTypeCd": 11, "remainSeatCnt": -1}, None),
                 ({"routeTypeCd": 11}, None), ({"remainSeatCnt": 24}, None),
                 ({"routeTypeCd": 13, "remainSeatCnt": 0}, None), ({"routeTypeCd": 13, "remainSeatCnt": 5}, None),
                 *(({"routeTypeCd": 11, "remainSeatCnt": odd}, None) for odd in (None, "", "만석", 3.5, True, [])),
                 *(({"routeTypeCd": int(kind), "remainSeatCnt": 7}, 7) for kind in SEAT_ROUTE_TYPES)]
        for extra, seats in cases:
            with self.subTest(extra=extra):
                self.rows, self.now = [{**ROW, **extra}], self.now + 60
                bus = self.ask(G1)[0]["buses"][0]
                self.assertIs(type(bus["remainingSeats"]), type(seats))
                self.assertEqual(bus["remainingSeats"], seats)

    def test_rows_that_do_not_fit_the_route_file_are_counted_not_shown(self):
        self.rows = [ROW, {**ROW, "vehId": 8, "stationId": 99}, {**ROW, "vehId": 9, "stationSeq": 4}, {**ROW, "vehId": 10, "stationSeq": None},
                     {**ROW, "vehId": 11, "routeId": 200000002}]
        body, _ = self.ask(G1)
        self.assertEqual([bus["vehicleId"] for bus in body["buses"]], ["7"])
        self.assertEqual(body["routes"][G1]["unmatchedCount"], 3)
        self.rows, self.now = [ROW], self.now + 60
        self.assertNotIn("unmatchedCount", self.ask(G1)[0]["routes"][G1])

    def test_one_request_is_one_region(self):
        for ids in ((G1, SEOUL), (SEOUL, G1), ("g999999999",), ("g1",), ("G200000001",)):
            with self.subTest(ids=ids):
                self.assertEqual(self.ask(*ids)[1], 400)
        self.assertEqual(self.calls, [])

    def test_a_blocked_region_leaves_the_other_alone(self):
        self.rows = BusError("upstream_quota")
        body, status = self.ask(G1)
        self.assertEqual((status, body["ok"], body["buses"], body["errors"][0]["code"]), (200, False, [], "upstream_quota"))
        body, _ = self.ask(SEOUL)
        self.assertEqual((body["ok"], body["errors"], body["quota"]["used"]), (True, [], 1))
        self.assertEqual(body["routes"][SEOUL]["status"], "fresh")
        self.assertNotIn("unmatchedCount", body["routes"][SEOUL])

    def test_missing_files_stop_only_gyeonggi(self):
        (self.root / f"{G1}.json").unlink()
        body, status = self.ask(G1)
        self.assertEqual((status, body["errors"][0]["code"], self.calls), (200, "data_unavailable", []))
        self.services = Services(bus=self.seoul, gyeonggi_bus=self.service(routes_file=self.root / "none.json"))
        self.assertEqual(self.ask(G2)[1], 503)
        self.assertEqual(self.ask(SEOUL)[1], 200)

    def test_before_dawn_only_all_night_routes_are_asked(self):
        self.now = at(3)
        self.assertEqual(self.ask(G1)[0]["routes"][G1]["status"], "unavailable")
        self.assertEqual(self.ask(G2)[0]["routes"][G2]["status"], "fresh")
        self.assertEqual(self.calls, ["200000002"])

    def test_background_keeps_a_watched_route_fresh(self):
        self.ask(G1)
        self.now += 31
        self.gyeonggi.background_once(None)
        self.assertEqual(self.calls, ["200000001"] * 2)
        self.assertEqual(self.ask(G1)[0]["routes"][G1]["status"], "cached")

    def test_mock_walks_the_stops_without_calls(self):
        self.services = Services(bus=self.seoul, gyeonggi_bus=self.service(mode="mock"))
        first = self.ask(G1)[0]["buses"]
        self.now += 30
        second = self.ask(G1)[0]["buses"]
        self.assertTrue(first[0]["mock"] and first[0]["id"].startswith("mock:"))
        self.assertNotEqual(first[0]["stopSequence"], second[0]["stopSequence"])
        self.assertEqual(self.calls, [])

    def test_location_envelope(self):
        raw = json.dumps({"response": {"msgHeader": {"resultCode": 0}, "msgBody": {"busLocationList": ROW}}}).encode()
        self.assertEqual(gyeonggi_bus.parse_payload(raw, "busLocationList"), [ROW])

    def test_real_answers_fit_the_shipped_route_files(self):
        # 2026-12-29 01:46~01:47 실제 응답 원문(번호판만 가림): 여러 대 · 한 대(객체) · 결과 없음(msgBody 없음)
        service = GyeonggiLiveService(BusConfig(key="test-secret", quota_file=self.root / "q.json",
                                                routes_file=BusConfig.gyeonggi_from_env().routes_file), fetch=self.fetch)
        answers = json.loads((Path(__file__).parent / "fixtures/gyeonggi_bus_locations.json").read_text())
        seen, seats = {}, {}
        for rid, answer in answers.items():
            rows = gyeonggi_bus.parse_payload(json.dumps(answer).encode(), "busLocationList")
            buses, unmatched = stop_positions(rows, service._route(rid))
            self.assertEqual(unmatched, 0, rid)
            seen[rid] = sorted(bus["stopSequence"] for bus in buses)
            seats[rid] = [bus["remainingSeats"] for bus in sorted(buses, key=lambda bus: bus["stopSequence"])]
        self.assertEqual(seen, {"g200000104": [30, 52], "g229000071": [148], "g229000294": [33, 48], "g232000105": []})
        self.assertEqual(seats, {"g200000104": [24, 24], "g229000071": [None], "g229000294": [44, 36], "g232000105": []})

    def test_a_slow_answer_does_not_hold_the_other_routes(self):
        self.ask(G2)
        release = threading.Event()
        self.addCleanup(release.set)
        self.gyeonggi.fetch = lambda rid, config: [ROW] if release.wait(10) else []
        with patch("server.services.region_bus.ANSWER_WAIT", 0.05):
            body, _ = self.ask(G1, G2)
        self.assertEqual((body["routes"][G1]["status"], body["routes"][G1]["reason"]), ("deferred", "in_flight"))
        self.assertEqual(body["routes"][G2]["status"], "cached")
        self.assertEqual(body["quota"]["used"], 2, "느린 호출도 부를 때 센다")
        asking = [thread for thread in threading.enumerate() if thread is not threading.current_thread()]
        release.set()
        for thread in asking:
            thread.join(5)
        self.assertEqual(self.ask(G1)[0]["routes"][G1]["status"], "cached", "뒤에서 받은 것을 다음 요청이 쓴다")

    def test_a_failed_call_keeps_the_last_positions_with_their_age(self):
        first = self.ask(G1)[0]["buses"]
        self.now, self.rows = self.now + 40, BusError("upstream_error")
        body, _ = self.ask(G1)
        state = body["routes"][G1]
        self.assertEqual((body["buses"], state["status"], state["ageSeconds"], body["quota"]["used"]), (first, "stale", 40, 2))
        self.now += 300
        self.assertEqual(self.ask(G1)[0]["buses"], [], "5분이 지난 위치는 보이지 않는다")

    def test_shipped_catalog_places_a_bus_at_every_stop(self):
        service = GyeonggiLiveService(BusConfig(key="test-secret", quota_file=self.root / "q.json",
                                                routes_file=BusConfig.gyeonggi_from_env().routes_file), fetch=self.fetch)
        self.assertGreater(len(service.routes), 2000)
        for rid in list(service.routes)[::200]:
            route = service._route(rid)
            rows = [{"vehId": n, "stationId": stop[1], "stationSeq": n} for n, stop in enumerate(route["stops"], 1)]
            buses, unmatched = stop_positions(rows, route)
            self.assertEqual((len(buses), unmatched), (len(rows), 0), rid)
            self.assertTrue(all(125 < bus["lng"] < 129 and 36 < bus["lat"] < 39 for bus in buses), rid)


class GyeonggiConfigTest(unittest.TestCase):
    def test_zero_limit_turns_only_gyeonggi_off(self):
        with patch.dict("os.environ", {"GYEONGGI_BUS_LIVE_DAILY_LIMIT": "0", "SEOUL_BUS_SERVICE_KEY": "test-secret", "BUS_LIVE_MODE": "auto"}):
            self.assertEqual((BusConfig.gyeonggi_from_env().mode, BusConfig.from_env().mode), ("disabled", "auto"))


if __name__ == "__main__":
    unittest.main()
