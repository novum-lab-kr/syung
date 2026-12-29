"""버스 요청을 누가 보냈나: 측정 · 점검 프로그램은 하루 호출을 쓰지 않고, 사람은 전과 같다(routes/bus.py caller)."""
import json
import tempfile
import threading
import unittest
import urllib.request
from datetime import datetime
from http.server import ThreadingHTTPServer
from pathlib import Path

from server.clock import KST
from server.config import ArrivalConfig, BusConfig
from server.errors import BusError
from server.routes import bus as bus_routes
from server.routes.http import make_handler
from server.services.bus import BusArrivalService, BusLiveService
from server.services.region_bus import GyeonggiLiveService
from server.services.runtime import Services
from server.store.bus_quota import CHECK

CHROME = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) "
          "Chrome/143.0.0.0 Safari/537.36")
PEOPLE = (CHROME, "", "something/1", "syung/1 CFNetwork/1568 Darwin/24.0.0", "okhttp/4.12.0", "NodeBrowser/1", "Curling/2",
          "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
          "Mozilla/5.0 (Linux; Android 16; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36")
PROGRAMS = ("syung-measure", "syung-measure/1.0", "syung-live-check/1.0", "syung-check", "node", "curl/8.7.1", "Python-urllib/3.13",
            "python-requests/2.32", "Python/3.12 aiohttp/3.9", CHROME.replace("Chrome/", "HeadlessChrome/"))
R1, R2, G1, STOP = "100100001", "100100002", "g200000001", "07103"
LINE = {"schemaVersion": 1, "path": [12700000, 3750000, 100, 0, 100, 0], "stops": [[0, "11", "가"], [2, "22", "나"]]}
ROW = {"vehId": "1", "gpsX": "126.98", "gpsY": "37.57", "sectOrd": "4", "dataTm": "20261229140000", "isrunyn": "1"}
DAILY = 9500


class BusCallerTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.now = datetime(2026, 12, 29, 9, tzinfo=KST).timestamp()
        self.calls, self.failing = [], []
        (self.root / "index.json").write_text(json.dumps({"schemaVersion": 1, "routes": [{"id": G1, "name": "1"}]}))
        (self.root / f"{G1}.json").write_text(json.dumps({**LINE, "id": G1}))
        clock = lambda: self.now  # noqa: E731
        self.seoul = BusLiveService(BusConfig(key="k", daily_limit=DAILY, quota_file=self.root / "seoul.json"),
                                    routes={rid: {"id": rid} for rid in (R1, R2)}, fetch=self.fetch(ROW), clock=clock)
        self.gyeonggi = GyeonggiLiveService(
            BusConfig(key="k", daily_limit=DAILY, quota_file=self.root / "gyeonggi.json", routes_file=self.root / "index.json"),
            fetch=self.fetch({"vehId": 7, "stationId": 11, "stationSeq": 1, "stateCd": 2}), clock=clock)
        self.arrivals = BusArrivalService(ArrivalConfig(key="k", daily_limit=DAILY, quota_file=self.root / "stop.json"),
                                          stops={STOP: {"id": "1"}}, fetch=self.fetch({}), clock=clock)
        self.services = Services(bus=self.seoul, gyeonggi_bus=self.gyeonggi, arrivals=self.arrivals)

    def fetch(self, row):
        def call(key, config):
            self.calls.append(key)
            if self.failing:
                raise self.failing.pop()
            return [row]
        return call

    def ask(self, agent, query):
        body, status = bus_routes.snapshot(self.services, {name: [value] for name, value in query.items()}, agent)
        self.assertEqual(status, 200)
        return body

    def used(self):
        return [service.ledger.view(self.now)["used"] for service in (self.seoul, self.gyeonggi, self.arrivals)]

    def visit(self, agent, **extra):
        return [self.ask(agent, {**query, **extra}) for query in (
            {"routes": f"{R1},{R2}", "focus": R1}, {"routes": R1, "follow": R1}, {"routes": G1, "focus": G1}, {"stop": STOP, "fresh": "1"})]

    def background(self):
        for service in (self.seoul, self.gyeonggi):
            service.background_once(None)

    def test_who_is_a_program(self):
        for agent in PEOPLE:
            with self.subTest(agent=agent):
                self.assertEqual(bus_routes.caller(agent, {}), "person")
        for agent in PROGRAMS:
            with self.subTest(agent=agent):
                self.assertEqual(bus_routes.caller(agent, {}), "program")
                self.assertEqual(bus_routes.caller(agent, {"check": ["1"]}), "check")
        self.assertEqual(bus_routes.caller("curl/8", {"check": ["0"]}), "program")

    def test_programs_asking_for_an_hour_never_spend_a_call(self):
        for _ in range(240):   # 15초마다 한 시간
            for agent in PROGRAMS:
                self.visit(agent)
            self.background()
            self.now += 15
        self.assertEqual((self.calls, self.used()), ([], [0, 0, 0]))
        self.assertEqual((self.seoul.watched, self.gyeonggi.watched), ({}, {}))

    def test_people_still_get_new_positions_while_programs_ask(self):
        """사람만 물은 것과, 프로그램이 사이사이 끼어 물은 것의 사람 쪽 응답이 같다."""
        def hour(programs):
            self.setUp()
            seen = []
            for _ in range(120):
                if programs:
                    self.visit("syung-measure/1.0")
                seen.append(self.visit(CHROME))
                self.background()
                self.now += 15
            return seen, self.calls
        self.assertEqual(hour(False), hour(True))

    def test_a_program_gets_what_people_already_received(self):
        self.visit(CHROME)
        spent = self.used()
        self.now += 6
        seoul, _, gyeonggi, stop = self.visit("syung-measure/1.0")
        self.assertEqual((seoul["routes"][R1]["status"], seoul["busCount"]), ("cached", 1))
        self.assertEqual(gyeonggi["routes"][G1]["status"], "cached")
        self.assertEqual(stop["status"], "cached")
        self.assertEqual(self.used(), spent)

    def test_a_program_without_a_cached_answer_gets_the_known_shape(self):
        seoul, follow, _, stop = self.visit("curl/8.7.1")
        self.assertEqual((seoul["routes"][R1]["status"], seoul["routes"][R1]["reason"], seoul["errors"]), ("deferred", "paced", []))
        self.assertEqual(follow["routes"][R1]["refreshSeconds"], 30)
        self.assertEqual((stop["status"], stop["errors"][0]["code"]), ("error", "paced"))

    def test_check_gets_new_data_from_its_own_small_share(self):
        seoul, _, gyeonggi, stop = self.visit("curl/8.7.1", check="1")
        self.assertEqual((seoul["routes"][R1]["status"], gyeonggi["routes"][G1]["status"], stop["status"]), ("fresh", "fresh", "fresh"))
        for service in (self.seoul, self.gyeonggi, self.arrivals):
            saved = service.ledger._read(self.now)
            self.assertEqual((saved["used"], saved["check"], saved["nextAt"]), (1, 1, 0), "사람의 평소 간격은 밀지 않는다")
        self.assertEqual(self.arrivals.next_at, 0)
        self.assertEqual(self.seoul.watched, {})

    def test_check_retries_a_mixed_in_401_from_the_same_share(self):
        self.failing = [BusError("upstream_auth")]
        self.assertEqual(self.ask("curl/8", {"routes": R1, "check": "1"})["routes"][R1]["status"], "fresh")
        self.assertEqual(self.seoul.ledger._read(self.now)["check"], 2)

    def test_check_all_day_stops_at_its_share_whoever_sends_it(self):
        share = round(DAILY * CHECK.share)
        self.assertEqual(share, 48)
        for turn in range(12 * 60):   # 1분마다 열두 시간
            self.visit(CHROME if turn % 2 else "curl/8.7.1", check="1")
            self.background()
            self.now += 60
        self.assertEqual(self.used(), [share, share, share])
        self.assertEqual(self.ask("curl/8", {"stop": STOP, "check": "1"})["errors"][0]["code"], "paced")

    def test_check_stops_at_the_daily_limit_too(self):
        saved = {"day": "2026-12-29", "used": DAILY, "nextAt": 0}
        (self.root / "stop.json").write_text(json.dumps(saved))
        self.assertEqual(self.ask("curl/8", {"stop": STOP, "check": "1"})["errors"][0]["code"], "daily_limit")
        self.assertEqual(self.calls, [])

    def test_the_server_passes_the_user_agent(self):
        for handler in (make_handler(self.services, 5), bus_routes.make_handler(self.services)):
            server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                for agent, calls in (("syung-measure/1.0", 0), (CHROME, 1)):
                    self.calls.clear()
                    request = urllib.request.Request(f"http://127.0.0.1:{server.server_port}/bus/live?routes={R1}&focus={R1}",
                                                     headers={"User-Agent": agent})
                    with urllib.request.urlopen(request) as response:
                        self.assertEqual(json.load(response)["schemaVersion"], 1)
                    self.assertEqual(len(self.calls), calls, agent)
            finally:
                server.shutdown()
                server.server_close()
                thread.join(2)
            self.now += 60


if __name__ == "__main__":
    unittest.main()
