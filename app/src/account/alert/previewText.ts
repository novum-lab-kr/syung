// 시트의 알림 미리보기 글 — 서버가 보내는 글(services/commute_alert.py notice)과 같은 꼴. 열차 자리는 보기용 값(○○역 · 8정거장)이다 —
// 진짜 역 이름을 적으면 다른 노선이거나 타는 역과 같을 때 말이 안 된다(앱에는 역 차례 자료가 없다).
import { lineName, stationName } from '../../i18n/names';
import { LANG, t } from '../../i18n/t';
import type { Ticket } from '../api';

const EXAMPLE_STATION = '○○';
const EXAMPLE_STOPS = 8;

function station(name: string): string {
  const plain = name.replace(/\s*\([^)]*\)/g, '').trim() || name;
  const said = LANG === 'ko' ? plain : stationName(plain);
  // 이름이 이미 역 · Station · 駅 · 站 으로 끝나면 다시 붙이지 않는다(서버 i18n.station_place 와 같게)
  const suffix = t('alert.station', { name: '' }).trim().toLowerCase();
  return said.toLowerCase().endsWith(suffix) ? said : t('alert.station', { name: said });
}

export function previewText(ticket: Pick<Ticket, 'name' | 'depart' | 'route'>, before: number): { title: string; body: string } {
  const name = ticket.name.trim() || t('tickets.title');
  // 서버처럼 처음 타는 것이 지하철일 때만 열차 자리를 말한다(버스가 먼저거나 길을 아직 안 골랐으면 시각만)
  const first = ticket.route?.legs.find(leg => leg.type !== 'walk');
  if (first?.type !== 'ride') return { title: t('alert.previewSoon', { name, n: before }), body: t('alert.previewLeave', { at: ticket.depart }) };
  const away = t('alert.previewAway', { station: station(first.from), n: EXAMPLE_STOPS, line: lineName(first.line) });
  return { title: t('alert.previewHere', { station: station(EXAMPLE_STATION) }), body: `${away}\n${t('alert.previewNamed', { name, at: ticket.depart })}` };
}
