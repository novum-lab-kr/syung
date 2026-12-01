"""서울 실시간 혼잡도 모으기(services/crowd.py): 띄울 때 한 바퀴, 그다음은 누가 보고 있을 때만 refresh 초마다 한 바퀴.
쉬던 중에 요청이 오면 서비스가 wake 를 세워 바로 깨운다."""
from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:   # 타입만
    from server.services.crowd import CrowdService

TICK = 30   # 할 일이 있는지 보는 간격(초) — 실제 한 바퀴 간격은 서비스의 refresh_seconds


def crowd_loop(crowd: CrowdService) -> None:
    while True:
        if crowd.wanted():
            try:
                crowd.refresh()
            except Exception as exc:  # noqa: BLE001 — 한 바퀴가 깨져도 다음 바퀴는 돈다
                print(f"crowd: 한 바퀴 오류 {type(exc).__name__}", flush=True)
        crowd.wake.wait(TICK)
        crowd.wake.clear()
