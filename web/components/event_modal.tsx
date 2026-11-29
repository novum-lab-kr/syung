// 문화행사 자세히 보기: 화면 가운데 모달(2026-11-29 사용자 「모달 팝업」) — 오늘 문화행사 목록 줄 · 지도 행사 점 둘 다 이 모양 하나로 연다.
// 틀은 로그인 · 열차 바꾸기 확인 팝업과 같은 레이어 팝업(LayerSheet · 바깥 .login-sheet — ride_card.tsx SwapAsk 처럼 그린 뒤 open · Esc · 가림막 누르면 닫기). 휴대폰에서도 가운데(.event-modal).
// 그림은 정사각 칸에 잘리지 않게 전체 · 남는 곳은 같은 그림을 흐리게 깔고, 그림이나 오른쪽 아래 단추를 누르면 화면 가득 크게(누르거나 X · Esc 로 닫기 — Esc 는 크게 보기부터 · 2026-11-30 사용자 「다 보여줄 순 없나?」 → A + C).
// 그림 칸(오른쪽 위 모서리에 닫기 X 하나 — 바탕 원 없이 그림자만 · 2026-11-30 사용자 「닫기버튼 좀 심플하게」 · 그림이 오는 동안은 그 칸 바탕에, 없거나 못 받으면 그 자리에 슝 새싹 얼굴 — 2026-11-29 사용자 「B」) · 이름 · 분류 칩 · 장소 · 날짜 · 요금 → 맨 아래 단추 두 개 나란히(좁으면 위아래): 「가는 길」(노랑 주 · 길 그림) · 「행사 홈페이지」(연한 바탕 보조 · 바깥 링크 그림 · 링크 있을 때 새 창).
// 글자 셈은 map/events.mts eventModalView — 이 파일은 그리기만. 글자 · 주소는 텍스트 · 속성으로만(innerHTML 안 씀). 열기 · 닫기 · 가는 길은 본체.
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { EventModalView } from '../map/events.mts';
import { EXTERNAL, ROUTE } from './icons.tsx';
import { LayerSheet } from './layer_sheet.tsx';

export interface EventModalProps { view:EventModalView; onRoute:()=>void; onClose:()=>void }

const ZOOM = <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6"/></svg>;
const CLOSE = <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>;

export function EventModal({ view, onRoute, onClose }:EventModalProps) {
  const [open, setOpen] = useState(false), [broken, setBroken] = useState(false), [zoom, setZoom] = useState(false), closeBtn = useRef<HTMLButtonElement>(null);
  const zoomRef = useRef(zoom), zoomBtn = useRef<HTMLButtonElement>(null), zoomClose = useRef<HTMLButtonElement>(null);
  zoomRef.current = zoom;
  const hasImage = Boolean(view.image) && !broken;
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpen(true));
    closeBtn.current?.focus({preventScroll: true});
    const key = (event:KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      if (zoomRef.current) setZoom(false); else onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', key, true); };
  }, []);
  // 크게 보기를 열면 초점을 그 닫기로, 닫으면 크게 보기 단추로 돌려준다(키보드 · 화면 읽기)
  const zoomOpened = useRef(false);
  useEffect(() => {
    if (zoom) zoomClose.current?.focus({preventScroll: true});
    else if (zoomOpened.current) zoomBtn.current?.focus({preventScroll: true});
    zoomOpened.current = zoom;
  }, [zoom]);
  const facts = [['장소', view.venue], ['날짜', view.date], ['요금', view.fee]].filter(([, text]) => text);
  return <div class={`login-sheet event-modal${open ? ' open' : ''}`} onClick={event => { if ((event.target as HTMLElement).classList.contains('login-scrim')) onClose(); }}>
    <LayerSheet labelledBy="eventModalTitle">
      <div class={`em-media${hasImage ? ' has-img' : ''}`}>
        {hasImage && <img class="em-blur" src={view.image} alt="" aria-hidden="true" decoding="async" referrerpolicy="no-referrer" />}
        {hasImage ? <img class="em-img" src={view.image} alt="" decoding="async" referrerpolicy="no-referrer" onError={() => setBroken(true)} onClick={() => setZoom(true)} /> : <div class="em-face" aria-hidden="true"></div>}
        {hasImage && <button type="button" class="em-zoom-btn" aria-label="그림 크게 보기" ref={zoomBtn} onClick={() => setZoom(true)}>{ZOOM}</button>}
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
    {zoom && hasImage && <div class="em-zoom" role="dialog" aria-label="행사 그림 크게 보기" onClick={() => setZoom(false)}>
      <img src={view.image} alt={view.name} decoding="async" referrerpolicy="no-referrer" />
      <button type="button" class="profile-x em-zoom-x" aria-label="크게 보기 닫기" ref={zoomClose}>{CLOSE}</button>
    </div>}
  </div>;
}

export const drawEventModal = (box:HTMLElement, props:EventModalProps):void => render(<EventModal {...props} />, box);
export const clearEventModal = (box:HTMLElement):void => render(null, box);
