// 문화행사 자세히 보기: 화면 가운데 모달(2026-11-29 사용자 「모달 팝업」) — 오늘 문화행사 목록 줄 · 지도 행사 점 둘 다 이 모양 하나로 연다.
// 틀은 로그인 · 열차 바꾸기 확인 팝업과 같은 레이어 팝업(LayerSheet · 바깥 .login-sheet — ride_card.tsx SwapAsk 처럼 그린 뒤 open · Esc · 가림막 누르면 닫기). 휴대폰에서도 가운데(.event-modal).
// 그림은 정사각 칸에 잘리지 않게 전체 · 남는 곳은 같은 그림을 흐리게 깔고, 그림이나 오른쪽 아래 단추를 누르면 화면 가득 크게(누르거나 X · Esc 로 닫기 — Esc 는 크게 보기부터 · 2026-11-30 사용자 「다 보여줄 순 없나?」 → A + C).
// 그림 칸(오른쪽 위 모서리에 닫기 X 하나 — 바탕 원 없이 그림자만 · 2026-11-30 사용자 「닫기버튼 좀 심플하게」 · 그림이 오는 동안은 그 칸 바탕에, 없거나 못 받으면 그 자리에 슝 새싹 얼굴 — 2026-11-29 사용자 「B」) · 이름 · 분류 칩(분류 색 — 지도 핀과 같은 색) · 장소 · 날짜 · 요금 → 맨 아래 단추 두 개 나란히(좁으면 위아래): 「가는 길」(노랑 주 · 길 그림) · 「행사 홈페이지」(연한 바탕 보조 · 바깥 링크 그림 · 링크 있을 때 새 창).
// 글자 셈은 map/events.mts eventModalView — 이 파일은 그리기만. 글자 · 주소는 텍스트 · 속성으로만(innerHTML 안 씀). 열기 · 닫기 · 가는 길은 본체.
import { tr } from '../i18n/index.mts';
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { eventKindColor, eventKindLabel } from '../map/events.mts';
import type { EventModalView } from '../map/events.mts';
import { EXTERNAL, ROUTE } from './icons.tsx';
import { LayerSheet } from './layer_sheet.tsx';

export interface EventModalProps { view:EventModalView; onRoute:()=>void; onClose:()=>void }

const ZOOM = <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6"/></svg>;
const CLOSE = <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>;

export function EventModal({ view, onRoute, onClose }:EventModalProps) {
  const [open, setOpen] = useState(false), [broken, setBroken] = useState(false), [zoom, setZoom] = useState(false);
  const zoomRef = useRef(zoom), zoomBtn = useRef<HTMLButtonElement>(null), zoomBox = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null);
  const zoomByKey = useRef(false);   // 크게 보기를 키보드(Esc · 닫기 단추 Enter)로 닫았나 — 그때만 크게 보기 단추로 초점을 돌려준다
  zoomRef.current = zoom;
  const hasImage = Boolean(view.image) && !broken;
  const focusCard = () => { const card = root.current?.querySelector<HTMLElement>('.login-card'); if (!card) return; card.tabIndex = -1; card.focus({preventScroll: true}); };
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpen(true));
    // 처음 초점은 팝업 카드(tabindex -1 · 테두리 없음)로 — 닫기 단추에 주면 열자마자 초점 테두리(:focus-visible)가 그려진다. Tab 으로 가면 그때 테두리
    focusCard();
    const key = (event:KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      if (zoomRef.current) { zoomByKey.current = true; setZoom(false); } else onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', key, true); };
  }, []);
  // 크게 보기를 열면 초점을 그 화면(tabindex -1)으로, 닫으면 키보드로 닫았을 때만 크게 보기 단추로 · 손가락이면 카드로(테두리 안 그려지게)
  const zoomOpened = useRef(false);
  useEffect(() => {
    if (zoom) zoomBox.current?.focus({preventScroll: true});
    else if (zoomOpened.current && zoomByKey.current) zoomBtn.current?.focus({preventScroll: true});
    else if (zoomOpened.current) focusCard();
    zoomOpened.current = zoom;
    zoomByKey.current = false;
  }, [zoom]);
  const facts = [[tr('장소'), view.venue], [tr('날짜'), view.date], [tr('요금'), view.fee]].filter(([, text]) => text);
  return <div ref={root} class={`login-sheet event-modal${open ? ' open' : ''}`} onClick={event => { if ((event.target as HTMLElement).classList.contains('login-scrim')) onClose(); }}>
    <LayerSheet labelledBy="eventModalTitle">
      <div class={`em-media${hasImage ? ' has-img' : ''}`}>
        {hasImage && <img class="em-blur" src={view.image} alt="" aria-hidden="true" decoding="async" referrerpolicy="no-referrer" />}
        {hasImage ? <img class="em-img" src={view.image} alt="" decoding="async" referrerpolicy="no-referrer" onError={() => setBroken(true)} onClick={() => setZoom(true)} /> : <div class="em-face" aria-hidden="true"></div>}
        {hasImage && <button type="button" class="em-zoom-btn" aria-label={tr('그림 크게 보기')} ref={zoomBtn} onClick={() => setZoom(true)}>{ZOOM}</button>}
        <button type="button" class="profile-x em-x" aria-label={tr('닫기')} onClick={onClose}>{CLOSE}</button>
      </div>
      <h2 id="eventModalTitle" class="em-name">{view.name}</h2>
      {view.kind && <span class="em-kind" style={{ background: eventKindColor(view.kind) }}>{eventKindLabel(view.kind)}</span>}
      {facts.length > 0 && <dl class="em-facts">{facts.map(([label, text]) => <div><dt>{label}</dt><dd>{text}</dd></div>)}</dl>}
      <div class="em-do">
        <button type="button" class="sy-btn sy-btn-primary em-route" onClick={onRoute}>{ROUTE}<span>{tr('가는 길')}</span></button>
        {view.link && <a class="sy-btn em-link" href={view.link} target="_blank" rel="noopener noreferrer">{EXTERNAL}<span>{tr('행사 홈페이지')}</span></a>}
      </div>
    </LayerSheet>
    {zoom && hasImage && <div class="em-zoom" role="dialog" aria-label={tr('행사 그림 크게 보기')} tabIndex={-1} ref={zoomBox} onClick={event => { zoomByKey.current = event.detail === 0; setZoom(false); }}>
      <img src={view.image} alt={view.name} decoding="async" referrerpolicy="no-referrer" />
      <button type="button" class="profile-x em-zoom-x" aria-label={tr('크게 보기 닫기')}>{CLOSE}</button>
    </div>}
  </div>;
}

export const drawEventModal = (box:HTMLElement, props:EventModalProps):void => render(<EventModal {...props} />, box);
export const clearEventModal = (box:HTMLElement):void => render(null, box);
