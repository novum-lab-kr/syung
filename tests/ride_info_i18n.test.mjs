// 타는 중 정보 화면의 역 · 호선 이름을 화면 언어로(2026-12-23 — 영어로 봐도 「충무로 · 5호선」이 한글로 나왔다)
// 이름표 · 사전은 실제 파일(web/i18n/names/<언어>.json · web/i18n/<언어>.js). 버스 정류장은 이름표로 바꾸지 않는다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { lineName, setLang, setPublicWords, stationName } from '../web/i18n/index.mts';
import { rideList, rideNextText, rideSub, rideTalk, rideTitle, transferList, walkTitle } from '../web/lib/ride-along.mts';
import { routeSteps } from '../web/lib/journey-ui.mts';
import { placeLabel } from '../web/lib/place-name.mts';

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

test('버스 정류장 이름도 외국어 화면에 한국어로 남지 않는다', () => within('en', () => {
  for (const text of [...stops(rideList([bus], 0, { now: '강남', next: '서울역' }, namesOf, colorOf)), plain(rideTalk([bus], 0, 2).title), rideTitle(bus), rideSub([bus], 0, 2, { now: '강남', next: '서울역' })])
    assert.doesNotMatch(text, HANGUL);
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

// 2026-12-25 운영: 서버가 걷기 글의 틀 · 역 이름만 번역해 출발 카드에 「To 광화문역 bus stop on foot」 이 나왔다. 서버 글 모양은 server/services/i18n.py walk_label
const SERVER_WALK = {
  en: ['To 광화문역 bus stop', 'From 종로2가 bus stop to your stopover'], ja: ['광화문역停留所まで', '종로2가停留所から経由地まで'],
  'zh-Hans': ['前往광화문역公交站', '从종로2가公交站前往途经地'], 'zh-Hant': ['前往광화문역公車站', '從종로2가公車站前往途經地'],
};
const stopRoute = ([toStop, toVia]) => {
  const walk = label => ({ type: 'walk', seconds: 120, metres: 210, label });
  return [walk(toStop), { ...bus, route: '271', from: '광화문역', to: '종로2가' }, walk(toVia), walk('')];
};
const walkRows = legs => routeSteps(legs, { from: '', to: '' }, {}).filter(row => row.kind === 'walk').map(row => row.text);
for (const code of LANGS) test(`${code}: 출발 카드 · 안내 목록의 걷기 글에 버스 정류장 이름이 한글로 남지 않는다`, () => within(code, () => {
  const legs = stopRoute(SERVER_WALK[code]), first = walkTitle(legs, 0, ''), toVia = walkTitle(legs, 2, '');
  assert.ok(first.includes(placeLabel('광화문역')), first);
  assert.ok(toVia.includes(placeLabel('종로2가')), toVia);
  for (const text of [first, toVia, ...walkRows(legs)]) assert.doesNotMatch(text, HANGUL);
}));

test('한국어 걷기 글 · 역까지 걷기의 서버 글(출구)은 그대로', () => {
  within('ko', () => {
    const legs = stopRoute(['광화문역 정류장까지', '종로2가 정류장에서 경유지까지']);
    assert.equal(walkTitle(legs, 0, ''), '광화문역 정류장까지 걸어요');
    assert.equal(walkTitle(legs, 2, ''), '종로2가 정류장에서 경유지까지 걸어요');
  });
  within('en', () => assert.equal(walkTitle([{ type: 'walk', seconds: 60, metres: 70, label: 'To Gwanghwamun Station Exit 6' }, first], 0, ''), 'To Gwanghwamun Station Exit 6 on foot'));
});
