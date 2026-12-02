"""길찾기 지하철 갈아타기 초: 바로 앞도 지하철이고 같은 역에서 갈아타는 구간(type ride)에 탐색이 더한 갈아타기 초(transfer)를 싣는다.

2026-12-02 22:00 군자 7호선 → 5호선: 응답에 분 단위 시각(departs · arrives)만 있어 웹이 갈아타기 걷기를
실제 환승(63초)보다 크게(분 잘림 + 여유) 잡고, 곧 들어올 열차를 「못 탐」으로 숨겼다(사용자 결정 「서버가 정확한 초를 줌」).
탐색 자료(지하철)는 git 에 있는 것을 그대로 쓴다.
"""

import unittest
from datetime import datetime

from server.clock import KST
from server.services import journey_graph as graph

NOW = datetime(2026, 12, 2, 22, 0, tzinfo=KST)
SUBWAY = frozenset({"subway"})


def sid(line: str, name: str) -> int:
    return graph.BY_NAME[(line, graph._key(name))]


def node(line: str, name: str) -> tuple[tuple[str, int], tuple[int, int, str, float, float]]:
    st = graph.STATIONS[sid(line, name)]
    return ("at", st["id"]), (0, 0, "", st["lat"], st["lon"])


class TransferSecondsTest(unittest.TestCase):
    def test_gunja_7_to_5_carries_station_transfer(self):
        start, goal = dict([node("7호선", "어린이대공원")]), dict([node("5호선", "아차산")])
        r = graph._search(NOW, start, goal, {}, graph.TIE_PENALTY, modes=SUBWAY)
        self.assertIsNotNone(r)
        rides = [leg for leg in r["legs"] if leg["type"] == "ride"]
        self.assertEqual([leg["line"] for leg in rides], ["7호선", "5호선"])
        gunja = str(sid("5호선", "군자"))
        self.assertEqual(graph._data["transfer"][gunja], 63)
        self.assertNotIn("transfer", rides[0])   # 첫 탈것은 갈아타기가 아니다
        self.assertEqual(rides[1]["transfer"], 63)
        self.assertIsInstance(rides[1]["transfer"], int)

    def test_no_transfer_without_change(self):
        start, goal = dict([node("5호선", "군자")]), dict([node("5호선", "아차산")])
        r = graph._search(NOW, start, goal, {}, graph.TIE_PENALTY, modes=SUBWAY)
        self.assertIsNotNone(r)
        self.assertTrue(all("transfer" not in leg for leg in r["legs"]))


if __name__ == "__main__":
    unittest.main()
