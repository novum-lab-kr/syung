// 조선 모드: 심시티와 같은 도시를 조선 팩으로(흙바닥 · 기와집 · 수로 · 거북선 · 가마). 다른 것만 적는다 — 설정 키는 4단계 커밋마다 옮겨 온다.
import { JOSEON_DELTA } from './style.mts';
import { tr } from '../../i18n/index.mts';

// city.zoomOutBasic: 축소하면 기본 지하철은 심시티만(2026-11-27 사용자 답 '심시티만') — 심시티에서 물려받은 참을 끈다
export default {
  id: 'joseon',
  from: 'simcity',
  label: tr('조선'),
  settings: {
    city: { zoomOutBasic: false, pack: JOSEON_DELTA, groundTexture: true, life: { cars: false, crossings: false }, landmarks: 'wood-tower' },   // 도시 팩에서 조선만 다른 것(흙바닥 · 한옥 · 수로 …), 흙 질감, 차 · 횡단보도 없음, 나무 탑
    map: { exitLook: 'jangseung' },   // 출구 표지: 장승(관모에 노선색 띠, 몸통에 출구 번호) + 양쪽 횃불(2026-10-11 행님) · 건물 자료는 바탕 지도 그대로(국토부 + 겹치지 않는 OSM — 2026-12-15 결정 D2)
    trains: { look: 'fleet' },
    me: { look: 'seonbi' },   // 내 위치: 갓 쓴 꼬마 선비(2026-10-22 행님)
    buses: { look: 'palanquin', size: 'screen' },   // 버스 대신 가마(크기는 따로 맞춘 화면 크기 그대로 — 심시티의 ground 를 안 이어받는다)   // 열차 대신 배 선단(맨 앞 거북선)
    sun: { lowHouseM: 5 },   // 기와집 그림자(처마 · 지붕, 용마루 조금 아래). 한옥 고층 · 목탑은 실제 높이
  },
};
