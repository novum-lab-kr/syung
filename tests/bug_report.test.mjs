// 웹 버그 신고: 보내는 것(글 · 웹 표시 · 판만) · 보내는 중 · 접수 · 429 · 실패 때 글 남기기. 요청은 모두 흉내다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canSendReport, createBugReport, PRIVACY_VERSION, reportBody } from '../web/user/bug_report.mts';

const read = file => fs.readFileSync(new URL(`../web/${file}`, import.meta.url), 'utf8');
function desk(answer) {
  const seen = [], calls = [];
  const report = createBugReport(state => seen.push(state), async (url, init) => { calls.push({ url, init }); return answer(); });
  return { report, seen, calls, last: () => seen.at(-1) };
}
const json = (status, body) => () => new Response(JSON.stringify(body), { status });

test('보내는 것은 글 · 웹 표시 · 판뿐이다', () => {
  assert.deepEqual(reportBody('  멈춰요 ', 'abc123'), { text: '멈춰요', privacyVersion: PRIVACY_VERSION, app: { os: 'web', version: 'abc123' } });
  assert.deepEqual(reportBody('멈춰요').app, { os: 'web' }, '빌드를 안 거치면 판은 뺀다');
});

test('접수되면 번호를 보이고 글을 비운다 · 보내는 중에는 두 번 보내지 않는다', async () => {
  const { report, seen, calls, last } = desk(json(201, { id: '20261229-ab' }));
  await report.send();
  assert.equal(calls.length, 0, '빈 글은 안 보낸다');
  report.type('지도가 멈춰요');
  const first = report.send(), second = report.send();
  assert.equal(last().sent.step, 'sending');
  assert.equal(canSendReport(last()), false);
  report.type('보내는 중에 고친 글');
  assert.equal(last().text, '지도가 멈춰요');
  await Promise.all([first, second]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, './api/bug-reports');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['X-Requested-With'], 'syung');
  assert.deepEqual(Object.keys(JSON.parse(calls[0].init.body)).sort(), ['app', 'privacyVersion', 'text']);
  assert.deepEqual(last(), { text: '', sent: { step: 'done', id: '20261229-ab' } });
  report.type('또');
  assert.equal(last().sent.step, 'idle');
  assert.ok(seen.length > 3);
});

test('실패하면 쓴 글을 남기고 까닭에 맞는 글을 보인다', async () => {
  const cases = [
    [json(429, { error: { code: 'limit', message: '신고가 너무 많아요. 잠시 뒤 다시 보내 주세요' } }), /너무 많아요/],
    [() => new Response('<html>', { status: 502 }), /잠시 뒤 다시/],
    [() => new Response('<html>', { status: 201 }), /잠시 뒤 다시/],
    [() => { throw new TypeError('Failed to fetch'); }, /연결을 확인/],
  ];
  for (const [answer, message] of cases) {
    const { report, last } = desk(answer);
    report.type('지도가 멈춰요');
    await report.send();
    assert.equal(last().text, '지도가 멈춰요');
    assert.equal(last().sent.step, 'failed');
    assert.match(last().sent.message, message);
    assert.equal(canSendReport(last()), true, '다시 보낼 수 있다');
  }
});

test('처리방침 판 = 처리방침 시행일 · 메뉴 줄은 앱 지도 모드에서 숨는다', () => {
  const [year, month, day] = PRIVACY_VERSION.split('-').map(Number);
  assert.ok(read('privacy.html').includes(`시행일: ${year}년 ${month}월 ${day}일`));
  assert.match(read('ui/settings_menu.tsx'), /report=\{document\.documentElement\.dataset\.app !== 'map'\}/);
  assert.match(read('index.html'), /<section id="menuReport" class="menu-page"/);
});
