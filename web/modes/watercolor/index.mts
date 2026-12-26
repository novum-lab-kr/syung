// 수채화 모드: 심시티 도시를 물감으로 — 회녹색 땅의 번짐 · 가장자리에 고인 물감 · 겹친 붓질 · 종이결. 펜 선은 쓰지 않는다(펜은 스케치 모드).
// 다른 것만 적는다: 도시 팩(style.mts). 그리는 코드는 스케치와 같이 쓴다(팩 watercolor · props.toy.sketch:'paint' · road:'brush' 갈래) —
// 땅 번짐 · 붓 길 web/modes/sketch/ground.mts, 건물 칠 web/city/watercolor_skin.mts, 나무 web/city/watercolor_trees.mts, 노선 · 열차 web/modes/sketch/strokes.mts, 이름표 labels.mts.
import { WATERCOLOR_DELTA } from './style.mts';
import type { ModeDefinition } from '../merge.mts';
import { tr } from '../../i18n/index.mts';

export default {
  id: 'watercolor',
  from: 'simcity',
  label: tr('수채화'),
  // shops · zoomOutBasic: 스케치와 같다(가게 이름 없음 · 축소해도 기본 지하철 모습으로 안 바꾼다)
  settings: { map: { shops: false }, city: { zoomOutBasic: false, pack: WATERCOLOR_DELTA } },
} as ModeDefinition;
