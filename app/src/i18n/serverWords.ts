// 서버가 한국어 값으로 보내는 낱말 중 화면에 그대로 보이는 것 — 값은 비교 · 저장에 그대로 쓰고, 보일 때만 바꾼다.
// 길 이름표: server/services/journey_graph.py 의 tags(가장 빠른 길 · 환승 적은 길 · 덜 걷는 길 · 걸어가기). 모르는 값은 그대로 보인다.
import { t, type TextKey } from './t';

const ROUTE_TAGS: Readonly<Record<string, TextKey>> = {
  '가장 빠른 길': 'routeTag.fastest',
  '환승 적은 길': 'routeTag.fewestTransfers',
  '덜 걷는 길': 'routeTag.leastWalking',
  '걸어가기': 'routeTag.walk',
  '저장한 경로': 'routeTag.saved',   // 서버 말이 아니라 account/ticketStart.ts 가 붙인다
};

export function routeTagText(tag: string): string {
  const slower = /^가장 빠른 길보다 (\d+)분 더$/.exec(tag);   // account/ticketStart.ts savedFirst
  if (slower) return t('routeTag.slower', { n: Number(slower[1]) });
  const key = ROUTE_TAGS[tag];
  return key ? t(key) : tag;
}
