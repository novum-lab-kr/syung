"""바깥 API 사용 기록(sources/api_usage.py)을 파일에 잇고 관리 화면 모양으로 낸다.

부를 때마다 파일을 쓰면 걷기처럼 길찾기 하나에 여러 번 부르는 것이 느려져, 메모리에서 세고 배경 작업이 바뀌었을 때만 통째로 쓴다.
서버를 다시 켜면 마지막으로 쓴 데서 이어 센다 — 그 사이(최대 jobs/api_usage.py SAVE_EVERY 초)에 센 것만 잃는다.
"""
from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

from server.clock import KST
from server.config import ApiUsageConfig, ApnsConfig, CourseConfig, FcmConfig, FunPlacesConfig, JourneyConfig, WeatherConfig
from server.sources.api_usage import USAGE
from server.store.course_cache import CourseCache

if TYPE_CHECKING:   # 타입만
    from server.sources.api_usage import ApiUsage

FILE = "api-usage"
LABELS = {"kakao": "카카오 장소 · 주소", "kma": "기상청 날씨", "juso": "영문 주소(행정안전부)", "seoulOpen": "서울 열린데이터광장",
          "naru": "나루 장소", "osrm": "걷기 길찾기(OSRM)", "apns": "Apple 푸시(APNs)", "fcm": "Android 푸시(FCM)"}


def configured_services() -> dict[str, bool]:
    """부를 설정(키 · 주소)이 들어 있는지만. 값이 맞는지는 불러 봐야 안다."""
    course = CourseConfig.from_env()   # 카카오 키 · 걷기 주소는 길찾기와 같은 환경 변수를 읽는다
    return {"kakao": bool(course.kakao_key), "kma": bool(WeatherConfig.from_env().kma_key), "juso": _juso_configured(),
            "seoulOpen": bool(course.seoul_key), "naru": bool(FunPlacesConfig.from_env().api_url),
            "osrm": bool(course.osrm_url), "apns": ApnsConfig.from_env().enabled, "fcm": FcmConfig.from_env().enabled}


def _juso_configured() -> bool:
    """영문 주소는 장소 검색(JourneyConfig)만 부른다. 길찾기 설정이 틀리면(JOURNEY_WORKERS=abc) 장소 검색도 못 만드니 꺼진 것이다 —
    서버를 켤 때 본 스레드에서 부르므로 예외를 올리면 서버가 안 뜬다."""
    try:
        return bool(JourneyConfig.from_env().juso_eng_key)
    except ValueError:
        return False


def _time(stamp: float | None) -> str | None:
    return None if stamp is None else datetime.fromtimestamp(stamp, KST).isoformat(timespec="seconds")


class ApiUsageService:
    def __init__(self, usage: ApiUsage | None = None, cache: CourseCache | None = None, configured: dict[str, bool] | None = None):
        self._usage = usage or USAGE
        self._cache = cache or CourseCache(ApiUsageConfig.from_env().state_dir)
        self._configured = configured_services() if configured is None else configured
        self._saved = -1

    def restore(self) -> None:
        """켤 때 한 번 — 바깥을 부르기 전에."""
        saved = self._cache.read(FILE)
        if saved:
            self._usage.restore(saved)

    def save(self) -> bool:
        """앞에 쓴 뒤로 바뀌었으면 쓴다. 못 쓰면 OSError."""
        body = self._usage.snapshot()
        revision = body.pop("revision")
        if revision == self._saved:
            return False
        self._cache.write(FILE, body)
        self._saved = revision
        return True

    def view(self) -> dict[str, Any]:
        """{"since": 세기 시작 시각, "services": [관리 화면 한 줄 …]}."""
        now = self._usage.snapshot()
        return {"since": _time(now["since"]), "services": [
            {"key": key, "label": LABELS[key], "configured": self._configured.get(key, False), "day": now["day"],
             "calls": row["calls"], "failures": row["failures"], "lastSuccessAt": _time(row["lastSuccess"]),
             "lastFailureAt": _time(row["lastFailure"]), "lastFailureKind": row["lastFailureKind"]}
            for key, row in now["rows"].items()]}
