"""회원 DB 옮기기(옛 SQLite 12번 → Postgres · 2026-12-10): 첫 시작 때 옮기기 · 대조 실패면 되돌림 · 리허설 · Postgres → SQLite 되돌리기.

옛 파일은 members_sqlite.write_tables 로 12번 모양 그대로 만든다(운영 schema_version 12 — ops 확인 2026-12-10).
"""

import contextlib
import io
import os
import sqlite3
import stat
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from server.config import MemberConfig
from server.errors import MemberDbError
from server.jobs import member_move
from server.store import members as members_store
from server.store import members_sqlite
from server.store.members import MIGRATIONS, TABLES, MemberStore

import pg_helper

NOW = 1_800_000_000
PLAIN = [(name, columns) for name, columns, _ in TABLES]
# 표마다 한두 줄 — 좌표는 소수 자리가 긴 값(REAL 4바이트로 잘리면 대조가 잡는다) · NULL · 한글 · 빈 번호(3 없음)
ROWS = {
    "users": [(1, "민지", NOW - 900, "a" * 32 + ".webp", 1), (2, "준호_100%", NOW - 800, None, 0), (4, "Seo", NOW - 10, None, 0)],
    "identities": [("kakao", "42", 1, NOW - 900), ("apple", "001.abc", 1, NOW - 100), ("google", "77", 2, NOW - 800),
                   ("kakao", "9", 4, NOW - 10)],
    "sessions": [("hash-a", 1, NOW - 900, NOW + 86400, "iPhone", NOW - 5, 1), ("hash-b", 2, NOW - 800, NOW + 86400, "", 0, 0)],
    "tickets": [(5, 1, "출근", "집", 37.497942123456789, 127.027621987654321, "회사", 37.5, 127.0, "08:10", "1,2,3", NOW - 700,
                 NOW - 600, '{"legs":[]}', "성수", 37.544581, 127.055961),
                (6, 2, "퇴근", "회사", 37.4, 127.1, "집", 37.6, 126.9, "18:30", "", NOW - 500, NOW - 500, None, None, None, None)],
    "admin_log": [(3, NOW - 400, "logout", 2, "확인")],
    "withdraw_stats": [("2027-01-14", "self", 2), ("2027-01-15", "admin", 1)],
    "usage_daily": [(1, "2027-01-15", "open", 3), (1, "2027-01-15", "route", 1), (2, "2027-01-14", "ticket", 2)],
    "location_consents": [(7, 1, "agree", NOW - 300, "2026-12-01", "app", NOW - 300), (8, 1, "withdraw", NOW - 200, None, "app", NOW - 200)],
    "ride_shares": [("share-hash", 1, '{"request":1}', NOW - 100, 2, "ride", "2호선:2034", NOW - 100, NOW + 3600, None, None),
                    ("old-hash", 2, "{}", NOW - 9000, 0, "walk", None, NOW - 9000, NOW - 5000, NOW - 5000, "expired")],
}


def old_file(folder: Path, rows=None) -> Path:
    path = folder / "members.sqlite3"
    members_sqlite.write_tables(path, PLAIN, rows or ROWS)
    return path


def counts(rows):
    return {name: len(rows[name]) for name, _ in PLAIN}


class MemberMoveTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.url = pg_helper.fresh_url(self)

    def pg_rows(self):
        with pg_helper.connect(self.url) as conn:
            return {name: sorted(conn.execute(f"SELECT {', '.join(columns)} FROM {name}").fetchall(), key=repr)
                    for name, columns in PLAIN}

    def has_tables(self):
        with pg_helper.connect(self.url) as conn:
            return conn.execute("SELECT to_regclass('schema_version')").fetchone()[0] is not None

    def test_first_open_moves_every_row_and_keeps_the_old_file(self):
        path = old_file(self.folder)
        before = path.read_bytes()
        store = MemberStore(self.url, path)
        self.assertEqual(store.schema_version(), MIGRATIONS[-1][0], "12번 모양으로 옮기고 그 뒤 번호까지 돈 채")
        self.assertEqual(store.moved, counts(ROWS))
        # 칸 하나까지 같다 — 기기 종류만 옮겨 대조한 뒤 비운다(13번 · 옛 파일의 "iPhone" 을 남기지 않는다)
        cleared = {**ROWS, "sessions": [(*row[:4], "", *row[5:]) for row in ROWS["sessions"]]}
        self.assertEqual(self.pg_rows(), {name: sorted(rows, key=repr) for name, rows in cleared.items()})
        self.assertEqual(path.read_bytes(), before, "옛 파일은 읽기만 한다")
        # 다음 번호는 옛 번호 다음부터(빈 번호를 다시 쓰지 않는다)
        self.assertEqual(store.find_or_create_user("kakao", "new", "새 회원", NOW)[0], 5)
        self.assertEqual(store.user(1)["developer"], 1)
        self.assertEqual(store.tickets(1)[0]["from_lat"], 37.497942123456789)
        # 다시 열어도 두 번 옮기지 않는다
        again = MemberStore(self.url, path)
        again.open()
        self.assertIsNone(again.moved)
        self.assertEqual(len(self.pg_rows()["users"]), 4)

    def test_an_emptied_postgres_does_not_bring_the_old_file_back(self):
        path = old_file(self.folder)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            MemberStore(self.url, path).open()
        mark = members_store.moved_mark(path)
        self.assertTrue(mark.is_file(), "옮긴 뒤 표지를 남긴다")
        self.assertEqual(stat.S_IMODE(mark.stat().st_mode), 0o600)
        self.assertIn(f"users {len(ROWS['users'])} · ", out.getvalue(), "옮긴 줄 수를 로그에 남긴다")
        with pg_helper.connect(self.url) as conn:   # 누가 Postgres 를 비웠다
            conn.execute(f"DROP TABLE {', '.join(name for name, _ in PLAIN)}, schema_version CASCADE")
        failed = io.StringIO()
        with contextlib.redirect_stdout(failed), self.assertRaises(MemberDbError):
            MemberStore(self.url, path).open()
        self.assertFalse(self.has_tables(), "끊은 세션 · 탈퇴 회원을 옛 파일에서 되살리지 않는다")
        self.assertIn("members: DB 를 못 열었다", failed.getvalue())
        self.assertNotIn("postgresql://", failed.getvalue())
        path.unlink()   # 옮김 확인 뒤 옛 파일을 지워도(표지는 남긴다) 빈 DB 로 새로 시작하지 않는다
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaises(MemberDbError):
            MemberStore(self.url, path).open()
        self.assertFalse(self.has_tables())

    def test_a_mismatch_rolls_everything_back(self):
        path = old_file(self.folder)
        with mock.patch.object(members_store, "_differences", return_value=["tickets"]):
            with self.assertRaises(MemberDbError) as failed:
                MemberStore(self.url, path).open()
        self.assertIn("tickets", str(failed.exception))
        self.assertFalse(self.has_tables(), "표 만들기까지 되돌린다(회원 기능 503 · 다음 시작 때 다시 옮긴다)")
        store = MemberStore(self.url, path)
        self.assertEqual(store.schema_version(), MIGRATIONS[-1][0])
        self.assertEqual(store.moved, counts(ROWS))

    def test_other_sqlite_versions_are_not_moved(self):
        path = old_file(self.folder)
        with contextlib.closing(sqlite3.connect(path)) as conn:
            conn.execute("UPDATE schema_version SET version=11")
            conn.commit()
        with self.assertRaises(MemberDbError):
            MemberStore(self.url, path).open()
        self.assertFalse(self.has_tables())

    def test_a_broken_old_file_is_a_db_error_not_a_crash(self):
        path = self.folder / "members.sqlite3"
        path.write_bytes(b"not a database" * 100)
        with self.assertRaises(MemberDbError) as caught:
            MemberStore(self.url, path).open()
        self.assertIn("DatabaseError", str(caught.exception))
        self.assertFalse(self.has_tables(), "되돌린다")
        self.assertEqual(path.read_bytes(), b"not a database" * 100, "옛 파일은 그대로")

    def test_rehearsal_moves_checks_and_rolls_back(self):
        path = old_file(self.folder)
        store = MemberStore(self.url, path)
        self.assertEqual(store.rehearse(path), counts(ROWS))
        self.assertFalse(self.has_tables(), "리허설은 아무것도 남기지 않는다")
        store.open()
        with self.assertRaises(MemberDbError):
            store.rehearse(path)   # 옮긴 뒤에는 거부(운영 자료를 건드리지 않는다)
        self.assertEqual(len(self.pg_rows()["users"]), 3)

    def test_export_to_sqlite_round_trips(self):
        store = MemberStore(self.url, old_file(self.folder))
        store.open()
        store.add_session("hash-c", 4, NOW, NOW + 86400)   # 옮긴 뒤 쌓인 것도 나간다
        target = self.folder / "back.sqlite3"
        exported = store.export_sqlite(target)
        self.assertEqual(exported["sessions"], 3)
        self.assertEqual(stat.S_IMODE(os.stat(target).st_mode), 0o600)
        self.assertEqual(members_sqlite.read_version(target), 12)
        back = members_sqlite.read_tables(target, PLAIN)
        self.assertEqual({name: sorted(rows, key=repr) for name, rows in back.items()}, self.pg_rows())
        with self.assertRaises(FileExistsError):
            store.export_sqlite(target)   # 덮지 않는다

    def test_move_command_prints_counts_only(self):
        path = old_file(self.folder)
        env = {"SYUNG_MEMBER_DATABASE_URL": self.url, "SYUNG_MEMBER_DB": str(path)}
        out, err = io.StringIO(), io.StringIO()
        with mock.patch.dict(os.environ, env), contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            self.assertEqual(member_move.main(["check"]), 0)
            self.assertEqual(member_move.main(["check"]), 0, "리허설은 되돌리니 다시 돌아도 된다")
            self.assertEqual(member_move.main(["to-sqlite", str(self.folder / "out.sqlite3")]), 0)   # 열면서 옮긴다
            self.assertEqual(member_move.main(["check"]), 1, "옮긴 뒤에는 리허설 거부")
        text = out.getvalue() + err.getvalue()
        self.assertIn("users 3", text)
        for secret in (self.url, "민지", "hash-a"):
            self.assertNotIn(secret, text)

    def test_failure_prints_kinds_not_driver_text(self):
        cause = RuntimeError("password=hunter2 host=10.0.0.9")   # 드라이버 글에 설정 값이 섞인 꼴
        try:
            raise MemberDbError("OperationalError") from cause
        except MemberDbError as error:
            text = member_move.failure(error)
        self.assertEqual(text, "MemberDbError: OperationalError (원인 RuntimeError)")
        missing = FileNotFoundError(2, "No such file or directory", "/secret/path")
        self.assertEqual(member_move.failure(missing), "FileNotFoundError: No such file or directory")

    def test_developer_ids_without_the_old_file_do_not_start_an_empty_db(self):
        # 옛 파일 경로가 틀린 첫 전환 — 개발자 번호가 있으면 새 가입자가 그 번호(개발자 권한)를 받지 않게 빈 DB 로 시작하지 않는다
        store = MemberStore(self.url, self.folder / "wrong" / "members.sqlite3", developer_ids=frozenset({1}))
        with contextlib.redirect_stdout(io.StringIO()) as log, self.assertRaises(MemberDbError):
            store.open()
        self.assertIn("SYUNG_DEVELOPER_IDS", log.getvalue())
        self.assertFalse(self.has_tables(), "표도 만들지 않는다")
        moved = MemberStore(self.url, old_file(self.folder), developer_ids=frozenset({1}))
        with contextlib.redirect_stdout(io.StringIO()):
            moved.open()   # 옛 파일이 있으면 옮긴다
        self.assertTrue(self.has_tables())

    def test_config_keeps_the_address_out_of_repr(self):
        config = MemberConfig(database_url="postgresql://syung:secret@127.0.0.1:5433/syung")
        self.assertNotIn("secret", repr(config))


if __name__ == "__main__":
    unittest.main()
