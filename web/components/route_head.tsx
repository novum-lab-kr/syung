// 경로 선택 머리말(#129): 왼쪽 달력 날짜 | 오른쪽 '출발지에서 → 도착지까지 → 시각 출발'(목적지가 제목). props 만 받아 그린다
import { tr, trPieces } from '../i18n/index.mts';
export interface RouteWhen { month:number; day:number; weekday:string; time:string }

export function RouteHead({ when, from, to }:{ when:RouteWhen | null; from:string | undefined; to:string | undefined }) {
  return <div class="rt-sum">{when && <div class="rt-cal" id="routeWhen" aria-label={tr('{month}월 {day}일 {weekday}', { month: when.month, day: when.day, weekday: when.weekday })}><span class="rt-month">{tr('{month}월', { month: when.month })}</span><b class="rt-day">{when.day}</b><span class="rt-wd">{when.weekday}</span></div>}
    <div class="rt-trip"><p class="rt-origin">{trPieces('{place}에서', {}, { place: <b id="routeFrom">{from}</b> })}</p>
      <p class="rt-dest">{trPieces('{place}까지', {}, { place: <b id="routeTo">{to}</b> }).map(part => typeof part === 'string' ? <span class="rt-to-sfx">{part}</span> : part)}</p>
      {when && <p class="rt-time"><b>{tr('{time} 출발', { time: when.time })}</b><span>{tr('이 시각 출발 기준으로 찾은 경로')}</span></p>}</div></div>;
}
