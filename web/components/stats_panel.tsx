// 내 정보 부품: 내 통계 — 숫자 칸 네 개 · 날짜별 막대 · 예상 교통비. props 만 받는다(받기는 화면 user/account.mts).
import { locale, tr } from '../i18n/index.mts';
export interface Stats {
  daysTogether:number; tickets:number; weeklyRides:number; recent:{ days:number; openDays:number; route:number; ticket:number };
  daily:{ day:string; open:number; route:number; ticket:number }[];
  fare:{ month:string; total:number; skipped:number; reasons:Record<string, number>; tickets:{ name:string; fare:number; rides:number; monthly:number }[] };
}

const FARE_REASONS:Record<string, string> = { route: tr('고른 경로가 없는 승차권'), distance: tr('공식 거리 자료가 없는 노선'), outside: tr('수도권 밖 구간'),
  extra: tr('추가 운임 노선(신분당선 · 의정부경전철 · 공항철도 영종 구간)'), bus: tr('요금 · 거리 자료가 없는 버스'), none: tr('전철 · 버스를 타지 않는 승차권') };
const won = (count:number) => tr('{won}원', { won: count.toLocaleString(locale()) });

export const StatCell = ({ value, label }:{ value:string; label:string }) => <div class="st-cell"><b>{value}</b><small>{label}</small></div>;

export function StatsPanel({ stats }:{ stats:Stats }) {
  const most = Math.max(1, ...stats.daily.map(day => day.open + day.route + day.ticket)), fare = stats.fare, [, month] = fare.month.split('-').map(Number);
  const why = Object.entries(fare.reasons).map(([key, count]) => `${FARE_REASONS[key] || key} ${tr('{n}장', { n: count })}`).join(' · ');
  return <>
    <div class="st-grid"><StatCell value={tr('{n}일', { n: stats.daysTogether })} label={tr('함께한 날')} /><StatCell value={tr('{n}장', { n: stats.tickets })} label={tr('승차권')} />
      <StatCell value={tr('{n}일', { n: stats.recent.openDays })} label={tr('최근 {days}일 슝 연 날', { days: stats.recent.days })} /><StatCell value={tr('{n}번', { n: stats.recent.route })} label={tr('최근 {days}일 길찾기', { days: stats.recent.days })} /></div>
    <div class="st-bars" role="img" aria-label={tr('최근 {days}일 날짜별 사용 횟수', { days: stats.recent.days })}>{stats.daily.map(day => {
      const count = day.open + day.route + day.ticket, [, dayMonth, date] = day.day.split('-').map(Number);
      return <i style={`height:${count ? Math.max(8, Math.round(count / most * 100)) : 0}%`} title={tr('{month}월 {day}일 · {n}번', { month: dayMonth ?? '', day: date ?? '', n: count })}></i>;
    })}</div>
    <p class="st-note">{tr('한 주에 타는 횟수 {rides}번 · 승차권 본 횟수 {seen}번(최근 {days}일)', { rides: stats.weeklyRides, seen: stats.recent.ticket, days: stats.recent.days })}</p>
    {stats.tickets ? <div class="st-fare"><div class="st-fare-top"><span>{tr('{month}월 예상 교통비', { month: month ?? '' })}</span><b>{won(fare.total)}</b></div>
      <p class="st-note">{tr('승차권대로 다 탄다고 가정한 예상이에요')}</p>
      {fare.tickets.length > 0 && <ul class="st-fare-list">{fare.tickets.map(ticket => <li><span>{ticket.name}</span><small>{`${won(ticket.fare)} × ${tr('{n}번', { n: ticket.rides })}`}</small><b>{won(ticket.monthly)}</b></li>)}</ul>}
      {fare.skipped ? <p class="st-skip">{`${tr('{n}장 계산 못 함', { n: fare.skipped })}${why ? ` — ${why}` : ''}`}</p> : null}
      <p class="st-note">{tr('교통카드 어른 요금 · 고른 경로 거리 기준이에요. 갈아타는 시간 · 정기권 · 공휴일은 넣지 않았어요.')}</p></div> : null}
  </>;
}
