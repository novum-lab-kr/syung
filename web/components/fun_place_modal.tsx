// 즐길 곳 자세히 보기: 문화행사 창(event_modal.tsx)과 같은 가운데 창 — 사진 · 이름 · 종류 딱지(핀과 같은 색 · 그림) · 주소 · 소개 · 「자세히 보기」(공식 홈페이지) · 「가는 길」 · 출처.
// 소개는 처음부터 다 보이고, 길면 글만 스크롤 · 아래 단추와 자료 줄은 카드 바닥에 그대로(2026-12-23 사용자 「하단버튼은 고정하구 글만 스크롤되게」). 소개 · 홈페이지가 없는 곳은 그 칸을 그리지 않는다.
// 사진은 자르지 않고 전체를 보인다: 공공누리 3유형(변경 금지) 사진이 섞여 있어 자르기 · 흐린 바탕 깔기를 하지 않는다.
// 글자 셈은 map/fun_places.mts funPlaceView — 이 파일은 그리기만. 글자 · 주소는 텍스트 · 속성으로만(innerHTML 안 씀). 열기 · 닫기 · 가는 길은 본체.
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { tr } from '../i18n/index.mts';
import { funPlaceLook } from '../map/fun_places.mts';
import type { FunPlaceView } from '../map/fun_places.mts';
import { EXTERNAL, ROUTE } from './icons.tsx';
import { LayerSheet } from './layer_sheet.tsx';

export interface FunPlaceModalProps { view:FunPlaceView; others?:{ id:string; name:string; kind:string }[]; onOther?:(id:string)=>void; onRoute:()=>void; onClose:()=>void }

export const FunPlaceGlyph = ({ kind }:{ kind:string }) => <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
  {funPlaceLook(kind).icon.map(part => <path d={part.d} fill={part.fill ? '#fff' : 'none'} />)}</svg>;
const CLOSE = <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>;

// 주소 · 소개 · 받는 중 글: 넘치면 이 칸만 스크롤 — 소개가 있으면 글쇠로도 스크롤하게 초점을 받는다
const Words = ({ view }:{ view:FunPlaceView }) => <div class={`fun-words${view.overview ? ' has-overview' : ''}`} aria-live="polite" tabIndex={view.overview ? 0 : undefined}>
  {view.address && <p class="fun-address">{view.address}</p>}
  {view.overview && <p class="fun-overview">{view.overview}</p>}
  {view.state === 'loading' && <p class="fun-address">{tr('소개를 불러오고 있어요')}</p>}
  {view.state === 'failed' && <p class="fun-address">{tr('소개를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.')}</p>}
</div>;

export function FunPlaceModal({ view, others = [], onOther, onRoute, onClose }:FunPlaceModalProps) {
  const [open, setOpen] = useState(false), [broken, setBroken] = useState(''), root = useRef<HTMLDivElement>(null);
  const look = funPlaceLook(view.kind), image = view.image === broken ? '' : view.image;
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpen(true));
    const card = root.current?.querySelector<HTMLElement>('.login-card');   // 처음 초점은 카드로(닫기 단추에 테두리가 그려지지 않게)
    if (card) { card.tabIndex = -1; card.focus({ preventScroll: true }); }
    const key = (event:KeyboardEvent) => { if (event.key === 'Escape') { event.stopImmediatePropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', key, true); };
  }, []);
  return <div ref={root} class={`login-sheet event-modal fun-modal${open ? ' open' : ''}`} onClick={event => { if ((event.target as HTMLElement).classList.contains('login-scrim')) onClose(); }}>
    <LayerSheet labelledBy="funPlaceTitle">
      <div class={`em-media${image ? ' has-img' : ''}`}>
        {image ? <img class="em-img" src={image} alt="" decoding="async" referrerpolicy="no-referrer" onError={() => setBroken(image)} /> : <div class="em-face" aria-hidden="true"></div>}
        <button type="button" class="profile-x em-x" aria-label={tr('닫기')} onClick={onClose}>{CLOSE}</button>
      </div>
      <h2 id="funPlaceTitle" class="em-name">{view.name}</h2>
      <span class="em-kind fun-kind" style={{ background: look.color }}><FunPlaceGlyph kind={view.kind} />{look.name}</span>
      <div class="fun-body"><Words view={view} />
      {others.length > 0 && <div class="fun-others"><p>{tr('이 자리의 다른 곳')}</p>
        {others.map(other => <button type="button" key={other.id} onClick={() => onOther?.(other.id)}><i style={{ background: funPlaceLook(other.kind).color }}><FunPlaceGlyph kind={other.kind} /></i>{other.name}</button>)}</div>}</div>
      <div class="fun-foot">
        <div class="em-do">{view.homepage && <a class="sy-btn fun-link" href={view.homepage} target="_blank" rel="noopener noreferrer">{EXTERNAL}<span>{tr('자세히 보기')}</span></a>}
          <button type="button" class="sy-btn sy-btn-primary em-route" onClick={onRoute}>{ROUTE}<span>{tr('가는 길')}</span></button></div>
        {view.source && <p class="fun-source">{tr('자료: {name}', { name: view.source })}</p>}
      </div>
    </LayerSheet>
  </div>;
}

export const drawFunPlaceModal = (box:HTMLElement, props:FunPlaceModalProps):void => render(<FunPlaceModal {...props} />, box);
export const clearFunPlaceModal = (box:HTMLElement):void => render(null, box);
