// 위치 공유 다국어(2026-12-09 사용자 「공유했을 때 화면은 언어 패치 안 됨」 · 계획서 plans/feature/20261209-슝-다국어-영어-일본어-중국어.md D8)
// - 받는 화면: 서버 답(한국어 이름)을 화면 언어 이름으로(web/lib/ride-share.mts shareNames) · 일본어 주어 조사가 겹치지 않음
// - 링크 미리보기: 빌드가 share.html 에서 언어마다 share-<코드>.html(tools/share_meta.mjs) — 제목 · 미리보기 글만 그 언어
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setLang, setPublicWords } from '../web/i18n/index.mts';
import { readShareReply, shareCard, shareNames } from '../web/lib/ride-share.mts';
import { readWords, SHARE_META_LANGS, shareMetaFile, shareMetaHtml, shareMetaKeys } from '../tools/share_meta.mjs';

const WEB = new URL('../web/', import.meta.url).pathname;
const SHARE_HTML = fs.readFileSync(path.join(WEB, 'share.html'), 'utf8');
const INPUT = { image: 'syung.png', flip: false, colorOf: line => line === '2호선' ? '#00a84d' : undefined };
const RIDE = {
  ok: true, status: 'ride', name: '민지', to: '강남', vehicle: 'subway', line: '2호선', train: '2241',
  now: '역삼', next: '강남', stopsLeft: 1, transfer: null, stations: ['시청', '역삼', '강남'], board: null,
  arrivesAt: null, live: true, from: '서울역',
  legs: [{ line: '1호선', vehicle: 'subway', from: '서울역', to: '시청', stations: ['서울역', '시청'], status: 'done' },
    { line: '2호선', vehicle: 'subway', from: '시청', to: '강남', stations: ['시청', '역삼', '강남'], status: 'now' }],
};
const NAMES = { stations: { 서울: 'Seoul Station', 시청: 'City Hall', 역삼: 'Yeoksam', 강남: 'Gangnam' }, lines: { '2호선': 'Line 2', '1호선': 'Line 1' } };
const plain = said => said.map(part => typeof part === 'string' ? part : part.text).join('');
const hangul = /[가-힣]/;

test('shareNames: 한국어면 그대로 · 다른 언어면 역 · 목적지 · 출발 이름을 바꾸고 노선 칸(색 열쇠)은 그대로', () => {
  const reply = readShareReply(RIDE);
  setLang('ko');
  assert.deepEqual(shareNames(reply), reply);
  setLang('en', readWords(WEB, 'en'));
  setPublicWords(NAMES, {});
  try {
    const named = shareNames(reply);
    assert.deepEqual(named.stations, ['City Hall', 'Yeoksam', 'Gangnam']);
    assert.equal(named.now, 'Yeoksam');
    assert.equal(named.to, 'Gangnam');
    assert.equal(named.from, 'Seoul Station');
    assert.equal(named.line, '2호선');
    assert.deepEqual(named.legs.map(leg => [leg.from, leg.to, leg.line]), [['Seoul Station', 'City Hall', '1호선'], ['City Hall', 'Gangnam', '2호선']]);
    // 버스 정류장 이름은 이름 자료가 없어 로마자(「강남」 이어도 역 이름표는 안 본다 · 2026-12-24 사용자 「한글로 나오는게 아직있는것같아」)
    const bus = shareNames(readShareReply({ ...RIDE, vehicle: 'bus', line: '146', now: '강남', next: '역삼', stations: null, legs: null }));
    assert.equal(bus.now, 'Gangnam');
    // 버스 정류장 목록(2026-12-13 계약 — 보낸 쪽이 실은 한국어 이름)도 같은 길로 · 같은 답의 지하철 구간은 바꾼다
    const busLeg = { line: '146', vehicle: 'bus', color: '#3d5bab', from: '강남', to: '시청', stations: ['강남', '역삼', '시청'], status: 'now' };
    const stops = shareNames(readShareReply({ ...RIDE, status: 'walk', vehicle: null, line: null, now: null, next: null, stations: null, board: { station: '강남', line: '146', vehicle: 'bus', stations: ['강남', '역삼', '시청'] }, legs: [{ ...busLeg, status: 'later' }, RIDE.legs[1]] }));
    assert.deepEqual(stops.board.stations, ['Gangnam', 'Yeoksam', 'Sicheong']);
    assert.deepEqual(stops.legs[0].stations, ['Gangnam', 'Yeoksam', 'Sicheong']);
    assert.deepEqual(stops.legs[1].stations, ['City Hall', 'Yeoksam', 'Gangnam']);
    assert.deepEqual(shareNames(readShareReply({ ...RIDE, vehicle: 'bus', line: '146', stations: ['강남', '역삼'], legs: [busLeg] })).stations, ['Gangnam', 'Yeoksam']);
    // 카드: 역 목록 · 제목 · 말풍선에 한국어 역 · 노선 이름이 남지 않고, 노선 색은 그대로 찾는다
    const card = shareCard(named, INPUT);
    const names = card.info.list.rows.filter(row => row.kind === 'stop').map(row => row.name);
    assert.ok(names.every(name => !hangul.test(name)), names.join(' · '));
    assert.ok(card.info.list.rows.some(row => row.color === '#00a84d'));
    assert.equal(card.title, '민지 gets off at Gangnam');
    const waiting = shareCard(shareNames(readShareReply({ ...RIDE, status: 'wait', stopsLeft: null })), INPUT);
    assert.equal(waiting.title, '민지 is waiting for Line 2 at Yeoksam Station');
  } finally {
    setPublicWords({}, {});
    setLang('ko');
  }
});

test('일본어 받는 화면: 주어 「〜さん」 뒤에 は 가 한 번만', () => {
  setLang('ja', readWords(WEB, 'ja'));
  try {
    const card = shareCard(readShareReply(RIDE), INPUT);
    assert.equal(card.title, '민지さんは강남で降ります');
    assert.equal(plain(card.info.talk.title), '민지さんは강남で降ります');
    const friend = shareCard(readShareReply({ ...RIDE, name: '' }), INPUT);
    assert.equal(friend.title, '友だちは강남で降ります');
  } finally {
    setLang('ko');
  }
});

test('미리보기 판: 언어마다 <html lang> · 제목 · 미리보기 글만 그 언어 · 나머지는 share.html 그대로', () => {
  const keys = shareMetaKeys(SHARE_HTML);
  // <title> · description · og:site_name · og:title · og:description
  assert.equal(keys.length, 5, keys.join(' | '));
  for (const code of SHARE_META_LANGS) {
    const page = shareMetaHtml(SHARE_HTML, code, readWords(WEB, code));
    assert.equal(shareMetaFile(code), `share-${code}.html`);
    assert.ok(page.includes(`<html lang="${code}"`), code);
    const preview = [...page.matchAll(/<title>([^<]*)<\/title>|<meta (?:name|property)="(?:description|og:title|og:description)" content="([^"]*)">/g)].map(match => match[1] ?? match[2]);
    assert.equal(preview.length, 4, code);
    // 브랜드 「슝」 은 어느 언어든 그대로 둔다 — 그 밖의 한국어가 없어야 한다
    for (const text of preview) assert.ok(!hangul.test(text.replaceAll('슝', '')), `${code}: ${text}`);
    // 바꾼 줄 말고는 같다(받는 화면 스크립트 · 다국어 첫 스크립트 · 그림 주소)
    const strip = html => html.replace(/<html lang="[^"]*"/, '').replace(/<title>[^<]*<\/title>/, '').replace(/<meta (?:name|property)="(?:description|og:title|og:description|og:site_name)" content="[^"]*">/g, '');
    assert.equal(strip(page), strip(SHARE_HTML), code);
  }
});

test('미리보기 판: 사전에 미리보기 글이 없으면 멈춘다(한국어 미리보기를 몰래 내보내지 않게) · 값은 HTML 로 감싼다', () => {
  assert.throws(() => shareMetaHtml(SHARE_HTML, 'en', {}), /미리보기 글이 없음/);
  const words = Object.fromEntries(shareMetaKeys(SHARE_HTML).map(key => [key, 'A "quote" <b> & co']));
  const page = shareMetaHtml(SHARE_HTML, 'en', words);
  assert.ok(page.includes('<meta property="og:title" content="A &quot;quote&quot; &lt;b&gt; &amp; co">'));
});
