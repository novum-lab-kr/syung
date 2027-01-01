// 앱 로그인 흐름(계획서 8절 "앱 로그인 계약"): 시스템 브라우저(iOS ASWebAuthenticationSession · Android Custom Tabs)로
// start?app=1&code_challenge=… → 제공자 → 서버가 syung://login?code=… 로 돌려보냄 → POST /api/auth/app/token {code, codeVerifier} → 토큰.
// 돌아오는 길이 둘이다 — openAuthSessionAsync 의 결과 주소, 그리고 Android 등에서 Expo Router 가 여는 /login 화면(src/app/login.tsx).
// 어느 쪽이 먼저 와도 코드 바꾸기는 한 번만 한다(verifier 는 한 번 쓰면 버린다).
// 예외: iOS 의 Apple 은 기기 기본 창(Sign in with Apple)으로 받은 identityToken 을 POST /api/auth/apple/native 로 바꾼다(계획서 「앱 기본 Apple 로그인 서버」 계약).
// 그 주소가 꺼져 있으면(404 not_found) 위의 브라우저 방식으로 넘어간다. Android 는 늘 브라우저 방식.
import * as AppleAuthentication from 'expo-apple-authentication';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { SERVER_ORIGIN } from '../config';
import { t } from '../i18n/t';
import { call, errorCode, errorMessage, isRecord, meOf, type Me, type Reply } from './api';
import { challengeOf, makeVerifier } from './pkce';

export const REDIRECT = 'syung://login';
export type Provider = 'kakao' | 'google' | 'apple';
export const PROVIDER_LABELS: Record<Provider, string> = { kakao: t('login.kakao'), google: t('login.google'), apple: t('login.apple') };
export const isProvider = (value: unknown): value is Provider => value === 'kakao' || value === 'google' || value === 'apple';
// 로그인 방법 하나: browser = 서버 providers(브라우저 로그인) · native = 서버 native(기기 기본 창 — 지금은 iOS 의 apple 만)
export interface LoginWay { provider: Provider; browser: boolean; native: boolean }
// GET /api/auth/providers 의 providers · native(옛 서버는 native 칸이 없다 → []) → 그릴 단추.
// iOS 는 둘을 합치고(겹치면 하나 · providers 순서 뒤에 native), 그 밖은 providers 만(계획서 「Apple 단추 = 서버가 목록에 넣기」 계약 · syung-be 2026-11-30)
export function loginWays(providers: readonly Provider[], native: readonly Provider[], os: string = Platform.OS): LoginWay[] {
  const nativeHere = os === 'ios' ? native : [];
  const order = [...providers, ...nativeHere.filter(provider => !providers.includes(provider))];
  return order.map(provider => ({ provider, browser: providers.includes(provider), native: nativeHere.includes(provider) }));
}

// 서버 오류 코드 → 안내(웹 web/user/account.mts LOGIN_ERRORS 와 같은 글 · 그 밖은 기본 글)
const LOGIN_ERRORS: Record<string, string> = {
  provider: t('login.providerDown'),
  limit: t('login.tooMany'),
};
const LOGIN_EXPIRED = t('login.expired');
export const LOGIN_FAILED = t('login.failed');

export type LoginResult =
  | { kind: 'ok'; token: string; me: Me; isNew: boolean }
  | { kind: 'cancel' }                      // 사용자가 브라우저를 닫음(안내 없이)
  | { kind: 'denied' }                      // 제공자 화면에서 취소(서버 error=denied — 웹처럼 '로그인을 취소했어요.')
  | { kind: 'error'; message: string };

let pendingVerifier: string | null = null;   // 브라우저를 연 로그인 하나의 verifier(메모리에만)
let exchanging: Promise<LoginResult> | null = null;
let attempted = false;   // 이 프로세스에서 로그인을 연 적 있음 — 없는데 복귀 주소가 오면 브라우저에 가 있는 동안 앱이 죽었다 다시 켜진 것
let returnNotice: string | null = null;   // 그때 로그인 시트에 띄울 글

// 로그인 시트가 처음 그릴 때 읽고 바로 버린다. 로그인이 된 상태면 session.ts 가 버린다
export const readReturnNotice = () => returnNotice;
export const dropReturnNotice = () => { returnNotice = null; };

// 돌아온 주소의 code · error(쿼리). 주소가 syung://login 이 아니면 null(syung://login-x 같은 다른 주소도), 값을 풀지 못하면 error=unknown(기본 안내)
// #조각은 버린다 — 구글 로그인은 복귀 주소 끝에 '#' 가 붙어 와(syung://login?code=…#) code 에 섞이면 서버가 invalid_code 로 거절한다(2026-12-03)
export function parseReturn(returned: string): { code?: string; error?: string } | null {
  const url = returned.split('#')[0] ?? '';
  if (url !== REDIRECT && !url.startsWith(`${REDIRECT}?`)) return null;
  const query = url.split('?')[1] ?? '';
  const result: { code?: string; error?: string } = {};
  for (const pair of query.split('&')) {
    const [key, raw = ''] = pair.split('=');
    let value: string;
    try {
      value = decodeURIComponent(raw.replace(/\+/g, ' '));
    } catch {
      return { error: 'unknown' };
    }
    if (key === 'code' && value) result.code = value;
    if (key === 'error' && value) result.error = value;
  }
  return result;
}

// 돌아온 code · error 로 끝내기. 이미 다른 길로 끝냈으면(verifier 없음) 그 결과를 같이 기다리거나 null
export function finishLogin(back: { code?: string; error?: string }): Promise<LoginResult> | null {
  if (exchanging) return exchanging;
  const verifier = pendingVerifier;
  if (!verifier) {
    if (!attempted && (back.code || back.error)) returnNotice = LOGIN_EXPIRED;
    return null;
  }
  pendingVerifier = null;
  if (!back.code) {
    const code = back.error ?? '';
    return Promise.resolve(code === 'denied' ? { kind: 'denied' } : { kind: 'error', message: LOGIN_ERRORS[code] ?? LOGIN_FAILED });
  }
  exchanging = exchange(back.code, verifier).finally(() => { exchanging = null; });
  return exchanging;
}

// 200 {token, expiresAt, new, me} → 로그인 결과(/api/auth/app/token · /api/auth/apple/native 같은 모양). 모양이 틀리면 null
function tokenOf(reply: Reply): LoginResult | null {
  const body = reply.body;
  if (!reply.ok || !isRecord(body) || typeof body.token !== 'string' || !body.token) return null;
  const me = meOf(body.me);
  return me ? { kind: 'ok', token: body.token, me, isNew: body.new === true } : null;
}

async function exchange(code: string, codeVerifier: string): Promise<LoginResult> {
  try {
    const reply = await call('POST', '/api/auth/app/token', { code, codeVerifier }, { auth: false });
    const body = reply.body;
    const done = tokenOf(reply);
    if (done) return done;
    // invalid_code: 지남 · 이미 씀 · verifier 틀림 — 하나로, 다시 로그인
    if (errorCode(body) === 'invalid_code') return { kind: 'error', message: LOGIN_EXPIRED };
    return { kind: 'error', message: errorMessage(body) ?? LOGIN_FAILED };
  } catch {
    return { kind: 'error', message: t('login.offline') };
  }
}

// ---- iOS 기본 Apple 로그인
// 지금 이 기기에서 기본 창을 쓸 수 있나(iOS 13+ · 그 밖은 false)
async function nativeAppleReady(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  try { return await AppleAuthentication.isAvailableAsync(); } catch { return false; }
}

const isCanceled = (error: unknown) => isRecord(error) && error.code === 'ERR_REQUEST_CANCELED';

// 처음 가입 때만 Apple 이 이름을 준다 — 빈 칸은 빼고, 둘 다 없으면 보내지 않는다(서버가 「Apple 사용자」)
function fullNameOf(name: AppleAuthentication.AppleAuthenticationFullName | null): { givenName?: string; familyName?: string } | undefined {
  const picked: { givenName?: string; familyName?: string } = {};
  if (name?.givenName) picked.givenName = name.givenName;
  if (name?.familyName) picked.familyName = name.familyName;
  return picked.givenName || picked.familyName ? picked : undefined;
}

// 기본 창 → 서버. 'browser' = 서버가 이 길을 꺼 둠(404 not_found) → 브라우저 방식으로
async function nativeApple(): Promise<LoginResult | 'browser'> {
  const nonce = makeVerifier();   // 원래 값 43자 [A-Za-z0-9_-] — 계약 16~128자 안
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    // Apple 에는 sha256 소문자 hex 를 넘기고 서버에는 원래 값을 보낸다(서버가 토큰 nonce 와 대조 · 한 번만)
    const hashed = (await digestStringAsync(CryptoDigestAlgorithm.SHA256, nonce)).toLowerCase();
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME],   // 이름만 — 이메일은 쓰지 않으니 묻지 않는다
      nonce: hashed,
    });
  } catch (error) {
    if (isCanceled(error)) return { kind: 'cancel' };   // 사용자가 닫음 — 조용히
    return { kind: 'error', message: LOGIN_FAILED };
  }
  if (!credential.identityToken) return { kind: 'error', message: LOGIN_FAILED };
  // 탈퇴할 때 서버가 Apple 연결을 끊는 데 쓰는 코드(한 번 · 5분) — 받은 그대로 보내기만 하고 저장 · 기록하지 않는다. 없으면 칸을 뺀다
  const { authorizationCode } = credential;
  const fullName = fullNameOf(credential.fullName);
  let reply: Reply;
  try {
    reply = await call('POST', '/api/auth/apple/native', { identityToken: credential.identityToken, nonce, ...(fullName ? { fullName } : {}), ...(authorizationCode ? { authorizationCode } : {}) }, { auth: false });
  } catch {
    return { kind: 'error', message: t('login.offline') };
  }
  const done = tokenOf(reply);
  if (done) return done;
  const code = errorCode(reply.body);
  if (reply.status === 404 && code === 'not_found') return 'browser';
  if (code === 'limit') return { kind: 'error', message: LOGIN_ERRORS.limit ?? LOGIN_FAILED };
  return { kind: 'error', message: errorMessage(reply.body) ?? LOGIN_FAILED };
}

// 로그인 열기 → 결과. 서버 native 에 든 iOS Apple 은 기본 창부터(위). 그 밖은 브라우저 — 돌아온 주소를 주면 여기서 끝내고, 아니면(/login 화면이 받음) 그 결과를 기다린다
export async function startLogin(way: LoginWay): Promise<LoginResult> {
  const { provider } = way;
  if (way.native && provider === 'apple' && await nativeAppleReady()) {
    const native = await nativeApple();
    if (native !== 'browser') return native;
  }
  if (!way.browser) return { kind: 'error', message: LOGIN_FAILED };   // 기본 창만 열려 있는데 못 썼다(서버가 그새 끔 · 기기가 못 씀)
  return startBrowserLogin(provider);
}

async function startBrowserLogin(provider: Provider): Promise<LoginResult> {
  const verifier = makeVerifier();
  const challenge = await challengeOf(verifier);
  pendingVerifier = verifier;
  attempted = true;
  const url = `${SERVER_ORIGIN}/api/auth/${provider}/start?app=1&code_challenge=${challenge}&code_challenge_method=S256`;
  let opened: WebBrowser.WebBrowserAuthSessionResult;
  try {
    opened = await WebBrowser.openAuthSessionAsync(url, REDIRECT);
  } catch {
    pendingVerifier = null;
    return { kind: 'error', message: t('login.windowFailed') };
  }
  if (opened.type === 'success') {
    const back = parseReturn(opened.url);
    const done = back ? finishLogin(back) : null;
    if (done) return done;
  }
  if (exchanging) return exchanging;   // /login 화면이 먼저 받아 바꾸는 중 — 같은 결과
  if (pendingVerifier === verifier) pendingVerifier = null;   // 아무도 못 받음 = 브라우저를 닫음
  return { kind: 'cancel' };
}
