// 문화행사 분류 표(웹 web/map/events.mts EVENT_KINDS · KIND_OF · EVENT_LOOK 와 같은 값): 분류 이름 · 색 · 그림 조각. 칩 · 목록 · 행사 창 · 역 시트 카드가 같이 쓴다.
import { liveText } from '../i18n/names';
import { LANG, t } from '../i18n/t';
export type EventKind = 'all' | 'exhibit' | 'program' | 'stage' | 'film' | 'festival';
export const EVENT_KINDS: { id: EventKind; name: string }[] = [
  { id: 'all', name: t('eventKind.all') }, { id: 'exhibit', name: t('eventKind.exhibit') }, { id: 'program', name: t('eventKind.program') }, { id: 'stage', name: t('eventKind.stage') }, { id: 'film', name: t('eventKind.film') }, { id: 'festival', name: t('eventKind.festival') },
];
const KIND_OF: Record<string, EventKind> = { '전시/미술': 'exhibit', '교육/체험': 'program', '콘서트': 'stage', '클래식': 'stage', '국악': 'stage', '뮤지컬/오페라': 'stage', '연극': 'stage', '무용': 'stage', '독주/독창회': 'stage', '영화': 'film' };
export function eventKind(category: string): EventKind | '' {
  const name = category.trim();
  if (name.startsWith('축제')) return 'festival';
  return Object.hasOwn(KIND_OF, name) ? KIND_OF[name] ?? '' : '';
}

// 24칸 기준 그림 조각(stroke · fill) — react-native-svg 로 그린다
export interface EventIconPart { d: string; fill?: boolean }
export type EventLookId = Exclude<EventKind, 'all'> | 'etc';
export const EVENT_LOOK: Record<EventLookId, { name: string; color: string; icon: EventIconPart[] }> = {
  exhibit: { name: t('eventKind.exhibit'), color: '#7048e8', icon: [{ d: 'M4 5h16v14H4z' }, { d: 'M4 18l5.5-6 4 4 2.5-2.5 4 4.5z', fill: true }] },
  program: { name: t('eventKind.program'), color: '#0c9a7a', icon: [{ d: 'M15 4l5 5L9 20H4v-5z' }, { d: 'M12.5 6.5l5 5' }] },
  stage: { name: t('eventKind.stage'), color: '#e8467c', icon: [{ d: 'M9 17V6l11-2.5v11' }, { d: 'M9 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 14.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', fill: true }] },
  film: { name: t('eventKind.film'), color: '#2f5bd3', icon: [{ d: 'M3.5 5.5h17v13h-17z' }, { d: 'M10 8.8v6.4l5.2-3.2z', fill: true }] },
  festival: { name: t('eventKind.festival'), color: '#e8590c', icon: [{ d: 'M6 21V3.5' }, { d: 'M6 4h13l-3.5 4.5L19 13H6z', fill: true }] },
  etc: { name: t('eventKind.etc'), color: '#6b7280', icon: [{ d: 'm12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z', fill: true }] },
};
export const eventLookId = (kind: EventKind | ''): EventLookId => (kind === '' || kind === 'all' ? 'etc' : kind);
// 화면에 보이는 분류 글자: 자료 글 표에 없는 분류(「축제-기타」 등 뒤가 늘어난다)는 외국어 화면이면 축제 · 기타로(웹 eventKindLabel)
export function eventKindLabel(category: string): string {
  const shown = liveText(category);
  if (LANG === 'ko' || shown !== category || !/[가-힣]/.test(category)) return shown;
  return EVENT_LOOK[eventKind(category) === 'festival' ? 'festival' : 'etc'].name;
}
export const eventKindColor = (category: string): string => EVENT_LOOK[eventLookId(eventKind(category))].color;

