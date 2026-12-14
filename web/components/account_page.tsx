// 내 정보 쪽 틀: 프로필 · 내 통계 · 약관 및 정책 줄 · 로그아웃 단추 · 맨 아래 탈퇴하기(작은 글 단추) · 탈퇴 확인. props 만 받아 그린다.
// 받기 · 바꾸기 · 알림은 화면(user/account.mts · account_view.tsx). 단추 id 는 옛 화면 그대로 — 스타일은 syung.css.
import { legalHref, tr } from '../i18n/index.mts';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { LayerSheet } from './layer_sheet.tsx';

// 약관 줄(새 탭으로 연다) · 줄 끝 그림(바깥 열기)
const LEGAL = [['./privacy.html', tr('개인정보처리방침')], ['./terms.html', tr('이용약관')], ['./location-terms.html', tr('위치기반서비스 이용약관')]] as const;
const OPEN = <svg class="menu-chev" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>;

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
  confirmOpen:boolean; deleting?:boolean;   // deleting: 탈퇴를 보내는 중
  onLogout?:() => void; onDeleteAsk?:() => void; onDeleteNo?:() => void; onDeleteYes?:() => void;
}
export function AccountPage({ profile, statsShown, stats, confirmOpen, deleting = false, onLogout, onDeleteAsk, onDeleteNo, onDeleteYes }:AccountPageProps) {
  return <>
    {profile}
    <section id="accountStats" class="acct-sec" aria-labelledby="accountStatsTitle" hidden={!statsShown}><h4 id="accountStatsTitle" class="pf-l">{tr('내 통계')}</h4>
      <div id="accountStatsBody" aria-live="polite">{stats}</div></section>
    {/* 약관은 서랍 첫 목록(.menu-nav)처럼 배경 없는 맨 줄 + 가는 선 → 선 아래 로그아웃은 가로 가득 보조 단추(2026-12-14 사용자 「로그아웃 버튼형태로」 · 탈퇴 확인 [취소]와 같은 모양).
        탈퇴는 로그아웃에서 떨어진 맨 아래 작은 글 단추(실수로 누르기 어렵게 · 누르면 확인 모달) */}
    <h4 id="accountLegalTitle" class="pf-l account-group-h">{tr('약관 및 정책')}</h4>
    <div class="account-group" role="group" aria-labelledby="accountLegalTitle">{LEGAL.map(([href, label]) => <a class="menu-item" href={legalHref(href)} target="_blank" rel="noopener"><span class="setting-name">{label}</span>{OPEN}</a>)}</div>
    <div class="account-group account-out"><button id="accountLogout" class="sy-btn sy-btn-secondary account-logout" type="button" onClick={() => onLogout?.()}>{tr('로그아웃')}</button></div>
    <button id="accountDelete" type="button" class="account-delete" onClick={() => onDeleteAsk?.()}>{tr('탈퇴하기')}</button>
    {confirmOpen && <DeleteAsk busy={deleting} no={() => onDeleteNo?.()} yes={() => onDeleteYes?.()} />}
  </>;
}
