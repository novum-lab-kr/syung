"""디버깅 페이지(주인만, 2026-10-12 덕배): 지하철 · 버스를 탈 때 실제 도착 · 출발(정답)과 GPS, 캡처를 받아 남긴다.

그 기록을 원자료(샘플러 · 버스 기록)와 맞춰 정확도(늦음 · 정차 · 감속)를 실측으로 고친다.
받은 값은 정해진 칸 · 길이 · 범위만 남기고 나머지는 버린다(아무 JSON 이나 쌓이지 않게).
개발자 회원의 지도 타고 가기 기록(2026-11-11, POST /api/me/rides)도 같은 자리 · 같은 모양으로 남긴다 — 서버가 source:"map" 을 붙이고,
지도만 보내는 사건 둘을 더 받는다: judge(앱 판정 — state 글자) · answer(개발자가 누른 정답 — answer "rode" | "not_rode").
가짜 GPS 화면(?fakegps=1 · 앱 개발자 모드)에서 탄 기록은 사건에 fakeGps:true 를 실어 보낸다(2026-12-03) — 실제 탑승과 같은 자리에 남기고 표시만 붙인다.
앱은 지도 타고 가기 기록(/api/me/rides)의 사건에 폰 상태 세 칸을 같이 싣는다(2026-12-10 — 디버깅 페이지 기록은 버린다): battery(배터리 잔량 0~1) · lowPower(절전 모드 bool) · thermal(발열 단계 THERMAL 중 하나).
웹(브라우저)은 싣지 않는다 — 없으면 칸 없음, 이상한 값은 그 칸만 버린다.
같은 자리에 그때 켜 둔 지도 모드 mapMode(MAP_MODES 중 하나 — 웹 web/modes 의 id)도 싣는다(2026-12-14). 이름이 mode(subway · bus)와 다른 칸이다.
로그인 안 한 사람(과 개발자 아닌 회원)의 익명 지도 기록(2026-11-26 사용자 C안 — 사건마다 웹 기기 id device)은
2026-12-01 사용자 결정으로 더 받지 않는다. 그때 남은 기록은 지우지 않아 recent 가 device 로 묶어 그대로 보여 준다.
기록은 KEEP_DAYS 일 지나면 지운다(jobs/debug_prune.py — 디버깅 페이지 기록 · 캡처도 같이).
"""
from __future__ import annotations

import json
import math
import time
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any, cast

from server.clock import KST
from server.services.ride_motion import detect
from server.store.debug_log import DebugStore

if TYPE_CHECKING:   # 타입만
    from collections.abc import Callable

RIDE_KINDS = {"start", "gps", "arrive", "depart", "end", "mark", "motion"}
MAP_KINDS = RIDE_KINDS | {"judge", "answer"}   # 지도 타고 가기(source "map")만 보내는 사건
MAP_SOURCE = "map"
ANSWERS = {"rode", "not_rode"}   # [탔음] · [안 탔음]
KEEP_DAYS = 90   # 탑승 기록 · 캡처를 남기는 날 수(2026-11-11 사용자 D4)
CANCEL_NOTE = "바로 앞 도착 · 출발 취소"   # 디버깅 페이지가 이미 보낸 누름을 취소할 때 남기는 표시(debug.html undo)
MODES = {"subway", "bus"}
MAX_EVENTS = 1000
SHOT_TYPES = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/heic": "heic", "video/mp4": "mp4",
              "video/quicktime": "mov", "video/webm": "webm"}
MAX_SHOT_BYTES = 40 * 1024 * 1024
TEXT = {"ride": 40, "line": 40, "routeId": 20, "routeName": 20, "station": 60, "train": 20, "vehicle": 20, "note": 300,
        "origin": 60, "dest": 60}   # origin · dest: 지도 타고 가기 시작(start)에 싣는 찾은 길의 출발 · 도착 이름(2026-12-03)
JUDGE_INFO = ("mode", "line", "routeName", "station", "vehicle", "train", "note")   # recent() judges 줄에 그 판정 때 구간 정보 · 근거 한 줄(note)로 더 싣는 칸
STATE_TEXT = 40   # judge 의 state 길이 상한
MOTION_VALUES = 1500   # motion 한 사건의 m 길이 상한(10 Hz × 5초 × 10칸 = 500)
THERMAL = ("nominal", "fair", "serious", "critical")   # 발열 단계 — 낮은 것부터(iOS thermalState · Android thermal status 를 앱이 맞춘 이름)
# 지도 모드 id — 웹 createModeRegistry(web/maplibre_runtime.mts)에 넣는 web/modes/*/index.mts 의 id 와 같다(tests/test_map_mode_names.py 가 맞춰 본다)
MAP_MODES = ("basic", "simcity", "joseon", "coaster", "terran", "zerg", "protoss", "retro", "sketch", "watercolor", "colorpen", "greece", "netherlands", "paris", "egypt", "flat")
NUMBER = {"t": (1.6e12, 4.1e12), "lat": (33.0, 39.0), "lng": (124.0, 132.0), "acc": (0, 1e5), "speed": (0, 100), "heading": (0, 360)}


class BadRequest(ValueError):
    """사람이 읽을 고정 문구만 싣는다."""


def clean_event(raw: object, kinds: set[str] = RIDE_KINDS, phone: bool = False) -> dict[str, Any]:
    """phone=True(지도 타고 가기 기록 /api/me/rides 만)일 때만 폰 상태 battery · lowPower · thermal 과 지도 모드 mapMode 를 남긴다 — 디버깅 페이지 기록은 버린다."""
    if not isinstance(raw, dict):
        raise BadRequest("사건 모양이 아니에요")
    raw = cast("dict[str, Any]", raw)   # JSON 객체 — 키는 늘 글자
    kind, mode = raw.get("kind"), raw.get("mode")
    if kind not in kinds or mode not in MODES:
        raise BadRequest("kind · mode 가 아니에요")
    event: dict[str, Any] = {"kind": kind, "mode": mode}
    for key, size in TEXT.items():
        value = raw.get(key)
        if isinstance(value, str) and value.strip():
            event[key] = value.strip()[:size]
    for key, (lo, hi) in NUMBER.items():
        value = raw.get(key)
        if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) and lo <= value <= hi:
            event[key] = round(float(value), 7 if key in ("lat", "lng") else 1)
    if kind == "motion":
        # 가속도 센서 묶음: m = 0.1초 칸마다 [t 기준 ms, 중력 포함 가속 x y z, 중력 뺀 가속 x y z, 회전 α β γ] 를 이어 붙인 숫자(없는 값은 null)
        m = raw.get("m")
        if not isinstance(m, list) or not m or len(cast("list[Any]", m)) > MOTION_VALUES:
            raise BadRequest(f"motion 의 m 은 1~{MOTION_VALUES}개예요")
        m = cast("list[Any]", m)   # 위에서 list 인지 봤다
        event["m"] = [None if v is None else round(float(v), 2) for v in m
                      if v is None or (isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and abs(v) <= 1e5)]
        if len(event["m"]) != len(m):
            raise BadRequest("motion 의 m 은 숫자 · null 만 돼요")
    if kind == "judge":
        state = raw.get("state")
        if not isinstance(state, str) or not state.strip():
            raise BadRequest("judge 에는 state(판정 글자)가 있어야 해요")
        event["state"] = state.strip()[:STATE_TEXT]
    battery = raw.get("battery") if phone else None
    if isinstance(battery, (int, float)) and not isinstance(battery, bool) and 0 <= battery <= 1:   # NaN · inf · 아주 큰 정수도 범위에서 걸러진다
        event["battery"] = round(float(battery), 3)
    if phone and isinstance(raw.get("lowPower"), bool):
        event["lowPower"] = raw["lowPower"]
    if phone and raw.get("thermal") in THERMAL:
        event["thermal"] = raw["thermal"]
    if phone and raw.get("mapMode") in MAP_MODES:   # 모르는 모드 이름은 그 칸만 버린다
        event["mapMode"] = raw["mapMode"]
    if raw.get("fakeGps") is True:   # 가짜 GPS 로 탄 기록 표시 — true 만 남기고 나머지 값은 버린다
        event["fakeGps"] = True
    if kind == "answer":
        if raw.get("answer") not in ANSWERS:
            raise BadRequest("answer 는 rode · not_rode 예요")
        event["answer"] = raw["answer"]
    if "t" not in event or "ride" not in event:
        raise BadRequest("시각(t) · 탑승(ride) 이 없어요")
    return event


def _at(item: dict[str, Any]) -> float:
    return item["t"]


class DebugService:
    def __init__(self, store: DebugStore, *, bus_routes: Callable[[], dict[str, dict[str, Any]]] = lambda: {}, clock: Callable[[], float] = time.time):
        self.store, self.bus_routes, self.clock = store, bus_routes, clock

    def record_ride(self, body: bytes, source: str | None = None) -> dict[str, Any]:
        """사건 묶음을 그날 파일에 남긴다. source="map"(개발자 회원의 지도 기록)이면 judge · answer 도 받고 사건마다 source 를 붙인다
        (보낸 쪽이 적은 source · device 는 늘 버린다 — 정해진 칸만)."""
        try:
            payload = json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            raise BadRequest("JSON 이 아니에요") from None
        raw = cast("dict[str, Any]", payload).get("events") if isinstance(payload, dict) else None
        if not isinstance(raw, list) or not raw or len(cast("list[Any]", raw)) > MAX_EVENTS:
            raise BadRequest(f"events 는 1~{MAX_EVENTS}개예요")
        raw = cast("list[Any]", raw)   # 위에서 list 인지 봤다
        now = self.clock()
        kinds, stamp = (MAP_KINDS, {"source": MAP_SOURCE}) if source == MAP_SOURCE else (RIDE_KINDS, {})
        events = [{**clean_event(e, kinds, phone=source == MAP_SOURCE), **stamp, "receivedAt": round(now * 1000)} for e in raw]
        self.store.append_rides(events, now)
        return {"ok": True, "saved": len(events)}

    def save_shot(self, data: bytes, content_type: str, note: str, state: str) -> dict[str, Any]:
        ext = SHOT_TYPES.get((content_type or "").split(";")[0].strip().lower())
        if not ext:
            raise BadRequest("사진(PNG · JPG · WEBP · HEIC) · 동영상(MP4 · MOV · WEBM)만 돼요")
        if not data or len(data) > MAX_SHOT_BYTES:
            raise BadRequest("파일이 비었거나 40MB 를 넘어요")
        try:
            parsed: object = json.loads(state) if state else {}
        except ValueError:
            parsed = {}
        meta: dict[str, Any] = {"at": round(self.clock() * 1000), "type": ext, "bytes": len(data), "note": (note or "")[:2000],
                "state": parsed if isinstance(parsed, dict) and len(state) <= 8000 else {}}
        name = self.store.save_shot(data, ext, meta, self.clock())
        return {"ok": True, "file": name}

    def recent(self, day: str = "") -> dict[str, Any]:
        """그날(YYYYMMDD, 없거나 이상하면 오늘)의 탑승 기록 요약 · 기록이 있는 날 목록 · 최근 캡처.
        지도 타고 가기 기록(source "map")은 탑승마다 source · device(익명 기기 id, 개발자 회원이면 None) ·
        judges[{t,state}](앱 판정 흐름 — 그 사건에 있으면 JUDGE_INFO 칸도) · answers[{t,answer}](누른 정답)를 더 싣는다 — 디버깅 페이지 기록 줄은 옛 모양 그대로.
        탑승에 처음 나온 origin · dest(찾은 길의 출발 · 도착 이름)가 있으면 그 칸도 싣는다 — 없는 옛 기록은 칸 없음.
        사건 하나라도 fakeGps:true 면 탑승에 fakeGps:true(가짜 GPS 로 탄 기록) — 실제 탑승은 칸 없음.
        앱이 실은 폰 상태가 있으면 battery{start,end}(시각이 가장 이른 · 늦은 사건의 잔량 0~1) · thermal(가장 높은 발열 단계) ·
        lowPower(한 번이라도 절전이면 true) — 그 값을 실은 사건이 없으면 칸 없음.
        사건에 지도 모드가 있으면 mapModes(그 탑승 동안 쓴 모드 id 를 처음 쓴 시각 차례로 한 번씩 — 안 바꿨으면 하나) — 없으면 칸 없음.
        탑승은 (device, ride) 로 묶는다 — 다른 기기가 같은 ride 글자를 보내도 섞이지 않게(device 없는 기록은 예전처럼 ride 하나로)."""
        today = datetime.fromtimestamp(self.clock(), KST).strftime("%Y%m%d")
        day = day if len(day) == 8 and day.isdigit() else today
        rides: dict[tuple[str, str], dict[str, Any]] = {}
        motions: dict[tuple[str, str], list[dict[str, Any]]] = {}
        batteries: dict[tuple[str, str], tuple[tuple[float, float], tuple[float, float]]] = {}   # 탑승 → ((이른 t, 잔량), (늦은 t, 잔량))
        map_modes: dict[tuple[str, str], dict[str, float]] = {}   # 탑승 → 지도 모드 → 처음 쓴 t
        for e in self.store.recent_rides(day):
            key = (str(e.get("device") or ""), e["ride"])
            if e["kind"] == "motion":
                motions.setdefault(key, []).append(e)
            r = rides.setdefault(key, {"ride": e["ride"], "mode": e["mode"], "line": e.get("line") or e.get("routeName"),
                                       "from": e["t"], "to": e["t"], "stops": 0, "gps": 0, "taps": []})
            if e.get("source") == MAP_SOURCE and "source" not in r:
                r.update(source=MAP_SOURCE, device=e.get("device"), judges=[], answers=[])
            for field in ("origin", "dest"):   # key(탑승 묶음)를 덮지 않게 다른 이름
                if field not in r and e.get(field):
                    r[field] = e[field]
            if e.get("fakeGps") is True:
                r["fakeGps"] = True
            if "battery" in e:
                point = (e["t"], e["battery"])
                first, last = batteries.get(key, (point, point))
                batteries[key] = (min(first, point), max(last, point))
            if e.get("mapMode") in MAP_MODES:
                used = map_modes.setdefault(key, {})
                used[e["mapMode"]] = min(used.get(e["mapMode"], e["t"]), e["t"])
            if "lowPower" in e:
                r["lowPower"] = r.get("lowPower", False) or e["lowPower"]
            if e.get("thermal") in THERMAL and THERMAL.index(e["thermal"]) >= THERMAL.index(r.get("thermal", THERMAL[0])):
                r["thermal"] = e["thermal"]
            if e["kind"] == "judge" and "judges" in r:
                r["judges"].append({"t": e["t"], "state": e.get("state"), **{k: e[k] for k in JUDGE_INFO if e.get(k)}})
            elif e["kind"] == "answer" and "answers" in r:
                r["answers"].append({"t": e["t"], "answer": e.get("answer")})
            if e["kind"] in ("arrive", "depart"):
                r["taps"].append({"kind": e["kind"], "t": e["t"], "station": e.get("station")})
                r["stops"] += e["kind"] == "arrive"
            elif e["kind"] == "mark" and e.get("note") == CANCEL_NOTE:   # 이미 보낸 누름을 '방금 것 취소': 그 앞 마지막 누름을 뺀다
                before = [i for i, tap in enumerate(r["taps"]) if tap["t"] <= e["t"]]
                if before:
                    r["stops"] -= r["taps"].pop(before[-1])["kind"] == "arrive"
            r["to"] = max(r["to"], e["t"])
            r["gps"] += e["kind"] == "gps"
        for key, (first, last) in batteries.items():
            rides[key]["battery"] = {"start": first[1], "end": last[1]}
        for key, used in map_modes.items():   # 늦게 다시 보낸 묶음이 있어도 처음 쓴 시각 차례로
            rides[key]["mapModes"] = sorted(used, key=lambda name: used[name])
        for key, r in rides.items():   # 센서가 잡은 섰다 · 떠났다(시험판, ride_motion)
            if "judges" in r:   # 늦게 다시 보낸 묶음이 있어도 시각 차례로
                r["judges"].sort(key=_at)
                r["answers"].sort(key=_at)
            if key in motions:
                found = detect(motions[key])
                r["sensor"], r["series"] = found["events"], found["series"]
        shots = [{k: s.get(k) for k in ("at", "type", "bytes", "note", "file")} for s in self.store.recent_shots(20)]
        days = sorted(set(self.store.ride_days()) | {today}, reverse=True)
        return {"day": day, "days": days, "rides": sorted(rides.values(), key=lambda r: -r["from"]), "shots": shots}

    def prune(self) -> dict[str, int]:
        """KEEP_DAYS 일보다 오래된 탑승 기록(날 파일) · 캡처(파일과 목록 줄)를 지운다 → 지운 수. 오늘이 1일째다."""
        oldest = (datetime.fromtimestamp(self.clock(), KST) - timedelta(days=KEEP_DAYS - 1)).strftime("%Y%m%d")
        return self.store.remove_before(oldest)

    def find_bus_route(self, name: str) -> dict[str, Any]:
        name = (name or "").strip()[:20]
        if not name:
            return {"routes": []}
        found = [r for r in self.bus_routes().values() if str(r.get("name", "")).startswith(name)]
        found.sort(key=lambda r: (r.get("name") != name, len(str(r.get("name"))), str(r.get("name"))))
        return {"routes": [{"id": r["id"], "name": r.get("name"), "start": r.get("start"), "end": r.get("end")} for r in found[:10]]}
