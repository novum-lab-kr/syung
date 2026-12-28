"""KST 날짜 · 시각 도우미(서울시 API 의 하루 한도는 한국 날짜로 돈다)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))


def iso(timestamp: float) -> str:
    return datetime.fromtimestamp(timestamp, timezone.utc).isoformat()


def day_bounds(now: float) -> tuple[str, float]:
    local = datetime.fromtimestamp(now, KST)
    midnight = (local + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return local.date().isoformat(), midnight.timestamp()


def kst_today() -> str:
    return datetime.now(KST).strftime("%Y-%m-%d")   # the key's daily quota runs on Korean days

# 공휴일 · 대체 공휴일(일휴로 친다) — 해마다 다음 해 월력요항(6월 말 관보 · astro.kasi.re.kr 월력요항)을 보고 더한다.
# 2027년: 우주항공청공고 제2026-0078호(2026-06-29 관보)
HOLIDAYS = {
    "2026-01-01", "2026-02-16", "2026-02-17", "2026-02-18", "2026-03-01", "2026-03-02", "2026-05-05",
    "2026-05-24", "2026-05-25", "2026-06-03", "2026-06-06", "2026-08-15", "2026-08-17", "2026-09-24",
    "2026-09-25", "2026-09-26", "2026-10-03", "2026-10-05", "2026-10-09", "2026-12-25",
    "2027-01-01", "2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09", "2027-03-01", "2027-05-01", "2027-05-03",
    "2027-05-05", "2027-05-13", "2027-06-06", "2027-07-17", "2027-07-19", "2027-08-15", "2027-08-16", "2027-09-14",
    "2027-09-15", "2027-09-16", "2027-10-03", "2027-10-04", "2027-10-09", "2027-10-11", "2027-12-25", "2027-12-27",
}
