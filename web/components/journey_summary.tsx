// 길찾기 결과 위 접힌 요약 줄(출발 · 도착 — 누르면 그 끝을 장소 검색으로 바꾼다). props 만 받아 그린다
import type { JourneySummaryView } from '../lib/journey-ui.mts';

const SWAP = <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4v16M4 8l4-4 4 4M16 20V4M12 16l4 4 4-4"/></svg>;

export function JourneySummary({ summary, onEnd, onSwap }:{ summary:JourneySummaryView | null; onEnd(which:'from' | 'to'):void; onSwap?():void }) {
  return <div class="jsum" id="jSum" role="group" aria-label={summary?.aria}>{summary && <span class="jsum-trip">
    <button type="button" class="jsum-end" aria-label={`출발 ${summary.from} 바꾸기`} onClick={() => onEnd('from')}><i class="jdot from"></i><b>{summary.from}</b></button>
    <button type="button" class="jsum-end" aria-label={`도착 ${summary.to} 바꾸기`} onClick={() => onEnd('to')}><i class="jdot to"></i><b>{summary.to}</b></button>
  </span>}{summary && onSwap && <button type="button" class="jsum-swap" id="jSwap" aria-label="출발지와 도착지 바꾸기" title="바꾸기" onClick={onSwap}>{SWAP}</button>}</div>;
}
