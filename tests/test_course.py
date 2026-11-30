"""/api/course: 역 찾기 · 고르는 차례 · 걷는 분 · 출처 표시 · 배경 받기 · 파일 캐시 · 오류 모양(가짜 바깥 자료 — 바깥 호출 없음)."""

import json
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace

from server.clock import KST
from server.config import CourseConfig
from server.routes import course as course_routes
from server.services import course as course_service
from server.services.course import CourseService, build_areas, slim_event, tm_to_wgs84
from server.sources.seoul_open import SeoulOpenError
from server.store.course_cache import CourseCache

NOW = datetime(2026, 11, 29, 15, 0, tzinfo=KST)
CITY_HALL = {"id": 1, "name": "시청", "lat": 37.5646, "lng": 126.9763, "lines": ["1호선", "2호선"]}
STATIONS = [CITY_HALL,
            {"id": 2, "name": "신촌", "lat": 37.5552, "lng": 126.9369, "lines": ["2호선"]},
            {"id": 3, "name": "신촌", "lat": 37.5598, "lng": 126.9425, "lines": ["경의중앙선"]}]


def event_row(title="덕수궁 야간 음악회", lat="37.5658", lng="126.9751", start="2026-11-20", end="2026-12-05", **extra):
    row = {"TITLE": title, "CODENAME": "클래식", "PLACE": "덕수궁", "DATE": f"{start}~{end}", "STRTDATE": f"{start} 00:00:00.0",
           "END_DATE": f"{end} 00:00:00.0", "LAT": lat, "LOT": lng, "IS_FREE": "무료", "USE_FEE": "",
           "HMPG_ADDR": "https://culture.seoul.go.kr/culture/culture/cultureEvent/view.do?cultcode=1", "ORG_LINK": "https://www.instagram.com/x/",
           "MAIN_IMG": "https://culture.seoul.go.kr/cmmn/file/getImage.do?atchFileId=1"}
    row.update(extra)
    return row


def kakao_doc(name, code, lat=37.5650, lng=126.9770):
    return {"place_name": name, "category_name": f"분류 > {name}", "category_group_code": code, "x": str(lng), "y": str(lat),
            "place_url": f"http://place.map.kakao.com/{abs(hash(name)) % 10000}", "distance": "120"}


class Fake:
    def __init__(self, events=None, kakao=None, fail_kakao=False):
        self.events = events if events is not None else [event_row()]
        self.kakao = kakao or {"AT4": [kakao_doc("덕수궁", "AT4")], "CE7": [kakao_doc("카페 하나", "CE7")],
                               "FD6": [kakao_doc("밥집 하나", "FD6")], "CT1": [kakao_doc("시립미술관", "CT1")]}
        self.fail_kakao = fail_kakao
        self.calls = []

    def fetch_all(self, key, service, *filters):
        self.calls.append(("all", service, filters))
        if service == "culturalEventInfo":
            return self.events
        if service == "VwsmTrdarSelngQq":
            return [{"TRDAR_CD": "9", "SVC_INDUTY_CD_NM": "한식음식점", "THSMON_SELNG_AMT": 900.0},
                    {"TRDAR_CD": "9", "SVC_INDUTY_CD_NM": "커피-음료", "THSMON_SELNG_AMT": 500.0}]
        return [{"TRDAR_CD": "9", "TRDAR_CD_NM": "시청역", "TRDAR_SE_CD_NM": "발달상권", "XCNTS_VALUE": "197900", "YDNTS_VALUE": "451400"}]

    def fetch(self, key, service, start, end, *filters):
        self.calls.append(("one", service, filters))
        return (0, []) if filters == ("20264",) else (100, [{}])

    def category(self, key, code, lat, lng, radius):
        self.calls.append(("kakao", code, radius))
        if self.fail_kakao:
            raise OSError("down")
        return self.kakao.get(code, [])

    def table(self, coords, query):
        self.calls.append(("osrm", len(coords)))
        return {"durations": [[300.0 + index for index in range(len(coords) - 1)]]}


def make(fake, tmp, *, seoul_key="seoul", kakao_key="kakao", curated=None, table=None, use_kakao=False):
    curated_file = Path(tmp) / "curated.json"
    if curated is not None:
        curated_file.write_text(json.dumps({"stations": curated}, ensure_ascii=False), encoding="utf-8")
    config = CourseConfig(seoul_key=seoul_key, kakao_key=kakao_key, cache_dir=Path(tmp) / "cache", curated_file=curated_file)
    return CourseService(config, fetch_all=fake.fetch_all, fetch=fake.fetch, category=fake.category, table=table or fake.table,
                         stations=STATIONS, clock=lambda: NOW, monotonic=lambda: 1000.0, spawn=lambda job: job(),
                         use_kakao=use_kakao)


class CourseTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_events_only_by_default_nearest_first_without_kakao(self):
        rows = [event_row(title="먼 쪽", lat="37.5700", lng="126.9763"), event_row(), event_row(title="중간", lat="37.5670", lng="126.9763"),
                event_row(title="넷째", lat="37.5710", lng="126.9763"), event_row()]   # 같은 이름은 한 번
        curated = [{"station": "시청", "places": [{"name": "제휴 카페", "kind": "cafe", "lat": 37.565, "lng": 126.977,
                                                     "link": "https://example.org/cafe", "source": "슝 제휴"}]}]
        fake = Fake(events=rows)
        body = make(fake, self.tmp.name).course(CITY_HALL)
        self.assertEqual([p["name"] for p in body["places"]], ["덕수궁 야간 음악회", "중간", "먼 쪽"])
        self.assertTrue(all(p["kind"] == "event" for p in body["places"]))
        self.assertFalse([call for call in fake.calls if call[0] == "kakao"])   # 카카오는 부르지 않는다
        self.assertNotIn("카카오맵", body["attribution"])
        self.assertEqual(body["places"][0]["event"]["image"], "https://culture.seoul.go.kr/cmmn/file/getImage.do?atchFileId=1")
        other = Path(self.tmp.name) / "c"
        other.mkdir()
        withcurated = make(Fake(events=rows), str(other), curated=curated).course(CITY_HALL)
        self.assertEqual([p["source"] for p in withcurated["places"]], ["curated", "seoul_event", "seoul_event"])   # 제휴 먼저

    def test_event_image_only_http_and_old_cache_rows(self):
        self.assertEqual(slim_event(event_row(MAIN_IMG="javascript:x"))["image"], "")
        self.assertEqual(slim_event(event_row(MAIN_IMG=""))["image"], "")
        old = dict(slim_event(event_row()))
        old.pop("image")   # 이 칸 없이 저장된 옛 파일 캐시
        service = make(Fake(), self.tmp.name)
        service._loaded, service._next_events, service._next_areas = True, 1e12, 1e12   # pyright: ignore — 시험: 받기 없음
        service._events = [old]
        self.assertEqual(service.course(CITY_HALL)["places"][0]["event"]["image"], "")

    def test_event_then_cafe_then_food_with_walk_and_attribution(self):
        fake = Fake()
        body = make(fake, self.tmp.name, use_kakao=True).course(CITY_HALL)
        self.assertTrue(body["ok"])
        self.assertEqual([p["kind"] for p in body["places"]], ["event", "cafe", "food"])
        event = body["places"][0]
        self.assertEqual(event["link"], "https://culture.seoul.go.kr/culture/culture/cultureEvent/view.do?cultcode=1")   # 문화포털 상세 먼저
        self.assertEqual(event["event"], {"venue": "덕수궁", "date": "2026-11-20~2026-12-05", "free": True, "fee": "",
                                          "image": "https://culture.seoul.go.kr/cmmn/file/getImage.do?atchFileId=1"})
        self.assertEqual([p["walkMin"] for p in body["places"]], [5, 6, 6])   # 300 · 301 · 302 초 → 올림 분
        self.assertEqual(body["places"][1]["source"], "kakao")
        self.assertEqual(body["area"], {"name": "시청역", "kind": "발달상권", "quarter": "20263", "top": ["한식음식점", "커피-음료"],
                                        "source": "seoul_area"})
        self.assertEqual(body["attribution"], [course_service.SOURCES["seoul_event"], course_service.SOURCES["seoul_area"], "카카오맵"])
        self.assertNotIn(("kakao", "AT4", 800), fake.calls)   # 행사가 있으면 명소는 안 부른다
        self.assertIn(("one", "VwsmTrdarSelngQq", ("20264",)), fake.calls)   # 아직 없는 분기에서 한 분기 거슬러
        self.assertIn(("all", "VwsmTrdarSelngQq", ("20263",)), fake.calls)

    def test_no_event_today_falls_back_to_sight_and_org_link(self):
        future = event_row(start="2026-12-10", end="2026-12-20")
        far = event_row(title="먼 행사", lat="37.60", lng="127.05")
        body = make(Fake(events=[future, far]), self.tmp.name, use_kakao=True).course(CITY_HALL)
        self.assertEqual([p["kind"] for p in body["places"]], ["sight", "cafe", "food"])
        self.assertEqual(slim_event(event_row(HMPG_ADDR=""))["link"], "https://www.instagram.com/x/")

    def test_sight_missing_uses_culture(self):
        fake = Fake(events=[], kakao={"AT4": [], "CT1": [kakao_doc("시립미술관", "CT1")], "CE7": [kakao_doc("카페", "CE7")]})
        body = make(fake, self.tmp.name, use_kakao=True).course(CITY_HALL)
        self.assertEqual([p["kind"] for p in body["places"]], ["culture", "cafe"])

    def test_curated_first_then_fill_missing_kinds(self):
        curated = [{"station": "시청", "places": [
            {"name": "정동길 산책", "kind": "sight", "lat": 37.566, "lng": 126.973, "link": "https://example.org/jeongdong", "source": "슝 편집"},
            {"name": "깨진 것", "kind": "nope", "lat": 1, "lng": 2}]}]
        body = make(Fake(), self.tmp.name, curated=curated, use_kakao=True).course(CITY_HALL)
        self.assertEqual([(p["name"], p["source"]) for p in body["places"]],
                         [("정동길 산책", "curated"), ("카페 하나", "kakao"), ("밥집 하나", "kakao")])
        self.assertIn("슝 편집", body["attribution"])
        self.assertNotIn("sourceLabel", body["places"][0])

    def test_without_keys_answers_empty_and_never_calls_outside(self):
        fake = Fake()
        body = make(fake, self.tmp.name, seoul_key="", kakao_key="").course(CITY_HALL)
        self.assertEqual((body["places"], body["area"], body["attribution"]), ([], None, []))
        self.assertEqual(fake.calls, [])

    def test_kakao_failure_and_no_osrm_still_answer(self):
        def broken(coords, query):
            raise OSError("no osrm")
        body = make(Fake(fail_kakao=True), self.tmp.name, table=broken, use_kakao=True).course(CITY_HALL)
        self.assertEqual([p["kind"] for p in body["places"]], ["event"])
        self.assertGreaterEqual(body["places"][0]["walkMin"], 1)   # 직선 × 1.3 대신

    def test_kakao_cached_per_station(self):
        fake = Fake(events=[])
        service = make(fake, self.tmp.name, use_kakao=True)
        service.course(CITY_HALL)
        service.course(CITY_HALL)
        self.assertEqual(sum(1 for call in fake.calls if call[0] == "kakao"), 3)   # AT4 · CE7 · FD6 한 번씩

    def test_file_cache_survives_restart_and_failure_keeps_old(self):
        fake = Fake()
        make(fake, self.tmp.name).course(CITY_HALL)
        again = Fake()
        body = make(again, self.tmp.name).course(CITY_HALL)   # 새 프로세스: 파일이 아직 새것이라 받지 않는다
        self.assertFalse([call for call in again.calls if call[0] in ("all", "one")])
        self.assertEqual(body["places"][0]["kind"], "event")

        def failing(key, service, *filters):
            raise SeoulOpenError("INFO-100")
        stale = make(Fake(), self.tmp.name)
        stale._next_events = 0.0   # pyright: ignore — 시험: 수명이 다 됐다고 친다
        stale._loaded = True
        stale._fetch_all = failing
        self.assertEqual(stale.course(CITY_HALL)["places"], stale.course(CITY_HALL)["places"])

    def test_answer_cached_per_station_and_bad_links_dropped(self):
        fake = Fake(events=[event_row(HMPG_ADDR="javascript:alert(1)", ORG_LINK="")])
        service = make(fake, self.tmp.name)
        first = service.course(CITY_HALL)
        self.assertIs(service.course(CITY_HALL), first)   # 10분 안에는 같은 답(OSRM 을 다시 안 부른다)
        self.assertEqual(sum(1 for call in fake.calls if call[0] == "osrm"), 1)
        self.assertEqual(first["places"][0]["source"], "seoul_event")
        self.assertEqual(first["places"][0]["link"], "")   # http(s) 아닌 링크는 빈 글자

    def test_kakao_places_have_no_link(self):
        places = make(Fake(events=[]), self.tmp.name, use_kakao=True).course(CITY_HALL)["places"]
        kakao = [place for place in places if place["source"] == "kakao"]
        self.assertTrue(kakao)
        self.assertTrue(all(place["link"] == "" for place in kakao))   # 「자세히」는 행사 · 제휴 링크에만

    def test_answer_before_public_data_is_replaced_and_empty_not_cached(self):
        jobs = []
        fake = Fake()
        service = make(fake, self.tmp.name, use_kakao=True)
        service._spawn = jobs.append   # 공공 자료 받기를 뒤로 미룬다(막 켠 서버)
        early = service.course(CITY_HALL)
        self.assertNotIn("event", [place["kind"] for place in early["places"]])
        jobs.pop()()
        self.assertEqual(service.course(CITY_HALL)["places"][0]["kind"], "event")   # 받은 뒤엔 새 답

        empty = make(Fake(fail_kakao=True, events=[]), str(Path(self.tmp.name) / "other"), seoul_key="")
        self.assertEqual(empty.course(CITY_HALL)["places"], [])
        self.assertEqual(empty._answers, {})   # 빈 답은 캐시하지 않는다

    def test_find_station(self):
        service = make(Fake(), self.tmp.name)
        self.assertEqual(service.find_station("시청역")[0]["id"], 1)
        self.assertEqual(service.find_station("1")[0]["id"], 1)
        self.assertEqual(service.find_station("신촌"), (None, 2))
        self.assertEqual(service.find_station("없는역"), (None, 0))
        self.assertEqual(service.find_station("²"), (None, 0))   # isdigit 참 · int 불가 글자

    def test_cache_write_failure_still_delays_next_fetch(self):
        fake = Fake()
        service = make(fake, self.tmp.name)

        def broken(name, body):
            raise PermissionError("read-only")
        service._cache.write = broken   # pyright: ignore — 시험: 캐시 폴더에 못 쓴다
        first = service.course(CITY_HALL)
        self.assertEqual(first["places"][0]["kind"], "event")   # 메모리에는 반영
        service._answers.clear()
        service.course(CITY_HALL)
        self.assertEqual(sum(1 for call in fake.calls if call == ("all", "culturalEventInfo", ())), 1)   # 요청마다 다시 받지 않는다

    def test_unexpected_refresh_error_delays_next_fetch(self):
        calls = []

        def boom(key, service, *filters):
            calls.append(service)
            raise KeyError("odd")
        service = make(Fake(), self.tmp.name)
        service._fetch_all = boom
        service._fetch = lambda *args: (1, [{}])
        service.course(CITY_HALL)
        service._answers.clear()
        service.course(CITY_HALL)
        self.assertEqual(calls, ["culturalEventInfo"])

    def test_events_today_for_map_layer(self):
        rows = [event_row(), event_row(title="먼 행사", lat="37.60", lng="127.05", MAIN_IMG="javascript:x"),
                event_row(title="지난 행사", start="2026-11-01", end="2026-11-10"), event_row(title="좌표 없음", lat="", lng=""),
                event_row(title="", lat="37.5658")]
        fake = Fake(events=rows)
        service = make(fake, self.tmp.name)
        body = service.events_today()
        self.assertEqual((body["ok"], body["date"]), (True, "2026-11-29"))
        self.assertEqual([event["name"] for event in body["events"]], ["덕수궁 야간 음악회", "먼 행사"])   # 역 거리와 상관없이 전부
        self.assertEqual(body["events"][0], {"name": "덕수궁 야간 음악회", "category": "클래식", "venue": "덕수궁",
                                             "date": "2026-11-20~2026-12-05", "free": True, "fee": "", "lat": 37.5658, "lng": 126.9751,
                                             "link": "https://culture.seoul.go.kr/culture/culture/cultureEvent/view.do?cultcode=1",
                                             "image": "https://culture.seoul.go.kr/cmmn/file/getImage.do?atchFileId=1"})
        self.assertEqual(body["events"][1]["image"], "")
        self.assertEqual(body["attribution"], [course_service.SOURCES["seoul_event"]])
        self.assertIs(service.events_today(), body)   # 같은 날 · 같은 목록이면 다시 만들지 않는다
        self.assertFalse([call for call in fake.calls if call[0] in ("kakao", "osrm")])
        services = SimpleNamespace(course=service)
        self.assertEqual(course_routes.events(services, {}), (body, 200))

        empty = make(Fake(), str(Path(self.tmp.name) / "none"), seoul_key="").events_today()   # 키 없음 · 아직 못 받음
        self.assertEqual((empty["events"], empty["attribution"]), ([], []))

    def test_route_errors(self):
        services = SimpleNamespace(course=make(Fake(), self.tmp.name))
        self.assertEqual(course_routes.course(services, {})[1], 400)
        self.assertEqual(course_routes.course(services, {"station": ["신촌"]})[0]["error"]["code"], "ambiguous_station")
        body, status = course_routes.course(services, {"station": ["없는역"]})
        self.assertEqual((status, body["error"]["code"]), (404, "unknown_station"))
        self.assertEqual(course_routes.course(services, {"station": ["3"]})[1], 200)

    def test_tm_conversion_matches_real_areas(self):
        # 2026-11-29 TbgisTrdarRelm 실제 줄: 황학동벼룩시장(201642, 452260) · 배화여자대학교(197093, 453418)
        lat, lng = tm_to_wgs84(201642, 452260)
        self.assertAlmostEqual(lat, 37.5699, places=3)
        self.assertAlmostEqual(lng, 127.0186, places=3)
        lat, lng = tm_to_wgs84(197093, 453418)
        self.assertAlmostEqual(lat, 37.5803, places=3)
        self.assertAlmostEqual(lng, 126.9671, places=3)

    def test_slim_event_drops_bad_rows_and_build_areas_skips_unknown(self):
        self.assertIsNone(slim_event(event_row(lat="", lng="")))
        self.assertIsNone(slim_event(event_row(lat="127.0", lng="37.5")))   # 수도권 밖으로 읽히면 버린다(뒤바꾸지 않는다)
        self.assertEqual(build_areas([{"TRDAR_CD": "1", "XCNTS_VALUE": "200000", "YDNTS_VALUE": "450000"}], []), [])

    def test_cache_store_round_trip(self):
        cache = CourseCache(Path(self.tmp.name) / "c")
        self.assertIsNone(cache.read("events"))
        cache.write("events", {"savedAt": 1, "rows": [{"name": "가"}]})
        self.assertEqual(cache.read("events"), {"savedAt": 1, "rows": [{"name": "가"}]})


if __name__ == "__main__":
    unittest.main()
