"""버스 API 하루 호출 장부(위치 · 도착이 파일을 따로 쓴다). 여러 프로세스가 같이 써도 되게 flock 으로 센다."""
from __future__ import annotations

import fcntl
import json
import math
import os
from typing import TYPE_CHECKING, Any, NamedTuple, cast

from server.clock import day_bounds
from server.errors import BusError

if TYPE_CHECKING:   # 타입만(실행 때 config 를 다시 부르지 않는다)
    from server.config import ArrivalConfig, BusConfig


class Lane(NamedTuple):
    """하루치를 나눠 쓰는 간격(nextAt)을 기다리지 않는 호출의 상한. 사람 · 노선 · 정류장을 가리지 않고 모두 합쳐 센다.
    다 쓰면 평소 간격으로 돌아갈 뿐이라, 노선이나 정류장을 바꿔 가며 물어도 하루 한도가 바닥나지 않는다."""
    name: str     # 장부에 적는 이름: 쓴 수 <name>, 속도 <name>At
    share: float  # 하루 한도 가운데 쓸 수 있는 몫
    keep: float   # 다른 호출에 남기는 몫(남은 하루만큼만 센다)
    gap: float    # 한 번 쓴 자리가 다시 차는 초
    burst: int    # 한꺼번에 부를 수 있는 수


# 버스 위치: follow 30% + cold 20% + 평소 간격 50%. 9,500번이면 둘을 다 써도 평소 간격은 약 18초(86,400초 / 4,750번)
# follow = 누른 버스의 노선을 10초마다: 2,850번 = 약 7.9시간. 속도는 노선 셋을 10초마다 받는 만큼(1분 18번)이고 넷 이상이면 나눠 늦게 받는다
FOLLOW = Lane("follow", share=0.3, keep=0.5, gap=10 / 3, burst=3)
# cold = 방금 고른 노선을 처음 받는 것: 1,900번. 한꺼번에 30번까지 바로, 그 뒤 40초에 하나 — 쉬지 않고 써도 몫이 약 21시간 간다
COLD = Lane("cold", share=0.2, keep=0.5, gap=40, burst=30)
# watch = 지도가 보고 있는 노선(누르지 않은 주변 버스): 평소 간격이 아직이면 2.5초에 하나씩 더 받는다(노선 12개를 30초마다). 몫은 따로 없고
# 남은 하루의 80%를 늘 남긴다 — 하루를 시작할 때 1,900번, 그 뒤로는 안 쓰고 지나간 만큼이 여기로 온다. 다 쓰면 평소 간격으로 돌아간다.
# follow 가 남기는 50%보다 커서, 지도를 하루 내내 봐도 누른 버스가 쓸 자리가 남는다
WATCH = Lane("watch", share=1, keep=0.8, gap=2.5, burst=8)
# 정류장 도착(팝업 · 길찾기)은 모두 묻는 즉시 부른다: 6,650번. 한 시간에 약 480번까지 바로(가장 많던 한 시간이 길찾기 40건 = 160번,
# 2026-12-27), 쉬지 않고 써도 몫이 약 23시간 간다. 나머지 30%는 팝업만 평소 간격(약 30초)으로 쓴다
ARRIVAL = Lane("ask", share=0.7, keep=0.3, gap=13, burst=200)
# check = 배포 뒤 확인처럼 새 자료가 꼭 필요하다고 밝힌 요청(check=1 — routes/bus.py): 장부마다 하루 48번. 배포가 하루 6~31번이고
# (main 커밋, 2026-12-20~29) 확인 한 번이 호출 1~2번(섞여 온 401 이면 한 번 더)이라 그만큼만 둔다. 누가 흉내 내도 한도의 0.5%에서 멈춘다
CHECK = Lane("check", share=0.005, keep=0.5, gap=60, burst=8)
LANES = (FOLLOW, COLD, WATCH, ARRIVAL, CHECK)


def day_weight(now: float, midnight: float) -> float:
    """자정까지 남은 시간(초). 새벽도 낮과 똑같이 센다(밤 간격 4배 규칙은 2026-12-29 사용자 결정으로 없앴다)."""
    return midnight - now


def pacing(now: float, midnight: float, left: int) -> float:
    """Seconds between calls so `left` calls last until midnight."""
    return day_weight(now, midnight) / max(1, left)


class QuotaLedger:
    """Count BEFORE I/O, atomically, including failures and across restarts/processes."""
    def __init__(self, config: BusConfig | ArrivalConfig):
        self.path, self.limit, self.min_interval = config.quota_file, config.daily_limit, config.min_interval

    def _read(self, now: float) -> dict[str, Any]:
        day, _ = day_bounds(now)
        try:
            saved: object = json.loads(self.path.read_text())
        except FileNotFoundError:
            return {"day": day, "used": 0, "nextAt": 0}
        except (OSError, ValueError):
            raise BusError("quota_storage") from None
        if not isinstance(saved, dict) or not isinstance(cast("dict[str, Any]", saved).get("day"), str):
            raise BusError("quota_storage")
        saved = cast("dict[str, Any]", saved)   # 위에서 dict 인 것을 봤다
        if saved["day"] != day:
            return {"day": day, "used": 0, "nextAt": 0}
        if (type(saved.get("used")) is not int or saved["used"] < 0
                or not isinstance(saved.get("nextAt"), (int, float))
                or not math.isfinite(saved["nextAt"])
                or any(type(saved.get(lane.name, 0)) is not int or saved.get(lane.name, 0) < 0
                       or not isinstance(saved.get(f"{lane.name}At", 0), (int, float))
                       or not math.isfinite(saved.get(f"{lane.name}At", 0)) for lane in LANES)):
            raise BusError("quota_storage")
        return saved

    def _write(self, saved: dict[str, Any]) -> None:
        """잠금(reserve) 안에서만 부른다."""
        temporary = self.path.with_suffix(".tmp")
        with temporary.open("w") as output:
            json.dump(saved, output, separators=(",", ":"))
            output.flush()
            os.fsync(output.fileno())
        temporary.replace(self.path)

    def view(self, now: float) -> dict[str, Any]:
        saved = self._read(now)
        return {"day": saved["day"], "used": saved["used"], "limit": self.limit,
                "remaining": max(0, self.limit - saved["used"])}

    def _lane_next(self, saved: dict[str, Any], now: float, lane: Lane) -> float | None:
        """lane 호출을 다시 해도 되는 때(속도 상한). 오늘 더 못 하면 None: 하루 몫이 남았고,
        남은 한도가 다른 호출이 남은 하루를 버틸 만큼(keep)보다 많아야 한다."""
        _, midnight = day_bounds(now)
        others = self.limit * lane.keep * day_weight(now, midnight) / day_weight(midnight - 86400, midnight)
        if saved.get(lane.name, 0) >= round(self.limit * lane.share) or self.limit - saved["used"] <= others:
            return None
        return max(now, saved.get(f"{lane.name}At", 0) - (lane.burst - 1) * lane.gap)

    def lane_next(self, now: float, lane: Lane) -> float | None:
        return self._lane_next(self._read(now), now, lane)

    def reserve(self, now: float, *, paced: bool = True, reserve_calls: int = 0, lane: Lane | None = None) -> tuple[bool, str, float]:
        """paced=False is only for an explicit, bounded static-data collection job.

        It still shares the same hard daily limit and advances the live poll gate.
        No HTTP request parameter can change this policy.

        lane: 평소 간격을 기다리지 않는 호출(FOLLOW · COLD · ARRIVAL). 하루 한도에 같이 세고 몫 · 속도를 따로 두되,
        nextAt 은 기다리지도 밀지도 않는다(밀면 다른 노선의 차례가 뒤로 간다).
        """
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            with self.path.with_suffix(".lock").open("a") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX)
                saved = self._read(now)
                _, midnight = day_bounds(now)
                if saved["used"] >= self.limit - max(0, reserve_calls):
                    return False, "daily_limit", midnight
                if lane:
                    ready = self._lane_next(saved, now, lane)
                    if ready is None:
                        return False, f"{lane.name}_share", saved["nextAt"]
                    if ready > now + 0.001:   # 소수 셈 오차만 봐준다
                        return False, f"{lane.name}_paced", ready
                    saved.update({"used": saved["used"] + 1, lane.name: saved.get(lane.name, 0) + 1,
                                  f"{lane.name}At": max(saved.get(f"{lane.name}At", 0), now) + lane.gap})
                    self._write(saved)
                    return True, "", saved["nextAt"]
                if paced and now < saved["nextAt"]:
                    return False, "paced", saved["nextAt"]
                # GLOBAL spacing, not an independent allowance for each route/viewer.
                interval = max(self.min_interval, pacing(now, midnight, self.limit - saved["used"]))
                saved.update(used=saved["used"] + 1, nextAt=max(saved["nextAt"], now + interval))
                self._write(saved)
                return True, "", saved["nextAt"]
        except OSError:
            raise BusError("quota_storage") from None
