"""건물 타일 자료 만들기(pipeline/build_kr_buildings.py): 원본 칸 → 타일 칸(clean) · 원본에서 읽는 칸(SQL).

ogr2ogr · tippecanoe 는 부르지 않는다 — 칸 다루기만 본다.
"""
import io
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
import build_kr_buildings as build


class CleanTest(unittest.TestCase):
    def test_keeps_values_and_main_use_code(self):
        props = {"uid": "1", "name": " 청운벽산빌리지 ", "floors": 3, "height": 9.84, "use": "02000"}
        self.assertEqual(build.clean(props), {"name": "청운벽산빌리지", "floors": 3, "height": 9.8, "use": "02000"})

    def test_use_is_raw_code_trimmed_and_empty_dropped(self):
        # 대분류 코드(앞 두 자리로 묶음을 가르는 건 웹 몫) · 영문 코드 · 5자리가 아닌 드문 값도 글자 그대로
        for raw, want in [("Z3000", "Z3000"), (" 14000 ", "14000"), ("JY", "JY")]:
            self.assertEqual(build.clean({"use": raw}), {"use": want})
        for raw in ["", "   ", None, 2000]:
            self.assertEqual(build.clean({"use": raw}), {})

    def test_drops_empty_and_non_positive(self):
        self.assertEqual(build.clean({"name": "", "floors": 0, "height": -1.0, "use": None}), {})


class SqlTest(unittest.TestCase):
    def test_reads_main_use_column_a8(self):
        # feed_shp 가 ogr2ogr 에 넘기는 SQL 에 A8 → use 가 들어가고, 나온 줄의 use 가 타일 칸으로 간다
        line = '{"type":"Feature","geometry":{"type":"Point","coordinates":[127,37.5]},"properties":{"uid":"a","use":"01000","floors":2}}\n'
        seen: list[list[str]] = []

        class FakeProc:
            def __init__(self, command, **_kwargs):
                seen.append(command)
                self.stdout = io.StringIO(line)
                self.returncode = 0

            def __enter__(self):
                return self

            def __exit__(self, *_exc):
                return False

        sink = io.StringIO()
        with patch.object(subprocess, "Popen", FakeProc):
            count, skipped = build.feed_shp("ogr2ogr", Path("x.zip"), "AL_D010_11_20261209.shp", sink, set())
        self.assertEqual((count, skipped), (1, 0))
        self.assertIn("A8 AS use", seen[0][seen[0].index("-sql") + 1])
        self.assertIn('"properties":{"floors":2,"use":"01000"}', sink.getvalue())


class ExcludeTest(unittest.TestCase):
    def test_listed_uid_is_dropped_and_others_kept(self):
        # 뺄 목록의 고유번호는 싣지 않고 dropped 에 남는다 — 옆 건물은 그대로
        # 용마폭포공원 중랑스포츠클라이밍경기장(서울 원본에서 확인한 A1) — 목록의 번호가 바뀌면 실패한다
        self.check_dropped("2015207990824522353300000000")

    def test_rebuilt_uid_is_dropped_and_others_kept(self):
        # 화랑대역 묵동 68-2 의 옛 3층 공동주택(1983) — 지금은 e편한세상 화랑대
        self.check_dropped("1983207247744571429300000000")

    def check_dropped(self, uid):
        lines = "".join(
            '{"type":"Feature","geometry":{"type":"Point","coordinates":[127,37.5]},"properties":{"uid":"%s","floors":2}}\n' % key
            for key in (uid, "keep")
        )

        class FakeProc:
            def __init__(self, _command, **_kwargs):
                self.stdout = io.StringIO(lines)
                self.returncode = 0

            def __enter__(self):
                return self

            def __exit__(self, *_exc):
                return False

        sink, dropped = io.StringIO(), set()
        with patch.object(subprocess, "Popen", FakeProc):
            count, skipped = build.feed_shp("ogr2ogr", Path("x.zip"), "AL_D010_11_20261209.shp", sink, set(), dropped)
        self.assertEqual((count, skipped), (1, 0))
        self.assertEqual(dropped, {uid})
        self.assertEqual(sink.getvalue().count("\n"), 1)

    def test_list_has_reasons(self):
        for uid, reason in build.EXCLUDE.items():
            self.assertRegex(uid, r"^\d{28}$")
            self.assertTrue(reason.strip())

    def test_rebuilt_list_is_uids_only(self):
        # 설명 줄(#)은 빼고 고유번호만 읽는다 · EXCLUDE 와 겹치지 않는다
        self.assertGreater(len(build.REBUILT), 0)
        for uid in build.REBUILT:
            self.assertRegex(uid, r"^\d{28}$")
        self.assertFalse(build.REBUILT & set(build.EXCLUDE))


if __name__ == "__main__":
    unittest.main()
