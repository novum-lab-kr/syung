// 위치 공유 받는 화면 셈(web/lib/ride-share.mts): 주소 번호(+ index.html 옛 #share= 넘기기) · 서버 답 확인 · 타고 가기 카드(RideCardView) 그릴 거리
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { readShareReply, shareCard, shareDevice, shareIdFromPath, shareSettled, shareStoreLinks, shareEndedView, shareWhere, SYUNG_APP_STORE } from '../web/lib/ride-share.mts';

const ID = 'AbCdEfGhIjKlMnOpQrSt_-';
const INPUT = { image: 'syung.png', flip: false, colorOf: line => line === '2호선' ? '#00a84d' : undefined };
// 서버 답(server/services/ride_share.py share_view 모양 — 늘 모든 키가 있다)
const RIDE = {
  ok: true, status: 'ride', name: '민지', to: '잠실', vehicle: 'subway', line: '2호선', train: '2241',
  now: '역삼', next: '강남', stopsLeft: 2, transfer: { station: '교대', line: '3호선', vehicle: 'subway' },
  stations: ['선릉', '역삼', '강남', '교대'], board: null, arrivesAt: null, live: true, from: null,
};
const read = body => readShareReply(body);
const plain = said => said.map(part => typeof part === 'string' ? part : part.text).join('');
// 목록을 한 줄 글로: 역 = 이름(표) · 점선 = ┊ · 구간 줄 = [글] · 새싹이 칸 = *
const lineup = list => list.rows.map((row, order) => {
  const here = order === list.at ? '*' : '';
  if (row.kind === 'gap') return '┊';
  if (row.kind === 'leg') return `${here}[${row.text}]`;
  return `${here}${row.name}${row.tag ? `(${row.tag})` : row.off ? '(off)' : ''}`;
}).join(' ');

test('받는 화면 주소 /share/<번호> · 옛 /s/<번호> 에서 번호(22자)를 읽고 주소 칸은 /share/<번호> 로', () => {
  assert.deepEqual(shareIdFromPath(`/share/${ID}`), { id: ID, path: null });
  assert.deepEqual(shareIdFromPath(`/share/${ID}/`), { id: ID, path: `/share/${ID}` });
  assert.deepEqual(shareIdFromPath(`/s/${ID}`), { id: ID, path: `/share/${ID}` });
  assert.deepEqual(shareIdFromPath(`/s/${ID}/`), { id: ID, path: `/share/${ID}` });
  // 모양이 틀린(잘린) 번호 · 다른 주소는 번호 없음(끝난 화면 그대로 — 2026-12-08 사용자 d2 A) · 주소 칸은 그대로
  assert.deepEqual(shareIdFromPath('/share/short'), { id: null, path: null });
  assert.deepEqual(shareIdFromPath(`/share/${ID}x`), { id: null, path: null });
  assert.deepEqual(shareIdFromPath(`/share/${ID.slice(0, 21)}!`), { id: null, path: null });
  assert.deepEqual(shareIdFromPath('/share/'), { id: null, path: null });
  assert.deepEqual(shareIdFromPath(`/x/${ID}`), { id: null, path: null });
  assert.deepEqual(shareIdFromPath(`/share/${ID}/more`), { id: null, path: null });
});

// index.html 머리의 넘기기 스크립트(지도 받기 전)를 가짜 location 으로 돌린다
const redirectScript = (() => {
  const html = fs.readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
  return scripts.find(code => code.includes('share='));
})();
const redirected = hash => {
  const went = [];
  vm.runInNewContext(redirectScript, { location: { hash, replace: to => went.push(to) } });
  return went;
};
test('지도 주소 옛 #share=<번호> 는 지도를 받기 전에 /share/<번호> 로 · 앱 지도 모드 · 틀린 번호는 그대로', () => {
  assert.ok(redirectScript, 'index.html 에 #share= 넘기기 스크립트가 있다');
  assert.deepEqual(redirected(`#share=${ID}`), [`/share/${ID}`]);
  assert.deepEqual(redirected(`#debug&share=${ID}`), [`/share/${ID}`]);
  assert.deepEqual(redirected(`#share=${ID}&fps`), [`/share/${ID}`]);
  assert.deepEqual(redirected(`#app&share=${ID}`), []);
  assert.deepEqual(redirected('#share=short'), []);
  assert.deepEqual(redirected(`#share=${ID}x`), []);
  assert.deepEqual(redirected(`#reshare=${ID}`), []);
  assert.deepEqual(redirected(''), []);
});

test('모르는 답은 null · 도착 · 끝이면 묻기를 멈춘다 · 역 목록은 이름 둘 이상만', () => {
  assert.equal(read(null), null);
  assert.equal(read({ status: 'flying' }), null);
  assert.equal(shareSettled(read({ ok: true, status: 'ended' })), true);
  assert.equal(shareSettled(read({ ok: true, status: 'arrived', name: '민지', arrivedAt: 1 })), true);
  assert.equal(shareSettled(read(RIDE)), false);
  assert.equal(read({ ...RIDE, stations: ['역삼'] }).stations, null);
  assert.equal(read({ ...RIDE, stations: ['역삼', 3] }).stations, null);
  // board.stations: 옛 서버(칸 없음) · 하나뿐 · 글 아님은 null
  assert.deepEqual(read({ ...RIDE, status: 'walk', board: { station: '역삼', line: '2호선', vehicle: 'subway' } }).board, { station: '역삼', line: '2호선', vehicle: 'subway', color: null, stations: null });
  assert.deepEqual(read({ ...RIDE, status: 'walk', board: { station: '역삼', line: '2호선', vehicle: 'subway', stations: ['역삼', '강남'] } }).board.stations, ['역삼', '강남']);
  assert.equal(read({ ...RIDE, status: 'walk', board: { station: '역삼', line: '2호선', vehicle: 'subway', stations: ['역삼'] } }).board.stations, null);
});

test('이번 역 자리 = 역 목록 길이 - 1 - 남은 정거장(타는 중) · 기다리는 중은 탄 역', () => {
  assert.deepEqual(shareWhere(read(RIDE)), { now: '역삼', next: '강남' });
  assert.deepEqual(shareWhere(read({ ...RIDE, stopsLeft: 0 })), { now: '교대', next: null });
  assert.deepEqual(shareWhere(read({ ...RIDE, status: 'wait', now: '선릉', stopsLeft: 3 })), { now: '선릉', next: null });
  // 역 목록이 없으면 서버 now · next 그대로
  assert.deepEqual(shareWhere(read({ ...RIDE, stations: null })), { now: '역삼', next: '강남' });
  assert.equal(read({ ...RIDE, from: '  ' }).from, '  ', '서버가 공백을 null 로 바꾼다 — 받는 쪽은 글이면 그대로');
  assert.equal(read({ ...RIDE, from: 3 }).from, null);
});

test('지하철 타는 중: 출발 ┊ 구간 역 모두(이번 역에 새싹이) ┊ 갈아타기 ┊ 도착', () => {
  const card = shareCard(read(RIDE), INPUT);
  assert.equal(card.watch, true);
  assert.equal(card.title, '민지님은 교대에서 내려요');
  const { list, talk } = card.info;
  assert.equal(lineup(list), '출발 ┊ 선릉 *역삼 강남 교대(off) ┊ [3호선 갈아타기] ┊ 잠실(도착)');
  assert.deepEqual(list.me, { image: 'syung.png', flip: false });
  assert.equal(list.note, undefined, '타는 중은 「지금 여기예요」 그대로');
  assert.equal(list.rows.find(row => row.name === '선릉').color, '#00a84d');
  assert.equal(list.rows.some(row => row.marks), false, '지도가 없어 열차 그림은 없다');
  assert.equal(plain(talk.title), '민지님은 교대에서 내려요');
  assert.equal(plain(talk.sub), '아직 2정거장 남았어요. 잠실까지 가는 중이에요');
  assert.equal(plain(talk.todo), '내리면 3호선으로 갈아타요');
  // 출발 이름(검색한 장소)이 오면 맨 위 칸 이름 · 갈아탈 것이 없으면 내릴 역 「여기서 내려요」
  assert.equal(lineup(shareCard(read({ ...RIDE, from: '스타벅스 역삼점', transfer: null }), INPUT).info.list), '스타벅스 역삼점(출발) ┊ 선릉 *역삼 강남 교대(여기서 내려요) ┊ 잠실(도착)');
});

test('한 정거장 남으면 「다음 역에서 내려요!」 · 이름이 비면 「친구는」', () => {
  const card = shareCard(read({ ...RIDE, name: '', stopsLeft: 1, transfer: null }), INPUT);
  assert.equal(card.title, '친구는 교대에서 내려요');
  assert.deepEqual(card.info.talk.sub, [{ text: '다음 역에서 내려요!', mark: 'star' }]);
  assert.equal(card.info.talk.todo, null);
});

test('기다리는 중 = 탈 역 · 걷는 중 = 걸어가는 곳 · 버스 · 실시간 아님', () => {
  const wait = shareCard(read({ ...RIDE, status: 'wait', now: '선릉', stopsLeft: 3 }), INPUT);
  assert.equal(wait.title, '민지님은 선릉역에서 2호선 기다리는 중');
  assert.equal(lineup(wait.info.list), '출발 ┊ *선릉 역삼 강남 교대(off) ┊ [3호선 갈아타기] ┊ 잠실(도착)');
  assert.equal(wait.info.list.note, '여기서 기다려요');
  const walking = { ...RIDE, status: 'walk', vehicle: null, line: null, train: null, now: null, next: null, stopsLeft: null, stations: null };
  const walk = shareCard(read({ ...walking, board: { station: '역삼', line: '2호선', vehicle: 'subway' } }), INPUT);
  assert.equal(walk.title, '민지님은 역삼역으로 걷는 중');
  assert.equal(walk.sub, '2호선 탈 예정 · 잠실까지 가는 중');
  // 걷는 중: 이번 줄 = 출발 · 새싹이와 「…까지 걷는 중」은 바로 아래 걷기 점선 줄(walking · 2026-12-07 먹골 — 탈 역 줄에 붙지 않는다)
  assert.equal(lineup(walk.info.list), '*출발 ┊ 역삼 교대(off) ┊ [3호선 갈아타기] ┊ 잠실(도착)');
  assert.equal(walk.info.list.walking, true);
  assert.equal(walk.info.list.note, '역삼역까지 걷는 중');
  assert.deepEqual(walk.info.list.me, { image: 'syung.png', flip: false });
  const toBus = shareCard(read({ ...walking, transfer: null, board: { station: '교대', line: '472', vehicle: 'bus' } }), INPUT).info.list;
  assert.equal(lineup(toBus), '*출발 ┊ 교대 ┊ 잠실(도착)');
  assert.equal(toBus.note, '교대 정류장까지 걷는 중');
  assert.equal(lineup(shareCard(read({ ...walking, from: '스타벅스 역삼점', board: { station: '역삼', line: '2호선', vehicle: 'subway' } }), INPUT).info.list).split(' ')[0], '*스타벅스', '출발 이름이 있으면 「출발」 표');
  // 탈 구간 역 목록(board.stations)이 오면 걷는 중에도 전체 길(2026-12-07 먹골 — 「걷고있어도 전체 경로는 보여주게」)
  const full = shareCard(read({ ...walking, board: { station: '역삼', line: '2호선', vehicle: 'subway', stations: ['역삼', '강남', '교대'] } }), INPUT).info.list;
  assert.equal(lineup(full), '*출발 ┊ 역삼 강남 교대(off) ┊ [3호선 갈아타기] ┊ 잠실(도착)');
  assert.equal(full.rows.find(row => row.name === '강남').color, '#00a84d');
  assert.equal(lineup(shareCard(read({ ...walking, transfer: null, board: { station: '먹골', line: '7호선', vehicle: 'subway', stations: ['먹골', '중화', '상봉'] } }), INPUT).info.list),
    '*출발 ┊ 먹골 중화 상봉(여기서 내려요) ┊ 잠실(도착)');
  const last = shareCard(read({ ...walking, transfer: null, board: null }), INPUT);
  assert.equal(last.title, '민지님은 걷는 중이에요');
  assert.equal(lineup(last.info.list), '*출발 ┊ 잠실(도착)');
  assert.equal(last.info.list.note, '잠실까지 걷는 중');
  const bus = shareCard(read({ ...RIDE, vehicle: 'bus', line: '472', train: null, now: '교대역', next: '강남역', stopsLeft: 3, stations: null, transfer: null, live: false }), INPUT);
  assert.equal(bus.title, '민지님은 472번 타는 중');
  assert.equal(bus.sub, '강남역에서 내려요 · 잠실까지 가는 중');
  assert.equal(bus.say, null);
  assert.equal(lineup(bus.info.list), '출발 ┊ *교대역 강남역(여기서 내려요) ┊ 잠실(도착)');
  assert.equal(shareCard(read({ ...RIDE, live: false }), INPUT).say, '실시간이 아니라 예정 시각으로 보여요');
});

test('받는 중 · 받기 실패 · 도착 · 끝 — 같은 목록 틀', () => {
  assert.equal(shareCard(null, INPUT).title, '친구 위치를 받는 중이에요');
  assert.equal(lineup(shareCard(null, INPUT).info.list), '출발 ┊ 도착');
  assert.equal(shareCard(null, INPUT, true).title, '잠시 위치를 못 받았어요');
  assert.equal(shareCard(read(RIDE), INPUT, true).say, '잠시 위치를 못 받았어요 · 곧 다시 받아요');
  const arrived = shareCard(read({ ok: true, status: 'arrived', name: '민지', arrivedAt: null }), INPUT);
  assert.equal(arrived.title, '민지님 슝 도착!');
  assert.equal(lineup(arrived.info.list), '출발 ┊ *도착');
  assert.equal(arrived.info.list.note, '슝 도착!');
  const ended = shareCard(read({ ok: true, status: 'ended' }), INPUT);
  assert.equal(ended.title, '위치 공유가 끝났어요');
  assert.equal(ended.watch, true);
  assert.equal(ended.info.list.at, -1);
  assert.equal(ended.info.list.me, undefined);
});

// 끝난 화면의 「슝 앱 받기」(2026-12-05 사용자 — 스토어 주소는 출시 뒤 채움). 시험 주소는 가짜(example.com)
test('슝 앱 받기 — 기기에 맞는 스토어 · 빈 주소는 단추 없음 · 끝난 화면', () => {
  const STORE = { ios: 'https://example.com/ios', android: 'https://example.com/android' };
  assert.equal(shareDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'ios');
  assert.equal(shareDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), 'ios', 'iPadOS 는 맥처럼 대지만 터치가 있다');
  assert.equal(shareDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), 'desktop');
  assert.equal(shareDevice('Mozilla/5.0 (Linux; Android 15; SM-S928N) KAKAOTALK'), 'android');
  assert.equal(shareDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'desktop');
  assert.deepEqual(shareStoreLinks('ios', STORE), [{ store: 'ios', label: '슝 앱 받기', href: STORE.ios }]);
  assert.deepEqual(shareStoreLinks('android', STORE), [{ store: 'android', label: '슝 앱 받기', href: STORE.android }]);
  assert.deepEqual(shareStoreLinks('desktop', STORE).map(link => link.label), ['App Store에서 받기', 'Google Play에서 받기']);
  assert.deepEqual(shareStoreLinks('desktop', { ios: '', android: STORE.android }).map(link => link.href), [STORE.android], '빈 쪽은 안 그린다');
  assert.deepEqual(shareStoreLinks('ios', { ios: '', android: STORE.android }), [], 'iPhone 인데 App Store 주소가 없으면 없음');
  // 지금은 출시 전이라 주소가 비어 단추가 없다(출시 뒤 채우면 이 줄을 고친다)
  assert.deepEqual(SYUNG_APP_STORE, { ios: '', android: '' });
  assert.deepEqual(shareStoreLinks('desktop'), []);
  // 끝남은 타고 가기 카드 대신 끝난 화면 하나(shareEndedView) — 글은 있는 문구만 · 스토어가 없으면 출시 예정 한 줄
  const ended = shareEndedView({ image: 'sprout-left.webp', flip: false, stores: shareStoreLinks('desktop', STORE) });
  assert.equal(ended.title, '위치 공유가 끝났어요');
  assert.deepEqual(ended.stores.map(link => link.href), [STORE.ios, STORE.android]);
  assert.equal(ended.soon, null, '단추가 있으면 출시 예정 줄은 없다');
  assert.equal(ended.intro.tag, '어디쯤이슝?');
  // 소개는 짧게 — 소개 사이트 기능 셋(제목 · 설명 첫 문장)만 · 큰 사진 · 모드 · 캐릭터 묶음은 없다
  assert.deepEqual(ended.intro.features.map(feature => feature.title), ['열차가 지금 어디쯤인지 보여요', '어디로 갈지만 정하세요', '승차권 — 자주 타는 길을, 타는 시각에 맞춰']);
  assert.deepEqual(ended.intro.features.map(feature => feature.icon), ['train', 'route', 'ticket']);
  assert.deepEqual(Object.keys(ended.intro), ['tag', 'head', 'features']);
  const none = shareEndedView({ image: 'sprout-left.webp', flip: false, stores: shareStoreLinks('ios') });
  assert.deepEqual(none.stores, []);
  assert.equal(none.soon, '앱 출시 예정 · 지금은 웹에서 쓸 수 있어요');
  assert.equal(none.web.href, '/');
});

// 경로 전체 legs(계약 2026-12-08 syung-be p25k): 건대입구에서 2호선 갈아탄 뒤 역까지 · 지나온 구간 · 도착 · 옛 서버(칸 없음 · [])
const SEVEN = ['먹골', '중화', '상봉', '면목', '사가정', '용마산', '중곡', '군자', '어린이대공원', '건대입구'];
const leg = (line, stations, status) => ({ line, vehicle: 'subway', from: stations[0], to: stations.at(-1), stations, status });
test('경로 전체 legs — 걷는 중에도 갈아탄 뒤 구간 역까지 · 버스 · 모르는 역은 한 줄', () => {
  const walk = {
    ...RIDE, status: 'walk', to: '프라임빌딩', line: null, train: null, now: null, next: null, stopsLeft: null, stations: null, live: false,
    board: { station: '먹골', line: '7호선', vehicle: 'subway', stations: SEVEN }, transfer: { station: '건대입구', line: '2호선', vehicle: 'subway' },
  };
  // 옛 서버(legs 없음)는 지금까지처럼 「2호선 갈아타기」 한 줄에서 끝난다
  assert.equal(lineup(shareCard(read(walk), INPUT).info.list), `*출발 ┊ ${SEVEN.join(' ').replace('건대입구', '건대입구(off)')} ┊ [2호선 갈아타기] ┊ 프라임빌딩(도착)`);
  assert.equal(lineup(shareCard(read({ ...walk, legs: [] }), INPUT).info.list), lineup(shareCard(read(walk), INPUT).info.list), '[] 도 옛 길');
  const legs = [leg('7호선', SEVEN, 'later'), leg('2호선', ['건대입구', '성수'], 'later')];
  const view = shareCard(read({ ...walk, legs }), INPUT).info.list;
  assert.equal(lineup(view), `*출발 ┊ ${SEVEN.join(' ').replace('건대입구', '건대입구(off)')} ┊ 건대입구 성수(여기서 내려요) ┊ 프라임빌딩(도착)`);
  assert.equal(view.walking, true);
  assert.equal(view.note, '먹골역까지 걷는 중');
  // 갈아타며 걷는 중(지나온 7호선 · 아직 버스) — 새싹이는 지나온 구간 끝 아래 점선에 · 역 모르는 버스는 한 줄
  const bus = { line: '472', vehicle: 'bus', from: '성수역', to: '뚝섬', stations: null, status: 'later' };
  const between = shareCard(read({ ...walk, board: { station: '성수역', line: '472', vehicle: 'bus', stations: null }, transfer: null, legs: [leg('7호선', ['상봉', '면목'], 'done'), bus] }), INPUT).info.list;
  assert.equal(lineup(between), '출발 ┊ 상봉 *면목 ┊ [472번 성수역 → 뚝섬] ┊ 프라임빌딩(도착)');
  // 마지막으로 내린 뒤 목적지까지 걷는 중(남은 탈 구간 없음 · board null — 2026-12-10 노원 내려 걷는 중이 출발 쪽에 보였다): 새싹이는 마지막 내린 역 아래 점선
  const last = shareCard(read({ ...walk, board: null, transfer: null, legs: [leg('7호선', ['태릉입구', '공릉', '하계', '중계', '노원'], 'done')] }), INPUT).info.list;
  assert.equal(lineup(last), '출발 ┊ 태릉입구 공릉 하계 중계 *노원 ┊ 프라임빌딩(도착)');
  assert.equal(last.walking, true);
  assert.equal(last.note, '프라임빌딩까지 걷는 중');
});
// 버스 구간 정류장 · 색(2026-12-13 syung-be 계약 — 받는 화면에서 버스 줄이 회색 한 줄로 걷기처럼 보이던 것)
test('버스 구간 — 정류장 이름을 버스 색으로 · 타는 중(자리 모름)도 정류장 줄 · 옛 답(색 · 정류장 없음)은 지금처럼', () => {
  const STOPS = ['묵동구길', '묵동시장', '먹골역5번출구'], GREEN = '#5bb025';
  const bus = status => ({ line: '1224', vehicle: 'bus', color: GREEN, from: '묵동구길', to: '먹골역5번출구', stations: STOPS, status });
  const seven = status => ({ ...leg('7호선', ['먹골', '중화'], status), color: null });
  const base = { ...RIDE, vehicle: 'bus', line: '1224', color: GREEN, train: null, next: null, stopsLeft: null, stations: STOPS, live: false, transfer: { station: '먹골역5번출구', line: '7호선', vehicle: 'subway', color: null } };
  const colors = list => [...new Set(list.rows.filter(row => row.kind === 'stop' && STOPS.includes(row.name)).map(row => row.color))];
  const wait = shareCard(read({ ...base, status: 'wait', now: '묵동구길', legs: [bus('now'), seven('later')] }), INPUT).info.list;
  assert.equal(lineup(wait), '출발 ┊ *묵동구길 묵동시장 먹골역5번출구(off) ┊ 먹골 중화(여기서 내려요) ┊ 잠실(도착)');
  assert.deepEqual(colors(wait), [GREEN]);
  const ride = shareCard(read({ ...base, status: 'ride', now: null, legs: [bus('now'), seven('later')] }), INPUT).info.list;
  assert.equal(lineup(ride), '출발 ┊ 묵동구길 묵동시장 먹골역5번출구(off) ┊ 먹골 중화(여기서 내려요) ┊ 잠실(도착)', '타는 중 — 자리를 몰라 새싹이 없이 정류장만');
  assert.deepEqual(colors(ride), [GREEN]);
  // 옛 서버(legs 없음) · 버스 타는 중: 지금 구간 정류장(맨 위 stations) · 갈아타기
  const oldRide = shareCard(read({ ...base, status: 'ride', now: null, legs: null }), INPUT).info.list;
  assert.equal(lineup(oldRide), '출발 ┊ 묵동구길 묵동시장 먹골역5번출구(off) ┊ [7호선 갈아타기] ┊ 잠실(도착)');
  const done = shareCard(read({ ...base, status: 'walk', vehicle: null, line: null, color: null, now: null, stations: null, transfer: null, board: { station: '먹골', line: '7호선', vehicle: 'subway', stations: ['먹골', '중화'] }, legs: [bus('done'), seven('later')] }), INPUT).info.list;
  assert.equal(lineup(done), '출발 ┊ 묵동구길 묵동시장 *먹골역5번출구 ┊ 먹골 중화(여기서 내려요) ┊ 잠실(도착)');
  assert.deepEqual(colors(done), [GREEN]);
  // 색 모양이 틀리면 버리고(노선 이름 색 → 모르면 걷기 색) · 옛 답은 지금처럼 한 줄
  assert.equal(read({ ...base, status: 'wait', color: 'green', legs: [{ ...bus('now'), color: '#5bb02' }] }).legs[0].color, null);
  const old = shareCard(read({ ...base, status: 'ride', now: null, color: undefined, stations: null, legs: [{ ...bus('now'), color: undefined, stations: null }] }), INPUT).info.list;
  assert.equal(lineup(old), '출발 ┊ [1224번 타는 중] ┊ 잠실(도착)');
  assert.equal(old.rows.find(row => row.kind === 'leg').color, '#888');
});
test('경로 전체 legs — 타는 중(지나온 구간 · 지금 구간 · 남은 구간) · 도착(모두 지나옴)', () => {
  const ride = { ...RIDE, line: '2호선', stations: ['건대입구', '성수', '뚝섬'], now: '성수', next: '뚝섬', stopsLeft: 1, transfer: null, legs: [leg('7호선', ['상봉', '면목', '건대입구'], 'done'), leg('2호선', ['건대입구', '성수', '뚝섬'], 'now')] };
  assert.equal(lineup(shareCard(read(ride), INPUT).info.list), '출발 ┊ 상봉 면목 건대입구 ┊ 건대입구 *성수 뚝섬(여기서 내려요) ┊ 잠실(도착)');
  // 지금 구간 뒤에 남은 구간이 있으면 내릴 역은 갈아타는 곳(기본 표) · 남은 구간 끝이 마지막 내리는 곳
  const more = { ...ride, legs: [...ride.legs, leg('3호선', ['교대', '남부터미널'], 'later')] };
  assert.equal(lineup(shareCard(read(more), INPUT).info.list), '출발 ┊ 상봉 면목 건대입구 ┊ 건대입구 *성수 뚝섬(off) ┊ 교대 남부터미널(여기서 내려요) ┊ 잠실(도착)');
  const arrived = shareCard(read({ ok: true, status: 'arrived', name: '민지', arrivedAt: null, legs: [leg('7호선', ['상봉', '면목', '건대입구'], 'done'), leg('2호선', ['건대입구', '성수'], 'done')] }), INPUT).info.list;
  assert.equal(lineup(arrived), '출발 ┊ 상봉 면목 건대입구 ┊ 건대입구 성수 ┊ *도착');
  // 한 구간이라도 모양이 틀리면 legs 를 버리고 옛 길로(빠진 구간을 모른 채 잇지 않는다)
  assert.equal(read({ ...ride, legs: [leg('7호선', ['상봉', '면목'], 'done'), { line: '2호선', status: 'now' }] }).legs, null);
  assert.equal(read({ ...ride, legs: [{ ...leg('2호선', ['건대입구', '성수'], 'gone') }] }).legs, null);
});

// 2026-12-17 사용자 「내릴 역 시각으로 맞추자」: 타는 중 arrivesAt 은 지금 구간 내릴 역 시각이라 옆 이름도 그 역 · 걷기 · 기다리기는 목적지 그대로
test('도착 시각 옆 이름: 타는 중 = 내릴 역(버스는 정류장) · 걷기 · 기다리기 = 목적지 · 시각이 없으면 목적지까지 가는 중', () => {
  const arrivesAt = new Date(2026, 11, 17, 8, 14).getTime() / 1000;
  const leg = (status, extra = {}) => ({ line: '2호선', vehicle: 'subway', color: null, from: '선릉', to: '교대', stations: null, status, ...extra });
  const reply = { ...RIDE, arrivesAt, legs: [leg('now'), leg('later', { line: '3호선', from: '교대', to: '양재' })] };
  assert.equal(plain(shareCard(read(reply), INPUT).info.talk.sub), '아직 2정거장 남았어요. 교대역 08:14쯤 도착 예정이에요');
  assert.equal(plain(shareCard(read({ ...reply, legs: [leg('done'), leg('now', { line: '3호선', from: '교대', to: '양재' })] }), INPUT).info.talk.sub), '아직 2정거장 남았어요. 양재역 08:14쯤 도착 예정이에요', '갈아탄 뒤');
  assert.equal(plain(shareCard(read({ ...reply, arrivesAt: null }), INPUT).info.talk.sub), '아직 2정거장 남았어요. 잠실까지 가는 중이에요');
  const bus = { ...reply, vehicle: 'bus', line: '146', now: null, next: '강남역12번출구', stopsLeft: null, stations: null, transfer: null, legs: [leg('now', { line: '146', vehicle: 'bus', to: '강남역12번출구' })] };
  assert.equal(shareCard(read(bus), INPUT).sub, '강남역12번출구에서 내려요 · 강남역12번출구 08:14쯤 도착 예정');
  assert.equal(shareCard(read({ ...reply, status: 'wait', now: '선릉' }), INPUT).sub, '잠실 08:14쯤 도착 예정');
  assert.equal(shareCard(read({ ...reply, status: 'walk', vehicle: null, line: null, stations: null, legs: [leg('later')] }), INPUT).sub, '잠실 08:14쯤 도착 예정');
});
