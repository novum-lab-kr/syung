"""경기 버스 운행 기록 모으기: 부르는 차례 · 하루 상한 · 길찾기 몫 · 적는 모양."""
import json
import sys
import tempfile
import unittest
from collections import Counter
from datetime import date, datetime
from pathlib import Path
from unittest.mock import patch

from server.clock import KST
from server.config import ArrivalConfig
from server.errors import BusError
from server.jobs.gyeonggi_samples import gyeonggi_samples_loop
from server.services.gyeonggi_samples import QUOTA_REST, STATIONS, GyeonggiSamples

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
import sample_files  # noqa: E402

ROW = {"routeId": 200000085, "staOrder": 30, "plateNo1": "경기70가1234", "plateNo2": "",
       "vehId1": 111, "locationNo1": 4, "stateCd1": 2, "predictTimeSec1": 410,
       "vehId2": "", "locationNo2": "", "stateCd2": None, "predictTimeSec2": ""}


def kst(*parts):
    return datetime(*parts, tzinfo=KST).timestamp()


class GyeonggiSamplesTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.now, self.calls, self.error = kst(2026, 12, 29, 9), [], None

    def make(self, *, limit=1900, journey_limit=9500, mode="auto"):
        def fetch(station, _config):
            self.calls.append(station)
            if self.error:
                raise self.error
            return [ROW]
        return GyeonggiSamples(ArrivalConfig(key="fixture", mode=mode, daily_limit=limit, quota_file=self.root / "sample.json"),
                               ArrivalConfig(key="fixture", daily_limit=journey_limit, quota_file=self.root / "journey.json"),
                               record_dir=self.root / "bus-gyeonggi", fetch=fetch, clock=lambda: self.now)

    def day_calls(self, samples, start):
        now, out = start - 1, []
        while True:
            now, station = samples.next_call(now)
            if now >= start + 86400:
                return out
            out.append((now, station))

    def test_a_day_stays_under_the_limit_and_inside_running_hours(self):
        samples = self.make()
        calls = self.day_calls(samples, kst(2026, 12, 29))
        self.assertEqual(len(calls), 1900)
        self.assertEqual(calls[0][0], kst(2026, 12, 29, 5))
        gaps = [b[0] - a[0] for a, b in zip(calls, calls[1:])]
        self.assertAlmostEqual(min(gaps), 36, places=3)
        self.assertAlmostEqual(max(gaps), 36, places=3)
        self.assertEqual(calls[0][1], calls[2][1])     # 같은 곳은 72초마다
        self.assertNotEqual(calls[0][1], calls[1][1])

    def test_every_station_is_seen_at_every_hour_in_nineteen_days(self):
        samples = self.make()
        seen = Counter()
        for day in range(19):
            for now, station in self.day_calls(samples, kst(2026, 12, 29) + day * 86400):
                seen[station, datetime.fromtimestamp(now, KST).hour] += 1
        self.assertEqual(len(set(STATIONS)), 38)
        self.assertEqual(set(seen), {(station, hour) for station in STATIONS for hour in range(5, 24)})
        self.assertEqual(set(seen.values()), {50})

    def test_record_keeps_bus_place_and_drops_plate(self):
        samples = self.make()
        self.assertTrue(samples.collect("219000191"))
        text = (self.root / "bus-gyeonggi" / "20261229.jsonl").read_text()
        self.assertEqual(json.loads(text), {"stationId": "219000191", "fetchedAt": "2026-12-29T00:00:00+00:00",
                                            "buses": [[200000085, 30, 111, 4, 2, 410]]})
        self.assertNotIn("1234", text)

    def test_stops_at_its_own_limit(self):
        samples = self.make(limit=2)
        self.assertEqual([samples.collect("219000191") for _ in range(3)], [True, True, False])
        self.assertEqual(len(self.calls), 2)

    def test_gives_way_when_both_ledgers_reach_the_gyeonggi_limit(self):
        samples = self.make(journey_limit=3)
        samples.journey_ledger.reserve(self.now, paced=False)
        self.assertEqual([samples.collect("219000191") for _ in range(3)], [True, True, False])
        self.assertEqual(samples.journey_ledger.view(self.now)["used"], 1)   # 길찾기 장부는 건드리지 않는다

    def test_quota_error_rests_and_other_errors_do_not(self):
        samples = self.make()
        self.error = BusError("upstream_timeout")
        samples.collect("219000191")
        self.assertFalse(samples.collect("219000191"))
        self.assertEqual(len(self.calls), 2)
        self.error = BusError("upstream_quota")
        with patch("builtins.print") as output:
            samples.collect("219000191")
        output.assert_called_once_with("gyeonggi samples skipped: upstream_quota", flush=True)
        self.error = None
        self.assertFalse(samples.collect("219000191"))
        self.assertEqual(len(self.calls), 3)
        self.now += QUOTA_REST
        self.assertTrue(samples.collect("219000191"))

    def test_loop_waits_for_the_turn_and_survives_an_unexpected_error(self):
        samples, waits = self.make(), []
        self.error = ValueError("fixture-secret")

        def sleep(seconds):
            waits.append(seconds)
            self.now += seconds
            if len(waits) == 3:
                samples.config.mode = "disabled"
        gyeonggi_samples_loop(samples, sleep)
        self.assertEqual([round(wait, 3) for wait in waits], [36, 36, 36])
        self.assertEqual(len(self.calls), 3)

    def test_off_without_key_or_with_zero_limit(self):
        self.assertTrue(self.make().running)
        self.assertFalse(self.make(mode="disabled").running)
        for env, running in (({"SEOUL_BUS_SERVICE_KEY": "fixture"}, True), ({}, False),
                             ({"SEOUL_BUS_SERVICE_KEY": "fixture", "GYEONGGI_BUS_SAMPLE_LIMIT": "0"}, False)):
            with self.subTest(env=sorted(env)), patch.dict("os.environ", env, clear=True):
                self.assertIs(GyeonggiSamples().running, running)

    def test_finished_day_is_gzipped(self):
        self.make().collect("219000191")
        self.assertEqual(sample_files.compress_old(date(2026, 12, 30), self.root), ["bus-gyeonggi/20261229.jsonl.gz"])


if __name__ == "__main__":
    unittest.main()
