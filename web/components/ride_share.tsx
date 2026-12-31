// 타고 가기 위치 공유 단추 · 승차표 창(2026-12-04 계획서 plans/feature/20261204-슝-위치-공유-링크-웹.md).
// 자리(2026-12-29 사용자 확정): 탄 동안(정보 화면 — 풍경 그림 오른쪽 위) · 걷는 동안(지도) 모두 끝내기 단추 바로 아래 같은 크기.
// 단추는 늘 같은 공유 아이콘 하나(끝내기 단추와 같은 44 · 판 · 테두리) — 공유 중이어도 모양을 바꾸지 않는다(누르면 창에서 공유 중 · 보내기 · 끄기).
// 창은 승차표 모양(머리 띠 · 출발 → 도착 · 절취선 아래 단추): 공유할 때마다 「누구나 링크로 봄」을 묻는다.
// 「표 끊고 공유」를 누르면 링크를 만든 바로 뒤 휴대폰 공유 창을 띄우고, 닫으면 같은 승차표 결의 공유 중 표가 남는다(2026-12-09 사용자 C 안 —
// 카카오톡 · 문자 줄과 링크 글은 뺐다: 공유 창이 다 한다). 공유 창이 막히면(링크를 기다린 사이 누름이 풀림) 조용히 이 표에 머물러 [다시 보내기]로 띄운다.
// 그리기만 한다 — 상태 · 요청은 ui/ride_share_send.mts(구독), 글 · 출발 도착 셈은 lib/ride-share-send.mts
import { tr } from '../i18n/index.mts';
import type { RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { spotLabel } from '../lib/place-name.mts';   // 외국어 화면의 장소 이름(보이는 글만 — 보내는 값은 원문)
import { SHARE_ASK, SHARE_COPY_BY_HAND, SHARE_LABEL, SHARE_LOGIN, SHARE_ON_LABEL, SHARE_ON_TICKET, SHARE_TICKET, shareUntil, type ShareRoute } from '../lib/ride-share-send.mts';
import type { RideShareSend, ShareState } from '../ui/ride_share_send.mts';

// 일반 공유 아이콘(위 화살표 + 상자 — 앱 Icons ShareIcon 과 같은 그림)
const SHARE_ICON = <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M12 15V4M7.5 8.5 12 4l4.5 4.5" /><path d="M8 11H6a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-2" />
</svg>;
function useShare(sender:RideShareSend):ShareState {
  const [state, setState] = useState(sender.state);
  useEffect(() => { setState(sender.state); return sender.subscribe(setState); }, [sender]);
  return state;
}

// top: 걷는 동안(지도 위) — 끝내기 단추 아래에 화면에 붙인다(부르는 쪽이 잰 값) · 없으면 정보 화면 풍경 그림 아래 역 목록 오른쪽(CSS 자리)
export function RideShare({ sender, top }:{ sender:RideShareSend; top?:number }) {
  const state = useShare(sender);
  if (!state.shown) return null;
  const label = state.stage === 'on' ? `${SHARE_LABEL} ${SHARE_ON_LABEL} — ${tr('보내기 · 끄기')}` : SHARE_LABEL;
  return <button type="button" class={top === undefined ? 'rg-share' : 'rg-share rg-share-map'} style={top === undefined ? undefined : `top:calc(${top}px + var(--safe-top))`} title={label} aria-label={label} onClick={() => sender.press()}>
    {SHARE_ICON}
  </button>;
}

// 창 — 정보 화면(.rg-info)은 제 쌓임 맥락이라 단추와 따로 그 밖(카드 옆)에 그린다(열차 바꾸기 확인과 같다)
export function RideShareSheet({ sender }:{ sender:RideShareSend }) {
  const state = useShare(sender);
  return state.open ? <ShareTicket sender={sender} state={state} route={state.route ?? { from: tr('출발'), to: tr('도착') }} /> : null;
}

function ShareTicket({ sender, state, route }:{ sender:RideShareSend; state:ShareState; route:ShareRoute }) {
  const [open, setOpen] = useState(false), first = useRef<HTMLButtonElement>(null);
  const close = () => sender.close();
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpen(true));
    first.current?.focus({ preventScroll: true });
    const key = (event:KeyboardEvent) => { if (event.key === 'Escape') { event.stopImmediatePropagation(); close(); } };
    window.addEventListener('keydown', key, true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', key, true); };
  }, []);
  const on = state.stage === 'on', making = state.stage === 'making';
  // 묻는 창 → 공유 중 표 · 로그인 안내로 바뀌면 눌렀던 단추가 사라져 포커스가 body 로 빠진다 — [다시 보내기] · [로그인]으로 다시 옮긴다
  useEffect(() => { if (on || state.login) first.current?.focus({ preventScroll: true }); }, [on, state.login]);
  let title:string = SHARE_ASK.title;
  if (state.stage === 'off') title = SHARE_LABEL;
  if (on) title = SHARE_ON_TICKET.title;
  return <div class={`rg-ticket-wrap${open ? ' open' : ''}`}>
    <div class="rg-ticket-scrim" onClick={close} />
    <div class="rg-ticket" role="dialog" aria-modal="true" aria-labelledby="rgShareTitle">
      <div class="rg-ticket-front">
        <p class="rg-ticket-kind">{SHARE_TICKET.kind}</p>
        <p class="rg-ticket-route"><span>{spotLabel(route.from)}</span><i aria-hidden="true">→</i><span>{spotLabel(route.to)}</span></p>
        <h2 id="rgShareTitle" class="rg-ticket-title">{title}</h2>
        {(state.stage === 'ask' || making) && <ul class="rg-share-points">{SHARE_ASK.points.map(point => <li key={point}>{point}</li>)}</ul>}
        {state.login && <p class="rg-ticket-login">{SHARE_LOGIN.text}</p>}
        {on && state.expiresAt !== null && <p class="rg-ticket-until">{shareUntil(state.expiresAt)}</p>}
        {state.note && <p class="rg-share-note" role="status">{state.note}</p>}
        {/* 공유 창도 복사도 안 될 때만 링크 글(길게 눌러 복사) */}
        {on && state.url && state.note === SHARE_COPY_BY_HAND && <input class="rg-ticket-url" type="text" readOnly value={state.url} aria-label={tr('공유 링크')} onFocus={event => event.currentTarget.select()} />}
      </div>
      <div class="rg-ticket-tear" aria-hidden="true" />
      <div class="rg-ticket-do">
        <TicketButtons sender={sender} state={state} first={first} making={making} />
      </div>
    </div>
  </div>;
}

function TicketButtons({ sender, state, first, making }:{ sender:RideShareSend; state:ShareState; first:RefObject<HTMLButtonElement | null>; making:boolean }) {
  const close = () => sender.close();
  // 로그인 안 하고 공유 시작을 누름(서버 401): [로그인]은 로그인 창으로(웹은 다녀오면 묻는 표를 다시 연다)
  if (state.login) return <>
    <button type="button" class="sy-btn sy-btn-secondary" onClick={close}>{SHARE_LOGIN.no}</button>
    <button type="button" class="sy-btn sy-btn-primary" ref={first} onClick={() => sender.login()}>{SHARE_LOGIN.go}</button>
  </>;
  if (state.stage === 'off') return <button type="button" class="sy-btn sy-btn-primary" ref={first} onClick={close}>{tr('확인')}</button>;
  if (state.stage === 'on') return <>
    <button type="button" class="sy-btn sy-btn-secondary" onClick={() => void sender.stop()}>{SHARE_ON_TICKET.off}</button>
    <button type="button" class="sy-btn sy-btn-primary" ref={first} onClick={() => void sender.send()}>{SHARE_ON_TICKET.again}</button>
  </>;
  // 표 끊고 공유: 링크를 만들고 공유 중이 되면 바로 휴대폰 공유 창(auto — 막히면 조용히 공유 중 표에 머문다)
  const start = async () => { await sender.start(); if (sender.state.stage === 'on') await sender.send(true); };
  return <>
    <button type="button" class="sy-btn sy-btn-secondary" onClick={close}>{SHARE_ASK.no}</button>
    <button type="button" class="sy-btn sy-btn-primary" ref={first} disabled={making} aria-busy={making ? 'true' : undefined} onClick={() => void start()}>{making ? SHARE_TICKET.making : SHARE_TICKET.yes}</button>
  </>;
}
