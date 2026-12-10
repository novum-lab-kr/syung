"""장소 검색(/place): 카카오 로컬 검색을 검색어마다 10분 담아 둔다. 좌표→주소(/api/place/reverse — 지도 길게 눌러 출발 · 도착)는 자리마다 하루.
외국어 화면(Accept-Language 가 ko 가 아님)에는 주소만 공식 영문으로 바꾼다(사용자 결정 12-09 「주소만 공식 영문」 — ja · zh 도 영문,
가게 · 건물 이름은 한국어 그대로). 바꾸지 못하면(키 없음 · 실패 · 결과 없음) 한국어 그대로."""
from __future__ import annotations

import time
import urllib.error
from concurrent.futures import ThreadPoolExecutor
from typing import TYPE_CHECKING, Any, cast

from server.config import JourneyConfig
from server.sources.juso import english_address
from server.sources.kakao import address_at, search_places

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable


class PlaceSearch:
    ENGLISH_SECONDS = 7 * 86400   # 영문 주소(없다는 답 포함) 담아 두는 시간 — 주소의 영문 표기는 잘 안 바뀐다
    RETRY_SECONDS = 300           # 통신 실패 · API 오류(키 틀림 · 기간 끝)는 5분 뒤 다시
    REVERSE_SECONDS = 86400       # 좌표→주소(없다는 답 포함) 담아 두는 시간 — 자리의 주소는 잘 안 바뀐다
    KOREA = (33.0, 39.0, 124.0, 132.0)   # 위도 · 경도 범위(남 · 북 · 서 · 동) — 밖이면 카카오를 부르지 않고 주소 없음(호출 한도를 아낀다)

    def __init__(self, config: JourneyConfig | None = None, *, search: Callable[[str, str, tuple[float, float] | None], list[dict[str, Any]]] | None = None,
                 english: Callable[[str, str], str | None] | None = None,
                 address: Callable[[str, float, float], tuple[str, str] | None] | None = None):
        self.config = config or JourneyConfig.from_env()
        self.search_places = search or search_places
        self.english_address = english or english_address
        self.address_at = address or address_at
        self.cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}
        self.reverse_cache: dict[str, tuple[float, dict[str, Any]]] = {}   # "위도,경도"(소수 5자리 ≈ 1 m) → (버릴 시각, 응답)
        self.english: dict[str, tuple[float, str | None]] = {}   # 한국어 주소 → (버릴 시각, 영문 | None)

    def search(self, q: str, near: tuple[float, ...] | None) -> dict[str, Any]:
        """q: 검사를 마친 검색어, near: 쿼리에서 읽은 좌표(길이가 2 가 아니면 위치 없이 찾는다). ok=False 면 실패."""
        k, now = f"{q}|{near}", time.time()
        hit = self.cache.get(k)
        if hit and now - hit[0] < 600:
            return {"ok": True, "places": hit[1]}
        try:
            places = self.search_places(self.config.kakao_key, q, near if near and len(near) == 2 else None)
        except (OSError, ValueError, RuntimeError, urllib.error.URLError) as exc:
            return {"ok": False, "error": f"장소 검색 실패: {exc}"}
        if len(self.cache) > 5000:
            self.cache.clear()
        self.cache[k] = (now, places)
        return {"ok": True, "places": places}

    def reverse(self, lat: float, lng: float) -> dict[str, Any] | None:
        """좌표 → {"address": 도로명(없으면 지번) | None(주소 없는 자리 · 나라 밖), "kind": "road" | "jibun" | None}. 실패(키 없음 · 통신 · 모양)면 None.
        같은 자리(소수 5자리)는 하루 담아 둔다 — 실패는 담지 않는다."""
        south, north, west, east = self.KOREA
        if not (south <= lat <= north and west <= lng <= east):
            return {"address": None, "kind": None}
        k, now = f"{lat:.5f},{lng:.5f}", time.time()
        hit = self.reverse_cache.get(k)
        if hit and now < hit[0]:
            return hit[1]
        try:
            found = self.address_at(self.config.kakao_key, lat, lng)
        except (OSError, ValueError, RuntimeError, urllib.error.URLError):
            return None
        body: dict[str, Any] = {"address": found[0], "kind": found[1]} if found else {"address": None, "kind": None}
        if len(self.reverse_cache) > 5000:
            self.reverse_cache.clear()
        self.reverse_cache[k] = (now + self.REVERSE_SECONDS, body)
        return body

    def localize_address(self, body: dict[str, Any], lang: str) -> dict[str, Any]:
        """/api/place/reverse 응답을 그 언어로: ko 가 아니면 address 를 공식 영문으로(localize 와 같은 규칙 · 바꾸지 못하면 한국어 그대로).
        모양 · 다른 칸은 그대로, 담아 둔 응답은 한국어 원문 그대로."""
        text = body.get("address")
        if lang == "ko" or not self.config.juso_eng_key or not isinstance(text, str) or not text:
            return body
        english = self._english([text]).get(text)
        return {**body, "address": english} if english else body

    def localize(self, body: dict[str, Any], lang: str) -> dict[str, Any]:
        """/place 응답을 그 언어로: ko 가 아니면 places[].address 를 영문으로(kind 가 address 면 이름도 주소라 같이).
        응답 모양 · 다른 칸은 그대로, 담아 둔 결과(self.cache)는 한국어 원문 그대로 둔다."""
        places = body.get("places")
        if lang == "ko" or not self.config.juso_eng_key or not isinstance(places, list) or not places:
            return body
        rows = [cast("dict[str, Any]", row) for row in cast("list[object]", places) if isinstance(row, dict)]
        texts: set[str] = set()
        for row in rows:
            texts.update(text for text in (row.get("address"), row.get("name") if row.get("kind") == "address" else None)
                         if isinstance(text, str) and text)
        found = self._english(sorted(texts))
        out: list[dict[str, Any]] = []
        for row in rows:
            row = dict(row)
            if found.get(row.get("address") or ""):
                row["address"] = found[row["address"]]
            if row.get("kind") == "address" and found.get(row.get("name") or ""):
                row["name"] = found[row["name"]]
            out.append(row)
        return {**body, "places": out}

    def _english(self, texts: list[str]) -> dict[str, str | None]:
        """한국어 주소들 → 영문(담아 둔 것은 그대로, 나머지는 한꺼번에 — 하나당 3초까지)."""
        now = time.time()
        out: dict[str, str | None] = {}
        todo: list[str] = []
        for text in texts:
            hit = self.english.get(text)
            if hit and now < hit[0]:
                out[text] = hit[1]
            else:
                todo.append(text)
        if not todo:
            return out
        if len(self.english) > 5000:
            self.english.clear()
        with ThreadPoolExecutor(max_workers=min(4, len(todo))) as pool:
            for text, (english, keep) in zip(todo, pool.map(self._one, todo)):
                out[text] = english
                self.english[text] = (now + keep, english)
        return out

    def _one(self, text: str) -> tuple[str | None, float]:
        try:
            return self.english_address(self.config.juso_eng_key, text), self.ENGLISH_SECONDS
        except (OSError, ValueError, RuntimeError, urllib.error.URLError):   # 응답이 중간에 끊긴 것도 sources/juso.py 가 OSError 로 넘긴다
            return None, self.RETRY_SECONDS
