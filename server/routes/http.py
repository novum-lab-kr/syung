"""통합 서버(:3113)의 HTTP 처리: 주소 → 담당 route, 응답 쓰기(옛 subway_live_proxy.Handler 와 같은 머리말 · 직렬화).

GET  /live · /health · /api/health · /api/buildings/{z}/{x}/{y}.pbf(건물 벡터 타일 · routes/buildings.py) · /api/roads/{z}/{x}/{y}.pbf(도로 면 벡터 타일 · routes/roads.py) · /api/shops/{z}/{x}/{y}.pbf(가게 벡터 타일 · routes/shops.py) · /api/sidewalks/{z}/{x}/{y}.pbf(인도 면 벡터 타일 · routes/sidewalks.py) · /api/crosswalks/{z}/{x}/{y}.pbf(횡단보도 벡터 타일 · routes/crosswalks.py — 다섯 다 <판>/… · tiles.json 도) · /route · /place · /api/place/reverse · /api/weather · /api/course · /api/course/events · /api/crowd · /auth · /bus/live · /api/bus/live · /admin/debug/recent · /admin/debug/bus-route
POST /login · /logout · /admin/debug/ride · /admin/debug/shot
OPTIONS PUBLIC_GET(앱 지도 웹뷰의 CORS 사전 요청 — 204, CORS 머리는 Caddy)
관리(routes/admin.py): GET /admin/status · /admin/members[/stats|/<번호>|/<번호>/avatar(사진)],
POST /admin/members/<번호>/places|logout|avatar|name|developer, DELETE /admin/members/<번호>
버그 신고(routes/bug_reports.py): POST /api/bug-reports(누구나) · GET /admin/bug-reports[/<번호>] · DELETE /admin/bug-reports/<번호>
회원(/auth/… · /me… — /api 가 붙어도 받는다, routes/members.py): GET · POST · PUT · DELETE
길찾기 Live Activity(앱 · routes/ride_activity.py): PUT /api/ride/activity · DELETE /api/ride/activity/<id>
타고 가기 위치 공유(routes/ride_share.py): GET · POST · PUT · DELETE /api/ride/share · GET /api/ride/share/<번호>(공개)
/admin/… 는 주인 쿠키를 먼저 본다(없으면 401, POST 는 본문을 읽기 전에). Caddy 가 /api/admin/… 의 /api 를 떼고 넘긴다.
그 밖은 기본 HTML 404(옛 그대로). 요청 기록(로그)은 남기지 않는다(쿼리 · 키가 든 주소가 찍히지 않게).
"""
from __future__ import annotations

import json
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import TYPE_CHECKING, Any, cast

from server.routes import admin as admin_routes
from server.routes import bug_reports as bug_routes
from server.routes import buildings as building_routes
from server.routes import bus as bus_routes
from server.routes import course as course_routes
from server.routes import crosswalks as crosswalk_routes
from server.routes import crowd as crowd_routes
from server.routes import debug as debug_routes
from server.routes import fun_places as fun_place_routes
from server.routes import journey as journey_routes
from server.routes import live as live_routes
from server.routes import members as member_routes
from server.routes import weather as weather_routes
from server.routes import owner as owner_routes
from server.routes import ride_activity as ride_routes
from server.routes import ride_share as share_routes
from server.routes import roads as road_routes
from server.routes import shops as shop_routes
from server.routes import sidewalks as sidewalk_routes
from server.routes.errors import api_error
from server.routes.response import Response
from server.services.debug import MAX_SHOT_BYTES
from server.services.i18n import error_body, pick_lang, route_body

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable
    from email.message import Message

    from server.services.runtime import Services

    Query = dict[str, list[str]]   # parse_qs 결과


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 256   # the default 5 made bursts of connections wait for SYN retries (1–2.5 s)


class ResponseCache:
    """/live 의 완성된 응답(상태 + 바이트)을 같은 주소에 seconds 동안 그대로 준다(the map polls every 10–20 s;
    a busy minute is many people asking for the same few line sets). 503 도 담는다(옛 그대로)."""
    def __init__(self, seconds: float):
        self.seconds = seconds
        self._lock = threading.Lock()
        self._responses: dict[str, tuple[float, int, bytes]] = {}

    def get(self, key: str) -> tuple[int, bytes] | None:
        with self._lock:
            hit = self._responses.get(key)
        return (hit[1], hit[2]) if hit and time.time() < hit[0] else None

    def put(self, key: str, status: int, data: bytes) -> None:
        with self._lock:
            if len(self._responses) > 2000:
                self._responses.clear()
            self._responses[key] = (time.time() + self.seconds, status, data)


# GET 주소 → route(services, query) → (body, status). /bus 는 따로(직렬화 · 길이 제한이 다르다).
# 새 주소는 /api/… 로 만들고 오류는 routes/errors.py 의 api_error 모양 하나로(옛 주소의 응답 모양은 바꾸지 않는다)
GET_JSON: dict[str, Callable[[Services, Query], tuple[dict[str, Any], int]]] = {
    "/live": lambda services, query: live_routes.live(services.live, query),
    "/health": lambda services, query: ({"ok": True}, 200),
    # 이상 감지(관제탑이 5분마다): 늘 200, 바깥 API 를 부르지 않는다
    "/api/health": lambda services, query: (services.health.report(), 200),
    "/route": journey_routes.route,
    "/place": journey_routes.place,
    "/api/place/reverse": journey_routes.reverse,   # 좌표 → 주소(지도 길게 눌러 출발 · 도착)
    "/api/weather": weather_routes.weather,   # 메뉴 하늘 그림 날씨(기상청 단기예보)
    "/api/course": course_routes.course,   # 역에서 내려 갈 곳(문화행사 · 상권 · 카카오)
    "/api/course/events": course_routes.events,   # 오늘 하는 문화행사 전체(지도 행사 층)
    "/api/fun-places": fun_place_routes.places,   # 서울 즐길 곳 전체(지도 층 · 나루 자료)
    "/api/fun-places/detail": fun_place_routes.detail,   # 즐길 곳 하나(주소 · 소개)
    "/api/crowd": crowd_routes.crowd,   # 서울 실시간 혼잡도 121곳(영역 모양 · 단계 · 예보)
}

# 로그인 없이 읽는 주소 중 앱 지도 웹뷰(다른 출처)가 부르는 것 — Caddy 가 /api/live · /api/route · /api/place 를 /live · /route · /place 로 바꿔 넘긴다.
# 사전 요청(OPTIONS)에 204 만 답한다(do_OPTIONS). 허용 출처 · CORS 머리는 Caddy 한 곳(server/Caddyfile.example @app_cors)
PUBLIC_GET = ("/live", "/route", "/place", "/api/weather", "/api/course", "/api/course/events", "/api/fun-places", "/api/fun-places/detail", "/api/crowd", "/bus/live", "/api/bus/live")
# 앞부분이 같은 공개 GET(끝에 번호가 붙는 주소 — Caddy 는 "/api/buildings/*" · "/api/roads/*" · "/api/shops/*" · "/api/sidewalks/*" · "/api/crosswalks/*" 로 넘긴다)
PUBLIC_GET_PREFIX = (building_routes.PREFIX, road_routes.PREFIX, shop_routes.PREFIX, sidewalk_routes.PREFIX, crosswalk_routes.PREFIX)

# 관리 주소(주인 쿠키만, 앞의 /admin 을 뗀 이름) — 쿠키를 받아야 해서 GET_JSON 과 따로
ADMIN = "/admin"
ADMIN_GET: dict[str, Callable[[Services, str | None, Query], tuple[dict[str, Any], int]]] = {"/debug/recent": debug_routes.recent, "/debug/bus-route": debug_routes.bus_route}
ADMIN_POST = ("/debug/ride", "/debug/shot")
LOCAL_PROXY_PEERS = ("127.0.0.1", "::1")


def client_address(headers: Message, peer: str) -> str:
    """요청한 쪽 주소(로그인 틀린 횟수 한도의 열쇠). 바로 붙은 상대(peer)가 같은 기계의 프록시(Caddy)일 때만
    X-Forwarded-For 첫 값을 믿는다 — 서버를 127.0.0.1 밖에 열었을 때 바깥에서 헤더를 꾸며 한도를 피하지 못하게.
    (Caddy 는 trusted_proxies 가 없으면 들어온 X-Forwarded-For 를 버리고 자기가 본 주소로 쓴다.)"""
    if peer in LOCAL_PROXY_PEERS:
        forwarded = (headers.get("X-Forwarded-For") or "").split(",")[0].strip()
        if forwarded:
            return forwarded
    return peer


def _body_size(headers: Message) -> int:
    """Content-Length 숫자(없으면 0, 숫자가 아니면 -1) — 부르는 쪽이 0 이하를 막는다."""
    try:
        return int(headers.get("Content-Length") or 0)
    except ValueError:
        return -1


def make_handler(services: Services, response_seconds: float) -> type[BaseHTTPRequestHandler]:
    cache = ResponseCache(response_seconds)

    class Handler(BaseHTTPRequestHandler):
        def _write(self, response: Response) -> None:
            if response.kind == "json":
                return self._send(response.status, response.body)
            if response.kind == "error":
                return self.send_error(response.status)
            if response.kind == "image":
                return self._send_image(response)
            if response.kind == "tile":
                return self._send_tile(response)
            self.send_response(response.status)
            if response.kind == "redirect":
                self.send_header("Location", response.location)
            for cookie in ((response.cookie,) if response.cookie else ()) + tuple(response.cookies):
                self.send_header("Set-Cookie", cookie)
            self.send_header("Cache-Control", "no-store")
            if response.kind == "redirect":
                self.send_header("Content-Length", "0")
            self.end_headers()

        def _send_image(self, response: Response) -> None:
            """프로필 사진: 형식대로 Content-Type, 내용을 짐작해 다른 형식으로 열지 않게(nosniff) · 그 자체로는 아무것도 실행하지 않게(CSP)."""
            self.send_response(response.status)
            self.send_header("Content-Type", response.content_type)
            self.send_header("Cache-Control", response.cache or "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "default-src 'none'; sandbox")
            self.send_header("Content-Length", str(len(response.body)))
            self.end_headers()
            self.wfile.write(response.body)

        def _send_tile(self, response: Response) -> None:
            """건물 벡터 타일: 빈 타일은 204(본문 없음). gzip 으로 담긴 타일은 Content-Encoding 을 붙여 그대로(Caddy 는 다시 줄이지 않는다)."""
            self.send_response(response.status)
            self.send_header("Cache-Control", response.cache or "no-store")
            if response.status == 204:
                return self.end_headers()
            self.send_header("Content-Type", response.content_type)
            if response.encoding:
                self.send_header("Content-Encoding", response.encoding)
            self.send_header("Vary", "Accept-Encoding")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Length", str(len(response.body)))
            self.end_headers()
            self.wfile.write(response.body)

        def _member(self, method: str) -> bool:
            """회원 주소면 답하고 True(routes/members.py)."""
            if member_routes.member_path(self.path.split("?", 1)[0]) is None:
                return False

            def read_body(limit: int) -> bytes | None:
                size = _body_size(self.headers)
                if size <= 0 or size > limit:
                    self.close_connection = True
                    return None
                return self.rfile.read(size)
            address = client_address(self.headers, self.client_address[0])
            # 위에서 회원 주소인 것을 봤다 — 회원 주소면 handle 은 늘 응답을 돌려준다
            # 개발자 회원의 탑승 기록은 디버깅 기록과 같은 곳에(부를 때 꺼낸다 — 회원 주소마다 디버깅 서비스를 만들지 않게)
            record_ride: Callable[[bytes, str], dict[str, Any]] = lambda body, source: services.debug.record_ride(body, source)
            self._write(cast("Response", member_routes.handle(services.members, method, self.path, self.headers, read_body, address,
                                                              record_ride)))
            return True

        def do_OPTIONS(self) -> None:
            """앱 지도 웹뷰의 CORS 사전 요청: 공개 GET 주소만 204(본문 없음). CORS 머리는 Caddy 가 허용 출처에만 붙인다
            (server/Caddyfile.example "앱 지도 웹뷰 CORS" — 여기서도 붙이면 머리가 둘이 된다). 그 밖은 옛 그대로 501."""
            path = self.path.split("?", 1)[0]
            if path not in PUBLIC_GET and not path.startswith(PUBLIC_GET_PREFIX):
                return self.send_error(501)
            self.send_response(204)
            self.send_header("Allow", "GET, HEAD, OPTIONS")
            self.send_header("Content-Length", "0")
            self.end_headers()

        def _ride(self, method: str) -> bool:
            """길찾기 Live Activity 주소면 답하고 True(routes/ride_activity.py)."""
            response = ride_routes.handle(lambda: services.ride_activity, method, self.path, self.headers, self._read_limited,
                                          client_address(self.headers, self.client_address[0]))
            if response is None:
                return False
            self._write(response)
            return True

        def _share(self, method: str) -> bool:
            """타고 가기 위치 공유 주소면 답하고 True(routes/ride_share.py)."""
            response = share_routes.handle(lambda: services.ride_share, lambda: services.members, method, self.path, self.headers,
                                           self._read_limited, client_address(self.headers, self.client_address[0]))
            if response is None:
                return False
            self._write(response)
            return True

        def do_PUT(self) -> None:
            if not self._member("PUT") and not self._ride("PUT") and not self._share("PUT"):
                self.send_error(404)

        def _read_limited(self, limit: int) -> bytes | None:
            """본문(limit 바이트까지). 없거나 너무 크면 읽지 않고 None(연결은 닫는다)."""
            size = _body_size(self.headers)
            if size <= 0 or size > limit:
                self.close_connection = True
                return None
            return self.rfile.read(size)

        def do_DELETE(self) -> None:
            if self._member("DELETE") or self._ride("DELETE") or self._share("DELETE"):
                return
            path = self.path.split("?", 1)[0]
            if not path.startswith(ADMIN + "/"):
                return self.send_error(404)
            if not debug_routes.allowed(services, self.headers.get("Cookie")):   # 본문을 읽기 전에
                self.close_connection = True
                return self._send_json(*debug_routes.LOGIN)
            path = path[len(ADMIN):]
            if bug_routes.is_admin_path(path):
                self.close_connection = True   # 본문은 읽지 않는다
                return self._write(bug_routes.admin(services.bug_reports, "DELETE", path, {}, self.headers))
            if not admin_routes.is_admin_path(path):
                self.close_connection = True
                return self.send_error(404)
            self._send_json(*admin_routes.handle(services.admin, "DELETE", path, {}, self.headers, self._read_limited))

        def do_POST(self) -> None:
            if self._member("POST") or self._share("POST"):
                return
            path = self.path.split("?", 1)[0]
            if bug_routes.report_path(path):   # 버그 신고(누구나 — 머리말 · 한도부터 보고 본문을 읽는다)
                return self._write(bug_routes.submit(lambda: services.bug_reports, lambda: services.members, "POST", self.headers,
                                                     self._read_limited, client_address(self.headers, self.client_address[0])))
            if path == "/logout":
                return self._write(owner_routes.logout())
            if path.startswith(ADMIN + "/"):
                return self._admin_post(path[len(ADMIN):])
            if path != "/login":
                return self.send_error(404)
            # 길이가 없거나 0 이하 · 숫자가 아니면 읽지 않는다(-1 이면 read 가 연결이 닫힐 때까지 묶인다)
            size = _body_size(self.headers)
            if size <= 0:
                self.close_connection = True
                return self._send_json(api_error("too_large", "본문이 없거나 너무 커요"), 413)
            form = self.rfile.read(min(size, 4096))
            address = client_address(self.headers, self.client_address[0])
            self._write(owner_routes.login(services.auth, form, address))

        def _admin_post(self, path: str) -> None:
            # 로그인부터 보고 본문을 읽는다(남이 큰 파일을 보내도 읽지 않는다)
            cookie = self.headers.get("Cookie")
            if not debug_routes.allowed(services, cookie):
                self.close_connection = True
                return self._send_json(*debug_routes.LOGIN)
            if admin_routes.is_admin_path(path):
                return self._send_json(*admin_routes.handle(services.admin, "POST", path, {}, self.headers, self._read_limited))
            if path not in ADMIN_POST:
                self.close_connection = True
                return self.send_error(404)
            limit = debug_routes.RIDE_BYTES if path == "/debug/ride" else MAX_SHOT_BYTES
            size = _body_size(self.headers)
            if size <= 0 or size > limit:
                self.close_connection = True
                return self._send_json(api_error("too_large", "본문이 없거나 너무 커요"), 413)
            body = self.rfile.read(size)
            query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            if path == "/debug/ride":
                return self._send_json(*debug_routes.ride(services, cookie, body))
            self._send_json(*debug_routes.shot(services, cookie, body, self.headers.get("Content-Type", ""), query))

        def _send_json(self, body: dict[str, Any], status: int) -> None:
            self._send(status, json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode())

        def do_GET(self) -> None:
            if self._member("GET") or self._share("GET"):
                return
            path = self.path.split("?", 1)[0]
            if path.startswith(ADMIN + "/"):
                cookie, path = self.headers.get("Cookie"), path[len(ADMIN):]
                if not debug_routes.allowed(services, cookie):
                    return self._send_json(*debug_routes.LOGIN)
                query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
                if admin_routes.is_photo_path(path):   # 관리 서비스는 사진 주소일 때만 꺼낸다(디버그만 쓰는 서버 · 시험)
                    return self._write(cast("Response", admin_routes.photo(services.admin, path)))
                if admin_routes.is_admin_path(path):
                    return self._send_json(*admin_routes.handle(services.admin, "GET", path, query, self.headers, None))
                if bug_routes.is_admin_path(path):
                    return self._write(bug_routes.admin(services.bug_reports, "GET", path, query, self.headers))
                if path not in ADMIN_GET:
                    return self.send_error(404)
                return self._send_json(*ADMIN_GET[path](services, cookie, query))
            if path == "/auth":
                return self._write(owner_routes.auth(services.auth, self.headers.get("Cookie"),
                                                     self.headers.get("X-Forwarded-Uri", owner_routes.HOME)))
            # bus: separate cache/quota; the same process serves both paths.
            if path in ("/bus/live", "/api/bus/live"):
                if len(self.path) > 2048:
                    return self._send(400, b'{"ok":false,"error":"invalid_request"}')
                body, status = bus_routes.snapshot(services, urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query), self.headers.get("User-Agent") or "")
                return self._send(status, json.dumps(body, ensure_ascii=False, allow_nan=False).encode())
            if path.startswith(building_routes.PREFIX):
                return self._write(building_routes.tile(services, path, self.headers.get("Accept-Encoding") or ""))
            if path.startswith(road_routes.PREFIX):
                return self._write(road_routes.tile(services, path, self.headers.get("Accept-Encoding") or ""))
            if path.startswith(shop_routes.PREFIX):
                return self._write(shop_routes.tile(services, path, self.headers.get("Accept-Encoding") or ""))
            if path.startswith(sidewalk_routes.PREFIX):
                return self._write(sidewalk_routes.tile(services, path, self.headers.get("Accept-Encoding") or ""))
            if path.startswith(crosswalk_routes.PREFIX):
                return self._write(crosswalk_routes.tile(services, path, self.headers.get("Accept-Encoding") or ""))
            if path not in GET_JSON:
                self.send_error(404)
                return
            cached = cache.seconds and self.path.startswith("/live")
            if cached and (hit := cache.get(self.path)):
                return self._send(*hit)
            query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            body, status = GET_JSON[path](services, query)
            if path == "/route":   # 걷기 label 을 Accept-Language 언어로(tag 값은 앱이 한국어로 비교하니 그대로)
                body = route_body(body, pick_lang(self.headers.get("Accept-Language")))
            if path == "/place":   # 외국어 화면이면 주소만 공식 영문(services/places.py — 이름 · 모양은 그대로)
                body = services.places.localize(body, pick_lang(self.headers.get("Accept-Language")))
            if path == "/api/place/reverse" and status == 200:   # 외국어 화면이면 주소를 공식 영문으로(같은 규칙)
                body = services.places.localize_address(body, pick_lang(self.headers.get("Accept-Language")))
            data = json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode()
            if cached:
                cache.put(self.path, status, data)
            self._send(status, data)

        def _send(self, status: int, data: bytes) -> None:
            # 오류 글은 Accept-Language 언어로(services/i18n.py — 헤더가 없으면 한국어 그대로 · 캐시에는 한국어 원문)
            data = error_body(data, pick_lang(self.headers.get("Accept-Language")))
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Vary", "Accept-Language")
            self.send_header("Cache-Control", "no-store" if self.path.startswith(("/live", "/auth", "/bus/", "/api/bus/", ADMIN + "/", "/me", "/api/me", "/api/auth/", "/ride/", "/api/ride/", "/api/bug-reports", "/bug-reports")) else "public, max-age=30")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, format: str, *args: object) -> None:
            return

    return Handler
