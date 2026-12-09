// 위치 공유가 끝난 화면(2026-12-05 사용자 「공유가 끝난 거는 화면 다 날리고 새로운 화면」 · 색연필 노트 시안 b 로 정함): 타고 가기 틀(풍경 · 역 목록 · 말풍선 · ✕) 대신 이 화면 하나.
// 그릴 거리(글 · 그림 · 단추)는 lib/ride-share shareEndedView — 여기서는 그리기만. ui/ride_watch 가 끝남일 때만 지연 로드한다.
// 위 = 내려오던 색연필 선이 끊긴 자리에 끝난 알림 · 점선 아래 = 짧은 슝 소개(한 줄 + 기능 셋 · 색연필 아이콘) · 맨 아래 = 앱 받기 · 웹에서 열기
import { tr } from '../i18n/index.mts';
import { render } from 'preact';
import type { ShareEndedView, ShareFeatureIcon, ShareStoreLink } from '../lib/ride-share.mts';

// 스토어 로고(배지 왼쪽) — App Store 는 사과 · Google Play 는 네 색 삼각형. 출시 때 스토어가 주는 공식 배지 그림으로 바꿔 끼운다
function StoreLogo({ store }:{ store:ShareStoreLink['store'] }) {
  if (store === 'ios') return <svg class="se-badge-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg>;
  return <svg class="se-badge-logo" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#00a0ff" d="M1.337.924a1.486 1.486 0 0 0-.112.568v21.017c0 .217.045.419.124.6l11.155-11.087z"/>
    <path fill="#00f076" d="M13.544 10.989l3.258-3.238L3.45.195a1.466 1.466 0 0 0-.946-.179z"/>
    <path fill="#ffd500" d="M22.018 13.298l-3.919 2.218-3.515-3.493 3.543-3.521 3.891 2.202a1.49 1.49 0 0 1 0 2.594z"/>
    <path fill="#f43249" d="M13.544 13.056l-11 10.933c.298.036.612-.016.906-.183l13.324-7.54z"/>
  </svg>;
}
const STORE_NAME:Record<ShareStoreLink['store'], string> = { ios: 'App Store', android: 'Google Play' };

// 맨 아래: 스토어 배지(검은 바탕 · 로고 · 작은 줄 「슝 앱 받기」 + 큰 스토어 이름 — 스토어 배지 모양) + 같은 높이의 「웹에서 열기」(지도 아이콘 — 소개 사이트 「웹에서 바로 열기」 단추와 같은 그림)
// 스토어가 없으면 배지 대신 출시 예정 한 줄
function Get({ view }:{ view:ShareEndedView }) {
  return <div class="se-get">
    {view.soon && <p class="se-soon">{view.soon}</p>}
    <div class="se-get-row">
      {view.stores.map(link =>
        <a key={link.href} class="se-badge" href={link.href} target="_blank" rel="noopener" aria-label={link.label}>
          <StoreLogo store={link.store} />
          <span class="se-badge-words"><small>{tr('슝 앱 받기')}</small><b>{STORE_NAME[link.store]}</b></span>
        </a>)}
      <a class="se-web" href={view.web.href}>
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/></svg>
        {view.web.label}
      </a>
    </div>
  </div>;
}

// 색연필 질감(ride_card #rg-crayon 과 같은 값 — 끝난 화면은 카드를 안 그리니 따로 둔다). 화면의 색연필 그림이 모두 이 하나를 쓴다
function Crayon() {
  return <svg class="se-defs" width="0" height="0" aria-hidden="true">
    <filter id="se-crayon" x="-20%" y="-20%" width="140%" height="140%">
      <feTurbulence type="fractalNoise" baseFrequency=".12" numOctaves="2" seed="4" result="wobble"/>
      <feDisplacementMap in="SourceGraphic" in2="wobble" scale="2.6" result="shape"/>
      <feTurbulence type="fractalNoise" baseFrequency=".8 .5" numOctaves="2" seed="9"/>
      <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.6 2.4" result="grain"/>
      <feComposite in="shape" in2="grain" operator="in"/>
    </filter>
    {/* 작은 아이콘용 — 흔들림을 줄여 작게 봐도 모양이 읽히게(결은 같다) */}
    <filter id="se-crayon-fine" x="-20%" y="-20%" width="140%" height="140%">
      <feTurbulence type="fractalNoise" baseFrequency=".3" numOctaves="2" seed="4" result="wobble"/>
      <feDisplacementMap in="SourceGraphic" in2="wobble" scale=".8" result="shape"/>
      <feTurbulence type="fractalNoise" baseFrequency="1.6 1" numOctaves="2" seed="9"/>
      <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.2 2.2" result="grain"/>
      <feComposite in="shape" in2="grain" operator="in"/>
    </filter>
  </svg>;
}
// 위에서 내려오던 선이 끊기고 그 끝에 색연필 한 자루(타고 가기 목록 아래 끝 그림과 같은 모양 — ride_card RideEdge)
function Stopped() {
  return <svg class="se-b-line" viewBox="0 0 120 150" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <g filter="url(#se-crayon)">
      <path class="ink" d="M22 -6V96l-3 6 5 4-4 5 2 5" stroke-width="4.4"/>
      <g transform="translate(22 128) rotate(-28)">
        <path class="wood" d="M1 0l13-6v12z"/><path class="lead" d="M0 0l5.5-2.5v5z"/>
        <rect class="body" x="14" y="-6" width="60" height="12"/><path class="shade" d="M14 2.5h60"/>
        <rect class="band" x="74" y="-6" width="8" height="12"/><rect class="rubber" x="82" y="-6" width="9" height="12" rx="3"/>
      </g>
    </g>
  </svg>;
}
// 글씨 뒤 형광펜 한 줄(색연필로 두 번 그은 듯)
function Marker() {
  return <svg class="se-b-marker" viewBox="0 0 200 24" preserveAspectRatio="none" fill="none" stroke-linecap="round" aria-hidden="true">
    <g filter="url(#se-crayon)"><path d="M4 15C60 11 130 10 196 12" stroke-width="13"/><path d="M10 19C70 17 140 16 190 18" stroke-width="6" opacity=".6"/></g>
  </svg>;
}
// 기능 아이콘(색연필 선 — 열차 앞모습 · 두 곳을 잇는 길 · 승차권)
const ICON_PATHS:Record<ShareFeatureIcon, string[]> = {
  train: ['M10 4h12a5 5 0 0 1 5 5v12a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V9a5 5 0 0 1 5-5z', 'M5 14h22', 'M11 19.5h.1M21 19.5h.1', 'M10 24l-3 4M22 24l3 4'],
  route: ['M7 25c0-6 18-4 18-11', 'M7 28.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z', 'M25 14s-5-4-5-7.5a5 5 0 0 1 10 0C30 10 25 14 25 14z'],
  ticket: ['M4 9h24v4.5a2.5 2.5 0 0 0 0 5V23H4v-4.5a2.5 2.5 0 0 0 0-5z', 'M21 9.5v13', 'M8.5 14h8M8.5 18h5'],
};
function FeatureIcon({ icon }:{ icon:ShareFeatureIcon }) {
  return <span class="se-b-icon" aria-hidden="true">
    <svg viewBox="0 0 32 32" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <g filter="url(#se-crayon-fine)">{ICON_PATHS[icon].map(path => <path key={path} d={path} stroke-width="2.2" />)}</g>
    </svg>
  </span>;
}

function Intro({ view }:{ view:ShareEndedView }) {
  const { intro } = view;
  return <section class="se-b-intro" aria-labelledby="se-intro">
    <div class="se-b-hello">
      <div class="se-b-hello-words">
        <p class="se-b-brand"><img src="./brand/syung-light.svg" alt="" width="26" height="26" />{tr('슝')}</p>
        <p class="se-b-tag"><Marker /><span>{intro.tag}</span></p>
      </div>
      <i class={`se-sprout${view.flip ? ' flip' : ''}`} aria-hidden="true" style={`background-image:url("./brand/characters/${view.image}")`} />
    </div>
    <h2 id="se-intro" class="se-b-head">{intro.head}</h2>

    <ul class="se-b-feats">
      {intro.features.map(feature =>
        <li key={feature.title}>
          <FeatureIcon icon={feature.icon} />
          <div><h3>{feature.title}</h3><p>{feature.body}</p></div>
        </li>)}
    </ul>

    <Get view={view} />
  </section>;
}

// 색연필 노트: 왼쪽 위에서 내려오던 노선이 끊긴 자리에 끝난 알림 · 점선 아래로 슝 소개
function Notebook({ view }:{ view:ShareEndedView }) {
  return <main class="se se-b" aria-labelledby="se-title">
    <Crayon />
    <header class="se-b-top">
      <Stopped />
      <div class="se-b-note"><h1 id="se-title">{view.title}</h1><p>{view.sub}</p></div>
    </header>
    <Intro view={view} />
  </main>;
}

export function drawShareEnded(host:HTMLElement, view:ShareEndedView):void {
  render(<Notebook view={view} />, host);
}
