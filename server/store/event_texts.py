"""행사 글(제목 · 장소 · 요금)의 외국어 장부: 한국어 원문 → 언어 → {"text", "source", "at"}.

cache_dir/event-texts.json 에 두어 재시작 · 배포 뒤에도 남는다. source 는 dictionary(서울시 외국어 표기 사전) · translated(번역).
앞 판이 저장한 official(서울시 영문 도시데이터 — 오역이 많아 2026-12-17 부터 안 쓴다)은 읽을 때 버린다 — 다음 수집이 다시 번역한다.
사람이 고친 값은 git 의 data/course/event_texts.json({"texts": {원문: {언어: 글}}})에 따로 두고 늘 먼저 쓴다 — 받기 · 번역은 그 파일을 쓰지 않는다.
같은 파일의 names({기관 이름: {언어: 이름}})는 글 속 이름을 옮길 때 사전보다 먼저 쓴다 — 새로 옮기는 글부터 먹는다.
원문이 열쇠라 글이 바뀌면 새 글로 본다."""
from __future__ import annotations

import json
import threading
import time
from typing import TYPE_CHECKING, Any, cast

if TYPE_CHECKING:   # 타입만
    from collections.abc import Iterable
    from pathlib import Path

    from server.store.course_cache import CourseCache

LANGS = ("en", "ja", "zh-Hans", "zh-Hant")
DICTIONARY, TRANSLATED, FIXED = "dictionary", "translated", "fixed"
DROPPED = "official"
NAME = "event-texts"

Texts = dict[str, dict[str, dict[str, str]]]


class EventTexts:
    def __init__(self, cache: CourseCache, fixes_file: Path):
        self._cache = cache
        self._fixes_file = fixes_file
        self._lock = threading.Lock()
        self._revision = 0
        self._fixes_stamp: tuple[int, int, int] | None = None
        self._fixes: Texts = {}
        self._names: dict[str, dict[str, str]] = {}
        body = cache.read(NAME) or {}
        self._held = _clean(body.get("texts"))

    def stamp(self) -> int:
        """내용이 바뀔 때마다 커지는 번호 — 완성해 둔 답을 다시 만들지 정하는 데 쓴다. 고친 값 파일이 바뀌었으면 여기서 다시 읽는다."""
        try:
            info = self._fixes_file.stat()
            found = (info.st_mtime_ns, info.st_size, info.st_ino)
        except OSError:
            return self._revision   # 배포가 파일을 바꿔 끼우는 사이 — 앞에 읽은 값을 쓴다
        with self._lock:
            if found != self._fixes_stamp:
                try:
                    body = json.loads(self._fixes_file.read_text(encoding="utf-8"))
                except (OSError, ValueError):
                    return self._revision   # 깨진 파일이면 앞에 읽은 값을 쓴다
                self._fixes_stamp = found
                self._fixes = read_fixes(body)
                self._names = read_names(body)
                self._revision += 1
            return self._revision

    def get(self, source_text: str) -> dict[str, dict[str, str]]:
        """원문 하나의 언어별 글(사람이 고친 값이 먼저)."""
        with self._lock:
            return {**self._held.get(source_text, {}), **self._fixes.get(source_text, {})}

    def names(self) -> dict[str, dict[str, str]]:
        """사람이 정한 기관 이름 {한국어: {언어: 이름}}."""
        with self._lock:
            return self._names

    def put(self, rows: Iterable[tuple[str, str, str, str]]) -> int:
        """(원문, 언어, 글, 출처) 를 더해 저장한다. 사전 글은 번역으로 바꾸지 않는다. 더한 수를 돌려준다(파일 쓰기 실패는 OSError — 메모리에는 남는다)."""
        at = time.strftime("%Y-%m-%dT%H:%M:%S%z")
        added = 0
        with self._lock:
            for source_text, lang, text, source in rows:
                kept = self._held.setdefault(source_text, {})
                if lang not in LANGS or (source == TRANSLATED and kept.get(lang, {}).get("source") == DICTIONARY):
                    continue
                kept[lang] = {"text": text, "source": source, "at": at}
                added += 1
            if not added:
                return 0
            self._revision += 1
            self._cache.write(NAME, {"savedAt": time.time(), "texts": self._held})
        return added


def _clean(raw: Any) -> Texts:
    out: Texts = {}
    for source_text, langs in (cast("dict[str, Any]", raw) if isinstance(raw, dict) else {}).items():
        kept = {lang: {"text": str(entry["text"]), "source": str(entry.get("source") or TRANSLATED), "at": str(entry.get("at") or "")}
                for lang, entry in (cast("dict[str, dict[str, Any]]", langs) if isinstance(langs, dict) else {}).items()
                if lang in LANGS and isinstance(entry, dict) and entry.get("text") and entry.get("source") != DROPPED}   # pyright: ignore[reportUnnecessaryIsInstance] — 파일에서 온 값
        if kept:
            out[source_text] = kept
    return out


def _read_langs(body: Any, key: str) -> dict[str, dict[str, str]]:
    """고친 값 파일의 묶음 하나 → {한국어: {언어: 글}}(빈 글 · 모르는 언어 · 모양이 다른 줄은 뺀다)."""
    rows = cast("dict[str, Any]", body).get(key) if isinstance(body, dict) else None
    out: dict[str, dict[str, str]] = {}
    for korean, langs in (cast("dict[str, Any]", rows) if isinstance(rows, dict) else {}).items():
        kept = {lang: text.strip() for lang, text in (cast("dict[str, Any]", langs) if isinstance(langs, dict) else {}).items()
                if lang in LANGS and isinstance(text, str) and text.strip()}
        if kept:
            out[korean] = kept
    return out


def read_names(body: Any) -> dict[str, dict[str, str]]:
    return _read_langs(body, "names")


def read_fixes(body: Any) -> Texts:
    """고친 값 파일 → 장부 모양."""
    return {source_text: {lang: {"text": text, "source": FIXED, "at": ""} for lang, text in langs.items()}
            for source_text, langs in _read_langs(body, "texts").items()}
