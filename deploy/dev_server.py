#!/usr/bin/env python3
"""Local development server: the map straight from the repo, live trains from production.

    python3 deploy/dev_server.py            # http://localhost:8080 — 빌드 결과(dist/web · npm run build)
    python3 deploy/dev_server.py 9000       # another port
    npm run dev                             # 고칠 때마다 다시 빌드 + 이 서버(8080)
    web/ 에 .mts(TypeScript)가 있어 원본 web/ 을 그대로는 못 띄운다 — 브라우저는 빌드 결과를 읽는다. --dist 는 옛 이름(같은 뜻)

Serves the built web (dist/web) and the data files at the same paths as the deployed site (npm run dev rebuilds on every
edit — reload). /api/live (and /api/route · /api/place) is forwarded to the production proxy, so no Seoul API
key is needed locally. Set SUBWAY_LIVE_UPSTREAM to use another proxy (e.g. http://127.0.0.1:3113/live).

회원 주소(/api/auth/… · /api/me…)는 서버와 같은 코드(server/routes/members.py)로 여기서 답한다. 회원 DB 는 Postgres —
SYUNG_MEMBER_DATABASE_URL 에 로컬 Postgres 접속 문자열을 줘야 쓸 수 있다(없으면 회원 주소가 503 · 로그인 줄은 그대로 뜬다, psycopg 도 필요).
프로필 사진 폴더는 임시 폴더(SYUNG_MEMBER_DB 로 바꿈 — 그 파일 옆 avatars/). SYUNG_DEV_LOGIN=1 이면 카카오 자리에 가짜 제공자를 넣어 바로 '개발용 사용자'로 로그인된다
(카카오 앱 없이 화면 확인용 — 운영 서버에는 이 제공자가 없다). 아니면 운영처럼 환경 변수의 제공자를 쓴다.
관리 주소(/api/admin/members… · /api/admin/status)도 서버와 같은 코드(server/routes/admin.py)로 답한다. 주인 로그인은 없어서
SYUNG_DEV_LOGIN=1 일 때만 주인으로 치고(아니면 401), /admin/<이름> 은 운영처럼 /admin/<이름>.html 을 준다.
건물 타일(/api/buildings/{z}/{x}/{y}.pbf)도 서버와 같은 코드(server/routes/buildings.py)로 답한다. 파일은 pipeline/build_kr_buildings.py 가
만든 build/kr-buildings.mbtiles(SYUNG_BUILDINGS_MBTILES 로 바꿈) — 없으면 운영처럼 503.
도로 면 타일(/api/roads/{z}/{x}/{y}.pbf)도 같다 — server/routes/roads.py · build/kr-roads.mbtiles(pipeline/build_kr_roads.py · SYUNG_ROADS_MBTILES 로 바꿈).
가게 타일(/api/shops/{z}/{x}/{y}.pbf)도 같다 — server/routes/shops.py · build/kr-shops.mbtiles(pipeline/build_kr_shops.py · SYUNG_SHOPS_MBTILES 로 바꿈).
인도 면 타일(/api/sidewalks/{z}/{x}/{y}.pbf)도 같다 — server/routes/sidewalks.py · build/kr-sidewalks.mbtiles(pipeline/build_kr_sidewalks.py · SYUNG_SIDEWALKS_MBTILES 로 바꿈).
횡단보도 타일(/api/crosswalks/{z}/{x}/{y}.pbf)도 같다 — server/routes/crosswalks.py · build/kr-crosswalks.mbtiles(pipeline/build_kr_crosswalks.py · SYUNG_CROSSWALKS_MBTILES 로 바꿈).
다섯 다 판 주소(<판>/{z}/{x}/{y}.pbf)와 tiles.json 도 서버와 같다(캐시 머리만 내지 않는다).
"""

from __future__ import annotations

import json
import os
import re
import sys
import threading
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))   # server.* (회원 주소)
UPSTREAM = os.environ.get("SUBWAY_LIVE_UPSTREAM", "https://map.syung.novum-lab.com/api/live")
# 길찾기 · 장소 검색(승차권 발권 화면이 부른다)도 운영으로 — 바깥 API 키 없이 로컬에서 시험한다
JOURNEY_UPSTREAM = os.environ.get("SYUNG_JOURNEY_UPSTREAM", "https://map.syung.novum-lab.com/api")
JOURNEY_PATHS = {"/api/route": "/route", "/api/place": "/place", "/api/place/reverse": "/place/reverse", "/api/weather": "/weather", "/api/course": "/course",
                 "/api/course/events": "/course/events", "/api/crowd": "/crowd",
                 "/api/fun-places": "/fun-places", "/api/fun-places/detail": "/fun-places/detail"}
# 보여 줄 웹 폴더: 빌드 결과 dist/web(운영에 올라가는 것과 같은 파일)
WEB = ROOT / "dist" / "web"
# 공유 링크 받는 화면 주소 — server/Caddyfile.example @share_page 와 같은 모양(번호 검사는 화면이 한다)
SHARE_PAGE = re.compile(r"/(share|s)/[^/]*/?")
# 링크 미리보기 언어(?hl=<코드> — 보낸 사람 폰 언어 · Caddyfile.example @share_page map 과 같은 표) → 빌드가 만든 미리보기 판(tools/share_meta.mjs). 없거나 모르는 값은 share.html(한국어)
SHARE_META_PAGES = {code: f"/share-{code}.html" for code in ("en", "ja", "zh-Hans", "zh-Hant")}
# published path → file in the repo
DATA = {
    "/track_shapes.json": ROOT / "data" / "osm-tracks" / "track_shapes.json",
    "/exits.json": ROOT / "data" / "osm-tracks" / "exits.json",
    "/edge_times.json": ROOT / "data" / "ktdb-gtfs-2025" / "edge_times.json",
    "/coaster_buildings.bin": ROOT / "data" / "osm-tracks" / "coaster_buildings.bin",
    "/coaster_towers.json": ROOT / "data" / "osm-tracks" / "coaster_towers.json",
    # bus: the same public URLs as deployment, without copying files.
    "/data/bus/routes.json": ROOT / "data" / "bus" / "routes.json",
    "/data/bus/stops.json": ROOT / "data" / "bus" / "stops.json",
    "/data/bus/manifest.json": ROOT / "data" / "bus" / "manifest.json",
}
# 경기 실시간 버스 노선(pipeline/build_gyeonggi_live_bus.py): 목록 하나 + 노선마다 한 파일
GYEONGGI_ROUTE = re.compile(r"/data/bus/gyeonggi/(index|g\d{9})\.json")


class DevLogin:
    """가짜 제공자: 인가 주소가 곧 콜백. 누구로 로그인해도 같은 '개발용 사용자'."""
    name = "kakao"

    def authorize_url(self, state, redirect_uri):
        return f"{redirect_uri}?code=dev&state={urllib.parse.quote(state)}"

    def identify(self, code, redirect_uri):
        return "dev-1", "개발용 사용자"


_members = None
_services = None


def members(port: int):
    global _members
    if _members is None:
        import tempfile
        from server.config import MemberConfig
        from server.services.members import MemberService
        config = MemberConfig.from_env()
        config.public_url = f"http://localhost:{port}"
        if "SYUNG_MEMBER_DB" not in os.environ:   # 사진 폴더 자리(옛 SQLite 파일은 만들지 않는다)
            config.db_file = Path(tempfile.gettempdir()) / "syung-dev-members.sqlite3"
        dev = os.environ.get("SYUNG_DEV_LOGIN") == "1"
        _members = MemberService(config, providers={"kakao": DevLogin()} if dev else None)
    return _members


def services(port: int):
    """관리 화면용 서비스 묶음(회원 DB 는 위 members 와 같은 것, 지하철 · 버스는 상태 화면을 열 때 만든다 — 바깥 API 는 부르지 않는다)."""
    global _services
    if _services is None:
        from server.services.runtime import Services
        _services = Services(members=members(port))
    return _services


_ride_shares = None
_buildings = None
_roads = None
_shops = None
_sidewalks = None
_crosswalks = None


def buildings():
    """건물 타일 서비스(로컬 build/ 의 MBTiles — 운영 경로 /var/lib/subway-live 가 아니다)."""
    global _buildings
    if _buildings is None:
        from server.services.buildings import BuildingTileService
        from server.store.mbtiles import MBTilesFile
        _buildings = BuildingTileService(MBTilesFile(Path(os.environ.get("SYUNG_BUILDINGS_MBTILES") or ROOT / "build" / "kr-buildings.mbtiles")))
    return _buildings


def roads():
    """도로 면 타일 서비스(로컬 build/ 의 MBTiles — 운영 경로 /var/lib/subway-live 가 아니다)."""
    global _roads
    if _roads is None:
        from server.services.roads import RoadTileService
        from server.store.mbtiles import MBTilesFile
        _roads = RoadTileService(MBTilesFile(Path(os.environ.get("SYUNG_ROADS_MBTILES") or ROOT / "build" / "kr-roads.mbtiles")))
    return _roads


def shops():
    """가게 타일 서비스(로컬 build/ 의 MBTiles — 운영 경로 /var/lib/subway-live 가 아니다)."""
    global _shops
    if _shops is None:
        from server.services.shops import ShopTileService
        from server.store.mbtiles import MBTilesFile
        _shops = ShopTileService(MBTilesFile(Path(os.environ.get("SYUNG_SHOPS_MBTILES") or ROOT / "build" / "kr-shops.mbtiles")))
    return _shops


def sidewalks():
    """인도 면 타일 서비스(로컬 build/ 의 MBTiles — 운영 경로 /var/lib/subway-live 가 아니다)."""
    global _sidewalks
    if _sidewalks is None:
        from server.services.sidewalks import SidewalkTileService
        from server.store.mbtiles import MBTilesFile
        _sidewalks = SidewalkTileService(MBTilesFile(Path(os.environ.get("SYUNG_SIDEWALKS_MBTILES") or ROOT / "build" / "kr-sidewalks.mbtiles")))
    return _sidewalks


def crosswalks():
    """횡단보도 타일 서비스(로컬 build/ 의 MBTiles — 운영 경로 /var/lib/subway-live 가 아니다)."""
    global _crosswalks
    if _crosswalks is None:
        from server.services.crosswalks import CrosswalkTileService
        from server.store.mbtiles import MBTilesFile
        _crosswalks = CrosswalkTileService(MBTilesFile(Path(os.environ.get("SYUNG_CROSSWALKS_MBTILES") or ROOT / "build" / "kr-crosswalks.mbtiles")))
    return _crosswalks


def ride_shares(port: int):
    """위치 공유(회원 DB 는 위 members 와 같은 것). 열차는 따라가지 않고(바깥 API 를 부르지 않는다) 차례만 돈다 — 계획 시각 · 도착 · 3시간."""
    global _ride_shares
    if _ride_shares is None:
        from server.jobs.ride_share import ride_share_loop
        from server.services.ride_share import RideShareService
        member_service = members(port)
        _ride_shares = RideShareService(member_service.store, members_on=lambda: member_service.enabled)
        threading.Thread(target=ride_share_loop, args=(_ride_shares,), daemon=True).start()
    return _ride_shares


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")   # always the file you just edited
        super().end_headers()

    def _member(self, method):
        """회원 주소면 서버와 같은 routes 로 답하고 True."""
        from server.routes import members as member_routes
        if member_routes.member_path(self.path.split("?", 1)[0]) is None:
            return False

        def read_body(limit):
            size = int(self.headers.get("Content-Length") or 0)
            return self.rfile.read(size) if 0 < size <= limit else None
        response = member_routes.handle(members(self.server.server_address[1]), method, self.path, self.headers,
                                        read_body, self.client_address[0])
        self._write(response)
        return True

    def _share(self, method):
        """타고 가기 위치 공유 주소(/api/ride/share…)면 서버와 같은 routes 로 답하고 True. 열차 자료 없이 계획 시각으로만 넘어간다."""
        from server.routes import ride_share as share_routes
        if share_routes.share_path(self.path.split("?", 1)[0]) is None:
            return False

        def read_body(limit):
            size = int(self.headers.get("Content-Length") or 0)
            return self.rfile.read(size) if 0 < size <= limit else None
        port = self.server.server_address[1]
        response = share_routes.handle(lambda: ride_shares(port), lambda: members(port), method, self.path, self.headers,
                                       read_body, self.client_address[0])
        self._write(response)
        return True

    def _write(self, response):
        """server/routes 의 Response 한 개를 보낸다."""
        self.send_response(response.status)
        if response.kind == "redirect":
            self.send_header("Location", response.location)
        for cookie in ((response.cookie,) if response.cookie else ()) + tuple(response.cookies):
            self.send_header("Set-Cookie", cookie)
        if response.kind == "json":
            self.send_header("Content-Type", "application/json; charset=utf-8")
        if response.kind == "image":   # 프로필 사진(서버 routes/http.py _send_image 와 같은 머리말)
            self.send_header("Content-Type", response.content_type)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "default-src 'none'; sandbox")
        if response.kind != "empty":
            self.send_header("Content-Length", str(len(response.body)))
        self.end_headers()
        self.wfile.write(response.body)

    def _admin(self, method):
        """관리 주소면 서버와 같은 routes 로 답하고 True."""
        from server.routes import admin as admin_routes
        from server.routes.debug import LOGIN
        path = self.path.split("?", 1)[0]
        if not path.startswith("/api/admin/") or not admin_routes.is_admin_path(path[len("/api/admin"):]):
            return False
        photo = admin_routes.photo(services(self.server.server_address[1]).admin, path[len("/api/admin"):]) \
            if method == "GET" and os.environ.get("SYUNG_DEV_LOGIN") == "1" and admin_routes.is_photo_path(path[len("/api/admin"):]) else None
        if photo is not None:   # 회원이 올린 사진(관리 화면 상세)
            self.send_response(photo.status)
            self.send_header("Content-Type", photo.content_type or "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(photo.body)))
            self.end_headers()
            self.wfile.write(photo.body)
            return True
        if os.environ.get("SYUNG_DEV_LOGIN") == "1":
            def read_body(limit):
                size = int(self.headers.get("Content-Length") or 0)
                return self.rfile.read(size) if 0 < size <= limit else None
            query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            payload, status = admin_routes.handle(services(self.server.server_address[1]).admin, method,
                                                  path[len("/api/admin"):], query, self.headers, read_body)
        else:
            payload, status = LOGIN
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
        return True

    def do_POST(self):
        if not self._member("POST") and not self._share("POST") and not self._admin("POST"):
            self.send_error(404)

    def do_PUT(self):
        if not self._member("PUT") and not self._share("PUT"):
            self.send_error(404)

    def do_DELETE(self):
        if not self._member("DELETE") and not self._share("DELETE") and not self._admin("DELETE"):
            self.send_error(404)

    def _vector_tile(self, path: str) -> bool:
        """건물 · 도로 면 · 가게 · 인도 면 타일 주소면 서버와 같은 routes 로 답하고 True(헤더는 server/routes/http.py _send_tile 과 같은 뜻)."""
        from server.routes import buildings as building_routes
        from server.routes import roads as road_routes
        from server.routes import shops as shop_routes
        from server.routes import sidewalks as sidewalk_routes
        from server.routes import crosswalks as crosswalk_routes
        accept = self.headers.get("Accept-Encoding") or ""
        if path.startswith(building_routes.PREFIX):
            response = building_routes.tile(SimpleNamespace(buildings=buildings()), path, accept)
        elif path.startswith(road_routes.PREFIX):
            response = road_routes.tile(SimpleNamespace(roads=roads()), path, accept)
        elif path.startswith(shop_routes.PREFIX):
            response = shop_routes.tile(SimpleNamespace(shops=shops()), path, accept)
        elif path.startswith(sidewalk_routes.PREFIX):
            response = sidewalk_routes.tile(SimpleNamespace(sidewalks=sidewalks()), path, accept)
        elif path.startswith(crosswalk_routes.PREFIX):
            response = crosswalk_routes.tile(SimpleNamespace(crosswalks=crosswalks()), path, accept)
        else:
            return False
        self.send_response(response.status)
        if response.kind != "tile":   # 오류 · tiles.json(JSON)
            self.send_header("Content-Type", "application/json; charset=utf-8")
        elif response.status != 204:
            self.send_header("Content-Type", response.content_type)
            if response.encoding:
                self.send_header("Content-Encoding", response.encoding)
        if response.status != 204:
            self.send_header("Content-Length", str(len(response.body)))
        self.end_headers()
        if response.status != 204:
            self.wfile.write(response.body)
        return True

    def do_GET(self):
        if self._member("GET") or self._share("GET") or self._admin("GET"):
            return
        path = self.path.split("?", 1)[0]
        if self._vector_tile(path):
            return
        # 운영 Caddy 처럼 공유 링크 /share/<번호> · /s/<번호> → share.html(받는 화면)
        if SHARE_PAGE.fullmatch(path):
            hl = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query).get("hl", [""])[0]
            self.path = SHARE_META_PAGES.get(hl, "/share.html")
            path = self.path
        # 운영처럼 /admin/members → admin/members.html
        if path.startswith("/admin/") and "." not in path.rsplit("/", 1)[-1] and (WEB / (path[1:] + ".html")).is_file():
            self.path = path + ".html" + self.path[len(path):]
        # bus: local backend, explicit BUS_LIVE_MODE=mock for UI development.
        if path == "/api/bus/live":
            if str(ROOT / "server") not in sys.path:
                sys.path.insert(0, str(ROOT / "server"))
            import bus_live_proxy
            if len(self.path) > 2048:
                payload, status = {"ok": False, "error": "invalid_request"}, 400
            else:
                payload, status = bus_live_proxy.snapshot(urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query))
            body = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if path.endswith("/api/live") or path in JOURNEY_PATHS:
            query = self.path.split("?", 1)[1] if "?" in self.path else ""
            upstream = UPSTREAM if path.endswith("/api/live") else JOURNEY_UPSTREAM + JOURNEY_PATHS[path]
            try:
                req = urllib.request.Request(f"{upstream}?{query}", headers={"User-Agent": "subway-live-map-dev/1.0"})
                with urllib.request.urlopen(req, timeout=30) as r:
                    body, status = r.read(), r.status
            except urllib.error.HTTPError as e:
                body, status = e.read(), e.code
            except Exception as e:  # upstream unreachable
                body, status = f'{{"ok":false,"error":"{type(e).__name__}"}}'.encode(), 502
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if path in DATA or (GYEONGGI_ROUTE.fullmatch(path) and (ROOT / path.lstrip("/")).is_file()):
            data = DATA.get(path, ROOT / path.lstrip("/")).read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream" if path.endswith(".bin") else "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        super().do_GET()

    def guess_type(self, path):
        return "text/javascript" if str(path).endswith(".mjs") else super().guess_type(path)

    def log_message(self, fmt, *args):
        if "/api/live" not in self.path:
            super().log_message(fmt, *args)


if __name__ == "__main__":
    args = sys.argv[1:]
    if "--dist" in args:
        args.remove("--dist")
    if not (WEB / "index.html").is_file():
        sys.exit("dist/web 이 없음 — 먼저 npm ci && npm run build(또는 npm run dev)")
    port = int(args[0]) if args else 8080
    print(f"subway-live-map dev: http://localhost:{port}  ({WEB.relative_to(ROOT)} · live trains via {UPSTREAM})")
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
