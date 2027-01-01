"""행정안전부 도로명주소 영문주소 검색 API(JUSO_ENG_KEY): 한국어 주소 → 공식 영문 도로명주소. 키는 요청 본문으로만 보낸다.

공식 안내(business.juso.go.kr 「영문주소 검색 API」 화면 · 2026-12-09 확인):
- POST https://business.juso.go.kr/addrlink/addrEngApi.do — confmKey · currentPage · countPerPage · keyword · resultType=json
- 응답 {"results":{"common":{"totalCount","errorCode","errorMessage",…},"juso":[{"roadAddr"(영문 도로명주소),"korAddr",…}] | null}}
  오류도 HTTP 200 이고 errorCode 가 "0" 이 아니다(E0001 키 틀림 · E0014 개발 키 기간 끝 …).
- 검색어에 특수문자 · SQL 예약어가 있으면 IP 가 막힐 수 있다고 적혀 있다 — 한글 · 숫자 · 공백 · 「-」 만 보낸다.
"""
from __future__ import annotations

import http.client
import json
import re
import urllib.parse
import urllib.request
from typing import Any, cast

from server.sources.api_usage import REJECTED, track

URL = "https://business.juso.go.kr/addrlink/addrEngApi.do"
NOT_KEYWORD = re.compile(r"[^가-힣0-9 \-]")


def keyword(address: str) -> str:
    """보내도 되는 검색어(한글 · 숫자 · 공백 · -)만 남긴다. 80글자 넘으면 API 가 받지 않는다(E0010)."""
    return " ".join(NOT_KEYWORD.sub(" ", address).split())[:80]


def english_address(key: str, address: str, timeout: float = 3.0) -> str | None:
    """한국어 주소 → 영문 도로명주소. 한국어 주소가 똑같은 결과가 하나면 그것, 아니면 결과가 한 주소일 때만 —
    결과가 없거나 여러 주소로 갈리면 None(한국어를 그대로 쓰게).
    키가 없으면 RuntimeError, 통신 실패는 OSError(URLError) 그대로 올린다."""
    if not key:
        raise RuntimeError("JUSO_ENG_KEY 가 설정되지 않았어요")
    word = keyword(address)
    if not word:
        return None
    form = urllib.parse.urlencode({"confmKey": key, "currentPage": 1, "countPerPage": 5,
                                   "keyword": word, "resultType": "json"}).encode()
    req = urllib.request.Request(URL, data=form, headers={"Content-Type": "application/x-www-form-urlencoded; charset=UTF-8"})
    with track("juso") as call:
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                body: object = json.load(r)
        except http.client.HTTPException as error:   # 응답이 중간에 끊겨도(IncompleteRead) 통신 실패로 — 받는 쪽은 OSError 만 본다
            raise OSError(f"juso: {type(error).__name__}") from error
        results: object = cast("dict[str, Any]", body).get("results") if isinstance(body, dict) else None
        common: object = cast("dict[str, Any]", results).get("common") if isinstance(results, dict) else None
        if not isinstance(results, dict) or not isinstance(common, dict):
            raise ValueError("juso: unexpected body")
        code: object = cast("dict[str, Any]", common).get("errorCode")
        if str(code) != "0":
            call.fail(REJECTED)
            raise ValueError(f"juso errorCode {code}")   # 사용자에게 안 보이는 글(places 가 받아 한국어 주소로 둔다)
    rows: object = cast("dict[str, Any]", results).get("juso") or []
    found: set[str] = set()
    exact: set[str] = set()
    for row in cast("list[object]", rows) if isinstance(rows, list) else []:
        if not isinstance(row, dict):
            continue
        item = cast("dict[str, Any]", row)
        english = str(item.get("roadAddr") or "").strip()
        if not english:
            continue
        found.add(english)
        if same_address(str(item.get("korAddr") or ""), address):
            exact.add(english)
    if len(exact) == 1:   # 「종로 1」 은 종로 지하129 · 종로 19 … 도 같이 온다(운영 12-09 확인) — 한국어 주소가 똑같은 줄을 쓴다
        return exact.pop()
    return found.pop() if len(found) == 1 else None


def same_sido(full: str, short: str) -> bool:
    """「서울특별시」↔「서울」 · 「충청북도」↔「충북」 처럼 시도 이름의 줄임말까지 같은 것으로 본다."""
    return full == short or (len(short) == 2 and short in (full[:2], full[:1] + full[2:3]))


def same_address(kor: str, address: str) -> bool:
    """juso 의 한국어 도로명주소(시도 전체 이름)와 검색 결과 주소(시도 줄임말일 수 있음)가 같은 주소인지."""
    left, right = kor.split(), address.split()
    return (len(left) == len(right) > 1 and left[1:] == right[1:]
            and (same_sido(left[0], right[0]) or same_sido(right[0], left[0])))
