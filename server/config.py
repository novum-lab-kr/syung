"""환경 변수 · 비밀값을 읽는 곳은 여기 하나다. 다른 server 모듈은 os.environ 을 읽지 않는다.

설정마다 dataclass 하나, from_env() 가 기본값 · 범위 자르기를 옛 코드와 똑같이 한다.
비밀값(키) 필드는 repr=False 라서 설정을 찍어도 나오지 않는다.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import unquote, urlsplit
from typing import TYPE_CHECKING, cast

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    Strings = Callable[[], list[str]]   # 빈 글자 목록을 만드는 기본값(list)
    Env = Callable[[], dict[str, str]]   # 빈 환경을 만드는 기본값(dict)

ROOT = Path(__file__).resolve().parent.parent   # 저장소 루트(data/ 가 여기 아래)
# 역 도착 줄의 유령 행을 위치 피드 열차 번호로 거르는 노선 기본값(SUBWAY_LIVE_GHOST_LINES · 사용자 결정 2026-12-02)
GHOST_LINES = ",".join(f"{n}호선" for n in range(1, 10))


def _env(name: str, default: str) -> str:
    return os.environ.get(name, default)


@dataclass
class SubwayConfig:
    """실시간 지하철 프록시(서울시 realtimeStationArrival/ALL · realtimePosition)."""
    host: str = "127.0.0.1"
    port: int = 3113
    api_key: str = field(default="sample", repr=False)
    cache_seconds: int = 90
    focused_cache_seconds: int = 15
    daily_limit: int = 950
    quiet_hours: str = "01:40-04:25"
    source_mode: str = "all"
    burst_lines: list[str] = field(default_factory=cast("Strings", list))
    burst_every: int = 7200
    burst_dir: Path = Path("/var/lib/subway-live/position")
    position_lines: int = 0
    position_seconds: int = 25
    focus_seconds: int = 15
    position_reserve: int = 200
    position_hours: str = ""
    position_budget: int = 3000
    # 역 도착 줄의 유령 행 거르기(fresh_arrivals)에 위치 피드 열차 번호를 쓰는 노선 — ALL 을 받을 때마다 같이 읽는다(비면 끔)
    ghost_lines: list[str] = field(default_factory=cast("Strings", list))
    # 역 하나 도착 자료(realtimeStationArrival/<역>)가 전 역(ALL)보다 빨리 오는지 재기(jobs/station_probe.py, 2026-10-16 덕배): 비면 끔
    station_probe: list[str] = field(default_factory=cast("Strings", list))
    station_probe_hours: str = "07:30-09:30"
    station_probe_seconds: int = 30
    station_probe_dir: Path = Path("/var/lib/subway-live/station-probe")
    response_seconds: float = 2.0
    quota_file: Path = Path("/var/lib/subway-live/quota.json")
    samples_dir: Path = Path("/var/lib/subway-live/samples")
    health_dir: Path = Path("/var/lib/subway-live/health-days")
    probe_every: int = 30

    @classmethod
    def from_env(cls) -> SubwayConfig:
        cache_seconds = max(15, int(_env("SUBWAY_LIVE_CACHE_SECONDS", "90")))   # 60+ while the key had 1000 calls a day
        return cls(
            host=_env("SUBWAY_LIVE_HOST", "127.0.0.1"),
            port=int(_env("SUBWAY_LIVE_PORT", "3113")),
            api_key=_env("SEOUL_SUBWAY_API_KEY", "sample").strip() or "sample",
            cache_seconds=cache_seconds,
            focused_cache_seconds=max(5, min(cache_seconds, int(_env("SUBWAY_LIVE_FOCUSED_CACHE_SECONDS", "15")))),
            daily_limit=max(1, int(_env("SUBWAY_LIVE_DAILY_LIMIT", "950"))),   # raise it when the key's quota is raised
            # No upstream calls while no trains run (KST, "HH:MM-HH:MM", may wrap midnight; empty = always call).
            quiet_hours=_env("SUBWAY_LIVE_QUIET_HOURS", "01:40-04:25").strip(),   # no trains then: the last run till ~01:30, the first from ~04:30
            source_mode=_env("SUBWAY_LIVE_SOURCE", "all"),
            burst_lines=[l for l in _env("SUBWAY_LIVE_BURST_LINES", "2호선,5호선,6호선,7호선,9호선").split(",") if l.strip()],
            burst_every=int(_env("SUBWAY_LIVE_BURST_EVERY", "7200")),
            burst_dir=Path(_env("SUBWAY_LIVE_BURST_DIR", "/var/lib/subway-live/position")),
            position_lines=max(0, int(_env("SUBWAY_LIVE_POSITION_LINES", "0"))),
            position_seconds=max(10, int(_env("SUBWAY_LIVE_POSITION_SECONDS", "25"))),
            focus_seconds=max(5, int(_env("SUBWAY_LIVE_FOCUS_SECONDS", "15"))),
            position_reserve=max(0, int(_env("SUBWAY_LIVE_POSITION_RESERVE", "200"))),   # calls kept for the map
            # only at these KST times ("07:00-09:30,17:30-20:00"; empty = all day)
            position_hours=_env("SUBWAY_LIVE_POSITION_HOURS", "").strip(),
            # however many people look at however many lines, the overlay makes at most this many calls a day
            position_budget=max(0, int(_env("SUBWAY_LIVE_POSITION_BUDGET", "3000"))),
            # 2026-12-02 유령 행(70xx · 71xx)은 7호선에서 봤다 — 사용자 결정으로 1~9호선 모두(한 노선 하루 약 850~960회 · ALL 90초마다)
            ghost_lines=[l.strip() for l in _env("SUBWAY_LIVE_GHOST_LINES", GHOST_LINES).split(",") if l.strip()],
            station_probe=[s.strip() for s in _env("SUBWAY_LIVE_STATION_PROBE", "군자,건대입구,강남").split(",") if s.strip()],
            station_probe_hours=_env("SUBWAY_LIVE_STATION_PROBE_HOURS", "07:30-09:30").strip(),
            station_probe_seconds=max(15, int(_env("SUBWAY_LIVE_STATION_PROBE_SECONDS", "30"))),
            station_probe_dir=Path(_env("SUBWAY_LIVE_STATION_PROBE_DIR", "/var/lib/subway-live/station-probe")),
            # Identical requests within this many seconds get the same bytes
            response_seconds=max(0.0, float(_env("SUBWAY_LIVE_RESPONSE_SECONDS", "2"))),
            quota_file=Path(_env("SUBWAY_LIVE_QUOTA_FILE", "/var/lib/subway-live/quota.json")),
            # 이상 감지(/api/health): subway-sampler 기록 · 하루 요약을 두는 곳, 사람이 안 보는 노선의 위치 피드 확인 간격(0 = 끔)
            samples_dir=Path(_env("SUBWAY_LIVE_SAMPLES_DIR", "/var/lib/subway-live/samples")),
            health_dir=Path(_env("SUBWAY_LIVE_HEALTH_DIR", "/var/lib/subway-live/health-days")),
            probe_every=max(0, int(_env("SUBWAY_LIVE_PROBE_EVERY", "30"))),
        )


@dataclass
class BusConfig:
    """서울 버스 위치(getBusPosByRtid). 옛 bus_live_proxy.Config."""
    key: str = field(default="", repr=False)
    mode: str = "auto"
    cache_seconds: float = 30
    stale_seconds: float = 300
    daily_limit: int = 950
    min_interval: float = 1
    timeout: float = 8
    quota_file: Path = Path("/var/lib/subway-live/bus-quota.json")
    routes_file: Path = ROOT / "data" / "bus" / "routes.json"
    record_dir: Path | None = None   # 받은 위치를 날마다 저장할 폴더(없으면 저장 안 함)
    sample_routes: tuple[str, ...] = ()   # 학습용으로 알아서 부를 노선(없으면 안 부름) — sample_rotate 가 꺼졌을 때만
    sample_rotate: bool = False   # 학습 노선을 날마다 돌린다(jobs/bus_samples.py)
    sample_reserve: int = 250   # 하루 호출 중 지도 보는 사람 몫으로 남길 수

    def __post_init__(self):
        if self.mode not in ("auto", "live", "mock", "disabled"):
            raise ValueError("BUS_LIVE_MODE must be auto, live, mock or disabled")
        self.key = self.key.strip()
        self.cache_seconds = max(5, self.cache_seconds)
        self.stale_seconds = max(self.cache_seconds, self.stale_seconds)
        self.daily_limit = max(1, self.daily_limit)
        self.min_interval = max(1, self.min_interval)
        self.timeout = min(30, max(1, self.timeout))

    @classmethod
    def from_env(cls):
        # 학습용 호출(보는 사람이 없어도 부르는 것)은 기본 끔: 배울 노선을 거의 다 배워 하루 호출을 지도에 다 쓴다(2026-12-28).
        # 새 노선을 배우려면 BUS_LIVE_SAMPLE=1 — 그때만 아래 SAMPLE_ROUTES · SAMPLE_ROTATE 가 먹는다
        learn = _env("BUS_LIVE_SAMPLE", "0") == "1"
        return cls(key=_env("SEOUL_BUS_SERVICE_KEY", ""),
                   mode=_env("BUS_LIVE_MODE", "auto"),
                   cache_seconds=float(_env("BUS_LIVE_CACHE_SECONDS", "30")),
                   stale_seconds=float(_env("BUS_LIVE_STALE_SECONDS", "300")),
                   daily_limit=int(_env("BUS_LIVE_DAILY_LIMIT", "950")),
                   min_interval=float(_env("BUS_LIVE_MIN_INTERVAL", "1")),
                   timeout=float(_env("BUS_LIVE_TIMEOUT", "8")),
                   quota_file=Path(_env("BUS_LIVE_QUOTA_FILE", "/var/lib/subway-live/bus-quota.json")),
                   routes_file=Path(_env("BUS_LIVE_ROUTES_FILE", str(ROOT / "data/bus/routes.json"))),
                   record_dir=Path(d) if (d := _env("BUS_LIVE_RECORD_DIR", "/var/lib/subway-live/bus")) else None,
                   # 472(개포동–신촌로타리) · 143(정릉–개포동): 많이 타는 간선 둘
                   sample_routes=tuple(r.strip() for r in _env("BUS_LIVE_SAMPLE_ROUTES", "100100075,100100022").split(",") if r.strip()) if learn else (),
                   sample_rotate=learn and _env("BUS_LIVE_SAMPLE_ROTATE", "1") != "0",
                   sample_reserve=int(_env("BUS_LIVE_SAMPLE_RESERVE", "250")))

    @classmethod
    def gyeonggi_from_env(cls):
        """경기 버스 위치(지도). 키는 서울과 같은 포털 계정 키, 하루 한도는 따로(운영계정 10,000번 · 2026-12-29 승인). 한도 0 이면 끈다."""
        limit = int(_env("GYEONGGI_BUS_LIVE_DAILY_LIMIT", "9500"))
        return cls(key=_env("SEOUL_BUS_SERVICE_KEY", ""),
                   mode=_env("BUS_LIVE_MODE", "auto") if limit > 0 else "disabled",
                   cache_seconds=float(_env("BUS_LIVE_CACHE_SECONDS", "30")),
                   stale_seconds=float(_env("BUS_LIVE_STALE_SECONDS", "300")),
                   daily_limit=limit,
                   min_interval=float(_env("BUS_LIVE_MIN_INTERVAL", "1")),
                   timeout=float(_env("BUS_LIVE_TIMEOUT", "8")),
                   quota_file=Path(_env("GYEONGGI_BUS_LIVE_QUOTA_FILE", "/var/lib/subway-live/gyeonggi-bus-quota.json")),
                   routes_file=ROOT / "data" / "bus" / "gyeonggi" / "index.json")


@dataclass
class ArrivalConfig:
    """정류장 도착 정보. 버스 위치와 같은 키를 쓰지만 한도 · 장부는 따로다(개발계정 하루 1,000번)."""
    key: str = field(default="", repr=False)
    mode: str = "auto"
    cache_seconds: float = 20   # 같은 정류장은 20초 동안 여러 사람이 함께 쓴다
    stale_seconds: float = 120   # 다시 못 받으면 2분까지는 지난 값을 '지연'으로 보여 준다
    daily_limit: int = 950
    min_interval: float = 1   # 정류장이 달라도 1초에 한 번만 부른다
    timeout: float = 8
    quota_file: Path = Path("/var/lib/subway-live/bus-arrival-quota.json")
    stops_file: Path = ROOT / "data" / "bus" / "stops.json"
    routes_file: Path = ROOT / "data" / "bus" / "routes.json"   # 예시(mock) 도착 정보에만 쓴다

    def __post_init__(self):
        if self.mode not in ("auto", "live", "mock", "disabled"):
            raise ValueError("BUS_LIVE_MODE must be auto, live, mock or disabled")
        self.key = self.key.strip()
        self.cache_seconds = max(5, self.cache_seconds)
        self.stale_seconds = max(self.cache_seconds, self.stale_seconds)
        self.daily_limit = max(1, self.daily_limit)
        self.min_interval = max(1, self.min_interval)
        self.timeout = min(30, max(1, self.timeout))

    @classmethod
    def from_env(cls):
        return cls(key=_env("SEOUL_BUS_SERVICE_KEY", ""),
                   mode=_env("BUS_LIVE_MODE", "auto"),
                   cache_seconds=float(_env("BUS_ARRIVAL_CACHE_SECONDS", "20")),
                   daily_limit=int(_env("BUS_ARRIVAL_DAILY_LIMIT", "950")),
                   timeout=float(_env("BUS_LIVE_TIMEOUT", "8")),
                   quota_file=Path(_env("BUS_ARRIVAL_QUOTA_FILE", "/var/lib/subway-live/bus-arrival-quota.json")),
                   stops_file=Path(_env("BUS_LIVE_STOPS_FILE", str(ROOT / "data/bus/stops.json"))),
                   routes_file=Path(_env("BUS_LIVE_ROUTES_FILE", str(ROOT / "data/bus/routes.json"))))

    @classmethod
    def gyeonggi_from_env(cls):
        """경기 버스도착정보(길찾기만 쓴다). 키는 서울과 같은 포털 계정 키, 하루 한도는 따로(운영계정 10,000번 · 2026-12-28 승인)."""
        return cls(key=_env("SEOUL_BUS_SERVICE_KEY", ""),
                   mode=_env("BUS_LIVE_MODE", "auto"),
                   cache_seconds=float(_env("BUS_ARRIVAL_CACHE_SECONDS", "20")),
                   daily_limit=int(_env("GYEONGGI_BUS_DAILY_LIMIT", "9500")),
                   timeout=float(_env("BUS_LIVE_TIMEOUT", "8")),
                   quota_file=Path(_env("GYEONGGI_BUS_QUOTA_FILE", "/var/lib/subway-live/gyeonggi-bus-arrival-quota.json")))

    @classmethod
    def gyeonggi_samples_from_env(cls):
        """경기 운행 기록 모으기(services/gyeonggi_samples.py): 길찾기와 다른 장부 · 다른 하루 한도. 0 이면 끈다."""
        limit = int(_env("GYEONGGI_BUS_SAMPLE_LIMIT", "1900"))
        return cls(key=_env("SEOUL_BUS_SERVICE_KEY", ""),
                   mode=_env("BUS_LIVE_MODE", "auto") if limit > 0 else "disabled",
                   daily_limit=limit,
                   timeout=float(_env("BUS_LIVE_TIMEOUT", "8")),
                   quota_file=Path(_env("GYEONGGI_BUS_SAMPLE_QUOTA_FILE", "/var/lib/subway-live/gyeonggi-bus-sample-quota.json")))


def gyeonggi_record_dir() -> Path:
    return Path(_env("GYEONGGI_BUS_RECORD_DIR", "/var/lib/subway-live/bus-gyeonggi"))


@dataclass
class BusServerConfig:
    """버스만 따로 띄울 때(python3 server/bus_live_proxy.py)의 주소."""
    host: str = "127.0.0.1"
    port: int = 3114

    @classmethod
    def from_env(cls):
        return cls(host=_env("BUS_LIVE_HOST", "127.0.0.1"), port=int(_env("BUS_LIVE_PORT", "3114")))


@dataclass
class JourneyConfig:
    """길찾기: 장소 검색(카카오) · 외국어 화면의 영문 주소(행안부 영문주소 API) · 걷기(OSRM) · 탐색 일꾼 수."""
    kakao_key: str = field(default="", repr=False)
    juso_eng_key: str = field(default="", repr=False)
    osrm_url: str = "http://127.0.0.1:5000"
    workers: int = 3
    # 밤마다 다시 배운 노선 빠르기(pipeline/retrain_live_timing.py) — 웹이 받는 live-timing.json 과 같은 내용. 없으면 data/ 의 것
    live_timing_file: Path = Path("/var/lib/subway-live/live-timing.json")

    @classmethod
    def from_env(cls):
        return cls(kakao_key=_env("KAKAO_REST_KEY", "").strip(),
                   juso_eng_key=_env("JUSO_ENG_KEY", "").strip(),
                   osrm_url=_env("OSRM_URL", "http://127.0.0.1:5000").rstrip("/"),
                   workers=max(0, int(_env("JOURNEY_WORKERS", "3"))),
                   live_timing_file=Path(_env("SUBWAY_LIVE_TIMING_FILE", "/var/lib/subway-live/live-timing.json")))


@dataclass
class WeatherConfig:
    """메뉴 하늘 그림의 날씨(기상청 단기예보). 공공데이터포털 인증키는 계정마다 하나라 KMA_SERVICE_KEY 가 없으면
    버스가 쓰는 SEOUL_BUS_SERVICE_KEY 를 같이 쓴다. Encoding(% 가 든 퍼센트 인코딩) · Decoding 형태 둘 다 받는다 —
    % 가 있으면 한 번 풀어 원래 문자열로 만들고, 요청 때(sources/kma.py) 한 번만 인코딩한다. 둘 다 없으면 날씨 없음."""
    kma_key: str = field(default="", repr=False)

    @classmethod
    def from_env(cls) -> WeatherConfig:
        raw = (_env("KMA_SERVICE_KEY", "").strip() or _env("SEOUL_BUS_SERVICE_KEY", "").strip())
        return cls(kma_key=unquote(raw) if "%" in raw else raw)


@dataclass
class AuthConfig:
    """주인 로그인(학습 페이지). 파일은 root 만 읽는다."""
    auth_file: Path = Path("/etc/subway-live-auth.json")

    @classmethod
    def from_env(cls):
        return cls(auth_file=Path(_env("SYUNG_AUTH_FILE", "/etc/subway-live-auth.json")))


@dataclass
class DebugConfig:
    """디버깅 페이지(주인만): 탑승 기록 · 캡처를 남기는 곳(2026-10-12 덕배)."""
    debug_dir: Path = Path("/var/lib/subway-live/debug")

    @classmethod
    def from_env(cls):
        return cls(debug_dir=Path(_env("SYUNG_DEBUG_DIR", "/var/lib/subway-live/debug")))


@dataclass
class BugReportConfig:
    """버그 신고(누구나 · 2026-12-22 계획서 20261222-syung-be-슝-앱-버그-신고): 받은 신고 글 · 앱 사용 기록을 두는 곳.
    회원 DB 백업(jobs/member_backup.py)에는 들어가지 않는다 — 90일 뒤 지우는 짧은 기록이다."""
    bug_report_dir: Path = Path("/var/lib/subway-live/bug-reports")

    @classmethod
    def from_env(cls):
        return cls(bug_report_dir=Path(_env("SYUNG_BUG_REPORT_DIR", "/var/lib/subway-live/bug-reports")))


BAD_DATABASE_URL = "SYUNG_MEMBER_DATABASE_URL is not a postgresql:// URL with a database"   # 값은 글에 싣지 않는다(비밀번호)
# libpq 접속 키 → 같은 뜻의 환경 변수(PostgreSQL 문서 「Environment Variables」). 여기 없는 키가 든 주소는 pg_env 가 거절한다.
PG_ENV_NAMES = {"host": "PGHOST", "hostaddr": "PGHOSTADDR", "port": "PGPORT", "dbname": "PGDATABASE", "user": "PGUSER",
                "password": "PGPASSWORD", "passfile": "PGPASSFILE", "options": "PGOPTIONS", "application_name": "PGAPPNAME",
                "sslmode": "PGSSLMODE", "sslrootcert": "PGSSLROOTCERT", "sslcert": "PGSSLCERT", "sslkey": "PGSSLKEY",
                "connect_timeout": "PGCONNECT_TIMEOUT", "target_session_attrs": "PGTARGETSESSIONATTRS"}


def pg_env(database_url: str) -> dict[str, str]:
    """pg_dump 같은 Postgres 명령에 넘길 환경 변수: 지금 환경 + 접속 문자열을 PGHOST · PGPORT · PGUSER · PGPASSWORD · PGDATABASE 로 푼 것.
    비밀번호를 명령 인자(ps 에 보인다)가 아니라 환경으로 넘기려고 쓴다. 접속 문자열은 postgresql://… 모양만 — libpq(psycopg)로 풀어
    서버가 붙는 DB 와 같은 곳을 고른다. 서버에서만 부른다(psycopg 가 있어야 한다)."""
    from psycopg import ProgrammingError
    from psycopg.conninfo import conninfo_to_dict   # 서버(회원 DB)와 같은 libpq 규칙으로 푼다(?dbname=… 이 경로를 이기는 것까지)

    if urlsplit(database_url).scheme not in ("postgresql", "postgres"):
        raise ValueError(BAD_DATABASE_URL)
    try:
        parsed = conninfo_to_dict(database_url)
    except ProgrammingError:
        raise ValueError(BAD_DATABASE_URL) from None   # 드라이버 글에 값이 섞일 수 있어 버린다
    unknown = sorted(set(parsed) - set(PG_ENV_NAMES))
    if not parsed.get("dbname") or unknown:   # 모르는 키를 버리면 서버와 다른 곳에 붙을 수 있다 — 아예 거절
        raise ValueError(BAD_DATABASE_URL + (f" (unknown keys: {', '.join(unknown)})" if unknown else ""))
    env = dict(os.environ)
    env.update({PG_ENV_NAMES[key]: str(value) for key, value in parsed.items() if value is not None})
    return env


def avatar_dir(db_file: Path) -> Path:
    """프로필 사진 폴더 = 회원 DB 옆 avatars/(기본 /var/lib/subway-live/avatars). 서버 · 관리 · 백업이 모두 이 이름으로 찾는다."""
    return Path(db_file).parent / "avatars"


def _key_text(name: str) -> str:
    """환경 변수 name 이 가리키는 .p8 열쇠 파일의 글. 없거나 못 읽으면 ""(그 기능이 꺼진다)."""
    key_file = _env(name, "").strip()
    try:
        return Path(key_file).read_text(encoding="ascii") if key_file else ""
    except (OSError, ValueError):
        return ""


@dataclass
class MemberConfig:
    """회원 로그인(카카오 · 구글 · Apple) · 출퇴근 설정(2026-10-26). 제공자 값이 하나도 없으면 회원 기능 전체가 꺼진다
    (화면은 /api/auth/providers 가 빈 목록이면 로그인 줄을 숨긴다 — 설정 전 배포에도 지금 화면 그대로).

    카카오: KAKAO_LOGIN=1 로 켠다(카카오 디벨로퍼스에서 카카오 로그인 · 리다이렉트 URI 를 켠 뒤). client_id 는 앱의 REST API 키라
    따로 안 주면 장소 검색의 KAKAO_REST_KEY 를 쓴다. 시크릿은 REST API 키에 기본으로 켜져 있다(KAKAO_CLIENT_SECRET).
    카카오 연결 해제 웹훅(카카오 쪽에서 연결을 끊은 회원을 지운다): KAKAO_ADMIN_KEY(앱의 대표 어드민 키 — 카카오가 Authorization 에
    실어 보낸다)가 있어야 받는다. KAKAO_APP_ID(앱 ID)를 주면 본문의 app_id 도 맞춰 본다. 로그인을 꺼도 이미 가입한 사람은 지워야 해서
    KAKAO_LOGIN 과 따로 읽는다.
    구글: GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET. Apple: APPLE_CLIENT_ID(Services ID) + APPLE_CLIENT_SECRET(미리 만든 ES256 JWT, 6개월).
    앱 기본 Apple 로그인(2026-11-30 · POST /api/auth/apple/native): APPLE_APP_BUNDLE_IDS 에 앱 번들 id 를 쉼표로(예 "com.novumlab.syung").
    identityToken 의 aud 로 이 목록 + APPLE_CLIENT_ID 를 받는다. 비면 그 주소는 꺼진다(404). 시크릿은 따로 없다(Apple 공개 열쇠로 서명을 본다).
    탈퇴 때 Apple 연결 끊기(2027-01-01 · services/apple_link.py): APPLE_SIGNIN_KEY_FILE(Sign in with Apple 을 켠 .p8 경로 — 글은 여기서
    한 번 읽는다) + APPLE_SIGNIN_KEY_ID(그 열쇠의 Key ID) + APPLE_TEAM_ID. 하나라도 없거나 못 읽으면 끊기만 꺼진다(로그인 · 탈퇴는 그대로).
    푸시 열쇠(APNS_*)와 따로 읽는다 — 그 열쇠에 Sign in with Apple 이 켜져 있으면 같은 파일을 가리켜도 된다.
    개발자 회원(2026-11-11): SYUNG_DEVELOPER_IDS 에 회원번호를 쉼표로(예 "1,7"). 그 회원은 /api/me 에 developer:true 가 붙고
    지도 타고 가기 기록을 POST /api/me/rides 로 보낼 수 있다. 비었거나 없으면 아무도 개발자가 아니다(숫자가 아닌 값은 버린다).
    관리 화면에서 지정한 개발자(2026-12-02 · 회원 DB users.developer)도 같이 인정한다 — 이 설정으로 된 회원은 관리 화면에서 끌 수 없다.
    회원 DB(2026-12-10 Postgres 로 옮김): SYUNG_MEMBER_DATABASE_URL 에 접속 문자열(postgresql://syung:<비밀번호>@127.0.0.1:5433/syung —
    비밀번호가 들어 있어 찍지 않는다). 비면 회원 DB 를 못 써 회원 주소가 503 이다. SYUNG_MEMBER_DB(옛 SQLite 파일)는 처음 옮길 원본이자
    프로필 사진 폴더의 자리(파일 옆 avatars/)로 남는다 — 옛 파일은 지우지 않는다.
    """
    db_file: Path = Path("/var/lib/subway-live/members.sqlite3")
    database_url: str = field(default="", repr=False)
    public_url: str = "https://syung.novum-lab.com"   # 리다이렉트 URI 의 앞부분(제공자 콘솔에 등록한 것과 같아야 한다)
    kakao_client_id: str = field(default="", repr=False)
    kakao_client_secret: str = field(default="", repr=False)
    kakao_admin_key: str = field(default="", repr=False)
    kakao_app_id: str = field(default="", repr=False)
    google_client_id: str = field(default="", repr=False)
    google_client_secret: str = field(default="", repr=False)
    apple_client_id: str = field(default="", repr=False)
    apple_client_secret: str = field(default="", repr=False)
    apple_app_ids: tuple[str, ...] = ()
    apple_signin_key_pem: str = field(default="", repr=False)
    apple_signin_key_id: str = field(default="", repr=False)
    apple_team_id: str = ""
    developer_ids: frozenset[int] = frozenset()

    @property
    def avatar_dir(self) -> Path:
        """회원이 올린 프로필 사진 폴더(2026-10-27) — 회원 DB 파일 옆 avatars/. 탈퇴하면 그 사람 사진도 지우고, 하루 백업에 같이 담는다."""
        return avatar_dir(self.db_file)

    @classmethod
    def from_env(cls) -> MemberConfig:
        kakao_on = _env("KAKAO_LOGIN", "0").strip() == "1"
        return cls(apple_signin_key_pem=_key_text("APPLE_SIGNIN_KEY_FILE"),
                   apple_signin_key_id=_env("APPLE_SIGNIN_KEY_ID", "").strip(),
                   apple_team_id=_env("APPLE_TEAM_ID", "").strip(),
                   db_file=Path(_env("SYUNG_MEMBER_DB", "/var/lib/subway-live/members.sqlite3")),
                   database_url=_env("SYUNG_MEMBER_DATABASE_URL", "").strip(),
                   public_url=_env("SYUNG_PUBLIC_URL", "https://syung.novum-lab.com").strip().rstrip("/"),
                   kakao_client_id=(_env("KAKAO_LOGIN_CLIENT_ID", "") or _env("KAKAO_REST_KEY", "")).strip() if kakao_on else "",
                   kakao_client_secret=_env("KAKAO_CLIENT_SECRET", "").strip() if kakao_on else "",
                   kakao_admin_key=_env("KAKAO_ADMIN_KEY", "").strip(),
                   kakao_app_id=_env("KAKAO_APP_ID", "").strip(),
                   google_client_id=_env("GOOGLE_CLIENT_ID", "").strip(),
                   google_client_secret=_env("GOOGLE_CLIENT_SECRET", "").strip(),
                   apple_client_id=_env("APPLE_CLIENT_ID", "").strip(),
                   apple_client_secret=_env("APPLE_CLIENT_SECRET", "").strip(),
                   apple_app_ids=tuple(part.strip() for part in _env("APPLE_APP_BUNDLE_IDS", "").split(",") if part.strip()),
                   developer_ids=frozenset(int(part) for part in _env("SYUNG_DEVELOPER_IDS", "").split(",") if part.strip().isdigit()))


@dataclass
class CourseConfig:
    """역에서 내려 갈 곳(/api/course, 2026-11-29): 서울 열린데이터광장 문화행사(culturalEventInfo) · 상권 추정매출(VwsmTrdarSelngQq) ·
    상권영역(TbgisTrdarRelm) + 카카오 카테고리 검색 + 손으로 다듬은 역(data/course/curated.json).
    SEOUL_OPENAPI_KEY 는 열린데이터광장 「일반 인증키」(openapi.seoul.go.kr:8088) — 없으면 문화행사 · 상권은 빼고 답한다.
    카카오는 장소 검색과 같은 KAKAO_REST_KEY, 걷는 시간은 길찾기와 같은 OSRM_URL.
    행사 글 외국어(2026-12-17): 서버에 로그인된 Claude CLI(SYUNG_CLAUDE_BIN — 비우면 끈다 · API 키는 쓰지 않는다)로 빈 글만 옮긴다.
    자식에게는 claude_env 만 준다(비밀값이 든 서버 환경은 넘기지 않는다)."""
    seoul_key: str = field(default="", repr=False)
    kakao_key: str = field(default="", repr=False)
    osrm_url: str = "http://127.0.0.1:5000"
    cache_dir: Path = Path("/var/lib/subway-live/course")
    curated_file: Path = ROOT / "data" / "course" / "curated.json"
    event_texts_file: Path = ROOT / "data" / "course" / "event_texts.json"   # 사람이 고친 행사 글
    claude_bin: str = ""
    claude_model: str = "sonnet"
    claude_env: dict[str, str] = field(default_factory=cast("Env", dict), repr=False)

    @classmethod
    def from_env(cls) -> CourseConfig:
        return cls(seoul_key=_env("SEOUL_OPENAPI_KEY", "").strip(),
                   kakao_key=_env("KAKAO_REST_KEY", "").strip(),
                   osrm_url=_env("OSRM_URL", "http://127.0.0.1:5000").rstrip("/"),
                   cache_dir=Path(_env("SYUNG_COURSE_CACHE_DIR", "/var/lib/subway-live/course")),
                   curated_file=Path(_env("SYUNG_COURSE_CURATED", str(ROOT / "data/course/curated.json"))),
                   claude_bin=_env("SYUNG_CLAUDE_BIN", "/root/.local/bin/claude").strip(),
                   claude_model=_env("SYUNG_CLAUDE_MODEL", "sonnet").strip() or "sonnet",
                   claude_env={"HOME": str(Path.home()), "PATH": _env("PATH", "/usr/local/bin:/usr/bin:/bin"), "LANG": "C.UTF-8"})


@dataclass
class FunPlacesConfig:
    """서울 즐길 곳(/api/fun-places, 2026-12-22): 나루 서버의 공개 장소 API(키 없음). NARU_API_URL 을 비우면 받지 않고 마지막 파일로만 답한다."""
    api_url: str = "https://api.naru.novum-lab.com"
    cache_dir: Path = Path("/var/lib/subway-live/course")   # 문화행사와 같은 폴더(파일 이름만 다르다)

    @classmethod
    def from_env(cls) -> FunPlacesConfig:
        return cls(api_url=_env("NARU_API_URL", "https://api.naru.novum-lab.com").strip().rstrip("/"),
                   cache_dir=Path(_env("SYUNG_COURSE_CACHE_DIR", "/var/lib/subway-live/course")))


@dataclass
class RideShareConfig:
    """타고 가기 위치 공유 링크(2026-12-04 계획서 20261204). SYUNG_RIDE_SHARE=0 이면 끈다(되돌리기 한 줄 — 새로 못 만들고
    모든 링크가 「끝났어요」로 보인다). SYUNG_SHARE_URL: 받는 화면 주소의 앞부분(링크 = <앞부분>/share/<번호> · 2026-12-08 전에 보낸 옛 /s/<번호> 도 Caddy 가 같은 화면으로 연다).
    KAKAO_JS_KEY: 카카오 앱의 JavaScript 키(2026-12-07 — 웹 카카오톡 공유 단추 · Kakao JS SDK). 웹에 공개되는 키라 GET /api/ride/share
    로 내려주지만 로그에는 찍지 않는다. 비면 카카오톡 단추가 꺼진다(카카오 디벨로퍼스 [플랫폼 > Web] 에 사이트 도메인 등록이 먼저)."""
    enabled: bool = True
    base_url: str = "https://map.syung.novum-lab.com"
    kakao_js_key: str = field(default="", repr=False)

    @classmethod
    def from_env(cls) -> RideShareConfig:
        return cls(enabled=_env("SYUNG_RIDE_SHARE", "1").strip() != "0",
                   base_url=_env("SYUNG_SHARE_URL", "https://map.syung.novum-lab.com").strip().rstrip("/") or "https://map.syung.novum-lab.com",
                   kakao_js_key=_env("KAKAO_JS_KEY", "").strip())


@dataclass
class CommuteAlertConfig:
    """매일 출근길 알림(2026-12-23 계획서 20261223). SYUNG_COMMUTE_ALERT=0 이면 아무에게도 보내지 않는다(설정 · 기기 저장은 그대로 받고, 안 쓰는 기기 정리도 그대로 돈다).
    푸시 열쇠는 타고 가기 알림과 같은 APNS_* · FCM_SERVICE_ACCOUNT_FILE."""
    enabled: bool = True

    @classmethod
    def from_env(cls) -> CommuteAlertConfig:
        return cls(enabled=_env("SYUNG_COMMUTE_ALERT", "1").strip() != "0")


@dataclass
class ApnsConfig:
    """Apple 푸시(APNs) — 길찾기 Live Activity 갱신(2026-12-01). 열쇠가 없으면 꺼진다.

    APNS_KEY_FILE: Apple 개발자 계정에서 받은 .p8 파일 경로(열쇠 글은 여기서 한 번 읽는다 · 못 읽으면 꺼짐).
    APNS_KEY_ID: 그 열쇠의 Key ID(10자) · APNS_TEAM_ID: 팀 ID(10자) · APNS_BUNDLE_ID: 앱 번들 id(기본 com.novumlab.syung —
    topic 은 <번들>.push-type.liveactivity). APNS_SANDBOX=1 이면 개발 서버(Xcode 로 바로 깐 개발 빌드) — ad hoc · TestFlight ·
    스토어 빌드는 운영 서버라 기본은 0."""
    key_pem: str = field(default="", repr=False)
    key_id: str = ""
    team_id: str = ""
    bundle_id: str = "com.novumlab.syung"
    sandbox: bool = False

    @property
    def enabled(self) -> bool:
        return bool(self.key_pem and self.key_id and self.team_id)

    @classmethod
    def from_env(cls) -> ApnsConfig:
        return cls(key_pem=_key_text("APNS_KEY_FILE"),
                   key_id=_env("APNS_KEY_ID", "").strip(),
                   team_id=_env("APNS_TEAM_ID", "").strip(),
                   bundle_id=_env("APNS_BUNDLE_ID", "com.novumlab.syung").strip() or "com.novumlab.syung",
                   sandbox=_env("APNS_SANDBOX", "0").strip() == "1")


@dataclass
class FcmConfig:
    """Firebase 푸시(FCM HTTP v1) — Android 내리기 전 알람(2026-12-13). 열쇠가 없으면 꺼진다(Android 맡기기는 404).

    FCM_SERVICE_ACCOUNT_FILE: Firebase 프로젝트 서비스 계정 열쇠 JSON 파일 경로(project_id · client_email · private_key 를 쓴다 ·
    글은 여기서 한 번 읽는다 · 못 읽으면 꺼짐). 값은 기록 · 오류 글에 싣지 않는다."""
    service_account: str = field(default="", repr=False)

    @property
    def enabled(self) -> bool:
        return bool(self.service_account)

    @classmethod
    def from_env(cls) -> FcmConfig:
        key_file = _env("FCM_SERVICE_ACCOUNT_FILE", "").strip()
        try:
            text = Path(key_file).read_text(encoding="utf-8") if key_file else ""
        except (OSError, ValueError):
            text = ""
        return cls(service_account=text)


@dataclass
class ApiUsageConfig:
    """바깥 API 사용 기록(관리 화면 '서버 상태')을 둘 폴더 — 안에 api-usage.json 하나."""
    state_dir: Path = Path("/var/lib/subway-live")

    @classmethod
    def from_env(cls) -> ApiUsageConfig:
        return cls(state_dir=Path(_env("SYUNG_API_USAGE_DIR", "/var/lib/subway-live")))


@dataclass
class CrowdConfig:
    """서울 실시간 혼잡도(/api/crowd, 2026-12-01): 열린데이터광장 citydata_ppltn(OA-21778 · 한 번에 한 장소) 121곳 +
    장소 영역(data/crowd/areas.json ← pipeline/build_crowd_areas.py). 키는 문화행사와 같은 SEOUL_OPENAPI_KEY(「일반 인증키」) —
    없으면 빈 결과. 인구는 5분 단위로 집계돼(매뉴얼 2026-04-14판) 121곳 한 바퀴는 5분보다 자주 돌지 않는다:
    SYUNG_CROWD_REFRESH 초(300~3600, 기본 300)."""
    seoul_key: str = field(default="", repr=False)
    refresh_seconds: int = 300
    areas_file: Path = ROOT / "data" / "crowd" / "areas.json"

    @classmethod
    def from_env(cls) -> CrowdConfig:
        try:
            refresh = int(_env("SYUNG_CROWD_REFRESH", "300"))
        except ValueError:
            refresh = 300
        return cls(seoul_key=_env("SEOUL_OPENAPI_KEY", "").strip(), refresh_seconds=min(3600, max(300, refresh)),
                   areas_file=Path(_env("SYUNG_CROWD_AREAS", str(ROOT / "data/crowd/areas.json"))))


@dataclass
class BuildingsConfig:
    """건물 벡터 타일(/api/buildings/{z}/{x}/{y}.pbf, 2026-12-11): 국토부 GIS건물통합정보(V-World · CC BY)를
    pipeline/build_kr_buildings.py 가 만든 MBTiles 한 파일. git · 릴리스에 싣지 않는다(수백 MB) — 서버에 따로 올려 두고
    새 판은 옆에 올린 뒤 이름을 바꿔 끼운다(서버는 파일이 바뀐 것을 보고 다시 연다). 파일이 없으면 타일 주소가 503."""
    tiles_file: Path = Path("/var/lib/subway-live/kr-buildings.mbtiles")

    @classmethod
    def from_env(cls) -> BuildingsConfig:
        return cls(tiles_file=Path(_env("SYUNG_BUILDINGS_MBTILES", "/var/lib/subway-live/kr-buildings.mbtiles")))


@dataclass
class RoadsConfig:
    """도로 면 벡터 타일(/api/roads/{z}/{x}/{y}.pbf, 2026-12-13): 행정안전부 도로명주소 실폭도로(V-World)를
    pipeline/build_kr_roads.py 가 만든 MBTiles 한 파일. 건물 타일과 같이 git · 릴리스에 싣지 않고 서버에 따로 올려
    옆 이름 → 이름 바꿔 끼우기로 바꾼다. 파일이 없으면 타일 주소가 503."""
    tiles_file: Path = Path("/var/lib/subway-live/kr-roads.mbtiles")

    @classmethod
    def from_env(cls) -> RoadsConfig:
        return cls(tiles_file=Path(_env("SYUNG_ROADS_MBTILES", "/var/lib/subway-live/kr-roads.mbtiles")))


@dataclass
class ShopsConfig:
    """가게 벡터 타일(/api/shops/{z}/{x}/{y}.pbf, 2026-12-15): 소상공인 상가(상권)정보를
    pipeline/build_kr_shops.py 가 만든 MBTiles 한 파일. 건물 · 도로 타일과 같이 git · 릴리스에 싣지 않고 서버에 따로 올려
    옆 이름 → 이름 바꿔 끼우기로 바꾼다(분기마다). 파일이 없으면 타일 주소가 503."""
    tiles_file: Path = Path("/var/lib/subway-live/kr-shops.mbtiles")

    @classmethod
    def from_env(cls) -> ShopsConfig:
        return cls(tiles_file=Path(_env("SYUNG_SHOPS_MBTILES", "/var/lib/subway-live/kr-shops.mbtiles")))


@dataclass
class SidewalksConfig:
    """인도 면 벡터 타일(/api/sidewalks/{z}/{x}/{y}.pbf, 2026-12-15): 국토지리정보원 국가기본도 보도경계면을
    pipeline/build_kr_sidewalks.py 가 만든 MBTiles 한 파일. 건물 · 도로 타일과 같이 git · 릴리스에 싣지 않고 서버에 따로 올려
    옆 이름 → 이름 바꿔 끼우기로 바꾼다(해마다). 파일이 없으면 타일 주소가 503."""
    tiles_file: Path = Path("/var/lib/subway-live/kr-sidewalks.mbtiles")

    @classmethod
    def from_env(cls) -> SidewalksConfig:
        return cls(tiles_file=Path(_env("SYUNG_SIDEWALKS_MBTILES", "/var/lib/subway-live/kr-sidewalks.mbtiles")))


@dataclass
class CrosswalksConfig:
    """횡단보도 벡터 타일(/api/crosswalks/{z}/{x}/{y}.pbf, 2026-12-24): 서울시 교통안전시설물 횡단보도 + OpenStreetMap 횡단선을
    pipeline/build_kr_crosswalks.py 가 만든 MBTiles 한 파일. 건물 · 도로 타일과 같이 git · 릴리스에 싣지 않고 서버에 따로 올려
    옆 이름 → 이름 바꿔 끼우기로 바꾼다. 파일이 없으면 타일 주소가 503."""
    tiles_file: Path = Path("/var/lib/subway-live/kr-crosswalks.mbtiles")

    @classmethod
    def from_env(cls) -> CrosswalksConfig:
        return cls(tiles_file=Path(_env("SYUNG_CROSSWALKS_MBTILES", "/var/lib/subway-live/kr-crosswalks.mbtiles")))
