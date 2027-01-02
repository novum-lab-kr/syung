// 자료(실시간 · 가게 · 정류장 · 혼잡도)로 온 한국어 값이 외국어 화면에 그대로 나오지 않는지(2026-12-24 사용자 「전철 클릭하면 현재 정보가 한글로 나와」 · 「건물 클릭하면 나오는 가게이름들」)
// - tests/i18n.test.mjs 는 코드에 적힌 한국어만 잡는다. 여기는 자료 값 칸이 이름 바꾸기 함수를 거치는지 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { LANGS, liveText, setLang, setPublicWords, stationName } from '../web/i18n/index.mts';
import { addressLabel, busLabel, busWords, crowdPlaceLabel, placeLabel } from '../web/lib/place-name.mts';
import { latinBaseFeatures } from '../web/lib/romanize.mts';
import { boardAlertText, alightAlertText, waitTitle } from '../web/lib/ride-along.mts';
import { labelLines } from '../web/bus/mesh.mts';
import { routeSteps } from '../web/lib/journey-ui.mts';
import { NEW_NAMES } from '../web/lib/routing.mts';
import { eventKindLabel } from '../web/map/events.mts';
import { funPlacePoints, funPlaceRowView, funPlaceView } from '../web/map/fun_places.mts';
import { readWords } from '../tools/share_meta.mjs';

const WEB = path.join(import.meta.dirname, '..', 'web');
const source = name => fs.readFileSync(path.join(WEB, name), 'utf8');
const HANGUL = /[가-힣]/;
const json = (kind, code) => JSON.parse(source(`i18n/${kind}/${code}.json`));
function within(code, run) {
  setLang(code, readWords(WEB, code)); setPublicWords(json('names', code), json('live', code));
  try { run(); } finally { setLang('ko'); setPublicWords(null, null); }
}
const FOREIGN = LANGS.filter(code => code !== 'ko');

test('실시간 자료가 이름표와 다르게 적는 역 이름도 바꾼다(괄호 · 점 · 종착 · 지선 · 순환)', () => {
  const feed = ['상봉', '장암', '구일', '구의', '4.19 민주묘지', '성수종착', '성수지선', '신도림지선', '응암순환'];
  for (const code of FOREIGN) within(code, () => { for (const name of feed) assert.doesNotMatch(stationName(name), HANGUL, `${code} ${name}`); });
  within('en', () => {
    assert.equal(stationName('구일'), stationName('구일(동양미래대학)'));
    assert.equal(stationName('성수종착'), 'Seongsu');
    assert.equal(stationName('성수지선'), 'Seongsu (Branch)');
    assert.equal(stationName('없는역종착'), '없는역종착', '모르는 역은 지어내지 않는다');
  });
  for (const name of feed) assert.equal(stationName(name), name, '한국어 화면은 원문');
});

test('이름이 바뀐 역(NEW_NAMES)은 새 이름도 옛 이름도 네 언어에 다 있다', () => {
  // 지도 · 길찾기는 새 이름(이수)을, 사전은 역 자료의 옛 이름(총신대입구)을 열쇠로 쓴다 — 새 이름을 더하면 pipeline/build_station_names.py RENAMED 에도 넣는다
  for (const code of FOREIGN) within(code, () => {
    const left = Object.entries(NEW_NAMES).flat().filter(name => HANGUL.test(stationName(name)));
    assert.deepEqual(left, [], `${code} 에 한글로 남는 역`);
  });
  within('en', () => assert.equal(stationName('이수'), 'Isu'));
  for (const name of Object.values(NEW_NAMES)) assert.equal(stationName(name), name, '한국어 화면은 원문');
});

test('실시간 상태 · 방향 값은 네 언어에 다 있다', () => {
  for (const code of FOREIGN) within(code, () => { for (const word of ['진입', '도착', '출발', '전역 출발', '상행', '하행', '내선', '외선']) assert.doesNotMatch(liveText(word), HANGUL, `${code} ${word}`); });
});

test('정류장 · 가게 · 주소 · 혼잡도 장소는 외국어 화면에 한글이 없고 한국어 화면은 원문', () => {
  for (const code of FOREIGN) within(code, () => {
    for (const text of [placeLabel('청량리역환승센터'), placeLabel('메가엠지씨커피청량리역점'), addressLabel('서울 동대문구 왕산로 214'), crowdPlaceLabel('강남역'), crowdPlaceLabel('명동 관광특구')]) assert.doesNotMatch(text, HANGUL, code);
  });
  assert.equal(placeLabel('청량리역환승센터'), '청량리역환승센터');
  assert.equal(crowdPlaceLabel('강남역'), '강남역');
});

test('길찾기 버스 구간: 정류장 · 방면 · 옆 정류장 이름에 한글이 없다', () => {
  const at = name => ({ name, metres: 80, walkMinutes: 1, ars: '06001' });
  const legs = [{ type: 'walk', seconds: 120 }, { type: 'bus', route: '720', color: '#3d5bab', from: '청량리역환승센터', to: '신설동역', toward: '답십리', stops: 5, departs: '08:00', arrives: '08:12',
    alternatives: [{ route: '721', color: '#3d5bab', boardAt: at('동산약국앞'), alightAt: at('신설동우체국') }] }];
  for (const code of FOREIGN) within(code, () => assert.doesNotMatch(JSON.stringify(routeSteps(legs, { from: '집', to: '동대문구청' }, {}, { start: '07:58', end: '08:12' })), HANGUL, code));
});

test('행사 분류 · 명소: 번역이 없는 분류는 묶음 이름, 번역이 없는 명소는 로마자', () => {
  const place = { id: 'p1', kind: 'park', lat: 37.55, lng: 126.96, thumbnail: '', name: '손기정체육공원' };
  const detail = { ...place, image: '', imageLicense: '', address: '서울 중구 손기정로 101', overview: '' };
  for (const code of FOREIGN) within(code, () => {
    for (const kind of ['축제-기타', '축제-관광/체육', '축제-문화/예술', '전시/미술']) assert.doesNotMatch(eventKindLabel(kind), HANGUL, `${code} ${kind}`);
    const view = funPlaceView(place, detail, []);
    for (const text of [view.name, view.address, funPlaceRowView({ i: 0, place, metres: 10 }).place.name, funPlacePoints({ ok: true, places: [place] }).features[0].properties.name]) assert.doesNotMatch(text, HANGUL, code);
  });
  assert.equal(eventKindLabel('축제-기타'), '축제-기타');
  assert.equal(funPlaceView(place, detail, []).name, '손기정체육공원');
});

test('길찾기 지하철 구간: 방향과 지금 열차 자리(역 + 상태)에 한글이 없다', () => {
  const steps = trainNow => routeSteps([{ type: 'ride', line: '2호선', from: '강남', to: '사당', direction: '내선', destination: null, stops: 4, departs: '08:00', arrives: '08:10', realtime: true, trainNow }], { from: '강남역', to: '사당역' }, {}, { start: '08:00', end: '08:10' }).find(step => step.kind === 'ride');
  for (const code of FOREIGN) within(code, () => { for (const now of ['상갈 운행 중', '성수 진입', '교대 도착', '교대 전역 출발', '교대 전전역 도착']) assert.doesNotMatch(JSON.stringify([steps(now).toward, steps(now).live]), HANGUL, `${code} ${now}`); });
  within('en', () => assert.match(steps('상갈 운행 중').live, /Sanggal \(In service\)/));
  assert.match(steps('상갈 운행 중').live, /상갈 운행 중$/);
  assert.equal(steps('').toward, '내선');
});

test('버스 번호 속 한글: 지역은 읽는 이름 · 때는 번역, 원문은 옆에 둘 값으로 · 한국어 화면은 원문', () => {
  const numbers = ['65남양주', '마포08', '서울07출근', '8442퇴근', '새벽A160', '심야A21', '청와대A01', '110B국민대', '1550-1광주'];
  for (const code of FOREIGN) within(code, () => { for (const number of numbers) { assert.doesNotMatch(busLabel(number), HANGUL, `${code} ${number}`); assert.equal(busWords(number).ko, number); } });
  within('en', () => assert.deepEqual(['65남양주', '마포08', '서울07출근', '472'].map(busLabel), ['65 Namyangju', 'Mapo 08', 'Seoul 07 Morning', '472']));
  for (const number of numbers) assert.deepEqual(busWords(number), { main: number, ko: '' });
});

test('지도 위 버스 딱지: 띄어 쓴 번호만 두 줄', () => {
  assert.deepEqual(['472', '서울07출근', '65 Namyangju', 'Seoul 07 Morning'].map(labelLines), [['472'], ['서울07출근'], ['65', 'Namyangju'], ['Seoul 07', 'Morning']]);
});

test('타고 가기 버스 글 · 알림: 번호 · 정류장 · 역 이름에 한글이 없다', () => {
  const bus = { type: 'bus', route: '서울07출근', from: '양재역', to: '신설동우체국', toward: '답십리', stops: 3 }, train = { type: 'ride', line: '4호선', from: '명동', to: '사당', stops: 5 };
  for (const code of FOREIGN) within(code, () => { for (const leg of [bus, train]) for (const text of [waitTitle(leg), boardAlertText(leg).title, alightAlertText(leg).title]) assert.doesNotMatch(text, HANGUL, `${code} ${text}`); });
});

test('바탕 지도 지명: 한글뿐인 이름을 로마자로 · 화면 밖과 겹친 것은 뺀다', () => {
  const at = (name, lng = 127.1) => ({ properties: { name, class: 'quarter' }, geometry: { type: 'Point', coordinates: [lng, 37.6] } });
  const box = { west: 127, east: 127.2, south: 37.5, north: 37.7 };
  const found = latinBaseFeatures([at('다산신도시'), at('다산신도시'), at('서판교', 128)], 'place', box, new Map());
  assert.deepEqual(found.map(feature => feature.properties.label), ['Dasansindosi']);
});

test('자료 값을 그리는 칸은 이름 바꾸기 함수를 거친다', () => {
  const popups = source('ui/popups.mts'), raw = popups.slice(popups.indexOf('function rawFeed'), popups.indexOf('const trainNow'));
  for (const [field, wrap] of [['station', 'stationName'], ['status', 'liveText'], ['direction', 'liveText'], ['destination', 'stationName']]) assert.ok(raw.includes(`${field}:${wrap}(`), field);
  const shops = source('ui/building_shops_sheet.tsx');
  assert.doesNotMatch(shops, /\{(?:shop\.(?:name|branch)|view\.title)\}<\//);
  const bus = source('bus/layer.mts');
  assert.doesNotMatch(bus, /next: next\?\.name/);
  assert.ok(source('trains/live_feed.mts').includes('shown.map(lineName)'));
  assert.doesNotMatch(bus, /text\((?:stop\.name|next|route\.start|route\.end)\)|place: (?:row|r|lead\.row)\.direction|\{ line: route\.name \}|label:bus\.route\.name/);
  for (const name of ['lib/journey-ui.mts', 'lib/ride-along.mts', 'components/step_list.tsx']) assert.doesNotMatch(source(name), /\{ line: (?:leg|board)\.route \}|>\{chip\.route\}</, name);
  assert.doesNotMatch(source('components/ride_share.tsx'), /\{route\.(?:from|to)\}/, '공유 승차표');
  assert.doesNotMatch(source('components/place_search.tsx') + source('components/place_field.tsx'), /\[hit\.address|\{(?:hit|found)\.address\}/);
});
