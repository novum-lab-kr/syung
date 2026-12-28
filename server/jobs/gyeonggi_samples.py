"""경기 버스 운행 기록 모으기(services/gyeonggi_samples.py)를 차례대로 돌린다."""
from __future__ import annotations

import time
from typing import TYPE_CHECKING

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

    from server.services.gyeonggi_samples import GyeonggiSamples


def gyeonggi_samples_loop(samples: GyeonggiSamples, sleep: Callable[[float], None] = time.sleep) -> None:
    while samples.running:
        at, station = samples.next_call(samples.clock())
        sleep(max(0.0, at - samples.clock()))
        try:
            samples.collect(station)
        except Exception as e:  # noqa: BLE001 — 한 번 틀어져도 다음 차례는 돈다
            print(f"gyeonggi samples failed: {type(e).__name__}", flush=True)   # 내용은 찍지 않는다(키가 든 주소가 있을 수 있다)
