// 행사 · 명소의 번역된 이름 장부(web/lib/place-name.mts spotWords · place-book.mts) — 길 안내의 출발 · 도착 이름
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { setLang, setPublicWords } from '../web/i18n/index.mts';
import { learnPlaces, noteSpot, placeLabel, spotLabel, spotWords } from '../web/lib/place-name.mts';
import { FAMOUS_PLACES } from '../web/lib/famous-places.mts';
import { loadPlaceNames } from '../web/lib/place-book.mts';
import { routeSteps } from '../web/lib/journey-ui.mts';
import { walkTitle } from '../web/lib/ride-along.mts';

const namesOf = code => JSON.parse(fs.readFileSync(new URL(`../web/i18n/names/${code}.json`, import.meta.url), 'utf8'));
const place = (name, lat, lng, en) => ({name, lat, lng, i18n: {en: {name: en}}});
const MUSEUM = place('서울역사박물관', 37.5698, 126.9708, 'Seoul Museum of History');
const inEnglish = async run => {
  setLang('en'); setPublicWords(namesOf('en'), null);
  try { await run(); } finally { learnPlaces('sights', []); learnPlaces('events', []); setLang('ko'); setPublicWords(null, null); }
};

test('이름이 똑같고 1km 안이면 번역된 이름 + 한국어 원문', () => inEnglish(() => {
  learnPlaces('sights', [MUSEUM]);
  assert.deepEqual(spotWords('서울역사박물관', {lat: 37.5705, lng: 126.9705}), {main: 'Seoul Museum of History', ko: '서울역사박물관'});
  assert.equal(spotLabel('서울역사박물관', {lat: 37.60, lng: 126.97}), placeLabel('서울역사박물관'), '이름이 같아도 멀면 다른 곳');
  assert.equal(spotLabel('서울 역사박물관', MUSEUM), 'Seoul Museum of History', '띄어쓰기만 다르고 가까우면 같은 곳');
  assert.equal(spotLabel('서울 역사박물관', {lat: 37.60, lng: 126.97}), placeLabel('서울 역사박물관'));
  assert.equal(spotLabel('서울역사박물관 주차장', MUSEUM), placeLabel('서울역사박물관 주차장'), '비슷한 이름에는 붙이지 않는다');
  assert.equal(placeLabel('서울역사박물관'), 'Seouryeoksabangmulgwan', '가게 이름이 쓰는 함수는 그대로');
}));

test('자리를 모르면 같은 이름의 번역이 하나일 때만 · 고른 자리를 적어 두면 그곳으로', () => inEnglish(() => {
  learnPlaces('sights', [place('탑골공원시험', 37.57, 126.98, 'Tapgol A'), place('탑골공원시험', 37.40, 126.80, 'Tapgol B'), MUSEUM]);
  assert.equal(spotLabel('서울역사박물관'), 'Seoul Museum of History');
  assert.equal(spotLabel('탑골공원시험'), placeLabel('탑골공원시험'));
  noteSpot('탑골공원시험', {lat: 37.401, lng: 126.80});
  assert.equal(spotLabel('탑골공원시험'), 'Tapgol B');
  noteSpot('탑골공원시험', {lat: 37.403, lng: 126.80}, true);
  assert.equal(spotLabel('탑골공원시험'), 'Tapgol B');
}));

test('목록의 꼬리말 · 앞의 서울은 1km 안일 때만 떼고 맞춘다 · 번역의 꼬리말은 뗀다', () => inEnglish(() => {
  learnPlaces('sights', [
    place('미타사(강서)', 37.581, 126.803, 'Mitasa Temple (Gangseo)'), place('미타사(성동)', 37.544, 127.017, 'Mitasa Temple (Seongdong)'),
    place('종묘 [유네스코 세계유산]', 37.5745, 126.994, 'Jongmyo Shrine [UNESCO World Heritage]'), place('진관사(서울)', 37.638, 126.946, 'Jingwansa Temple (Seoul) [진관사(서울)]'),
    place('서울 운현궁', 37.576, 126.987, 'Unhyeongung Royal Residence'), place('봉은사(서울)', 37.515, 127.057, 'Seoul Bongeunsa Temple'), place('한국문화의집', 37.506, 127.05, 'Korea Culture House (KOUS)'),
  ]);
  assert.equal(spotLabel('미타사', {lat: 37.545, lng: 127.017}), 'Mitasa Temple (Seongdong)');
  assert.equal(spotLabel('미타사', {lat: 37.65, lng: 127.1}), placeLabel('미타사'));
  assert.equal(spotLabel('미타사'), placeLabel('미타사'), '자리를 모르면 떼지 않는다');
  assert.equal(spotLabel('종묘', {lat: 37.575, lng: 126.994}), 'Jongmyo Shrine');
  assert.equal(spotLabel('진관사', {lat: 37.638, lng: 126.946}), 'Jingwansa Temple');
  assert.equal(spotLabel('운현궁', {lat: 37.576, lng: 126.987}), 'Unhyeongung Royal Residence');
  assert.equal(spotLabel('대한불교조계종 봉은사', {lat: 37.515, lng: 127.057}), 'Seoul Bongeunsa Temple');
  assert.equal(spotLabel('한국문화의집', {lat: 37.506, lng: 127.05}), 'Korea Culture House (KOUS)');
}));

test('행사 제목은 꼬리말을 떼지 않는다', () => inEnglish(() => {
  learnPlaces('events', [place('연극 [안녕, 피터팬]', 37.58, 127.004, 'Play [Goodbye, Peter Pan]')]);
  assert.equal(spotLabel('연극', {lat: 37.58, lng: 127.004}), placeLabel('연극'));
  assert.equal(spotLabel('연극 [안녕, 피터팬]'), 'Play [Goodbye, Peter Pan]');
}));

test('우리 역 이름이 먼저 · 번역이 빈 곳은 소리대로', () => inEnglish(() => {
  learnPlaces('sights', [place('명동역', 37.561, 126.986, 'Wrong'), {name: '빈이름공원', lat: 37.5, lng: 127, i18n: {}}, {name: '한글', lat: null, lng: 1, i18n: {en: {name: 'x'}}}]);
  assert.equal(spotLabel('명동역', {lat: 37.561, lng: 126.986}), placeLabel('명동역'));
  assert.equal(spotLabel('빈이름공원', {lat: 37.5, lng: 127}), placeLabel('빈이름공원'));
}));

test('경로 단계의 끝 · 걷기 안내에도 같은 이름', () => inEnglish(() => {
  learnPlaces('events', [place(' [서울역사박물관] 특별전 ', 37.5698, 126.9708, 'Special Exhibition')]);
  const goal = '[서울역사박물관] 특별전', walk = {type: 'walk', mins: 7, metres: 600, label: '목적지까지', depart: 0, arrive: 7};
  assert.equal(routeSteps([walk], {from: '출발', to: goal, toAt: {lat: 37.5698, lng: 126.9708}}, {}).at(-1).name, 'Special Exhibition');
  assert.match(walkTitle([walk], 0, goal), /Special Exhibition/);
}));

test('목록에 옆 박물관 이름이 잘못 들어온 곳은 소리대로 · 고쳐지면 다시 쓴다', () => inEnglish(() => {
  const name = '숙명여자대학교 박물관', at = {lat: 37.5459, lng: 126.9647}, wrong = "Sookmyung Women's University Chung Young Yang Embroidery Museum";
  learnPlaces('sights', [place(name, at.lat, at.lng, wrong)]);
  assert.equal(spotLabel(name, at), placeLabel(name));
  learnPlaces('sights', [place(name, at.lat, at.lng, "Sookmyung Women's University Museum")]);
  assert.equal(spotLabel(name, at), "Sookmyung Women's University Museum");
}));

test('북촌생활사박물관은 북촌박물관과 외국어 이름이 같아도 목록 값 그대로', () => inEnglish(() => {
  const at = {lat: 37.5845, lng: 126.9829};
  learnPlaces('sights', [place('북촌생활사박물관', at.lat, at.lng, 'Bukchon Museum'), place('북촌박물관', 37.5804, 126.9849, 'Bukchon Museum')]);
  assert.equal(spotLabel('북촌생활사박물관', at), 'Bukchon Museum');
  assert.equal(spotLabel('북촌박물관', at), 'Bukchon Museum');
}));

test('유명한 곳 목록: 이름이 겹치지 않고 자리가 맞다 · 빈 칸은 소리대로', () => inEnglish(() => {
  const names = FAMOUS_PLACES.map(({ name }) => name);
  assert.equal(new Set(names).size, names.length);
  assert.ok(FAMOUS_PLACES.every(({ lat, lng }) => lat > 37 && lat < 38.1 && lng > 126.3 && lng < 127.5));
  learnPlaces('famous', FAMOUS_PLACES);
  try {
    assert.equal(spotLabel('창덕궁', {lat: 37.5796, lng: 126.9910}), 'Changdeokgung Palace');
    const theater = {lat: 37.5528, lng: 126.9996};
    assert.equal(spotLabel('국립극장', theater), placeLabel('국립극장'), '영어 이름을 확인 못 한 곳');
  } finally { learnPlaces('famous', []); }
}));

test('한국어 화면은 원문 그대로 · 목록도 받지 않는다', async () => {
  const saved = globalThis.fetch; let asked = 0;
  globalThis.fetch = async () => { asked++; return {ok: false}; };
  try {
    learnPlaces('sights', [MUSEUM]);
    assert.deepEqual(spotWords('서울역사박물관', MUSEUM), {main: '서울역사박물관', ko: ''});
    await loadPlaceNames();
    assert.equal(asked, 0);
  } finally { globalThis.fetch = saved; }
});

test('틀린 줄에 확인한 공식 이름이 있으면 장부도 그 이름을 쓴다(명소 창과 같은 판정)', () => inEnglish(() => {
  learnPlaces('sights', [place('서울시립 북서울미술관', 37.6407, 127.0669, 'Seoul Museum of Art (SeMA)')]);
  assert.equal(spotLabel('서울시립 북서울미술관', {lat: 37.6407, lng: 127.0669}), 'Seoul Museum of Art Buk Seoul');
}));
