// 위치기반서비스 이용 동의(2026-12-01 사용자 「동의 이번에 같이 넣어줘」): 이 기기에서 위치를 처음 쓰려 할 때 브라우저 위치 권한을 묻기 전에 한 번 받는다.
// 동의한 날짜(ISO)를 기기(localStorage)에 적고, 있으면 다시 묻지 않는다. 취소하면 동의를 적지 않아 손으로 위치를 쓸 때(내 위치 · 타고 가기)마다 다시 묻는다(그 동작만 멈춘다).
// 저절로 묻기(지도가 처음 뜰 때)는 한 번 취소한 기기에서는 하지 않는다 — 취소 기억은 동의와 다른 이름(LOCATION_DECLINED_KEY)이고 동의로 치지 않는다(2026-12-18 사용자 피드백 「언어 바꿀 때마다 위치 모달이 다시 뜨는 것도 거슬려」).
// 앱 지도 모드(웹뷰)는 앱이 같은 동의를 먼저 받으니(app/src/map/locationConsent.ts — 저장 이름 · 글이 같다) 여기서는 늘 동의한 것으로 본다.
// 시트 그리기는 components/location_consent.tsx(처음 물을 때만 받는다). 이 파일은 고르기 · 저장만 — 브라우저 것은 넘겨받아 Node 시험이 그대로 돌린다.
// 서버 기록(2026-12-01 계획서 「위치 동의 서버 기록」): 동의 · 철회 때 LOCATION_CONSENT_EVENT 로 알리고, 로그인 중이면 user/account.mts 가 POST /api/me/location-consent 로 조용히 보낸다.
// 이 모듈은 로그인 여부(me)를 모르니 알리기만 한다. 서버 기록은 기록만 — 시트를 다시 물을지는 지금처럼 이 기기의 기록으로 정한다(D4).

import { tr } from '../i18n/index.mts';
export const LOCATION_CONSENT_KEY = 'syung.location-consent';   // 앱(AsyncStorage 아닌 SecureStore)과 같은 이름
export const LOCATION_DECLINED_KEY = 'syung.location-declined';   // 취소한 때(ISO) — 저절로 묻기만 막는다(앱과 같은 이름)
export const LOCATION_CONSENT_TERMS = './location-terms.html';
export const LOCATION_TERMS_VERSION = '2027-01-08';   // 위치기반서비스 이용약관 판(앱과 같은 이름 · 같은 값 — 약관을 고치면 올린다)
export const LOCATION_CONSENT_EVENT = 'syung:location-consent';   // 동의 · 철회를 알리는 이벤트(detail: LocationConsentRecord)

// 서버에 보내는 본문(server/services/location_consent.py clean_location_consent 와 같은 모양)
export interface LocationConsentRecord {
  action:'agree' | 'withdraw';
  at:string;   // 기기에서 동의 · 철회한 때(ISO · 시간대 Z)
  termsVersion?:string;
  source:'web';
  migrated?:true;   // 기기에 있던 동의를 로그인 때 올림(서버는 그 회원 기록이 없을 때만 적는다)
}

// 시트 글(앱 app/src/sheets/LocationConsentSheet.tsx 와 같은 글)
export const LOCATION_CONSENT_TEXT = Object.freeze({
  title: tr('내 위치를 써도 될까요?'),
  body: tr('내 위치 단추 · 길찾기 출발점 · 타고 가기를 누를 때 이 기기의 위치를 받아 지도에 보여 줘요. 길찾기에 쓴 위치는 저장하지 않고, 승차권에 「내 위치」로 담을 때만 그 자리가 저장돼요.'),
  link: tr('위치기반서비스 이용약관'),
  agree: tr('동의하고 계속'),
  cancel: tr('취소'),
});

// 설정의 「위치 동의 철회」 줄 · 쪽 글(name 은 줄과 쪽 제목 · note 와 action 은 쪽의 설명과 단추 — 앱 app/src/components/menu/Device.tsx 와 같은 글 — 2026-12-01 결정 R3)
export const LOCATION_WITHDRAW_TEXT = Object.freeze({
  name: tr('위치 동의 철회'),
  note: tr('이 기기에서 위치 받기를 멈추고 동의를 거둬요'),
  action: tr('동의 철회'),
});

export interface LocationConsentDeps {
  storage:{ getItem(key:string):string | null; setItem(key:string, value:string):void; removeItem?(key:string):void } | null;
  now:() => number;
  appMode:boolean;   // 앱 지도 모드: 앱이 먼저 받았다
  ask:() => Promise<boolean>;   // 시트를 띄워 [동의하고 계속]이면 true · 취소 · 닫기면 false
  record?:(entry:LocationConsentRecord) => void;   // 동의 · 철회를 알린다(앱 지도 모드는 앱이 보내니 넘기지 않는다)
}

export function createLocationConsent(deps:LocationConsentDeps) {
  const read = () => { try { return Boolean(deps.storage?.getItem(LOCATION_CONSENT_KEY)); } catch { return false; } };
  const declined = () => { try { return Boolean(deps.storage?.getItem(LOCATION_DECLINED_KEY)); } catch { return false; } };
  let agreed = deps.appMode || read(), refused = declined(), pending:Promise<boolean> | null = null;
  const listeners = new Set<(on:boolean) => void>();
  const change = (on:boolean) => { agreed = on; listeners.forEach(listener => listener(on)); };
  const remember = (key:string, at:string | null) => { try { if (at) deps.storage?.setItem(key, at); else deps.storage?.removeItem?.(key); } catch { /* 못 적으면 다음에 한 번 더 묻는다 */ } };
  const ensure = ():Promise<boolean> => {
    if (agreed) return Promise.resolve(true);
    pending ??= deps.ask().catch(() => null).then(ok => {
      pending = null;
      if (ok === null) return false;   // 시트를 못 받은 것은 취소가 아니다
      const at = new Date(deps.now()).toISOString();
      refused = !ok;
      remember(LOCATION_DECLINED_KEY, ok ? null : at);
      if (ok) {
        change(true);
        remember(LOCATION_CONSENT_KEY, at);
        deps.record?.({action: 'agree', at, termsVersion: LOCATION_TERMS_VERSION, source: 'web'});
      }
      return ok;
    });
    return pending;
  };
  return {
    agreed: () => agreed,
    // 동의 상태가 바뀔 때마다 부른다(설정의 철회 줄 표시)
    subscribe(listener:(on:boolean) => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    // 동의 철회: 이 기기의 동의 기록을 지운다(앱 지도 모드는 앱이 쥔 동의라 여기서는 아무것도 안 한다) — 위치 받기를 멈추는 것은 부르는 쪽
    withdraw() {
      if (deps.appMode) return;
      try { deps.storage?.removeItem?.(LOCATION_CONSENT_KEY); } catch { /* 못 지워도 이번 방문은 동의 아님 */ }
      change(false);
      deps.record?.({action: 'withdraw', at: new Date(deps.now()).toISOString(), source: 'web'});
    },
    // 위치를 처음 묻는 자리마다 브라우저 권한 요청 앞에서 부른다. 동시에 여러 곳이 불러도 시트는 하나
    ensure,
    // 사람이 누르지 않았는데 묻는 자리(지도가 처음 뜰 때): 이미 떠 있는 시트가 있으면 그 답을 같이 기다리고, 취소한 적이 있으면 묻지 않는다
    ensureQuietly: ():Promise<boolean> => !agreed && !pending && refused ? Promise.resolve(false) : ensure(),
  };
}

// 로그인 직후 한 번 올릴 기기 동의(D2): 기기에 적힌 날짜 그대로 · 약관 판은 모르니 비운다. 동의 기록이 없거나 날짜를 못 읽으면 null
export function deviceConsentRecord(storage:LocationConsentDeps['storage']):LocationConsentRecord | null {
  let stored:string | null = null;
  try { stored = storage?.getItem(LOCATION_CONSENT_KEY) ?? null; } catch { return null; }
  const time = stored ? Date.parse(stored) : Number.NaN;
  if (Number.isNaN(time)) return null;
  return {action: 'agree', at: new Date(time).toISOString(), source: 'web', migrated: true};
}

const browserStorage = ():LocationConsentDeps['storage'] => { try { return globalThis.localStorage; } catch { return null; } };   // 막힌 저장소면 null

// 브라우저에 붙인 것: 시트는 처음 물을 때 받는다 · 동의 · 철회는 이벤트로 알린다(앱 지도 모드 빼고)
export function browserLocationConsent(appMode:boolean, mount:() => HTMLElement) {
  const record = appMode ? undefined : (entry:LocationConsentRecord) => { dispatchEvent(new CustomEvent(LOCATION_CONSENT_EVENT, {detail: entry})); };
  return createLocationConsent({storage: browserStorage(), now: Date.now, appMode, record, ask: () => import('../components/location_consent.tsx').then(sheet => sheet.askLocationConsent(mount()))});
}

// 사람이 직접 눌러 위치를 부른다는 표시(2026-12-03 아테나 결정 (나) · 앱과 정함): 위치 API 를 부르기 바로 앞에서 부른다.
//  앱 지도 모드의 위치 대역(app/src/map/webGeolocation.ts)이 window.__syungGeo.press() 를 열어 두고, 부른 뒤 3초 안의 위치 요청을 「손으로 누름」으로 본다 —
//  OS 가 위치를 영구 거절한 기기에서 「설정에서 위치를 켜 주세요」 안내는 그 요청에만 띄운다(앱을 다시 켜 타고 가기를 이어 갈 때처럼 저절로 부른 것엔 안 띄움).
//  브라우저 · 대역이 없으면 아무 일도 안 한다
export function markLocationPress():void {
  (globalThis as { __syungGeo?:{ press?:() => void } }).__syungGeo?.press?.();
}

// 로그인 직후(user/account.mts)에 부른다
export const browserDeviceConsentRecord = () => deviceConsentRecord(browserStorage());
