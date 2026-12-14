"""내 정보의 내 통계(2026-10-27 계획서 D1~D4): 사용 횟수 종류 · 통계 모양.
저장 · 읽기는 store/members.py, 흐름(누가 · 언제)은 services/members.py MemberService 가 맡는다.
(계정 칸 — 로그인 기기 종류 · 세션 번호 · 기기 이름 — 은 2026-12-14 사용자 결정으로 뺐다.)

- 사용 횟수 종류(계획서 D3 — 기존 화면 동작에서 고름): open(로그인한 채로 슝을 연 번) · route(길찾기 결과를 받은 번) ·
  ticket(승차권 뒷면을 본 번). 날짜(한국) · 종류별 횟수만, 하루 한 종류 USAGE_MOST 번까지 센다.
"""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from server.clock import KST

USAGE_KINDS = ("open", "route", "ticket")
USAGE_MOST = 200   # 하루 한 종류 최대 횟수(이 위로는 세지 않는다 — 장난 요청으로 줄이 커지지 않게)
STATS_DAYS = 30   # 내 통계의 날짜별 칸(오늘 포함)


def today_kst(now: float) -> datetime:
    return datetime.fromtimestamp(now, KST).replace(hour=0, minute=0, second=0, microsecond=0)


def stats_view(now: float, joined_at: int, tickets: list[dict[str, Any]], rows: list[dict[str, Any]]) -> dict[str, Any]:
    """내 통계: 함께한 날 · 승차권 수 · 한 주에 타는 횟수(승차권 타는 날 합) · 최근 STATS_DAYS 일 날짜별 횟수 · 1년 합계.
    rows: 1년 치 usage_daily 줄(day · kind · count)."""
    today = today_kst(now)
    days = [(today - timedelta(days=back)).strftime("%Y-%m-%d") for back in range(STATS_DAYS - 1, -1, -1)]
    daily = {day: dict.fromkeys(USAGE_KINDS, 0) for day in days}
    year = dict.fromkeys(USAGE_KINDS, 0)
    open_days = recent_open_days = 0
    for row in rows:
        if row["kind"] not in year:
            continue
        year[row["kind"]] += row["count"]
        if row["kind"] == "open":
            open_days += 1
        if row["day"] in daily:
            daily[row["day"]][row["kind"]] = row["count"]
            recent_open_days += row["kind"] == "open"
    joined = today_kst(joined_at)
    return {"joinedAt": joined_at, "daysTogether": (today - joined).days + 1,
            "tickets": len(tickets), "weeklyRides": sum(len(ticket["days"]) for ticket in tickets),
            "recent": {"days": STATS_DAYS, "openDays": recent_open_days,
                       "route": sum(item["route"] for item in daily.values()),
                       "ticket": sum(item["ticket"] for item in daily.values())},
            "year": {"openDays": open_days, "route": year["route"], "ticket": year["ticket"]},
            "daily": [{"day": day, **daily[day]} for day in days]}
