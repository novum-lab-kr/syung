#!/usr/bin/env python3
"""서울시 도보 네트워크(열린데이터광장 OA-21208 · Open API TbTraficWlkNet · WGS84) 링크 · 노드 전체 → gzip JSON 줄.

걷기 우회 점검(pipeline/walk_detour_check.py)이 찾은 끊김 가운데 서울 안 것을 「OSM 에선 끊겼는데 서울 자료로는 이어진」
짧은 링크로 확인하는 근거 자료다(2026-12-02 · 계획서 plans/task/20261202-syung-be-버그-조사-아차산-입구까지-걷기-길-…md 「4 조사 결과」).
출처 표시: 「서울특별시 도보 네트워크 공간정보」. 내용 기준 2020년(이후 바뀐 길은 반영 안 됐을 수 있다).

키는 SEOUL_OPENAPI_KEY(server/config.py CourseConfig — 운영 서버에만 있다). 키 · 요청 주소는 찍지 않는다:
  python3 pipeline/fetch_seoul_walk_net.py --out /tmp/seoul-walk-net.jsonl.gz
한 번에 1000건씩 약 500번 묻는다. 줄마다 API 한 행 그대로(쓰는 칸만): NODE_TYPE · LNKG_ID · LNKG_WKT · BGNG_LNKG_ID · END_LNKG_ID ·
LNKG_LEN · LNKG_TYPE_CD · NODE_ID · NODE_WKT · NODE_TYPE_CD · SGG_NM · CRSWK · SBWY_NTW · BRG · TNL · OVRP · PARK · BLDG.
"""
from __future__ import annotations

import argparse
import gzip
import json
import sys
import time
import urllib.request
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from server.config import CourseConfig  # noqa: E402 — 레포 뿌리를 경로에 넣은 뒤

PAGE = 1000
KEEP = ("NODE_TYPE", "LNKG_ID", "LNKG_WKT", "BGNG_LNKG_ID", "END_LNKG_ID", "LNKG_LEN", "LNKG_TYPE_CD", "NODE_ID", "NODE_WKT",
        "NODE_TYPE_CD", "SGG_NM", "CRSWK", "SBWY_NTW", "BRG", "TNL", "OVRP", "PARK", "BLDG")


def page(key: str, start: int) -> dict[str, Any]:
    """start 부터 PAGE 건 — 실패하면 세 번까지 다시(오류 글에는 키가 든 주소를 넣지 않는다)."""
    url = f"http://openapi.seoul.go.kr:8088/{key}/json/TbTraficWlkNet/{start}/{start + PAGE - 1}/"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=60) as resp:
                body: dict[str, Any] = json.load(resp)["TbTraficWlkNet"]
                return body
        except (OSError, ValueError, KeyError) as err:
            if attempt == 2:
                raise RuntimeError(f"{start} 부터 받기 실패: {type(err).__name__}") from None
            time.sleep(3)
    raise RuntimeError("닿지 않음")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--out", required=True, help="결과 파일(.jsonl.gz)")
    args = parser.parse_args()
    key = CourseConfig.from_env().seoul_key
    if not key:
        print("SEOUL_OPENAPI_KEY 가 없다 — 운영 서버(키가 있는 곳)에서 돌린다", file=sys.stderr)
        return 1
    first = page(key, 1)
    total = int(first["list_total_count"])
    written = 0
    with gzip.open(args.out, "wt", encoding="utf-8") as out:
        rows: list[dict[str, Any]] = first["row"]
        start = 1
        while True:
            for row in rows:
                out.write(json.dumps({name: row.get(name) for name in KEEP}, ensure_ascii=False) + "\n")
            written += len(rows)
            start += PAGE
            if start > total:
                break
            rows = page(key, start)["row"]
    print(f"{written}/{total} 건 → {args.out}")
    return 0 if written == total else 1


if __name__ == "__main__":
    sys.exit(main())
