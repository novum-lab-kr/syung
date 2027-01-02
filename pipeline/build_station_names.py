#!/usr/bin/env python3
"""역 · 노선 외국어 이름(영어 · 일본어 · 중국어 간체 · 번체) 자료를 만든다(계획서 20261209 다국어 · 결정 D2 · D5).

출처: 서울 열린데이터광장 OA-15442 「서울교통공사_노선별 지하철역 정보」(SearchSTNBySubwayLineInfo · 이용허락범위 제한 없음).
  --fetch 로 받아 data/station-names/oa15442.json 에 칸만 추려 둔다(받은 날 · 줄 수 기록). 그 뒤 만들기는 이 파일만 읽는다.
노선 이름은 공공 자료에 없어 LINE_NAMES 표(AI 번역 — D5, 화면 캡처로 확인).
중국어: 공공 자료 칸이 간체 · 번체가 섞여 있어 OpenCC 로 t2s(간체) · s2t(번체) 두 벌을 낸다(사용자 답 12-09 —
  `pip install --group pipeline`, 서버 · 화면은 쓰지 않는다).

낸다(키 = 우리 역 이름 capital-metro.json nodes[].name · 노선 이름 lines 키, 한국어 그대로):
  data/station_names.json              — 서버 정본 {source, stations:{역:{en,ja,zh-Hans,zh-Hant}}, lines:{노선:{…}}}
  web/i18n/names/<언어>.json            — 웹 · 앱 {stations:{역:이름}, lines:{노선:이름}}(언어마다 하나 · 그 언어만 받게)
맞는 줄이 없는 역은 넣지 않는다 — 쓰는 쪽은 없으면 한국어 이름 그대로(계약).
--check: 바꿀 것이 있으면 1 로 끝난다(파일은 그대로).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import date
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
METRO = ROOT / "data" / "ktdb-gtfs-2025" / "capital-metro.json"
RAW = ROOT / "data" / "station-names" / "oa15442.json"
OUT = ROOT / "data" / "station_names.json"
WEB = ROOT / "web" / "i18n" / "names"
LANGS = ("en", "ja", "zh-Hans", "zh-Hant")
FIELDS = ("LINE_NUM", "FR_CODE", "STATION_NM", "STATION_NM_ENG", "STATION_NM_JPN", "STATION_NM_CHN")

FETCH_URL = "https://data.seoul.go.kr/dataList/dataView.do?onepagerow=1000"
FETCH_BODY = {"srvType": "S", "infId": "OA-15442", "serviceKind": "1", "pageNo": "1", "ssUserId": "SAMPLE_VIEW",
              "strWhere": "", "strOrderby": "LINE_NUM ASC"}

# 출처 노선 이름 → 우리 노선 이름(extract_ktdb_capital_metro.py DISPLAY_NAMES 와 같은 이름)
SOURCE_LINES = {f"0{number}호선": f"{number}호선" for number in range(1, 10)} | {
    "수인분당선": "수인분당선", "경의선": "경의중앙선", "인천선": "인천1호선", "인천2호선": "인천2호선", "경춘선": "경춘선",
    "서해선": "서해선", "신분당선": "신분당선", "용인경전철": "에버라인선", "의정부경전철": "의정부선", "공항철도": "공항철도",
    "우이신설경전철": "우이신설선", "경강선": "경강선", "신림선": "신림선", "김포도시철도": "김포골드라인", "GTX-A": "GTX-A"}
# 같은 이름 여러 줄의 번역이 다르면 서울 1~9호선 줄 먼저, 그다음 이 차례
LINE_RANK = list(SOURCE_LINES.values())
# 우리 역 이름(KTDB 2025) → 출처의 바뀐 이름. 웹 web/lib/routing.mts NEW_NAMES 와 같은 목록 — 빠지면 외국어 화면에 새 이름이 한글로 남는다(tests/i18n_data_values.test.mjs)
RENAMED = {"당고개": "불암산", "뚝섬유원지": "자양",
           "초성리": "청산",
           "총신대입구": "이수",
           "화전": "한국항공대",
           "운동장·송담대": "용인중앙시장",
           "서구청": "서해구청"}
# 출처 글 잘못(받은 그대로는 & 가 빠졌다)
FIXES = {"Dongdaemun History  Culture Park": "Dongdaemun History & Culture Park"}
# 출처의 역 이름 잘못(다른 역 이름이 들어 있다 — 2026-12-09 리뷰) — 역 이름 → 언어별 바른 이름(zh 는 번체 · 간체로 바꾸기 전 글)
NAME_FIXES: dict[str, dict[str, str]] = {
    "이천": {"ja": "イチョン"},   # 출처 ja 가 세종대왕릉(セジョンデワンヌン)
    "숭의": {"zh": "崇義"},       # 출처 zh 가 인하대(仁荷大学) — 숭의동 崇義洞
}

# 노선 이름(D5 AI 번역) — 중국어는 간체만 적고 번체는 OpenCC s2t
LINE_NAMES: dict[str, dict[str, str]] = {
    **{f"{number}호선": {"en": f"Line {number}", "ja": f"{number}号線", "zh-Hans": f"{number}号线"} for number in range(1, 10)},
    "GTX-A": {"en": "GTX-A", "ja": "GTX-A", "zh-Hans": "GTX-A"},
    "경강선": {"en": "Gyeonggang Line", "ja": "京江線", "zh-Hans": "京江线"},
    "경의중앙선": {"en": "Gyeongui–Jungang Line", "ja": "京義・中央線", "zh-Hans": "京义中央线"},
    "경춘선": {"en": "Gyeongchun Line", "ja": "京春線", "zh-Hans": "京春线"},
    "공항철도": {"en": "AREX", "ja": "空港鉄道", "zh-Hans": "机场铁路"},
    "김포골드라인": {"en": "Gimpo Goldline", "ja": "金浦ゴールドライン", "zh-Hans": "金浦黄金线"},
    "서해선": {"en": "Seohae Line", "ja": "西海線", "zh-Hans": "西海线"},
    "수인분당선": {"en": "Suin–Bundang Line", "ja": "水仁・盆唐線", "zh-Hans": "水仁盆唐线"},
    "신림선": {"en": "Sillim Line", "ja": "新林線", "zh-Hans": "新林线"},
    "신분당선": {"en": "Shinbundang Line", "ja": "新盆唐線", "zh-Hans": "新盆唐线"},
    "에버라인선": {"en": "Yongin EverLine", "ja": "龍仁エバーライン", "zh-Hans": "龙仁轻轨"},
    "우이신설선": {"en": "Ui–Sinseol Line", "ja": "牛耳新設線", "zh-Hans": "牛耳新设线"},
    "의정부선": {"en": "Uijeongbu LRT", "ja": "議政府軽電鉄", "zh-Hans": "议政府轻轨"},
    "인천1호선": {"en": "Incheon Line 1", "ja": "仁川1号線", "zh-Hans": "仁川1号线"},
    "인천2호선": {"en": "Incheon Line 2", "ja": "仁川2号線", "zh-Hans": "仁川2号线"},
}

KATAKANA = re.compile(r"[゠-ヿ]")
# 번체로 바꿀 때 그대로 둘 글자 — 땅이름 한자로는 이미 번체인데 OpenCC 가 뜻을 잘못 골라 바꾼다
# (청량리 清涼裏 · 구산 九穀 · 두산 鬥山 같은 꼴, 2026-12-09 바뀐 글자 전부 눈으로 봄)
KEEP_HANT = "里斗朴谷余游杯"


def key(name: str) -> str:
    """맞추기 열쇠: 괄호 뗌 · 「·」「･」「.」 같게 · 빈칸 뗌."""
    return re.sub(r"\s+", "", re.sub(r"[·･・]", ".", re.sub(r"\(.*?\)", "", name)))


def clean(text: str) -> str:
    text = unicodedata.normalize("NFC", text).replace("\xa0", " ").replace("`", "'").strip()
    return re.sub(r"\s+", " ", FIXES.get(text, text))


def fetch() -> list[dict[str, str]]:
    """포털 미리보기 표(키 없음 · 한 번에 1000줄). 응답은 따옴표 없는 키 · 끝 쉼표가 있는 JS 객체 꼴."""
    body = urllib.parse.urlencode(FETCH_BODY).encode()
    request = urllib.request.Request(FETCH_URL, data=body, headers={"User-Agent": "syung-pipeline"})
    with urllib.request.urlopen(request, timeout=60) as response:   # noqa: S310 — 고정 주소
        text = response.read().decode("utf-8").strip()
    text = re.sub(r",\s*([\]}])", r"\1", re.sub(r"([{,]\s*)([A-Za-z_]+)\s*:", r'\1"\2":', text))
    rows = json.loads(text)["list"]
    return [{field: str(row.get(field) or "") for field in FIELDS} for row in rows]


def rank(row: dict[str, str]) -> int:
    line = SOURCE_LINES.get(row["LINE_NUM"])
    return LINE_RANK.index(line) if line in LINE_RANK else len(LINE_RANK)


def pick(rows: list[dict[str, str]], lines: list[str]) -> dict[str, str]:
    """한 역의 이름 넷. 그 역 노선의 줄을 먼저(없으면 모든 줄), 노선 차례대로 · 일본어는 가타카나가 있는 줄을 먼저."""
    mine = [row for row in rows if SOURCE_LINES.get(row["LINE_NUM"]) in lines] or rows
    mine = sorted(mine, key=rank)
    first = mine[0]
    japanese = next((row for row in mine if KATAKANA.search(row["STATION_NM_JPN"])), first)
    return {"en": clean(first["STATION_NM_ENG"]), "ja": clean(japanese["STATION_NM_JPN"]), "zh": clean(first["STATION_NM_CHN"])}


def build(metro: dict[str, Any], raw: dict[str, Any], convert: Any) -> dict[str, Any]:
    """convert(글, "t2s"|"s2t") — OpenCC 를 밖에서 넘긴다(시험은 가짜)."""
    by_key: dict[str, list[dict[str, str]]] = defaultdict(list)
    for row in raw["rows"]:
        by_key[key(row["STATION_NM"])].append(row)
    stations: dict[str, dict[str, str]] = {}
    missing: list[str] = []
    for node in metro["nodes"]:
        name = node["name"]
        if name in stations:
            continue
        rows = by_key.get(key(RENAMED.get(name, name)))
        if not rows:
            missing.append(name)
            continue
        names = pick(rows, node["lines"])
        if not all(names.values()):
            missing.append(name)
            continue
        names = {**names, **NAME_FIXES.get(name, {})}
        stations[name] = {"en": names["en"], "ja": names["ja"],
                          "zh-Hans": convert(names["zh"], "t2s"), "zh-Hant": convert(names["zh"], "s2t")}
    lines = {line: {**names, "zh-Hant": convert(names["zh-Hans"], "s2t")} for line, names in LINE_NAMES.items()}
    unknown = sorted(set(metro["lines"]) - set(lines))
    if unknown:
        raise SystemExit(f"LINE_NAMES 에 없는 노선: {unknown}")
    return {"source": {"name": "서울교통공사_노선별 지하철역 정보(서울 열린데이터광장 OA-15442)", "license": "이용허락범위 제한 없음",
                       "fetched": raw["fetched"], "lines": "LINE_NAMES(AI 번역 · D5)"},
            "stations": dict(sorted(stations.items())), "lines": lines, "missing": sorted(missing)}


def web_files(data: dict[str, Any]) -> dict[str, dict[str, dict[str, str]]]:
    return {lang: {"stations": {name: names[lang] for name, names in data["stations"].items()},
                   "lines": {line: names[lang] for line, names in data["lines"].items()}} for lang in LANGS}


def dump(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, indent=1) + "\n"


def opencc() -> Any:
    try:
        from opencc import OpenCC   # pyproject [dependency-groups] pipeline
    except ImportError:
        raise SystemExit("opencc 가 없어요 — pip install --group pipeline") from None
    converters = {mode: OpenCC(mode) for mode in ("t2s", "s2t")}

    def convert(text: str, mode: str) -> str:
        if mode != "s2t":
            return converters[mode].convert(text)
        return "".join(part if part in KEEP_HANT else converters[mode].convert(part) for part in re.split(f"([{KEEP_HANT}])", text))
    return convert


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--fetch", action="store_true", help="출처를 다시 받아 data/station-names/oa15442.json 을 바꾼다")
    parser.add_argument("--check", action="store_true", help="바꿀 것이 있으면 1(파일은 그대로)")
    args = parser.parse_args()
    if args.fetch:
        rows = fetch()
        RAW.parent.mkdir(parents=True, exist_ok=True)
        RAW.write_text(dump({"fetched": date.today().isoformat(), "count": len(rows), "rows": rows}), encoding="utf-8")
    metro = json.loads(METRO.read_text(encoding="utf-8"))
    data = build(metro, json.loads(RAW.read_text(encoding="utf-8")), opencc())
    outputs = {OUT: dump(data)} | {WEB / f"{lang}.json": dump(body) for lang, body in web_files(data).items()}
    changed = [path for path, text in outputs.items() if not path.exists() or path.read_text(encoding="utf-8") != text]
    summary = {"stations": len(data["stations"]), "missing": data["missing"], "lines": len(data["lines"]),
               "changed": [str(path.relative_to(ROOT)) for path in changed]}
    print(json.dumps(summary, ensure_ascii=False))
    if args.check:
        return 1 if changed else 0
    for path in changed:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(outputs[path], encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
