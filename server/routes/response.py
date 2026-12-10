"""routes 함수가 돌려주는 응답 한 개. 실제로 쓰는 일(헤더 · 직렬화)은 routes/http.py 의 Handler 가 한다."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass
class Response:
    """kind: json(본문 바이트) · redirect(Location, 선택 Set-Cookie, 본문 없음) · empty(204, 길이 머리말 없음) · error(기본 HTML 오류)
    · image(본문 바이트, Content-Type 은 content_type · Cache-Control 은 cache — 프로필 사진)
    · tile(본문 바이트 · 비면 204 본문 없음, Content-Type · Cache-Control 은 image 와 같고 encoding 이 있으면 Content-Encoding — 건물 벡터 타일).
    cookies: cookie 뒤에 더 보낼 Set-Cookie(회원 로그인 콜백이 세션을 주며 state 를 지울 때)."""
    status: int
    kind: str = "json"
    body: bytes = b""
    location: str = ""
    cookie: str | None = None
    cookies: tuple[str, ...] = ()
    content_type: str = ""
    cache: str = ""
    encoding: str = ""
