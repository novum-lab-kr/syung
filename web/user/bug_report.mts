// 웹 버그 신고 보내기(2026-12-29 사용자 「버그신고버튼은 왜 안넣어줌」): 메뉴 「버그 신고」 쪽의 상태 · 보내기. 그리기는 components/settings.tsx ReportForm, 앱은 제 화면(app/src/account/ReportScreen.tsx)을 쓴다.
// 보내는 것은 쓴 글 · 웹이라는 표시 · 웹 판 · 보여 준 처리방침 판뿐이다 — 사용 기록 · 위치 · 기종은 모으지도 보내지도 않는다. 보내는 것이 바뀌면 web/privacy.html 2절도 같이 고친다.
// 로그인했으면 같은 출처 쿠키로 서버가 회원번호를 붙인다(server/routes/bug_reports.py).
import { tr, withLang } from '../i18n/index.mts';
import { serverUrl } from '../lib/server_url.mts';

export const PRIVACY_VERSION = '2027-01-08';   // web/privacy.html 시행일(고치면 같이 올린다 — tests/bug_report.test.mjs 가 맞춰 본다)
export const REPORT_TEXT_MAX = 2000;   // 서버 한도와 같다(server/services/bug_reports.py TEXT_MOST)

// 빌드가 넣는 소스 커밋 앞 12자(vite.config.mts define). 시험 · 스토리북처럼 빌드를 안 거치면 없다
declare const __SYUNG_WEB_VERSION__:string | undefined;
const webVersion = ():string => typeof __SYUNG_WEB_VERSION__ === 'string' ? __SYUNG_WEB_VERSION__ : '';

export type ReportSent = { step:'idle' } | { step:'sending' } | { step:'done'; id:string } | { step:'failed'; message:string };
export interface ReportState { text:string; sent:ReportSent }

export function reportBody(text:string, version = webVersion()) {
  return { text: text.trim(), privacyVersion: PRIVACY_VERSION, app: { os: 'web', ...(version ? { version } : {}) } };
}

export const canSendReport = ({ text, sent }:ReportState):boolean => text.trim().length > 0 && sent.step !== 'sending';

// 서버 오류 글은 화면 언어로 온다(withLang 의 Accept-Language → server/services/i18n.py) — 그대로 보인다(429 한도 등). 글이 없으면(프록시 오류 등) 우리 글
const pick = (value:unknown, key:string):unknown => value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined;
const failText = (body:unknown):string => {
  const message = pick(pick(body, 'error'), 'message');
  return typeof message === 'string' && message ? message : tr('보내지 못했어요. 잠시 뒤 다시 보내 주세요.');
};

// show: 상태가 바뀔 때마다 부른다(다시 그리기)
export function createBugReport(show:(state:ReportState) => void, fetcher:typeof fetch = (input, init) => fetch(input, init)) {
  let state:ReportState = { text: '', sent: { step: 'idle' } };
  const set = (next:ReportState) => { state = next; show(state); };
  const finish = (sent:ReportSent) => set({ text: sent.step === 'done' ? '' : state.text, sent });   // 실패하면 쓴 글을 남긴다
  return {
    type(text:string) { if (state.sent.step !== 'sending') set({ text: text.slice(0, REPORT_TEXT_MAX), sent: { step: 'idle' } }); },   // 다시 쓰기 시작하면 앞 결과 글을 지운다
    async send() {
      if (!canSendReport(state)) return;
      set({ ...state, sent: { step: 'sending' } });
      try {
        const answer = await fetcher(serverUrl('./api/bug-reports'), withLang({ method: 'POST', credentials: 'same-origin',
          headers: { 'X-Requested-With': 'syung', 'Content-Type': 'application/json' }, body: JSON.stringify(reportBody(state.text)) }));
        const body:unknown = await answer.json().catch(() => null);
        const id = answer.status === 201 ? pick(body, 'id') : undefined;
        finish(typeof id === 'string' || typeof id === 'number' ? { step: 'done', id: String(id) } : { step: 'failed', message: failText(body) });
      } catch {
        finish({ step: 'failed', message: tr('보내지 못했어요. 인터넷 연결을 확인해 주세요.') });
      }
    },
  };
}
