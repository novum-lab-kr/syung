"""회원 DB(SQLite 파일 하나): 회원 · 로그인 제공자 연결 · 세션(기기 종류 · 마지막 사용) · 승차권 · 날짜별 사용 횟수 · 위치 동의 기록 · 타고 가기 위치 공유. SQL 은 여기에만 둔다.

표 설계 · 마이그레이션 차례는 계획서 3-1 과 같다. 새 칸 · 새 표는 MIGRATIONS 끝에 번호를 하나 더해 붙인다
(지난 번호의 SQL 은 고치지 않는다 — 운영 DB 는 그 번호까지 이미 돌았다).
연결은 부를 때마다 새로 연다(ThreadingHTTPServer 의 스레드마다 다르다). 쓰기는 한 잠금으로 줄을 세운다.
"""
from __future__ import annotations

import os
import sqlite3
import threading
from collections.abc import Callable
from pathlib import Path
from typing import Any, TypeVar, cast

MIGRATIONS: list[tuple[int, str]] = [
    (1, """
        CREATE TABLE users (
            id INTEGER PRIMARY KEY,
            display_name TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );
        CREATE TABLE identities (
            provider TEXT NOT NULL,
            subject TEXT NOT NULL,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at INTEGER NOT NULL,
            PRIMARY KEY (provider, subject)
        );
        CREATE INDEX identities_user ON identities(user_id);
        CREATE TABLE sessions (
            token_hash TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at INTEGER NOT NULL,
            expires_at INTEGER NOT NULL
        );
        CREATE INDEX sessions_user ON sessions(user_id);
        CREATE TABLE commute (
            user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            home_name TEXT, home_lat REAL, home_lng REAL,
            work_name TEXT, work_lat REAL, work_lng REAL,
            leave_at TEXT, back_at TEXT,
            days TEXT NOT NULL DEFAULT '',
            updated_at INTEGER NOT NULL
        );
    """),
    # 2(2026-10-27): 출퇴근 한 줄(commute) → 승차권 여러 장(tickets). 한 장 = 출발지 → 도착지 · 출발 시각 · 타는 날.
    # 옛 줄은 장소와 시각이 다 있을 때만 '출근'(집 → 회사) · '퇴근'(회사 → 집) 승차권으로 옮기고 commute 표는 지운다.
    (2, """
        CREATE TABLE tickets (
            id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            from_name TEXT NOT NULL, from_lat REAL NOT NULL, from_lng REAL NOT NULL,
            to_name TEXT NOT NULL, to_lat REAL NOT NULL, to_lng REAL NOT NULL,
            depart_at TEXT NOT NULL,
            days TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE INDEX tickets_user ON tickets(user_id);
        INSERT INTO tickets (user_id, name, from_name, from_lat, from_lng, to_name, to_lat, to_lng, depart_at, days, created_at, updated_at)
            SELECT user_id, '출근', home_name, home_lat, home_lng, work_name, work_lat, work_lng, leave_at, days, updated_at, updated_at
            FROM commute WHERE home_name IS NOT NULL AND work_name IS NOT NULL AND leave_at IS NOT NULL;
        INSERT INTO tickets (user_id, name, from_name, from_lat, from_lng, to_name, to_lat, to_lng, depart_at, days, created_at, updated_at)
            SELECT user_id, '퇴근', work_name, work_lat, work_lng, home_name, home_lat, home_lng, back_at, days, updated_at, updated_at
            FROM commute WHERE home_name IS NOT NULL AND work_name IS NOT NULL AND back_at IS NOT NULL;
        DROP TABLE commute
    """),
    # 3(2026-10-27): 발권할 때 고른 경로(길찾기 결과 한 개를 줄인 JSON). 옛 승차권은 NULL — 뒷면은 그때 길을 찾는다.
    (3, """
        ALTER TABLE tickets ADD COLUMN route TEXT
    """),
    # 4(2026-10-27): 관리자 열람 · 조치 기록(장소 보기 · 강제 로그아웃 · 탈퇴 처리). 회원을 지워도 기록은 남게 user_id 는 외래 키가 아니다.
    # 관리자 IP · 검색어 · 토큰은 남기지 않는다(무엇을 · 언제 · 누구에게 · 왜만).
    (4, """
        CREATE TABLE admin_log (
            id INTEGER PRIMARY KEY,
            at INTEGER NOT NULL,
            action TEXT NOT NULL,
            user_id INTEGER NOT NULL,
            reason TEXT NOT NULL
        );
        CREATE INDEX admin_log_user ON admin_log(user_id, at)
    """),
    # 5(2026-10-27): 날짜별 탈퇴 수(한국 날짜 · 사유별 수만). 누가 탈퇴했는지 알 수 있는 값(회원번호 · 닉네임 · 가입일)은 넣지 않는다.
    # reason: self(본인 탈퇴) · kakao_unlink(카카오 연결 해제 웹훅) · admin(관리자 탈퇴 처리).
    (5, """
        CREATE TABLE withdraw_stats (
            day TEXT NOT NULL,
            reason TEXT NOT NULL CHECK (reason IN ('self', 'kakao_unlink', 'admin')),
            count INTEGER NOT NULL,
            PRIMARY KEY (day, reason)
        )
    """),
    # 6(2026-10-27): 프로필 사진 · 캐릭터. NULL = 기본 캐릭터, 'character:<이름>' · 'photo:<파일 이름>'(사진은 config.avatar_dir).
    # 닉네임은 그대로 display_name — 회원이 고치면 그 값이 남고, 다시 로그인해도 제공자 닉네임으로 덮지 않는다(find_or_create_user).
    (6, """
        ALTER TABLE users ADD COLUMN avatar TEXT
    """),
    # 7(2026-10-27): 로그인 기기 관리 · 내 통계(계획서 D2 · D3 · D4).
    # sessions.device: 로그인할 때 브라우저 정보에서 뽑은 기기 종류 'iphone/safari' 처럼(원문 · IP 는 저장하지 않는다, 모르면 '').
    # sessions.used_at: 마지막으로 쓴 시각(services 가 일정 간격 이상일 때만 고쳐 쓴다). 옛 세션은 만든 시각으로 채운다.
    # usage_daily: 회원 · 한국 날짜 · 종류별 사용 횟수만(위치 · 검색어 · 시각 없음). 1년 지난 날짜 줄은 매일 지운다(prune_usage).
    (7, """
        ALTER TABLE sessions ADD COLUMN device TEXT NOT NULL DEFAULT '';
        ALTER TABLE sessions ADD COLUMN used_at INTEGER NOT NULL DEFAULT 0;
        UPDATE sessions SET used_at=created_at;
        CREATE TABLE usage_daily (
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            day TEXT NOT NULL,
            kind TEXT NOT NULL CHECK (kind IN ('open', 'route', 'ticket')),
            count INTEGER NOT NULL,
            PRIMARY KEY (user_id, day, kind)
        );
        CREATE INDEX usage_daily_day ON usage_daily(day)
    """),
    # 8(2026-10-29): 승차권 경유지(사용자 결정 A — 경로 고르기에서 '○○ 거쳐서'로 찾은 길). 셋 다 NULL 이면 경유지 없음 — 옛 승차권은 그대로.
    # 다시 찾을 때(뒷면 첫 줄 · 지도에서 보기) 같은 경유지로 물어야 같은 길이 나온다.
    (8, """
        ALTER TABLE tickets ADD COLUMN via_name TEXT;
        ALTER TABLE tickets ADD COLUMN via_lat REAL;
        ALTER TABLE tickets ADD COLUMN via_lng REAL
    """),
    # 9(2026-10-30): 앱 로그인 세션 표시(사용자 결정 — 앱 세션만 쓸 때마다 30일 연장 · 웹은 만든 때부터 30일 고정 그대로).
    # 옛 세션은 모두 웹(0).
    (9, """
        ALTER TABLE sessions ADD COLUMN app INTEGER NOT NULL DEFAULT 0
    """),
    # 10(2026-12-01): 위치기반서비스 이용 동의 · 철회 기록(로그인 회원만 — 익명은 기기에만). 덮어쓰지 않고 쌓는다(언제 동의 · 철회했나).
    # at: 기기에서 동의 · 철회한 시각(유닉스 초) · recorded_at: 서버가 받은 시각. terms_version: 그때 약관 버전(모르면 NULL — 기기 기록을 올린 것).
    # 지금 상태는 그 회원의 마지막 줄(id 가 가장 큰 줄). 회원을 지우면 같이 지운다(ON DELETE CASCADE).
    (10, """
        CREATE TABLE location_consents (
            id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            action TEXT NOT NULL CHECK (action IN ('agree', 'withdraw')),
            at INTEGER NOT NULL,
            terms_version TEXT,
            source TEXT NOT NULL CHECK (source IN ('web', 'app')),
            recorded_at INTEGER NOT NULL
        );
        CREATE INDEX location_consents_user ON location_consents(user_id, id)
    """),
    # 11(2026-12-02): 개발자 회원 표시(관리 화면에서 켜고 끈다 · 사용자 결정 D1 — 설정 SYUNG_DEVELOPER_IDS 와 둘 다 인정).
    # 0 = 아님 · 1 = 관리 화면에서 개발자로 지정. 설정으로 된 개발자는 여기 적지 않는다(services 가 둘을 합쳐 본다).
    (11, """
        ALTER TABLE users ADD COLUMN developer INTEGER NOT NULL DEFAULT 0
    """),
    # 12(2026-12-04): 타고 가기 위치 공유 링크(계획서 20261204 D1~D7). 좌표는 없다 — 맡긴 길(구간 · 역 번호 · 계획 시각)과 지금 자리만.
    # id_hash: 링크 번호의 SHA-256(번호 원문은 저장하지 않는다 — 세션과 같은 틀). request: 맡기기 본문 JSON(to · plan · leg · step · trainNo) ·
    # ref_at: 그 본문의 「HH:MM」을 읽은 기준 시각. leg · step · train: 서버가 따라간 지금 자리(다시 켜면 여기서 잇는다).
    # 끝나면(도착 · 끄기 · 만료 · 새 공유) ended_at · end_reason 을 적고 request 를 비운다 — 줄은 하루 뒤 지운다(prune_ride_shares).
    # (2026-12-07 덧붙임 · SQL 은 그대로: 도착은 받는 화면이 전체 경로를 30분 보이게 request 를 남겼다가 clear_arrived_ride_shares 로 비운다.)
    (12, """
        CREATE TABLE ride_shares (
            id_hash TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            request TEXT NOT NULL,
            ref_at INTEGER NOT NULL,
            leg INTEGER NOT NULL DEFAULT 0,
            step TEXT NOT NULL DEFAULT 'walk',
            train TEXT,
            created_at INTEGER NOT NULL,
            expires_at INTEGER NOT NULL,
            ended_at INTEGER,
            end_reason TEXT CHECK (end_reason IN ('arrived', 'stopped', 'expired', 'replaced'))
        );
        CREATE INDEX ride_shares_user ON ride_shares(user_id, ended_at)
    """),
]
KST_SECONDS = 9 * 3600   # 날짜별 가입 · 탈퇴 수는 한국 날짜로 센다
ADMIN_LOG_AGE = 365 * 86400   # 관리 기록은 1년 보관 후 파기(사용자 2026-10-27 — 개인정보처리방침 8절)
USAGE_DAYS = 365   # 날짜별 사용 횟수는 1년(오늘 포함 365일) 보관(계획서 D4)

TICKET_COLUMNS = ("name", "from_name", "from_lat", "from_lng", "to_name", "to_lat", "to_lng", "depart_at", "days", "route",
                  "via_name", "via_lat", "via_lng")


def _log(conn: sqlite3.Connection, at: int, action: str, user_id: int, reason: str) -> None:
    """관리 기록 한 줄. 1년 지난 기록은 새로 쓸 때 같이 지운다(세션과 같은 틀)."""
    conn.execute("DELETE FROM admin_log WHERE at<=?", (at - ADMIN_LOG_AGE,))
    conn.execute("INSERT INTO admin_log (at, action, user_id, reason) VALUES (?, ?, ?, ?)", (at, action, user_id, reason))


def _count_withdraw(conn: sqlite3.Connection, at: int, reason: str) -> None:
    """그 한국 날짜 · 사유의 탈퇴 수를 1 올린다. 회원을 지우는 같은 트랜잭션 안에서만 부른다."""
    conn.execute("INSERT INTO withdraw_stats (day, reason, count) VALUES (date(?, 'unixepoch'), ?, 1) "
                 "ON CONFLICT (day, reason) DO UPDATE SET count=count+1", (at + KST_SECONDS, reason))


_T = TypeVar("_T")   # _write 가 돌려주는 것 = work 가 돌려주는 것

class MemberStore:
    def __init__(self, path: Path):
        self.path = Path(path)
        self._lock = threading.Lock()
        self._ready = False

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.path, timeout=5, isolation_level=None)   # 트랜잭션은 BEGIN 으로 직접
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        return conn

    def open(self) -> None:
        """파일이 없으면 0600 으로 만들고, 아직 안 돈 마이그레이션을 차례로 돌린다. 폴더가 없으면 OSError."""
        with self._lock:
            if self._ready:
                return
            if not self.path.exists():
                fd = os.open(self.path, os.O_CREAT | os.O_WRONLY, 0o600)   # 처음부터 주인만 읽게(umask 와 상관없이)
                os.close(fd)
            conn = self._connect()
            try:
                conn.execute("PRAGMA journal_mode=WAL")
                conn.execute("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)")
                row = conn.execute("SELECT version FROM schema_version").fetchone()
                current = row["version"] if row else 0
                if row is None:
                    conn.execute("INSERT INTO schema_version (version) VALUES (0)")
                for number, sql in MIGRATIONS:
                    if number <= current:
                        continue
                    conn.execute("BEGIN")
                    try:
                        for statement in (part.strip() for part in sql.split(";")):
                            if statement:
                                conn.execute(statement)
                        conn.execute("UPDATE schema_version SET version=?", (number,))
                        conn.execute("COMMIT")
                    except sqlite3.Error:
                        conn.execute("ROLLBACK")
                        raise
            finally:
                conn.close()
            self._ready = True

    def schema_version(self) -> int:
        self.open()
        conn = self._connect()
        try:
            return conn.execute("SELECT version FROM schema_version").fetchone()["version"]
        finally:
            conn.close()

    def _write(self, work: Callable[[sqlite3.Connection], _T]) -> _T:
        """work(conn) 을 한 트랜잭션으로. 쓰기는 한 번에 하나."""
        self.open()
        with self._lock:
            conn = self._connect()
            try:
                conn.execute("BEGIN IMMEDIATE")
                try:
                    result = work(conn)
                    conn.execute("COMMIT")
                    return result
                except BaseException:
                    conn.execute("ROLLBACK")
                    raise
            finally:
                conn.close()

    def _read(self, sql: str, args: tuple[Any, ...]) -> sqlite3.Row | None:
        self.open()
        conn = self._connect()
        try:
            return conn.execute(sql, args).fetchone()
        finally:
            conn.close()

    # ---- 회원 ----
    def find_or_create_user(self, provider: str, subject: str, display_name: str, now: int) -> tuple[int, bool]:
        """제공자 회원번호로 찾고, 없으면 회원 + 연결을 만든다 → (회원 번호, 새로 만들었나). 이름은 처음 만들 때만 쓴다."""
        def work(conn: sqlite3.Connection) -> tuple[int, bool]:
            row = conn.execute("SELECT user_id FROM identities WHERE provider=? AND subject=?", (provider, subject)).fetchone()
            if row:
                return row["user_id"], False
            user_id = cast("int", conn.execute("INSERT INTO users (display_name, created_at) VALUES (?, ?)", (display_name, now)).lastrowid)
            conn.execute("INSERT INTO identities (provider, subject, user_id, created_at) VALUES (?, ?, ?, ?)",
                         (provider, subject, user_id, now))
            return user_id, True
        return self._write(work)

    def user(self, user_id: int) -> dict[str, Any] | None:
        row = self._read("SELECT u.id, u.display_name, u.avatar, u.developer, (SELECT provider FROM identities WHERE user_id=u.id "
                         "ORDER BY created_at LIMIT 1) AS provider FROM users u WHERE u.id=?", (user_id,))
        return dict(row) if row else None

    def set_name(self, user_id: int, name: str) -> bool:
        """닉네임을 바꾼다 → 그 회원이 있었나."""
        return self._write(lambda conn: conn.execute("UPDATE users SET display_name=? WHERE id=?", (name, user_id)).rowcount > 0)

    def set_avatar(self, user_id: int, value: str | None) -> tuple[bool, str | None]:
        """프로필 사진 · 캐릭터를 바꾼다 → (그 회원이 있었나, 바꾸기 전 값). 앞 사진 파일은 부르는 쪽이 지운다."""
        def work(conn: sqlite3.Connection) -> tuple[bool, str | None]:
            row = conn.execute("SELECT avatar FROM users WHERE id=?", (user_id,)).fetchone()
            if row is None:
                return False, None
            conn.execute("UPDATE users SET avatar=? WHERE id=?", (value, user_id))
            return True, row["avatar"]
        return self._write(work)

    def avatars_in_use(self) -> set[str]:
        """지금 회원이 쓰는 avatar 값 모두(남은 사진 파일 정리용)."""
        return {row["avatar"] for row in self._all("SELECT avatar FROM users WHERE avatar IS NOT NULL", ())}

    @staticmethod
    def avatars_in_file(path: Path) -> set[str]:
        """다른 DB 파일(백업 사본)의 avatar 값 모두 — 읽기만(immutable: 잠금 · WAL 파일을 만들지 않는다)."""
        conn = sqlite3.connect(f"file:{Path(path).resolve()}?immutable=1", uri=True)
        try:
            return {row[0] for row in conn.execute("SELECT avatar FROM users WHERE avatar IS NOT NULL")}
        finally:
            conn.close()

    def delete_user(self, user_id: int, now: int) -> dict[str, Any] | None:
        """회원과 그 사람의 연결 · 세션 · 승차권 · 사용 횟수 · 위치 동의 기록를 모두 지우고(ON DELETE CASCADE) 오늘 본인 탈퇴 수를 1 올린다
        → {'avatar': 지운 회원의 avatar 값}(사진 파일은 부르는 쪽이 지운다) · 없던 회원이면 None."""
        def work(conn: sqlite3.Connection) -> dict[str, Any] | None:
            row = conn.execute("SELECT avatar FROM users WHERE id=?", (user_id,)).fetchone()
            if row is None:
                return None
            conn.execute("DELETE FROM users WHERE id=?", (user_id,))
            _count_withdraw(conn, now, "self")
            return {"avatar": row["avatar"]}
        return self._write(work)

    def delete_identity_user(self, provider: str, subject: str, now: int) -> dict[str, Any] | None:
        """제공자 회원번호의 회원을 지운다(delete_user 와 같은 DELETE — 연결 · 세션 · 승차권 · 사용 횟수 · 위치 동의 기록는 ON DELETE CASCADE)
        → {'avatar': …} · 없던 회원이면 None. 지웠으면 오늘 카카오 연결 해제 탈퇴 수를 1 올린다(제공자는 카카오만 부른다)."""
        def work(conn: sqlite3.Connection) -> dict[str, Any] | None:
            row = conn.execute("SELECT u.id, u.avatar FROM users u JOIN identities i ON i.user_id=u.id "
                               "WHERE i.provider=? AND i.subject=?", (provider, subject)).fetchone()
            if row is None:
                return None
            conn.execute("DELETE FROM users WHERE id=?", (row["id"],))
            _count_withdraw(conn, now, f"{provider}_unlink")
            return {"avatar": row["avatar"]}
        return self._write(work)

    # ---- 세션 ----
    def add_session(self, token_hash: str, user_id: int, now: int, expires_at: int, device: str = "", app: bool = False) -> None:
        """app: 앱 로그인 세션(touch_session 이 끝나는 시각을 민다)."""
        def work(conn: sqlite3.Connection) -> None:
            conn.execute("DELETE FROM sessions WHERE expires_at<=?", (now,))   # 끝난 것은 새로 만들 때 같이 치운다
            conn.execute("INSERT INTO sessions (token_hash, user_id, created_at, expires_at, device, used_at, app) "
                         "VALUES (?, ?, ?, ?, ?, ?, ?)", (token_hash, user_id, now, expires_at, device, now, int(app)))
        self._write(work)

    def session_user(self, token_hash: str, now: int) -> tuple[int, int] | None:
        """살아 있는 세션 → (회원 번호, 마지막 사용 시각). 없거나 끝났으면 None."""
        row = self._read("SELECT user_id, used_at FROM sessions WHERE token_hash=? AND expires_at>?", (token_hash, now))
        return (row["user_id"], row["used_at"]) if row else None

    def touch_session(self, token_hash: str, now: int, app_expires_at: int) -> None:
        """마지막 사용 시각을 now 로(부르는 쪽이 간격을 보고 가끔만 부른다). 앱 세션이면 끝나는 시각도 app_expires_at 으로 민다
        (줄이지는 않는다 · 웹 세션은 그대로)."""
        self._write(lambda conn: conn.execute(
            "UPDATE sessions SET used_at=?, expires_at=CASE WHEN app=1 AND expires_at<? THEN ? ELSE expires_at END "
            "WHERE token_hash=? AND used_at<?", (now, app_expires_at, app_expires_at, token_hash, now)))

    def delete_session(self, token_hash: str) -> None:
        self._write(lambda conn: conn.execute("DELETE FROM sessions WHERE token_hash=?", (token_hash,)))

    def sessions(self, user_id: int, now: int) -> list[dict[str, Any]]:
        """그 회원의 살아 있는 세션(token_hash · device · created_at · used_at) — 최근에 쓴 차례."""
        return self._all("SELECT token_hash, device, created_at, used_at FROM sessions WHERE user_id=? AND expires_at>? "
                         "ORDER BY used_at DESC, created_at DESC", (user_id, now))

    def delete_user_session(self, user_id: int, token_hash: str) -> bool:
        """그 회원의 세션 하나를 지운다 → 지웠나(남의 세션 · 없는 세션이면 False)."""
        return self._write(lambda conn: conn.execute("DELETE FROM sessions WHERE token_hash=? AND user_id=?",
                                                     (token_hash, user_id)).rowcount > 0)

    def delete_other_sessions(self, user_id: int, keep_hash: str) -> int:
        """그 회원의 세션 중 keep_hash 아닌 것을 모두 지운다 → 지운 수."""
        return self._write(lambda conn: conn.execute("DELETE FROM sessions WHERE user_id=? AND token_hash<>?",
                                                     (user_id, keep_hash)).rowcount)

    # ---- 날짜별 사용 횟수(내 통계) ----
    def count_usage(self, user_id: int, now: int, kind: str, most: int) -> None:
        """그 회원 · 오늘(한국 날짜) · 종류의 횟수를 1 올린다(most 까지만). 회원이 없으면(그사이 탈퇴) 아무것도 안 한다."""
        def work(conn: sqlite3.Connection) -> None:
            if conn.execute("SELECT 1 FROM users WHERE id=?", (user_id,)).fetchone() is None:
                return
            conn.execute("INSERT INTO usage_daily (user_id, day, kind, count) VALUES (?, date(?, 'unixepoch'), ?, 1) "
                         "ON CONFLICT (user_id, day, kind) DO UPDATE SET count=count+1 WHERE count<?",
                         (user_id, now + KST_SECONDS, kind, most))
        self._write(work)

    def usage(self, user_id: int, first_day: str) -> list[dict[str, Any]]:
        """first_day('YYYY-MM-DD') 부터의 그 회원 사용 횟수 줄(day · kind · count) — 날짜 차례."""
        return self._all("SELECT day, kind, count FROM usage_daily WHERE user_id=? AND day>=? ORDER BY day, kind",
                         (user_id, first_day))

    def prune_usage(self, now: int) -> int:
        """보관 기간(USAGE_DAYS)이 지난 날짜 줄을 모두 지운다 → 지운 수. 하루 백업(jobs/member_backup.py)이 매일 부른다."""
        return self._write(lambda conn: conn.execute(
            "DELETE FROM usage_daily WHERE day<date(?, 'unixepoch', ?)",
            (now + KST_SECONDS, f"-{USAGE_DAYS - 1} days")).rowcount)

    # ---- 위치 동의 기록 ----
    def add_location_consent(self, user_id: int, record: dict[str, Any], now: int, *, only_first: bool, keep: int) -> bool:
        """동의 · 철회 한 줄을 쌓는다(record: action · at · terms_version · source) → 적었나.
        only_first: 그 회원 기록이 하나도 없을 때만 적는다(기기에 있던 동의를 올릴 때). 회원이 없으면(그사이 탈퇴) 안 적는다.
        한 회원 줄이 keep 개를 넘으면 오래된 줄부터 지운다(장난 요청으로 줄이 끝없이 늘지 않게)."""
        def work(conn: sqlite3.Connection) -> bool:
            if conn.execute("SELECT 1 FROM users WHERE id=?", (user_id,)).fetchone() is None:
                return False
            if only_first and conn.execute("SELECT 1 FROM location_consents WHERE user_id=? LIMIT 1", (user_id,)).fetchone():
                return False
            conn.execute("INSERT INTO location_consents (user_id, action, at, terms_version, source, recorded_at) VALUES (?, ?, ?, ?, ?, ?)",
                         (user_id, record["action"], record["at"], record["terms_version"], record["source"], now))
            conn.execute("DELETE FROM location_consents WHERE user_id=? AND id NOT IN "
                         "(SELECT id FROM location_consents WHERE user_id=? ORDER BY id DESC LIMIT ?)", (user_id, user_id, keep))
            return True
        return self._write(work)

    def location_consents(self, user_id: int) -> list[dict[str, Any]]:
        """그 회원의 동의 · 철회 기록(action · at · terms_version · source · recorded_at) — 최근 것 먼저."""
        return self._all("SELECT action, at, terms_version, source, recorded_at FROM location_consents WHERE user_id=? "
                         "ORDER BY id DESC", (user_id,))

    # ---- 타고 가기 위치 공유(services/ride_share.py) ----
    def add_ride_share(self, id_hash: str, user_id: int, request: str, ref_at: int, progress: tuple[int, str, str | None],
                       now: int, expires_at: int) -> bool:
        """새 공유 한 줄 — 그 회원의 끝나지 않은 공유는 'replaced' 로 끝낸다(한 사람에 하나). 회원이 없으면(그사이 탈퇴) 안 적고 False."""
        def work(conn: sqlite3.Connection) -> bool:
            if conn.execute("SELECT 1 FROM users WHERE id=?", (user_id,)).fetchone() is None:
                return False
            conn.execute("UPDATE ride_shares SET ended_at=?, end_reason='replaced', request='' WHERE user_id=? AND ended_at IS NULL",
                         (now, user_id))
            conn.execute("INSERT INTO ride_shares (id_hash, user_id, request, ref_at, leg, step, train, created_at, expires_at) "
                         "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", (id_hash, user_id, request, ref_at, *progress, now, expires_at))
            return True
        return self._write(work)

    def update_ride_share(self, id_hash: str, request: str, ref_at: int, progress: tuple[int, str, str | None]) -> bool:
        """보낸 사람이 길 · 자리를 바로잡았다(끝나지 않은 줄만)."""
        return self._write(lambda conn: conn.execute(
            "UPDATE ride_shares SET request=?, ref_at=?, leg=?, step=?, train=? WHERE id_hash=? AND ended_at IS NULL",
            (request, ref_at, *progress, id_hash)).rowcount > 0)

    def save_ride_share_progress(self, rows: list[tuple[int, str, str | None, str]]) -> None:
        """서버가 따라간 자리 (leg, step, train, id_hash) 여럿을 한 번에."""
        if rows:
            self._write(lambda conn: conn.executemany(
                "UPDATE ride_shares SET leg=?, step=?, train=? WHERE id_hash=? AND ended_at IS NULL", rows))

    def end_ride_share(self, id_hash: str, now: int, reason: str, *, keep_request: bool = False) -> bool:
        """끝낸다(이미 끝났으면 그대로) — 맡긴 길은 지운다. keep_request 면 남긴다(도착 — 뒤에 clear_arrived_ride_shares 가 비운다)."""
        sql = ("UPDATE ride_shares SET ended_at=?, end_reason=? WHERE id_hash=? AND ended_at IS NULL" if keep_request
               else "UPDATE ride_shares SET ended_at=?, end_reason=?, request='' WHERE id_hash=? AND ended_at IS NULL")
        return self._write(lambda conn: conn.execute(sql, (now, reason, id_hash)).rowcount > 0)

    def clear_arrived_ride_shares(self, before: int) -> int:
        """도착으로 끝난 지 before 보다 오래된 줄의 남긴 길을 비운다 → 비운 수."""
        return self._write(lambda conn: conn.execute(
            "UPDATE ride_shares SET request='' WHERE end_reason='arrived' AND ended_at < ? AND request != ''", (before,)).rowcount)

    def ride_share(self, id_hash: str) -> dict[str, Any] | None:
        """한 줄(보낸 사람 닉네임 포함) — 없으면 None."""
        row = self._read("SELECT s.*, u.display_name FROM ride_shares s JOIN users u ON u.id=s.user_id WHERE s.id_hash=?", (id_hash,))
        return dict(row) if row else None

    def open_ride_shares(self) -> list[dict[str, Any]]:
        """끝나지 않은 공유 모두(서버를 다시 켤 때 · 차례마다 지워진 줄 맞추기)."""
        return self._all("SELECT s.*, u.display_name FROM ride_shares s JOIN users u ON u.id=s.user_id WHERE s.ended_at IS NULL", ())

    def open_ride_share_ids(self) -> set[str]:
        """끝나지 않은 공유의 id_hash 만(차례마다 — 탈퇴로 지워진 줄을 메모리에서도 뺀다)."""
        return {row["id_hash"] for row in self._all("SELECT id_hash FROM ride_shares WHERE ended_at IS NULL", ())}

    def prune_ride_shares(self, before: int) -> int:
        """끝난 지(끝나지 않았으면 만료가) before 보다 오래된 줄을 지운다 → 지운 수."""
        return self._write(lambda conn: conn.execute(
            "DELETE FROM ride_shares WHERE COALESCE(ended_at, expires_at) < ?", (before,)).rowcount)

    def member_since(self, user_id: int) -> int | None:
        row = self._read("SELECT created_at FROM users WHERE id=?", (user_id,))
        return row["created_at"] if row else None

    def identities(self, user_id: int) -> list[dict[str, Any]]:
        """연결된 로그인 방법(provider · created_at). 제공자 회원번호(subject)는 꺼내지 않는다."""
        return self._all("SELECT provider, created_at FROM identities WHERE user_id=? ORDER BY created_at", (user_id,))

    # ---- 승차권(출발지 → 도착지 · 출발 시각 · 타는 날 · 고른 경로) ----
    def tickets(self, user_id: int) -> list[dict[str, Any]]:
        self.open()
        conn = self._connect()
        try:
            rows = conn.execute(f"SELECT id, {', '.join(TICKET_COLUMNS)} FROM tickets WHERE user_id=? ORDER BY created_at, id",
                                (user_id,)).fetchall()
        finally:
            conn.close()
        return [dict(row) for row in rows]

    def ticket(self, user_id: int, ticket_id: int) -> dict[str, Any] | None:
        row = self._read(f"SELECT id, {', '.join(TICKET_COLUMNS)} FROM tickets WHERE id=? AND user_id=?", (ticket_id, user_id))
        return dict(row) if row else None

    def add_ticket(self, user_id: int, values: dict[str, Any], now: int, limit: int) -> int | None:
        """새 승차권 번호. 이미 limit 장이면 None(만들지 않는다)."""
        def work(conn: sqlite3.Connection) -> int | None:
            count = conn.execute("SELECT count(*) FROM tickets WHERE user_id=?", (user_id,)).fetchone()[0]
            if count >= limit:
                return None
            names = ", ".join(TICKET_COLUMNS)
            marks = ", ".join("?" for _ in TICKET_COLUMNS)
            return conn.execute(f"INSERT INTO tickets (user_id, {names}, created_at, updated_at) VALUES (?, {marks}, ?, ?)",
                                (user_id, *(values[name] for name in TICKET_COLUMNS), now, now)).lastrowid
        return self._write(work)

    def update_ticket(self, user_id: int, ticket_id: int, values: dict[str, Any], now: int) -> bool:
        """그 사람의 승차권이 없으면 False."""
        sets = ", ".join(f"{name}=?" for name in TICKET_COLUMNS)
        return self._write(lambda conn: conn.execute(
            f"UPDATE tickets SET {sets}, updated_at=? WHERE id=? AND user_id=?",
            (*(values[name] for name in TICKET_COLUMNS), now, ticket_id, user_id)).rowcount > 0)

    def delete_ticket(self, user_id: int, ticket_id: int) -> bool:
        return self._write(lambda conn: conn.execute("DELETE FROM tickets WHERE id=? AND user_id=?",
                                                     (ticket_id, user_id)).rowcount > 0)

    # ---- 관리(주인만 — routes/admin.py) ----
    def _all(self, sql: str, args: tuple[Any, ...]) -> list[dict[str, Any]]:
        self.open()
        conn = self._connect()
        try:
            return [dict(row) for row in conn.execute(sql, args).fetchall()]
        finally:
            conn.close()

    def admin_stats(self, since: tuple[int, int, int], first_day: int) -> dict[str, Any]:
        """since: (오늘 · 7일 · 30일 시작 시각), first_day: 날짜별 수를 셀 첫 시각 → 수만(이름 · 장소 없음)."""
        counts = self._read("SELECT count(*) AS total, sum(created_at>=?) AS today, sum(created_at>=?) AS week, "
                            "sum(created_at>=?) AS month FROM users", since)
        counts = cast("sqlite3.Row", counts)   # 수 세기는 늘 한 줄
        providers = self._all("SELECT i.provider, count(*) AS count FROM users u JOIN identities i ON i.rowid="
                              "(SELECT rowid FROM identities WHERE user_id=u.id ORDER BY created_at LIMIT 1) "
                              "GROUP BY i.provider ORDER BY count DESC, i.provider", ())
        daily = self._all("SELECT date(created_at+?, 'unixepoch') AS day, count(*) AS count FROM users "
                          "WHERE created_at>=? GROUP BY day ORDER BY day", (KST_SECONDS, first_day))
        return {"total": counts["total"], "today": counts["today"] or 0, "week": counts["week"] or 0,
                "month": counts["month"] or 0, "providers": providers, "daily": daily}

    def withdraw_stats(self, since: tuple[str, str, str], first_day: str) -> dict[str, Any]:
        """since: (오늘 · 7일 · 30일 시작 날짜 'YYYY-MM-DD'), first_day: 날짜별 수를 셀 첫 날짜 → 탈퇴 수만(누구인지 없음)."""
        counts = self._read("SELECT coalesce(sum(count), 0) AS total, coalesce(sum(CASE WHEN day>=? THEN count END), 0) AS today, "
                            "coalesce(sum(CASE WHEN day>=? THEN count END), 0) AS week, "
                            "coalesce(sum(CASE WHEN day>=? THEN count END), 0) AS month FROM withdraw_stats", since)
        counts = cast("sqlite3.Row", counts)   # 수 세기는 늘 한 줄
        reasons = self._all("SELECT reason, sum(count) AS count FROM withdraw_stats GROUP BY reason "
                            "ORDER BY count DESC, reason", ())
        daily = self._all("SELECT day, sum(count) AS count FROM withdraw_stats WHERE day>=? GROUP BY day ORDER BY day",
                          (first_day,))
        return {"total": counts["total"], "today": counts["today"], "week": counts["week"], "month": counts["month"],
                "reasons": reasons, "daily": daily}

    _MEMBER_ROW = ("SELECT u.id, u.display_name, u.avatar, u.created_at, u.developer, "
                   "(SELECT provider FROM identities WHERE user_id=u.id ORDER BY created_at LIMIT 1) AS provider, "
                   "(SELECT count(*) FROM tickets WHERE user_id=u.id) AS tickets, "
                   "(SELECT max(created_at) FROM sessions WHERE user_id=u.id) AS last_login, "
                   "(SELECT count(*) FROM sessions WHERE user_id=u.id AND expires_at>?) AS sessions, "
                   "(SELECT action FROM location_consents WHERE user_id=u.id ORDER BY id DESC LIMIT 1) AS location_consent FROM users u")

    def admin_members(self, word: str, number: int | None, now: int, offset: int, limit: int) -> tuple[int, list[dict[str, Any]]]:
        """닉네임에 word 가 든 회원 또는 회원번호 number(둘 다 없으면 모두), 새로 가입한 차례 → (모두 몇 명, 그 쪽 줄들)."""
        where, args = "", ()
        if word:
            pattern = "%" + word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
            where, args = " WHERE u.display_name LIKE ? ESCAPE '\\'", (pattern,)
            if number is not None:
                where, args = where + " OR u.id=?", args + (number,)
        total = cast("sqlite3.Row", self._read("SELECT count(*) AS n FROM users u" + where, args))["n"]   # 수 세기는 늘 한 줄
        rows = self._all(self._MEMBER_ROW + where + " ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?",
                         (now, *args, limit, offset))
        return total, rows

    def admin_member(self, user_id: int, now: int) -> dict[str, Any] | None:
        """회원 한 명: 목록 칸 + 연결된 로그인 방법 + 승차권(장소 · 경로 빼고) + 관리 기록. 없으면 None."""
        row = self._read(self._MEMBER_ROW + " WHERE u.id=?", (now, user_id))
        if row is None:
            return None
        member = dict(row)
        member["identities"] = self._all("SELECT provider, created_at FROM identities WHERE user_id=? ORDER BY created_at",
                                          (user_id,))
        member["ticket_rows"] = self._all("SELECT id, name, depart_at, days, route IS NOT NULL AS has_route, created_at, "
                                          "updated_at FROM tickets WHERE user_id=? ORDER BY created_at, id", (user_id,))
        member["log"] = self._all("SELECT at, action, reason FROM admin_log WHERE user_id=? ORDER BY at DESC, id DESC LIMIT 50",
                                  (user_id,))
        member["location_consents"] = self.location_consents(user_id)
        return member

    def prune_admin_log(self, now: int) -> int:
        """1년 지난 관리 기록을 지운다 → 지운 수. 관리 화면을 열 때도 부른다(조치가 한동안 없어도 남지 않게)."""
        return self._write(lambda conn: conn.execute("DELETE FROM admin_log WHERE at<=?", (now - ADMIN_LOG_AGE,)).rowcount)

    def admin_places(self, user_id: int, at: int, reason: str) -> list[dict[str, Any]] | None:
        """승차권 장소(이름 · 좌표)를 꺼내며 같은 트랜잭션에 열람 기록을 남긴다. 회원이 없으면 None(기록 안 남김)."""
        def work(conn: sqlite3.Connection) -> list[dict[str, Any]] | None:
            if conn.execute("SELECT 1 FROM users WHERE id=?", (user_id,)).fetchone() is None:
                return None
            rows = conn.execute("SELECT id, name, from_name, from_lat, from_lng, to_name, to_lat, to_lng FROM tickets "
                                "WHERE user_id=? ORDER BY created_at, id", (user_id,)).fetchall()
            _log(conn, at, "places", user_id, reason)
            return [dict(row) for row in rows]
        return self._write(work)

    def admin_logout(self, user_id: int, at: int, reason: str) -> int | None:
        """그 회원의 세션을 모두 지우고 기록 → 지운 세션 수. 회원이 없으면 None(기록 안 남김)."""
        def work(conn: sqlite3.Connection) -> int | None:
            if conn.execute("SELECT 1 FROM users WHERE id=?", (user_id,)).fetchone() is None:
                return None
            removed = conn.execute("DELETE FROM sessions WHERE user_id=?", (user_id,)).rowcount
            _log(conn, at, "logout", user_id, reason)
            return removed
        return self._write(work)

    def admin_delete(self, user_id: int, at: int, reason: str) -> tuple[dict[str, int], str | None] | None:
        """탈퇴 처리: 회원 탈퇴(delete_user)와 같은 DELETE(연결 · 세션 · 승차권 · 사용 횟수 · 위치 동의 기록는 ON DELETE CASCADE) + 기록 + 오늘 관리자 탈퇴 수 +1
        → (지운 수, 지운 회원의 avatar 값 — 사진 파일은 부르는 쪽이 지운다). 없으면 None."""
        def work(conn: sqlite3.Connection) -> tuple[dict[str, int], str | None] | None:
            row = conn.execute("SELECT avatar FROM users WHERE id=?", (user_id,)).fetchone()
            if row is None:
                return None
            counts = {name: conn.execute(f"SELECT count(*) FROM {name} WHERE user_id=?", (user_id,)).fetchone()[0]
                      for name in ("identities", "sessions", "tickets")}
            conn.execute("DELETE FROM users WHERE id=?", (user_id,))
            _log(conn, at, "delete", user_id, reason)
            _count_withdraw(conn, at, "admin")
            return counts, row["avatar"]
        return self._write(work)

    def admin_clear_avatar(self, user_id: int, at: int, reason: str) -> tuple[bool, str | None] | None:
        """사진 내리기: 올린 사진을 기본 캐릭터로 되돌리고 기록 → (내렸나, 내린 avatar 값). 올린 사진이 아니면 (False, 그 값) · 기록 안 남김.
        회원이 없으면 None."""
        def work(conn: sqlite3.Connection) -> tuple[bool, str | None] | None:
            row = conn.execute("SELECT avatar FROM users WHERE id=?", (user_id,)).fetchone()
            if row is None:
                return None
            if not (row["avatar"] or "").startswith("photo:"):
                return False, row["avatar"]
            conn.execute("UPDATE users SET avatar=NULL WHERE id=?", (user_id,))
            _log(conn, at, "avatar", user_id, reason)
            return True, row["avatar"]
        return self._write(work)

    def admin_photo_seen(self, user_id: int, at: int) -> str | None:
        """관리자가 회원 사진을 볼 때: 지금 avatar 값을 읽으며 같은 트랜잭션에 'avatar_view' 기록(이유 없이 — 사용자 결정 2026-10-27).
        올린 사진이 없거나 회원이 없으면 None(기록 안 남김)."""
        def work(conn: sqlite3.Connection) -> str | None:
            row = conn.execute("SELECT avatar FROM users WHERE id=?", (user_id,)).fetchone()
            if row is None or not (row["avatar"] or "").startswith("photo:"):
                return None
            _log(conn, at, "avatar_view", user_id, "")
            return row["avatar"]
        return self._write(work)

    def admin_reset_name(self, user_id: int, name: str, at: int, reason: str) -> bool | None:
        """닉네임 초기화(name 은 서비스가 정한 기본 이름) + 기록 → True. 회원이 없으면 None."""
        def work(conn: sqlite3.Connection) -> bool | None:
            if conn.execute("UPDATE users SET display_name=? WHERE id=?", (name, user_id)).rowcount == 0:
                return None
            _log(conn, at, "name", user_id, reason)
            return True
        return self._write(work)

    def admin_developer(self, user_id: int, on: bool, at: int, reason: str) -> bool | None:
        """개발자 표시를 켜거나 끄고 기록(developer_on · developer_off) → True. 회원이 없으면 None(기록 안 남김).
        끄기만 할 뿐 그 회원이 보낸 타고 가기 기록은 지우지 않는다(사용자 결정 D4 — 기록은 원래 규칙대로 지워진다)."""
        def work(conn: sqlite3.Connection) -> bool | None:
            if conn.execute("UPDATE users SET developer=? WHERE id=?", (int(on), user_id)).rowcount == 0:
                return None
            _log(conn, at, "developer_on" if on else "developer_off", user_id, reason)
            return True
        return self._write(work)
