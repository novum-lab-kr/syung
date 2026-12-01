"""서울 실시간 혼잡도(/api/crowd): 121곳 영역 모양 + 지금 단계 · 안내 문장 · 갱신 시각 · 12시간 예보를 한 번에.

근거(2026-12-01 확인 — 서울 열린데이터광장 OA-21778 데이터셋 화면 · 첨부 「실시간 도시데이터 매뉴얼.pdf」 2026-04-14판 · Open API 명세):
- 한 번에 한 장소만 부를 수 있다 → 121곳을 한 바퀴 차례로 부른다(곳마다 PAUSE 쉬고).
- 인구는 5분 단위 시각으로 집계돼 15분 뒤 제공된다 → 한 바퀴는 refresh_seconds(최소 300초)보다 자주 돌지 않는다.
- 일반 인증키의 하루 호출 한도는 문서에 없다(하루 1,000건은 「실시간 지하철」 키 이야기). 그래서 누가 보고 있을 때만 돈다:
  마지막 요청에서 IDLE_SECONDS 가 지나면 쉬고, 다시 요청이 오면 깨어 바로 한 바퀴 돈다.
- 단계는 서울시 4단계(여유 · 보통 · 약간 붐빔 · 붐빔)를 0~3 으로. 모르는 단계 글자 · 부른 코드와 다른 AREA_CD(sample 키는 늘 POI009)
  · 시각이 깨진 줄은 버린다 — 가짜 값으로 메우지 않는다.
- 한 곳을 STALE_SECONDS 넘게 못 받으면 그곳은 뺀다. 아무 곳도 없으면 ok: false 와 빈 features(키 없음 · 서울시 실패 · 영역 파일 없음).
"""
from __future__ import annotations

import threading
import time
import unicodedata
from datetime import datetime
from typing import TYPE_CHECKING, Any, cast

from server.clock import KST
from server.config import CrowdConfig
from server.sources import seoul_open
from server.sources.seoul_open import SeoulOpenError
from server.store.crowd_areas import CrowdAreas

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    Fetch = Callable[[str, str], "dict[str, Any] | None"]

LEVELS = ("여유", "보통", "약간 붐빔", "붐빔")   # 응답 level 0~3 의 이름(서울시 글자 그대로)
_LEVEL_BY_TEXT = {name.replace(" ", ""): index for index, name in enumerate(LEVELS)}
IDLE_SECONDS = 1800    # 마지막 요청 뒤 이만큼 지나면 서울시를 부르지 않는다
STALE_SECONDS = 1800   # 한 곳을 이만큼 못 받으면 그곳은 응답에서 뺀다
LOG_SECONDS = 600      # 같은 이유 로그는 10분에 한 번
PAUSE = 0.2            # 곳마다 쉬는 초(서울시를 한꺼번에 두드리지 않게)
GIVE_UP = 5            # 연달아 이만큼 실패하면 이번 바퀴를 멈춘다(서울시 장애 때 121번 다 부르지 않게)
MESSAGE_MAX = 200      # 안내 문장 글자 수 상한(실제 문장은 50~70자) — 넘으면 자르지 않고 빈 글로


def level_of(raw: Any) -> int | None:
    """서울시 단계 글자 → 0~3(띄어쓰기는 보지 않는다). 모르는 글자면 None."""
    return _LEVEL_BY_TEXT.get(str(raw or "").replace(" ", "")) if raw is not None else None


def kst_iso(raw: Any) -> str | None:
    """서울시 시각 "YYYY-MM-DD HH:MM"(한국 시각) → ISO 8601(+09:00). 모양이 다르면 None."""
    try:
        return datetime.strptime(str(raw).strip(), "%Y-%m-%d %H:%M").replace(tzinfo=KST).isoformat()
    except ValueError:
        return None


def clean_message(raw: Any) -> str:
    """서울시 안내 문장 → 화면에 그대로 둘 글. 평문 http 로 오니 제어 · 보이지 않는 글자는 빼고 공백은 한 칸으로,
    MESSAGE_MAX 를 넘으면 빈 글(잘린 문장 · 이상한 긴 글을 보여 주지 않는다)."""
    text = "".join(" " if char.isspace() else char for char in str(raw or "")
                   if char.isspace() or not unicodedata.category(char).startswith("C"))
    text = " ".join(text.split())
    return text if len(text) <= MESSAGE_MAX else ""


def parse_place(code: str, row: dict[str, Any]) -> dict[str, Any] | None:
    """한 장소 줄 → 응답 칸(level · message · updatedAt · forecast). 쓸 수 없는 줄이면 None."""
    if str(row.get("AREA_CD") or "").strip() != code:
        return None
    level, updated = level_of(row.get("AREA_CONGEST_LVL")), kst_iso(row.get("PPLTN_TIME"))
    if level is None or updated is None:
        return None
    forecast: list[dict[str, Any]] = []
    raw_forecast = row.get("FCST_PPLTN")
    if str(row.get("FCST_YN") or "").strip().upper() == "Y" and isinstance(raw_forecast, list):
        for item in cast("list[Any]", raw_forecast):
            if not isinstance(item, dict):
                continue
            entry = cast("dict[str, Any]", item)
            at, step = kst_iso(entry.get("FCST_TIME")), level_of(entry.get("FCST_CONGEST_LVL"))
            if at is not None and step is not None:   # 깨진 칸은 그 칸만 뺀다
                forecast.append({"time": at, "level": step})
        forecast.sort(key=lambda entry: str(entry["time"]))
    return {"level": level, "message": clean_message(row.get("AREA_CONGEST_MSG")), "updatedAt": updated, "forecast": forecast}


class CrowdService:
    def __init__(self, config: CrowdConfig | None = None, *, fetch: Fetch | None = None, areas: CrowdAreas | None = None,
                 clock: Callable[[], datetime] | None = None, monotonic: Callable[[], float] | None = None,
                 pause: float = PAUSE):
        self.config = config or CrowdConfig.from_env()
        self.areas = areas or CrowdAreas(self.config.areas_file)
        self._fetch: Fetch = fetch or seoul_open.fetch_ppltn
        self._clock, self._monotonic = clock or (lambda: datetime.now(KST)), monotonic or time.monotonic
        self._pause = pause
        self._lock = threading.Lock()
        self._sweep_lock = threading.Lock()   # 한 바퀴는 한 번에 하나만
        self._values: dict[str, tuple[float, dict[str, Any]]] = {}   # 코드 → (받은 때 monotonic, 응답 칸)
        self._fetched_at: str | None = None   # 마지막으로 한 곳이라도 받은 한국 시각(ISO)
        self._swept: float | None = None      # 마지막 바퀴를 시작한 때(monotonic)
        self._asked: float | None = None      # 마지막 요청(monotonic)
        self._logged: dict[str, float] = {}
        self.wake = threading.Event()         # 쉬던 중에 요청이 오면 배경 작업(jobs/crowd.py)을 깨운다

    # ── 요청 쪽 ──────────────────────────────────────────────
    def snapshot(self) -> dict[str, Any]:
        """지금 모아 둔 것(GeoJSON FeatureCollection + ok · fetchedAt · levels). 서울시를 기다리지 않는다."""
        now = self._monotonic()
        with self._lock:
            self._asked = now
            stale = self._swept is None or now - self._swept >= self.config.refresh_seconds
            values = {code: value for code, (got, value) in self._values.items() if now - got <= STALE_SECONDS}
            fetched_at = self._fetched_at
        if stale:
            self.wake.set()
        features: list[dict[str, Any]] = []
        for area in self.areas.features():
            properties = cast("dict[str, Any]", area["properties"])
            value = values.get(str(properties.get("code") or ""))
            if value is not None:
                features.append({"type": "Feature", "properties": {**properties, **value}, "geometry": area["geometry"]})
        return {"ok": bool(features), "fetchedAt": fetched_at if features else None, "levels": list(LEVELS),
                "type": "FeatureCollection", "features": features}

    # ── 배경 쪽 ──────────────────────────────────────────────
    def wanted(self) -> bool:
        """한 바퀴 돌 때인가: 띄운 뒤 아직 한 번도 안 돌았거나, 최근 IDLE_SECONDS 안에 요청이 있었고 refresh 가 지났다."""
        now = self._monotonic()
        with self._lock:
            if self._swept is None:
                return True
            recent = self._asked is not None and now - self._asked <= IDLE_SECONDS
            return recent and now - self._swept >= self.config.refresh_seconds

    def refresh(self) -> int:
        """121곳 한 바퀴(이미 도는 중이면 바로 0). 받은 곳 수를 돌려준다."""
        if not self._sweep_lock.acquire(blocking=False):
            return 0
        try:
            return self._sweep()
        finally:
            self._sweep_lock.release()

    def _sweep(self) -> int:
        with self._lock:
            self._swept = self._monotonic()
        key = self.config.seoul_key
        if not key:
            self._log("SEOUL_OPENAPI_KEY 없음 — 혼잡도 없이 답해요")
            return 0
        codes = [str(cast("dict[str, Any]", area["properties"]).get("code") or "") for area in self.areas.features()]
        if not codes:
            self._log("영역 파일 없음 — data/crowd/areas.json")
            return 0
        got, failed = 0, 0
        for index, code in enumerate(codes):
            if index and self._pause:
                time.sleep(self._pause)
            try:
                row = self._fetch(key, code)
            except SeoulOpenError as exc:
                self._log(f"서울시 오류 {exc.code}")
                if exc.code == "INFO-100":   # 키가 틀렸다 — 나머지도 다 같다
                    break
                failed += 1
            except Exception as exc:  # noqa: BLE001 — 바깥 호출 실패(연결 · 시간 초과 · 응답 깨짐)는 그 곳만 빼고 이어 간다
                self._log(f"서울시 받기 실패 {type(exc).__name__}")   # 주소에 키가 있어 예외 글은 찍지 않는다
                failed += 1
            else:
                value = parse_place(code, row) if row is not None else None
                if value is None:
                    if row is not None:
                        self._log("쓸 수 없는 줄(코드 · 단계 · 시각)")
                    failed = 0
                    continue
                with self._lock:
                    self._values[code] = (self._monotonic(), value)
                    self._fetched_at = self._clock().isoformat(timespec="seconds")
                got, failed = got + 1, 0
            if failed >= GIVE_UP:
                break
        return got

    def _log(self, reason: str) -> None:
        now = self._monotonic()
        if now - self._logged.get(reason, -LOG_SECONDS) >= LOG_SECONDS:
            self._logged[reason] = now
            print(f"crowd: {reason}", flush=True)   # 키 · 주소는 찍지 않는다
