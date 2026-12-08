"""공유 링크 받는 화면 주소 — server/Caddyfile.example @share_page 와 deploy/dev_server.py SHARE_PAGE 가 같은 주소를 share.html 로 보내는지.

이 맥 · CI 에는 caddy 가 없어 예시 파일의 path_regexp 를 Python re 로 읽어 따진다(Caddy 는 Go RE2 — 이 식은 두 쪽 뜻이 같다).
운영 반영 뒤에는 실제 Caddy 에 curl 로 확인한다(계획서 plans/task/20261208-syung-fe-위치-공유-받는-화면을-…).
"""
from __future__ import annotations

import importlib.util
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
CADDYFILE = ROOT / "server" / "Caddyfile.example"
SHARE_ID = "AbCdEfGhIjKlMnOpQrSt_-"   # 서버 secrets.token_urlsafe(16) 모양(22자)

# share.html 로 가야 하는 주소: 새 /share/ · 옛 /s/, 잘린 번호 · 빈 번호 · 끝 / 도(화면이 「끝난 화면」을 보여 준다 — d2 A)
SHARE_PATHS = [f"/share/{SHARE_ID}", f"/s/{SHARE_ID}", f"/share/{SHARE_ID}/", f"/s/{SHARE_ID}/",
               "/share/short", "/s/short", "/share/", "/s/"]
# 다른 담당에 가야 하는 주소
OTHER_PATHS = ["/", "/share.html", "/share", "/s", f"/share/{SHARE_ID}/x", f"/s/{SHARE_ID}/x", "/shared/x",
               "/api/ride/share/" + SHARE_ID, "/brand/s/x", "/share-og.gif"]


def caddy_share_regexp() -> re.Pattern[str]:
    """map. 블록의 @share_page path_regexp 식."""
    found = re.findall(r"^\s*@share_page\s+path_regexp\s+(\S+)\s*$", CADDYFILE.read_text(encoding="utf-8"), re.M)
    if len(found) != 1:
        raise AssertionError(f"@share_page path_regexp 줄이 하나여야 한다: {found}")
    return re.compile(found[0])


def dev_share_page() -> re.Pattern[str]:
    spec = importlib.util.spec_from_file_location("dev_server_for_test", ROOT / "deploy" / "dev_server.py")
    if spec is None or spec.loader is None:
        raise AssertionError("deploy/dev_server.py 를 못 읽음")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.SHARE_PAGE


class SharePageRouteTest(unittest.TestCase):
    def test_caddy_sends_share_paths_to_share_html(self) -> None:
        pattern = caddy_share_regexp()
        for path in SHARE_PATHS:
            self.assertIsNotNone(pattern.search(path), path)
        for path in OTHER_PATHS:
            self.assertIsNone(pattern.search(path), path)

    def test_dev_server_matches_caddy(self) -> None:
        pattern = dev_share_page()
        for path in SHARE_PATHS:
            self.assertIsNotNone(pattern.fullmatch(path), path)
        for path in OTHER_PATHS:
            self.assertIsNone(pattern.fullmatch(path), path)

    def test_caddy_share_headers_stay(self) -> None:
        """받는 화면 머리: 저장 안 함 · 형식 추측 금지 · 주소(번호)를 다른 곳에 안 넘김(보안 검토 2026-12-08)."""
        text = CADDYFILE.read_text(encoding="utf-8")
        block = re.search(r"handle @share_page \{(.*?)\n\t\}", text, re.S)
        self.assertIsNotNone(block)
        body = block.group(1) if block else ""
        for line in ('rewrite * /share.html', 'header Cache-Control "no-store"',
                     'header X-Content-Type-Options "nosniff"', 'header Referrer-Policy "no-referrer"'):
            self.assertIn(line, body)


if __name__ == "__main__":
    unittest.main()
