// 위치 공유 받는 쪽(링크 /share/<번호> · 옛 /s/<번호> → share.html 전용 페이지(share_page) · ui/ride_watch)의 셈: 주소에서 번호 읽기 · 서버 답 확인 · 타고 가기 카드 그릴 거리.
// 카드 · 정보 화면(역 목록)은 타고 가기와 같은 것(components/ride_card drawRideCard)을 쓰고, 여기서는 친구 쪽 글로 RideCardView 를 짓는다(2026-12-04 사용자 「타고 가는 화면처럼」).
// 계약 정본: server/routes/ride_share.py · server/services/ride_share.py share_view(좌표 없음 — D1 · 도착 시각 arrivesAt 은 타는 중이면 지금 구간 내릴 역, 아니면 목적지 계획 시각 — 2026-12-17)
import { lineName, stationName, tr, trPieces } from '../i18n/index.mts';
import { busLabel, placeLabel, spotWords } from './place-name.mts';
import { rideList, type RideCardView, type RideListRow, type RideListView, type RideSaid, type RideTrainLeg, type RideWhere } from './ride-along.mts';

// 서버 답 — 따라가는 중(status walk · wait · ride) / 도착(30분까지) / 끝(끈 · 바꿔 낀 · 만료 · 없는 번호 · 기능 꺼짐 모두 같은 답)
// transfer: 지금(곧) 탈 것에서 내린 뒤 또 탈 것 · board: 걷는 중 다음 탈 곳(station = 탈 역 · 정류장 이름) — 모양이 같다
// color: 그 버스 노선 색(#rrggbb — 보낸 쪽 길찾기 색 · 2026-12-13 syung-be 계약) · 지하철 · 모르면 null(노선 이름으로 칠한다) — legs · 맨 위도 같다
export interface ShareTransfer { station:string; line:string | null; vehicle:'subway' | 'bus' | null; color:string | null }
// board.stations: 다음 탈 구간의 역 이름(탄 역 → 내릴 역, 양 끝 포함 — 최상위 stations 와 같은 규칙: 버스 · 이름을 모르면 null · 옛 서버는 칸이 없어 null 로 · 계약 2026-12-07 syung-be 4b63c08)
export interface ShareBoard extends ShareTransfer { stations:string[] | null }
// legs: 출발 → 도착 경로 전체의 탈 구간(걷기 빼고 차례대로 — 계약 2026-12-08 syung-be p25k · server/services/ride_share.py _legs).
//  from · to = 탈 역 · 내릴 역(정류장) 이름 · stations = 그 구간의 역 · 정류장 이름(양 끝 포함 · 모르면 null — 버스는 보낸 쪽이 실었을 때만 · 2026-12-13 · 한국어 그대로) · status = done 지나옴 · now 지금 기다리는 · 타는 구간 · later 아직
//  도착 답은 모두 done(서버를 다시 켰으면 []). 옛 서버는 칸이 없다 — 없거나 [] 면 null 로 받아 지금까지처럼(board · transfer) 그린다
export interface ShareLeg { line:string | null; vehicle:'subway' | 'bus' | null; color:string | null; from:string; to:string; stations:string[] | null; status:'done' | 'now' | 'later' }
export interface ShareTracking {
  ok:true; status:'walk' | 'wait' | 'ride'; name:string; to:string; vehicle:'subway' | 'bus' | null
  line:string | null; color:string | null; train:string | null; now:string | null; next:string | null
  stopsLeft:number | null; transfer:ShareTransfer | null; arrivesAt:number | null; live:boolean
  // stations: 지금 구간(기다리기 · 타는 중)의 역 · 정류장 이름, 탄 곳 → 내릴 곳(양 끝 포함) — 걷기 · 이름을 모르면 null(버스는 보낸 쪽이 실었을 때만)
  //  이번 역 자리 = stations.length - 1 - stopsLeft(타는 중) · 기다리는 중 0(계약 2026-12-04 syung-be c3633b5)
  stations:string[] | null; board:ShareBoard | null
  // from: 출발 지점 이름(보낸 사람이 검색한 장소를 출발로 골랐을 때만 — 주소 · 내 위치 · 지도 찍기는 null · 2026-12-05 사용자 · syung-be 가 응답에 추가 중)
  from:string | null
  legs:ShareLeg[] | null
}
export interface ShareArrived { ok:true; status:'arrived'; name:string; arrivedAt:number | null; legs:ShareLeg[] | null }
export interface ShareEnded { ok:true; status:'ended' }
export type ShareReply = ShareTracking | ShareArrived | ShareEnded;

// 받는 화면 페이지(share.html · share_page)의 주소: /share/<번호>(새) · /s/<번호>(옛 링크 — 이미 보낸 것도 계속 열린다)
// 번호는 서버 secrets.token_urlsafe(16) = 22자(Caddyfile.example @share_page · index.html 의 옛 #share= 넘기기와 같은 모양)
const SHARE_PATH = /^\/(share|s)\/([^/]*)\/?$/, SHARE_ID = /^[A-Za-z0-9_-]{22}$/;
export const sharePagePath = (id:string) => `/share/${id}`;
// 주소에서 번호와 주소 칸에 둘 새 주소를 읽는다. id: 22자 번호 · 모양이 틀리면(잘린 링크) null — 끝난 화면 그대로(2026-12-08 사용자 d2 A)
//  path: 주소 칸을 바꿀 새 주소(/s/<번호> · /share/<번호>/ → /share/<번호>) · 바꿀 것이 없거나 번호가 틀리면 null
export function shareIdFromPath(pathname:string):{ id:string | null; path:string | null } {
  const match = SHARE_PATH.exec(pathname), raw = match?.[2] ?? '';
  const id = SHARE_ID.test(raw) ? raw : null;
  return { id, path: id && pathname !== sharePagePath(id) ? sharePagePath(id) : null };
}

// 받는 사람 묻기 간격 — 서버 위치 피드가 15~25초마다 바뀐다(AGENTS.md 함정 · 계약 「20초마다」)
export const SHARE_POLL_MS = 20_000;
// 도착 · 끝이면 더 묻지 않는다(계약)
export function shareSettled(reply:ShareReply):boolean {
  return reply.status === 'arrived' || reply.status === 'ended';
}

// 시각(unix 초) → 「18:42」 — 길찾기 시트와 같은 24시간 글
export function shareClock(seconds:number | null):string | null {
  if (seconds === null || !Number.isFinite(seconds)) return null;
  const at = new Date(seconds * 1000), pad = (value:number) => String(value).padStart(2, '0');
  return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

// 서버 답 모양 확인(바깥 입력) — 모르는 status 는 null(화면은 「잠시 정보 없음」으로 두고 계속 묻는다)
export function readShareReply(body:unknown):ShareReply | null {
  if (!body || typeof body !== 'object') return null;
  const row = body as Record<string, unknown>;
  const text = (value:unknown) => typeof value === 'string' ? value : null;
  const count = (value:unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;
  if (row['status'] === 'ended') return { ok: true, status: 'ended' };
  const vehicleOf = (value:unknown) => value === 'subway' || value === 'bus' ? value : null;
  const colorOf = (value:unknown) => typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null;
  const stationsOf = (list:unknown) => Array.isArray(list) && list.length >= 2 && list.every(name => typeof name === 'string') ? list as string[] : null;
  // 경로 전체 — 한 구간이라도 모양이 틀리면 통째로 버리고 지금까지처럼 그린다(빠진 구간을 모른 채 이어 그리지 않게)
  const legOf = (value:unknown):ShareLeg | null => {
    if (!value || typeof value !== 'object') return null;
    const leg = value as Record<string, unknown>, from = text(leg['from']), to = text(leg['to']), status = leg['status'];
    if (!from || !to || (status !== 'done' && status !== 'now' && status !== 'later')) return null;
    return { line: text(leg['line']), vehicle: vehicleOf(leg['vehicle']), color: colorOf(leg['color']), from, to, stations: stationsOf(leg['stations']), status };
  };
  const legsOf = (list:unknown):ShareLeg[] | null => {
    if (!Array.isArray(list) || !list.length) return null;
    const legs = list.map(legOf);
    return legs.every((leg):leg is ShareLeg => !!leg) ? legs : null;
  };
  if (row['status'] === 'arrived') return { ok: true, status: 'arrived', name: text(row['name']) ?? '', arrivedAt: count(row['arrivedAt']), legs: legsOf(row['legs']) };
  const status = row['status'];
  if (status !== 'walk' && status !== 'wait' && status !== 'ride') return null;
  const placeOf = (value:unknown):ShareTransfer | null => {
    if (!value || typeof value !== 'object') return null;
    const place = value as Record<string, unknown>, station = text(place['station']);
    return station ? { station, line: text(place['line']), vehicle: vehicleOf(place['vehicle']), color: colorOf(place['color']) } : null;
  };
  const boardOf = (value:unknown):ShareBoard | null => {
    const place = placeOf(value);
    return place ? { ...place, stations: stationsOf((value as Record<string, unknown>)['stations']) } : null;
  };
  const stations = stationsOf(row['stations']);
  return {
    ok: true, status, name: text(row['name']) ?? '', to: text(row['to']) ?? '', vehicle: vehicleOf(row['vehicle']),
    line: text(row['line']), color: colorOf(row['color']), train: text(row['train']), now: text(row['now']), next: text(row['next']),
    stopsLeft: count(row['stopsLeft']), arrivesAt: count(row['arrivesAt']), live: row['live'] === true,
    transfer: placeOf(row['transfer']), board: boardOf(row['board']), stations, from: text(row['from']) || null,
    legs: legsOf(row['legs']),
  };
}

// ---- 카드
// 「…로 / …으로」(lib/ride-along toward 와 같은 규칙 — 그쪽은 내보내지 않는다)
function toward(word:string):string {
  const code = (word.codePointAt(word.length - 1) ?? 0) - 0xAC00;
  if (code < 0 || code > 11171) return '로';
  const final = code % 28;
  return final === 0 || final === 8 ? '로' : '으로';
}
const busName = (line:string) => tr('{line}번', { line: busLabel(line) });
// 노선 칸은 색 열쇠(LINE_COLORS)라 한국어로 두고 보일 때만 외국어 이름(lineName)으로
const vehicleName = (line:string, vehicle:'subway' | 'bus' | null) => vehicle === 'bus' ? busName(line) : lineName(line);

// 서버 답의 이름을 화면 언어로(계약 「앱 · 웹 → 서버」 — 위치 공유 응답은 한국어 그대로, 받는 쪽이 이름 JSON 으로 바꾼다 · 2026-12-09 사용자 「공유 화면 언어 패치 안 됨」).
// 지하철 역 이름은 stationName · 목적지 · 출발 · 버스 정류장(이름 · 정류장 목록 stations)은 이름표에 없으면 로마자, 노선은 색 열쇠라 그대로(vehicleName 이 보일 때 바꾼다).
// 한 번에 모두 바꿔 역 목록 · 이번 역 · 다음 역이 같은 이름끼리 맞춰진다(shareWhere · rideList 가 이름으로 자리를 찾는다). 한국어면 그대로
export function shareNames(reply:ShareReply):ShareReply {
  if (reply.status === 'ended') return reply;
  const named = (name:string, vehicle:'subway' | 'bus' | null) => vehicle === 'bus' ? placeLabel(name) : stationName(name);
  const listed = (names:string[] | null, vehicle:'subway' | 'bus' | null) => names && names.map(name => named(name, vehicle));
  const legs = reply.legs && reply.legs.map(leg => ({ ...leg, from: named(leg.from, leg.vehicle), to: named(leg.to, leg.vehicle), stations: listed(leg.stations, leg.vehicle) }));
  if (reply.status === 'arrived') return { ...reply, legs };
  const place = (spot:ShareTransfer | null) => spot && { ...spot, station: named(spot.station, spot.vehicle) };
  const board = reply.board && { ...reply.board, station: named(reply.board.station, reply.board.vehicle), stations: listed(reply.board.stations, reply.board.vehicle) };
  return {
    ...reply, to: spotWords(reply.to, null, true).main, from: reply.from && spotWords(reply.from, null, true).main,
    now: reply.now && named(reply.now, reply.vehicle), next: reply.next && named(reply.next, reply.vehicle),
    stations: listed(reply.stations, reply.vehicle), transfer: place(reply.transfer), board, legs,
  };
}
// 탈 곳 이름: 지하철 「강남역」(이미 「…역」이면 그대로) · 버스 「강남역 정류장」
const placeName = (station:string, vehicle:'subway' | 'bus' | null) => vehicle === 'bus' ? tr('{station} 정류장', { station }) : station.endsWith('역') && stationName(station) === station ? station : tr('{station}역', { station: stationName(station) });
// 「민지님」 — 이름이 비었으면 「친구」
const who = (name:string) => name ? tr('{name}님', { name }) : tr('친구');

// 카드 그릴 때 필요한 값: 캐릭터 그림 · 노선 색(본체 colors — 모르는 노선 · 버스는 PATH)
export interface ShareCardInput { image:string; flip:boolean; colorOf:(line:string) => string | undefined }

// 슝 앱 스토어 주소 — 출시 뒤 채움(2026-12-05 사용자 「스토어 링크 나오기 전에 개발은 끝내자」 · issues/20261205-syung-위치-공유-끝난-화면-슝-앱-받기-단추.md).
// 빈 값인 쪽 단추는 그리지 않는다 — 짐작한 주소를 넣지 않는다
export const SYUNG_APP_STORE:Readonly<{ ios:string; android:string }> = Object.freeze({ ios: '', android: '' });
export type ShareDevice = 'ios' | 'android' | 'desktop';
// store: 배지에 그릴 스토어(끝난 화면 share_ended — 로고 · 스토어 이름) · label: 단추 글(화면 읽기 프로그램도 이 글을 읽는다)
export interface ShareStoreLink { store:'ios' | 'android'; label:string; href:string }
// 받는 사람 기기: iPhone · iPad(iPadOS 는 맥처럼 「Macintosh」 라고 대니 터치 지점으로 가른다) / Android / 그 밖은 컴퓨터
export function shareDevice(userAgent:string, touchPoints = 0):ShareDevice {
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return 'ios';
  if (/Android/.test(userAgent)) return 'android';
  return 'desktop';
}
// 기기에 맞는 스토어 단추: iPhone = App Store · Android = Play 스토어 · 컴퓨터 = 둘 다(이름으로 가른다)
export function shareStoreLinks(device:ShareDevice, store:{ ios:string; android:string } = SYUNG_APP_STORE):ShareStoreLink[] {
  const ios:ShareStoreLink | null = store.ios ? { store: 'ios', label: device === 'desktop' ? tr('App Store에서 받기') : tr('슝 앱 받기'), href: store.ios } : null;
  const android:ShareStoreLink | null = store.android ? { store: 'android', label: device === 'desktop' ? tr('Google Play에서 받기') : tr('슝 앱 받기'), href: store.android } : null;
  if (device === 'ios') return ios ? [ios] : [];
  if (device === 'android') return android ? [android] : [];
  return [ios, android].filter((link):link is ShareStoreLink => !!link);
}

// ---- 끝난 화면(components/share_ended.tsx) — 끝남(끈 · 바꿔 낀 · 만료 · 없는 번호)이면 타고 가기 틀을 안 그리고 이 화면 하나만(2026-12-05 사용자 · 색연필 노트 시안 b)
// 글은 지어내지 않고 있는 문구만 쓴다(2026-12-05 사용자): 안내 두 줄 = 지금까지의 끝난 카드 글 · 소개(점선 아래) = 소개 사이트(novum-web syung/index.html)의
// 첫 화면 한 줄 · 기능 셋(열차 위치 · 길찾기 · 승차권)의 제목과 설명 첫 문장 그대로 — 짧고 가볍게(사용자 「너무 소개페이지를 다 보여준거아냐?!」 · 긴 판은 plans/artifacts 에 보관)
// 앱이 없을 때 = 소개 사이트 「앱 출시 예정 · 지금은 웹에서 쓸 수 있어요」 · 「웹에서 열기」
// image · flip: 캐릭터(ride-along characterOf) · stores: shareStoreLinks(비면 단추 없음 · soon 줄이 대신 나온다) · web: 지도 주소(받는 화면과 같은 곳의 맨 위)
export type ShareFeatureIcon = 'train' | 'route' | 'ticket';
export interface ShareFeature { icon:ShareFeatureIcon; title:string; body:string }
export interface ShareEndedView {
  title:string; sub:string; image:string; flip:boolean
  intro:{ tag:string; head:string; features:ShareFeature[] }
  stores:ShareStoreLink[]; soon:string | null; web:{ label:string; href:string }
}
export function shareEndedView(input:{ image:string; flip:boolean; stores:ShareStoreLink[] }):ShareEndedView {
  return {
    title: tr('위치 공유가 끝났어요'), sub: tr('도착했거나 공유를 껐거나 링크 시간이 지났어요'), image: input.image, flip: input.flip,
    intro: {
      tag: tr('어디쯤이슝?'), head: tr('지금 열차가 어디쯤인지, 지도에서 보세요'),
      features: [
        { icon: 'train', title: tr('열차가 지금 어디쯤인지 보여요'), body: tr('열차가 실제 선로를 따라 움직여요.') },
        { icon: 'route', title: tr('어디로 갈지만 정하세요'), body: tr('지하철 · 버스 · 걷기를 이어 가장 빠른 길부터 보여 줘요.') },
        { icon: 'ticket', title: tr('승차권 — 자주 타는 길을, 타는 시각에 맞춰'), body: tr('출퇴근길처럼 늘 같은 시각에 타는 길을 승차권 한 장으로 저장해 두세요.') },
      ],
    },
    stores: input.stores, soon: input.stores.length ? null : tr('앱 출시 예정 · 지금은 웹에서 쓸 수 있어요'),
    web: { label: tr('웹에서 열기'), href: '/' },
  };
}
// 출발 · 도착 줄과 노선을 모르는 줄의 색(걷기 — 노선 색이 아니다)
const PATH = '#888';

// 지금 지하철 구간의 내릴 역 이름: 역 목록의 끝 · 갈아탈 역(transfer.station) · 한 정거장 남았을 때의 다음 역 — 모르면 null
function alightOf(reply:ShareTracking):string | null {
  const last = reply.stations?.at(-1);
  if (last) return last;
  if (reply.transfer) return reply.transfer.station;
  if (reply.status === 'ride' && reply.stopsLeft === 1) return reply.next;
  return null;
}

// 서버 역 목록에서 이번 역 · 다음 역(타는 중 = 끝에서 stopsLeft 앞 · 기다리는 중 = 탄 역). 목록이 없으면 서버의 now · next 그대로
export function shareWhere(reply:ShareTracking):RideWhere | null {
  const list = reply.stations, left = reply.stopsLeft;
  if (list && reply.status === 'wait') return { now: list[0]!, next: null };
  if (list && left !== null && left >= 0 && left < list.length) {
    const spot = list.length - 1 - left;
    return { now: list[spot]!, next: list[spot + 1] ?? null };
  }
  return reply.now ? { now: reply.now, next: reply.next } : null;
}

// 받는 화면의 역 목록(2026-12-04 23:55 사용자 — 지도 없이 이 목록만): 세로로 「출발 → 탈 역 … 내릴 역 → 도착」.
// 걷기는 점선(갈아타기 줄과 같은 gap) · 지금 구간은 타고 가기 rideList 그대로(서버 역 목록 · 없으면 이번 · 다음 · 내릴 역) · 갈아탈 것이 있으면 점선 뒤 「<노선> 갈아타기」 한 줄.
// 지나온 구간은 서버가 주지 않아 적지 않는다. 새싹이 칸(at · me): 걷는 중 = 출발 줄(walking — 새싹이는 바로 아래 걷기 점선 줄에 「<탈 곳>까지 걷는 중」 배지와 · 2026-12-07 사용자 「먹골까지 걷는중인데 왜 먹골에 표시」)
//  · 기다리는 중 = 탈 역 · 타는 중 = 이번 역 · 도착 = 도착 칸 · 끝남 · 받는 중 = 없음(-1)
function shareList(reply:ShareReply | null, input:ShareCardInput):RideListView {
  const tracking = reply && reply.status !== 'arrived' && reply.status !== 'ended' ? reply : null;
  // 줄 색: 서버가 준 색(버스 — 보낸 쪽 길찾기 색) → 노선 이름 색(지하철) → 모르면 걷기 색
  const colorOf = (line:string | null, color:string | null = null) => color || (line && input.colorOf(line)) || PATH;
  const walkTo = tracking?.status === 'walk' ? tracking.board ? placeName(tracking.board.station, tracking.board.vehicle) : tracking.to : null;
  const from = tracking?.from ?? null;
  const start:RideListRow = { kind: 'stop', name: from ?? tr('출발'), color: PATH, edge: 'first', off: false };
  // 출발 이름을 알면 「출발」 표(걷는 중 「강남역까지 걷는 중」은 아래 걷기 점선 줄 배지 — note)
  if (from) start.tag = tr('출발');
  const rows:RideListRow[] = [start, { kind: 'gap' }];
  let at = -1, note:string | undefined;
  if (walkTo) { at = 0; note = tr('{place}까지 걷는 중', { place: walkTo }); }
  const transferRows = (transfer:ShareTransfer | null) => {
    if (!transfer?.line) return;
    rows.push({ kind: 'gap' }, { kind: 'leg', text: tr('{line} 갈아타기', { line: vehicleName(transfer.line, transfer.vehicle) }), color: colorOf(transfer.line, transfer.color) });
  };
  // 한 구간의 역 · 정류장 줄(탄 곳 → 내릴 곳): 지나온 구간(done)은 내린 표 없이 · 마지막으로 내리는 구간(final)이면 「여기서 내려요」
  const stopRows = (names:readonly string[], color:string, done:boolean, final:boolean) => names.forEach((name, spot) => {
    const end = spot === names.length - 1, off = end && !done;
    const row:RideListRow = { kind: 'stop', name, color, edge: spot === 0 ? 'first' : end ? 'last' : null, off };
    if (off && final) row.tag = tr('여기서 내려요');
    rows.push(row);
  });
  // 지금 구간(기다리는 · 타는 중): 타고 가기 rideList 그대로 — 이번 역 자리(at) · 지나온 역. last: 이 구간이 마지막으로 내리는 곳인가
  function currentRows(now:ShareTracking, last:boolean) {
    const where = shareWhere(now), line = now.line ?? '', color = colorOf(line, now.color);
    const leg:RideTrainLeg = { type: 'ride', line: lineName(line), from: now.stations?.[0] ?? where?.now ?? '', to: alightOf(now) ?? now.next ?? where?.now ?? '', departs: '', arrives: '', direction: null, stops: now.stopsLeft ?? 0, wait: 0, stations: [] };
    const part = where ? rideList([leg], 0, where, () => now.stations, () => color) : null;
    if (part) {
      at = rows.length + part.at;
      if (now.status === 'wait') note = tr('여기서 기다려요');
      // 마지막 구간이면 내릴 역이 마지막으로 내리는 곳(뒤에 도착 줄이 붙어 기본 표는 「여기서 갈아타요」가 된다)
      const end = part.rows.at(-1);
      if (last && end?.kind === 'stop' && end.off) end.tag = tr('여기서 내려요');
      rows.push(...part.rows);
    } else if (now.stations) {
      // 이번 자리를 모르는 구간(버스 타는 중 — 서버가 버스 위치를 몰라 stopsLeft · now 가 null): 정류장만 차례로(새싹이 자리 없이 · 지금처럼)
      stopRows(now.stations, color, false, last);
    } else rows.push({ kind: 'leg', text: now.status === 'wait' ? tr('{line} 기다리는 중', { line: vehicleName(line, now.vehicle) }) : tr('{line} 타는 중', { line: vehicleName(line, now.vehicle) }), color });
  }
  // 경로 전체(legs — 2026-12-08 사용자 「경로 전체를 보내서 다 보여지게」 · 건대입구에서 2호선 갈아탄 뒤 역이 안 보이던 것): 탈 구간을 차례대로, 사이는 점선.
  //  지나온 구간(done)은 역 이름만(내린 표 없이 — 이미 내렸다) · 지금 구간(now)은 위 currentRows · 아직(later)은 역 이름(모르면 「노선 탈 곳 → 내릴 곳」 한 줄).
  //  걷는 중이면 새싹이는 지나온 구간 끝(없으면 출발) 아래 점선 — 거기서 다음 탈 곳까지 걷는다
  const legs = reply && reply.status !== 'ended' ? reply.legs : null;
  if (legs) {
    legs.forEach((leg, order) => {
      const color = colorOf(leg.line, leg.color), final = order === legs.length - 1;
      if (walkTo && leg.status === 'later' && legs[order - 1]?.status !== 'later') at = order ? rows.length - 1 : 0;
      if (order) rows.push({ kind: 'gap' });
      if (leg.status === 'now' && tracking) { currentRows(tracking, final); return; }
      const names = leg.stations;
      if (!names) { rows.push({ kind: 'leg', text: `${vehicleName(leg.line ?? '', leg.vehicle)} ${leg.from} → ${leg.to}`, color }); return; }
      stopRows(names, color, leg.status === 'done', final);
    });
    // 남은 탈 구간이 없는 걷기(마지막으로 내린 뒤 목적지까지)면 새싹이는 마지막 내린 역 아래 점선 — 출발 줄에 두지 않는다(2026-12-10 노원 내려 걷는 중이 출발 쪽에 보임)
    if (walkTo && !legs.some(leg => leg.status === 'later')) at = rows.length - 1;
  } else if (tracking?.status === 'walk' && tracking.board) {
    // 탈 구간 역 모두(board.stations — 2026-12-07 사용자 「걷고있어도 전체 경로는 보여주게」) · 없으면(버스 · 옛 서버) 탈 역 → 갈아탈 역(알면)
    const board = tracking.board, color = colorOf(board.line, board.color), transfer = tracking.transfer, names = board.stations;
    if (names) {
      names.forEach((name, order) => {
        const end = order === names.length - 1;
        const row:RideListRow = { kind: 'stop', name, color, edge: order === 0 ? 'first' : end ? 'last' : null, off: end };
        // 갈아탈 것이 없으면 이 구간의 내릴 역이 마지막으로 내리는 곳(타는 중과 같은 표)
        if (end && !transfer) row.tag = tr('여기서 내려요');
        rows.push(row);
      });
      transferRows(transfer);
    } else {
      rows.push({ kind: 'stop', name: board.station, color, edge: 'first', off: false });
      if (transfer) { rows.push({ kind: 'stop', name: transfer.station, color, edge: 'last', off: true }); transferRows(transfer); }
    }
  } else if (tracking && tracking.status !== 'walk') {
    currentRows(tracking, !tracking.transfer);
    transferRows(tracking.transfer);
  }
  if (rows.at(-1)?.kind !== 'gap') rows.push({ kind: 'gap' });
  // 도착: 따라가는 중이면 목적지 이름 · 도착 답은 이름이 없어 「도착」
  const goal = tracking?.to ?? '';
  if (reply?.status === 'arrived') { at = rows.length; note = tr('슝 도착!'); }
  rows.push({ kind: 'stop', name: goal || tr('도착'), color: PATH, edge: 'last', off: false, ...goal ? { tag: tr('도착') } : {} });
  return { rows, at, ahead: false, ...walkTo ? { walking: true } : {}, ...note ? { note } : {}, ...at >= 0 ? { me: { image: input.image, flip: input.flip } } : {} };
}

// 서버 답 → 타고 가기 카드(RideCardView). reply null = 아직 못 받음(loading) / failed = 받기가 실패해 다시 묻는 중.
// 모든 상태가 같은 틀(정보 화면 = 풍경 + 역 목록 + 새싹이 말풍선 — 지도는 보여 주지 않는다)
export function shareCard(reply:ShareReply | null, input:ShareCardInput, failed = false):RideCardView {
  const base = { image: input.image, flip: input.flip, following: true, detour: false, say: null as string | null, watch: true };
  const info = { list: shareList(reply, input), talk: null };
  if (!reply) return failed ? { ...base, title: tr('잠시 위치를 못 받았어요'), sub: tr('곧 다시 받아요'), info } : { ...base, title: tr('친구 위치를 받는 중이에요'), sub: tr('잠깐만요'), info };
  if (reply.status === 'ended') return { ...base, title: tr('위치 공유가 끝났어요'), sub: tr('도착했거나 공유를 껐거나 링크 시간이 지났어요'), info };
  if (reply.status === 'arrived') {
    const at = shareClock(reply.arrivedAt);
    return { ...base, title: tr('{who} 슝 도착!', { who: who(reply.name) }), sub: at ? tr('{time}에 도착했어요', { time: at }) : tr('도착했어요'), info };
  }
  // 「민지님은」 · 이름이 비었으면 「친구는」
  const subject = reply.name ? tr('{name}님은', { name: reply.name }) : tr('친구는'), at = shareClock(reply.arrivesAt), line = reply.line ?? '';
  // 시각 옆 이름: 타는 중의 시각은 지금 구간 내릴 역(정류장) 것이라 그 이름으로 · 걷기 · 기다리기는 목적지(2026-12-17 사용자 「내릴 역 시각으로 맞추자」)
  const riding = reply.status === 'ride' ? reply.legs?.find(leg => leg.status === 'now') : undefined;
  let timed = reply.to;
  if (riding) timed = riding.vehicle === 'bus' ? riding.to : placeName(riding.to, riding.vehicle);
  const arrive = at ? tr('{place} {time}쯤 도착 예정', { place: timed, time: at }) : tr('{place}까지 가는 중', { place: reply.to });
  // 실시간으로 탄 열차를 못 보고 있으면 예정 기준이라고 한마디(계약 live — 지하철 타는 중에만 true)
  const planned = reply.status === 'ride' && reply.vehicle === 'subway' && !reply.live ? tr('실시간이 아니라 예정 시각으로 보여요') : null;
  const card = { ...base, say: failed ? tr('잠시 위치를 못 받았어요 · 곧 다시 받아요') : planned, info };
  if (reply.status === 'walk') {
    const board = reply.board;
    if (!board) return { ...card, title: tr('{who} 걷는 중이에요', { who: subject }), sub: arrive };
    const what = board.line ? vehicleName(board.line, board.vehicle) : null;
    return { ...card, title: tr('{who} {place}으로 걷는 중', { who: subject, place: placeName(board.station, board.vehicle) }), sub: [what ? tr('{line} 탈 예정', { line: what }) : null, arrive].filter(Boolean).join(' · ') };
  }
  if (reply.status === 'wait') {
    const what = vehicleName(line, reply.vehicle);
    const title = reply.now ? tr('{who} {place}에서 {line} 기다리는 중', { who: subject, place: placeName(reply.now, reply.vehicle), line: what }) : tr('{who} {line} 기다리는 중', { who: subject, line: what });
    return { ...card, title, sub: arrive };
  }
  if (reply.vehicle === 'bus') return { ...card, title: tr('{who} {line} 타는 중', { who: subject, line: busName(line) }), sub: [reply.next ? tr('{place}에서 내려요', { place: reply.next }) : null, arrive].filter(Boolean).join(' · ') };
  // 지하철 타는 중: 말하는 투의 글(타고 가기 rideTalk 와 같은 꼴 — 목록과 겹치는 「지금 ○○ · 다음 ○○」 은 뺀다)
  const alight = alightOf(reply), left = reply.stopsLeft;
  const title = alight ? tr('{who} {place}에서 내려요', { who: subject, place: alight }) : tr('{who} {line} 타는 중', { who: subject, line: lineName(line) });
  const spot = shareWhere(reply);
  const parts = [spot ? tr('지금 {place}', { place: spot.now }) : null, spot?.next && left !== 1 ? tr('다음 {place}', { place: spot.next }) : null, left !== null && left > 1 ? tr('{n}정거장', { n: left }) : null, left === 1 ? tr('다음 역에서 내려요') : null, at];
  const sub = parts.filter(Boolean).join(' · ') || arrive;
  const talkTitle:RideSaid[] = alight ? trPieces<RideSaid>('{who} {place}에서 내려요', { who: subject }, { place: { text: alight, mark: 'line' } }) : trPieces<RideSaid>('{who} {line} 타는 중', { who: subject }, { line: { text: lineName(line), mark: 'line' } });
  const talkSub:RideSaid[] = left !== null && left <= 1 ? [{ text: tr('다음 역에서 내려요!'), mark: 'star' }]
    : [...left !== null ? trPieces<RideSaid>('아직 {left} 남았어요. ', {}, { left: { text: tr('{n}정거장', { n: left }), mark: 'bold' } }) : [], ...at ? trPieces<RideSaid>('{place} {time}쯤 도착 예정이에요', { place: timed }, { time: { text: at, mark: 'bold' } }) : [tr('{place}까지 가는 중이에요', { place: reply.to })]];
  const transfer = reply.transfer, what = transfer?.line ? vehicleName(transfer.line, transfer.vehicle) : null;
  const todo:RideSaid[] | null = what ? trPieces<RideSaid>('내리면 {line}{_ro} 갈아타요', { _ro: toward(what) }, { line: { text: what, mark: 'line' } }) : null;
  return { ...card, title, sub, info: { ...info, talk: { title: talkTitle, sub: talkSub, todo } } };
}
