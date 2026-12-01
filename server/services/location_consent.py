"""위치기반서비스 이용 동의 기록(2026-12-01 계획서 — 로그인 회원만 서버에 남긴다 · 익명은 기기에만).
저장은 store/members.py(location_consents · 덮어쓰지 않고 쌓는다), 흐름은 services/members.py MemberService.record_location_consent.

- 요청 본문: {action: agree|withdraw, at: ISO 시각(시간대 포함), termsVersion?: 글자, source: web|app, migrated?: bool}.
  at 은 기기에서 동의 · 철회한 때 — 서버는 받은 때(recorded_at)를 따로 적는다.
- migrated: 기기에 이미 있던 동의를 로그인 때 올린 것(D2). 그 회원 기록이 하나도 없을 때만 적고, 있으면 조용히 넘긴다(204 그대로).
- 동의 시트를 다시 물을지는 지금처럼 기기마다 정한다(D4) — 서버 기록은 기록만, 화면 쪽 판단에 쓰지 않는다.
"""
from __future__ import annotations

import re
from datetime import datetime
from typing import Any, cast

ACTIONS = ("agree", "withdraw")
SOURCES = ("web", "app")
AT_MAX = 40   # ISO 시각 글자 수 한도('2026-12-01T13:45:00.000000+09:00' 이 32자)
TERMS_VERSION = re.compile(r"[0-9A-Za-z._-]{1,32}")
KEEP_ROWS = 100   # 한 회원 기록 줄 수 한도 — 넘으면 오래된 줄부터 지운다(장난 요청으로 줄이 끝없이 늘지 않게)
STATES = {"agree": "agreed", "withdraw": "withdrawn"}   # 마지막 줄 → 관리 화면 상태


def _at(value: object) -> int:
    """ISO 시각(시간대 포함 · 'Z' 도 받는다) → 유닉스 초."""
    if not isinstance(value, str) or not value or len(value) > AT_MAX:
        raise ValueError("at 은 ISO 시각 글자예요")
    text = value[:-1] + "+00:00" if value.endswith(("Z", "z")) else value   # Python 3.10 fromisoformat 은 Z 를 못 읽는다
    try:
        moment = datetime.fromisoformat(text)
    except ValueError:
        raise ValueError("at 은 ISO 시각 글자예요") from None
    if moment.tzinfo is None:
        raise ValueError("at 에 시간대가 있어야 해요")
    return int(moment.timestamp())


def clean_location_consent(body: object) -> tuple[dict[str, Any], bool]:
    """본문 → (저장할 줄 {action, at, terms_version, source}, 기기 기록을 올린 것인가). 틀리면 ValueError(문구는 400 메시지)."""
    if not isinstance(body, dict):
        raise ValueError("본문은 JSON 객체예요")
    fields = cast("dict[str, Any]", body)
    action, source = fields.get("action"), fields.get("source")
    if action not in ACTIONS:
        raise ValueError("action 은 agree · withdraw 예요")
    if source not in SOURCES:
        raise ValueError("source 는 web · app 이에요")
    version = fields.get("termsVersion")
    if version is not None and (not isinstance(version, str) or not TERMS_VERSION.fullmatch(version)):
        raise ValueError("termsVersion 은 32자까지 영문 · 숫자 · . _ - 예요")
    migrated = fields.get("migrated")
    if migrated is not None and not isinstance(migrated, bool):
        raise ValueError("migrated 는 true · false 예요")
    record = {"action": action, "at": _at(fields.get("at")), "terms_version": version, "source": source}
    return record, bool(migrated)


def consent_state(last_action: str | None) -> str | None:
    """마지막 줄의 action → 'agreed' · 'withdrawn' · 기록 없으면 None."""
    return STATES.get(last_action) if last_action else None


def consent_log_view(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """관리 화면 상세의 기록 줄(최근 것 먼저) — 시각은 유닉스 초."""
    return [{"action": row["action"], "at": row["at"], "termsVersion": row["terms_version"], "source": row["source"],
             "recordedAt": row["recorded_at"]} for row in rows]
