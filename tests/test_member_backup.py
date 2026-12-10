"""회원 DB 하루 백업(server/jobs/member_backup.py): 시험용 Postgres(tests/pg_helper.py)로 덤프 · 권한 · 지우기를 본다."""

import os
import stat
import subprocess
import tempfile
import unittest
from datetime import date
from pathlib import Path

from server.config import MemberConfig, pg_env
from server.jobs.member_backup import backup, backup_all, prune

import pg_helper

ROOT = Path(__file__).resolve().parent.parent
TODAY = date(2026, 10, 27)
NOW = 1_800_000_000


class MemberBackupTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.dest = self.base / "backups" / "syung"

    def open_store(self):
        self.pg_dump = pg_helper.pg_bin("pg_dump") or "pg_dump"
        return pg_helper.store(self, self.base / "members.sqlite3")

    def restored_names(self, path):
        """덤프를 SQL 글로 풀어 회원 이름 줄을 찾는다(pg_restore -f - — DB 에 되살리지 않는다)."""
        text = subprocess.run([pg_helper.pg_bin("pg_restore") or "pg_restore", "-f", "-", str(path)],
                              capture_output=True, text=True, check=True).stdout
        return [name for name in ("슝", "둘째") if f"\t{name}\t" in text]

    def test_no_database_url_is_quiet(self):
        self.assertEqual(backup_all(MemberConfig(db_file=self.base / "members.sqlite3"), self.dest, TODAY), [])
        self.assertFalse(self.dest.exists())

    def test_dump_while_the_server_uses_the_db(self):
        store = self.open_store()
        store.find_or_create_user("kakao", "1", "슝", NOW)
        made = backup(store.url, self.dest, TODAY, self.pg_dump)
        self.assertEqual(made, self.dest / "members-20261027.dump")
        self.assertEqual(self.restored_names(made), ["슝"])
        self.assertEqual(sorted(path.name for path in self.dest.iterdir()), ["members-20261027.dump"])   # 임시 파일 안 남김

    def test_permissions(self):
        store = self.open_store()
        store.open()
        self.dest.mkdir(parents=True)
        os.chmod(self.dest, 0o755)   # 이미 있던 폴더가 넓게 열려 있어도
        made = backup(store.url, self.dest, TODAY, self.pg_dump)
        self.assertEqual(stat.S_IMODE(self.dest.stat().st_mode), 0o700)
        self.assertEqual(stat.S_IMODE(made.stat().st_mode), 0o600)

    def test_same_day_overwrites(self):
        store = self.open_store()
        store.find_or_create_user("kakao", "1", "슝", NOW)
        backup(store.url, self.dest, TODAY, self.pg_dump)
        store.find_or_create_user("kakao", "2", "둘째", NOW)
        made = backup(store.url, self.dest, TODAY, self.pg_dump)
        self.assertEqual(self.restored_names(made), ["슝", "둘째"])

    def test_failed_dump_leaves_no_half_file(self):
        self.dest.mkdir(parents=True)
        with self.assertRaises(subprocess.CalledProcessError):
            backup("postgresql://syung@127.0.0.1:1/syung", self.dest, TODAY, "false")
        self.assertEqual(list(self.dest.iterdir()), [])

    def test_backup_all_dumps_and_prunes(self):
        store = self.open_store()
        store.find_or_create_user("kakao", "1", "슝", NOW)
        self.dest.mkdir(parents=True)
        (self.dest / "members-20261001.sqlite3.gz").write_bytes(b"x")   # 옮기기 전 SQLite 사본도 14일 뒤 지운다
        config = MemberConfig(db_file=self.base / "members.sqlite3", database_url=store.url)
        lines = backup_all(config, self.dest, TODAY, pg_dump=self.pg_dump)
        self.assertTrue(lines[0].startswith(f"백업 {self.dest / 'members-20261027.dump'}"), lines)
        self.assertEqual(sorted(path.name for path in self.dest.iterdir()), ["members-20261027.dump"])

    def test_prune_keeps_14_days_and_other_files(self):
        self.dest.mkdir(parents=True)
        for name in ("members-20261012.dump", "members-20261012.sqlite3.gz", "members-20261013.dump", "members-20261026.dump",
                     "members-20261399.dump", "notes.txt", "members-20261001.sqlite3", "members-20261001.dump.tmp"):
            (self.dest / name).write_bytes(b"x")
        removed = prune(self.dest, TODAY)
        self.assertEqual(sorted(path.name for path in removed), ["members-20261012.dump", "members-20261012.sqlite3.gz"])
        self.assertTrue((self.dest / "members-20261013.dump").exists())   # 딱 14일 전은 남긴다
        for name in ("notes.txt", "members-20261001.sqlite3", "members-20261001.dump.tmp"):
            self.assertTrue((self.dest / name).exists(), name)

    def test_password_goes_to_the_environment_not_arguments(self):
        env = pg_env("postgresql://syung:p%40ss%2Fword@127.0.0.1:5433/syung?sslmode=disable")
        self.assertEqual((env["PGHOST"], env["PGPORT"], env["PGUSER"], env["PGPASSWORD"], env["PGDATABASE"], env["PGSSLMODE"]),
                         ("127.0.0.1", "5433", "syung", "p@ss/word", "syung", "disable"))
        with self.assertRaises(ValueError) as bad:
            pg_env("mysql://syung:secret@127.0.0.1/syung")
        self.assertNotIn("secret", str(bad.exception), "오류 글에 비밀번호를 싣지 않는다")
        # libpq 처럼 ?dbname= 이 경로를 이긴다 — 서버가 붙는 DB 와 같은 곳을 덤프한다
        self.assertEqual(pg_env("postgresql://syung@127.0.0.1:5433/postgres?dbname=syung")["PGDATABASE"], "syung")
        for bad_url in ("postgresql://syung:secret@127.0.0.1:5433/syung?nosuch=1", "postgresql://syung:secret@127.0.0.1:5433"):
            with self.assertRaises(ValueError) as bad:
                pg_env(bad_url)
            self.assertNotIn("secret", str(bad.exception))

    def test_units(self):
        service = (ROOT / "server/subway-member-backup.service").read_text()
        timer = (ROOT / "server/subway-member-backup.timer").read_text()
        self.assertIn("ExecStart=/usr/bin/python3 -m server.jobs.member_backup", service)
        self.assertIn("WorkingDirectory=/root/syung", service)
        self.assertIn("EnvironmentFile=-/etc/subway-live.env", service)   # SYUNG_MEMBER_DATABASE_URL 이 여기 있다
        self.assertIn("OnCalendar=*-*-* 03:30:00 Asia/Seoul", timer)
        self.assertIn("Persistent=true", timer)


if __name__ == "__main__":
    unittest.main()
