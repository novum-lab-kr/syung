// 위치기반서비스 이용 동의 시트(2026-12-01): 이 기기에서 위치를 처음 쓰려 할 때 브라우저 권한 앞에 한 번. 틀 · 모양은 로그인 팝업(손잡이 · 가운데 맞춘 Jua 제목 · 12px 모서리 단추 둘을 세로로)과 같고 앱 LocationConsentSheet.tsx 가 같은 값으로 그린다.
// 글 · 저장은 user/location_consent.mts. [동의하고 계속]이면 true · [취소] · 가림막 · Esc 면 false. 한 번 답하면 지운다.
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { legalHref } from '../i18n/index.mts';
import { LOCATION_CONSENT_TERMS, LOCATION_CONSENT_TEXT as text } from '../user/location_consent.mts';
import { LayerSheet } from './layer_sheet.tsx';

export function LocationConsent({ answer }:{ answer:(ok:boolean) => void }) {
  const [open, setOpen] = useState(false), card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpen(true));
    card.current?.focus({preventScroll: true});   // 열자마자 단추에 포커스 링이 뜨지 않게 카드째 받는다(Tab 은 다음 단추부터)
    const key = (event:KeyboardEvent) => { if (event.key === 'Escape') { event.stopImmediatePropagation(); answer(false); } };
    window.addEventListener('keydown', key, true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', key, true); };
  }, []);
  return <div class={`login-sheet loc-consent${open ? ' open' : ''}`} onClick={event => { if ((event.target as HTMLElement).classList.contains('login-scrim')) answer(false); }}>
    <LayerSheet labelledBy="locConsentTitle" cardRef={card}>
      <h2 id="locConsentTitle">{text.title}</h2>
      <p class="loc-consent-body">{text.body}</p>
      <div class="loc-consent-do">
        <button type="button" class="loc-consent-btn agree" onClick={() => answer(true)}>{text.agree}</button>
        <button type="button" class="loc-consent-btn" onClick={() => answer(false)}>{text.cancel}</button>
      </div>
      <a class="loc-consent-link" href={legalHref(LOCATION_CONSENT_TERMS)} target="_blank" rel="noopener noreferrer">{text.link}</a>
    </LayerSheet>
  </div>;
}

export function askLocationConsent(box:HTMLElement):Promise<boolean> {
  box.hidden = false;
  return new Promise(done => {
    const answer = (ok:boolean) => { render(null, box); box.hidden = true; done(ok); };
    render(<LocationConsent answer={answer} />, box);
  });
}
