// 장소 이력: 「어디로 갈까요?」에서 실제로 고른 장소를 이 기기에만 최근 다섯 곳까지 남긴다(서버로 보내지 않는다 · 2026-12-17 사용자 「기존에 검색햇던 이력을 놔두게」).
// 치다 만 글자 · 오늘 문화행사(끝나면 없는 곳) · 지도에서 찍은 자리는 남기지 않는다. 로그아웃 · 탈퇴 · 로그인 만료면 길찾기와 같이 비운다(lib/journey-ui.mts reset).
import { sameSpot, type PlaceHit } from './place-search.mts';

export const PLACE_HISTORY_KEY = 'subway-place-history';
export const PLACE_HISTORY_LIMIT = 5;
export interface HistoryStore { getItem(key:string):string | null; setItem(key:string, value:string):void; removeItem(key:string):void }

// 저장된 한 줄을 믿을 수 있는 칸만 골라 되살린다(옛 모양 · 깨진 값은 버린다)
function readHit(value:unknown):PlaceHit | null {
  if (typeof value !== 'object' || value === null) return null;
  const { name, address, lat, lng, lines, stationId, kind } = value as Record<string, unknown>;
  if (typeof name !== 'string' || !name || typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const known = Array.isArray(lines) ? lines.filter((line):line is { name:string; color:string } => typeof line?.name === 'string' && typeof line?.color === 'string').map(line => ({name: line.name, color: line.color})) : [];
  return {name, lat, lng, ...(typeof address === 'string' ? {address} : {}), ...(known.length ? {lines: known} : {}), ...(typeof stationId === 'number' ? {stationId} : {}), ...(kind === 'place' || kind === 'address' ? {kind} : {})};
}
// 같은 곳: 이름이 같고 자리도 같다(이름만 같은 다른 지점 · 한 건물의 다른 가게는 따로 남긴다)
const samePlace = (one:PlaceHit, other:PlaceHit) => one.name === other.name && sameSpot(one, other);

// 고른 장소를 맨 앞에: 같은 곳은 한 번만, 넘치면 오래된 것부터 뺀다
export function withPlace(list:readonly PlaceHit[], hit:PlaceHit):PlaceHit[] {
  const clean = hit.event ? null : readHit(hit);
  return clean ? [clean, ...list.filter(each => !samePlace(each, clean))].slice(0, PLACE_HISTORY_LIMIT) : [...list];
}

// 적어 둔 것: 장소 목록과 주인(회원 번호 · 로그인 안 하고 고른 것이면 null)
function readSaved(text:string | null):{ owner:number | null; list:PlaceHit[] } {
  try {
    const saved = JSON.parse(text ?? 'null') as { owner?:unknown; places?:unknown } | null;
    if (Array.isArray(saved?.places)) return {owner: typeof saved.owner === 'number' ? saved.owner : null, list: saved.places.map(readHit).filter(hit => hit !== null).slice(0, PLACE_HISTORY_LIMIT)};
  } catch { /* 깨진 값은 없는 것과 같다 */ }
  return {owner: null, list: []};
}

// 주인이 적힌 목록은 그 회원이 로그인해 있다고 확인된 동안만 보인다. 닫아 둔 사이 로그인이 끝났거나 다른 회원이면 지운다(같은 기기의 다음 사람에게 남기지 않게)
export function createPlaceHistory(store:HistoryStore | null) {
  let list:PlaceHit[] = [], owner:number | null = null;
  let member:number | null | undefined;   // undefined: 아직 확인 전
  // 다른 탭이 지우거나 고쳤을 수 있어 쓰기 전에 다시 읽는다
  function read() {
    if (!store) return;
    try { ({owner, list} = readSaved(store.getItem(PLACE_HISTORY_KEY))); } catch { /* 막힌 저장소면 이번 화면 것만 */ }
  }
  function write() { try { store?.setItem(PLACE_HISTORY_KEY, JSON.stringify({owner, places: list})); } catch { /* 못 적으면 이번 화면에서만 */ } }
  function clear() {
    list = []; owner = null;
    try { store?.removeItem(PLACE_HISTORY_KEY); } catch { /* 못 지워도 이번 화면은 비운다 */ }
  }
  read();
  return {
    list: ():readonly PlaceHit[] => owner === null || owner === member ? list : [],
    add(hit:PlaceHit) {
      read();
      if (member !== undefined) { if (owner !== null && owner !== member) list = []; owner = member; }
      list = withPlace(list, hit);
      write();
    },
    // 지금 로그인한 회원(없으면 null)을 확인했다. 로그인 전에 고른 것은 이어받는다
    setMember(id:number | null) {
      member = id; read();
      if (owner !== null && owner !== id) clear();
      else if (owner !== id && list.length) { owner = id; write(); }
    },
    reload: read,
    clear,
  };
}
export type PlaceHistory = ReturnType<typeof createPlaceHistory>;
