"""한 프로세스의 서비스 인스턴스 주인(캐시 · 장부 · 잠금이 두 벌 생기지 않게).

처음 쓸 때 만든다: 버스만 쓰는 deploy/dev_server.py 가 다른 서비스 자료까지 읽지 않게.
진입점(app · 옛 껍데기)은 default_services() 하나를 같이 쓰고, 테스트는 Services(...) 를 따로 만들어 넣는다.
"""
from __future__ import annotations

import threading
import time

from server.config import BugReportConfig, DebugConfig
from server.services.admin import AdminService
from server.services.api_usage import ApiUsageService
from server.services.bug_reports import BugReportService
from server.services.buildings import BuildingTileService
from server.services.bus import BusArrivalService, BusLiveService, GyeonggiArrivalService, RegionArrivals
from server.services.commute_alert import CommuteAlertService, live_trains
from server.services.course import CourseService
from server.services.crosswalks import CrosswalkTileService
from server.services.crowd import CrowdService
from server.services.debug import DebugService
from server.services.fun_places import FunPlacesService
from server.services.gyeonggi_samples import GyeonggiSamples
from server.services.health import HealthService
from server.services.journey import JourneyPlanner
from server.services.live import SubwayLiveService
from server.services.members import MemberService
from server.services.owner_auth import OwnerAuth
from server.services.places import PlaceSearch
from server.services.region_bus import GyeonggiLiveService
from server.services.ride_activity import LiveRail, RideActivityService
from server.services.ride_share import RideShareService
from server.services.roads import RoadTileService
from server.services.shops import ShopTileService
from server.services.sidewalks import SidewalkTileService
from server.services.weather import WeatherService
from server.store.bug_reports import BugReportStore
from server.store.debug_log import DebugStore
from server.store.live_samples import LiveSamples


class Services:
    def __init__(self, *, bus: BusLiveService | None = None, arrivals: BusArrivalService | None = None,
                 live: SubwayLiveService | None = None, journey: JourneyPlanner | None = None,
                 places: PlaceSearch | None = None, auth: OwnerAuth | None = None, health: HealthService | None = None,
                 debug: DebugService | None = None, members: MemberService | None = None,
                 weather: WeatherService | None = None, course: CourseService | None = None,
                 ride_activity: RideActivityService | None = None, crowd: CrowdService | None = None,
                 ride_share: RideShareService | None = None, buildings: BuildingTileService | None = None,
                 roads: RoadTileService | None = None, shops: ShopTileService | None = None,
                 sidewalks: SidewalkTileService | None = None, crosswalks: CrosswalkTileService | None = None, bug_reports: BugReportService | None = None,
                 fun_places: FunPlacesService | None = None, gyeonggi_bus: GyeonggiLiveService | None = None):
        self._lock = threading.RLock()   # journey 를 만들 때 live 를 같이 꺼낸다
        self._bus, self._arrivals, self._live = bus, arrivals, live
        self._gyeonggi_bus = gyeonggi_bus
        self._journey, self._places, self._auth, self._health, self._debug = journey, places, auth, health, debug
        self._members, self._admin, self._weather = members, None, weather
        self._course, self._crowd = course, crowd
        self._ride_activity, self._ride_share = ride_activity, ride_share
        self._commute_alert: CommuteAlertService | None = None
        self._buildings, self._roads, self._shops, self._sidewalks, self._crosswalks = buildings, roads, shops, sidewalks, crosswalks
        self._bug_reports = bug_reports
        self._fun_places = fun_places
        self._gyeonggi_samples: GyeonggiSamples | None = None
        self._gyeonggi_arrivals: GyeonggiArrivalService | None = None
        self._api_usage: ApiUsageService | None = None
        self.started_at = time.time()   # 관리 화면 '서버 시작 시각'

    @property
    def live(self) -> SubwayLiveService:
        with self._lock:
            if self._live is None:
                self._live = SubwayLiveService()
            return self._live

    @property
    def health(self) -> HealthService:
        """이상 감지(/api/health): live 의 상태 + subway-sampler 기록(평소 기준은 jobs/health_baseline 이 만든다)."""
        with self._lock:
            if self._health is None:
                config = self.live.config
                self._health = HealthService(self.live, LiveSamples(config.samples_dir, config.health_dir))
            return self._health

    @property
    def bus(self) -> BusLiveService:
        with self._lock:
            if self._bus is None:
                self._bus = BusLiveService()
            return self._bus

    @property
    def gyeonggi_bus(self) -> GyeonggiLiveService:
        """경기 버스 위치(장부 · 캐시는 서울과 따로)."""
        with self._lock:
            if self._gyeonggi_bus is None:
                self._gyeonggi_bus = GyeonggiLiveService()
            return self._gyeonggi_bus

    @property
    def arrivals(self) -> BusArrivalService:
        with self._lock:
            if self._arrivals is None:
                self._arrivals = BusArrivalService()
            return self._arrivals

    @property
    def gyeonggi_arrivals(self) -> GyeonggiArrivalService:
        """경기 버스 도착(길찾기가 쓰고 관리 화면이 장부를 본다)."""
        with self._lock:
            if self._gyeonggi_arrivals is None:
                self._gyeonggi_arrivals = GyeonggiArrivalService()
            return self._gyeonggi_arrivals

    @property
    def api_usage(self) -> ApiUsageService:
        """장부가 없는 바깥 API 의 오늘 호출 · 실패(관리 화면)."""
        with self._lock:
            if self._api_usage is None:
                self._api_usage = ApiUsageService()
            return self._api_usage

    @property
    def journey(self) -> JourneyPlanner:
        """길찾기(탐색 자료는 warm() 이나 첫 길찾기 때 읽는다)."""
        with self._lock:
            if self._journey is None:
                self._journey = JourneyPlanner(live=self.live, arrivals=RegionArrivals(self.arrivals, self.gyeonggi_arrivals))
            return self._journey

    @property
    def places(self) -> PlaceSearch:
        with self._lock:
            if self._places is None:
                self._places = PlaceSearch()
            return self._places

    @property
    def weather(self) -> WeatherService:
        """메뉴 하늘 그림의 날씨(키 KMA_SERVICE_KEY 가 없으면 날씨 없음)."""
        with self._lock:
            if self._weather is None:
                self._weather = WeatherService()
            return self._weather

    @property
    def course(self) -> CourseService:
        """역에서 내려 갈 곳(/api/course — 문화행사 · 상권 · 카카오 · 손으로 다듬은 역)."""
        with self._lock:
            if self._course is None:
                self._course = CourseService()
            return self._course

    @property
    def fun_places(self) -> FunPlacesService:
        """서울 즐길 곳(/api/fun-places — 나루 서버의 장소를 받아 둔 것)."""
        with self._lock:
            if self._fun_places is None:
                self._fun_places = FunPlacesService()
            return self._fun_places

    @property
    def gyeonggi_samples(self) -> GyeonggiSamples:
        """경기 버스 운행 기록 모으기(배경 작업만 쓴다)."""
        with self._lock:
            if self._gyeonggi_samples is None:
                self._gyeonggi_samples = GyeonggiSamples()
            return self._gyeonggi_samples

    @property
    def crowd(self) -> CrowdService:
        """서울 실시간 혼잡도(/api/crowd — 121곳 · 키 SEOUL_OPENAPI_KEY 가 없으면 빈 결과)."""
        with self._lock:
            if self._crowd is None:
                self._crowd = CrowdService()
            return self._crowd

    @property
    def buildings(self) -> BuildingTileService:
        """건물 벡터 타일(/api/buildings/… — 국토부 GIS건물통합정보 · 파일이 없으면 503)."""
        with self._lock:
            if self._buildings is None:
                self._buildings = BuildingTileService()
            return self._buildings

    @property
    def roads(self) -> RoadTileService:
        """도로 면 벡터 타일(/api/roads/… — 행정안전부 도로명주소 실폭도로 · 파일이 없으면 503)."""
        with self._lock:
            if self._roads is None:
                self._roads = RoadTileService()
            return self._roads

    @property
    def shops(self) -> ShopTileService:
        """가게 벡터 타일(/api/shops/… — 소상공인 상가(상권)정보 · 파일이 없으면 503)."""
        with self._lock:
            if self._shops is None:
                self._shops = ShopTileService()
            return self._shops

    @property
    def sidewalks(self) -> SidewalkTileService:
        """인도 면 벡터 타일(/api/sidewalks/… — 국가기본도 보도경계면 · 파일이 없으면 503)."""
        with self._lock:
            if self._sidewalks is None:
                self._sidewalks = SidewalkTileService()
            return self._sidewalks

    @property
    def crosswalks(self) -> CrosswalkTileService:
        """횡단보도 벡터 타일(/api/crosswalks/… — 서울시 자료 + OpenStreetMap · 파일이 없으면 503)."""
        with self._lock:
            if self._crosswalks is None:
                self._crosswalks = CrosswalkTileService()
            return self._crosswalks

    @property
    def auth(self) -> OwnerAuth:
        with self._lock:
            if self._auth is None:
                self._auth = OwnerAuth()
            return self._auth

    @property
    def debug(self) -> DebugService:
        with self._lock:
            if self._debug is None:
                self._debug = DebugService(DebugStore(DebugConfig.from_env().debug_dir), bus_routes=lambda: self.bus.routes)
            return self._debug

    @property
    def members(self) -> MemberService:
        """회원 로그인 · 출퇴근(제공자 설정이 없으면 꺼짐 — DB 파일도 열지 않는다)."""
        with self._lock:
            if self._members is None:
                self._members = MemberService(forget_reports=self._forget_reports)
            return self._members

    @property
    def ride_activity(self) -> RideActivityService:
        """길찾기 Live Activity 푸시(APNS_* 가 없으면 꺼짐). 열차는 부를 때 live 를 꺼내 본다."""
        with self._lock:
            if self._ride_activity is None:
                self._ride_activity = RideActivityService(rail=LiveRail(lambda: self.live))
            return self._ride_activity

    @property
    def ride_share(self) -> RideShareService:
        """타고 가기 위치 공유 링크(회원 DB 를 members 와 같이 쓴다 · SYUNG_RIDE_SHARE=0 이면 꺼짐). 열차는 부를 때 live 를 꺼내 본다."""
        with self._lock:
            if self._ride_share is None:
                members = self.members
                self._ride_share = RideShareService(members.store, members_on=lambda: members.enabled, rail=LiveRail(lambda: self.live))
            return self._ride_share

    @property
    def commute_alert(self) -> CommuteAlertService:
        """매일 출근길 알림: 승차권 · 기기는 회원 DB, 푸시 연결은 타고 가기 알림 것을 같이 쓴다."""
        with self._lock:
            if self._commute_alert is None:
                members, rides = self.members, self.ride_activity
                self._commute_alert = CommuteAlertService(members.store, members_on=lambda: members.enabled, trains=live_trains(lambda: self.live),
                                                          apple=rides.pusher, android=rides.android_pusher)
            return self._commute_alert

    @property
    def admin(self) -> AdminService:
        """관리 화면(주인만): 회원 DB 는 members 의 것을 같이 쓰고, 서버 상태는 부를 때 각 서비스를 꺼낸다."""
        with self._lock:
            if self._admin is None:
                self._admin = AdminService(self.members.store, developer_ids=self.members.config.developer_ids, live=lambda: self.live, health=lambda: self.health,
                                           bus=lambda: self.bus, arrivals=lambda: self.arrivals, started_at=self.started_at,
                                           gyeonggi=(lambda: self.gyeonggi_bus, lambda: self.gyeonggi_arrivals, lambda: self.gyeonggi_samples),
                                           usage=lambda: self.api_usage,
                                           forget_reports=self._forget_reports, apple_link=self.members.apple_link)
            return self._admin

    def _forget_reports(self, user_id: int) -> int:
        """탈퇴한 회원의 버그 신고 지우기(회원 · 관리 서비스가 탈퇴 때 부른다)."""
        return self.bug_reports.forget_member(user_id)

    @property
    def bug_reports(self) -> BugReportService:
        """버그 신고(누구나 보냄 · 관리 화면에서 봄). 신고를 열 · 지울 때 관리 기록은 회원 DB(admin_log)에 — 부를 때 members 를 꺼낸다."""
        with self._lock:
            if self._bug_reports is None:
                def log_view(action: str, member_id: int | None, report_id: str) -> None:
                    self.members.store.admin_note(action, member_id or 0, int(time.time()), report_id)   # 회원 아닌 신고는 0
                self._bug_reports = BugReportService(BugReportStore(BugReportConfig.from_env().bug_report_dir), log_view=log_view)
            return self._bug_reports


_default: Services | None = None
_default_lock = threading.Lock()


def default_services() -> Services:
    global _default
    with _default_lock:
        if _default is None:
            _default = Services()
        return _default
