"""경기 버스 API(공공데이터포털): 정류소 하나에 곧 오는 버스(15080346 · busarrivalservice/v2) · 노선 하나의 버스 위치(15080648 · buslocationservice/v2).

호출 한 번 = 장부 한 칸은 services 가 미리 잡는다(store/bus_quota.py). 여기는 부르고 봉투를 풀기만 한다.
오류는 고정 코드의 BusError 로만 내보낸다(urllib 예외에는 키가 든 주소가 있을 수 있다).
응답: response.msgHeader.resultCode(0 정상 · 4 결과 없음) · response.msgBody.busArrivalList[](2026-12-28 실제 응답 확인).
위치는 msgBody.busLocationList — 버스가 한 대면 배열이 아니라 객체 하나, 결과 없음(4)이면 msgBody 가 없다. 좌표 · 버스별 측정 시각은
없다(2026-12-29 실제 응답 확인).
포털 관문 오류는 JSON 을 달라고 해도 XML(OpenAPI_ServiceResponse)로 올 수 있다.
"""
from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from typing import TYPE_CHECKING, Any, cast

from server.errors import BusError
from server.sources.seoul_bus import http_error_code

if TYPE_CHECKING:   # 타입만(실행 때 config 를 부르지 않는다)
    from server.config import ArrivalConfig, BusConfig

ARRIVAL_URL = "https://apis.data.go.kr/6410000/busarrivalservice/v2/getBusArrivalListv2"
LOCATION_URL = "https://apis.data.go.kr/6410000/buslocationservice/v2/getBusLocationListv2"


def gateway_error(reason: str) -> BusError:
    return BusError("upstream_auth" if reason in ("20", "30", "31") else "upstream_quota" if reason == "22" else "upstream_error")


def parse_payload(raw: bytes, name: str = "busArrivalList") -> list[dict[str, Any]]:
    if len(raw) > 2_000_000 or b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
        raise BusError("invalid_payload")
    try:
        if not raw.lstrip().startswith(b"{"):
            raise gateway_error(ET.fromstring(raw).findtext(".//returnReasonCode", ""))
        payload: Any = json.loads(raw)
        if "OpenAPI_ServiceResponse" in payload:
            raise gateway_error(str(payload["OpenAPI_ServiceResponse"]["cmmMsgHeader"]["returnReasonCode"]))
        reply = payload["response"]
        code = str(reply["msgHeader"]["resultCode"])
        if code == "4":
            return []
        if code != "0":
            raise BusError("upstream_error")
        body = cast("dict[str, Any]", reply.get("msgBody") or {})
        items: Any = body.get(name) or []
        if isinstance(items, dict):
            items = [items]
        if not isinstance(items, list) or any(not isinstance(item, dict) for item in cast("list[object]", items)):
            raise BusError("invalid_payload")
        return cast("list[dict[str, Any]]", items)   # 위에서 dict 만 든 list 인지 봤다
    except (ET.ParseError, ValueError, TypeError, AttributeError, KeyError):
        raise BusError("invalid_payload") from None


def fetch_arrivals(station_id: str, config: ArrivalConfig) -> list[dict[str, Any]]:
    return fetch_upstream(ARRIVAL_URL, {"stationId": station_id}, "busArrivalList", config)


def fetch_positions(route_id: str, config: BusConfig) -> list[dict[str, Any]]:
    return fetch_upstream(LOCATION_URL, {"routeId": route_id}, "busLocationList", config)


def fetch_upstream(url: str, params: dict[str, str], name: str, config: ArrivalConfig | BusConfig) -> list[dict[str, Any]]:
    # unquote (NOT unquote_plus) supports either portal encoding of the same key.
    query = urllib.parse.urlencode({"serviceKey": urllib.parse.unquote(config.key), **params, "format": "json"})
    request = urllib.request.Request(url + "?" + query, headers={"User-Agent": "syung-bus/1.0"})
    try:
        with urllib.request.urlopen(request, timeout=config.timeout) as response:
            raw = response.read(2_000_001)
    except urllib.error.HTTPError as error:
        raise BusError(http_error_code(error)) from None
    except (OSError, urllib.error.URLError, ValueError):
        raise BusError("upstream_error") from None
    return parse_payload(raw, name)
