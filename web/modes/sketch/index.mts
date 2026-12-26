// 스케치 모드: 심시티 도시를 펜 스케치로 — 종이 바탕 · 또렷한 펜 선 · 옅은 파스텔 색 · 손글씨 이름.
// 다른 것만 적는다: 도시 팩(style.mts). 땅 종이결 · 펜 길은 ground.mts, 건물 펜 선은 web/city/watercolor_skin.mts, 나무 그림은 팩 props.toy.sketch(web/city/watercolor_trees.mts).
// 노선 · 열차 · 승강장 · 역 이름 · 지도 글자의 그림체는 strokes.mts(셰이더 마지막 색) · labels.mts(글꼴 · 이름표) — 호선 색은 원래 값 그대로.
import { SKETCH_DELTA } from './style.mts';
import type { ModeDefinition } from '../merge.mts';
import { tr } from '../../i18n/index.mts';

export default {
  id: 'sketch',
  from: 'simcity',
  label: tr('스케치'),
  // shops: 가게 이름 없음(그림이 어수선해진다). zoomOutBasic: 축소해도 기본 지하철 모습으로 안 바꾼다(심시티만 — 2026-11-27 사용자 답)
  settings: { map: { shops: false }, city: { zoomOutBasic: false, pack: SKETCH_DELTA } },
} as ModeDefinition;
