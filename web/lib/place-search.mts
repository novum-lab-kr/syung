// 장소 검색의 순수 셈: 역 찾기 · 오늘 문화행사 찾기 · 역 · 행사 · 카카오 장소를 한 목록으로 합치기 · 시각을 가까운 5분으로 맞추기. 화면 · 요청은 lib/journey-ui.mts.
import { eventWords, type EventI18n } from './course.mts';
import { lang, stationName } from '../i18n/index.mts';
import { hasHangul, romanizeKorean } from './romanize.mts';
export interface PlaceLine { name:string; color:string }
// 목록 한 줄. lines 가 있으면 역(노란 칸 · 노선 칩), event 가 있으면 오늘 문화행사(분류 색 핀+별 칸 · 분류 · 장소), 둘 다 없으면 장소(핀 칸 · 주소)
// event.i 는 행사 층이 받아 둔 응답 events 의 자리(누르면 그 행사 모달 — 본체가 이름으로 한 번 더 맞춰 본다)
export interface PlaceEvent { i:number; kind:string; venue:string }
// kind: /api/place 결과의 종류(카카오 키워드 장소 place · 주소 address — server/sources/kakao.py). 위치 공유에 출발 이름을 싣는지 가른다(place 만)
export type PlaceKind = 'place' | 'address';
export interface PlaceHit { name:string; address?:string; lat:number; lng:number; lines?:PlaceLine[]; stationId?:number; metres?:number; event?:PlaceEvent; kind?:PlaceKind }
export interface SearchableStation { id?:number; name:string; lat:number; lon:number; lines:readonly { name:string }[] }
export interface FoundPlace { name:string; address?:string; lat:number; lng:number; kind?:unknown }
// 찾을 수 있는 행사: 행사 층 응답(map/events.mts DayEvent) 중 이 셈이 읽는 칸만
export interface SearchableEvent { name:string; category:string; venue:string; lat:number; lng:number; i18n?:EventI18n }

const STATION_LIMIT = 8;
const FALLBACK_LINE_COLOR = '#52646a';
// 같은 역으로 보는 거리: 큰 환승역은 출입구까지 수백 m 라 카카오 좌표가 역 자료와 이만큼 떨어질 수 있다(내부 구현값)
const SAME_STATION_METRES = 500;
const METRES_PER_DEGREE = 111320;
const RAD = Math.PI / 180;

const squeezed = (text:string) => text.replace(/\s+/g, '');
// 찾는 말: 끝의 '역'은 뗀다(강남역 → 강남)
export const stationQuery = (query:string) => query.trim().replace(/역$/, '');

// 외국어 화면에서 한글 없이 친 말은 역 이름 번역(Myeong-dong · 明洞)과 우리 이름의 로마자(Hongdaeipgu)로 찾는다(2026-12-18 사용자 「명동역 검색 안되는것도 같이 고쳐줘」).
// 붙임표 · 빈칸 · 점 · 대소문자 · 괄호(Jongno 3(sam)-ga) · & 와 and · 끝의 Station(駅 · 站)은 보지 않는다
const foreignWords = (text:string) => (text.normalize('NFKC').toLowerCase().replace(/\band\b/g, ' ').match(/[\p{L}\p{N}\p{M}]+/gu) ?? []);
const withoutStation = (words:string[]) => { const cut = (words.at(-1) ?? '').replace(/(?:station|[駅站])$/u, ''); return [...words.slice(0, -1), ...(cut ? [cut] : [])]; };
const withoutParens = (name:string) => name.normalize('NFKC').replace(/\([^)]*\)/g, '');
const FOREIGN_MIN_LETTERS = 2;   // 로마자 한 글자는 거의 모든 역에 맞아 찾지 않는다(한자 · 가나는 한 글자부터)
const INSIDE_MIN_LETTERS = 3;   // 이름 가운데 낱말은 로마자 세 글자부터(「CU」 에 World Cup Stadium 이 편의점 앞에 서지 않게)
// 같은 이름 0 · 그 말로 시작 1 · 낱말이 그 말로 시작(로마자) 또는 포함(한자 · 가나) 2 · 아니면 -1. 낱말 가운데는 보지 않는다(「bar」 같은 말에 엉뚱한 역이 장소 앞에 서지 않게)
function foreignRank(name:string, wanted:string, latin:boolean) {
  const words = withoutStation(foreignWords(name)), whole = words.join('');
  if (whole === wanted) return 0;
  if (whole.startsWith(wanted)) return 1;
  const inside = latin ? wanted.length >= INSIDE_MIN_LETTERS && words.some((_, index) => words.slice(index).join('').startsWith(wanted)) : whole.includes(wanted);
  return inside ? 2 : -1;
}
function foreignStations(stations:readonly SearchableStation[], query:string):SearchableStation[] {
  const wanted = withoutStation(foreignWords(query)).join(''), latin = /^[\p{Script=Latin}\p{N}]+$/u.test(wanted);
  if (!wanted || (latin && wanted.length < FOREIGN_MIN_LETTERS)) return [];
  return stations.map(station => {
    const shown = stationName(station.name), ranks = [shown, withoutParens(shown), romanizeKorean(station.name)].map(name => foreignRank(name, wanted, latin)).filter(rank => rank >= 0);
    return {station, shown, rank: ranks.length ? Math.min(...ranks) : -1};
  }).filter(({rank}) => rank >= 0)
    .sort((one, other) => one.rank - other.rank || one.shown.length - other.shown.length).map(({station}) => station);
}

// 옛 역 검색과 같은 차례: 이름이 같은 역 → 그 말로 시작 → 그 말을 포함, 그 안에서는 이름이 짧은 순(서울 → 서울역 먼저, 서울대입구 나중)
function koreanStations(stations:readonly SearchableStation[], query:string):SearchableStation[] {
  const wanted = stationQuery(query);
  if (!wanted) return [];
  const rank = (station:SearchableStation) => { if (station.name === wanted) return 0; return station.name.startsWith(wanted) ? 1 : 2; };
  return stations.filter(station => station.name.includes(wanted))
    .sort((one, other) => rank(one) - rank(other) || one.name.length - other.name.length);
}
export function findStations(stations:readonly SearchableStation[], query:string, colors:Record<string, string>):PlaceHit[] {
  const found = lang() === 'ko' || hasHangul(query) ? koreanStations(stations, query) : foreignStations(stations, query);
  return found.slice(0, STATION_LIMIT)
    .map(station => ({name: station.name, lat: station.lat, lng: station.lon, lines: station.lines.map(line => ({name: line.name, color: colors[line.name] || FALLBACK_LINE_COLOR})), ...(station.id === undefined ? {} : {stationId: station.id})}));
}

// 오늘 문화행사 찾기: 이름 · 장소 · 분류에 그 말이 든 행사(띄어쓰기 · 영문 대소문자는 보지 않는다). 장소 검색처럼 두 글자부터 —
// 차례는 이름이 그 말로 시작 → 이름에 포함 → 장소 → 분류, 그 안에서는 받은 차례 그대로. 좌표 · 이름 없는 행사는 뺀다
const EVENT_LIMIT = 5;
const EVENT_MIN_QUERY = 2;
export function findEvents(events:readonly SearchableEvent[], query:string):PlaceHit[] {
  const wanted = squeezed(query).toLowerCase();
  if (Array.from(wanted).length < EVENT_MIN_QUERY) return [];
  const has = (text:string) => squeezed(text).toLowerCase().includes(wanted);
  // 화면 언어의 번역이 있으면 그 글로도 찾는다(한국어 원문으로도 그대로 찾힌다)
  const wordsOf = (event:SearchableEvent) => eventWords({ name: event.name, venue: event.venue, fee: '' }, event.i18n);
  const rank = (event:SearchableEvent) => {
    const words = wordsOf(event);
    if ([event.name, words.name].some(name => squeezed(name).toLowerCase().startsWith(wanted))) return 0;
    if (has(event.name) || has(words.name)) return 1;
    if (has(event.venue) || has(words.venue)) return 2;
    return has(event.category) ? 3 : -1;
  };
  return events.map((event, i) => ({ event, i, rank: rank(event) }))
    .filter(({ event, rank: order }) => order >= 0 && Number.isFinite(event.lat) && Number.isFinite(event.lng) && !!event.name.trim())
    .sort((one, other) => one.rank - other.rank || one.i - other.i).slice(0, EVENT_LIMIT)
    .map(({ event, i }) => { const words = wordsOf(event); return { name: words.name, lat: event.lat, lng: event.lng, event: { i, kind: event.category.trim(), venue: words.venue } }; });
}

export function metresBetween(one:{ lat:number; lng:number }, other:{ lat:number; lng:number }) {
  const shrink = Math.cos((one.lat + other.lat) / 2 * RAD);
  return Math.hypot((one.lng - other.lng) * METRES_PER_DEGREE * shrink, (one.lat - other.lat) * METRES_PER_DEGREE);
}

// 그 역의 노선이거나, 역 자료에 없는 철도 이름인가(「강남역 어선」 같은 가게 이름은 아니다)
const RAILWAY_NAMES = new Set(['공항철도', 'KTX', 'SRT', 'ITX', 'ITX-새마을', 'ITX-마음', 'ITX-청춘', 'GTX-A', '경부선', '경의선', '분당선', '수인선', '중앙선']);
function isLineName(word:string, station:PlaceHit) {
  return RAILWAY_NAMES.has(word.toUpperCase()) || !!station.lines?.some(line => line.name === word);
}

// 카카오 결과가 이 역 자체인가: 이름이 역 이름으로 시작하고 뒤에 노선 이름만 남으며(「강남역 2호선」 · 「서울역 KTX」) 가깝다.
// 뒤에 다른 말이 있으면(「강남역 스타벅스」) 역 근처의 다른 곳이라 남긴다
function isStationItself(place:FoundPlace, station:PlaceHit) {
  if (!place.name.startsWith(station.name)) return false;
  const rest = place.name.slice(station.name.length).replace(/^역/, '').trim();
  if (rest && !rest.split(/\s+/).every(word => isLineName(word, station))) return false;
  return metresBetween(place, station) <= SAME_STATION_METRES;
}

// 한 목록: 역 먼저, 그다음 오늘 문화행사(eventHits — findEvents), 그 뒤에 역과 겹치지 않는 장소.
// query 를 주면 장소 중 이름에 그 말이 든 곳을 앞으로(나머지 차례는 받은 그대로), here 를 주면 행사 · 장소마다 거기서의 거리(metres)를 단다
const kindOf = (kind:unknown):{ kind?:PlaceKind } => kind === 'place' || kind === 'address' ? {kind} : {};
export function mergeHits(stationHits:readonly PlaceHit[], places:readonly FoundPlace[], {query = '', here = null, eventHits = []}:{ query?:string; here?:{ lat:number; lng:number } | null; eventHits?:readonly PlaceHit[] } = {}):PlaceHit[] {
  const wanted = squeezed(query), named = (place:FoundPlace) => wanted && squeezed(place.name).includes(wanted) ? 0 : 1;
  const away = (spot:{ lat:number; lng:number }) => here ? {metres: metresBetween(here, spot)} : {};
  const others = places.filter(place => !stationHits.some(station => isStationItself(place, station))).sort((one, other) => named(one) - named(other));
  return [...stationHits, ...eventHits.map(hit => ({...hit, ...away(hit)})), ...others.map(({name, address, lat, lng, kind}) => ({name, lat, lng, ...(address ? {address} : {}), ...kindOf(kind), ...away({lat, lng})}))];
}

// 거리 글자: 1 km 안은 10 m 단위, 그 밖은 km 한 자리
export function distanceText(metres:number) {
  const rounded = Math.round(metres / 10) * 10;
  return rounded < 1000 ? `${rounded}m` : `${(metres / 1000).toFixed(1)}km`;
}

// 출발과 도착을 같은 곳으로 보는 거리(내부 구현값)
const SAME_SPOT_METRES = 30;
export const sameSpot = (one:{ lat:number; lng:number }, other:{ lat:number; lng:number }) => metresBetween(one, other) <= SAME_SPOT_METRES;

// 노선 색 위 글자 색: 대비 4.5 를 넘는 흰 글자, 안 되면 어두운 글자(수인분당, 에버라인…). 둘 다 못 넘는 중간 밝기(7호선)만 검정(#141414 ≈ L .007)
export const inkOn = (hex:string) => { const value = parseInt(String(hex).slice(1), 16); if (Number.isNaN(value)) return '#fff';
  const [red, green, blue] = [value >> 16, value >> 8 & 255, value & 255].map(channel => { const unit = channel / 255; return unit <= .03928 ? unit / 12.92 : ((unit + .055) / 1.055) ** 2.4; }) as [number, number, number];
  const light = .2126 * red + .7152 * green + .0722 * blue;
  if (1.05 / (light + .05) >= 4.5) return '#fff';
  return (light + .05) / .057 >= 4.5 ? '#141414' : '#000'; };

// 위치 공유에 싣는 출발 이름: 키워드 장소(kind place)로 고른 출발만 그 이름(100자까지 — 넘으면 서버가 400 이라 싣지 않는다 · server/services/ride_share.py _from_name)
export const SHARED_FROM_MAX = 100;
export function sharedFromName(name:string, from:{ kind?:PlaceKind } | null | undefined):string | null {
  const text = name.trim();
  return from?.kind === 'place' && text && text.length <= SHARED_FROM_MAX ? text : null;
}

// 경로의 끝으로 쓸 이름: 역은 '역'을 붙인다(역 시트에서 고를 때와 같다)
export const endName = (hit:PlaceHit) => hit.lines && !/역$/.test(hit.name) ? `${hit.name}역` : hit.name;

// 'HH:MM' → 가까운 5분. 발권 시각 바퀴가 5분 단위다(23:58 → 00:00)
const clockText = (total:number) => `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
export function nearestFive(time:string) {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return clockText(Math.round((hours * 60 + minutes) / 5) * 5);
}
// 승차권 등록 시각: 가까운 5분. 오늘 경로인데 그 시각이 이미 지났으면 지금 기준 다음 5분으로 올린다 — 지난 시각은 다음 탈 날(내일)로 찾게 되어 길이 달라진다.
// 같은 분도 지난 것으로 본다(nextRideDay 와 같은 기준). 내일로 고른 경로는 시계만 봐서는 지난 것이 아니니 올리지 않는다
export function ticketTime(leaveBy:string, now:Date, tomorrow:boolean) {
  const nearest = nearestFive(leaveBy);
  if (tomorrow) return nearest;
  const [hours = 0, minutes = 0] = leaveBy.split(':').map(Number);
  const rounded = Math.round((hours * 60 + minutes) / 5) * 5, nowTotal = now.getHours() * 60 + now.getMinutes();
  return rounded <= nowTotal ? clockText(Math.floor(nowTotal / 5) * 5 + 5) : nearest;
}

// 출발 · 도착 맞바꾸기. start 는 지금 출발 좌표(내 위치면 그 순간의 좌표) — 내 위치가 출발로 돌아오면 좌표를 들고 있지 않고 다시 지금 위치를 쓴다
interface SpotEnd { lat:number; lng:number }
export function swappedEnds<End extends SpotEnd>(names:{ from:string; to:string }, picked:{ from:End | null; to:End | null }, start:SpotEnd | null, hereName:string) {
  return {
    names: {from: names.to, to: names.from},
    picked: {from: names.to === hereName ? null : picked.to, to: start ? {...start, name: names.from} : null},
  };
}
