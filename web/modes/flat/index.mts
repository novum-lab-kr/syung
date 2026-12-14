// 평면 모드: 카카오맵처럼 위에서 똑바로 내려다보는 2D 지도 — 배터리 · 길찾기용 가벼운 모습(2026-12-14 사용자).
// 다른 것만 적는다: 기울기 0 고정(map.view — 켤 때 북쪽을 위로, 손가락 회전은 그대로 · 본체 syncView), 3D 건물 끄고 바닥 윤곽만(map.buildings3d),
// 열차 · 버스는 노선 · 버스 종류 색 점 + 흰 화살표(가는 쪽 — trains.look · buses.look 'dot')
import { tr } from '../../i18n/index.mts';
export default {
  id: 'flat',
  label: tr('평면'),
  settings: {
    map: { view: 'flat', buildings3d: false },
    trains: { look: 'dot' },
    buses: { look: 'dot' },
  },
};
