"""평일 공휴일은 주말처럼(출퇴근 아님): 학습의 rush() 와 live-timing.json 의 holidays(정본 server/clock.py HOLIDAYS)."""
import contextlib
import io
import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "pipeline")]
import retrain_live_timing as retrain  # noqa: E402
from build_live_timing import learn, rush, stand, wait_key  # noqa: E402
from server.clock import HOLIDAYS  # noqa: E402
from timing_holidays import stamp_holidays  # noqa: E402

OLD = {"lines": {"9호선": {"pace": 0.95, "waits": {"1:상행:rush": 200}}}, "default": {"pace": 1.0, "zone": 62, "approach": 40}}


class HolidayRushTest(unittest.TestCase):
    def test_rush_by_kind_of_day(self):
        for stamp, want, why in (
            ("2026-12-25 08:00:00", False, "성탄절(금) 아침"),
            ("2026-12-25 18:00:00", False, "성탄절(금) 저녁"),
            ("2027-01-01 08:00:00", False, "1월 1일(금) 아침"),
            ("2026-12-24 08:00:00", True, "공휴일 전날(목) 아침"),
            ("2026-12-28 08:00:00", True, "공휴일 다음 월요일 아침"),
            ("2026-12-28 13:00:00", False, "평일 낮"),
            ("2026-12-26 08:00:00", False, "토요일 아침"),
            ("2026-12-27 08:00:00", False, "일요일 아침"),
        ):
            with self.subTest(why):
                self.assertIs(rush(stamp), want)

    def test_day_changes_at_korean_midnight(self):
        """하루 종일을 출퇴근 시간으로 놓고 날짜 경계만 본다. receivedAt 은 한국 시각이라 앞 열 글자가 한국 날짜다."""
        with mock.patch("build_live_timing.RUSH", ((0, 24 * 60),)):
            self.assertTrue(rush("2026-12-31 23:59:59"))
            self.assertFalse(rush("2027-01-01 00:00:00"))
            self.assertFalse(rush("2027-01-01 08:59:59"), "UTC 로는 아직 12월 31일인 시각")
            self.assertFalse(rush("2027-01-01 23:59:59"))
            self.assertTrue(rush("2027-01-04 00:00:00"))

    def test_holiday_morning_uses_day_values(self):
        e = {"express": False, "direction": "상행", "receivedAt": "2026-12-25 08:00:00"}
        self.assertEqual(wait_key(1, e), "1:상행:day")
        tm = {"zone": 60, "dayZone": -3, "waits": {"1:상행:rush": 200, "1:상행:am": 210}}
        self.assertEqual(stand(tm, 1, e), 47, "출퇴근 대피를 쓰지 않고 dayZone 을 더한다")
        self.assertEqual(stand(tm, 1, {**e, "receivedAt": "2026-12-24 08:00:00"}), 200)


class HolidayListTest(unittest.TestCase):
    def test_learned_file_carries_the_list(self):
        holidays = learn([])["holidays"]
        self.assertEqual(holidays, sorted(HOLIDAYS))
        self.assertIn("2027-01-01", holidays)
        for day in holidays:
            self.assertEqual(date.fromisoformat(day).isoformat(), day, "지도가 글자 그대로 견준다")

    def test_stamp_keeps_learned_values(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "live-timing.json"
            path.write_text(json.dumps(OLD, ensure_ascii=False), encoding="utf-8")
            self.assertTrue(stamp_holidays(path))
            self.assertEqual(json.loads(path.read_text(encoding="utf-8")), {**OLD, "holidays": sorted(HOLIDAYS)})
            self.assertFalse(stamp_holidays(path), "같으면 다시 쓰지 않는다")
            self.assertEqual([p.name for p in Path(d).iterdir()], ["live-timing.json"], "임시 파일이 남지 않는다")

    def test_night_without_a_new_timing_still_updates_the_list(self):
        """새 값을 올리지 않는 밤: 쓰던 파일과 웹 파일의 목록만 바뀐다. 깨진 파일은 건너뛴다."""
        with tempfile.TemporaryDirectory() as d:
            state, web = Path(d) / "state", Path(d) / "site"
            state.mkdir()
            web.mkdir()
            timing = state / "live-timing.json"
            for path in (timing, web / "live-timing.json"):
                path.write_text(json.dumps(OLD), encoding="utf-8")
            with mock.patch.multiple(retrain, STATE=state, TIMING=timing, LOG=state / "retrain.log", replay_score=mock.DEFAULT), \
                    mock.patch.object(retrain, "files", return_value=[]), mock.patch.object(retrain.subprocess, "run", side_effect=OSError), \
                    mock.patch.dict(sys.modules, {"build_learning_stats": None}), mock.patch.object(sys, "argv", ["retrain", str(web)]), \
                    contextlib.redirect_stdout(io.StringIO()):
                retrain.main()
                for path in (timing, web / "live-timing.json"):
                    self.assertEqual(json.loads(path.read_text(encoding="utf-8")), {**OLD, "holidays": sorted(HOLIDAYS)})
                timing.write_text("{", encoding="utf-8")
                retrain.refresh_holidays(web)
                self.assertEqual(timing.read_text(encoding="utf-8"), "{")


if __name__ == "__main__":
    unittest.main()
