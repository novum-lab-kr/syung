"""버스 API 하루 호출 장부(위치 · 도착이 파일을 따로 쓴다). 여러 프로세스가 같이 써도 되게 flock 으로 센다."""
from __future__ import annotations

import fcntl
import json
import math
import os
from typing import TYPE_CHECKING, Any, cast

from server.clock import day_bounds
from server.errors import BusError

if TYPE_CHECKING:   # 타입만(실행 때 config 를 다시 부르지 않는다)
    from server.config import ArrivalConfig, BusConfig

NIGHT_END, NIGHT_WEIGHT = 5 * 60, 0.25   # KST 00~05시는 버스가 거의 없다: 호출 간격을 4배로 두고 아낀 몫을 낮에 쓴다

# 누른 버스의 노선을 자주 받는 호출(follow)이 하루에 쓰는 몫의 상한. 9,500번이면 2,850번 = 10초 간격으로 약 7.9시간.
# 나머지 70%(6,650번)는 다른 노선 몫: 낮 호출 간격이 7.2초에서 길어져도 약 11초까지다
FOLLOW_SHARE = 0.3
# follow 호출 전체의 속도 상한(노선 · 사람을 가리지 않는다): 노선 셋을 10초마다 받는 만큼 = 1분 18번, 한꺼번에는 셋까지.
# 노선을 바꿔 가며 물어도 하루 몫이 2시간 반 안에는 바닥나지 않는다. 넷 이상을 같이 보면 서로 나눠 조금씩 늦게 받는다
FOLLOW_GAP, FOLLOW_BURST = 10 / 3, 3


def day_weight(now: float, midnight: float) -> float:
    """자정까지 남은 시간(초). 밤(00~05시 KST)은 NIGHT_WEIGHT 만큼만 센다."""
    night_end = midnight - 86400 + NIGHT_END * 60
    return NIGHT_WEIGHT * max(0.0, night_end - now) + (midnight - max(now, night_end))


def pacing(now: float, midnight: float, left: int) -> float:
    """Seconds between calls so `left` calls last until midnight: the night (00–05 KST) counts
    NIGHT_WEIGHT of its length, so a night call comes 1/NIGHT_WEIGHT times as far apart."""
    night = now < midnight - 86400 + NIGHT_END * 60
    return day_weight(now, midnight) / max(1, left) / (NIGHT_WEIGHT if night else 1)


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
                or type(saved.get("follow", 0)) is not int or saved.get("follow", 0) < 0
                or not isinstance(saved.get("followAt", 0), (int, float)) or not math.isfinite(saved.get("followAt", 0))):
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

    def _follow_next(self, saved: dict[str, Any], now: float) -> float | None:
        """follow 호출을 다시 해도 되는 때(속도 상한 FOLLOW_GAP). 오늘 더 못 하면 None: 하루 몫(FOLLOW_SHARE)이 남았고,
        남은 한도가 다른 노선이 남은 하루를 버틸 만큼보다 많아야 한다."""
        _, midnight = day_bounds(now)
        share = int(self.limit * FOLLOW_SHARE)
        others = (self.limit - share) * day_weight(now, midnight) / day_weight(midnight - 86400, midnight)
        if saved.get("follow", 0) >= share or self.limit - saved["used"] <= others:
            return None
        return max(now, saved.get("followAt", 0) - (FOLLOW_BURST - 1) * FOLLOW_GAP)

    def follow_next(self, now: float) -> float | None:
        return self._follow_next(self._read(now), now)

    def reserve(self, now: float, *, paced: bool = True, reserve_calls: int = 0, follow: bool = False) -> tuple[bool, str, float]:
        """paced=False is only for an explicit, bounded static-data collection job.

        It still shares the same hard daily limit and advances the live poll gate.
        No HTTP request parameter can change this policy.

        follow=True: 누른 버스의 노선을 자주 받는 호출. 하루 한도에 같이 세고 몫(FOLLOW_SHARE)을 따로 두되,
        nextAt 은 기다리지도 밀지도 않는다(밀면 10초마다 다른 노선의 차례가 뒤로 간다).
        """
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            with self.path.with_suffix(".lock").open("a") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX)
                saved = self._read(now)
                _, midnight = day_bounds(now)
                if saved["used"] >= self.limit - max(0, reserve_calls):
                    return False, "daily_limit", midnight
                if follow:
                    ready = self._follow_next(saved, now)
                    if ready is None:
                        return False, "follow_share", saved["nextAt"]
                    if ready > now + 0.001:   # 소수 셈 오차만 봐준다
                        return False, "follow_paced", ready
                    saved.update(used=saved["used"] + 1, follow=saved.get("follow", 0) + 1,
                                 followAt=max(saved.get("followAt", 0), now) + FOLLOW_GAP)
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
