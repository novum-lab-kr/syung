// 장소 검색의 순수 셈(web/lib/place-search.mts): 역 찾기 · 오늘 행사 찾기 · 한 목록 합치기 · 가까운 5분
import test from 'node:test';
import fs from 'node:fs';
import { setLang, setPublicWords } from '../web/i18n/index.mts';
import assert from 'node:assert/strict';
import { distanceText, endName, findEvents, findStations, inkOn, mergeHits, nearestFive, sameSpot, stationQuery, swappedEnds, ticketTime } from '../web/lib/place-search.mts';

const STATIONS = [
  { id: 1, name: '서울대입구', lat: 37.481, lon: 126.952, lines: [{ name: '2호선' }] },
  { id: 2, name: '서울', lat: 37.555, lon: 126.972, lines: [{ name: '1호선' }] },
  { id: 3, name: '강남', lat: 37.4979, lon: 127.0276, lines: [{ name: '2호선' }, { name: '없는선' }] },
  { id: 4, name: '남서울', lat: 37.5, lon: 127, lines: [] },
];
const COLORS = { '2호선': '#00a84d' };
const GANGNAM = findStations(STATIONS, '강남', COLORS);

test('끝의 「역」은 떼고 찾는다', () => {
  assert.equal(stationQuery(' 강남역 '), '강남');
  assert.deepEqual(findStations(STATIONS, '강남역', COLORS).map(hit => hit.name), ['강남']);
  assert.deepEqual(findStations(STATIONS, '  ', COLORS), []);
});
test('이름이 같은 역 → 그 말로 시작 → 포함 차례', () => {
  assert.deepEqual(findStations(STATIONS, '서울', COLORS).map(hit => hit.name), ['서울', '서울대입구', '남서울']);
});
test('역 줄은 좌표 · 노선 색을 갖고 모르는 노선은 기본 색이다', () => {
  assert.deepEqual(GANGNAM[0], { name: '강남', lat: 37.4979, lng: 127.0276, stationId: 3, lines: [{ name: '2호선', color: '#00a84d' }, { name: '없는선', color: '#52646a' }] });
});
test('한 목록: 역 먼저, 역 자체인 카카오 결과만 뺀다', () => {
  const near = { lat: 37.4985, lng: 127.0276 };
  const merged = mergeHits(GANGNAM, [
    { name: '강남역 2호선', address: 'a', ...near },
    { name: '강남역', address: 'b', ...near },
    { name: '강남역 스타벅스', address: 'c', ...near },
    { name: '강남역 2호선', address: 'd', lat: 37.6, lng: 127.2 },
    { name: '양재천', lat: 37.48, lng: 127.05 },
  ]);
  assert.deepEqual(merged.map(hit => hit.address ?? hit.name), ['강남', 'c', 'd', '양재천']);
  assert.equal(merged[0].lines?.length, 2);
});
test('경로 끝 이름: 역만 「역」을 붙인다', () => {
  assert.equal(endName(GANGNAM[0]), '강남역');
  assert.equal(endName({ name: '양재천', lat: 0, lng: 0 }), '양재천');
});
test('가까운 5분(하루를 넘으면 0시로)', () => {
  assert.equal(nearestFive('08:12'), '08:10');
  assert.equal(nearestFive('08:13'), '08:15');
  assert.equal(nearestFive('23:58'), '00:00');
  assert.equal(nearestFive('08:30'), '08:30');
});
test('승차권 등록 시각: 지난 시각이면 지금 기준 다음 5분, 내일 경로는 그대로', () => {
  const at = (hour, minute, second = 0) => new Date(2026, 10, 1, hour, minute, second);
  assert.equal(ticketTime('17:42', at(17, 42), false), '17:45');
  assert.equal(ticketTime('17:42', at(17, 50), false), '17:55', '결과를 오래 보다 눌렀다');
  assert.equal(ticketTime('17:38', at(17, 50), false), '17:55', '올려 맞춘 시각이 지났어도 같다');
  assert.equal(ticketTime('17:41', at(17, 40, 30), false), '17:45', '같은 분이면 이미 지난 것');
  assert.equal(ticketTime('17:42', at(17, 39), false), '17:40', '아직 안 지났으면 가까운 5분');
  assert.equal(ticketTime('18:00', at(17, 42), false), '18:00');
  assert.equal(ticketTime('23:58', at(23, 58), false), '00:00', '자정을 넘겨 올린 값은 그대로');
  assert.equal(ticketTime('23:50', at(23, 57), false), '00:00', '지금 기준 다음 5분이 자정을 넘는다');
  assert.equal(ticketTime('08:12', at(17, 42), true), '08:10', '내일 경로는 오후에 등록해도 가까운 5분');
});
test('역 자체 거르기: 그 역의 노선 · 철도 이름만 빠지고 가게 이름은 남는다', () => {
  const near = { lat: 37.4985, lng: 127.0276 }, seoul = findStations(STATIONS, '서울', COLORS).filter(hit => hit.name === '서울'), seoulNear = { lat: 37.555, lng: 126.972 };
  assert.deepEqual(mergeHits(GANGNAM, [{ name: '강남역 어선', ...near }]).map(hit => hit.name), ['강남', '강남역 어선']);
  assert.deepEqual(mergeHits(GANGNAM, [{ name: '강남역 3호선', ...near }]).map(hit => hit.name), ['강남', '강남역 3호선']);
  for (const name of ['서울역 공항철도', '서울역 KTX', '서울역 ktx', '서울역 SRT', '서울역 1호선', '서울역 1호선 KTX'])
    assert.deepEqual(mergeHits(seoul, [{ name, ...seoulNear }]).map(hit => hit.name), ['서울'], name);
});
test('맞바꾸기: 내 위치는 그 좌표로 도착이 되고, 출발로 돌아오면 다시 지금 위치를 쓴다', () => {
  const gangnam = { name: '강남역', lat: 1, lng: 2 }, here = { lat: 3, lng: 4 };
  const once = swappedEnds({ from: '내 위치', to: '강남역' }, { from: null, to: gangnam }, here, '내 위치');
  assert.deepEqual(once, { names: { from: '강남역', to: '내 위치' }, picked: { from: gangnam, to: { lat: 3, lng: 4, name: '내 위치' } } });
  const twice = swappedEnds(once.names, once.picked, gangnam, '내 위치');
  assert.deepEqual(twice, { names: { from: '내 위치', to: '강남역' }, picked: { from: null, to: gangnam } });
});

test('장소는 이름에 찾는 말이 든 곳이 먼저고, 나머지는 받은 차례 그대로다', () => {
  const spot = { lat: 37.6, lng: 127.1 };
  const places = [{ name: '코엑스', ...spot }, { name: '양재 천변', ...spot }, { name: '서초구청', ...spot }, { name: '양재천', ...spot }];
  assert.deepEqual(mergeHits([], places, { query: '양재천' }).map(hit => hit.name), ['양재 천변', '양재천', '코엑스', '서초구청']);
  assert.deepEqual(mergeHits([], places).map(hit => hit.name), places.map(place => place.name));
});

test('거리는 내 위치를 줄 때만 장소에 달린다', () => {
  const place = { name: '양재천', lat: 37.6, lng: 127.1 };
  assert.equal(mergeHits([], [place])[0].metres, undefined);
  assert.ok(Math.abs(mergeHits([], [place], { here: { lat: 37.601, lng: 127.1 } })[0].metres - 111) < 2);
});

test('거리 글자: 1 km 안은 m, 그 밖은 km 한 자리', () => {
  assert.equal(distanceText(347), '350m');
  assert.equal(distanceText(998), '1.0km');
  assert.equal(distanceText(12340), '12.3km');
});

test('출발과 도착이 같은 곳인가', () => {
  assert.equal(sameSpot({ lat: 37.5, lng: 127 }, { lat: 37.5001, lng: 127 }), true);
  assert.equal(sameSpot({ lat: 37.5, lng: 127 }, { lat: 37.501, lng: 127 }), false);
});

test('노선 칩 글자 색은 잘 읽히는 쪽이다', () => {
  assert.equal(inkOn('#0052A4'), '#fff');
  assert.equal(inkOn('#F5A200'), '#141414');
  assert.equal(inkOn('#747F00'), '#000');   // 7호선: 흰 글자도 #141414 도 4.5 를 못 넘는다
});

const EVENTS = [
  { name: '토요 국악 한마당', category: '국악', venue: '서울남산국악당', lat: 37.558, lng: 126.991 },
  { name: '덕수궁 야간 산책', category: '축제-전통/역사', venue: '덕수궁', lat: 37.5658, lng: 126.9751 },
  { name: '국악 콘서트 「봄」', category: '콘서트', venue: '세종문화회관', lat: 37.5725, lng: 126.9757 },
  { name: '정동 음악회', category: '클래식', venue: '덕수궁 중명전', lat: 37.5654, lng: 126.9717 },
  { name: '좌표 없는 행사', category: '국악', venue: '어딘가', lat: Number.NaN, lng: 127 },
  { name: '  ', category: '국악', venue: '덕수궁', lat: 37.5, lng: 127 },
];
test('행사는 이름 → 장소 → 분류 차례로 찾고 좌표 · 이름 없는 행사는 뺀다', () => {
  assert.deepEqual(findEvents(EVENTS, '국악').map(hit => hit.name), ['국악 콘서트 「봄」', '토요 국악 한마당']);
  assert.deepEqual(findEvents(EVENTS, '덕수궁').map(hit => hit.name), ['덕수궁 야간 산책', '정동 음악회']);
  assert.deepEqual(findEvents(EVENTS, '클래 식').map(hit => hit.name), ['정동 음악회']);   // 띄어쓰기는 보지 않는다
});
test('행사는 두 글자부터 · 다섯 개까지 · 응답 자리(i)와 분류 · 장소를 단다', () => {
  assert.deepEqual(findEvents(EVENTS, '국'), []);
  assert.deepEqual(findEvents(EVENTS, '시청'), []);
  assert.deepEqual(findEvents(EVENTS, '정동')[0], { name: '정동 음악회', lat: 37.5654, lng: 126.9717, event: { i: 3, kind: '클래식', venue: '덕수궁 중명전' } });
  const many = Array.from({ length: 8 }, (_, index) => ({ name: `국악 ${index}`, category: '', venue: '', lat: 37.5, lng: 127 }));
  assert.equal(findEvents(many, '국악').length, 5);
});
test('한 목록: 역 → 행사 → 장소, 행사에도 거리를 단다', () => {
  const merged = mergeHits(GANGNAM, [{ name: '덕수궁', lat: 37.5658, lng: 126.9751 }], { eventHits: findEvents(EVENTS, '덕수궁'), here: { lat: 37.5658, lng: 126.9751 } });
  assert.deepEqual(merged.map(hit => hit.name), ['강남', '덕수궁 야간 산책', '정동 음악회', '덕수궁']);
  assert.equal(merged[1].metres, 0);
  assert.ok(merged[2].metres > 0);
});

test('행사 찾기: 화면 언어 번역으로도 · 한국어 원문으로도 찾고 화면 언어 글을 보인다', () => {
  const events = [{ name: '그림책 작업실', category: '전시/미술', venue: '서울상상나라', lat: 37.55, lng: 127.07, i18n: { en: { name: 'Picture Book Studio' } } }];
  setLang('en');
  try { for (const query of ['picture', '그림책']) assert.deepEqual(findEvents(events, query).map(hit => [hit.name, hit.event.venue]), [['Picture Book Studio', '서울상상나라']], query) } finally { setLang('ko') }
  assert.deepEqual(findEvents(events, 'picture'), []);
});

// 외국어 화면의 역 찾기(2026-12-18): 실제 역 자료 · 역 이름표로 센다
const ALL_STATIONS = JSON.parse(/<script id="stationData" type="application\/json">([\s\S]*?)<\/script>/.exec(fs.readFileSync(new URL('../web/index.html', import.meta.url), 'utf8'))[1]);
const namesOf = code => JSON.parse(fs.readFileSync(new URL(`../web/i18n/names/${code}.json`, import.meta.url), 'utf8'));
const within = (code, run) => { setLang(code, {}); setPublicWords(namesOf(code), null); try { run(); } finally { setLang('ko'); setPublicWords(null, null); } };
const found = query => findStations(ALL_STATIONS, query, {}).map(hit => hit.name);
const tight = text => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

test('외국어 화면: 이름표에 있는 역은 보이는 이름 그대로도 · 붙임표와 빈칸 없이 붙여 써도 모두 찾는다', () => {
  for (const code of ['en', 'ja', 'zh-Hans', 'zh-Hant']) within(code, () => {
    const table = namesOf(code).stations, named = ALL_STATIONS.filter(station => table[station.name]);
    assert.ok(named.length > 600);
    const missed = named.filter(station => [table[station.name], tight(table[station.name])].some(query => !found(query).includes(station.name)));
    assert.deepEqual(missed.map(station => station.name), [], code);
  });
});

test('외국어 화면: 명동역은 붙임표 · 빈칸 · 대소문자 · Station 을 가리지 않고 맨 앞 · 장소보다 먼저', () => {
  within('en', () => {
    for (const query of ['Myeongdong', 'myeong-dong', 'MYEONG DONG', 'Myeongdong Station', 'myeongdongstation', '명동', '명동역']) assert.equal(found(query)[0], '명동', query);
    assert.equal(found('Seoul Station')[0], '서울');
    assert.deepEqual(found('Jongno 3-ga'), ['종로3가']);
    assert.deepEqual(found('hongdae'), ['홍대입구'], '우리 이름의 로마자로도');
    const merged = mergeHits(findStations(ALL_STATIONS, 'Myeongdong', {}), [{ name: '남산케이블카', lat: 37.5563, lng: 126.984 }], { query: 'Myeongdong' });
    assert.deepEqual(merged.map(hit => hit.name), ['명동', '남산케이블카']);
  });
  for (const [code, own] of [['ja', 'ミョンドン'], ['zh-Hans', '明洞'], ['zh-Hant', '明洞站']]) within(code, () => { for (const query of ['Myeongdong', own]) assert.equal(found(query)[0], '명동', `${code} ${query}`); });
});

test('외국어 화면: 가게를 찾는 말에 엉뚱한 역이 앞에 서지 않는다', () => within('en', () => {
  for (const query of ['CU', 'GS25', 'cafe', 'bar', 'hotel', 'm', '2', 'station', '-']) assert.deepEqual(found(query), [], query);
}));

test('한국어로 찾은 결과와 차례는 화면 언어와 상관없이 같고, 한국어 화면은 로마자로 역을 찾지 않는다', () => {
  const queries = ['서울', '강남', '명동역', '대', '역', '공원', '없는곳'], korean = queries.map(found);
  assert.deepEqual(found('Myeongdong'), []);
  within('en', () => assert.deepEqual(queries.map(found), korean));
});

