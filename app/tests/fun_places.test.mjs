// 지도 「즐길 곳」의 앱 몫(2026-12-22 · 계획서 20261222 즐길 곳 함께 쓰기): 다리 칸 · 종류 표 · 응답 읽기 · 창 글자 셈. 실행: app/ 에서 npm test
import assert from 'node:assert/strict';
import test from 'node:test';
import { funPlaceRouteName, funPlaceRows, funPlaceView, readFunPlaceDetail, readFunPlaces } from '../src/data/funPlaceRead.ts';
import { ko } from '../src/i18n/ko.ts';
import { BRIDGE_VERSION, parseMapMessage } from '../src/map/bridge.ts';
import { FUN_PLACE_LOOK, funPlaceLookId, SIGHT_GROUPS } from '../src/sheets/funPlaceKinds.ts';
import { FUN_PLACE_LOOK as WEB_LOOK, SIGHT_GROUPS as WEB_GROUPS } from '../../web/map/fun_places.mts';
import { APP_BRIDGE_VERSION, parseAppMessage } from '../../web/ui/app_bridge.mts';

const read = (message) => parseMapMessage(JSON.stringify(message));
const tower = { id: 'kto-1', kind: 'landmark', name: '남산서울타워', thumbnail: 'https://example.com/a.jpg', lat: 37.5512, lng: 126.9882 };
const park = { ...tower, id: 'kto-2', kind: 'park', name: '남산공원', thumbnail: '' };

test('지도 → 앱: funPlaceTap 은 겹친 곳까지 읽고, 모양이 다르면 버린다', () => {
  assert.deepEqual(read({ type: 'funPlaceTap', place: tower, others: [park] }), { type: 'funPlaceTap', place: tower, others: [park] });
  assert.deepEqual(read({ type: 'funPlaceTap', place: { ...tower, thumbnail: 'javascript:alert(1)' }, others: [{ id: 3 }] }), { type: 'funPlaceTap', place: { ...tower, thumbnail: '' }, others: [] });
  assert.equal(read({ type: 'funPlaceTap', place: { ...tower, lat: '37' }, others: [] }), null);
  assert.equal(read({ type: 'funPlaceTap', place: tower }), null);
});

test('지도 → 앱: status 는 줌만 읽고, prefs.funPlaces 는 없어도 된다(옛 지도)', () => {
  assert.deepEqual(read({ type: 'status', zoom: 14.2, live: { state: 'ok', text: '' } }), { type: 'status', zoom: 14.2 });
  assert.equal(read({ type: 'status' }), null);
  const prefs = { prebuild: false, saver: false, speed: 1, speedNote: '' };
  assert.deepEqual(read({ type: 'prefsChanged', prefs })?.prefs, prefs);
  assert.equal(read({ type: 'prefsChanged', prefs: { ...prefs, funPlaces: true } })?.prefs.funPlaces, true);
  assert.equal(read({ type: 'prefsChanged', prefs: { ...prefs, funPlaces: 1 } }), null);
});

test('앱 → 지도: setPref funPlaces 를 웹 다리가 받는다 · 버전은 그대로 같다', () => {
  const command = { type: 'setPref', key: 'funPlaces', value: true };
  assert.deepEqual(parseAppMessage(command, { hasStation: () => false, hasLine: () => false, hasMode: () => false }), { ok: true, command });
  assert.equal(BRIDGE_VERSION, APP_BRIDGE_VERSION);
});

test('종류 표: 색 · 그림 · 이름이 웹과 같다 · 모르는 종류는 etc', () => {
  assert.deepEqual(Object.keys(FUN_PLACE_LOOK), Object.keys(WEB_LOOK));
  for (const [id, look] of Object.entries(WEB_LOOK)) assert.deepEqual({ name: ko[`funPlaceKind.${id}`], ...FUN_PLACE_LOOK[id] }, look);
  assert.equal(funPlaceLookId('toString'), 'etc');
});

test('목록 읽기: 자리 · 이름 없는 곳은 빼고, 모양이 다르면 null', () => {
  const list = readFunPlaces({ ok: true, places: [tower, { ...park, lat: null }, { ...park, name: ' ' }], attribution: ['한국관광공사'], updatedAt: null });
  assert.deepEqual(list, { places: [tower], attribution: ['한국관광공사'] });
  assert.equal(readFunPlaces({ error: { code: 'x' } }), null);
});

test('창: 목록 글로 바로 열고 상세가 오면 화면 언어로 채운다(빠진 칸은 한국어)', () => {
  const place = { ...tower, i18n: { en: { name: 'N Seoul Tower' } } };
  assert.deepEqual(funPlaceView(place, null, ['한국관광공사'], 'en'), { kind: 'landmark', name: 'N Seoul Tower', address: '', overview: '', homepage: '', image: tower.thumbnail, source: '한국관광공사', state: 'loading' });
  assert.equal(funPlaceView(place, 'failed', [], 'ko').state, 'failed');
  const detail = readFunPlaceDetail({ ok: true, place: { ...tower, image: '', address: '서울 용산구', overview: '전망 탑', i18n: { en: { name: 'N Seoul Tower', overview: 'A tower' } } }, attribution: ['한국관광공사'] });
  const view = funPlaceView(place, detail, [], 'en');
  assert.deepEqual([view.name, view.address, view.overview, view.image, view.source, view.state], ['N Seoul Tower', '서울 용산구', 'A tower', tower.thumbnail, '한국관광공사', 'ready']);
  assert.equal(readFunPlaceDetail({ error: { code: 'unknown_place' } }), null);
});

test('명소 탭 줄: 기준점에서 가까운 차례 · 받은 목록은 그대로', () => {
  const places = [{ ...tower, id: 'far', lat: 37.6 }, { ...tower, id: 'near', lat: 37.552 }];
  const rows = funPlaceRows(places, { lat: 37.5512, lng: 126.9882 });
  assert.deepEqual(rows.map((row) => row.place.id), ['near', 'far']);
  assert.equal(Math.round(rows[0].metres), 89);
  assert.equal(places[0].id, 'far');
});

test('명소 묶음: 웹과 같은 표 · 고른 묶음만 남고 모르는 종류는 전체에만', () => {
  assert.deepEqual(SIGHT_GROUPS, WEB_GROUPS);
  const places = ['landmark', 'park', 'temple', 'museum', 'market', 'new_kind'].map((kind) => ({ ...tower, id: kind, kind }));
  const ids = (group) => funPlaceRows(places, tower, group).map((row) => row.place.id);
  assert.equal(ids('all').length, 6);
  assert.deepEqual(SIGHT_GROUPS.slice(1).map(({ id }) => ids(id)), [['landmark'], ['park'], ['temple'], ['museum'], ['market']]);
});

test('홈페이지: 그 언어 → 한국어 차례 · http(s) 가 아니거나 없으면 빈 글자', () => {
  const homepage = (place, lang) => funPlaceView(tower, readFunPlaceDetail({ ok: true, place: { ...tower, ...place }, attribution: [] }), [], lang).homepage;
  const both = { homepage: 'http://tower.example/ko', i18n: { en: { homepage: 'https://tower.example/en' } } };
  assert.deepEqual([homepage(both, 'en'), homepage(both, 'ja'), homepage({}, 'ko'), homepage({ homepage: 'javascript:alert(1)' }, 'ko')], ['https://tower.example/en', 'http://tower.example/ko', '', '']);
});

test('목록의 틀린 외국어 이름: 창 제목 · 「가는 길」에 다른 곳 이름을 쓰지 않고, 맞는 이름은 그대로 둔다', () => {
  const named = (name, shown) => ({ ...tower, name, i18n: { en: { name: shown } } });
  const buk = named('서울시립 북서울미술관', 'Seoul Museum of Art (SeMA)');
  assert.equal(funPlaceRouteName(buk, 'en'), 'Seoul Museum of Art Buk Seoul');
  assert.equal(funPlaceView(buk, null, [], 'en').name, 'Seoul Museum of Art Buk Seoul');
  const wrong = "Sookmyung Women's University Chung Young Yang Embroidery Museum", sookmyung = named('숙명여자대학교 박물관', wrong);
  assert.equal(funPlaceRouteName(sookmyung, 'en'), '숙명여자대학교 박물관');
  assert.notEqual(funPlaceView(sookmyung, null, [], 'en').name, wrong);
  for (const [name, shown] of [['북촌생활사박물관', 'Bukchon Museum'], ['남산서울타워', 'N Seoul Tower']]) {
    assert.equal(funPlaceRouteName(named(name, shown), 'en'), shown);
    assert.equal(funPlaceView(named(name, shown), null, [], 'en').name, shown);
  }
});
