// 색 펜 모드: 심시티 도시를 흰 종이 위 색 펜 그림으로 — 검은 펜 건물(빗금 그늘) · 초록/분홍 펜 나무 · 파란 물결 · 노선 색 잉크 · 손글씨 이름.
// 다른 것만 적는다: 도시 팩(style.mts). 그리는 코드는 스케치 · 수채화와 같이 쓴다(팩 watercolor.lines · props.toy.sketch:'ink' 갈래) —
// 땅 물결 · 펜 길 web/modes/sketch/ground.mts, 건물 빗금 web/city/watercolor_skin.mts, 나무 web/city/watercolor_trees.mts, 노선 · 열차 web/modes/sketch/strokes.mts('ink'), 이름표 · 혼잡도 빗금 labels.mts.
import { COLORPEN_DELTA } from './style.mts';
import type { ModeDefinition } from '../merge.mts';
import { tr } from '../../i18n/index.mts';

export default {
  id: 'colorpen',
  from: 'simcity',
  label: tr('스케치'),   // 메뉴의 「스케치」 — 옛 펜 스케치(sketch)와 이름이 같다(그쪽은 앱만 켠다)
  // shops · zoomOutBasic: 스케치와 같다(가게 이름 없음 · 축소해도 기본 지하철 모습으로 안 바꾼다)
  settings: { map: { shops: false }, city: { zoomOutBasic: false, pack: COLORPEN_DELTA } },
} as ModeDefinition;
