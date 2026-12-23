"""매일 출근길 알림 차례(services/commute_alert.py): TICK_EVERY 초마다 알릴 때가 된 승차권을 찾아 보낸다."""
from __future__ import annotations

import time
from typing import TYPE_CHECKING

if TYPE_CHECKING:   # 타입만
    from server.services.commute_alert import CommuteAlertService

TICK_EVERY = 15   # 초 — 정한 때에서 이보다 늦지 않게


def commute_alert_loop(service: CommuteAlertService) -> None:
    while True:
        try:
            service.tick()
        except Exception as e:  # noqa: BLE001 — 한 차례가 틀려도 다음 차례는 돈다(지도 · 길찾기와 무관)
            print(f"commute alert tick failed: {type(e).__name__}", flush=True)   # 내용(승차권 · 토큰)은 찍지 않는다
        time.sleep(TICK_EVERY)
