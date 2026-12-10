"""회원 DB 옮기기(SQLite → Postgres · 2026-12-10 사용자 결정 d2 · d6)의 손 명령 둘. 실제 옮기기는 새 서버가 처음 켜질 때 스스로 한다
(store/members.py MemberStore.open — 한 트랜잭션 · 하나하나 대조 · 다르면 전부 되돌림).

python3 -m server.jobs.member_move check [--sqlite 파일]
    리허설: 빈 Postgres(SYUNG_MEMBER_DATABASE_URL)에 표를 만들고 옛 SQLite(기본 SYUNG_MEMBER_DB — 사본을 줘도 된다)를 옮겨
    대조한 뒤 모두 되돌린다. 표마다 줄 수만 찍는다(회원 정보 · 접속 문자열은 찍지 않는다). 옛 파일은 읽기만(mode=ro).
    Postgres 에 이미 표가 있으면(옮긴 뒤) 아무것도 안 하고 실패한다.
python3 -m server.jobs.member_move to-sqlite 새파일
    되돌리기: 지금 Postgres 의 줄을 모두 옛 SQLite 12번 모양의 새 파일(0600)로 내보내고 대조한다. 그 파일을 SYUNG_MEMBER_DB 자리에
    갈아 끼운 뒤 서버 코드를 되돌리면 Postgres 로 옮긴 뒤 쌓인 것(세션 · 승차권 · 위치 동의 기록 …)을 잃지 않는다. 파일이 있으면 덮지 않는다.
실패하면 종료 코드 1 과 오류 종류 · 미리 정한 글만 찍는다(원인 예외는 종류 이름만 — 접속 설정 값이 섞이지 않게).
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from server.config import MemberConfig
from server.errors import MemberDbError
from server.services.members import MemberService


def _lines(counts: dict[str, int]) -> list[str]:
    return [f"  {name} {count}" for name, count in counts.items()]


def check(config: MemberConfig, source: Path) -> list[str]:
    """리허설 → 찍을 줄들. 실패하면 MemberDbError · OSError."""
    counts = MemberService(config, providers={}).store.rehearse(source)
    return [f"리허설 통과 — {source} 를 옮겨 대조했고 모두 되돌렸다(Postgres 는 그대로 빈 채)", *_lines(counts)]


def to_sqlite(config: MemberConfig, target: Path) -> list[str]:
    """되돌리기 파일 만들기 → 찍을 줄들. 실패하면 MemberDbError · OSError(target 이 있으면 FileExistsError)."""
    counts = MemberService(config, providers={}).store.export_sqlite(target)
    return [f"내보냄 — {target}(SQLite 12번 모양 · 0600) · 대조 통과", *_lines(counts)]


def failure(error: MemberDbError | OSError) -> str:
    """찍을 실패 글: 종류 이름과 미리 정한 글만. MemberDbError 의 글은 store 가 정한 문구(표 이름 · 판 번호뿐)이고, 원인 예외
    (드라이버 · SQLite)는 글에 접속 설정 값이 섞일 수 있어 종류 이름만. OSError 는 시스템 글(strerror)만 — 경로 · 값은 싣지 않는다."""
    text = str(error) if isinstance(error, MemberDbError) else (error.strerror or "")
    cause = error.__cause__
    return f"{type(error).__name__}" + (f": {text}" if text else "") + (f" (원인 {type(cause).__name__})" if cause else "")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="회원 DB 옮기기 리허설 · 되돌리기")
    commands = parser.add_subparsers(dest="command", required=True)
    rehearse = commands.add_parser("check", help="리허설(옮겨 대조하고 되돌린다)")
    rehearse.add_argument("--sqlite", type=Path, default=None, help="옛 SQLite 파일(기본 SYUNG_MEMBER_DB)")
    export = commands.add_parser("to-sqlite", help="Postgres → 옛 SQLite 12번 모양 새 파일")
    export.add_argument("target", type=Path)
    args = parser.parse_args(argv)
    config = MemberConfig.from_env()
    try:
        if args.command == "check":
            lines = check(config, args.sqlite or config.db_file)
        else:
            lines = to_sqlite(config, args.target)
    except (MemberDbError, OSError) as error:
        print(f"실패: {failure(error)}", file=sys.stderr)
        return 1
    for line in lines:
        print(line)
    return 0


if __name__ == "__main__":
    sys.exit(main())
