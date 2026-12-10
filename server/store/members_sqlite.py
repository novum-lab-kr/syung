"""옛 회원 DB(SQLite 파일 하나 · 2026-10-26 ~ 2026-12-10) — Postgres 로 옮길 때 읽고(read_tables), 되돌릴 때 같은 모양으로 쓴다(write_tables).

SQLITE_MIGRATIONS 는 store/members.py 에 있던 목록을 글자 그대로 옮긴 것이다(지난 번호의 SQL 은 고치지 않는다 — 운영 SQLite 는 12번까지 돌았다).
옮기기 · 되돌리기는 12번 모양만 다룬다(SQLITE_VERSION). 옛 파일은 mode=ro 로만 연다 — 지우거나 고치지 않는다(사용자 조건 2026-12-10).
"""
from __future__ import annotations

import os
import sqlite3
from collections.abc import Sequence
from pathlib import Path
from typing import Any

SQLITE_MIGRATIONS: list[tuple[int, str]] = [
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

SQLITE_VERSION = 12   # 옮기기 · 되돌리기가 다루는 SQLite 모양(운영 schema_version — ops 확인 2026-12-10)


def read_version(path: Path) -> int:
    """옛 파일의 schema_version(읽기만). 표가 없으면 0."""
    conn = sqlite3.connect(f"file:{Path(path).resolve()}?mode=ro", uri=True, timeout=5)
    try:
        if conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_version'").fetchone() is None:
            return 0
        row = conn.execute("SELECT version FROM schema_version").fetchone()
        return int(row[0]) if row else 0
    finally:
        conn.close()


def read_tables(path: Path, tables: Sequence[tuple[str, Sequence[str]]]) -> dict[str, list[tuple[Any, ...]]]:
    """표마다 칸 차례대로 모든 줄(읽기만 — mode=ro: 파일을 바꾸지 않는다). 한 읽기 트랜잭션이라 모든 표가 같은 순간 것이다."""
    conn = sqlite3.connect(f"file:{Path(path).resolve()}?mode=ro", uri=True, timeout=5, isolation_level=None)
    try:
        conn.execute("BEGIN")
        rows = {name: [tuple(row) for row in conn.execute(f"SELECT {', '.join(columns)} FROM {name}")] for name, columns in tables}
        conn.execute("COMMIT")
        return rows
    finally:
        conn.close()


def write_tables(path: Path, tables: Sequence[tuple[str, Sequence[str]]], rows: dict[str, list[tuple[Any, ...]]]) -> None:
    """새 SQLite 파일(0600)을 12번 모양으로 만들고 줄을 넣는다. 이미 있으면 FileExistsError(덮지 않는다)."""
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    os.close(fd)
    conn = sqlite3.connect(path, isolation_level=None)
    try:
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute("BEGIN")
        conn.execute("CREATE TABLE schema_version (version INTEGER NOT NULL)")
        for _, sql in SQLITE_MIGRATIONS:
            for statement in (part.strip() for part in sql.split(";")):
                if statement:
                    conn.execute(statement)
        conn.execute("INSERT INTO schema_version (version) VALUES (?)", (SQLITE_VERSION,))
        for name, columns in tables:
            marks = ", ".join("?" for _ in columns)
            conn.executemany(f"INSERT INTO {name} ({', '.join(columns)}) VALUES ({marks})", rows[name])
        conn.execute("COMMIT")
        conn.execute("PRAGMA journal_mode=WAL")   # 서버가 쓰던 옛 파일과 같은 방식
    finally:
        conn.close()
