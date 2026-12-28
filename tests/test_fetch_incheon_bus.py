"""인천 버스 노선 받기(pipeline/fetch_incheon_bus.py) — 바깥을 부르지 않고 가짜 응답으로 본다."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
import fetch_incheon_bus as incheon  # noqa: E402

BROKEN = (b"<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>HTTP_ERROR</errMsg><returnReasonCode>04</returnReasonCode>"
          b"</cmmMsgHeader></OpenAPI_ServiceResponse>")


def reply(items, total=None, code="0"):
    body = "".join("<itemList>" + "".join(f"<{k}>{v}</{k}>" for k, v in item.items()) + "</itemList>" for item in items)
    return (f"<ServiceResult><comMsgHeader/><msgHeader><resultCode>{code}</resultCode><totalCount>{len(items) if total is None else total}</totalCount>"
            f"</msgHeader><msgBody>{body}</msgBody></ServiceResult>").encode()


STOP = {"BSTOPID": "169000096", "BSTOPNM": "강화터미널", "BSTOPSEQ": "1", "POSX": "155069.958606", "POSY": "470909.093441"}


class Fetch(unittest.TestCase):
    def test_errors_with_http_200_are_not_data(self):
        for body in (BROKEN, reply([STOP], code="99"), reply([], 0), reply([STOP], 2), b"<html", b""):
            with self.assertRaises(incheon.IncheonError):
                incheon.everything(lambda name, asked, body=body: body if asked["pageNo"] == "1" else reply([], 2), "x", {})

    def test_reads_every_page(self):
        pages = {"1": reply([{"A": "1"}, {"A": "2"}], 3), "2": reply([{"A": "3"}], 3)}
        self.assertEqual([row["A"] for row in incheon.everything(lambda name, asked: pages[asked["pageNo"]], "x", {})], ["1", "2", "3"])

    def test_stops_on_error_without_saving_and_resumes(self):
        asked_routes, broken = [], True

        def get(name, asked):
            if name == "getBusRouteNo":
                return reply([{"ROUTEID": "165000001"}, {"ROUTEID": "165000002"}])
            asked_routes.append(asked["routeId"])
            return BROKEN if broken and asked["routeId"].endswith("2") else reply([STOP])

        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder)
            with self.assertRaises(incheon.IncheonError):
                incheon.collect(get, out)
            self.assertEqual([p.name for p in (out / "stops").iterdir()], ["165000001.json"])
            broken = False
            self.assertEqual(incheon.collect(get, out), {"routes": 2, "fetched": 1, "empty": []})
            self.assertEqual(asked_routes, ["165000001", "165000002", "165000002"])

    def test_route_without_stops_is_reported_not_saved(self):
        def get(name, asked):
            if name == "getBusRouteNo":
                return reply([{"ROUTEID": "1"}, {"ROUTEID": "2"}])
            return reply([], 0) if asked["routeId"] == "1" else reply([STOP])

        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(incheon.collect(get, Path(folder)), {"routes": 2, "fetched": 1, "empty": ["1"]})
            self.assertEqual([p.name for p in (Path(folder) / "stops").iterdir()], ["2.json"])

    def test_coordinates_match_ktdb(self):
        lat, lng = incheon.wgs84(155069.958606, 470909.093441)   # 가이드 예제 정류장 · KTDB BS_TAGO_ICB169000096
        self.assertAlmostEqual(lat, 37.739549, places=5)
        self.assertAlmostEqual(lng, 126.491047, places=5)


if __name__ == "__main__":
    unittest.main()
