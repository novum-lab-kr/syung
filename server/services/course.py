"""역에서 내려 갈 곳(/api/course?station=<역>): 역 하나에 장소 3곳까지 + 동네 상권 한 줄 + 출처 표시.

고르는 차례(계획서 D2 섞기): 손으로 다듬은 장소(data/course/curated.json) → 오늘 하는 문화행사(가장 가까운 것) →
행사가 없으면 관광명소(카카오 AT4) · 그것도 없으면 문화시설(CT1) → 카페(CE7) → 음식점(FD6). 같은 종류는 한 번만, 역에서 RADIUS_M 안만.
걷는 분은 OSRM 걷기 표(역 좌표 → 장소), 못 부르면 길찾기와 같은 직선 × 1.3 · 초속 1.2 m.

자료 받기: 문화행사는 EVENT_SECONDS 마다, 상권(추정매출 최신 분기 + 상권영역)은 AREA_SECONDS 마다 배경 스레드 하나가 다시 받아
cache_dir 에 둔다(재시작해도 파일에서 읽는다). 받는 동안 · 실패해도 요청은 지금 가진 자료로 곧바로 답한다.
행사 글(제목 · 장소 · 요금)의 외국어는 행사를 받을 때마다 따로 배경에서 채운다(services/event_translate.py) — 있는 것만 i18n 칸에 싣는다.
카카오는 역마다 KAKAO_SECONDS 동안 메모리에만 담는다. 키 값 · 바깥 주소는 로그에 찍지 않는다(결과 코드만).
"""
from __future__ import annotations

import math
import threading
import time
import urllib.error
from datetime import date, datetime
from typing import TYPE_CHECKING, Any, cast

from server.clock import KST
from server.config import CourseConfig
from server.services.event_translate import EventTranslator
from server.sources import kakao, seoul_open
from server.sources.osrm import OsrmSource
from server.sources.seoul_open import SeoulOpenError
from server.store import journey_data
from server.store.course_cache import CourseCache, read_curated

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    FetchAll = Callable[..., list[dict[str, Any]]]   # (key, service, *filters) → 줄 목록
    Fetch = Callable[..., tuple[int, list[dict[str, Any]]]]   # (key, service, start, end, *filters) → (전체 건수, 줄)
    Category = Callable[[str, str, float, float, int], list[dict[str, Any]]]
    Table = Callable[[list[str], str], dict[str, Any]]
    Spawn = Callable[[Callable[[], None]], None]

RADIUS_M = 800            # 역에서 걸어서 10분 남짓
AREA_RADIUS_M = 500       # 역에서 이만큼 안의 상권 중심만 「동네」로 본다
MAX_PLACES = 3
EVENT_SECONDS = 6 * 3600
AREA_SECONDS = 7 * 86400  # 추정매출은 분기 자료
KAKAO_SECONDS = 86400
USE_KAKAO = False         # 카카오 장소(명소 · 문화시설 · 카페 · 음식점) 섞기 — 이번엔 문화행사만(2026-11-29 사용자 결정 ←6 · 켜면 다시 섞는다)
ANSWER_SECONDS = 600      # 역마다 완성된 답을 이만큼 같이 쓴다(OSRM 걷기 표를 요청마다 부르지 않게)
FAIL_SECONDS = 600        # 받기에 실패하면 이만큼 뒤에 다시
WALK_DETOUR, WALK_SPEED = 1.3, 1.2   # services/journey_graph.py 와 같은 값(그 모듈은 import 하면 자료를 읽어서 따로 둔다)
KINDS = ("event", "sight", "culture", "cafe", "food")
KAKAO_KIND = {"AT4": "sight", "CT1": "culture", "CE7": "cafe", "FD6": "food"}
SOURCES = {   # 출처 표시(응답 attribution · 장소마다 source 의 뜻) — 웹 · 앱은 이 글자를 그대로 보인다
    "seoul_event": "서울 열린데이터광장 문화행사 정보(OA-15486)",
    "seoul_event_eng": "서울시 실시간 도시데이터(영문)(OA-22714)",   # 공식 외국어 글을 실었을 때(이용조건: 출처 표시)
    "seoul_area": "서울 열린데이터광장 상권분석 추정매출(OA-15572) · 상권영역",
    "kakao": "카카오맵",
}


def _meters(a: tuple[float, float], b: tuple[float, float]) -> float:
    k = math.cos(math.radians((a[0] + b[0]) / 2))
    return math.hypot((a[0] - b[0]) * 111320, (a[1] - b[1]) * 111320 * k)


def tm_to_wgs84(x: float, y: float) -> tuple[float, float]:
    """서울시 상권영역 좌표(TM 중부원점 · GRS80 — 원점 38N 127E · 가산 200000/500000 · 축척 1) → (위도, 경도).
    2026-11-29 TbgisTrdarRelm 실제 줄로 검산(황학동벼룩시장 · 배화여자대학교 — 실제 위치와 100 m 안)."""
    a, flat = 6378137.0, 1 / 298.257222101
    e2 = flat * (2 - flat)
    ep2 = e2 / (1 - e2)
    m0 = 1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256
    phi0 = math.radians(38.0)
    origin = a * (m0 * phi0 - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * math.sin(2 * phi0)
                  + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * math.sin(4 * phi0) - (35 * e2 ** 3 / 3072) * math.sin(6 * phi0))
    mu = (origin + y - 500000.0) / (a * m0)
    e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    phi1 = (mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * math.sin(4 * mu)
            + (151 * e1 ** 3 / 96) * math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * math.sin(8 * mu))
    c1, t1 = ep2 * math.cos(phi1) ** 2, math.tan(phi1) ** 2
    n1 = a / math.sqrt(1 - e2 * math.sin(phi1) ** 2)
    r1 = a * (1 - e2) / (1 - e2 * math.sin(phi1) ** 2) ** 1.5
    d = (x - 200000.0) / n1
    lat = phi1 - (n1 * math.tan(phi1) / r1) * (d * d / 2 - (5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * ep2) * d ** 4 / 24
                                              + (61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * ep2 - 3 * c1 * c1) * d ** 6 / 720)
    lng = (d - (1 + 2 * t1 + c1) * d ** 3 / 6 + (5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * ep2 + 24 * t1 * t1) * d ** 5 / 120) / math.cos(phi1)
    return math.degrees(lat), 127.0 + math.degrees(lng)


def _float(raw: Any) -> float | None:
    try:
        value = float(raw)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) else None


def _link(raw: str) -> str:
    """바깥 링크는 http(s) 주소만(javascript: 같은 것은 빈 글자)."""
    return raw if raw.startswith(("https://", "http://")) else ""


def _in_capital(lat: float, lng: float) -> bool:
    return 36.8 <= lat <= 38.3 and 126.3 <= lng <= 127.9


def slim_event(row: dict[str, Any]) -> dict[str, Any] | None:
    """culturalEventInfo 한 줄 → 쓸 칸만. 좌표가 없거나 수도권 밖이면 None. 링크는 문화포털 상세(HMPG_ADDR) 먼저, 없으면 주최 쪽(ORG_LINK)."""
    lat, lng = _float(row.get("LAT")), _float(row.get("LOT"))
    start, end = str(row.get("STRTDATE") or "")[:10], str(row.get("END_DATE") or "")[:10]
    if lat is None or lng is None or not _in_capital(lat, lng) or len(start) != 10 or len(end) != 10:
        return None
    link = str(row.get("HMPG_ADDR") or "").strip() or str(row.get("ORG_LINK") or "").strip()
    return {"name": str(row.get("TITLE") or "").strip(), "category": str(row.get("CODENAME") or "").strip(),
            "venue": str(row.get("PLACE") or "").strip(), "date": str(row.get("DATE") or "").strip(),
            "start": start, "end": end, "lat": lat, "lng": lng, "link": _link(link),
            "image": _link(str(row.get("MAIN_IMG") or "").strip()),   # 대표 그림(문화포털 주소 · http(s) 만)
            "free": str(row.get("IS_FREE") or "").strip() == "무료", "fee": str(row.get("USE_FEE") or "").strip()}


def build_areas(relm: list[dict[str, Any]], sales: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """상권영역(좌표) + 추정매출(분기 · 업종마다 한 줄) → 상권마다 {code, name, kind, lat, lng, top(매출 큰 업종 3), sales}."""
    by_area: dict[str, dict[str, float]] = {}
    for row in sales:
        amount = _float(row.get("THSMON_SELNG_AMT"))
        code, kind = str(row.get("TRDAR_CD") or ""), str(row.get("SVC_INDUTY_CD_NM") or "")
        if amount is None or not code or not kind:
            continue
        kinds = by_area.setdefault(code, {})
        kinds[kind] = kinds.get(kind, 0.0) + amount
    out: list[dict[str, Any]] = []
    for row in relm:
        x, y, code = _float(row.get("XCNTS_VALUE")), _float(row.get("YDNTS_VALUE")), str(row.get("TRDAR_CD") or "")
        if x is None or y is None or code not in by_area:
            continue
        lat, lng = tm_to_wgs84(x, y)
        kinds = by_area[code]
        top = sorted(kinds, key=lambda name: -kinds[name])[:3]
        out.append({"code": code, "name": str(row.get("TRDAR_CD_NM") or ""), "kind": str(row.get("TRDAR_SE_CD_NM") or ""),
                    "lat": lat, "lng": lng, "top": top, "sales": sum(kinds.values())})
    return out


def quarter_of(day: date) -> str:
    return f"{day.year}{(day.month - 1) // 3 + 1}"


def previous_quarter(code: str) -> str:
    year, quarter = int(code[:4]), int(code[4])
    return f"{year - 1}4" if quarter == 1 else f"{year}{quarter - 1}"


def _start_thread(job: Callable[[], None]) -> None:
    threading.Thread(target=job, daemon=True).start()


class CourseService:
    def __init__(self, config: CourseConfig | None = None, *, fetch_all: FetchAll | None = None, fetch: Fetch | None = None,
                 category: Category | None = None, table: Table | None = None, cache: CourseCache | None = None,
                 stations: list[dict[str, Any]] | None = None, clock: Callable[[], datetime] | None = None,
                 monotonic: Callable[[], float] | None = None, spawn: Spawn | None = None, use_kakao: bool = USE_KAKAO,
                 translator: EventTranslator | None = None):
        self.config = config or CourseConfig.from_env()
        self._use_kakao = use_kakao
        self._fetch_all = fetch_all or seoul_open.fetch_all
        self._fetch = fetch or seoul_open.fetch
        self._category = category or kakao.category_places
        self._table = table or OsrmSource(self.config.osrm_url).table
        self._cache = cache or CourseCache(self.config.cache_dir)
        self._translator = translator or EventTranslator(self.config, self._cache, self._log)
        self._stations = stations
        self._clock = clock or (lambda: datetime.now(KST))
        self._monotonic = monotonic or time.monotonic
        self._spawn: Spawn = spawn or _start_thread
        self._lock = threading.Lock()
        self._events: list[dict[str, Any]] = []
        self._areas: list[dict[str, Any]] = []
        self._quarter = ""
        self._next_events = self._next_areas = 0.0   # 다음에 받을 때(monotonic)
        self._busy = False
        self._loaded = False
        self._kakao: dict[tuple[int, str], tuple[float, list[dict[str, Any]]]] = {}
        self._answers: dict[int, tuple[float, dict[str, Any]]] = {}
        self._today_events: tuple[str, int, int, dict[str, Any]] | None = None   # (날짜, 행사 목록 id, 외국어 장부 번호, 답) — 지도 행사 층
        self._texts_stamp = -1   # _answers 를 만든 외국어 장부 번호
        self._logged: dict[str, float] = {}

    # ── 역 ──
    def stations(self) -> list[dict[str, Any]]:
        if self._stations is None:
            nodes = cast("list[dict[str, Any]]", journey_data.read(journey_data.METRO)["nodes"])
            self._stations = [{"id": int(n["id"]), "name": str(n["name"]), "lat": float(n["lat"]), "lng": float(n["lon"]),
                               "lines": list(n.get("lines") or [])} for n in nodes]
        return self._stations

    def find_station(self, raw: str) -> tuple[dict[str, Any] | None, int]:
        """역 이름이나 id(숫자) → (역, 같은 이름 수). 이름이 겹치면(신촌 · 양평) (None, 2)."""
        if raw.isascii() and raw.isdigit():   # '²' 처럼 isdigit 만 참인 글자는 이름으로 본다(int 가 ValueError)
            hits = [s for s in self.stations() if s["id"] == int(raw)]
        else:
            name = raw.removesuffix("역") if raw.endswith("역") and raw != "역" else raw
            hits = [s for s in self.stations() if s["name"] in (raw, name)]
        return (hits[0] if len(hits) == 1 else None), len(hits)

    # ── 공공데이터 받기(배경) ──
    def _log(self, reason: str) -> None:
        now = self._monotonic()
        if now - self._logged.get(reason, -FAIL_SECONDS) >= FAIL_SECONDS:
            self._logged[reason] = now
            print(f"course: {reason}", flush=True)   # 키 · 주소는 찍지 않는다

    def _load_files(self) -> None:
        """처음 한 번: 파일 캐시를 읽고, 남은 수명만큼 다음 받기를 미룬다."""
        now_wall, now = time.time(), self._monotonic()
        events = self._cache.read("events")
        if events and isinstance(events.get("rows"), list):
            self._events = cast("list[dict[str, Any]]", events["rows"])
            self._next_events = now + max(0.0, EVENT_SECONDS - (now_wall - float(events.get("savedAt") or 0)))
        areas = self._cache.read("areas")
        if areas and isinstance(areas.get("areas"), list):
            self._areas, self._quarter = cast("list[dict[str, Any]]", areas["areas"]), str(areas.get("quarter") or "")
            self._next_areas = now + max(0.0, AREA_SECONDS - (now_wall - float(areas.get("savedAt") or 0)))

    def _ensure_fresh(self) -> None:
        """오래됐으면 배경에서 다시 받는다(한 번에 하나). 키가 없으면 받지 않는다."""
        with self._lock:
            first = not self._loaded
            if first:
                self._loaded = True
                self._load_files()
            fill = first and bool(self._events) and self._monotonic() < self._next_events
        if fill:   # 다시 켠 뒤 다음 받기(최대 6시간)를 기다리지 않고 빈 글부터
            self._spawn(self._fill_texts)
        with self._lock:
            if not self.config.seoul_key or self._busy:
                return
            now = self._monotonic()
            want_events, want_areas = now >= self._next_events, now >= self._next_areas
            if not (want_events or want_areas):
                return
            self._busy = True
        self._spawn(lambda: self._refresh(want_events, want_areas))

    def _save(self, name: str, body: dict[str, Any]) -> None:
        """파일 캐시 쓰기 — 실패해도(폴더 권한 · 디스크) 받은 자료는 메모리에 쓰고 다음 받기는 제 수명대로 미룬다."""
        try:
            self._cache.write(name, body)
        except OSError as exc:
            self._log(f"캐시 쓰기 실패 {name} {type(exc).__name__}")

    def _refresh(self, want_events: bool, want_areas: bool) -> None:
        try:
            if want_events:
                self._refresh_events()
            if want_areas:
                self._refresh_areas()
        except Exception as exc:   # 예상 밖 오류도 다음 요청마다 다시 받지 않게 미룬다
            self._log(f"받기 처리 오류 {type(exc).__name__}")
            with self._lock:
                later = self._monotonic() + FAIL_SECONDS
                if want_events:
                    self._next_events = max(self._next_events, later)
                if want_areas:
                    self._next_areas = max(self._next_areas, later)
        finally:
            with self._lock:
                self._busy = False

    def _refresh_events(self) -> None:
        key = self.config.seoul_key
        try:
            rows = self._fetch_all(key, "culturalEventInfo")
        except (SeoulOpenError, OSError, ValueError, urllib.error.URLError) as exc:
            self._log(f"문화행사 받기 실패 {getattr(exc, 'code', type(exc).__name__)}")
            with self._lock:
                self._next_events = self._monotonic() + FAIL_SECONDS
            return
        today = self._clock().date().isoformat()
        events = [event for row in rows if (event := slim_event(row)) and event["end"] >= today]
        self._save("events", {"savedAt": time.time(), "rows": events})
        with self._lock:
            self._events, self._next_events = events, self._monotonic() + EVENT_SECONDS
            self._answers.clear()   # 막 켠 뒤 공공 자료 없이 만든 답을 버린다
        self._spawn(self._fill_texts)   # 번역은 몇 분 걸린다 — 받기(_busy)를 붙잡지 않게 따로

    def _fill_texts(self) -> None:
        try:
            self._translator.fill(self._events, self._clock().date().isoformat())
        except Exception as exc:   # 번역이 잘못돼도 행사 목록은 그대로 나간다
            self._log(f"행사 글 번역 처리 오류 {type(exc).__name__}")

    def _refresh_areas(self) -> None:
        key = self.config.seoul_key
        try:
            quarter = quarter_of(self._clock().date())
            for _ in range(6):   # 아직 안 나온 분기는 INFO-200(0건) — 나온 것까지 거슬러 간다
                if self._fetch(key, "VwsmTrdarSelngQq", 1, 1, quarter)[0] > 0:
                    break
                quarter = previous_quarter(quarter)
            else:
                raise SeoulOpenError("NO_QUARTER")
            sales = self._fetch_all(key, "VwsmTrdarSelngQq", quarter)
            relm = self._fetch_all(key, "TbgisTrdarRelm")
        except (SeoulOpenError, OSError, ValueError, urllib.error.URLError) as exc:
            self._log(f"상권 받기 실패 {getattr(exc, 'code', type(exc).__name__)}")
            with self._lock:
                self._next_areas = self._monotonic() + FAIL_SECONDS
            return
        areas = build_areas(relm, sales)
        self._save("areas", {"savedAt": time.time(), "quarter": quarter, "areas": areas})
        with self._lock:
            self._areas, self._quarter, self._next_areas = areas, quarter, self._monotonic() + AREA_SECONDS
            self._answers.clear()

    # ── 고르기 ──
    def _kakao_docs(self, station: dict[str, Any], code: str) -> list[dict[str, Any]]:
        if not self.config.kakao_key:
            return []
        key, now = (int(station["id"]), code), self._monotonic()
        hit = self._kakao.get(key)
        if hit and now < hit[0]:
            return hit[1]
        try:
            docs = self._category(self.config.kakao_key, code, station["lat"], station["lng"], RADIUS_M)
            ttl = KAKAO_SECONDS
        except (OSError, ValueError, RuntimeError, urllib.error.URLError) as exc:
            self._log(f"카카오 {code} 실패 {type(exc).__name__}")
            docs, ttl = [], FAIL_SECONDS
        if len(self._kakao) > 4000:
            self._kakao.clear()
        self._kakao[key] = (now + ttl, docs)
        return docs

    def _kakao_place(self, station: dict[str, Any], code: str, taken: set[str]) -> dict[str, Any] | None:
        """그 종류에서 카카오 차례(정확도순)대로 첫 장소 — 이미 고른 이름 · 좌표가 이상한 것은 건너뛴다."""
        for doc in self._kakao_docs(station, code):
            name = str(doc.get("place_name") or "").strip()
            lat, lng = _float(doc.get("y")), _float(doc.get("x"))
            if not name or name in taken or lat is None or lng is None:
                continue
            # 카카오 장소는 링크를 내지 않는다(「자세히」는 문화행사 · 직접 다듬은 제휴 링크에만 — 2026-11-29 사용자 결정)
            return {"name": name, "kind": KAKAO_KIND[code], "category": str(doc.get("category_name") or "").strip(),
                    "lat": lat, "lng": lng, "link": "", "source": "kakao"}
        return None

    def _event_places(self, station: dict[str, Any], today: str) -> list[dict[str, Any]]:
        """오늘 하는 행사 중 역에서 RADIUS_M 안 — 가까운 차례(이름이 같은 것은 한 번)."""
        here = (float(station["lat"]), float(station["lng"]))
        near: list[tuple[float, dict[str, Any]]] = []
        for event in self._events:
            if not event["start"] <= today <= event["end"]:
                continue
            metres = _meters(here, (event["lat"], event["lng"]))
            if metres <= RADIUS_M:
                near.append((metres, event))
        near.sort(key=lambda pair: pair[0])
        out: list[dict[str, Any]] = []
        names: set[str] = set()
        for _metres, event in near:
            if event["name"] in names:
                continue
            names.add(event["name"])
            place: dict[str, Any] = {"name": event["name"], "kind": "event", "category": event["category"], "lat": event["lat"],
                        "lng": event["lng"], "link": event["link"], "source": "seoul_event",
                        "event": {"venue": event["venue"], "date": event["date"], "free": event["free"], "fee": event["fee"],
                                  "image": str(event.get("image") or "")}}   # 옛 파일 캐시 줄에는 image 가 없다
            texts, official = self._translator.i18n(event)
            if texts:
                place["i18n"] = texts
            if official:
                place["officialText"] = True   # 출처 표시용 — _build 가 뺀다
            out.append(place)
        return out

    def _curated(self, station: dict[str, Any]) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for entry in read_curated(self.config.curated_file):
            match = str(entry.get("id") or "") == str(station["id"]) if entry.get("id") else entry.get("station") == station["name"]
            if not match:
                continue
            for raw in cast("list[Any]", entry.get("places") or []):
                if not isinstance(raw, dict):
                    continue
                place = cast("dict[str, Any]", raw)
                lat, lng, kind = _float(place.get("lat")), _float(place.get("lng")), str(place.get("kind") or "")
                if lat is None or lng is None or kind not in KINDS or not str(place.get("name") or "").strip():
                    continue
                link = str(place.get("link") or "").strip()
                out.append({"name": str(place["name"]).strip(), "kind": kind, "category": str(place.get("category") or "").strip(),
                            "lat": lat, "lng": lng, "link": _link(link), "source": "curated",
                            "sourceLabel": str(place.get("source") or "슝").strip()})
        return out[:MAX_PLACES]

    def _area(self, station: dict[str, Any]) -> dict[str, Any] | None:
        here = (float(station["lat"]), float(station["lng"]))
        near = [(_meters(here, (area["lat"], area["lng"])), area) for area in self._areas]
        near = [pair for pair in near if pair[0] <= AREA_RADIUS_M]
        if not near:
            return None
        area = max(near, key=lambda pair: pair[1]["sales"])[1]   # 역 둘레에서 가장 붐비는 상권
        return {"name": area["name"], "kind": area["kind"], "quarter": self._quarter, "top": area["top"], "source": "seoul_area"}

    def _walk_minutes(self, station: dict[str, Any], places: list[dict[str, Any]]) -> list[int]:
        here = (float(station["lat"]), float(station["lng"]))
        coords = [f"{here[1]:.6f},{here[0]:.6f}"] + [f"{p['lng']:.6f},{p['lat']:.6f}" for p in places]
        straight = [_meters(here, (p["lat"], p["lng"])) * WALK_DETOUR / WALK_SPEED for p in places]
        try:
            row = cast("list[float | None]", self._table(coords, "sources=0&destinations=" + ";".join(str(i) for i in range(1, len(coords))))["durations"][0])
            seconds = [value if value is not None else fallback for value, fallback in zip(row, straight)]
        except (OSError, ValueError, KeyError, IndexError, TypeError):
            seconds = straight
        return [max(1, math.ceil(value / 60)) for value in seconds]

    def course(self, station: dict[str, Any]) -> dict[str, Any]:
        """역 하나의 답(바깥 자료가 모두 실패해도 ok:true · 빈 places). 같은 역은 ANSWER_SECONDS 동안 같은 답
        (빈 답은 캐시하지 않고, 공공 자료를 새로 받으면 캐시를 비운다)."""
        self._ensure_fresh()
        now = self._monotonic()
        stamp = self._translator.texts.stamp()
        with self._lock:
            if stamp != self._texts_stamp:   # 행사 글 외국어가 새로 생겼다
                self._answers.clear()
                self._texts_stamp = stamp
            hit = self._answers.get(int(station["id"]))
        if hit and now < hit[0]:
            return hit[1]
        body = self._build(station)
        if not body["places"]:   # 빈 답(바깥 자료 실패 · 아직 못 받음)은 캐시하지 않는다
            return body
        with self._lock:
            if len(self._answers) > 2000:
                self._answers.clear()
            self._answers[int(station["id"])] = (now + ANSWER_SECONDS, body)
        return body

    def events_today(self) -> dict[str, Any]:
        """오늘 하는 문화행사 전체(지도 행사 층) — 받아 둔 캐시에서만 고른다(바깥을 기다리지 않는다).
        좌표 없는 · 수도권 밖 행사는 slim_event 가 이미 뺐다. 날짜 · 받은 목록 · 외국어 장부가 같으면 같은 답."""
        self._ensure_fresh()
        today = self._clock().date().isoformat()
        stamp = self._translator.texts.stamp()
        with self._lock:
            events, kept = self._events, self._today_events
        if kept and kept[:3] == (today, id(events), stamp):
            return kept[3]
        picked = [event for event in events if event["start"] <= today <= event["end"] and event["name"]]
        rows: list[dict[str, Any]] = [{"name": event["name"], "category": event["category"], "venue": event["venue"], "date": event["date"],
                 "free": event["free"], "fee": event["fee"], "lat": event["lat"], "lng": event["lng"],
                 "link": event["link"], "image": str(event.get("image") or "")}   # 옛 파일 캐시 줄에는 image 가 없다
                for event in picked]
        attribution = [SOURCES["seoul_event"]] if rows else []
        for row in rows:
            texts, official = self._translator.i18n(row)
            if texts:
                row["i18n"] = texts
            if official and SOURCES["seoul_event_eng"] not in attribution:
                attribution.append(SOURCES["seoul_event_eng"])
        body = {"ok": True, "date": today, "events": rows, "attribution": attribution,
                "updatedAt": self._clock().isoformat(timespec="seconds")}
        with self._lock:
            self._today_events = (today, id(events), stamp, body)
        return body

    def _build(self, station: dict[str, Any]) -> dict[str, Any]:
        today = self._clock().date().isoformat()
        places = self._curated(station)
        kinds = {place["kind"] for place in places}
        taken = {place["name"] for place in places}

        def add(place: dict[str, Any] | None) -> bool:
            if place is None or len(places) >= MAX_PLACES or place["kind"] in kinds or place["name"] in taken:
                return False
            places.append(place)
            kinds.add(place["kind"])
            taken.add(place["name"])
            return True

        events = self._event_places(station, today)
        if self._use_kakao:   # 섞기: 행사(없으면 명소 → 문화시설) 하나 + 카페 + 음식점, 종류마다 하나
            if not kinds & {"event", "sight", "culture"}:
                if not add(events[0] if events else None) and not add(self._kakao_place(station, "AT4", taken)):
                    add(self._kakao_place(station, "CT1", taken))
            for code in ("CE7", "FD6"):
                if len(places) < MAX_PLACES and KAKAO_KIND[code] not in kinds:
                    add(self._kakao_place(station, code, taken))
        else:   # 문화행사만: 직접 다듬은 곳 뒤로 가까운 행사를 채운다(카카오는 부르지 않는다)
            for event in events:
                if len(places) >= MAX_PLACES:
                    break
                if event["name"] not in taken:
                    places.append(event)
                    taken.add(event["name"])
        for place, minutes in zip(places, self._walk_minutes(station, places) if places else []):
            place["walkMin"] = minutes
        area = self._area(station)
        used: set[str] = {str(place["source"]) for place in places}
        if any([place.pop("officialText", False) for place in places]):
            used.add("seoul_event_eng")
        if area:
            used.add("seoul_area")
        attribution = [SOURCES[name] for name in SOURCES if name in used]
        attribution += sorted({place["sourceLabel"] for place in places if place["source"] == "curated"})
        for place in places:
            place.pop("sourceLabel", None)
        return {"ok": True, "station": {"id": station["id"], "name": station["name"], "lat": station["lat"], "lng": station["lng"]},
                "places": places, "area": area, "attribution": attribution, "updatedAt": self._clock().isoformat(timespec="seconds")}
