"""/bus/live · /api/bus/live: 입력 검사와 상태 코드. 응답 본문(schemaVersion 1)은 버스 서비스가 만든다.

GET /api/bus/live?routes=<standard IDs>&focus=<one of those IDs>&follow=<one of those IDs>
  routes 는 한 지역 것만: 숫자 9자리 = 서울, g + 숫자 9자리 = 경기(services/region_bus.py). 섞으면 400 — 장부 · 상태가 지역마다 따로다
  focus: 먼저 받을 노선. follow: 지도에서 버스를 눌러 따라 보는 노선 하나 — 약 10초마다 새로 받고 routes[id].refreshSeconds 를 더 준다
GET /api/bus/live?stop=<arsId>   정류장 도착 정보: 같은 주소라 Caddy 설정을 바꾸지 않는다.
GET …&check=1   배포 뒤 확인처럼 새 자료가 꼭 필요할 때만: 하루 48번짜리 확인 몫으로 부른다(store/bus_quota.py CHECK)
  측정 · 점검 프로그램(PROGRAMS)은 check=1 이 없으면 받아 둔 자료만 받는다 — 응답 모양은 같다
/api/ 아래지만 이미 화면이 읽는 옛 주소라 새 오류 모양({"error":{…}})을 쓰지 않는다.
"""
from __future__ import annotations

import json
import re
import urllib.parse
from http.server import BaseHTTPRequestHandler
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:   # 타입만
    from server.services.bus import BusArrivalService, BusLiveService, Caller
    from server.services.runtime import Services

MAX_ROUTES = 8
# 하루 호출을 쓰지 않을 자동 프로그램의 User-Agent. 적힌 것만 막는다 — 없거나 모르는 값은 사람으로 본다(앱 웹뷰 · 새 브라우저가 막히지 않게)
PROGRAMS = re.compile(r"^(?:syung-(?:[\w-]*-)?(?:measure|check)|node|node-fetch|undici|curl|python[\w-]*)(?![\w-])|\bHeadlessChrome/", re.IGNORECASE)


def caller(user_agent: str, query: dict[str, list[str]]) -> Caller:
    """이 요청이 어느 몫을 쓰나. check=1 은 누가 보내든 확인 몫이다(사람 몫을 쓰지 않는다)."""
    if query.get("check") == ["1"]:
        return "check"
    return "program" if PROGRAMS.search(user_agent) else "person"


def invalid(message: str) -> dict[str, Any]:
    return {"schemaVersion": 1, "ok": False, "error": "invalid_request", "message": message}


def parse_routes(query: dict[str, list[str]], known: dict[str, Any]) -> tuple[list[str], str, str]:
    ids = list(dict.fromkeys(value.strip() for entry in query.get("routes", [])
                             for value in entry.split(",") if value.strip()))
    focus_values = query.get("focus", [])
    focus = focus_values[0].strip() if focus_values else ""
    follow_values = query.get("follow", [])
    follow = follow_values[0].strip() if follow_values else ""
    if (len(ids) > MAX_ROUTES or len(focus_values) > 1 or len(follow_values) > 1
            or any(not re.fullmatch(r"g?\d{9}", rid) or rid not in known for rid in ids)
            or (focus and focus not in ids) or (follow and follow not in ids)):
        raise ValueError("routes must contain at most 8 known route IDs; focus and follow must be one of them")
    return ids, focus, follow


def positions(service: BusLiveService, query: dict[str, list[str]], user_agent: str = "") -> tuple[dict[str, Any], int]:
    """노선별 버스 위치(BusLiveService)."""
    now = service.clock()   # 기준 시각은 검사 전에(옛 순서 그대로)
    if service.data_error:
        return service.catalog_error(now), 503
    try:
        ids, focus, follow = parse_routes(query, service.routes)
    except ValueError as error:
        return invalid(str(error)), 400
    return service.snapshot(ids, focus, now, follow, caller(user_agent, query)), 200


def arrivals(service: BusArrivalService, query: dict[str, list[str]], user_agent: str = "") -> tuple[dict[str, Any], int]:
    """정류장 하나의 도착 정보(BusArrivalService)."""
    now = service.clock()   # 기준 시각은 정류장 목록을 다시 읽기 전에(옛 순서 그대로)
    service.refresh_stops()
    if service.data_error:
        return service.catalog_error(now), 503
    values = query.get("stop", [])
    stop = values[0].strip() if len(values) == 1 else ""
    if not re.fullmatch(r"\d{5}", stop) or stop not in service.stops or query.get("routes"):
        return invalid("stop must be one known 5-digit stop number"), 400
    return service.snapshot(stop, now, fresh=query.get("fresh", [""])[0] == "1", caller=caller(user_agent, query)), 200


def snapshot(services: Services, query: dict[str, list[str]], user_agent: str = "") -> tuple[dict[str, Any], int]:
    """stop= 이 있으면(값이 비어도) 정류장 도착 정보, 아니면 버스 위치. (body, status)."""
    if "stop" in query:
        return arrivals(services.arrivals, query, user_agent)
    gyeonggi = any(value.strip().startswith("g") for entry in query.get("routes", []) for value in entry.split(","))
    return positions(services.gyeonggi_bus if gyeonggi else services.bus, query, user_agent)


def make_handler(services: Services) -> type[BaseHTTPRequestHandler]:
    """버스만 따로 띄울 때(python3 server/bus_live_proxy.py)의 HTTP 처리. 통합 서버와 응답 모양이 조금 다르다(그대로 둔다)."""
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            parsed = urllib.parse.urlsplit(self.path)
            body: dict[str, Any]
            if len(self.path) > 2048:
                body, status = {"ok": False, "error": "invalid_request"}, 400
            elif parsed.path in ("/api/bus/live", "/bus/live", "/live"):
                body, status = snapshot(services, urllib.parse.parse_qs(parsed.query), self.headers.get("User-Agent") or "")
            elif parsed.path in ("/health", "/api/bus/health"):
                bus = services.bus
                body, status = {"ok": not bus.data_error, "mode": bus.mode, "routeCount": len(bus.routes)}, 200
            else:
                body, status = {"ok": False, "error": "not_found"}, 404
            raw = json.dumps(body, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def log_message(self, format: str, *args: object) -> None:
            pass  # Never log request queries or key-bearing upstream errors.

    return Handler
