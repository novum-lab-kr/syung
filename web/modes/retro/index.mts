// 레트로 모드: 심시티 도시를 도트로 — 아이소메트릭 거리(빽빽한 차 · 사람 · 나무, 검은 윤곽) + 16비트 RPG 마을(잔디 · 기와지붕 · 따뜻한 색).
// 다른 것만 적는다: 도트(map.pixel — 지도 · 열차 캔버스를 큰 도트 + 색표 · 먹선), 도시 팩(잔디 · 아스팔트 · 따뜻한 벽 · 기와 경사 지붕 — style.mts)
// 시야각을 좁혀(map.fov 12°) 원근이 거의 없는 아이소메트릭 시점, 켤 때 45° 대각선으로 돌린다(본체). 나무 · 차도 팩에서 빽빽하게(행님 2026-10-22, 시안 look3d '레트로').
import { RETRO_DELTA } from './style.mts';
import { VILLAGE_DELTA } from './village.mts';
import { useRetroSigns } from './signs.mts';
import { usePlaceNames } from './place_names.mts';
import { mergeSettings } from '../merge.mts';
import { tr } from '../../i18n/index.mts';
// city.zoomOutBasic: 축소하면 기본 지하철은 심시티만(2026-11-27 사용자 답 '심시티만') — 심시티에서 물려받은 참을 끈다
const SETTINGS = {
  map: { pixel: { enabled: true, size: 2 }, fov: 12, shops: false },   // 지도 · 열차를 큰 도트로(크기 · 팔레트 · 윤곽은 기본 모드 map.pixel), 좁은 시야각. shops: 가게 이름과 건물 눌러 여는 가게 목록 없음(2026-12-25 사용자 결정)
  city: { zoomOutBasic: false, groundTexture: true, pack: RETRO_DELTA },   // 16비트 마을 색 · 경사 지붕
};
useRetroSigns();   // 역 이름표: 도트 말풍선
usePlaceNames();   // 장소 이름: 도트 글씨
export default {
  id: 'retro',
  from: 'simcity',
  label: tr('레트로'),
  settings: mergeSettings(SETTINGS, { city: { pack: VILLAGE_DELTA } }),   // 바탕 팩 위에 게임 마을(큰 창 · 크림 벽 · 큰 지붕 · 흙길)
};
