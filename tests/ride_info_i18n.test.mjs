// 타는 중 정보 화면의 역 · 호선 이름을 화면 언어로(2026-12-23 — 영어로 봐도 「충무로 · 5호선」이 한글로 나왔다)
// 이름표 · 사전은 실제 파일(web/i18n/names/<언어>.json · web/i18n/<언어>.js). 버스 정류장은 이름표로 바꾸지 않는다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { lineName, setLang, setPublicWords, stationName } from '../web/i18n/index.mts';
import { rideList, rideNextText, rideSub, rideTalk, rideTitle, transferList } from '../web/lib/ride-along.mts';

const LANGS = ['en', 'ja', 'zh-Hans', 'zh-Hant'];
const file = path => fs.readFileSync(new URL(`../web/i18n/${path}`, import.meta.url), 'utf8');
const wordsOf = code => { const box = {}; box.globalThis = box; vm.runInNewContext(file(`${code}.js`), box); return box.__syungI18n.words; };
const within = (code, run) => {
  setLang(code, code === 'ko' ? {} : wordsOf(code));
  if (code !== 'ko') setPublicWords(JSON.parse(file(`names/${code}.json`)), JSON.parse(file(`live/${code}.json`)));
  try { return run(); } finally { setLang('ko'); setPublicWords(null, null); }
};
const HANGUL = /[가-힣]/;
const plain = said => (said ?? []).map(part => typeof part === 'string' ? part : part.text).join('');

const first = { type: 'ride', line: '3호선', from: '압구정', to: '충무로', departs: '08:00', arrives: '08:12', direction: '상행', stops: 2, wait: 60, stations: [1, 2, 3], trainNo: '3001' };
const second = { ...first, line: '5호선', from: '충무로', to: '서울역', departs: '08:15', arrives: '08:20' };
const bus = { type: 'bus', route: '472', from: '강남', to: '서울역', toward: '강남', color: '#0068b7', departs: '08:30', arrives: '08:40', stops: 1, path: [] };
const NAMES = new Map([[first, ['압구정', '약수', '충무로']], [second, ['충무로', '서울역']], [bus, ['강남', '서울역']]]);
const namesOf = leg => NAMES.get(leg) ?? null, colorOf = () => '#888', where = { now: '압구정', next: '약수' };
const stops = list => list.rows.filter(row => row.kind === 'stop').map(row => row.name);

for (const code of LANGS) test(`${code}: 말풍선 · 목록 · 카드 글에 역 · 호선 이름이 한글로 남지 않는다`, () => within(code, () => {
  const legs = [first, second], talk = rideTalk(legs, 0, 2);
  assert.ok(plain(talk.title).includes(stationName('충무로')), plain(talk.title));
  assert.ok(plain(talk.todo).includes(lineName('5호선')), plain(talk.todo));
  const list = rideList(legs, 0, where, namesOf, colorOf);
  assert.deepEqual(stops(list), ['압구정', '약수', '충무로', '충무로', '서울역'].map(stationName));
  assert.equal(list.at, 0, '이번 역은 한국어 이름으로 찾는다');
  const moved = transferList(legs, 1, 60, namesOf, colorOf);
  const unknown = rideList(legs, 0, where, leg => leg === first ? namesOf(leg) : null, colorOf);
  const legRow = unknown.rows.find(row => row.kind === 'leg').text;
  for (const text of [plain(talk.title), plain(talk.sub), plain(talk.todo), rideTitle(first), rideSub(legs, 0, 2, where), ...stops(list), ...stops(moved), legRow])
    assert.doesNotMatch(text, HANGUL);
}));

test('버스 정류장 이름은 역 이름과 글자가 같아도 바꾸지 않는다', () => within('en', () => {
  assert.deepEqual(stops(rideList([bus], 0, { now: '강남', next: '서울역' }, namesOf, colorOf)), ['강남', '서울역']);
  assert.ok(plain(rideTalk([bus], 0, 2).title).includes('서울역'));
  assert.ok(rideTitle(bus).includes('서울역'));
  assert.ok(rideSub([bus], 0, 2, { now: '강남', next: '서울역' }).includes('강남'));
}));

test('한국어 화면은 그대로 · 이름표에 없는 역은 원래 이름', () => {
  within('ko', () => {
    assert.equal(plain(rideTalk([first, second], 0, 2).title), '충무로에서 내려요');
    assert.equal(plain(rideNextText([first, second], 0)), '내리면 5호선으로 갈아타요. 08:15에 출발해요');
    assert.equal(rideTitle(first), '충무로에서 내려요');
    assert.equal(rideList([first, second], 0, where, leg => leg === first ? namesOf(leg) : null, colorOf).rows.at(-1).text, '5호선 충무로 → 서울역');
  });
  within('en', () => assert.ok(rideTitle({ ...first, to: '없는역이름' }).includes('없는역이름')));
});
