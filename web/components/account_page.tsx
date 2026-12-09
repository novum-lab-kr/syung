// 내 정보 쪽 틀: 프로필 · 내 통계 · 계정(로그인한 기기 · 내려받기) · 약관 및 정책 묶음 · 로그아웃 · 탈퇴하기 묶음 · 탈퇴 확인. props 만 받아 그린다.
// 받기 · 바꾸기 · 알림은 화면(user/account.mts · account_view.tsx). 단추 id 는 옛 화면 그대로 — 스타일은 syung.css.
import { legalHref, tr } from '../i18n/index.mts';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { LayerSheet } from './layer_sheet.tsx';

export interface Session { id:string; device:string; current?:boolean; lastUsedAt:number; createdAt:number }
// 약관 줄(새 탭으로 연다) · 줄 끝 그림
const LEGAL = [['./privacy.html', tr('개인정보처리방침')], ['./terms.html', tr('이용약관')], ['./location-terms.html', tr('위치기반서비스 이용약관')]] as const;
const OPEN = <svg class="menu-chev" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>;
const CHEVRON = <svg class="menu-chev" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>;
const monthDay = (seconds:number) => { const date = new Date(seconds * 1000); return tr('{month}월 {day}일', { month: date.getMonth() + 1, day: date.getDate() }) };

export interface DeviceListProps {
  sessions:Session[]; busy:string[];   // busy: 로그아웃을 보내는 중인 기기(단추 막음)
  onLogoutDevice?:(id:string) => void; onLogoutOthers?:() => void; onExport?:() => void;
}
// 로그인한 기기 목록 · 다른 기기 모두 로그아웃 · 내 데이터 내려받기
export function DeviceList({ sessions, busy, onLogoutDevice, onLogoutOthers, onExport }:DeviceListProps) {
  return <>
    <p class="acct-sub">{tr('로그인한 기기 {n}대', { n: sessions.length })}</p>
    <ul class="dv-list">{sessions.map(item => <li data-session={item.id}><span class="dv-name">{item.device}{item.current && <em>{tr('이 기기')}</em>}</span>
      <small>{tr('마지막 사용 {used} · 로그인 {login}', { used: monthDay(item.lastUsedAt), login: monthDay(item.createdAt) })}</small>
      {!item.current && <button type="button" class="dv-out" disabled={busy.includes(item.id)} onClick={() => onLogoutDevice?.(item.id)}>{tr('로그아웃')}</button>}</li>)}</ul>
    <div class="dv-actions">{sessions.length > 1 && <button type="button" id="deviceOthers" onClick={() => onLogoutOthers?.()}>{tr('다른 기기 모두 로그아웃')}</button>}
      <button type="button" id="dataExport" onClick={() => onExport?.()}>{tr('내 데이터 내려받기')}</button></div>
    <p class="st-note">{tr('내려받기: 회원 정보 · 로그인 기기 · 승차권 · 날짜별 사용 횟수를 JSON 파일 하나로 받아요.')}</p>
  </>;
}

// 탈퇴 확인: 화면 가운데 모달(2026-12-02 사용자 「탈퇴확인은 모달팝업으로」) — 열차 바꾸기 확인(ride_card.tsx SwapAsk)과 같은 틀(.login-sheet + LayerSheet · Esc · 가림막 누르면 닫기),
// 휴대폰에서도 가운데(.event-modal 과 같은 자리 규칙 .account-ask). 문구 · 단추 id 는 옛 확인 칸 그대로 · 열면 [탈퇴]에 초점, 닫으면 「탈퇴하기」 줄로 돌려준다
function DeleteAsk({ busy, no, yes }:{ busy:boolean; no:() => void; yes:() => void }) {
  const [open, setOpen] = useState(false), sure = useRef<HTMLButtonElement>(null);
  const busyRef = useRef(busy); busyRef.current = busy;   // 탈퇴를 보내는 중엔 취소 · Esc · 가림막으로 닫지 않는다(앱과 같게)
  const cancel = () => { if (busyRef.current) return; no(); document.getElementById('accountDelete')?.focus({preventScroll: true}); };
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpen(true));
    sure.current?.focus({preventScroll: true});
    const key = (event:KeyboardEvent) => { if (event.key === 'Escape') { event.stopImmediatePropagation(); cancel(); } };
    window.addEventListener('keydown', key, true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', key, true); };
  }, []);
  return <div id="accountConfirm" class={`login-sheet account-ask${open ? ' open' : ''}`} onClick={event => { if ((event.target as HTMLElement).classList.contains('login-scrim')) cancel(); }}>
    <LayerSheet labelledBy="accountConfirmTitle">
      <h2 id="accountConfirmTitle">{tr('탈퇴하면 승차권까지 모두 지워져요')}</h2>
      <div class="account-ask-do"><button id="accountConfirmNo" type="button" class="sy-btn sy-btn-secondary" disabled={busy} onClick={cancel}>{tr('취소')}</button>
        <button id="accountConfirmYes" type="button" class="sy-btn sy-btn-primary danger" ref={sure} disabled={busy} onClick={yes}>{tr('탈퇴')}</button></div>
    </LayerSheet>
  </div>;
}

export interface AccountPageProps {
  profile:ComponentChildren;   // 프로필 줄
  statsShown:boolean; stats?:ComponentChildren;   // 통계 칸 · 받기 전엔 비어 있다
  safeShown:boolean; safe?:ComponentChildren;   // 기기 목록 칸 · 받기 전엔 비어 있다
  confirmOpen:boolean; deleting?:boolean;   // deleting: 탈퇴를 보내는 중
  onLogout?:() => void; onDeleteAsk?:() => void; onDeleteNo?:() => void; onDeleteYes?:() => void;
}
export function AccountPage({ profile, statsShown, stats, safeShown, safe, confirmOpen, deleting = false, onLogout, onDeleteAsk, onDeleteNo, onDeleteYes }:AccountPageProps) {
  return <>
    {profile}
    <section id="accountStats" class="acct-sec" aria-labelledby="accountStatsTitle" hidden={!statsShown}><h4 id="accountStatsTitle" class="pf-l">{tr('내 통계')}</h4>
      <div id="accountStatsBody" aria-live="polite">{stats}</div></section>
    <section id="accountSafe" class="acct-sec" aria-labelledby="accountSafeTitle" hidden={!safeShown}><h4 id="accountSafeTitle" class="pf-l">{tr('계정')}</h4>
      <div id="accountSafeBody">{safe}</div></section>
    <h4 id="accountLegalTitle" class="pf-l account-group-h">{tr('약관 및 정책')}</h4>
    <div class="account-group" role="group" aria-labelledby="accountLegalTitle">{LEGAL.map(([href, label]) => <a class="menu-item" href={legalHref(href)} target="_blank" rel="noopener"><span class="setting-name">{label}</span>{OPEN}</a>)}</div>
    <div class="account-group"><button id="accountLogout" class="menu-item" type="button" onClick={() => onLogout?.()}><span class="setting-name">{tr('로그아웃')}</span></button>
      <button id="accountDelete" type="button" class="menu-item account-delete" onClick={() => onDeleteAsk?.()}><span class="setting-name">{tr('탈퇴하기')}</span>{CHEVRON}</button></div>
    {confirmOpen && <DeleteAsk busy={deleting} no={() => onDeleteNo?.()} yes={() => onDeleteYes?.()} />}
  </>;
}
