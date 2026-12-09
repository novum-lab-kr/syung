"""서버가 내보내는 사람 글의 언어(계획서 20261209 다국어 · 계약 「언어 코드」 「앱 · 웹 → 서버」).

- 언어: ko · en · ja · zh-Hans · zh-Hant. 요청은 Accept-Language(앞선 것부터 · q 순서), 맞는 것이 없으면 en,
  헤더가 없으면 ko(옛 앱 · 화면이 지금과 같게). 글자 표시(Hans · Hant)가 먼저, 없을 때만 TW · HK · MO → zh-Hant, 그 밖 zh → zh-Hans.
- 오류 글: 한국어 원문이 열쇠(i18n_messages.MESSAGES). 숫자 · 칸 이름이 끼는 글은 "{}" 틀로 맞춘다.
  표에 없는 글은 한국어 그대로(tests/test_i18n_server.py 가 서버의 오류 글이 모두 표에 있는지 본다).
- 역 · 노선 이름: store/station_names.py. 없으면 한국어 그대로.
- 길찾기 걷기 label: journey_graph 가 만드는 한국어 틀을 읽어 바꾼다(route_body — /route 응답만 · 응답 모양 · tag 값은 그대로).
"""
from __future__ import annotations

import json
import re
from functools import lru_cache
from typing import Any, cast

from server.services.i18n_messages import DEVICE, LABELS, LIVE, MESSAGES, WALK
from server.store import station_names

LANGS = ("ko", "en", "ja", "zh-Hans", "zh-Hant")
HANT_REGIONS = ("tw", "hk", "mo")
HANGUL = re.compile("[가-힣]")


def lang_of(tag: str) -> str | None:
    """언어 태그 하나 → 우리 언어 코드(모르면 None)."""
    tag = tag.strip().lower().replace("_", "-")
    base = tag.split("-", 1)[0]
    if base in ("ko", "en", "ja"):
        return base
    if base != "zh":
        return None
    parts = tag.split("-")[1:]
    if "hant" in parts or "hans" in parts:   # 글자 표시가 먼저(zh-Hans-HK → 간체 · zh-TW-Hans 도 간체)
        return "zh-Hant" if "hant" in parts else "zh-Hans"
    return "zh-Hant" if any(part in HANT_REGIONS for part in parts) else "zh-Hans"


def pick_lang(header: str | None) -> str:
    """Accept-Language → 언어. 헤더가 없거나 비면 ko, 맞는 것이 없으면 en."""
    if not header or not header.strip():
        return "ko"
    ranked: list[tuple[float, int, str]] = []
    for order, part in enumerate(header.split(",")):
        tag, _, params = part.partition(";")
        weight = 1.0
        match = re.search(r"q=([0-9.]+)", params)
        if match:
            try:
                weight = float(match.group(1))
            except ValueError:
                weight = 0.0
        if weight > 0:
            ranked.append((-weight, order, tag))
    for _, _, tag in sorted(ranked):
        lang = lang_of(tag)
        if lang:
            return lang
    return "en"


def body_lang(value: object) -> str | None:
    """요청 본문의 lang 칸 — 없으면 ko, 글이면 그 언어(모르면 en), 글이 아니면 None(틀림)."""
    if value is None:
        return "ko"
    if not isinstance(value, str) or len(value) > 35:
        return None
    return lang_of(value) or "en"


@lru_cache(maxsize=1)
def _templates() -> list[tuple[re.Pattern[str], str]]:
    """"{}" 가 낀 열쇠 → 정규식(긴 열쇠부터 — 더 자세한 틀이 먼저)."""
    keys = sorted((key for key in MESSAGES if "{}" in key), key=len, reverse=True)
    return [(re.compile("^" + "(.+?)".join(re.escape(part) for part in key.split("{}")) + "$"), key) for key in keys]


def message(text: str, lang: str) -> str:
    """한국어 오류 글 → 그 언어(모르는 글이면 그대로). 틀에 낀 값은 이름표(LABELS)면 바꾸고 아니면 그대로."""
    if lang == "ko" or lang not in LANGS:
        return text
    exact = MESSAGES.get(text)
    if exact:
        return exact[lang]
    for pattern, key in _templates():
        match = pattern.match(text)
        if match:
            values = [LABELS[value][lang] if value in LABELS else value for value in match.groups()]
            return MESSAGES[key][lang].format(*values)
    return text


def error_body(data: bytes, lang: str) -> bytes:
    """JSON 응답 본문의 오류 글을 그 언어로 — {"error":{"message"}} · {"error":"글"} · {"error", "message":"글"}.
    바꿀 것이 없으면 받은 그대로(모양 · 다른 칸은 그대로)."""
    if lang == "ko" or b'"error"' not in data:
        return data
    try:
        body: object = json.loads(data)
    except ValueError:
        return data
    if not isinstance(body, dict):
        return data
    row = cast("dict[str, Any]", body)
    error: object = row.get("error")
    changed = False
    if isinstance(error, dict):
        inner = cast("dict[str, Any]", error)
        if isinstance(inner.get("message"), str) and HANGUL.search(inner["message"]):
            inner["message"], changed = message(inner["message"], lang), True
    elif isinstance(error, str) and HANGUL.search(error):
        row["error"], changed = message(error, lang), True
    if isinstance(row.get("message"), str) and HANGUL.search(row["message"]):
        row["message"], changed = message(row["message"], lang), True
    return json.dumps(row, ensure_ascii=False, separators=(",", ":")).encode() if changed else data


def _station_row(name: str) -> dict[str, str] | None:
    names = cast("dict[str, dict[str, str]]", station_names.load().get("stations", {}))
    return names.get(name) or names.get(re.sub(r"\(.*?\)", "", name).strip())


def station(name: str, lang: str) -> str:
    """역 이름(한국어) → 그 언어. 「(…)」 붙은 이름은 뗀 이름으로도 찾는다. 없으면 그대로."""
    if lang == "ko" or not name:
        return name
    found = _station_row(name) or (_station_row(name[:-1]) if name.endswith("역") else None)
    return found.get(lang, name) if found else name


def place(name: str, lang: str) -> str:
    """목적지 · 장소 이름 → 그 언어. 「서울역」처럼 「역」을 떼야 맞는 이름은 그 언어의 「OO역」 꼴로(Seoul Station)."""
    if lang != "ko" and name.endswith("역") and not _station_row(name) and _station_row(name[:-1]):
        return station_place(name[:-1], lang)
    return station(name, lang)


def line(name: str, lang: str) -> str:
    """노선 이름(한국어) → 그 언어. 없으면(버스 번호 등) 그대로."""
    if lang == "ko" or not name:
        return name
    found = cast("dict[str, dict[str, str]]", station_names.load().get("lines", {})).get(name)
    return found.get(lang, name) if found else name


def live(key: str, lang: str, *values: str) -> str:
    """Live Activity 카드 · 알림 글(LIVE 표 — ko 는 부르지 않는다)."""
    return LIVE[key][lang].format(*values)


def station_place(name: str, lang: str) -> str:
    """「OO역」의 다른 말 — 번역 이름이 이미 역 · 駅 · 站 으로 끝나면 다시 붙이지 않는다."""
    translated = station(name, lang)
    suffix = LIVE["station"][lang].replace("{0}", "").strip()
    return translated if translated.lower().endswith(suffix.lower()) else live("station", lang, translated)


# journey_graph 의 걷기 label 틀(역 이름 끝이 「역」일 수 있어 역 이름은 욕심껏 · 출구는 공백 없는 글)
_PLACE = r"(?P<{0}>.+)(?P<{0}_kind>역(?: (?P<{0}_exit>\S+)번 출구)?| 정류장)"
_WALK_FORMS = (
    re.compile("^" + _PLACE.format("a") + "까지$"),
    re.compile("^" + _PLACE.format("a") + "에서 (?P<goal>목적지|경유지)까지$"),
    re.compile("^" + _PLACE.format("a").replace(".+", ".+?") + "에서 " + _PLACE.format("b") + "으로$"),
    re.compile("^(?P<goal>목적지|경유지)까지 걸어서$"),
)


def _walk_place(match: re.Match[str], side: str, lang: str) -> str:
    name, kind, ex = match.group(side), match.group(side + "_kind"), match.group(side + "_exit")
    if kind == " 정류장":
        return live("bus_stop", lang, name)
    place = station_place(name, lang)
    return WALK["exit"][lang].format(place, ex) if ex else place


def walk_label(text: str, lang: str) -> str:
    """걷기 구간 label(한국어) → 그 언어. 모르는 꼴이면 그대로."""
    if lang == "ko" or lang not in LANGS:
        return text
    for form in _WALK_FORMS:
        match = form.match(text)
        if not match:
            continue
        found = match.groupdict()
        goal = WALK["goal" if found.get("goal") == "목적지" else "via"][lang] if found.get("goal") else ""
        if "b" in found:
            return WALK["from_to"][lang].format(_walk_place(match, "a", lang), _walk_place(match, "b", lang))
        if "a" not in found:
            return WALK["on_foot"][lang].format(goal)
        place = _walk_place(match, "a", lang)
        return WALK["from_to"][lang].format(place, goal) if goal else WALK["to"][lang].format(place)
    return text


def _walk_leg(leg: object, lang: str) -> object:
    """걷기 구간이면 label 만 바꾼 새 dict, 아니면 받은 그대로."""
    if not isinstance(leg, dict):
        return leg
    row = cast("dict[str, Any]", leg)
    label = row.get("label")
    if row.get("type") != "walk" or not isinstance(label, str):
        return row
    return {**row, "label": walk_label(label, lang)}


def route_body(body: dict[str, Any], lang: str) -> dict[str, Any]:
    """/route 응답의 걷기 label 을 그 언어로(plans[].legs[] · walk=1 의 leg). 받은 것은 고치지 않고 바뀐 칸만 새로 만든다."""
    if lang == "ko":
        return body
    out = dict(body)
    plans = body.get("plans")
    if isinstance(plans, list):
        changed: list[object] = []
        for plan in cast("list[object]", plans):
            if isinstance(plan, dict):
                row = cast("dict[str, Any]", plan)
                legs = row.get("legs")
                if isinstance(legs, list):
                    row = {**row, "legs": [_walk_leg(leg, lang) for leg in cast("list[object]", legs)]}
                changed.append(row)
            else:
                changed.append(plan)
        out["plans"] = changed
    if "leg" in body:
        out["leg"] = _walk_leg(body["leg"], lang)
    return out


def device(text: str, lang: str) -> str:
    """로그인 기기 이름(account.device_label 「아이폰 · 사파리」) → 그 언어. 모르는 낱말은 그대로."""
    if lang == "ko" or lang not in LANGS:
        return text
    return " · ".join(DEVICE[word][lang] if word in DEVICE else word for word in text.split(" · "))
