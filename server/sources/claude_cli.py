"""서버에 로그인된 Claude CLI 에 글 하나를 주고 답 글을 받는다(API 키를 쓰지 않는다 · 2026-12-17 novum-lab 에서 확인).

바깥에서 온 글을 넣는 자리라 도구 · 설정 파일 · MCP 를 모두 끄고 빈 임시 폴더에서 부른다. 글은 명령줄이 아니라 표준 입력으로 준다.
자식에게는 config 가 고른 환경(HOME · PATH · LANG)만 준다 — 서버의 비밀값은 넘어가지 않는다."""
from __future__ import annotations

import json
import os
import signal
import subprocess
import tempfile
from typing import TYPE_CHECKING, Any, cast

if TYPE_CHECKING:   # 타입만
    from collections.abc import Mapping

MAX_OUTPUT = 1_000_000


class ClaudeCliError(Exception):
    """CLI 가 답을 못 줬다. 글에는 까닭의 종류만 든다(답 원문 · 환경은 넣지 않는다)."""


def ask(binary: str, model: str, system: str, text: str, env: Mapping[str, str], timeout: float) -> str:
    """system 지시와 text 를 주고 답 글을 돌려준다. 실패(없음 · 시간 초과 · 오류 답)는 모두 ClaudeCliError.
    CLI 는 글 속 「@경로」 를 그 파일 내용으로 펼친다(--tools "" 로 안 막힘 · 2.1.351 에서 확인) — 「@」 가 든 글은 부르지 않는다."""
    if "@" in text:
        raise ClaudeCliError("글에 @ 가 있음")
    command = [binary, "-p", "--output-format", "json", "--model", model, "--tools", "", "--setting-sources", "",
               "--strict-mcp-config", "--no-session-persistence", "--system-prompt", system]
    with tempfile.TemporaryDirectory(prefix="syung-claude-", ignore_cleanup_errors=True) as work:
        try:
            child = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                     cwd=work, env=dict(env), start_new_session=True)
        except OSError as exc:
            raise ClaudeCliError(f"실행 못 함 {type(exc).__name__}") from None
        try:
            raw, _ = child.communicate(text.encode("utf-8"), timeout=timeout)
        except subprocess.TimeoutExpired:
            raise ClaudeCliError("시간 초과") from None
        finally:
            _stop(child)
    if len(raw) > MAX_OUTPUT:
        raise ClaudeCliError("답이 너무 김")
    try:
        body = json.loads(raw)   # 종료 코드가 1 이어도 까닭은 JSON 에 있다
    except ValueError:
        raise ClaudeCliError(f"JSON 아님(종료 코드 {child.returncode})") from None
    answer = cast("dict[str, Any]", body) if isinstance(body, dict) else {}
    result = answer.get("result")
    if child.returncode != 0 or answer.get("is_error") is not False or not isinstance(result, str):
        raise ClaudeCliError(f"오류 답(종료 코드 {child.returncode} · 상태 {answer.get('api_error_status')})")
    return result


def _stop(child: subprocess.Popen[bytes]) -> None:
    """아직 돌고 있으면 손자 프로세스까지 끈다."""
    if child.poll() is not None:
        return
    try:
        os.killpg(child.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
    child.communicate()
