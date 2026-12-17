// 길찾기 결과 위 접힌 요약 줄(출발 · 도착 — 누르면 그 끝을 장소 검색으로 바꾼다). props 만 받아 그린다
import { tr } from '../i18n/index.mts';
import type { JourneySummaryView } from '../lib/journey-ui.mts';
import { placeWords } from '../lib/place-name.mts';
import { KoName } from './place_search.tsx';

const SWAP = <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4v16M4 8l4-4 4 4M16 20V4M12 16l4 4 4-4"/></svg>;

export function JourneySummary({ summary, onEnd, onSwap }:{ summary:JourneySummaryView | null; onEnd(which:'from' | 'to'):void; onSwap?():void }) {
  const from = placeWords(summary?.from ?? ''), to = placeWords(summary?.to ?? '');
  return <div class="jsum" id="jSum" role="group" aria-label={summary?.aria}>{summary && <span class="jsum-trip">
    <button type="button" class="jsum-end" aria-label={tr('출발 {place} 바꾸기', { place: from.main })} onClick={() => onEnd('from')}><i class="jdot from"></i><b>{from.main}<KoName ko={from.ko} /></b></button>
    <button type="button" class="jsum-end" aria-label={tr('도착 {place} 바꾸기', { place: to.main })} onClick={() => onEnd('to')}><i class="jdot to"></i><b>{to.main}<KoName ko={to.ko} /></b></button>
  </span>}{summary && onSwap && <button type="button" class="jsum-swap" id="jSwap" aria-label={tr('출발지와 도착지 바꾸기')} title={tr('바꾸기')} onClick={onSwap}>{SWAP}</button>}</div>;
}
