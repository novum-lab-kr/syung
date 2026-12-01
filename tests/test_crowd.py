"""/api/crowd: 서울 실시간 혼잡도 — 줄 해석 · 모으기 · 실패 · 오래된 곳 빼기 · 쉬기 · 서울시 응답 봉투 · 영역 파일 · 영역 만들기
(가짜 서울시 — 바깥 호출 없음)."""

import io
import json
import os
import struct
import tempfile
import unittest
import zipfile
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from pipeline import build_crowd_areas
from server.clock import KST
from server.config import CrowdConfig
from server.routes import crowd as crowd_routes
from server.services import crowd as crowd_service
from server.services.crowd import CrowdService, clean_message, kst_iso, level_of, parse_place
from server.sources import seoul_open
from server.sources.seoul_open import SeoulOpenError
from server.store.crowd_areas import CrowdAreas

NOW = datetime(2026, 12, 1, 17, 5, tzinfo=KST)
SQUARE = {"type": "Polygon", "coordinates": [[[126.97, 37.56], [126.98, 37.56], [126.98, 37.57], [126.97, 37.57], [126.97, 37.56]]]}


def area(code, name="광화문·덕수궁"):
    return {"type": "Feature", "properties": {"code": code, "name": name, "category": "관광특구", "areaM2": 788744}, "geometry": SQUARE}


def row(code="POI009", level="약간 붐빔", time_text="2026-12-01 17:00", forecast=True, **extra):
    data = {"AREA_NM": "광화문·덕수궁", "AREA_CD": code, "AREA_CONGEST_LVL": level, "AREA_CONGEST_MSG": " 사람이 몰려 있어요. ",
            "PPLTN_TIME": time_text, "FCST_YN": "Y" if forecast else "N",
            "FCST_PPLTN": [{"FCST_TIME": "2026-12-01 19:00", "FCST_CONGEST_LVL": "보통"},
                           {"FCST_TIME": "2026-12-01 18:00", "FCST_CONGEST_LVL": "붐빔"},
                           {"FCST_TIME": "깨진 시각", "FCST_CONGEST_LVL": "여유"}]}
    data.update(extra)
    return data


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


class Areas:
    def __init__(self, features):
        self.items = features

    def features(self):
        return self.items


class Fake:
    """코드마다 답(줄 · None · 예외)을 정해 두는 가짜 서울시."""

    def __init__(self, answers):
        self.answers, self.calls = answers, []

    def __call__(self, key, code):
        self.calls.append((key, code))
        answer = self.answers.get(code)
        if isinstance(answer, Exception):
            raise answer
        return answer


def service(answers, codes=("POI009", "POI001"), key="secret-key", clock=None):
    fake = Fake(answers)
    monotonic = clock or Clock()
    crowd = CrowdService(CrowdConfig(seoul_key=key), fetch=fake, areas=Areas([area(code) for code in codes]),  # type: ignore[arg-type]
                         clock=lambda: NOW, monotonic=monotonic, pause=0)
    return crowd, fake, monotonic


class ParseTest(unittest.TestCase):
    def test_levels(self):
        self.assertEqual([level_of(text) for text in ("여유", "보통", "약간 붐빔", "약간붐빔", "붐빔")], [0, 1, 2, 2, 3])
        self.assertIsNone(level_of("매우 붐빔"))
        self.assertIsNone(level_of(None))

    def test_time(self):
        self.assertEqual(kst_iso("2026-12-01 17:00"), "2026-12-01T17:00:00+09:00")
        self.assertIsNone(kst_iso("2026-12-01T17:00"))
        self.assertIsNone(kst_iso(None))

    def test_place(self):
        value = parse_place("POI009", row())
        self.assertEqual(value, {"level": 2, "message": "사람이 몰려 있어요.", "updatedAt": "2026-12-01T17:00:00+09:00",
                                 "forecast": [{"time": "2026-12-01T18:00:00+09:00", "level": 3},
                                              {"time": "2026-12-01T19:00:00+09:00", "level": 1}]})

    def test_message_is_cleaned_and_capped(self):
        self.assertEqual(clean_message(" 사람이\n\t몰려\u200b 있어요.\x1b[31m "), "사람이 몰려 있어요.[31m")
        self.assertEqual(clean_message("가" * crowd_service.MESSAGE_MAX), "가" * crowd_service.MESSAGE_MAX)
        self.assertEqual(clean_message("가" * (crowd_service.MESSAGE_MAX + 1)), "")
        self.assertEqual(clean_message(None), "")

    def test_no_forecast_when_flag_is_off(self):
        self.assertEqual(parse_place("POI009", row(forecast=False))["forecast"], [])

    def test_rejects_other_code_unknown_level_bad_time(self):
        self.assertIsNone(parse_place("POI001", row()))   # sample 키는 무엇을 물어도 POI009 를 준다
        self.assertIsNone(parse_place("POI009", row(level="모름")))
        self.assertIsNone(parse_place("POI009", row(time_text="")))


class ServiceTest(unittest.TestCase):
    def test_collects_and_merges_area(self):
        crowd, fake, _ = service({"POI009": row(), "POI001": row(code="POI001", level="여유")})
        self.assertEqual(crowd.refresh(), 2)
        self.assertEqual([code for _, code in fake.calls], ["POI009", "POI001"])
        body = crowd.snapshot()
        self.assertTrue(body["ok"])
        self.assertEqual(body["type"], "FeatureCollection")
        self.assertEqual(body["levels"], ["여유", "보통", "약간 붐빔", "붐빔"])
        self.assertEqual(body["fetchedAt"], "2026-12-01T17:05:00+09:00")
        first = body["features"][0]
        self.assertEqual(first["geometry"], SQUARE)
        self.assertEqual(first["properties"]["code"], "POI009")
        self.assertEqual(first["properties"]["areaM2"], 788744)
        self.assertEqual(first["properties"]["level"], 2)
        self.assertEqual(body["features"][1]["properties"]["level"], 0)

    def test_no_key_is_empty_without_calls(self):
        crowd, fake, _ = service({"POI009": row()}, key="")
        self.assertEqual(crowd.refresh(), 0)
        self.assertEqual(fake.calls, [])
        self.assertEqual(crowd.snapshot(), {"ok": False, "fetchedAt": None, "levels": list(crowd_service.LEVELS),
                                            "type": "FeatureCollection", "features": []})

    def test_failed_or_unusable_places_are_left_out(self):
        crowd, _, _ = service({"POI009": OSError("down"), "POI001": row()})   # POI001 자리에 POI009 줄 = 버림
        self.assertEqual(crowd.refresh(), 0)
        self.assertFalse(crowd.snapshot()["ok"])
        crowd, _, _ = service({"POI009": None, "POI001": row(code="POI001")})   # 자료 없음은 그 곳만 빠진다
        crowd.refresh()
        self.assertEqual([feature["properties"]["code"] for feature in crowd.snapshot()["features"]], ["POI001"])

    def test_bad_key_stops_the_round(self):
        crowd, fake, _ = service({"POI009": SeoulOpenError("INFO-100"), "POI001": row(code="POI001")})
        crowd.refresh()
        self.assertEqual(len(fake.calls), 1)

    def test_gives_up_after_repeated_failures(self):
        codes = [f"POI{index:03d}" for index in range(1, 11)]
        crowd, fake, _ = service({code: TimeoutError() for code in codes}, codes=codes)
        crowd.refresh()
        self.assertEqual(len(fake.calls), crowd_service.GIVE_UP)

    def test_keeps_last_value_then_drops_stale(self):
        crowd, fake, clock = service({"POI009": row()}, codes=("POI009",))
        crowd.refresh()
        fake.answers["POI009"] = OSError("down")
        clock.now += 600
        crowd.refresh()
        self.assertTrue(crowd.snapshot()["ok"])   # 한 번 못 받아도 앞의 값
        clock.now += crowd_service.STALE_SECONDS
        self.assertEqual(crowd.snapshot()["features"], [])

    def test_runs_only_while_someone_looks(self):
        crowd, _, clock = service({"POI009": row()}, codes=("POI009",))
        self.assertTrue(crowd.wanted())   # 띄운 뒤 처음
        crowd.refresh()
        self.assertFalse(crowd.wanted())
        clock.now += 300
        self.assertFalse(crowd.wanted())   # 아무도 안 봤다
        crowd.snapshot()
        self.assertTrue(crowd.wanted())
        self.assertTrue(crowd.wake.is_set())   # 오래된 채로 요청이 오면 배경 작업을 깨운다
        crowd.refresh()
        crowd.wake.clear()
        clock.now += 100
        crowd.snapshot()
        self.assertFalse(crowd.wanted())   # refresh 초가 안 지났다
        self.assertFalse(crowd.wake.is_set())
        clock.now += crowd_service.IDLE_SECONDS + 1
        self.assertFalse(crowd.wanted())   # 마지막 요청에서 오래 지났다

    def test_route_is_always_200(self):
        crowd, _, _ = service({}, key="")
        body, status = crowd_routes.crowd(SimpleNamespace(crowd=crowd), {})  # type: ignore[arg-type]
        self.assertEqual((status, body["ok"]), (200, False))


class ConfigTest(unittest.TestCase):
    def read(self, **env):
        with patch.dict("os.environ", env, clear=True):
            return CrowdConfig.from_env()

    def test_refresh_is_clamped_and_key_is_hidden(self):
        self.assertEqual(self.read().refresh_seconds, 300)
        self.assertEqual(self.read(SYUNG_CROWD_REFRESH="60").refresh_seconds, 300)
        self.assertEqual(self.read(SYUNG_CROWD_REFRESH="99999").refresh_seconds, 3600)
        self.assertEqual(self.read(SYUNG_CROWD_REFRESH="x").refresh_seconds, 300)
        config = self.read(SEOUL_OPENAPI_KEY=" secret-key ")
        self.assertEqual(config.seoul_key, "secret-key")
        self.assertNotIn("secret-key", repr(config))


class Reply(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class SourceTest(unittest.TestCase):
    def call(self, payload: bytes):
        seen = []

        def fake_open(url, timeout):
            seen.append(url)
            return Reply(payload)
        with patch("urllib.request.urlopen", fake_open):
            result = seoul_open.fetch_ppltn("my key", "POI009")
        return result, seen

    def test_ok(self):
        body = {"SeoulRtd.citydata_ppltn": [row()], "RESULT": {"RESULT.CODE": "INFO-000", "RESULT.MESSAGE": "정상"}}
        result, seen = self.call(json.dumps(body, ensure_ascii=False).encode())
        self.assertEqual(result["AREA_CD"], "POI009")
        self.assertEqual(seen, ["http://openapi.seoul.go.kr:8088/my%20key/json/citydata_ppltn/1/5/POI009/"])

    def test_no_data_and_errors(self):
        self.assertIsNone(self.call(b'{"RESULT":{"RESULT.CODE":"INFO-200","RESULT.MESSAGE":"x"}}')[0])
        with self.assertRaises(SeoulOpenError) as caught:
            self.call(b"<RESULT><CODE>INFO-100</CODE></RESULT>")   # 오류는 XML 로 온다
        self.assertEqual(caught.exception.code, "NOT_JSON")
        with self.assertRaises(SeoulOpenError) as caught:
            self.call(b'{"RESULT":{"RESULT.CODE":"ERROR-500"}}')
        self.assertEqual(caught.exception.code, "ERROR-500")
        with self.assertRaises(SeoulOpenError) as caught:
            self.call('{"RESULT":{"RESULT.CODE":"INFO-100\\n가짜 줄"}}'.encode())   # 코드 모양이 아니면 로그에 원문을 넘기지 않는다
        self.assertEqual(caught.exception.code, "UNKNOWN")
        with self.assertRaises(SeoulOpenError):
            seoul_open.fetch_ppltn("", "POI009")


class AreasTest(unittest.TestCase):
    def test_reads_and_rereads_on_change(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "areas.json"
            store = CrowdAreas(path)
            self.assertEqual(store.features(), [])   # 파일 없음
            path.write_text(json.dumps({"features": [area("POI009"), {"properties": {}}, "x"]}), encoding="utf-8")
            self.assertEqual([item["properties"]["code"] for item in store.features()], ["POI009"])
            before = path.stat().st_mtime_ns
            path.write_text("깨짐", encoding="utf-8")
            os.utime(path, ns=(before, before))   # 시각 해상도가 거친 곳(운영 서버)처럼 같은 시각에 다시 쓴 것
            self.assertEqual(store.features(), [])

    def test_real_file_has_121_places(self):
        features = CrowdAreas(CrowdConfig().areas_file).features()
        self.assertEqual(len(features), 121)
        codes = {feature["properties"]["code"] for feature in features}
        self.assertEqual(len(codes), 121)
        self.assertTrue(all(feature["properties"]["areaM2"] > 0 for feature in features))


def shp_zip(rings):
    """Polygon 하나짜리 shp · dbf 를 담은 zip(고리 방향은 넘긴 그대로)."""
    points = [point for ring in rings for point in ring]
    parts, start = [], 0
    for ring in rings:
        parts.append(start)
        start += len(ring)
    content = struct.pack("<i4d2i", 5, 0, 0, 0, 0, len(parts), len(points)) + struct.pack(f"<{len(parts)}i", *parts)
    content += b"".join(struct.pack("<2d", *point) for point in points)
    shp = bytearray(100)
    shp[32:36] = struct.pack("<i", 5)
    shp += struct.pack(">2i", 1, len(content) // 2) + content
    fields = [("AREA_CD", 10), ("CATEGORY", 10), ("AREA_NM", 20)]
    header = struct.pack("<4BIHH20x", 3, 126, 12, 1, 1, 32 + 32 * len(fields) + 1, 1 + sum(size for _, size in fields))
    for name, size in fields:
        header += name.encode().ljust(11, b"\0") + b"C" + b"\0" * 4 + bytes([size]) + b"\0" * 15
    record = b" " + b"POI999".ljust(10) + "공원".encode().ljust(10) + "시험 공원".encode().ljust(20)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("영역/영역.shp", bytes(shp))
        archive.writestr("영역/영역.dbf", header + b"\r" + record)
        archive.writestr("영역/영역.cpg", "UTF-8")
    return buffer.getvalue()


class BuildAreasTest(unittest.TestCase):
    def test_orientation_hole_and_area(self):
        outer = [(127.0, 37.5), (127.0, 37.51), (127.01, 37.51), (127.01, 37.5), (127.0, 37.5)]   # 시계 = 바깥(shp)
        hole = [(127.004, 37.504), (127.006, 37.504), (127.006, 37.506), (127.004, 37.506), (127.004, 37.504)]   # 반시계 = 구멍
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "area.zip"
            path.write_bytes(shp_zip([outer, hole]))
            result = build_crowd_areas.build(path)
        feature = result["features"][0]
        self.assertEqual(feature["properties"]["code"], "POI999")
        self.assertEqual(feature["properties"]["name"], "시험 공원")
        geometry = feature["geometry"]
        self.assertEqual(geometry["type"], "Polygon")
        self.assertEqual(len(geometry["coordinates"]), 2)
        ring = [tuple(point) for point in geometry["coordinates"][0]]
        self.assertGreater(build_crowd_areas.ring_area(ring), 0)   # GeoJSON 바깥 고리는 반시계
        whole = abs(build_crowd_areas.ring_area(outer))
        self.assertAlmostEqual(feature["properties"]["areaM2"], whole - abs(build_crowd_areas.ring_area(hole)), delta=1)
        self.assertAlmostEqual(whole, 885.0 * 1112.0, delta=whole * 0.01)   # 0.01° × 0.01° ≈ 885 m × 1112 m(위도 37.5°)


if __name__ == "__main__":
    unittest.main()
