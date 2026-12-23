"""서울 즐길 곳(/api/fun-places · /api/fun-places/detail?id=): 나루 서버의 장소를 받아 들고 있다가 지도 층 · 정보 창에 준다.

자료 받기: REFRESH_SECONDS 마다 배경 스레드 하나가 서울 상자를 통째로 다시 받아 cache_dir/fun_places.json 에 둔다(문화행사와 같은 틀 —
재시작해도 파일에서 읽는다). 요청은 지금 가진 자료로 곧바로 답하고 나루를 기다리지 않는다. 나루가 안 되거나 빈 목록 · 크게 줄어든
목록(KEEP_RATIO)을 주면 마지막 자료와 파일을 그대로 두고 FAIL_SECONDS 뒤에 다시 받는다.
정말로 크게 줄어든 것이면(로그 SHRUNK 받은 수/가진 수) 서버에서 그 파일을 지우고 subway-live 를 재시작한다 — 견줄 자료가 없으면 그대로 받는다.
외국어: 나루에 있는 공식 글만. 그 언어 글이 없으면 영어, 영어도 없으면 한국어(i18n 칸에서 뺀다) — 중국어는 나루에 없어 늘 이 차례다.
"""
from __future__ import annotations

import math
import re
import threading
import time
from datetime import datetime
from typing import TYPE_CHECKING, Any, cast

from server.clock import KST
from server.config import FunPlacesConfig
from server.sources import naru
from server.store.course_cache import CourseCache

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    FetchPlaces = Callable[[str, tuple[float, float, float, float]], list[dict[str, Any]]]
    Spawn = Callable[[Callable[[], None]], None]

REFRESH_SECONDS = 6 * 3600   # 계획서 D3(나루 수집은 하루 한 번)
FAIL_SECONDS = 600
# 가진 곳 수의 이 비율보다 적게 오면 버린다. 나루는 관광공사 목록이 0건일 때만 저장분을 지키고(naru-server collect/source.ts) 일부만 와도 그대로 바꿔
# 내보내서 여기서 한 번 더 본다. 가장 큰 종류(공원 179 / 서울 856곳 = 21% · 2026-12-23) 하나만 빠져도 걸리는 값이다
KEEP_RATIO = 0.8
CACHE_NAME = "fun_places"
SEOUL_BOX = (37.41, 37.72, 126.73, 127.28)   # 남 · 북 · 서 · 동 — 서울을 덮는 상자. 안에 든 경기 · 인천은 region 으로 뺀다
SEOUL = "서울"
# 나루 종류 값(naru-server HERITAGE_KINDS). 나루가 종류를 더해도 옛 앱이 모르는 값을 받지 않게 여기 있는 것만 낸다
KINDS = frozenset({"heritage_site", "temple", "temple_stay", "traditional_experience", "heritage_center", "museum", "market",
                   "landmark", "park", "art_museum", "modern_heritage", "nature"})
LANGS = ("en", "ja", "zh-Hans", "zh-Hant")
ATTRIBUTION = "한국관광공사 TourAPI"
PAGE_URL = re.compile(r"https?://[^\s/]\S*", re.IGNORECASE)


def _dict(raw: Any) -> dict[str, Any]:
    return cast("dict[str, Any]", raw) if isinstance(raw, dict) else {}


def _text(raw: Any) -> str:
    return raw.strip() if isinstance(raw, str) else ""


def _link(raw: Any) -> str:
    """그림 주소는 https 만(지도가 https 라 http 그림은 막힌다)."""
    text = _text(raw)
    return text if text.startswith("https://") else ""


def _page_link(raw: Any) -> str:
    """새 창으로 여는 홈페이지 주소는 http 도 된다(나루 값 146개 중 114개가 http — 2026-12-23). javascript: 같은 것은 빈 글자."""
    text = _text(raw)
    return text if PAGE_URL.fullmatch(text) else ""


def _coordinate(raw: Any) -> float | None:
    return float(raw) if isinstance(raw, (int, float)) and not isinstance(raw, bool) and math.isfinite(raw) else None


def slim_place(item: dict[str, Any]) -> dict[str, Any] | None:
    """나루 장소 하나 → 쓸 칸만. 서울이 아니거나 모르는 종류 · 이름이나 좌표가 없는 것은 None."""
    place_id, kind, names, location = _text(item.get("id")), _text(item.get("kind")), _dict(item.get("name")), _dict(item.get("location"))
    lat, lng = _coordinate(location.get("lat")), _coordinate(location.get("lng"))
    if not place_id or kind not in KINDS or item.get("region") != SEOUL or not _text(names.get("ko")) or lat is None or lng is None:
        return None
    image = _dict(item.get("image"))
    full = _link(image.get("url"))
    texts = {"name": names, "address": _dict(item.get("address")), "overview": _dict(item.get("overview")),
             "homepage": {lang: _page_link(link) for lang, link in _dict(item.get("homepage")).items()}}
    return {"id": place_id, "kind": kind, "lat": lat, "lng": lng, "image": full, "thumbnail": _link(image.get("thumbnailUrl")) or full,
            "imageLicense": _text(image.get("license")) if full else "",
            "texts": {field: {lang: text for lang in ("ko", "en", "ja") if (text := _text(said.get(lang)))} for field, said in texts.items()}}


def _words(place: dict[str, Any], fields: tuple[str, ...]) -> dict[str, Any]:
    """한국어 칸 + i18n({언어: {칸: 글}}). 언어마다 그 언어 → 영어 차례로 있는 글만 싣는다(없으면 화면이 한국어를 쓴다)."""
    kept = cast("dict[str, dict[str, str]]", place["texts"])
    texts = {field: kept.get(field, {}) for field in fields}   # 옛 보관 파일에는 homepage 칸이 없다
    out: dict[str, Any] = {field: texts[field].get("ko", "") for field in fields}
    i18n = {lang: words for lang in LANGS
            if (words := {field: text for field in fields if (text := texts[field].get(lang) or texts[field].get("en"))})}
    if i18n:
        out["i18n"] = i18n
    return out


def _start_thread(job: Callable[[], None]) -> None:
    threading.Thread(target=job, daemon=True).start()


class FunPlacesService:
    def __init__(self, config: FunPlacesConfig | None = None, *, fetch: FetchPlaces | None = None, cache: CourseCache | None = None,
                 wall: Callable[[], float] | None = None, monotonic: Callable[[], float] | None = None, spawn: Spawn | None = None):
        self.config = config or FunPlacesConfig.from_env()
        self._fetch = fetch or naru.fetch_places
        self._cache = cache or CourseCache(self.config.cache_dir)
        self._wall = wall or time.time
        self._monotonic = monotonic or time.monotonic
        self._spawn: Spawn = spawn or _start_thread
        self._lock = threading.Lock()
        self._places: dict[str, dict[str, Any]] = {}
        self._body = self._list_body([], None)
        self._next = 0.0   # 다음에 받을 때(monotonic)
        self._busy = self._loaded = False

    def places(self) -> dict[str, Any]:
        """지도 층 목록 — 받은 자료가 같으면 같은 답."""
        self.ensure_fresh()
        with self._lock:
            return self._body

    def detail(self, place_id: str) -> dict[str, Any] | None:
        """장소 하나(주소 · 소개 · 홈페이지까지). 모르는 id 면 None."""
        self.ensure_fresh()
        with self._lock:
            place = self._places.get(place_id)
        if place is None:
            return None
        return {"ok": True, "place": {"id": place["id"], "kind": place["kind"], "lat": place["lat"], "lng": place["lng"],
                                      "image": place["image"], "imageLicense": place["imageLicense"],
                                      **_words(place, ("name", "address", "overview", "homepage"))}, "attribution": [ATTRIBUTION]}

    def ensure_fresh(self) -> None:
        """처음이면 파일을 읽고, 오래됐으면 배경에서 다시 받는다(한 번에 하나). 나루 주소가 비면 받지 않는다."""
        with self._lock:
            if not self._loaded:
                self._loaded = True
                self._load_file()
            if not self.config.api_url or self._busy or self._monotonic() < self._next:
                return
            self._busy = True
        self._spawn(self._refresh)

    def _load_file(self) -> None:
        kept = self._cache.read(CACHE_NAME)
        try:
            if kept is None or not kept["places"]:
                return
            saved_at = float(kept["savedAt"])
            self._use(kept["places"], saved_at)
        except (KeyError, TypeError, ValueError, AttributeError) as exc:   # 모양이 다른 옛 파일은 버리고 새로 받는다
            print(f"fun places: 파일 읽기 실패 {type(exc).__name__}", flush=True)
            return
        self._next = self._monotonic() + min(REFRESH_SECONDS, max(0.0, REFRESH_SECONDS - (self._wall() - saved_at)))

    def _list_body(self, places: list[dict[str, Any]], saved_at: float | None) -> dict[str, Any]:
        rows = [{"id": place["id"], "kind": place["kind"], "lat": place["lat"], "lng": place["lng"], "thumbnail": place["thumbnail"],
                 **_words(place, ("name",))} for place in places]
        return {"ok": True, "places": rows, "attribution": [ATTRIBUTION] if rows else [],
                "updatedAt": None if saved_at is None else datetime.fromtimestamp(saved_at, KST).isoformat(timespec="seconds")}

    def _use(self, places: list[dict[str, Any]], saved_at: float) -> None:
        """받은 자료로 바꾼다(잠근 채 부른다). 답을 먼저 만들어 모양이 틀리면 지금 자료가 그대로 남는다."""
        body = self._list_body(places, saved_at)
        self._places, self._body = {place["id"]: place for place in places}, body

    def _refresh(self) -> None:
        wait = FAIL_SECONDS
        try:
            places = [place for item in self._fetch(self.config.api_url, SEOUL_BOX) if (place := slim_place(item))]
            if not places:
                raise naru.NaruError("EMPTY")
            saved_at = self._wall()
            with self._lock:
                if len(places) < len(self._places) * KEEP_RATIO:
                    raise naru.NaruError(f"SHRUNK {len(places)}/{len(self._places)}")
                self._use(places, saved_at)
            wait = REFRESH_SECONDS
            self._cache.write(CACHE_NAME, {"savedAt": saved_at, "places": places})   # 못 써도 메모리 자료는 쓴다
        except Exception as exc:   # 무엇이 틀려도 마지막 자료로 답하고 나중에 다시
            print(f"fun places: {'캐시 쓰기' if wait == REFRESH_SECONDS else '받기'} 실패 {getattr(exc, 'code', type(exc).__name__)}", flush=True)
        finally:
            with self._lock:
                self._next, self._busy = self._monotonic() + wait, False
