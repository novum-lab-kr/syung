// 롤러코스터 모드: 심시티 도시 위 공원(언덕 선로 · 88열차 · 놀이기구 · 1인칭). 다른 것만 적는다 — 설정 키는 4단계 커밋마다 옮겨 온다.
import { tr } from '../../i18n/index.mts';
export default {
  id: 'coaster',
  from: 'simcity',
  label: tr('롤러코스터'),
  settings: {
    map: { paletteKind: 'park-city', verticalGradient: false },   // 파스텔 공원 색, 건물은 고른 색(고층 · 랜드마크는 심시티 그대로 — 놀이기구는 공원 안, 2026-10-11 행님) · 건물 자료는 바탕 지도 그대로(2026-12-15 결정 D2)
    city: { xray: false, tone: 'coaster', lampPool: null, zoomOutBasic: false },   // zoomOutBasic: 축소하면 기본 지하철은 심시티만(2026-11-27 사용자 답) — 공원에서는 건물을 유리로 안 바꾸고, 차분한 공원 톤(팩 modes.coaster)
    // 언덕 길(승강장은 기본 · 심시티처럼 선로를 따라). platformHideZoom: 선로가 띠 하나로 보이는 줌에서는 땅 위 승강장 막대를 숨긴다 —
    // 상판이 나오는 줌(고가 팩 lod.deck[0]) ~ 15.4. 레일이 보이기 시작하는 줌(gapTrack.lineTopZoom)은 2026-12-25 더 축소 쪽으로 옮겼지만 막대 숨기기는 그대로 둔다(사용자)
    track: { kind: 'coaster', platformHideZoom: [13.6, 15.4] },
    trains: { look: 'coaster88', predictStops: 99, timeWarp: true, farCars: { cars: 2, zoom: 15.4, ease: 0.8 }, carFit: { ratio: 0.62, zoom: [13.7, 14.0] } },   // 88열차 칸, 다음 자료까지 계속 달리고, 배속
    park: { enabled: true,   // 공원 켜기(자료는 기본 모드 park.style)
      // 랜드마크 대관람차(2026-10-11 행님: 롤코에 관람차 랜드마크처럼 엄청 큰 거 하나): 상암 하늘공원 — 서울시가 지름 180 m 대관람차 '서울링'을 세우려는 자리
      landmarkRides: [{ kind: 'ferris', lngLat: [126.8853, 37.5682], diameterM: 180, yawDeg: 20 }] },
    me: { look: 'visitor' },   // 내 위치: 풍선 든 놀이공원 아이(2026-10-22 행님)
    sun: { light: 'park' },   // 공원의 따뜻한 빛(밤에 푸른 기 없이)
  },
};
