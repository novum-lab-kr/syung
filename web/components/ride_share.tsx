// 타고 가기 위치 공유 단추 · 승차표 창(2026-12-04 계획서 plans/feature/20261204-슝-위치-공유-링크-웹.md).
// 자리(2026-12-05 사용자 확정): 탄 동안(정보 화면) = 풍경 그림 오른쪽 위 · 걷는 동안(지도) = 끝내기 단추 바로 아래 같은 크기.
// 단추는 늘 같은 공유 아이콘 하나(끝내기 단추와 같은 44 · 판 · 그림자) — 공유 중이어도 모양을 바꾸지 않는다(누르면 창에서 공유 중 · 보내기 · 끄기).
// 창은 승차표 모양(머리 띠 · 출발 → 도착 · 절취선 아래 단추 — 바깥 틀은 2026-12-08 부터 다른 아래 팝업과 같은 LayerSheet): 공유할 때마다 「누구나 링크로 봄」을 묻는다.
// 공유 중 창만 색연필 노트(2026-12-07 사용자 B 시안 확정 — 공유 끝난 화면 share_ended 와 같은 결): 색연필 선 · 형광펜 제목 · 점선으로 나뉜 보내기 줄 · 밑줄 글 「공유 끄기」.
// 그리기만 한다 — 상태 · 요청은 ui/ride_share_send.mts(구독), 글 · 출발 도착 셈은 lib/ride-share-send.mts
import type { RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { SHARE_ASK, SHARE_LABEL, SHARE_ON_LABEL, SHARE_TICKET, shareSmsHref, shareUntil, type ShareRoute } from '../lib/ride-share-send.mts';
import type { RideShareSend, ShareState } from '../ui/ride_share_send.mts';
import { LayerSheet } from './layer_sheet.tsx';

// 일반 공유 아이콘(위 화살표 + 상자 — 앱 Icons ShareIcon 과 같은 그림)
const SHARE_ICON = <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M12 15V4M7.5 8.5 12 4l4.5 4.5" /><path d="M8 11H6a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-2" />
</svg>;
// 공유 중 창 보내기 줄 아이콘: 카카오톡 말풍선(채움 — 카카오 노랑 칩 위) · 문자 말풍선 · 다른 앱(위 공유 아이콘과 같은 그림)
const KAKAO_ICON = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4C7 4 3 7.1 3 11c0 2.5 1.7 4.7 4.2 5.9l-.9 3.3c-.1.3.3.6.6.4l3.9-2.6c.4 0 .8.1 1.2.1 5 0 9-3.1 9-7S17 4 12 4z" fill="currentColor" /></svg>;
const SMS_ICON = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9.5h8M8 12.5h5" /></svg>;
const MORE_ICON = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5" /><path d="M8 11H6a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-2" /></svg>;

function useShare(sender:RideShareSend):ShareState {
  const [state, setState] = useState(sender.state);
  useEffect(() => { setState(sender.state); return sender.subscribe(setState); }, [sender]);
  return state;
}

// top: 걷는 동안(지도 위) — 끝내기 단추 아래에 화면에 붙인다(부르는 쪽이 잰 값) · 없으면 정보 화면 풍경 그림 구석(CSS 자리)
export function RideShare({ sender, top }:{ sender:RideShareSend; top?:number }) {
  const state = useShare(sender);
  if (!state.shown) return null;
  const label = state.stage === 'on' ? `${SHARE_LABEL} ${SHARE_ON_LABEL} — 보내기 · 끄기` : SHARE_LABEL;
  return <button type="button" class={top === undefined ? 'rg-share' : 'rg-share rg-share-map'} style={top === undefined ? undefined : `top:${top}px`} title={label} aria-label={label} onClick={() => sender.press()}>
    {SHARE_ICON}
  </button>;
}

// 창 — 정보 화면(.rg-info)은 제 쌓임 맥락이라 단추와 따로 그 밖(카드 옆)에 그린다(열차 바꾸기 확인과 같다)
export function RideShareSheet({ sender }:{ sender:RideShareSend }) {
  const state = useShare(sender);
  return state.open ? <ShareTicket sender={sender} state={state} route={state.route ?? { from: '출발', to: '도착' }} /> : null;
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
  // 묻는 창 → 공유 중 노트로 바뀌면 눌렀던 단추가 사라져 포커스가 body 로 빠진다 — 노트의 첫 줄로 다시 옮긴다
  useEffect(() => { if (on) first.current?.focus({ preventScroll: true }); }, [on]);
  if (on) return <div class={`rg-ticket-wrap${open ? ' open' : ''}`}>
    <div class="rg-ticket-scrim" onClick={close} />
    <ShareOnNote sender={sender} state={state} route={route} first={first} />
  </div>;
  const title = state.stage === 'off' ? SHARE_LABEL : SHARE_ASK.title;
  // 바깥 틀만 로그인 · 열차 바꾸기 확인 팝업과 같은 레이어 팝업(LayerSheet · 바깥 .login-sheet — 가림막 · 휴대폰은 아래에서 · 넓은 화면은 가운데 · 손잡이 · 모서리 · 떠오르기),
  // 안쪽 승차표(머리 띠 · 출발 → 도착 · 반달 홈 절취선 · 단추 · 문구)는 그대로(2026-12-08 사용자: 팝업 안 내용은 그대로 두고 팝업 디자인만)
  return <div class={`login-sheet rg-share-ask${open ? ' open' : ''}`} onClick={event => { if ((event.target as HTMLElement).classList.contains('login-scrim')) close(); }}>
    <LayerSheet labelledBy="rgShareTitle">
      <div class="rg-ticket-front">
        <p class="rg-ticket-kind">{SHARE_TICKET.kind}</p>
        <p class="rg-ticket-route"><span>{route.from}</span><i aria-hidden="true">→</i><span>{route.to}</span></p>
        <h2 id="rgShareTitle" class="rg-ticket-title">{title}</h2>
        {state.stage !== 'off' && <ul class="rg-share-points">{SHARE_ASK.points.map(point => <li key={point}>{point}</li>)}</ul>}
        {state.note && <p class="rg-share-note" role="status">{state.note}</p>}
      </div>
      <div class="rg-ticket-tear" aria-hidden="true" />
      <div class="rg-ticket-do">
        <TicketButtons sender={sender} state={state} first={first} making={making} />
      </div>
    </LayerSheet>
  </div>;
}

function TicketButtons({ sender, state, first, making }:{ sender:RideShareSend; state:ShareState; first:RefObject<HTMLButtonElement | null>; making:boolean }) {
  const close = () => sender.close();
  if (state.stage === 'off') return <button type="button" class="sy-btn sy-btn-primary" ref={first} onClick={close}>확인</button>;
  return <>
    <button type="button" class="sy-btn sy-btn-secondary" onClick={close}>{SHARE_ASK.no}</button>
    <button type="button" class="sy-btn sy-btn-primary" ref={first} disabled={making} aria-busy={making ? 'true' : undefined} onClick={() => void sender.start()}>{making ? SHARE_TICKET.making : SHARE_TICKET.yes}</button>
  </>;
}

// 공유 중 창(색연필 노트): 출발에서 내려오는 색연필 선 옆에 「출발 → 도착」 · 형광펜 제목 · 끝나는 때,
// 그 아래 점선으로 나뉜 보내기 줄(카카오톡 — 서버가 키를 줬을 때만 · 문자 · 다른 앱 · 링크 복사), 링크 글(복사가 안 될 때 길게 눌러 복사), 맨 아래 밑줄 글 「공유 끄기」
function ShareOnNote({ sender, state, route, first }:{ sender:RideShareSend; state:ShareState; route:ShareRoute; first:RefObject<HTMLButtonElement | null> }) {
  const url = state.url;
  return <div class="rg-note" role="dialog" aria-modal="true" aria-labelledby="rgShareTitle">
    <svg class="rg-note-defs" width="0" height="0" aria-hidden="true">
      {/* 색연필 질감(share_ended #se-crayon 과 같은 값 — 이 창은 그 화면과 같이 뜨지 않으니 따로 둔다) */}
      <filter id="rg-note-crayon" x="-20%" y="-20%" width="140%" height="140%">
        <feTurbulence type="fractalNoise" baseFrequency=".12" numOctaves="2" seed="4" result="wobble"/>
        <feDisplacementMap in="SourceGraphic" in2="wobble" scale="2.6" result="shape"/>
        <feTurbulence type="fractalNoise" baseFrequency=".8 .5" numOctaves="2" seed="9"/>
        <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.6 2.4" result="grain"/>
        <feComposite in="shape" in2="grain" operator="in"/>
      </filter>
    </svg>
    <div class="rg-note-head">
      <svg class="rg-note-line" viewBox="0 0 28 86" fill="none" stroke-linecap="round" aria-hidden="true">
        <g filter="url(#rg-note-crayon)"><path d="M14 0V58" stroke-width="4.4" /><circle cx="14" cy="70" r="7" stroke-width="4" /></g>
      </svg>
      <div class="rg-note-words">
        <p class="rg-note-route">{route.from} → {route.to}</p>
        <h2 id="rgShareTitle" class="rg-note-title">
          <svg class="rg-note-mark" viewBox="0 0 200 24" preserveAspectRatio="none" fill="none" stroke-linecap="round" aria-hidden="true">
            <g filter="url(#rg-note-crayon)"><path d="M4 15C60 11 130 10 196 12" stroke-width="13" /></g>
          </svg>
          <span>지금 내 길 공유 중</span>
        </h2>
        {state.expiresAt !== null && <p class="rg-note-until">{shareUntil(state.expiresAt)}</p>}
      </div>
    </div>
    {url && <div class="rg-note-list">
      {state.kakao && <button type="button" class="rg-note-go" ref={first} onClick={() => void sender.sendKakao()}><i class="rg-note-ic kakao">{KAKAO_ICON}</i>카카오톡으로 보내기</button>}
      <a class="rg-note-go" href={shareSmsHref(url)}><i class="rg-note-ic">{SMS_ICON}</i>문자로 보내기</a>
      <button type="button" class="rg-note-go" ref={state.kakao ? undefined : first} onClick={() => void sender.send()}><i class="rg-note-ic">{MORE_ICON}</i>다른 앱 · 링크 복사</button>
    </div>}
    {url && <input class="rg-note-url" type="text" readOnly value={url} aria-label="공유 링크" onFocus={event => event.currentTarget.select()} />}
    {state.note && <p class="rg-share-note" role="status">{state.note}</p>}
    <div class="rg-note-off"><span>그만 보여 주고 싶으면</span><button type="button" onClick={() => void sender.stop()}>공유 끄기</button></div>
  </div>;
}
