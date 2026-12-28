"""완행 대피 대기(pipeline/build_live_timing.py waits): 급행과 섞지 않고 역 · 방향 · 출퇴근마다 배우고, evaluate 도 그 값으로 잰다."""
import json
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
from build_live_timing import WAIT_MIN_N, evaluate, half_key, learn, stand, wait_key  # noqa: E402

LINE = "9호선"


def stamp(t: datetime) -> str:
    return t.strftime("%Y-%m-%d %H:%M:%S")


class WaitsTest(unittest.TestCase):
    def write(self, folder: Path, waits: dict[bool, float]) -> Path:
        """위치 피드 하루: 수요일 낮, 열차마다 가양 도착 → 출발(급행 여부별 대기 초). 노선은 30초마다 이어 읽었다."""
        rows, t0 = [], datetime(2026, 10, 21, 12, 0, 0)
        for i in range(WAIT_MIN_N + 2):
            for express, wait in waits.items():
                start, no = t0 + timedelta(minutes=10 * i + (5 if express else 0)), f"9{i:02d}{int(express)}"
                for status, at in (("도착", start), ("출발", start + timedelta(seconds=wait))):
                    rows.append({"line": LINE, "trainNo": no, "station": "가양", "status": status, "direction": "하행",
                                 "express": express, "receivedAt": stamp(at), "fetchedAt": (at - timedelta(hours=9)).isoformat() + "+00:00"})
        for k in range(0, 24 * 60 * 2):   # 다른 열차의 읽기: 30초마다
            at = t0 + timedelta(seconds=30 * k - 3600)
            rows.append({"line": LINE, "trainNo": "9999", "station": "개화", "status": "진입", "direction": "하행",
                         "express": False, "receivedAt": stamp(t0 - timedelta(hours=2)), "fetchedAt": (at - timedelta(hours=9)).isoformat() + "+00:00"})
        path = folder / "position" / "20261021.jsonl"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows), encoding="utf-8")
        return path

    def test_local_wait_learned_apart_from_express(self):
        with tempfile.TemporaryDirectory() as d:
            path = self.write(Path(d), {False: 220, True: 70})
            timing = learn([str(path)])
            waits = timing["lines"][LINE].get("waits", {})
            (key, value), = waits.items()
            self.assertTrue(key.endswith(":상행:day"), f"9호선 위치 피드의 하행은 지도의 상행: {key}")
            self.assertEqual(value, 225, "완행 대기 가운데값 + 5(stops 와 같게)")
            e = {"express": False, "direction": "상행", "receivedAt": "2026-10-21 13:00:00"}
            self.assertEqual(stand(timing["lines"][LINE] | {"zone": 60}, int(key.split(":")[0]), e), 215)
            self.assertIsNone(wait_key(1, {**e, "express": True}), "급행은 대피 대기를 쓰지 않는다")
            self.assertIsNone(wait_key(1, {k: v for k, v in e.items() if k != "express"}), "급행 여부를 모르면 쓰지 않는다")
            self.assertTrue(wait_key(1, {**e, "receivedAt": "2026-10-21 08:00:00"}).endswith(":rush"))
            self.assertTrue(wait_key(1, {**e, "receivedAt": "2026-10-18 08:00:00"}).endswith(":day"), "주말은 출퇴근이 아니다")
            without = json.loads(json.dumps(timing))
            without["lines"][LINE].pop("waits")
            self.assertLess(evaluate(timing, [str(path)])["mean"], evaluate(without, [str(path)])["mean"], "evaluate 도 waits 로 잰다")

    def test_no_waits_when_locals_stand_like_the_station(self):
        with tempfile.TemporaryDirectory() as d:
            timing = learn([str(self.write(Path(d), {False: 75, True: 70}))])
            self.assertNotIn("waits", timing["lines"].get(LINE, {}))

    def write_directions(self, folder: Path, line: str, station: str, flipped: bool) -> list[str]:
        """같은 날 두 기록: 전 역 도착의 하행은 220초, 상행은 100초 선다. flipped: 위치 피드는 상 · 하행을 반대로 적는다."""
        t0, other, paths = datetime(2026, 10, 21, 12, 0, 0), {"상행": "하행", "하행": "상행"}, []
        for source in ("samples", "position"):
            rows = []
            for i in range(WAIT_MIN_N + 2):
                for direction, wait in (("하행", 220), ("상행", 100)):
                    start, no = t0 + timedelta(minutes=10 * i + (5 if direction == "상행" else 0)), f"{source[0]}{i:02d}{direction}"
                    for status, at in (("도착", start), ("출발", start + timedelta(seconds=wait))):
                        rows.append({"line": line, "trainNo": no, "station": station, "status": status, "express": False,
                                     "direction": other[direction] if source == "position" and flipped else direction,
                                     "receivedAt": stamp(at), "fetchedAt": (at - timedelta(hours=9)).isoformat() + "+00:00"})
            for k in range(24 * 60):   # 다른 열차의 읽기: 30초마다
                at = t0 + timedelta(seconds=30 * k - 3600)
                rows.append({"line": line, "trainNo": "9999", "station": station, "status": "진입", "direction": "하행", "express": False,
                             "receivedAt": stamp(t0 - timedelta(hours=2)), "fetchedAt": (at - timedelta(hours=9)).isoformat() + "+00:00"})
            path = folder / source / "20261021.jsonl"
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows), encoding="utf-8")
            paths.append(str(path))
        return paths

    def test_position_feed_direction_follows_the_all_stations_feed(self):
        """위치 피드의 9호선 · 공항철도는 상 · 하행이 반대다: 지도가 받는 전 역 도착의 방향으로 맞춰 배운다. 다른 노선은 그대로."""
        for line, station, flipped in ((LINE, "가양", True), ("공항철도", "검암", True), ("7호선", "어린이대공원", False)):
            with self.subTest(line), tempfile.TemporaryDirectory() as d:
                paths = self.write_directions(Path(d), line, station, flipped)
                timing = learn(paths)
                learned = timing["lines"][line]
                stop = {k.split(":", 1)[1]: v for k, v in learned.get("waits", {}).items()}
                self.assertEqual(stop, {"하행:day": 225, "상행:day": 105}, "두 방향이 섞이지 않는다")
                for path in paths:
                    self.assertLessEqual(evaluate(timing, [path])["mean"], 1, "evaluate 도 두 기록을 같은 방향으로 잰다")

    def write_halves(self, folder: Path, line: str, am: list[float], pm: list[float]) -> str:
        """수요일 출퇴근의 상행 완행(전 역 도착 기록): 아침 7시부터 am, 저녁 17시 40분부터 pm 초씩 선다. 낮에는 70초."""
        rows = []
        for start, waits in ((datetime(2026, 10, 21, 7), am), (datetime(2026, 10, 21, 17, 40), pm), (datetime(2026, 10, 21, 10), [70] * 40)):
            for i, wait in enumerate(waits):
                at0 = start + timedelta(minutes=6 * i)
                for status, at in (("도착", at0), ("출발", at0 + timedelta(seconds=wait))):
                    rows.append({"line": line, "trainNo": f"{start:%H}{i:02d}", "station": {"9호선": "샛강"}.get(line, "어린이대공원"), "status": status,
                                 "direction": "상행", "express": False, "receivedAt": stamp(at), "fetchedAt": (at - timedelta(hours=9)).isoformat() + "+00:00"})
        path = folder / "samples" / "20261021.jsonl"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows), encoding="utf-8")
        return str(path)

    def halves(self, line: str, am: list[float], pm: list[float]) -> tuple[dict, dict, float, float]:
        with tempfile.TemporaryDirectory() as d:
            path = self.write_halves(Path(d), line, am, pm)
            timing = learn([path])
            learned = timing["lines"][line]
            without = json.loads(json.dumps(timing))
            without["lines"][line]["waits"] = {k: v for k, v in learned.get("waits", {}).items() if not k.endswith(("am", "pm"))}
            return learned, {k.rsplit(":", 1)[1]: v for k, v in learned.get("waits", {}).items()}, \
                evaluate(timing, [path])["mean"], evaluate(without, [path])["mean"]

    def test_line9_rush_waits_split_into_morning_and_evening(self):
        """아침은 stops 와 비슷해도 적는다 — 빼면 저녁이 섞인 rush 로 돌아간다. rush 는 옛 화면을 위해 그대로 둔다."""
        learned, waits, mean, mean_without = self.halves(LINE, [70] * 9, [220] * 12)
        self.assertEqual(waits, {"am": 75, "rush": 225}, "저녁은 rush 와 같아 적지 않는다(rush 로 돌아가 같은 값)")
        self.assertLess(mean, mean_without, "밤 채점(evaluate)도 am · pm 을 읽는다")
        tm = learned | {"zone": 60}
        station = int(next(iter(learned["waits"])).split(":")[0])
        for at, want in (("08:00:00", 65), ("18:00:00", 215)):
            e = {"express": False, "direction": "상행", "receivedAt": f"2026-10-21 {at}"}
            self.assertEqual(stand(tm, station, e), want)
            old = tm | {"waits": {f"{station}:상행:rush": 225}}
            self.assertEqual(stand(old, station, e), 215, "am · pm 이 없는 옛 파일은 rush 로")

    def test_few_records_fall_back_to_rush(self):
        _, waits, *_ = self.halves(LINE, [70] * (WAIT_MIN_N - 1), [220] * 12)
        self.assertNotIn("am", waits, "기록이 모자란 쪽은 적지 않는다(rush 로 돌아간다)")
        self.assertIn("rush", waits)

    def test_other_lines_are_not_split(self):
        _, waits, *_ = self.halves("7호선", [70] * 9, [220] * 12)
        self.assertEqual(set(waits), {"rush"})

    def test_half_key(self):
        self.assertEqual(half_key("1:상행:rush", "2026-10-21 09:29:59"), "1:상행:am")
        self.assertEqual(half_key("1:상행:rush", "2026-10-21 17:30:00"), "1:상행:pm")
        self.assertIsNone(half_key("1:상행:day", "2026-10-21 12:00:00"))
        self.assertIsNone(half_key(None, "2026-10-21 08:00:00"))


if __name__ == "__main__":
    unittest.main()
