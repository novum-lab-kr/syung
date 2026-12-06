"""카카오 로컬 검색(KAKAO_REST_KEY): 검색어 → 장소 좌표. 키는 헤더로만 보낸다."""
from __future__ import annotations

import json
import urllib.parse
import urllib.request
from typing import Any


def search_places(key: str, query: str, near: tuple[float, float] | None = None) -> list[dict[str, Any]]:
    """Kakao keyword search, then address search: [{name, address, lat, lng, kind}].
    kind 는 결과를 받은 검색 주소로 가른다 — keyword.json(키워드로 장소 검색)이면 "place", address.json(주소 검색)이면 "address"
    (위치 공유가 출발 이름을 장소일 때만 싣는다 — 주소는 집 주소일 수 있다)."""
    if not key:
        raise RuntimeError("KAKAO_REST_KEY 가 설정되지 않았어요")
    out: list[dict[str, Any]] = []
    for kind in ("keyword", "address"):
        params: dict[str, str | float] = {"query": query, "size": 8}
        if near and kind == "keyword":
            params.update(y=near[0], x=near[1], sort="accuracy")
        req = urllib.request.Request(f"https://dapi.kakao.com/v2/local/search/{kind}.json?{urllib.parse.urlencode(params)}",
                                     headers={"Authorization": f"KakaoAK {key}"})
        with urllib.request.urlopen(req, timeout=8) as r:
            docs: list[dict[str, Any]] = json.load(r).get("documents") or []
        for d in docs:
            out.append({"name": d.get("place_name") or d.get("address_name"),
                        "address": d.get("road_address_name") or d.get("address_name") or "",
                        "lat": float(d["y"]), "lng": float(d["x"]), "kind": "place" if kind == "keyword" else "address"})
        if out:
            break
    return out


def category_places(key: str, code: str, lat: float, lng: float, radius: int) -> list[dict[str, Any]]:
    """카카오 카테고리 검색(/v2/local/search/category.json — 공식 문서 2026-11-29 확인): 한 쪽 15곳까지 원문 documents 그대로
    (place_name · category_name · category_group_code · x · y · place_url · distance …). code 는 CE7 카페 · FD6 음식점 · AT4 관광명소 · CT1 문화시설 등."""
    if not key:
        raise RuntimeError("KAKAO_REST_KEY 가 설정되지 않았어요")
    params: dict[str, str | float | int] = {"category_group_code": code, "x": lng, "y": lat, "radius": radius, "size": 15}
    req = urllib.request.Request(f"https://dapi.kakao.com/v2/local/search/category.json?{urllib.parse.urlencode(params)}",
                                 headers={"Authorization": f"KakaoAK {key}"})
    with urllib.request.urlopen(req, timeout=8) as r:
        return list(json.load(r).get("documents") or [])
