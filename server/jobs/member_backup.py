"""회원 DB 하루 백업(subway-member-backup.timer 가 매일 03:30 KST 에 한 번 부른다 · 2026-10-27 사용자 결정 A).

python3 -m server.jobs.member_backup [--dest 폴더] [--keep-days 14] [--pg-dump 명령]

- 원본은 config 의 SYUNG_MEMBER_DATABASE_URL(Postgres · 2026-12-10 SQLite 에서 옮김). 비었으면(회원 DB 를 안 켠 서버) 조용히 끝낸다.
- 복사는 pg_dump -Fc(서버에 postgresql 과 같이 깔린 판)로 한다 — 서버가 쓰는 중이어도 한 시점의 온전한 덤프가 나온다. 비밀번호는
  명령 인자가 아니라 환경 변수(PGPASSWORD)로 넘긴다(ps 에 보이지 않게 — config.pg_env).
- 덤프는 <폴더>/members-YYYYMMDD.dump(한국 날짜). 폴더 0700 · 파일 0600(회원 정보라 root 만). 같은 날 다시 돌면 덮어쓴다.
  되살리기: pg_restore --clean --if-exists --single-transaction -d <DB> members-YYYYMMDD.dump(README "회원 DB 되살리기").
- 프로필 사진(2026-10-27 결정 D3): 사진 폴더 잠금(store/avatars.py — 서버의 사진 지우기도 같은 잠금)을 쥔 채로 Postgres 스냅샷 하나를
  내보내(store.snapshot) 그 시점으로 덤프를 뜨고, 같은 시점에 회원이 쓰는 사진만 하드 링크로 붙잡은 뒤 잠금을 푼다(서버는 사진 파일을
  먼저 쓰고 DB 를 고친다 — 덤프가 가리키는 사진은 그때 이미 있었고 잠금 동안 지워지지 않는다). 붙잡은 사진을
  <폴더>/avatars-YYYYMMDD.tar.gz(0600)로 담는다 — 탈퇴 뒤 지우다 멈춘 사진은 담지 않는다. 담은 뒤 어느 회원도 쓰지 않는 사진(지우다 멈춘 것)을 정리한다. 사진이 하나도 없으면 사진 묶음은
  만들지 않는다. 되살릴 땐 tar 를 옛 회원 DB 파일(SYUNG_MEMBER_DB) 옆에 풀면 avatars/ 가 된다.
- 이름의 날짜가 keep_days 일보다 오래된 사본(덤프 · 옛 SQLite 사본 members-*.sqlite3.gz · 사진)은 지운다. 이 모양이 아닌 파일은 건드리지 않는다.
- 날짜별 사용 횟수(내 통계 · 2026-10-27 계획서 D4): 덤프를 뜨기 전에 1년 지난 날짜 줄을 지운다 — 매일 도는 이 작업이 정리 담당.
- 서버 밖 복사는 아직 없다(결정 A 범위 밖).
"""
from __future__ import annotations

import argparse
import os
import re
import shutil
import subprocess
import tarfile
from datetime import date, datetime, timedelta
from pathlib import Path

from server.clock import KST
from server.config import MemberConfig, pg_env
from server.services.members import MemberService

DEFAULT_DEST = Path("/var/backups/syung")
KEEP_DAYS = 14
BACKUP_NAME = re.compile(r"members-(\d{8})\.(?:dump|sqlite3\.gz)|avatars-(\d{8})\.tar\.gz")   # 옛 SQLite 사본(.sqlite3.gz)도 14일 뒤 지운다


def backup(database_url: str, dest: Path, today: date, pg_dump: str = "pg_dump", snapshot: str | None = None) -> Path:
    """오늘 덤프(members-YYYYMMDD.dump · 0600)를 만든다. pg_dump 가 실패하면 CalledProcessError(반쯤 쓴 파일은 남기지 않는다).
    snapshot: 내보낸 스냅샷 이름(store.snapshot) — 주면 그 시점으로 뜬다."""
    dest.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(dest, 0o700)   # 이미 있던 폴더도
    target = dest / f"members-{today:%Y%m%d}.dump"
    packed = dest / f".{target.name}.tmp"
    try:
        fd = os.open(packed, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)   # pg_dump 가 쓰기 전에 권한부터 0600
        with os.fdopen(fd, "wb") as out:
            # --no-owner · --no-privileges: 되살릴 때 계정 이름이 달라도 그대로 풀린다. 오류 글(stderr)은 그대로 둔다 — 비밀번호는 싣지 않는다
            command = [pg_dump, "--format=custom", "--no-owner", "--no-privileges", *([f"--snapshot={snapshot}"] if snapshot else [])]
            subprocess.run(command, stdout=out, check=True,
                           env=pg_env(database_url), timeout=600)
        os.chmod(packed, 0o600)
        os.replace(packed, target)   # 다 쓴 뒤에 이름을 바꿔 반쯤 쓴 덤프가 남지 않게
    finally:
        packed.unlink(missing_ok=True)
    return target


def backup_photos(folder: Path, names: list[str], dest: Path, today: date) -> Path | None:
    """사진 폴더의 names 를 avatars-YYYYMMDD.tar.gz(0600) 하나로. 사진이 없으면 아무것도 안 하고 None."""
    if not names:
        return None
    dest.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(dest, 0o700)
    target = dest / f"avatars-{today:%Y%m%d}.tar.gz"
    packed = dest / f".{target.name}.tmp"

    def plain(info: tarfile.TarInfo) -> tarfile.TarInfo:
        info.uid = info.gid = 0
        info.uname = info.gname = ""
        info.mode = 0o600
        return info
    try:
        fd = os.open(packed, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "wb") as out, tarfile.open(fileobj=out, mode="w:gz") as tar:
            for name in names:
                path = folder / name
                if path.is_file():   # 그사이 지워진 사진은 건너뛴다
                    tar.add(path, arcname=f"avatars/{name}", recursive=False, filter=plain)
        os.chmod(packed, 0o600)
        os.replace(packed, target)
    finally:
        packed.unlink(missing_ok=True)
    return target


def prune(dest: Path, today: date, keep_days: int = KEEP_DAYS) -> list[Path]:
    """이름의 날짜가 today - keep_days 보다 앞선 사본을 지우고 지운 목록을 돌려준다."""
    oldest = today - timedelta(days=keep_days)
    removed: list[Path] = []
    for path in sorted(dest.iterdir()):
        matched = BACKUP_NAME.fullmatch(path.name)
        if not matched or not path.is_file():
            continue
        try:
            stamp = datetime.strptime(matched.group(1) or matched.group(2), "%Y%m%d").date()
        except ValueError:
            continue
        if stamp < oldest:
            path.unlink()
            removed.append(path)
    return removed


def backup_all(config: MemberConfig, dest: Path, today: date, keep_days: int = KEEP_DAYS, pg_dump: str = "pg_dump") -> list[str]:
    """회원 DB 덤프 + 같은 순간의 사진을 백업하고 남은 사진을 정리한다 → 찍을 줄들(회원 DB 설정이 없으면 빈 목록)."""
    if not config.database_url:
        return []
    members = MemberService(config, providers={})   # 로그인 제공자는 안 쓴다(사진 · 정리만)
    pruned = members.prune_usage()   # 1년 지난 날짜별 사용 횟수는 덤프를 뜨기 전에 지운다(계획서 D4 — 매일) · 표가 없으면 여기서 만든다
    stage = config.avatar_dir / ".backup"
    with members.avatars.locked():   # 이 안에서는 서버가 사진을 지우지 못한다
        with members.backup_snapshot() as (snapshot, used):   # 덤프와 같은 시점에 회원이 쓰는 사진만(탈퇴 뒤 남은 파일은 담지 않는다)
            made = backup(config.database_url, dest, today, pg_dump, snapshot)
        kept = members.avatars.stage(used, stage)
    lines = [f"백업 {made} ({made.stat().st_size} B)"]
    if pruned:
        lines.append(f"1년 지난 사용 기록 {pruned}줄 정리")
    try:
        photos = backup_photos(stage, kept, dest, today)
        if photos is not None:
            lines.append(f"사진 백업 {photos} ({photos.stat().st_size} B · {len(kept)}장)")
    finally:
        shutil.rmtree(stage, ignore_errors=True)
    prune(dest, today, keep_days)
    swept = members.sweep_photos()
    if swept:
        lines.append(f"주인 없는 사진 {len(swept)}장 정리")
    return lines


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="회원 DB 하루 백업")
    parser.add_argument("--dest", type=Path, default=DEFAULT_DEST)
    parser.add_argument("--keep-days", type=int, default=KEEP_DAYS)
    parser.add_argument("--pg-dump", default="pg_dump", help="pg_dump 명령(서버 Postgres 판 이상)")
    args = parser.parse_args(argv)
    os.umask(0o077)
    for line in backup_all(MemberConfig.from_env(), args.dest, datetime.now(KST).date(), max(1, args.keep_days), args.pg_dump):
        print(line)


if __name__ == "__main__":
    main()
