"""회원 DB 시험용 Postgres(2026-12-10 회원 DB 를 Postgres 로 옮김). 시험 하나마다 새 스키마를 만들어 주고 끝나면 지운다.

어느 Postgres 를 쓰나(차례대로):
1. 환경 변수 SYUNG_TEST_DATABASE_URL(CI 의 postgres:16 서비스) — 주소가 있는데 못 붙으면 시험이 실패한다(조용히 건너뛰지 않는다).
2. root 가 아니고 initdb 가 있으면(맥 brew postgresql@16 · 리눅스 postgresql) 임시 폴더에 작은 클러스터를 띄운다 — 유닉스 소켓만
   (포트를 안 연다 · 서버의 5432 · 5433 과 안 부딪힌다). 프로세스가 끝나면 끄고 지운다.
3. 둘 다 아니면 회원 DB 시험을 건너뛴다 — 서버 배포 시험(root · 2026-12-10 결정 d3)이 여기다. 운영 DB 에는 절대 붙지 않는다.
"""
from __future__ import annotations

import atexit
import contextlib
import glob
import os
import shutil
import subprocess
import tempfile
import unittest
import uuid
from urllib.parse import quote

_state: dict[str, str | None] = {}


def pg_bin(name: str) -> str | None:
    """Postgres 명령(initdb · pg_ctl · pg_dump) 경로 — 서버와 같은 16판이 먼저: 맥 brew postgresql@16, 리눅스 /usr/lib/postgresql/*/bin,
    그다음 PATH(다른 판일 수 있다)."""
    for folder in ["/opt/homebrew/opt/postgresql@16/bin", "/usr/local/opt/postgresql@16/bin",
                   *sorted(glob.glob("/usr/lib/postgresql/*/bin"), reverse=True)]:
        path = os.path.join(folder, name)
        if os.access(path, os.X_OK):
            return path
    return shutil.which(name)


def _start_cluster() -> str | None:
    initdb, pg_ctl = pg_bin("initdb"), pg_bin("pg_ctl")
    if initdb is None or pg_ctl is None or os.geteuid() == 0:
        return None
    base = tempfile.mkdtemp(prefix="syungpg")
    data, socket = os.path.join(base, "data"), os.path.join(base, "sock")
    os.mkdir(socket, 0o700)
    quiet = {"stdout": subprocess.DEVNULL, "stderr": subprocess.STDOUT, "check": True}
    subprocess.run([initdb, "-D", data, "-U", "postgres", "--auth=trust", "--no-sync", "-E", "UTF8", "--locale=C"], **quiet)
    options = f"-c listen_addresses='' -k {socket} -c fsync=off -c full_page_writes=off"
    subprocess.run([pg_ctl, "-D", data, "-o", options, "-l", os.path.join(base, "log"), "-w", "start"], **quiet)

    def stop() -> None:
        subprocess.run([pg_ctl, "-D", data, "-m", "immediate", "stop"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        shutil.rmtree(base, ignore_errors=True)
    atexit.register(stop)
    return f"postgresql://postgres@/postgres?host={quote(socket, safe='')}"


def base_url() -> str | None:
    """쓸 Postgres 주소(없으면 None — 시험을 건너뛴다). 한 프로세스에 한 번만 띄운다."""
    if "url" not in _state:
        _state["url"] = os.environ.get("SYUNG_TEST_DATABASE_URL") or _start_cluster()
    return _state["url"]


def _admin(url: str, sql: str) -> None:
    import psycopg
    with psycopg.connect(url, autocommit=True, connect_timeout=10) as conn:
        conn.execute(sql)  # type: ignore[arg-type]  # 시험 코드 — 스키마 이름은 여기서 만든 것


def fresh_url(case: unittest.TestCase) -> str:
    """새 빈 스키마를 가리키는 주소(search_path) — 시험이 끝나면 스키마째 지운다. Postgres 가 없으면 이 시험을 건너뛴다."""
    url = base_url()
    if url is None:
        raise unittest.SkipTest("회원 DB 시험용 Postgres 없음(SYUNG_TEST_DATABASE_URL · initdb)")
    try:
        import psycopg  # noqa: F401
    except ImportError as error:
        raise unittest.SkipTest("psycopg 없음") from error
    schema = f"t_{uuid.uuid4().hex[:16]}"
    _admin(url, f"CREATE SCHEMA {schema}")
    case.addCleanup(_admin, url, f"DROP SCHEMA {schema} CASCADE")
    joiner = "&" if "?" in url else "?"
    return f"{url}{joiner}options={quote(f'-csearch_path={schema}', safe='')}"


@contextlib.contextmanager
def connect(url: str):
    """시험이 DB 를 직접 들여다볼 때(줄 고치기 · 세기). 행은 튜플(옛 sqlite3 시험과 같게) · 자리표는 %s."""
    import psycopg
    with psycopg.connect(url, autocommit=True) as conn:
        yield conn


def store(case: unittest.TestCase, db_file):
    """새 스키마의 MemberStore(사진 폴더 자리 = db_file 옆)."""
    from server.store.members import MemberStore
    return MemberStore(fresh_url(case), db_file)


def columns_sql(table: str) -> str:
    """옛 PRAGMA table_info 자리: (차례, 칸 이름, 타입, NOT NULL) 줄들을 칸 차례대로."""
    return ("SELECT ordinal_position - 1, column_name, upper(data_type), (is_nullable = 'NO')::int FROM information_schema.columns "
            f"WHERE table_schema=current_schema() AND table_name='{table}' ORDER BY ordinal_position")


def closed_url() -> str:
    """붙을 수 없는 주소(DB 고장 흉내 — 닫힌 포트)."""
    return "postgresql://syung@127.0.0.1:1/syung?connect_timeout=2"
