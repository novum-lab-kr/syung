// 문화행사 자세히 보기: 화면 가운데 모달(2026-11-29 사용자 「모달 팝업」) — 오늘 문화행사 목록 줄 · 지도 행사 점 둘 다 이 모양 하나로 연다.
// 틀은 로그인 · 열차 바꾸기 확인 팝업과 같은 레이어 팝업(LayerSheet · 바깥 .login-sheet — ride_card.tsx SwapAsk 처럼 그린 뒤 open · Esc · 가림막 누르면 닫기). 휴대폰에서도 가운데(.event-modal).
// 그림 크게(오른쪽 위 모서리에 작은 닫기 X 를 반투명 바탕으로 겹쳐 올림 · 그림이 오는 동안은 그 칸 바탕에, 없거나 못 받으면 그 자리에 슝 새싹 얼굴 — 2026-11-29 사용자 「B」) · 이름 · 분류 칩 · 장소 · 날짜 · 요금 → 맨 아래 단추 두 개 나란히(좁으면 위아래): 「가는 길」(노랑 주 · 길 그림) · 「행사 홈페이지」(닫기 X 와 같은 연한 바탕 보조 · 바깥 링크 그림 · 링크 있을 때 새 창).
// 글자 셈은 map/events.mts eventModalView — 이 파일은 그리기만. 글자 · 주소는 텍스트 · 속성으로만(innerHTML 안 씀). 열기 · 닫기 · 가는 길은 본체.
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { EventModalView } from '../map/events.mts';
import { EXTERNAL, ROUTE } from './icons.tsx';
import { LayerSheet } from './layer_sheet.tsx';

export interface EventModalProps { view:EventModalView; onRoute:()=>void; onClose:()=>void }

const CLOSE = <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>;

export function EventModal({ view, onRoute, onClose }:EventModalProps) {
  const [open, setOpen] = useState(false), [broken, setBroken] = useState(false), closeBtn = useRef<HTMLButtonElement>(null);
  const hasImage = Boolean(view.image) && !broken;
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpen(true));
    closeBtn.current?.focus({preventScroll: true});
    const key = (event:KeyboardEvent) => { if (event.key === 'Escape') { event.stopImmediatePropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', key, true); };
  }, []);
  const facts = [['장소', view.venue], ['날짜', view.date], ['요금', view.fee]].filter(([, text]) => text);
  return <div class={`login-sheet event-modal${open ? ' open' : ''}`} onClick={event => { if ((event.target as HTMLElement).classList.contains('login-scrim')) onClose(); }}>
    <LayerSheet labelledBy="eventModalTitle">
      <div class="em-media">
        {hasImage ? <img class="em-img" src={view.image} alt="" decoding="async" referrerpolicy="no-referrer" onError={() => setBroken(true)} /> : <div class="em-face" aria-hidden="true"></div>}
        <button type="button" class="profile-x em-x" aria-label="닫기" ref={closeBtn} onClick={onClose}>{CLOSE}</button>
      </div>
      <h2 id="eventModalTitle" class="em-name">{view.name}</h2>
      {view.kind && <span class="em-kind">{view.kind}</span>}
      {facts.length > 0 && <dl class="em-facts">{facts.map(([label, text]) => <div><dt>{label}</dt><dd>{text}</dd></div>)}</dl>}
      <div class="em-do">
        <button type="button" class="sy-btn sy-btn-primary em-route" onClick={onRoute}>{ROUTE}<span>가는 길</span></button>
        {view.link && <a class="sy-btn em-link" href={view.link} target="_blank" rel="noopener noreferrer">{EXTERNAL}<span>행사 홈페이지</span></a>}
      </div>
    </LayerSheet>
  </div>;
}

export const drawEventModal = (box:HTMLElement, props:EventModalProps):void => render(<EventModal {...props} />, box);
export const clearEventModal = (box:HTMLElement):void => render(null, box);
