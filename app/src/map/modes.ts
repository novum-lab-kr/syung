// 모드 id → 화면 이름. 값은 웹 web/modes/<모드>/index.mts 의 label 그대로(다리 ready.modes 는 id 만 준다). 모르는 id 는 id 그대로 보인다
import { t, type TextKey } from '../i18n/t';

const LABELS: Record<string, TextKey> = {
  basic: 'mode.basic',
  flat: 'mode.flat',
  simcity: 'mode.simcity',
  joseon: 'mode.joseon',
  coaster: 'mode.coaster',
  retro: 'mode.retro',
  sketch: 'mode.sketch',
  colorpen: 'mode.sketch',   // 메뉴의 「스케치」 — 웹 label 도 스케치
  watercolor: 'mode.watercolor',
  terran: 'mode.terran',
  zerg: 'mode.zerg',
  protoss: 'mode.protoss',
  greece: 'mode.greece',
  netherlands: 'mode.netherlands',
  paris: 'mode.paris',
  egypt: 'mode.egypt',
};

export const modeLabel = (id: string): string => {
  const key = LABELS[id];
  return key ? t(key) : id;
};
