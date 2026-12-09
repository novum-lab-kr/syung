#!/usr/bin/env python3
"""공공 자료 글(실시간 도착 안내 · 방향 · 행선 · 버스 도착 · 행사 분류) 번역 표를 만든다(계획서 20261209 다국어 · 결정 D7).

D7 「정해진 글만 번역」: 서버 응답의 한국어 칸은 그대로 두고(웹 · 앱이 비교 · 파싱한다) 웹 · 앱이 화면에 보일 때만
이 표로 바꾼다. 표에 없는 글은 한국어 그대로. 번역은 AI(D5) — 언어별 캡처로 확인.

글 목록 근거(2026-12-09):
  - 운영 /api/live?arrivals=<역> 12역(서울역 · 강남 · 신도림 · 왕십리 · 김포공항 · 홍대입구 · 성수 · 디지털미디어시티 · 판교 · 수원 ·
    인천공항1터미널 · 노량진)의 message · direction · heading
  - server/services/live.py — status 글(_status · normalize_positions) · 2호선 내선/외선 · 위치 피드로 채운 줄 「[N]번째 전역 (역)」 「전역 출발」
  - 운영 /api/bus/live?stop=<정류장> 9곳의 buses[].message · web/bus/layer.mts arrivalParts(「N분M초후」 꼴)
  - 운영 /api/course/events 의 category · web/map/events.mts KIND_OF(무용 · 독주/독창회)

낸다: web/i18n/live/<언어>.json(en · ja · zh-Hans · zh-Hant — 빌드가 그대로 복사, 앱은 require)
  {"words": {"<한국어 글>": "<번역>"},
   "patterns": [{"ko": "<꼴>", "re": "<정규식>", "slots": ["<칸>"…], "text": "<번역 꼴>"}…],
   "stationSlots": ["station", "to", "via"], "stationAliases": {"<자료 역 이름>": "<names JSON 열쇠>"}}
쓰는 법(계약 정본 「공공 자료 글」): 앞뒤 공백 뗀 글이 words 에 있으면 그 값 → 없으면 patterns 를 차례로 re 에 맞춰 보고
  처음 맞은 것의 text 의 {칸} 을 묶음 순서(slots)대로 채운다 → 다 안 맞으면 한국어 그대로.
  stationSlots 칸 값은 names JSON stations 에서 찾는다: 그대로 → stationAliases(자료가 바뀐 이름으로 줄 때) → 끝 「(…)」 떼기
  (군자(능동) → 군자) → 끝 「역」 떼기(서울역 → 서울). 못 찾으면 그 칸만 한국어.
--check: 바꿀 것이 있으면 1 로 끝난다(파일은 그대로).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_station_names import RENAMED  # noqa: E402  우리 역 이름 → 자료가 쓰는 바뀐 이름

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web" / "i18n" / "live"
LANGS = ("en", "ja", "zh-Hans", "zh-Hant")
NUMBER_SLOTS = ("n", "m", "s")          # 숫자 칸(\d+)
STATION_SLOTS = ("station", "to", "via")  # 역 이름 칸(.+ — names JSON 으로 바꾼다)

# 그대로 맞는 글 — 묶음은 읽기 쉽게 나눴을 뿐 파일에서는 words 하나로 합친다(같은 글이 두 번 나오면 build 가 멈춘다)
WORDS: dict[str, dict[str, dict[str, str]]] = {
    # 방향(direction) — 2호선은 내선/외선
    "direction": {
        "상행": {"en": "Up", "ja": "上り", "zh-Hans": "上行", "zh-Hant": "上行"},
        "하행": {"en": "Down", "ja": "下り", "zh-Hans": "下行", "zh-Hant": "下行"},
        "내선": {"en": "Inner loop", "ja": "内回り", "zh-Hans": "内环", "zh-Hant": "內環"},
        "외선": {"en": "Outer loop", "ja": "外回り", "zh-Hans": "外环", "zh-Hant": "外環"},
    },
    # 열차 상태(/live trains[].status) · 도착 줄의 그대로 글(message)
    "status": {
        "진입": {"en": "Approaching", "ja": "進入中", "zh-Hans": "正在进站", "zh-Hant": "正在進站"},
        "도착": {"en": "Arrived", "ja": "到着", "zh-Hans": "已到站", "zh-Hant": "已到站"},
        "출발": {"en": "Departed", "ja": "出発", "zh-Hans": "已出发", "zh-Hant": "已出發"},
        "운행 중": {"en": "In service", "ja": "運行中", "zh-Hans": "运行中", "zh-Hant": "運行中"},
        "전역 진입": {"en": "Approaching previous stop", "ja": "前駅に進入中", "zh-Hans": "正在进入前一站", "zh-Hant": "正在進入前一站"},
        "전역 도착": {"en": "At previous stop", "ja": "前駅に到着", "zh-Hans": "已到达前一站", "zh-Hant": "已到達前一站"},
        "전역 출발": {"en": "Left previous stop", "ja": "前駅を出発", "zh-Hans": "已从前一站出发", "zh-Hant": "已從前一站出發"},
        "전전역 도착": {"en": "At stop 2 before", "ja": "2駅前に到着", "zh-Hans": "已到达前两站", "zh-Hant": "已到達前兩站"},
        "전전역 출발": {"en": "Left stop 2 before", "ja": "2駅前を出発", "zh-Hans": "已从前两站出发", "zh-Hant": "已從前兩站出發"},
    },
    # 버스 도착(/api/bus/live?stop= buses[].message)
    "bus": {
        "곧 도착": {"en": "Arriving soon", "ja": "まもなく到着", "zh-Hans": "即将到站", "zh-Hant": "即將到站"},
        "운행종료": {"en": "Service ended", "ja": "運行終了", "zh-Hans": "已停运", "zh-Hant": "已停駛"},
        "출발대기": {"en": "Waiting to depart", "ja": "出発待ち", "zh-Hans": "等待发车", "zh-Hant": "等待發車"},
        "[차고지출발]": {"en": "[Leaving depot]", "ja": "[車庫出発]", "zh-Hans": "[从车库出发]", "zh-Hant": "[從車庫出發]"},
    },
    # 행사 분류(/api/course/events category — 서울시 문화행사 CODENAME)
    "event": {
        "전시/미술": {"en": "Exhibition/Art", "ja": "展示/美術", "zh-Hans": "展览/美术", "zh-Hant": "展覽/美術"},
        "교육/체험": {"en": "Class/Experience", "ja": "教育/体験", "zh-Hans": "教育/体验", "zh-Hant": "教育/體驗"},
        "콘서트": {"en": "Concert", "ja": "コンサート", "zh-Hans": "演唱会", "zh-Hant": "演唱會"},
        "클래식": {"en": "Classical", "ja": "クラシック", "zh-Hans": "古典音乐", "zh-Hant": "古典音樂"},
        "국악": {"en": "Korean traditional music", "ja": "国楽", "zh-Hans": "国乐", "zh-Hant": "國樂"},
        "뮤지컬/오페라": {"en": "Musical/Opera", "ja": "ミュージカル/オペラ", "zh-Hans": "音乐剧/歌剧", "zh-Hant": "音樂劇/歌劇"},
        "연극": {"en": "Theater", "ja": "演劇", "zh-Hans": "话剧", "zh-Hant": "話劇"},
        "무용": {"en": "Dance", "ja": "舞踊", "zh-Hans": "舞蹈", "zh-Hant": "舞蹈"},
        "독주/독창회": {"en": "Recital", "ja": "独奏/独唱会", "zh-Hans": "独奏/独唱会", "zh-Hant": "獨奏/獨唱會"},
        "영화": {"en": "Film", "ja": "映画", "zh-Hans": "电影", "zh-Hant": "電影"},
        "축제-문화/예술": {"en": "Festival - Culture/Art", "ja": "祭り-文化/芸術", "zh-Hans": "节庆-文化/艺术", "zh-Hant": "節慶-文化/藝術"},
        "축제-자연/경관": {"en": "Festival - Nature/Scenery", "ja": "祭り-自然/景観", "zh-Hans": "节庆-自然/景观", "zh-Hant": "節慶-自然/景觀"},
        "기타": {"en": "Other", "ja": "その他", "zh-Hans": "其他", "zh-Hant": "其他"},
    },
}

# 칸이 든 꼴 — 위에서부터 처음 맞는 것(긴 꼴 · 좁은 꼴을 앞에). {n} {m} {s} 숫자 · {station} {to} {via} 역 이름
PATTERNS: list[tuple[str, dict[str, str]]] = [
    # 지하철 도착 줄(message)
    ("[{n}]번째 전역 ({station})", {"en": "{n} stops away ({station})", "ja": "{n}駅前 ({station})",
                                   "zh-Hans": "前{n}站 ({station})", "zh-Hant": "前{n}站 ({station})"}),
    ("{m}분 {s}초 후 ({station})", {"en": "In {m} min {s} s ({station})", "ja": "{m}分{s}秒後 ({station})",
                                  "zh-Hans": "{m}分{s}秒后 ({station})", "zh-Hant": "{m}分{s}秒後 ({station})"}),
    ("{m}분 후 ({station})", {"en": "In {m} min ({station})", "ja": "{m}分後 ({station})",
                            "zh-Hans": "{m}分钟后 ({station})", "zh-Hant": "{m}分鐘後 ({station})"}),
    ("{m}분 {s}초 후", {"en": "In {m} min {s} s", "ja": "{m}分{s}秒後", "zh-Hans": "{m}分{s}秒后", "zh-Hant": "{m}分{s}秒後"}),
    ("{m}분 후", {"en": "In {m} min", "ja": "{m}分後", "zh-Hans": "{m}分钟后", "zh-Hant": "{m}分鐘後"}),
    ("{station} 전역출발", {"en": "Left the stop before {station}", "ja": "{station}の前駅を出発",
                         "zh-Hans": "已从{station}前一站出发", "zh-Hant": "已從{station}前一站出發"}),
    ("{station} 진입", {"en": "Approaching {station}", "ja": "{station}に進入中", "zh-Hans": "正在进入{station}", "zh-Hant": "正在進入{station}"}),
    ("{station} 도착", {"en": "At {station}", "ja": "{station}に到着", "zh-Hans": "已到达{station}", "zh-Hant": "已到達{station}"}),
    ("{station} 출발", {"en": "Left {station}", "ja": "{station}を出発", "zh-Hans": "已从{station}出发", "zh-Hant": "已從{station}出發"}),
    # 행선(heading — trainLineNm)
    ("{to}행 - {via}방면 (급행)", {"en": "Express to {to} via {via}", "ja": "{to}行き - {via}方面 (急行)",
                               "zh-Hans": "开往{to} - 经{via} (快车)", "zh-Hant": "開往{to} - 經{via} (快車)"}),
    ("{to}행 - {via}방면", {"en": "To {to} via {via}", "ja": "{to}行き - {via}方面",
                         "zh-Hans": "开往{to} - 经{via}", "zh-Hant": "開往{to} - 經{via}"}),
    # 버스 도착(buses[].message — 앞의 「[막차] 」 는 쓰는 쪽이 떼고 last 로 본다 · web/bus/layer.mts arrivalParts)
    ("{m}분{s}초후[{n}번째 전]", {"en": "In {m} min {s} s [{n} stops away]", "ja": "{m}分{s}秒後[{n}停留所前]",
                              "zh-Hans": "{m}分{s}秒后[前{n}站]", "zh-Hant": "{m}分{s}秒後[前{n}站]"}),
    ("{m}분후[{n}번째 전]", {"en": "In {m} min [{n} stops away]", "ja": "{m}分後[{n}停留所前]",
                          "zh-Hans": "{m}分钟后[前{n}站]", "zh-Hant": "{m}分鐘後[前{n}站]"}),
]

SLOT = re.compile(r"\{([a-z]+)\}")
SPECIAL = re.compile(r"([.^$*+?()\[\]{}|\\])")


def escape(text: str) -> str:
    """정규식 특수 글자만 \\ 로(re.escape 는 공백 · - 도 감싸 JS u 깃발에서 문법 오류가 난다)."""
    return SPECIAL.sub(r"\\\1", text)


def slots_of(template: str) -> list[str]:
    return SLOT.findall(template)


def to_regex(template: str) -> str:
    """꼴 → 정규식(JS(u 깃발 포함) · Python 같이 읽는 문법만 — 이름 없는 묶음 · 앞뒤 ^$)."""
    out, last = "^", 0
    for found in SLOT.finditer(template):
        name = found.group(1)
        if name not in NUMBER_SLOTS + STATION_SLOTS:
            raise ValueError(f"모르는 칸 {{{name}}} — {template}")
        out += escape(template[last:found.start()]) + (r"(\d+)" if name in NUMBER_SLOTS else "(.+)")
        last = found.end()
    return out + escape(template[last:]) + "$"


def build() -> dict[str, dict[str, Any]]:
    """언어마다 파일 몸통. 같은 글 두 번 · 언어 빠짐 · 번역 꼴과 칸이 다르면 멈춘다."""
    words: dict[str, dict[str, str]] = {}
    for group in WORDS.values():
        for korean, texts in group.items():
            if korean in words:
                raise ValueError(f"같은 글이 두 번: {korean}")
            words[korean] = texts
    files: dict[str, dict[str, Any]] = {}
    for lang in LANGS:
        patterns: list[dict[str, Any]] = []
        for template, texts in PATTERNS:
            slots = slots_of(template)
            if sorted(slots_of(texts[lang])) != sorted(slots):
                raise ValueError(f"{lang} 칸이 다름: {template} → {texts[lang]}")
            patterns.append({"ko": template, "re": to_regex(template), "slots": slots, "text": texts[lang]})
        files[lang] = {"words": {korean: texts[lang] for korean, texts in words.items()},
                       "patterns": patterns, "stationSlots": list(STATION_SLOTS),
                       "stationAliases": {new: ours for ours, new in RENAMED.items()}}
    return files


def station_name(value: str, body: dict[str, Any], stations: dict[str, str]) -> str:
    """역 이름 칸 하나(쓰는 쪽과 같은 차례) — 못 찾으면 그대로."""
    aliases: dict[str, str] = body["stationAliases"]
    for key in (value, aliases.get(value, ""), re.sub(r"\([^()]*\)$", "", value), re.sub(r"역$", "", value)):
        if key and key in stations:
            return stations[key]
    return value


def translate(text: str, body: dict[str, Any], stations: dict[str, str] | None = None) -> str:
    """쓰는 쪽이 할 일과 같은 규칙(시험 · 확인용 — 서버는 부르지 않는다). 맞는 것이 없으면 원문 그대로."""
    trimmed = text.strip()
    words: dict[str, str] = body["words"]
    if trimmed in words:
        return words[trimmed]
    for pattern in body["patterns"]:
        found = re.match(pattern["re"], trimmed)
        if not found:
            continue
        values = dict(zip(pattern["slots"], found.groups()))
        result: str = pattern["text"]
        for name, value in values.items():
            shown = station_name(value, body, stations or {}) if name in body["stationSlots"] else value
            result = result.replace("{" + name + "}", shown)
        return result
    return text


def dump(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, indent=1) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n", 1)[0])
    parser.add_argument("--check", action="store_true", help="바꿀 것이 있으면 1(파일은 그대로)")
    args = parser.parse_args()
    outputs = {WEB / f"{lang}.json": dump(body) for lang, body in build().items()}
    changed = [path for path, text in outputs.items() if not path.exists() or path.read_text(encoding="utf-8") != text]
    print(json.dumps({"words": len(build()["en"]["words"]), "patterns": len(PATTERNS),
                      "changed": [str(path.relative_to(ROOT)) for path in changed]}, ensure_ascii=False))
    if args.check:
        return 1 if changed else 0
    for path in changed:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(outputs[path], encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
