"""타고 가기 위치 공유 차례(services/ride_share.py): TICK_EVERY 초마다 탄 열차를 따라가 자리를 옮기고 도착 · 만료를 끝낸다.
공유가 없어도 차례는 돈다(끝난 줄 정리 · 다시 켤 때 DB 에서 읽기). 새로 만들면 기다리지 않고 바로 한 차례(wake)."""
from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:   # 타입만
    from server.services.ride_share import RideShareService

TICK_EVERY = 15   # 초 — 위치 피드가 15~25초마다 바뀐다(Live Activity 와 같다)


def ride_share_loop(service: RideShareService) -> None:
    while True:
        service.wake.wait(TICK_EVERY)
        service.wake.clear()
        try:
            service.tick()
        except Exception as e:  # noqa: BLE001 — 한 차례가 틀려도 다음 차례는 돈다(지도 · 길찾기와 무관)
            print(f"ride share tick failed: {type(e).__name__}", flush=True)   # 내용(길 · 번호)은 찍지 않는다
