"""바깥 API 사용 기록을 SAVE_EVERY 초마다 파일에 쓴다(바뀌었을 때만) — 서버를 다시 켜도 오늘 수가 이어지게."""
from __future__ import annotations

import time
from typing import TYPE_CHECKING

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    from server.services.api_usage import ApiUsageService

SAVE_EVERY = 30


def api_usage_loop(usage: ApiUsageService, sleep: Callable[[float], None] = time.sleep) -> None:
    failing = False
    while True:
        sleep(SAVE_EVERY)
        try:
            usage.save()
            failing = False
        except Exception as e:  # noqa: BLE001 — 다음 차례에 다시
            if not failing:   # 계속 못 써도 기록은 한 줄만
                print(f"api usage save failed: {type(e).__name__}", flush=True)
            failing = True
