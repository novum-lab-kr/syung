// 심시티 모드: 기본 위에 미니어처 도시(고가 · 건물 · x-ray). 다른 것만 적는다 — 설정 키는 4단계 커밋마다 옮겨 온다.
import { tr } from '../../i18n/index.mts';
export default {
  id: 'simcity',
  from: 'basic',
  label: tr('심시티'),
  settings: {
    map: { paletteKind: 'city' },   // 지도 색 위에 도시 땅 색
    city: { enabled: true, xray: true, heritage: true, zoomOutBasic: true, realRoads: true, lowRise: { maxHeightM: 14 } },   // lowRise: 국토부 저층 주택(4층쯤 · 14 m 미만)은 17 → 17.5 에서 나타난다 — 촘촘해 #334 뒤 16.5 화면이 어두워졌다(군자 160.6 → 144.2 · 숨기면 156.1, 2026-12-13 사용자 「확대했을 때만 보이게」)   // zoomOutBasic: 멀리 축소하면 지하철은 기본 모드 모습(2026-11-27 행님 '축소하면 기본 지하철로')   // heritage: 문화유산 모델(광화문 · 궁 · 동상)을 넣는 모드 — 나라 모드는 끈다   // 역 · 열차를 가린 건물은 유리로
    track: { kind: 'viaduct' },   // 고가 위(승강장은 기본처럼 선로를 따라 휘는 띠 — 2026-10-11 행님 '기본 베이스에 맞춰져야')
    trains: { body: 'slim' },   // 고가 상판 폭에 맞춘 가는 몸
    buses: { size: 'ground' },   // 버스를 도시 차처럼 땅 위 크기로 — 화면 크기를 지키면 축소할수록 커져 줌 15 에서 몸 길이 약 113 m 였다(2026-12-14 사용자 「화면 축소하면 버스크기가 어마어마해지네」)
    me: { look: 'builder' },   // 내 위치: 안전모 쓴 꼬마 건설 반장(2026-10-22 행님: 모드마다 다른 캐릭터)
  },
};
