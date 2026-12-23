"""/api/fun-places: 나루 장소 받기(쪽 이어 받기 · 계약과 다른 답) · 서울만 · 언어 폴백 · 6시간 · 나루가 안 될 때 마지막 자료 · 파일 캐시 · 오류 모양.
가짜 응답은 naru-server docs/openapi.yaml 0.12.0 HeritageMapPlace 모양이다(바깥 호출 없음)."""
import io
import json
import tempfile
import unittest
import urllib.error
import urllib.parse
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from server.config import FunPlacesConfig
from server.routes import fun_places as routes
from server.services import fun_places as service_module
from server.services.fun_places import FAIL_SECONDS, KINDS, REFRESH_SECONDS, FunPlacesService, slim_place
from server.sources import naru
from server.store.course_cache import CourseCache

BOX = service_module.SEOUL_BOX


def naru_place(place_id="hp-126535", kind="landmark", ko="남산서울타워", en="N Seoul Tower", region="서울", **extra):
    item = {"id": place_id, "kind": kind, "name": {"ko": ko, "en": en, "ja": None}, "region": region,
            "location": {"lat": 37.5512, "lng": 126.9882},
            "image": {"url": "https://tong.visitkorea.or.kr/a_image2_1.jpg", "thumbnailUrl": "https://tong.visitkorea.or.kr/a_image3_1.jpg",
                      "license": "Type3", "source": "tourapi_kor_place"},
            "seasons": [], "address": {"ko": "서울특별시 용산구 남산공원길 105", "en": None, "ja": None},
            "overview": {"ko": "서울을 내려다보는 전망대", "en": "An observatory", "ja": None}}
    item.update(extra)
    return item


class NaruSourceTest(unittest.TestCase):
    def fetch(self, pages):
        """offset 마다 답을 주는 가짜 나루 → (결과, 부른 주소의 쿼리들)."""
        asked = []

        def urlopen(request, timeout):
            parts = urllib.parse.urlsplit(request.full_url)
            self.assertEqual(f"{parts.scheme}://{parts.netloc}{parts.path}", "https://naru.test/v1/heritage/map")
            query = dict(urllib.parse.parse_qsl(parts.query))
            asked.append(query)
            return io.BytesIO(json.dumps(pages[int(query["offset"])]).encode())
        with patch.object(naru.urllib.request, "urlopen", side_effect=urlopen):
            return naru.fetch_places("https://naru.test", BOX), asked

    def test_pages_until_total(self):
        first = [naru_place(f"hp-{n}") for n in range(500)]
        places, asked = self.fetch({0: {"total": 501, "items": first}, 500: {"total": 501, "items": [naru_place("hp-500")]}})
        self.assertEqual(len(places), 501)
        self.assertEqual([query["offset"] for query in asked], ["0", "500"])
        self.assertEqual(asked[0], {"minLat": "37.41", "maxLat": "37.72", "minLng": "126.73", "maxLng": "127.28", "limit": "500", "offset": "0"})

    def test_bodies_off_contract_are_errors(self):
        cases = {"BAD_BODY": {"items": []}, "INCOMPLETE": {"total": 2, "items": [naru_place()]}, "TOO_MANY": {"total": 10 ** 6, "items": []}}
        for code, body in cases.items():
            with self.subTest(code=code), self.assertRaises(naru.NaruError) as caught:
                self.fetch({0: body})
            self.assertEqual(caught.exception.code, code)


class SlimTest(unittest.TestCase):
    def test_only_seoul_known_kind_with_name_and_location(self):
        self.assertIsNotNone(slim_place(naru_place()))
        for bad in ({"region": "경기"}, {"region": None}, {"kind": "theme_park"}, {"location": None}, {"name": {"ko": "", "en": "x", "ja": None}},
                    {"location": {"lat": "37.5", "lng": 127}}, {"id": None}):
            with self.subTest(bad=bad):
                self.assertIsNone(slim_place(naru_place(**bad)))

    def test_contract_kinds(self):
        self.assertEqual(len(KINDS), 12)

    def test_image_https_only_and_thumbnail_falls_back(self):
        no_thumb = slim_place(naru_place(image={"url": "https://x.kr/a.jpg", "thumbnailUrl": None, "license": "Type1", "source": "s"}))
        self.assertEqual((no_thumb["thumbnail"], no_thumb["imageLicense"]), ("https://x.kr/a.jpg", "Type1"))
        for image in (None, {"url": "http://x.kr/a.jpg", "thumbnailUrl": None, "license": "Type1", "source": "s"}):
            place = slim_place(naru_place(image=image))
            self.assertEqual((place["image"], place["thumbnail"], place["imageLicense"]), ("", "", ""))

    def test_homepage_http_or_https_only(self):
        for link, kept in (("http://x.kr", True), ("https://x.kr/a?b=1", True), ("javascript:alert(1)", False), ("www.x.kr", False),
                           ("https://", False), ("http://x.kr y", False), ("ftp://x.kr", False), (7, False)):
            with self.subTest(link=link):
                place = slim_place(naru_place(homepage={"ko": link, "en": None, "ja": None}))
                self.assertEqual(place["texts"]["homepage"], {"ko": link} if kept else {})


class ServiceTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder, self.now, self.wall, self.calls = Path(folder.name), 1000.0, 1_798_000_000.0, 0
        self.items = [naru_place(), naru_place("hp-1", "park", "하늘공원", None), naru_place("hp-2", region="경기")]
        self.error = None
        printed = patch("builtins.print")
        self.printed = printed.start()
        self.addCleanup(printed.stop)

    def fetch(self, api_url, box):
        self.calls += 1
        self.assertEqual((api_url, box), ("https://naru.test", BOX))
        if self.error:
            raise self.error
        return self.items

    def service(self, api_url="https://naru.test", spawn=lambda job: job()):
        return FunPlacesService(FunPlacesConfig(api_url=api_url, cache_dir=self.folder), fetch=self.fetch, cache=CourseCache(self.folder),
                                wall=lambda: self.wall, monotonic=lambda: self.now, spawn=spawn)

    def pass_time(self, seconds):
        self.now += seconds
        self.wall += seconds

    def test_list_shape_and_language_fallback(self):
        body = self.service().places()
        self.assertEqual([place["id"] for place in body["places"]], ["hp-126535", "hp-1"])
        english = {"name": "N Seoul Tower"}
        self.assertEqual(body["places"][0], {
            "id": "hp-126535", "kind": "landmark", "lat": 37.5512, "lng": 126.9882, "thumbnail": "https://tong.visitkorea.or.kr/a_image3_1.jpg",
            "name": "남산서울타워", "i18n": {"en": english, "ja": english, "zh-Hans": english, "zh-Hant": english}})
        self.assertNotIn("i18n", body["places"][1])   # 외국어 글이 하나도 없으면 한국어
        self.assertEqual(body["attribution"], ["한국관광공사 TourAPI"])
        self.assertTrue(body["updatedAt"].endswith("+09:00"))

    def test_own_language_wins_over_english(self):
        self.items = [naru_place(name={"ko": "남산서울타워", "en": "N Seoul Tower", "ja": "Nソウルタワー"})]
        i18n = self.service().places()["places"][0]["i18n"]
        self.assertEqual((i18n["ja"]["name"], i18n["zh-Hans"]["name"]), ("Nソウルタワー", "N Seoul Tower"))

    def test_detail(self):
        place = self.service().detail("hp-126535")["place"]
        self.assertEqual((place["address"], place["overview"], place["imageLicense"]), ("서울특별시 용산구 남산공원길 105", "서울을 내려다보는 전망대", "Type3"))
        self.assertEqual(place["i18n"]["zh-Hant"], {"name": "N Seoul Tower", "overview": "An observatory"})   # 영문 주소가 없으면 뺀다 → 한국어
        self.assertIsNone(self.service().detail("hp-2"))   # 서울 밖

    def test_detail_homepage(self):
        self.items = [naru_place(homepage={"ko": "http://www.nseoultower.co.kr", "en": "https://www.nseoultower.co.kr/eng", "ja": None})]
        place = self.service().detail("hp-126535")["place"]
        self.assertEqual(place["homepage"], "http://www.nseoultower.co.kr")
        self.assertEqual({lang: words["homepage"] for lang, words in place["i18n"].items()},
                         dict.fromkeys(("en", "ja", "zh-Hans", "zh-Hant"), "https://www.nseoultower.co.kr/eng"))
        self.assertNotIn("homepage", self.service().places()["places"][0])   # 목록 응답은 그대로

    def test_detail_without_homepage_is_blank(self):
        for extra in ({}, {"homepage": None}, {"homepage": {"ko": None, "en": None, "ja": None}}):   # 첫째: 나루가 아직 칸을 안 줄 때
            with self.subTest(extra=extra):
                place = slim_place(naru_place(**extra))
                self.assertEqual(place["texts"]["homepage"], {})
        place = self.service().detail("hp-126535")["place"]
        self.assertEqual(place["homepage"], "")
        self.assertNotIn("homepage", place["i18n"]["en"])

    def test_homepage_is_kept_in_the_file(self):
        self.items = [naru_place(homepage={"ko": "http://www.nseoultower.co.kr", "en": None, "ja": None})]
        self.service().places()
        self.error = urllib.error.URLError("down")
        self.pass_time(REFRESH_SECONDS)
        self.assertEqual(self.service().detail("hp-126535")["place"]["homepage"], "http://www.nseoultower.co.kr")

    def test_old_file_without_homepage_still_answers(self):
        old = slim_place(naru_place())
        del old["texts"]["homepage"]
        CourseCache(self.folder).write("fun_places", {"savedAt": self.wall, "places": [old]})
        place = self.service().detail("hp-126535")["place"]
        self.assertEqual((self.calls, place["name"], place["homepage"]), (0, "남산서울타워", ""))

    def test_refreshes_every_six_hours(self):
        service = self.service()
        service.places()
        self.pass_time(REFRESH_SECONDS - 1)
        service.places()
        self.assertEqual(self.calls, 1)
        self.pass_time(1)
        service.places()
        self.assertEqual(self.calls, 2)

    def test_keeps_last_places_when_naru_fails_or_is_empty(self):
        service = self.service()
        before = service.places()
        for error, items in ((urllib.error.URLError("down"), []), (None, []), (None, [naru_place(region="경기")])):
            with self.subTest(error=error):
                self.error, self.items = error, items
                self.pass_time(REFRESH_SECONDS)
                calls = self.calls
                self.assertEqual(service.places(), before)
                self.pass_time(FAIL_SECONDS - 1)
                service.places()
                self.assertEqual(self.calls, calls + 1)   # 실패하면 10분 뒤에 다시
        restarted = self.service()   # 나루가 계속 안 되는 채로 다시 켜도 파일로 답한다
        self.assertEqual(restarted.places(), before)
        self.assertEqual(restarted.detail("hp-1")["place"]["name"], "하늘공원")

    def test_much_smaller_answer_does_not_replace_the_kept_places(self):
        self.items = [naru_place(f"hp-{number}") for number in range(100)]
        service = self.service()
        before = service.places()
        saved = (self.folder / "fun_places.json").read_bytes()
        self.items = self.items[:79]
        self.pass_time(REFRESH_SECONDS)
        self.assertEqual(service.places(), before)
        self.printed.assert_called_with("fun places: 받기 실패 SHRUNK 79/100", flush=True)
        self.assertEqual((self.folder / "fun_places.json").read_bytes(), saved)
        restarted = self.service()   # 다시 켜도 파일의 곳 수와 견준다
        self.assertEqual(restarted.places(), before)
        self.assertEqual((self.folder / "fun_places.json").read_bytes(), saved)

    def test_slightly_smaller_answer_is_a_normal_change(self):
        self.items = [naru_place(f"hp-{number}") for number in range(100)]
        service = self.service()
        service.places()
        self.items = self.items[:80]
        self.pass_time(REFRESH_SECONDS)
        service.places()
        self.assertEqual(len(service.places()["places"]), 80)
        self.assertEqual(len(self.service().places()["places"]), 80)

    def test_restart_waits_out_the_saved_age(self):
        self.service().places()
        self.pass_time(REFRESH_SECONDS - 10)
        restarted = self.service()
        self.assertEqual(len(restarted.places()["places"]), 2)
        self.assertEqual(self.calls, 1)
        self.pass_time(10)
        restarted.places()
        self.assertEqual(self.calls, 2)

    def test_first_failure_and_blank_url_answer_empty(self):
        self.error = urllib.error.HTTPError("https://naru.test/x", 404, "", None, None)
        body = self.service().places()
        self.assertEqual((body["ok"], body["places"], body["attribution"], body["updatedAt"]), (True, [], [], None))
        self.printed.assert_called_with("fun places: 받기 실패 404", flush=True)
        self.calls = 0
        self.service(api_url="").places()
        self.assertEqual(self.calls, 0)

    def test_broken_file_is_ignored(self):
        CourseCache(self.folder).write("fun_places", {"savedAt": self.wall, "places": [{"id": "hp-9"}]})
        self.assertEqual(len(self.service().places()["places"]), 2)

    def test_unwritable_cache_still_serves(self):
        with patch.object(CourseCache, "write", side_effect=OSError("full")):
            service = self.service()
            service.places()
        self.assertEqual(len(service.places()["places"]), 2)
        self.assertEqual(self.calls, 1)

    def test_one_fetch_at_a_time_and_never_waits(self):
        jobs = []
        service = self.service(spawn=jobs.append)
        self.assertEqual(service.places()["places"], [])
        service.places()
        self.assertEqual(len(jobs), 1)
        jobs[0]()
        self.assertEqual(len(service.places()["places"]), 2)


class RouteTest(unittest.TestCase):
    def test_routes(self):
        found = {"ok": True, "place": {"id": "hp-1"}}
        services = SimpleNamespace(fun_places=SimpleNamespace(places=lambda: {"ok": True, "places": []},
                                                              detail=lambda place_id: found if place_id == "hp-1" else None))
        self.assertEqual(routes.places(services, {}), ({"ok": True, "places": []}, 200))
        self.assertEqual(routes.detail(services, {"id": ["hp-1"]}), (found, 200))
        for query, code, status in (({}, "bad_place", 400), ({"id": ["x" * 101]}, "bad_place", 400), ({"id": ["hp-2"]}, "unknown_place", 404)):
            body, got = routes.detail(services, query)
            self.assertEqual((body["error"]["code"], got), (code, status))


if __name__ == "__main__":
    unittest.main()
