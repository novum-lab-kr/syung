"""경기 버스 운행 기록 모으기: 버스가 정류장 사이를 실제로 몇 분에 가는지 셀 근거(2026-12-28 사용자 "경기 버스 기록도 모으기 시작해줘").

버스도착정보(15080346)만으로 된다: 정류소 하나를 부르면 거기 서는 노선마다 다가오는 버스 두 대의 차량 id 와 "몇 번째 전 정류소"가
온다(수십 정류소 앞까지 · 2026-12-28 실제 응답). 같은 정류소를 되풀이해 부르면 그 버스가 정류소를 넘어가는 때가 남는다.

- 부르는 곳: STATIONS 를 둘씩 묶어 한 시간에 한 묶음. 날마다 한 칸씩 밀려 묶음 수(19)만큼의 날이면 모든 곳을 05~24시 모든 시간대에 본다.
- 부르는 수: 하루 GYEONGGI_BUS_SAMPLE_LIMIT(1,900)번 = 36초에 한 번 = 한 곳을 72초마다. 길찾기 장부(9,500)와 다른 장부에 센다 —
  길찾기는 자기 장부의 80%(7,600)에서 스스로 멈추니(services/bus.py JOURNEY_RESERVE) 그 몫은 그대로고, 두 장부의 합이
  경기 하루 한도에 닿으면 이쪽이 멈춘다.
"""
from __future__ import annotations

import time
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any

from server.clock import KST
from server.config import ArrivalConfig, gyeonggi_record_dir
from server.errors import BusError
from server.services.bus import SAMPLE_HOURS
from server.sources import gyeonggi_bus
from server.store.bus_quota import QuotaLedger
from server.store.records import record_gyeonggi

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable
    from pathlib import Path

FIRST_HOUR, LAST_HOUR = SAMPLE_HOURS[0] // 60, SAMPLE_HOURS[1] // 60
HOURS = LAST_HOUR - FIRST_HOUR
TOGETHER = 2          # 한 시간에 번갈아 부르는 정류소 수
QUOTA_REST = 3600     # 포털이 한도 · 키 오류를 주면 이만큼 쉰다
# 정류소 번호 앞 세 자리(시 · 구)마다 한 곳 — 38곳에 못 든 여주 · 연천 · 가평은 운행의 1.2%. 고른 법: 다가오는 20정류장 안의 (노선, 구간)을 하루 운행 수로 무게 매겨 가장 많이 덮는 곳(bus.json · bus-gbis.json 2026-12-28)
STATIONS = (
    "219000191", "208000066",   # 고양 일산동구청 · 안양 남부시장
    "206000361", "202000208",   # 성남 동부코오롱아파트 · 수원역 노보텔
    "205000029", "225000007",   # 성남시청전면 · 군포 금정역
    "226000038", "209000089",   # 의왕톨게이트 · 안양 범계중학교
    "214000641", "203000178",   # 평택터미널 · 수원 구법원사거리
    "204000006", "229000585",   # 성남 단대오거리역 · 파주 금촌역
    "228000682", "207000189",   # 용인 기흥역 · 의정부 한화생명입구
    "211000017", "232000362",   # 부천역전우체국 · 김포 사우역
    "233000101", "213000100",   # 화성 센트럴허브시티 · 광명시민회관
    "222001320", "235000133",   # 남양주 도농역 · 양주 덕정역
    "212000028", "218000019",   # 부천 원종종합시장 · 고양 화정역
    "224000379", "231000544",   # 시흥 우성아파트 · 안성 우림주은청설아파트
    "200000139", "201000447",   # 수원 장안문 · 수원 호매실스타힐스
    "221000238", "210000158",   # 구리 토평IC · 부천 은하쌍용아파트
    "217000140", "220000026",   # 안산 중앙역 · 과천위버필드
    "223000126", "234000258",   # 오산역 · 경기광주 보건소
    "236000525", "227000279",   # 포천 송우5리 · 하남 미사지구대
    "216000118", "230001531",   # 안산 스타프라자 · 이천 율현사거리
    "240000072", "215000020",   # 양평터미널 · 동두천 현진아파트
)


class GyeonggiSamples:
    def __init__(self, config: ArrivalConfig | None = None, journey: ArrivalConfig | None = None, *, record_dir: Path | None = None,
                 fetch: Callable[[str, ArrivalConfig], list[dict[str, Any]]] | None = None, clock: Callable[[], float] | None = None):
        self.config = config or ArrivalConfig.gyeonggi_samples_from_env()
        self.record_dir = record_dir or gyeonggi_record_dir()
        self.clock, self.fetch = clock or time.time, fetch or gyeonggi_bus.fetch_arrivals
        self.ledger = QuotaLedger(self.config)
        self.journey_ledger = QuotaLedger(journey or ArrivalConfig.gyeonggi_from_env())   # 읽기만 한다
        self.step = 3600 / max(1, self.config.daily_limit // HOURS)
        self.rest_until: float = 0

    @property
    def running(self) -> bool:
        return bool(self.config.key) and self.config.mode in ("auto", "live")

    def next_call(self, now: float) -> tuple[float, str]:
        """now 뒤의 첫 차례 (부를 때, 정류소). 차례가 시계에 묶여 있어 서버를 다시 띄워도 몰아 부르지 않는다."""
        hour = datetime.fromtimestamp(now, KST).replace(minute=0, second=0, microsecond=0)
        turn = int((now - hour.timestamp()) // self.step) + 1
        if turn * self.step > 3600 - 1:   # 이 시간의 차례가 끝났다
            hour, turn = hour + timedelta(hours=1), 0
        if hour.hour < FIRST_HOUR:
            hour, turn = hour.replace(hour=FIRST_HOUR), 0
        block = (hour.date().toordinal() + hour.hour - FIRST_HOUR) % (len(STATIONS) // TOGETHER)
        return hour.timestamp() + turn * self.step, STATIONS[block * TOGETHER + turn % TOGETHER]

    def collect(self, station: str) -> bool:
        """한 번 부르고 적는다. 부르기 전에 장부에 센다. 실패한 차례는 건너뛴다(다시 부르지 않는다)."""
        now = self.clock()
        if now < self.rest_until:
            return False
        try:
            if self.ledger.view(now)["used"] + self.journey_ledger.view(now)["used"] >= self.journey_ledger.limit:
                return False
            if not self.ledger.reserve(now, paced=False)[0]:
                return False
            items = self.fetch(station, self.config)
        except BusError as error:
            print(f"gyeonggi samples skipped: {error.code}", flush=True)   # 코드만 — 키가 든 주소는 찍지 않는다
            if error.code in ("upstream_quota", "upstream_auth"):
                self.rest_until = now + QUOTA_REST
            return False
        record_gyeonggi(items, station, self.clock(), self.record_dir)
        return True
