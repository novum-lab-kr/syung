"""걷는 길의 좌 · 우회전 목록(걷기 구간의 turns 칸 — 2026-12-18). OSRM 이 알려 준 회전 자리와 길 이름에, 방향은 그려지는 길 좌표로 다시 정한다.

OSRM 의 회전을 그대로 쓰지 않는 까닭: 넓은 사거리를 건너며 10m 남짓 꺾었다 되꺾는 것(강남 14.6 · 11.1 m, 홍대 12.6 m)도 회전 둘로 온다.
가까이 붙은 회전은 하나로 묶고(_grouped), 들어온 쪽과 나간 쪽이 같으면 곧장 가는 것이라 뺀다. 되돌아가기도 이름표가 아니라 좌표가 정말 돌아갈 때만 남는다."""
from __future__ import annotations

import math
from typing import Any

JOG_M = 20.0      # 이보다 가까이 붙은 회전은 하나로 묶는다(세 시험 길: 잔꺾임 11 ~ 15 m, 진짜 회전 사이는 41 m 부터)
LOOK_M = 15.0     # 들어온 · 나간 방향은 이 거리만큼 떨어진 길 위 점으로 잰다(모퉁이의 짧은 마디에 흔들리지 않게)
STRAIGHT = 30.0   # 이보다 덜 꺾이면 곧장
SLIGHT = 55.0     # 이보다 덜 꺾이면 비스듬히
UTURN = 150.0     # 이보다 더 꺾이면 되돌아가기

Turn = dict[str, Any]
Mark = tuple[int, str, str]   # 회전 자리: 좌표 번호 · 걷던 길 이름 · 들어서는 길 이름


def _metres(p: list[float], q: list[float]) -> float:
    return math.hypot((q[0] - p[0]) * math.cos(math.radians(p[1])), q[1] - p[1]) * 111320


def path_metres(path: list[list[float]]) -> float:
    """길(path)을 따라간 길이 — 걷기 구간의 metres 와 회전 metres 가 같은 자로 재게 한다."""
    return sum(_metres(p, q) for p, q in zip(path, path[1:]))


def _bearing(p: list[float], q: list[float]) -> float:
    return math.degrees(math.atan2((q[0] - p[0]) * math.cos(math.radians(p[1])), q[1] - p[1]))


def _look(path: list[list[float]], at: int, stop: int) -> list[float]:
    """path[at] 에서 stop 쪽으로 길을 따라 LOOK_M 간 자리(그 전에 끝나면 stop)."""
    step, left = (1 if stop > at else -1), LOOK_M
    for i in range(at, stop, step):
        p, q = path[i], path[i + step]
        length = _metres(p, q)
        if length >= left:
            part = left / length
            return [p[0] + (q[0] - p[0]) * part, p[1] + (q[1] - p[1]) * part]
        left -= length
    return path[stop]


def _direction(angle: float) -> str | None:
    """꺾인 각(오른쪽이 +, -180 ~ 180) → 방향 값. 곧장이면 None."""
    size = abs(angle)
    if size < STRAIGHT:
        return None
    if size > UTURN:
        return "uturn"
    side = "right" if angle > 0 else "left"
    return f"slight_{side}" if size < SLIGHT else side


def step_marks(route: dict[str, Any]) -> list[Mark]:
    """OSRM 경로(steps=true)의 회전 자리: [(전체 좌표의 번호, 걷던 길 이름, 들어서는 길 이름)] — 출발 · 도착은 뺀다."""
    marks: list[Mark] = []
    at, came = 0, ""
    for step in route["legs"][0]["steps"]:   # 두 점 사이 길이라 leg 는 하나 · 이웃한 단계는 끝 점을 같이 쓴다
        name = str(step.get("name") or "")
        if step["maneuver"]["type"] not in ("depart", "arrive"):
            marks.append((at, came, name))
        came = name
        at += len(step["geometry"]["coordinates"]) - 1
    return marks


def _grouped(marks: list[Mark], along: list[float]) -> list[list[Mark]]:
    """가까운 회전 자리끼리 묶는다 — 사이가 가장 좁은 것부터, 묶음 하나가 JOG_M 을 넘지 않게(이어 묶이며 진짜 회전까지 삼키지 않는다)."""
    groups = [[mark] for mark in marks]
    while len(groups) > 1:
        span, i = min((along[groups[i + 1][-1][0]] - along[groups[i][0][0]], i) for i in range(len(groups) - 1))
        if span >= JOG_M:
            break
        groups[i:i + 2] = [groups[i] + groups[i + 1]]
    return groups


def _directions(path: list[list[float]], road: list[int], groups: list[list[Mark]]) -> list[str | None]:
    """묶음마다 들어온 쪽 → 나간 쪽의 방향 값(곧장이면 None). 이웃 묶음을 넘어 재지 않는다."""
    ends, starts = [road[0], *(group[-1][0] for group in groups)], [*(group[0][0] for group in groups), road[1]]   # 앞 묶음의 끝 · 뒤 묶음의 처음
    out: list[str | None] = []
    for i, group in enumerate(groups):
        first, last = group[0][0], group[-1][0]
        came = _bearing(_look(path, first, ends[i]), path[first])
        goes = _bearing(path[last], _look(path, last, starts[i + 1]))
        out.append(_direction((goes - came + 180) % 360 - 180))
    return out


def _too_close(groups: list[list[Mark]], dirs: list[str | None], along: list[float]) -> tuple[int, int] | None:
    """잇따라 안내할 두 묶음이 JOG_M 안에 붙은 첫 자리(묶음 번호 둘) — 없으면 None. 곧장인 묶음은 안내가 아니라 건너뛴다."""
    told = [i for i, direction in enumerate(dirs) if direction is not None]
    return next(((i, j) for i, j in zip(told, told[1:]) if along[groups[j][0][0]] - along[groups[i][-1][0]] < JOG_M), None)


def turns(path: list[list[float]], road: list[int], marks: list[Mark]) -> list[Turn]:
    """그려지는 길(path)과 그 위의 회전 자리(marks: path 번호 · 걷던 길 · 들어서는 길 이름) → [{"at", "dir", "metres", "name"}] 가는 차례.
    metres 는 앞 회전(첫 회전은 path 의 처음)에서 이 회전까지 path 를 따라간 거리(처음부터 잰 거리를 반올림한 값의 차이 — 합이 path 길이를 넘지 않는다). road 밖 직선 이음에서는 방향을 재지 않는다.
    name 은 걷던 길과 이름이 같으면 "" — 「양화로에서 양화로로」 같은 안내가 되지 않게(묶음은 들어온 길과 마지막에 나간 길로 견준다)."""
    along = [0.0]
    for p, q in zip(path, path[1:]):
        along.append(along[-1] + _metres(p, q))
    groups = _grouped([mark for mark in marks if road[0] < mark[0] < road[1]], along)
    dirs = _directions(path, road, groups)
    while (pair := _too_close(groups, dirs, along)) is not None:   # 안내 둘이 JOG_M 안에 붙으면 합쳐 다시 잰다(묶음 수가 줄어 끝난다)
        first, last = pair
        groups[first:last + 1] = [[mark for group in groups[first:last + 1] for mark in group]]
        dirs = _directions(path, road, groups)
    out: list[Turn] = []
    before = 0
    for group, direction in zip(groups, dirs):
        if direction is None:
            continue
        at, came, _ = group[0]
        name = group[-1][2]
        out.append({"at": at, "dir": direction, "metres": round(along[at]) - before, "name": "" if name == came else name})
        before = round(along[at])
    return out
