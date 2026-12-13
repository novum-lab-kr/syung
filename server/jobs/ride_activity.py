"""길찾기 Live Activity 차례(services/ride_activity.py): TICK_EVERY 초마다 단계를 셈해 바뀐 것만 APNs 로 보낸다.
맡긴 것이 없으면 열차 자료도 보지 않는다. 새로 맡기면 기다리지 않고 바로 한 차례(wake). APNS_* · FCM_* 가 둘 다 없으면 띄우지 않는다(app.py — 하나만 있으면 그쪽 맡기기만 돈다)."""
from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:   # 타입만
    from server.services.ride_activity import RideActivityService

TICK_EVERY = 15   # 초 — 위치 피드가 15~25초마다 바뀐다


def ride_activity_loop(service: RideActivityService) -> None:
    while True:
        service.wake.wait(TICK_EVERY)
        service.wake.clear()
        if not service.count():
            continue
        try:
            service.tick()
        except Exception as e:  # noqa: BLE001 — 한 차례가 틀려도 다음 차례는 돈다(지도 · 길찾기와 무관)
            print(f"ride activity tick failed: {type(e).__name__}", flush=True)   # 내용(토큰 · 길)은 찍지 않는다
