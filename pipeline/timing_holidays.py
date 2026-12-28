#!/usr/bin/env python3
"""live-timing.json 에 공휴일 목록(holidays: ["YYYY-MM-DD", …], 한국 날짜)을 적는다. 정본은 server/clock.py HOLIDAYS 하나.

지도는 이 칸을 보고 평일 공휴일을 주말처럼(출퇴근 아님) 셈한다. 학습(build_live_timing.learn)도 결과에 같은 목록을 적지만,
밤 학습이 불합격하면 옛 파일이 남으니 배포(deploy/deploy.sh)와 밤 학습의 첫머리(retrain_live_timing.py)가 쓰던 파일에도 적는다.
배운 값은 건드리지 않는다. 사용: timing_holidays.py <live-timing.json> [...]
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from server.clock import HOLIDAYS  # noqa: E402


def stamp_holidays(path: Path) -> bool:
    """파일의 holidays 를 지금 목록으로 바꾼다(이미 같으면 그대로 두고 False). 읽는 쪽이 반쯤 쓴 파일을 보지 않게 바꿔 끼운다."""
    timing = json.loads(path.read_text(encoding="utf-8"))
    holidays = sorted(HOLIDAYS)
    if timing.get("holidays") == holidays:
        return False
    timing["holidays"] = holidays
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(timing, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(path)
    return True


if __name__ == "__main__":
    for name in sys.argv[1:]:
        print(f"holidays {'적음' if stamp_holidays(Path(name)) else '그대로'}: {name}")
