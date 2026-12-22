"""버그 신고 파일: 신고 하나 = reports/YYYYMMDD/<번호>.json(받은 것 전부) + 그날 목록 index/YYYYMMDD.jsonl(한 줄 한 신고 · 관리 목록용 요약).
번호는 'YYYYMMDD-무작위 8자'라 어느 날 폴더인지 번호만 보고 안다. 지우기는 날 단위(remove_before) · 번호 하나(delete) · 회원 하나(delete_member).

모양 검사 · 기한은 services/bug_reports.py 가 하고, 여기는 쓰고 읽고 지우기만 한다.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import threading
from pathlib import Path
from typing import Any, cast

DAY = re.compile(r"[0-9]{8}")
REPORT_ID = re.compile(r"([0-9]{8})-[0-9a-f]{8}")


def _rows(path: Path) -> list[dict[str, Any]]:
    """목록 파일의 줄들(읽을 수 없는 줄은 건너뛴다)."""
    if not path.exists():
        return []
    rows: list[dict[str, Any]] = []
    for line in path.read_text(encoding="utf-8").split("\n"):   # splitlines() 는 U+2028 · U+0085 등에서도 나눈다
        if not line:
            continue
        try:
            row: object = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            rows.append(cast("dict[str, Any]", row))
    return rows


def _private_dir(root: Path, folder: Path) -> None:
    """좌표 · 회원번호가 든 파일 자리 — 맨 위 폴더부터 주인만(0700 · avatars.py 와 같다)."""
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(root, 0o700)   # 이미 있던 폴더도
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)


def _write_private(path: Path, data: bytes, append: bool = False) -> None:
    """주인만 읽는 파일(0600)로 쓴다 — append 가 아니면 통째로 바꿔 쓴다(임시 파일 → 이름 바꾸기)."""
    if append:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
        with os.fdopen(fd, "wb") as file:
            file.write(data)
        return
    temp = path.with_suffix(".tmp")
    temp.unlink(missing_ok=True)
    fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as file:
        file.write(data)
    os.replace(temp, path)


def _row_line(row: dict[str, Any]) -> str:
    """목록 한 줄 — ASCII 로만 쓴다(글 속 U+2028 · U+0085 같은 줄 나눔 글자가 줄을 깨지 않게)."""
    return json.dumps(row, ensure_ascii=True, separators=(",", ":")) + "\n"


def _write_rows(path: Path, rows: list[dict[str, Any]]) -> None:
    """목록 파일을 통째로 바꿔 쓴다(임시 파일 → 이름 바꾸기). 남은 줄이 없으면 파일을 지운다."""
    if not rows:
        path.unlink(missing_ok=True)
        return
    _write_private(path, "".join(_row_line(row) for row in rows).encode())


class BugReportStore:
    def __init__(self, root: Path):
        self.root = Path(root)
        self.lock = threading.Lock()
        self._bytes: int | None = None   # 신고 파일 크기 합(처음 물을 때 한 번 세고 쓰기 · 지우기마다 고친다)

    def _report_path(self, report_id: str) -> Path | None:
        match = REPORT_ID.fullmatch(report_id)
        return self.root / "reports" / match.group(1) / f"{report_id}.json" if match else None

    def _count_bytes(self) -> int:
        """잠근 채 부른다."""
        if self._bytes is None:
            folder = self.root / "reports"
            self._bytes = sum(file.stat().st_size for file in folder.rglob("*.json")) if folder.exists() else 0
        return self._bytes

    def total_bytes(self) -> int:
        with self.lock:
            return self._count_bytes()

    def save(self, report: dict[str, Any], row: dict[str, Any]) -> None:
        """report["id"] 이름으로 신고를 쓰고 그날 목록에 row 를 덧붙인다. 신고 파일을 먼저 쓴다(목록에 있는데 파일이 없는 일이 없게)."""
        path = cast("Path", self._report_path(report["id"]))   # 번호는 서비스가 REPORT_ID 모양으로 만든다
        data = json.dumps(report, ensure_ascii=False, separators=(",", ":")).encode()
        with self.lock:
            total = self._count_bytes()
            _private_dir(self.root, path.parent)
            _write_private(path, data)
            self._bytes = total + len(data)
            index = self.root / "index"
            _private_dir(self.root, index)
            _write_private(index / f"{path.parent.name}.jsonl",
                           _row_line(row).encode(), append=True)

    def days(self) -> list[str]:
        """목록이 있는 날(YYYYMMDD) — 최근 날 먼저."""
        folder = self.root / "index"
        if not folder.exists():
            return []
        return sorted((file.stem for file in folder.glob("*.jsonl") if DAY.fullmatch(file.stem)), reverse=True)

    def rows(self, day: str) -> list[dict[str, Any]]:
        """그날 목록 줄(받은 차례). 틀린 날이면 빈 목록."""
        if not DAY.fullmatch(day):
            return []
        with self.lock:
            return _rows(self.root / "index" / f"{day}.jsonl")

    def read(self, report_id: str) -> dict[str, Any] | None:
        path = self._report_path(report_id)
        if path is None or not path.exists():
            return None
        try:
            found: object = json.loads(path.read_text(encoding="utf-8"))
        except ValueError:
            return None
        return cast("dict[str, Any]", found) if isinstance(found, dict) else None

    def _drop(self, day: str, ids: set[str]) -> int:
        """잠근 채 부른다: 그날 신고 가운데 ids 를 파일 · 목록 줄에서 지운다 → 지운 수."""
        index = self.root / "index" / f"{day}.jsonl"
        rows = _rows(index)
        keep = [row for row in rows if row.get("id") not in ids]
        removed = 0
        for report_id in ids:
            path = cast("Path", self._report_path(report_id))   # ids 는 그날 목록 · REPORT_ID 로 본 번호
            try:
                size = path.stat().st_size
                path.unlink()
            except FileNotFoundError:
                continue
            removed += 1
            if self._bytes is not None:
                self._bytes -= size
        if len(keep) != len(rows):
            _write_rows(index, keep)
        return removed

    def delete(self, report_id: str) -> bool:
        """번호 하나를 지운다 → 있었나."""
        match = REPORT_ID.fullmatch(report_id)
        if match is None:
            return False
        with self.lock:
            return self._drop(match.group(1), {report_id}) > 0

    def delete_member(self, member_id: int) -> int:
        """그 회원번호가 붙은 신고를 모두 지운다(탈퇴) → 지운 수. 목록 줄의 memberId 로 찾는다(목록은 90일치 · 날 파일 90개 안)."""
        removed = 0
        with self.lock:
            for index in sorted((self.root / "index").glob("*.jsonl")) if (self.root / "index").exists() else []:
                ids = {str(row.get("id")) for row in _rows(index) if row.get("memberId") == member_id and REPORT_ID.fullmatch(str(row.get("id")))}
                if ids:
                    removed += self._drop(index.stem, ids)
        return removed

    def remove_before(self, oldest: str) -> int:
        """날짜가 oldest(YYYYMMDD)보다 앞인 날의 신고 폴더 · 목록을 지운다 → 지운 신고 수."""
        removed = 0
        with self.lock:
            for kind in ("index", "reports"):
                folder = self.root / kind
                if not folder.exists():
                    continue
                for entry in folder.iterdir():
                    day = entry.stem if kind == "index" else entry.name
                    if not DAY.fullmatch(day) or day >= oldest:
                        continue
                    if entry.is_dir():
                        removed += sum(1 for _ in entry.glob("*.json"))
                        shutil.rmtree(entry)
                    else:
                        entry.unlink()
            if removed:
                self._bytes = None   # 다음에 다시 센다
        return removed
