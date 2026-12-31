// 타고 가기 카드: 카드 자체가 캐릭터의 말풍선(슝 소개 사이트 첫 화면 모양 — 시안 .storybook/ride_along.stories.tsx (라)).
// 큰 글 한 줄 · 한마디(형광펜, 기다리기 카드만) · 작은 글(또는 「다른 길 찾기 ›」) · ✕, 오른쪽 아래에 캐릭터 온몸(꼬리가 가리킨다).
// 그리기만 한다 — 글 · 그림 이름은 lib/ride-along.mts, 상태 · 위치 · 카메라는 ui/ride_along.mts
import { tr, trPieces } from '../i18n/index.mts';
import { Fragment, render } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { RideCardView, RideDevView, RideFixAct, RideFixView, RideInfoView, RideListView, RideMark, RideSaid, RideSkySpot } from '../lib/ride-along.mts';
import type { WeatherTalk } from '../map/sky_weather.mts';
import type { ComponentChild } from 'preact';
import { MapArrival, type ArrivalMap } from './ride_arrival.tsx';
import { LayerSheet } from './layer_sheet.tsx';
import { TurnLine } from './turn_line.tsx';
import { RideShare, RideShareSheet } from './ride_share.tsx';
import type { RideShareSend } from '../ui/ride_share_send.mts';
import { RIDE_END_ICON, RIDE_END_LABEL, RIDE_FOCUS_PX, RIDE_ROW_PX, rideEndAsk, rideNameEm, rideOffText, ridePassedPx, rideSwapAsk, rideTagPx } from '../lib/ride-along.mts';

const CLOSE = <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>;

export interface RideCardActions { close():void; detour():void; follow():void; played?():void; answer?(value:'rode' | 'not_rode'):void; fix?(act:RideFixAct):void; pick?(id:string):void }

// 개발자 회원만(2026-11-11 계획서 D2): 정답 누름 [탔음] [안 탔음] — 기초 버튼(components/button.tsx)과 같은 class(.sy-btn)로 그린다
// (그 파일을 부르면 첫 화면에 받는 파일이 늘어 모양만 같이 쓴다). 누른 쪽은 주 버튼 모양 · aria-pressed
const DEV_ANSWERS = [['rode', tr('탔음')], ['not_rode', tr('안 탔음')]] as const;
function DevAnswer({ dev, answer }:{ dev:RideDevView; answer?:RideCardActions['answer'] }) {
  return <div class="rg-dev" role="group" aria-label={tr('개발자 기록 — 탔는지 표시')}>
    {DEV_ANSWERS.map(([value, label]) => <button key={value} type="button" class={`sy-btn ${dev.answered === value ? 'sy-btn-primary' : 'sy-btn-secondary'}`}
      aria-pressed={dev.answered === value ? 'true' : 'false'} onClick={() => answer?.(value)}>{label}</button>)}
  </div>;
}

// 바로잡기 창구(2026-11-26 사용자 결정 A+B — 글 · 고르기는 lib/ride-along rideFixView): 슝이 헷갈릴 때 묻는 단추(.sy-btn — DevAnswer 와 같은 까닭으로 모양만) · 늘 보이는 글 링크(「다른 길 찾기 ›」와 같은 .rg-detour)
function FixAsk({ fix, act }:{ fix:RideFixView; act?:RideCardActions['fix'] }) {
  return <>
    {fix.buttons.length > 0 && <div class="rg-ask" role="group" aria-label={tr('열차에 탔는지 알려 주기')}>
      {fix.buttons.map(button => <button key={button.act} type="button" class={`sy-btn ${button.main ? 'sy-btn-primary' : 'sy-btn-secondary'}`} onClick={() => act?.(button.act)}>{button.text}</button>)}
    </div>}
    {fix.links.length > 0 && <p class="rg-fix">
      {fix.hint && <><span>{fix.hint}</span><i aria-hidden="true">·</i></>}
      {fix.links.map((link, order) => <Fragment key={link.act}>{order > 0 && <i aria-hidden="true">·</i>}<a href="#" class="rg-detour" onClick={event => { event.preventDefault(); act?.(link.act); }}>{link.text}</a></Fragment>)}
    </p>}
  </>;
}

// 말풍선 글 조각(lib/ride-along RideSaid): 손으로 그은 노란 색연필 밑줄(.rg-line) · 밑줄 없이 살짝 크게(.rg-mark) · 별표(.rg-star) — 2026-11-25 사용자 「밑줄 쫙 긋거나 별표 치거나」
// 별표는 글 오른쪽 끝에 색연필로 그린 별(2026-11-26 사용자 — 글 앞 이모지 같은 별 대신 · 날씨 그림과 같은 #rg-crayon 질감)
function said(parts:readonly RideSaid[]) {
  return parts.map(part => {
    if (typeof part === 'string') return part;
    if (part.mark === 'line') return <span class="rg-line">{part.text}</span>;
    return part.mark === 'star' ? <Starred text={part.text} /> : <span class="rg-mark">{part.text}</span>;
  });
}
function Starred({ text }:{ text:string }) {
  return <span class="rg-star">{text}<svg class="rg-star-art" viewBox="0 0 48 48" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">
    <g filter="url(#rg-crayon)">
      <path d="M24 5.5l5.4 12 13 2.1-9.6 9 2.7 13.1L24 35.4l-11.9 6.1 2.8-13-9.7-9.2 13.3-1.4z" fill="#ffc928" stroke="#f08a24" stroke-width="2.6"/>
      <path d="M16 26l13-8M17.5 31.5l15-9.5M22 34l9-5.5" fill="none" stroke="#f5a623" stroke-width="2" opacity=".75"/>
    </g>
  </svg></span>;
}

// 색연필로 그린 것 같은 날씨 그림(2026-11-25 사용자): 선을 삐뚤빼뚤하게 밀고(feDisplacementMap) 색을 군데군데 비운다(종이 결)
const SKY_ART:Record<WeatherTalk['icon'] | 'moon', ComponentChild> = {
  sun: <><circle cx="24" cy="24" r="10" fill="#ffc928" stroke="#f08a24" stroke-width="2"/><path d="M24 5v6M24 37v6M5 24h6M37 24h6M10.5 10.5l4.3 4.3M33.2 33.2l4.3 4.3M10.5 37.5l4.3-4.3M33.2 14.8l4.3-4.3" stroke="#f08a24" stroke-width="3"/></>,
  moon: <><path d="M31 8a17 17 0 1 0 9 24A14 14 0 0 1 31 8z" fill="#ffd95a" stroke="#e0a526" stroke-width="2"/><path d="M9 10l1.5 3 3 1.5-3 1.5L9 19l-1.5-3-3-1.5 3-1.5z" fill="#ffd95a"/></>,
  cloud: <path d="M13 36a8 8 0 0 1 0-16 11 11 0 0 1 21-3 9 9 0 0 1 1 19z" fill="#cfe3f7" stroke="#6f9fd8" stroke-width="2.2"/>,
  rain: <><path d="M5 25a19 19 0 0 1 38 0q-4.75-5-9.5 0-4.75-5-9.5 0-4.75-5-9.5 0-4.75-5-9.5 0z" fill="#ff7b6b" stroke="#d9483b" stroke-width="2"/><path d="M24 6v-3M24 25v14a4 4 0 0 1-8 0" stroke="#7a5a48" stroke-width="2.6"/><path d="M36 33l-2 6M42 31l-2 6M8 33l-2 6" stroke="#4d9be6" stroke-width="2.6"/></>,
  snow: <><path d="M13 27a7 7 0 0 1 0-14 10 10 0 0 1 19-3 8 8 0 0 1 1 17z" fill="#dfe9f5" stroke="#8fa6c4" stroke-width="2.2"/><path d="M12 34v8M8.5 36l7 4M15.5 36l-7 4M25 33v8M21.5 35l7 4M28.5 35l-7 4M37 34v8M33.5 36l7 4M40.5 36l-7 4" stroke="#5aa7ea" stroke-width="2"/></>,
  bolt: <><path d="M13 27a7 7 0 0 1 0-14 10 10 0 0 1 19-3 8 8 0 0 1 1 17z" fill="#aab5c3" stroke="#6f7b8c" stroke-width="2.2"/><path d="M26 22l-8 12h6l-3 11 10-14h-6l4-9z" fill="#ffc928" stroke="#f08a24" stroke-width="1.6"/></>,
};
function SkyArt({ icon }:{ icon:WeatherTalk['icon'] }) {
  const night = document.documentElement.dataset.theme === 'dark';   // 풍경과 같은 밤 판정(lib/ride_info_motion) — 맑은 밤은 해 대신 달
  return <svg class="rg-sky-art" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <g filter="url(#rg-crayon)">{SKY_ART[night && icon === 'sun' ? 'moon' : icon]}</g>
  </svg>;
}

// 내릴 곳 날씨 한 줄(받으면 나타난다 — lib/ride_info_motion skySay · 지연 로드): 색연필 그림 + 「지금 (잠실)엔 (비가 와요), (12도)예요.」(밑줄 · 역 이름 뒤 「역」 없이 — 2026-11-26 사용자) + 한마디 끝에 색연필 별(「우산 챙겨요!★」). 못 받으면 줄 없이
function RideSky({ spot }:{ spot:RideSkySpot }) {
  const [sky, setSky] = useState<WeatherTalk | null>(null), key = spot.at.join();
  useEffect(() => {
    let gone = false, stop = () => {};
    setSky(null);
    // 보이는 동안 날씨 캐시가 풀리는 때마다 다시 받는다(motion.watchSky · 못 받으면 줄 없이 — 처음과 같다) — 같은 구간을 오래 타면 처음 날씨가 계속 「지금」으로 남았다(#170)
    void import('../lib/ride_info_motion.mts').then(motion => {
      if (!gone) stop = motion.watchSky(spot.at, setSky);
    }).catch(() => { /* 날씨 줄 없이 */ });
    return () => { gone = true; stop(); };
  }, [key]);
  return sky ? <p class="rg-more rg-more-sky"><SkyArt icon={sky.icon} /><span>{trPieces('지금 {place}엔 {said}', { place: spot.name }, { said: said(sky.said) })}{sky.tip && <> <Starred text={sky.tip} /></>}</span></p> : null;
}

export function RideCard({ view, actions, ending = false, setEnding = () => {} }:{ view:RideCardView; actions:RideCardActions; ending?:boolean; setEnding?:(on:boolean) => void }) {
  // rg-stack: 「다시 따라가기」 · 말풍선 · 캐릭터를 한 자리에 쌓는다(말풍선 높이가 글에 따라 바뀌어도 단추는 그 위에)
  // 정보 화면이면 말하는 투의 글(talk — 목록과 겹치는 말은 뺀다) · 말풍선 안에 내려서 할 일 한 줄 · 내릴 곳 날씨 한 줄도(2026-11-25 사용자 시안 16 — 없는 줄은 뺀다)
  // 말풍선 ✕ = 말풍선만 접기(2026-12-03 사용자 — 앱 RideCard 와 같은 규칙): 접히면 새싹이 위 「…」 작은 말풍선 · 새싹이나 「…」 를 누르면 펼침.
  // 타고 가기 끝내기는 오른쪽 위 구석의 따로 둔 단추(RideInfoCard RideEnd) → 새싹이 말풍선으로 묻고(rideEndAsk · ending) [끝내기]일 때만 actions.close. 도착 뒤(arrival)는 예전처럼 ✕ 가 바로 끝낸다
  const arrived = !!view.arrival;
  const [folded, setFolded] = useState(false);
  // 답이 필요한 물음(바로잡기 단추)이 새로 오면 접혀 있어도 펼친다 — 물음이 바뀔 때만 본다(앱과 같다)
  const askKey = view.fix?.buttons.map(button => button.act).join(' ') ?? '';
  const [seenAsk, setSeenAsk] = useState(askKey);
  if (askKey !== seenAsk) { setSeenAsk(askKey); if (askKey) setFolded(false); }
  const sprout = view.flip ? 'rg-sprout flip' : 'rg-sprout', art = `background-image:url("./brand/characters/${view.image}")`;
  if (arrived) return <div class="rg-stack">
    <RideTalk view={view} actions={actions} close={actions.close} closeLabel={tr('타고 가기 끝내기')} />
    <i class={sprout} aria-hidden="true" style={art} />
  </div>;
  const ask = rideEndAsk();
  // 새싹이: 묻는 중이면 물음을 닫고(계속 가기) · 아니면 접기 ↔ 펼치기
  const tapSprout = () => { if (ending) setEnding(false); else setFolded(!folded); };
  return <div class="rg-stack">
    {/* 접어 둔 동안은 「다시 따라가기」도 숨긴다(펼치면 다시 · 끝내기 물음 때는 보인다 — 2026-12-17 사용자) */}
    {!view.following && (ending || !folded) && <button type="button" class="sheet-follow rg-follow" onClick={actions.follow}>{tr('다시 따라가기')}</button>}
    {ending ? <div class="rg-talk rg-talk-ask" role="alertdialog" aria-label={ask.title}>
      <b>{ask.title}</b>
      <div class="rg-ask">
        <button type="button" class="sy-btn sy-btn-primary" onClick={() => setEnding(false)}>{ask.no}</button>
        <button type="button" class="sy-btn sy-btn-secondary" onClick={() => { setEnding(false); actions.close(); }}>{ask.yes}</button>
      </div>
    </div> : folded ? <button type="button" class="rg-mini" aria-label={tr('말풍선 펼치기')} onClick={() => setFolded(false)}>…</button>
      : <RideTalk view={view} actions={actions} close={() => setFolded(true)} closeLabel={tr('말풍선 접기')} />}
    <button type="button" class={sprout} aria-label={ending ? tr('계속 가기') : folded ? tr('말풍선 펼치기') : tr('말풍선 접기')} style={art} onClick={tapSprout} />
  </div>;
}

// 말풍선 몸통(평소 글 · 바로잡기 · 개발자 답 · ✕) — ✕ 가 무엇을 하는지는 부르는 쪽이 정한다(타는 중 접기 · 도착 뒤 끝내기)
function RideTalk({ view, actions, close, closeLabel }:{ view:RideCardView; actions:RideCardActions; close:() => void; closeLabel:string }) {
  const info = view.info, talk = info?.talk;
  return <div class="rg-talk" role="status" aria-live="polite">
    <b>{talk ? said(talk.title) : view.title}</b>
    {view.turn && <p class="rg-turn"><TurnLine turn={view.turn} /></p>}
    {view.say && <p class="rg-said"><span class="rg-pen">{view.say}</span></p>}
    <small>{view.detour ? <a href="#" class="rg-detour" onClick={event => { event.preventDefault(); actions.detour(); }}>{tr('다른 길 찾기 ›')}</a> : talk ? said(talk.sub) : view.sub}</small>
    {talk?.todo && <p class="rg-more">{said(talk.todo)}</p>}
    {info?.sky && <RideSky spot={info.sky} />}
    {view.fix && <FixAsk fix={view.fix} act={actions.fix} />}
    {view.dev && <DevAnswer dev={view.dev} answer={actions.answer} />}
    <button type="button" class="rg-x" aria-label={closeLabel} title={closeLabel} onClick={close}>{CLOSE}</button>
  </div>;
}

// 목록 위 · 아래 끝 그림(2026-11-25 사용자 확정 「그리다 만 색연필 선」): 노선 선을 색연필로 긋다 만 것처럼 —
// 위 끝은 선이 옅은 빗금 몇 개로 흩어지고, 아래 끝은 거칠게 끊긴 자리에 색연필 한 자루가 비스듬히 놓여 심이 선 끝에 닿는다.
// 아래 끝 그림 색 = 목록 칸 아래 끝에 닿은 줄의 노선 색(2026-11-26 사용자 「둘 다 고쳐줘」 — 예전엔 지금 구간 색이라 1호선 → 7호선이면 7호선 줄 끝에 1호선 색연필이 놓였다) · 위 끝 빗금 색 = 첫 구간 색 · 질감은 날씨 그림(#rg-crayon)과 같은 값 · 나무 · 쇠테 · 지우개 색은 syung.css(풍경 색표)
const EDGE_CRAYON = <filter id="rg-edge-crayon" x="-20%" y="-20%" width="140%" height="140%">
  <feTurbulence type="fractalNoise" baseFrequency=".12" numOctaves="2" seed="4" result="wobble"/>
  <feDisplacementMap in="SourceGraphic" in2="wobble" scale="2.6" result="shape"/>
  <feTurbulence type="fractalNoise" baseFrequency=".8 .5" numOctaves="2" seed="9"/>
  <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.6 2.4" result="grain"/>
  <feComposite in="shape" in2="grain" operator="in"/>
</filter>;
// 목록의 노선 선(폭 4px)용 — 같은 질감 · 선이 좁아 옆으로 넉넉히 잡고, 줄 이음매가 패이지 않게 흔들림은 작게
const ROW_CRAYON = <filter id="rg-row-crayon" x="-100%" y="0" width="300%" height="100%">
  <feTurbulence type="fractalNoise" baseFrequency=".12" numOctaves="2" seed="4" result="wobble"/>
  <feDisplacementMap in="SourceGraphic" in2="wobble" scale="1.8" xChannelSelector="R" yChannelSelector="R" result="shape"/>
  <feTurbulence type="fractalNoise" baseFrequency=".8 .5" numOctaves="2" seed="9"/>
  <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.6 2.4" result="grain"/>
  <feComposite in="shape" in2="grain" operator="in"/>
</filter>;
// 목록 글씨용(역 이름 · 갈아타기 줄 — 2026-11-25 사용자): 읽혀야 하니 흔들림은 선보다 약하게 · 알갱이도 덜 패이게. 큰 글씨(이번 역 34px)는 조금 더 세게
const textCrayon = (id:string, wobble:number, grain:string) => <filter id={id} x="-5%" y="-15%" width="110%" height="130%">
  <feTurbulence type="fractalNoise" baseFrequency=".12" numOctaves="2" seed="4" result="wobble"/>
  <feDisplacementMap in="SourceGraphic" in2="wobble" scale={wobble} xChannelSelector="R" yChannelSelector="G" result="shape"/>
  <feTurbulence type="fractalNoise" baseFrequency=".8 .5" numOctaves="2" seed="9"/>
  <feColorMatrix values={`0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${grain}`} result="grain"/>
  <feComposite in="shape" in2="grain" operator="in"/>
</filter>;
// 날씨 그림 · 별표의 색연필 질감(#rg-crayon) — 별표는 날씨 줄이 없을 때(「다음 역에서 내려요!」)도 있어 이 늘 그리는 묶음에 둔다
const SKY_CRAYON = <filter id="rg-crayon" x="-10%" y="-10%" width="120%" height="120%">
  <feTurbulence type="fractalNoise" baseFrequency=".12" numOctaves="2" seed="4" result="wobble"/>
  <feDisplacementMap in="SourceGraphic" in2="wobble" scale="2.6" result="shape"/>
  <feTurbulence type="fractalNoise" baseFrequency=".8 .5" numOctaves="2" seed="9"/>
  <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.6 2.4" result="grain"/>
  <feComposite in="shape" in2="grain" operator="in"/>
</filter>;
const TEXT_CRAYON = <>{textCrayon('rg-text-crayon', 0.9, '-2.2 2.3')}{textCrayon('rg-text-crayon-big', 1.6, '-2.6 2.4')}</>;
// top · bottom = 그쪽으로 노선 선이 이어질 때만 보인다(이어질 줄이 없으면 숨김 — 2026-11-25 사용자). 필터는 목록의 선 · 점도 쓰니 늘 그려 둔다
// 위 끝 빗금(선이 옅은 빗금 몇 개로 흩어진다) — 목록 안 첫 역 줄 위에 있어 목록과 같이 스크롤된다(2026-11-26 사용자 결정 A: 칸 위에 붙박여 있으면
// 스크롤할 때 다른 구간 역 위에 앞 구간 색 빗금이 남아 어색하다). 색 = 첫 구간 노선 색(첫 줄 위로 잇는 선과 같은 색)
function RideHatch({ color, past }:{ color:string; past:boolean }) {
  return <i class={`rg-edge top${past ? ' past' : ''}`} aria-hidden="true"><svg viewBox="0 0 44 56" fill="none" stroke={color} stroke-linecap="round">
    <g filter="url(#rg-edge-crayon)">
      <path d="M22 62V52l-2-4" stroke-width="4.4"/><path d="M17 43l8-11" stroke-width="4.2" opacity=".9"/><path d="M18 28l7-10" stroke-width="3.4" opacity=".68"/><path d="M19 13l5-8" stroke-width="2.6" opacity=".45"/>
    </g>
  </svg></i>;
}
// 아래 끝 그림(거칠게 끊긴 선 + 색연필 한 자루) — 목록 칸 아래 끝에 붙박이(2026-11-26 사용자 안 B 「색연필은 계속 하단에 있고 선만 그어줘」).
// 목록 끝까지 내리면 마지막 줄 선이 연필까지 이어진다(syung.css li.tail::after) · 색연필 필터 묶음도 여기서 그려 둔다.
// 마지막 줄이 연필 자리까지 내려오면 연필이 그 줄 밑에 붙어 같이 밀려 내려간다(push px — 2026-11-26 사용자 「밀려 내려감」 · 안 그러면 「여기서 내려요」 를 덮는다)
function RideEdge({ color, push }:{ color:string; push:number }) {
  return <>
    <i class="rg-edge bottom" aria-hidden="true" style={push > 0 ? `transform:translateY(${push}px)` : undefined}><svg viewBox="0 0 120 76" fill="none" stroke-linecap="round" stroke-linejoin="round">
      {EDGE_CRAYON}{ROW_CRAYON}{TEXT_CRAYON}{SKY_CRAYON}
      <g filter="url(#rg-edge-crayon)">
        <path d="M22 -6V40l-3 6 5 4-4 5 2 5" stroke={color} stroke-width="4.4"/>
        <g transform="translate(22 61) rotate(-28)">
          <path class="wood" d="M1 0l13-6v12z"/><path d="M0 0l5.5-2.5v5z" fill={color}/>
          <rect x="14" y="-6" width="60" height="12" fill={color}/><path class="shade" d="M14 2.5h60"/>
          <rect class="band" x="74" y="-6" width="8" height="12"/><rect class="rubber" x="82" y="-6" width="9" height="12" rx="3"/>
        </g>
      </g>
    </svg></i>
  </>;
}

// 여정 전체 역(정류장) 세로 목록(lib/ride-along rideList · 2026-11-25 사용자 시안 15 · 16): 역을 전부 적고 손가락으로 스크롤해 다 볼 수 있다(칸은 말풍선 밑까지 — 말풍선 · 새싹이는 그 위에 떠 있다).
// 처음 열 때 · 이번 역이 바뀔 때만 이번 역을 말풍선 위로 보이는 부분의 가운데로 스크롤한다(움직임 줄이기면 바로) — 그 사이엔 사용자가 스크롤한 자리를 그대로 둔다.
// 손가락이 닿아 있는 동안 역이 바뀌면 손을 뗀 뒤에 맞춘다. 줄 높이가 정해져 있어(syung.css .rg-list — 이번 역만 72px · 나머지 40px) 자리는 줄 번호 × 40px
const LIST_ROW_PX = RIDE_ROW_PX, FOCUS_ROW_PX = RIDE_FOCUS_PX, EDGE_BOTTOM_PX = 76;   // 줄 높이(syung.css .rg-list li) · 큰 줄 높이(li.now) · 아래 끝 그림 높이(.rg-edge.bottom)
// 역 점 왼쪽의 열차 · 버스 그림(2026-11-26 사용자 시안5 — 「포인트 왼쪽에 좀더 작게」): 끝 그림과 같은 색연필 질감(#rg-edge-crayon) · 종이색 테두리(syung.css .rg-train).
// 지하철은 바퀴 없이 옆모습(둥근 앞머리 · 앞 유리 · 창 · 가운데 갈라진 문 두 짝 · 아래 치마 띠 — 2026-11-26 사용자 「지하철은 바퀴가 없는데」), 버스는 바퀴 둘.
// 탄 것은 크게(34px) · 다른 열차는 작게(26px) · 반투명. 다른 열차는 누르면 「이 열차로 바꿀까요?」를 묻고 [바꾸기]면 그 열차로 바꾼다(SwapAsk → actions.pick — 지도에서 누른 것과 같다)
const SUBWAY_ART = (color:string) => <svg viewBox="0 0 48 20" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round"><g filter="url(#rg-edge-crayon)">
  <path d="M2 2h35c5.5 0 9 4.5 9 10v5H2z" fill={color} stroke="var(--ink)" stroke-width="1.5"/>
  <path d="M37 4.5c3 .3 5.6 2.6 6.6 6.5H37z" fill="var(--paper)"/>
  <rect x="5" y="5" width="6" height="5" rx="1" fill="var(--paper)"/><rect x="22" y="5" width="6" height="5" rx="1" fill="var(--paper)"/>
  <rect x="13" y="4" width="7" height="12" rx="1" fill="var(--paper)" stroke="var(--ink)" stroke-width="1"/><path d="M16.5 4v12" stroke="var(--ink)" stroke-width="1"/>
  <rect x="30" y="4" width="6" height="12" rx="1" fill="var(--paper)" stroke="var(--ink)" stroke-width="1"/><path d="M33 4v12" stroke="var(--ink)" stroke-width="1"/>
  <path d="M2 17.5h44" stroke="var(--ink)" stroke-width="2"/>
</g></svg>;
const BUS_ART = (color:string) => <svg viewBox="0 0 40 24" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round"><g filter="url(#rg-edge-crayon)">
  <rect x="2" y="3" width="36" height="15" rx="4" fill={color} stroke="var(--ink)" stroke-width="1.5"/>
  <rect x="6" y="6" width="7" height="5" rx="1" fill="var(--paper)"/><rect x="15" y="6" width="7" height="5" rx="1" fill="var(--paper)"/><rect x="24" y="6" width="5" height="5" rx="1" fill="var(--paper)"/>
  <rect x="31" y="6" width="5" height="10" rx="1" fill="var(--paper)" stroke="var(--ink)" stroke-width="1"/>
  <circle cx="10" cy="19" r="3.2" fill="var(--ink)"/><circle cx="30" cy="19" r="3.2" fill="var(--ink)"/>
</g></svg>;
// 한 줄에 다른 열차가 여럿이면 위아래로 나눠 쌓는다(PR #178 리뷰 — 같은 자리에 겹치면 앞 그림을 눌러도 마지막 단추가 받았다).
// 간격 13px(26px 그림 높이 ≈ 11px) · 쌓였을 땐 누를 자리도 그 간격만큼(syung.css .rg-train.stacked)
const STACK_PX = 13;
function TrainMark({ mark, color, pick, order = 0, count = 1, step = LIST_ROW_PX }:{ mark:RideMark; color:string; pick?:(mark:RideMark) => void; order?:number; count?:number; step?:number }) {
  const art = mark.bus ? BUS_ART(color) : SUBWAY_ART(color), size = mark.mine ? 'mine' : 'other';
  // 탄 것은 역 사이 간 몫(slide)만큼 선을 따라 옮긴다(syung.css .rg-train.mine --rg-slide)
  if (mark.mine || !mark.id || !pick) return <i class={`rg-train ${size}${mark.bus ? ' bus' : ''}`} style={mark.slide ? `--rg-slide:${mark.slide.toFixed(3)};--rg-step:${step}px` : undefined} aria-hidden="true">{art}</i>;
  // 다른 열차도 역 사이 간 몫만큼(--rg-slide × --rg-step — 옆 줄 역 점까지 거리 · 2026-11-26 사용자 「다 움직여」) · 쌓임 간격은 --rg-shift
  const id = mark.id, shift = (order - (count - 1) / 2) * STACK_PX, vars = [shift ? `--rg-shift:${shift}px` : '', mark.slide ? `--rg-slide:${mark.slide.toFixed(3)};--rg-step:${step}px` : ''].filter(Boolean).join(';');
  return <button type="button" class={`rg-train ${size}${count > 1 ? ' stacked' : ''}`} style={vars || undefined} aria-label={tr('{train} — 탄 열차로 바꾸기', { train: mark.name ?? tr('이 열차') })} onClick={() => pick({...mark, id})}>{art}</button>;
}
function RideList({ list, pick }:{ list:RideListView; pick?:(mark:RideMark) => void }) {
  const box = useRef<HTMLDivElement>(null), touching = useRef(false), waiting = useRef(false), opened = useRef(false);
  // 큰 줄 자리(focus): 역 사이를 달리는 중이면 다음 역 줄에 「다음은 여기예요」(2026-11-26 사용자 안 B — 점은 움직이지 않는다 · 배터리)
  const focus = list.ahead ? list.at + 1 : list.at;
  const centre = useCallback((smooth:boolean) => {
    const calm = !smooth || matchMedia('(prefers-reduced-motion:reduce)').matches;
    box.current?.scrollTo({top: focus * LIST_ROW_PX, behavior: calm ? 'auto' : 'smooth'});
  }, [focus]);
  useEffect(() => {
    if (touching.current) { waiting.current = true; return; }
    centre(opened.current);
    opened.current = true;
  }, [focus]);
  const release = useCallback(() => { touching.current = false; if (waiting.current) { waiting.current = false; centre(true); } }, [centre]);
  // 위 끝 빗금은 목록 안(RideHatch · 같이 스크롤) — 첫 줄 선이 목록 맨 위부터 내려온다(2026-11-26 사용자 「시작할 때 열차 라인은 안 끊기게 위에서부터 내려오게」 · syung.css .rg-list ol::before).
  // 아래 끝 그림 색 = 그림 위쪽(칸 아래 끝 76px 위)에 걸친 줄의 노선 색 — 갈아타기 줄이면 바로 아래 줄, 끝 너머면 마지막 줄. 스크롤 · 줄 수 · 줄 높이가 바뀔 때 다시 잰다
  // 마지막 줄 아래 끝이 그 선보다 내려와 있으면 그만큼 연필을 밀어 내린다(edgePush)
  const [edgeAt, setEdgeAt] = useState(-1), [edgePush, setEdgePush] = useState(0);
  const measure = useCallback(() => {
    const host = box.current;
    if (!host) return;
    const line = host.getBoundingClientRect().bottom - EDGE_BOTTOM_PX, items = [...host.querySelectorAll('ol > li')];
    const hit = items.findIndex(item => item.getBoundingClientRect().bottom > line);
    setEdgeAt(hit < 0 ? items.length - 1 : hit);
    const lastBottom = items.at(-1)?.getBoundingClientRect().bottom ?? line;
    setEdgePush(Math.max(0, Math.round(lastBottom - line)));
  }, []);
  useEffect(measure, [list.at, list.rows.length, measure]);
  const edgeRow = list.rows.slice(Math.max(0, edgeAt)).find(row => row.kind !== 'gap') ?? list.rows.findLast(row => row.kind !== 'gap');
  const edgeColor = edgeRow?.color ?? null;   // find 가 갈아타기 줄을 걸러 이미 역 · 구간 줄
  // 첫 줄 위로 이어 그을 선 색(첫 줄은 늘 역 · 구간 줄) — 첫 줄이 혼자 선 점(바로 뒤가 걷기 점선 · 위치 공유 받는 화면의 「출발」)이면 위로 긋지 않는다
  const head = list.rows[0], lone = head?.kind === 'stop' && head.edge === 'first' && list.rows[1]?.kind === 'gap';
  const headColor = head && head.kind !== 'gap' && !lone ? head.color : null;
  const pastClass = (order:number) => order < focus ? ' past' : '';   // 지나온 줄의 역 점 · 글씨는 살짝만 흐리게(2026-11-26 사용자 「살짝만」)
  const last = list.rows.length - 1;
  // 그 줄 역 점 → slide 쪽 옆 줄 역 점 거리(두 줄 높이의 반씩 — 큰 줄(focus)은 72px · syung.css .rg-list li.now)
  const rowPx = (order:number) => order === focus ? FOCUS_ROW_PX : LIST_ROW_PX;
  // 노선 선은 탄 열차가 간 만큼만 흐리게(2026-12-05 사용자 「내가 탄 지하철 이동만큼 옆 라인도」 — ridePassedPx): 줄마다 맨 위에서 그 자리까지 px(--rg-cut · syung.css li::after 마스크)
  const passed = ridePassedPx(list), rowTops:number[] = [];
  list.rows.reduce((top, _row, order) => { rowTops.push(top); return top + rowPx(order); }, 0);
  const cutStyle = (order:number) => {
    const cut = Math.min(rowPx(order), passed - (rowTops[order] ?? 0));
    return cut > 0 ? `;--rg-cut:${cut.toFixed(1)}px` : '';
  };
  const slideStep = (order:number, slide = 0) => (rowPx(order) + rowPx(order + Math.sign(slide))) / 2;
  // 같은 역 갈아타기로 승강장까지 걷는 중: 이번 줄 위 작은 글 없이, 바로 아래 갈아타기 점선 줄 옆에 「환승구간 걷는 중」(2026-12-03 사용자 「라인 옆에」)
  const walkGap = list.walking ? list.rows.findIndex((row, order) => order > focus && row.kind === 'gap') : -1;
  return <div class="rg-list-box"><div class="rg-list" ref={box} onScroll={measure} onTransitionEnd={measure} onTouchStart={() => { touching.current = true; }} onTouchEnd={release} onTouchCancel={release}>
    {headColor && <RideHatch color={headColor} past={passed > 0} />}
    <ol class={passed > 0 ? 'head-past' : undefined} style={headColor ? `--rg-head:${headColor}` : undefined}>
      {list.rows.map((row, order) => {
        const tail = order === last;   // 마지막 줄 선은 목록 끝(아래 끝 그림)까지 이어 긋는다
        // 갈아타기 줄은 점선만(글 없음 · 2026-11-26 사용자) — 걷는 중만 배지(위치 공유 받는 화면은 note 글 · 새싹이도 이 줄에)
        if (row.kind === 'gap') return <li class={`gap${pastClass(order)}`} style={cutStyle(order).slice(1) || undefined}>{order === walkGap && <>
          {list.me && <i class={list.me.flip ? 'rg-list-me flip' : 'rg-list-me'} aria-hidden="true" style={`background-image:url("./brand/characters/${list.me.image}")`} />}
          <span><em>{list.note ?? tr('환승구간 걷는 중')}</em></span>
        </>}</li>;
        if (row.kind === 'leg') return <li class={`leg${pastClass(order)}${tail ? ' tail' : ''}`} style={`--rg-line:${row.color}${cutStyle(order)}`}><b>{row.text}</b></li>;
        const now = order === focus, marks = row.marks ?? [], others = marks.filter(mark => !mark.mine);
        let note = order === 0 ? tr('여기서 탔어요') : tr('지금 여기예요');
        if (list.ahead) note = tr('다음은 여기예요');
        if (list.note) note = list.note;
        const tag = row.tag ?? (row.off ? rideOffText(list.rows, order) : null);
        return <li class={`stop${now ? ' now' : ''}${pastClass(order)}${row.edge ? ` ${row.edge}` : ''}${marks.length ? ' marked' : ''}${tail ? ' tail' : ''}`} style={`--rg-line:${row.color}${cutStyle(order)}`} aria-current={now ? 'step' : undefined}>
          {marks.map(mark => <TrainMark key={mark.id ?? 'mine'} mark={mark} color={row.color} pick={pick} order={others.indexOf(mark)} count={others.length} step={slideStep(order, mark.slide)} />)}
          {now && list.me && !list.walking && <i class={list.me.flip ? 'rg-list-me flip' : 'rg-list-me'} aria-hidden="true" style={`background-image:url("./brand/characters/${list.me.image}")`} />}
          {now && !list.walking && <small>{note}</small>}
          {/* 긴 이름은 줄 너비에 맞춰 글자를 줄인다(--rg-em 이름 폭 · --rg-tag 옆 표 폭 — syung.css .rg-list li.stop b · 2026-12-21 사용자 「텍스트 짤려」) */}
          <span style={`--rg-em:${rideNameEm(row.name).toFixed(2)};--rg-tag:${rideTagPx(tag)}px`}><b>{row.name}</b>{tag && <em>{tag}</em>}</span>
        </li>;
      })}
    </ol>
  </div>{edgeColor && <RideEdge color={edgeColor} push={edgePush} />}</div>;
}

// 새싹이가 선 승강장(2026-11-26 사용자 시안 H): 아이소 2:1 바닥이 화면 오른쪽 · 아래 끝까지, 뒷모서리 너머 선로 둘 · 맞은편 승강장(같은 타일)은
// 위로 갈수록 종이색으로 흐려진다. 1400×700 그림 · 발밑 = (1000,500) — 자리는 syung.css .rg-platform, 색은 .rg-pl-* (지도 색 palette.mts).
// 좌표 축: 앞으로(i) = 오른쪽 아래 (60,30) · 옆으로(j) = 오른쪽 위 (60,-30). 모양이 늘 같아 글로 한 번만 만든다
let platformSvg = '';
function platformArt():string {
  if (platformSvg) return platformSvg;
  const at = (i:number, j:number):[number, number] => [1000 + 60 * i + 60 * j, 500 + 30 * i - 30 * j];
  const pts = (list:[number, number][]) => list.map(point => point.map(num => num.toFixed(1)).join(',')).join(' ');
  const line = (cls:string, from:[number, number], to:[number, number], width?:number) =>
    `<line class="${cls}" x1="${from[0].toFixed(1)}" y1="${from[1].toFixed(1)}" x2="${to[0].toFixed(1)}" y2="${to[1].toFixed(1)}"${width ? ` stroke-width="${width}"` : ''}/>`;
  const poly = (cls:string, list:[number, number][]) => `<polygon class="${cls}" points="${pts(list)}"/>`;
  const drop = (point:[number, number], by:number):[number, number] => [point[0], point[1] + by];
  const back = -1.15, far = 14, side = 14, wide = 30, step = 0.5;   // back = 뒷모서리(선로 쪽) · step = 타일 한 칸
  // 승강장 바닥 무늬(새싹이 쪽 · 맞은편 같이): 노란 안전선 · 점자 블록 · 흰 격자 두 방향. edge = 선로 쪽 끝, dir = 선로에서 멀어지는 쪽(+1 · -1)
  const tiles = (edge:number, dir:number, end:number, span:number) => {
    let out = '';
    for (let row = edge + dir * step; dir > 0 ? row < end : row > end; row += dir * step) out += line('rg-pl-tile', at(row, -span), at(row, span));
    for (let col = -span; col <= span; col += step) out += line('rg-pl-tile', at(edge + dir * 0.38, col), at(end, col));
    out += line('rg-pl-safety', at(edge + dir * 0.12, -side), at(edge + dir * 0.12, side), 3);
    for (let dot = -side * 4; dot < side * 4; dot++) { const [cx, cy] = at(edge + dir * 0.24, dot / 4); out += `<circle class="rg-pl-dot" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="1.1"/>`; }
    return out;
  };
  // 선로 하나(c = 가운데): 자갈 · 침목 · 레일 둘
  const track = (mid:number) => {
    let out = poly('rg-pl-bal', [at(mid - 0.32, -side), at(mid - 0.32, side), at(mid + 0.32, side), at(mid + 0.32, -side)]);
    for (let tie = -side * 5; tie < side * 5; tie++) out += line('rg-pl-tie', at(mid - 0.22, tie / 5), at(mid + 0.22, tie / 5), 3);
    for (const off of [-0.13, 0.13]) out += line('rg-pl-rail', at(mid + off, -side), at(mid + off, side), 1.6);
    return out;
  };
  // 뒷모서리 너머(흐림 가림 안): 선로 바닥 · 선로 둘 · 맞은편 승강장(바닥 · 무늬 · 선로 쪽 벽 면) · 승강장 그늘
  const opposite = back - 2.1, beyond = back - 20;
  let rear = poly('rg-pl-pit', [at(opposite, -side), at(opposite, side), at(back, side), at(back, -side)]);
  rear += track(back - 0.6) + track(back - 1.5);
  rear += poly('rg-pl-top', [at(beyond, -wide), at(beyond, wide), at(opposite, wide), at(opposite, -wide)]);
  rear += tiles(opposite, -1, beyond, wide);
  rear += poly('rg-pl-wall', [at(opposite, -side), at(opposite, side), drop(at(opposite, side), 9), drop(at(opposite, -side), 9)]);
  rear += poly('rg-pl-lip', [at(back, -side), at(back, side), at(back - 0.18, side), at(back - 0.18, -side)]);
  // 새싹이 쪽 승강장: 뒷모서리 턱 · 바닥 · 무늬 · 발밑 그림자
  let front = poly('rg-pl-pit', [at(back, -side), at(back, side), drop(at(back, side), -5), drop(at(back, -side), -5)]);
  front += poly('rg-pl-top', [at(back, -side), at(back, side), at(far, side), at(far, -side)]);
  front += tiles(back, 1, far, side);
  front += '<ellipse class="rg-pl-shadow" cx="1000" cy="500" rx="26" ry="8"/>';
  // 흐림: 발밑 위 150px 까지 다 보이고 320px 에서 종이색(바탕이 비친다)
  const fade = '<defs><linearGradient id="rgPlFade" gradientUnits="userSpaceOnUse" x1="0" y1="180" x2="0" y2="350"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>'
    + '<mask id="rgPlMask" maskUnits="userSpaceOnUse" x="0" y="0" width="1400" height="700"><rect width="1400" height="700" fill="url(#rgPlFade)"/></mask></defs>';
  platformSvg = `<svg viewBox="0 0 1400 700">${fade}<g mask="url(#rgPlMask)">${rear}</g>${front}</svg>`;
  return platformSvg;
}

// 지하철 · 버스를 탄 동안 지도 대신(2026-11-25 사용자 결정): 「가고 있다」 풍경 움직임(lib/ride_info_motion — 지연 로드) · 여정 전체 역(버스는 정류장) 목록.
// 말풍선 카드(✕ · 다시 따라가기)는 그 위에 그대로 둔다
// 가운데 로고도 같은 모듈이 그린다(로그인 화면의 로고 움직임 — 노란 바탕 없이 · 2026-11-25 사용자)
// 내려서 할 일 · 내릴 곳 날씨는 말풍선 안에(RideCard — 시안 16)
function RideInfo({ info, pick, end }:{ info:RideInfoView; pick?:(mark:RideMark) => void; end:ComponentChild }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let gone = false, stop:(() => void) | null = null;
    void import('../lib/ride_info_motion.mts').then(motion => { if (!gone && box.current) stop = motion.startRideMotion(box.current); }).catch(() => { /* 풍경 없이 역 목록만 */ });
    return () => { gone = true; stop?.(); };
  }, []);
  return <section class="rg-info" aria-label={tr('타고 가는 곳')}>
    <div class="rg-info-view" aria-hidden="true"><div class="rg-info-scene" ref={box}></div></div>
    <i class="rg-platform" aria-hidden="true" dangerouslySetInnerHTML={{ __html: platformArt() }} />
    <RideList list={info.list} pick={pick} />
    {end}
  </section>;
}

// 목록의 다른 열차를 누르면 바로 바꾸지 않고 묻는다(2026-11-26 사용자 — 글은 lib/ride-along rideSwapAsk): 로그인 · 프로필 수정 팝업과 같은 레이어 팝업(LayerSheet · 바깥 .login-sheet — 열기는 user/account.mts openSheet 처럼 그린 뒤 open).
// [바꾸기]일 때만 actions.pick · [취소] · 가림막 · Esc 는 그대로. 정보 화면(.rg-info)은 제 쌓임 맥락이라 팝업은 그 밖(카드 옆)에 그린다
function SwapAsk({ mark, yes, no }:{ mark:RideMark; yes:() => void; no:() => void }) {
  const [open, setOpen] = useState(false), sure = useRef<HTMLButtonElement>(null), ask = rideSwapAsk(mark.name);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpen(true));
    sure.current?.focus({preventScroll: true});
    const key = (event:KeyboardEvent) => { if (event.key === 'Escape') { event.stopImmediatePropagation(); no(); } };
    window.addEventListener('keydown', key, true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', key, true); };
  }, []);
  return <div class={`login-sheet rg-swap${open ? ' open' : ''}`} onClick={event => { if ((event.target as HTMLElement).classList.contains('login-scrim')) no(); }}>
    <LayerSheet labelledBy="rgSwapTitle">
      <h2 id="rgSwapTitle">{ask.title}</h2>
      {ask.name && <p class="rg-swap-name">{ask.name}</p>}
      <div class="rg-swap-do">
        <button type="button" class="sy-btn sy-btn-secondary" onClick={no}>{ask.no}</button>
        <button type="button" class="sy-btn sy-btn-primary" ref={sure} onClick={yes}>{ask.yes}</button>
      </div>
    </LayerSheet>
  </div>;
}
// 정보 화면 + 카드 + (누른 열차가 있으면) 확인 팝업
// 타고 가기 끝내기 단추(2026-12-03 사용자 — 오른쪽 위 구석 · 지도 단추와 같은 판의 아이콘 단추 · 이름은 title · aria 「안내 종료」 · 말풍선을 접어도 남는다): 누르면 새싹이 물음(RideCard ending)
//  top: 걷는 동안 지도 칸 위 끝에서 잰 자리(머리 막대 높이가 화면마다 달라 그린 때 잰다) · 정보 화면 안에서는 CSS 그대로
//  빗금 틈은 칠하지 않고 도려낸다(mask) — 판이 반투명이라 판 색으로 칠하면 띠가 보인다
const RideEndIcon = () => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width={RIDE_END_ICON.stroke} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <mask id="rgEndGap" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none" /><path d={RIDE_END_ICON.slash} stroke="#000" stroke-width={RIDE_END_ICON.gap} /></mask>
  <g mask="url(#rgEndGap)">
    <path d={RIDE_END_ICON.route} />
    {RIDE_END_ICON.dots.map(([cx, cy]) => <circle key={`${cx},${cy}`} cx={cx} cy={cy} r={RIDE_END_ICON.dotR} fill="currentColor" stroke="none" />)}
  </g>
  <path d={RIDE_END_ICON.slash} />
</svg>;
const RIDE_END_SIZE = 44;   // 끝내기 단추 높이(syung.css .rg-end) — 걷는 동안 공유 단추를 그 아래 8 에 둔다
const RideEnd = ({ ask, top }:{ ask:() => void; top?:number }) => <button type="button" class={top === undefined ? 'rg-end' : 'rg-end rg-end-map'} style={top === undefined ? undefined : `top:calc(${top}px + var(--safe-top))`} title={RIDE_END_LABEL} aria-label={RIDE_END_LABEL} onClick={ask}><RideEndIcon /></button>;

function RideInfoCard({ view, actions, share }:{ view:RideCardView; actions:RideCardActions; share?:RideShareSend }) {
  const info = view.info, pick = actions.pick;
  const [asking, setAsking] = useState<RideMark | null>(null), [ending, setEnding] = useState(false);
  const yes = () => { const id = asking?.id; setAsking(null); if (id) pick?.(id); };
  // 끝내기 단추 자리: 메뉴 단추 바로 아래(2026-12-30 사용자) — 탄 동안(정보 화면) = 풍경 그림 아래 역 목록 오른쪽(2026-12-31 사용자) · 걷는 동안 = 지도 오른쪽 위(숨긴 지도 단추 — 내 위치 — 자리 · 메뉴 한 칸은 syung.css 가 내린다, 넓은 화면은 메뉴가 머리줄이라 첫 칸)
  // 묻는 동안엔 단추를 감춘다(앱 RideCard 와 같다 — 리뷰)
  // 보기 전용(view.watch — 위치 공유 받는 화면 ui/ride_watch)은 끝낼 타고 가기가 없어 단추를 그리지 않는다
  // 위치 공유 단추(share — 웹만 · 본체가 넘긴다): 탄 동안 · 걷는 동안 모두 끝내기 단추 바로 아래(components/ride_share · 2026-12-29 사용자) — 낮은 화면(걷는 동안 700 이하 · 탄 동안 660 이하)만 끝내기 왼쪽(syung.css)
  const ask = () => setEnding(true), arrived = !!view.arrival;
  const mapTop = info || arrived ? 0 : document.getElementById('map')?.getBoundingClientRect().top ?? 0;
  const corner = ending || view.watch ? null : <><RideEnd ask={ask} />{share && <RideShare sender={share} />}</>;
  return <>
    {info && <RideInfo info={info} pick={pick ? setAsking : undefined} end={corner} />}
    {!info && !arrived && !ending && !view.watch && <><RideEnd ask={ask} top={mapTop + 14} />{share && <RideShare sender={share} top={mapTop + 14 + RIDE_END_SIZE + 8} />}</>}
    <RideCard view={view} actions={actions} ending={ending} setEnding={setEnding} />
    {asking && <SwapAsk key={asking.id} mark={asking} yes={yes} no={() => setAsking(null)} />}
    {share && <RideShareSheet sender={share} />}
  </>;
}

// 장면·플레이어를 못 받으면 기존 말풍선으로 복귀한다. MapArrival 정리에서 내 위치 숨김도 해제된다.
function ArrivalCard({ view, actions, map, hideMe }:{ view:RideCardView; actions:RideCardActions; map:ArrivalMap; hideMe?:(on:boolean) => void }) {
  const [failed, setFailed] = useState(false), fail = useCallback(() => setFailed(true), []);
  const at = view.arrival?.at;
  if (failed || !view.arrival || !at) return <RideCard view={view} actions={actions} />;
  return <MapArrival map={map} at={at} hideMe={hideMe} arrival={view.arrival} onClose={actions.close} onError={fail} onPlayed={actions.played} />;
}

// 카드 자리(ui/ride_along 이 만든다)에 그리기 · 다시 그리기 · 치우기(view 가 null)
// 길 끝 깃발은 그리지 않는다(2026-11-26 사용자 「깃발 아예 없애기」 — 타는 동안 · 도착 모두).
// 도착하면 말풍선 대신 지도 속 도착 자리에서 연기한다(MapArrival — map · 도착 자리가 있을 때만, 없으면 「슝 도착!」 말풍선).
// share: 위치 공유 보내기(ui/ride_share_send — 웹 타고 가기만 · 앱 지도 모드 · 공유 받는 화면은 없음)
export function drawRideCard(host:HTMLElement, view:RideCardView | null, actions:RideCardActions, map?:ArrivalMap, hideMe?:(on:boolean) => void, share?:RideShareSend):void {
  const at = view?.arrival?.at;
  if (view?.arrival && map && at) { render(<ArrivalCard key="arrival" view={view} actions={actions} map={map} hideMe={hideMe} />, host); return; }
  // 정보 화면(info) ↔ 지도 카드가 바뀌어도 카드가 같은 자리에 남게(접힘 · 끝내기 물음이 풀리지 않게) 늘 같은 틀(RideInfoCard)로 그린다
  render(view ? <RideInfoCard key="info" view={view} actions={actions} share={share} /> : null, host);
}
