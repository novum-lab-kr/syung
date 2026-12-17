// 저장한 승차권으로 바로 출발: 「어디로 갈까요?」 펼침 목록의 차례와, 고른 승차권의 길을 지금 위치 · 지금 시각으로 다시 찾는 셈(2026-12-17 시안 L 확정).
// 웹 web/user/ticket_start.mts 를 옮겨 적은 것 — metro 가 web/user 를 싣지 않는다(ticketRoutes.ts 와 같다). 셈을 고치면 두 파일을 같이 고친다.
// 저장한 출발지 근처(300m)면 저장한 경로로 바로 안내(start), 멀면 지금 위치 → 타는 곳 → 저장한 경로를 목록 맨 위에, 못 찾으면 다른 경로만(missing — 까닭은 서버 답으로 알 수 없어 말하지 않는다).
// 위치 · 요청 · 시계는 넘겨받는다(Node 시험이 그대로 돌린다). 화면 · 안내 시작은 sheets/JourneySheet.tsx.
import { metresBetween, sameSpot } from '../../../web/lib/place-search.mts';
import type { Plan, RouteAnswer } from '../sheets/routeView';
import type { SlimRoute, Ticket } from './api';
import { nextRideDay, quickestRoute, rideSig, routeAt, routeForTicket } from './ticketRoutes';

export const NEAR_METRES = 300;         // 저장한 출발지 근처로 보는 거리(사용자 확정)
export const PREPARED_MS = 60_000;      // 미리 찾은 길을 쓰는 동안: 실시간 자료가 바뀌니 지나면 다시 찾는다
const PREPARED_METRES = 50;             // 그새 이만큼 움직였으면 다시 찾는다
const SAVED_TAG = '저장한 경로';          // 이름표는 한국어 값으로 두고 보일 때 serverWords.ts routeTagText 가 옮긴다

type Spot = { lat:number; lng:number };
type Leg = Plan['legs'][number];
const clockMinutes = (text:string) => { const [hour = 0, minute = 0] = text.split(':').map(Number); return hour * 60 + minute; };
const minutesOf = (when:Date) => when.getHours() * 60 + when.getMinutes();
// 'HH:MM' 까지 앞으로 몇 분(자정을 넘으면 다음 날). 미리 찾은 길의 도착이 막 지났으면 0 — 하루 가까이 걸리는 길은 없다
const JUST_PASSED = 22 * 60;
const minutesUntil = (now:Date, time:string) => { const left = (clockMinutes(time) - minutesOf(now) + 1440) % 1440; return left > JUST_PASSED ? 0 : left; };

// 펼침 목록의 차례: 오늘 타는 승차권을 지금과 시각이 가까운 순으로(방금 지난 것도 가깝다), 그다음 다음 타는 날이 빠른 순
export function ticketOrder(tickets:readonly Ticket[], now:Date):Ticket[] {
  const weekday = (now.getDay() + 6) % 7 + 1;
  const rank = (ticket:Ticket) => {
    const today = !ticket.days.length || ticket.days.includes(weekday);
    return {ticket, today, away: today ? Math.abs(clockMinutes(ticket.depart) - minutesOf(now)) : +nextRideDay(ticket.days, ticket.depart, now)};
  };
  return tickets.map(rank).sort((one, other) => one.today === other.today ? one.away - other.away : one.today ? -1 : 1).map(each => each.ticket);
}

export const nearStart = (ticket:Pick<Ticket, 'from'>, spot:Spot) => metresBetween(ticket.from, spot) <= NEAR_METRES;

// 저장한 경로를 그대로 타는 길로 끝나는 길 가운데 가장 빠른 것(지금 위치에서 타는 곳까지 다른 것을 먼저 탈 수 있다)
function endsWithSaved(plans:readonly Plan[], saved:SlimRoute):Plan | null {
  const sig = rideSig(saved);
  return quickestRoute(plans.filter(plan => rideSig(plan) === sig || (sig !== '' && rideSig(plan).endsWith(`>${sig}`))));
}

// 맞닿은 걷기 두 구간(타는 곳까지 · 타는 곳에서)은 하나로 — 안내 카드가 걷기를 한 번에 말하게
function joinLegs(lead:readonly Leg[], tail:readonly Leg[]):Leg[] {
  const before = lead.at(-1), after = tail[0];
  if (before?.type !== 'walk' || after?.type !== 'walk') return [...lead, ...tail];
  const joined:Leg = {...after, seconds: before.seconds + after.seconds, metres: before.metres + after.metres, ...(before.path || after.path ? {path: [...(before.path ?? []), ...(after.path ?? [])]} : {})};
  delete (joined as { road?:unknown }).road;   // 걷는 길 안의 자리 번호라 이어 붙이면 맞지 않는다
  return [...lead.slice(0, -1), joined, ...tail.slice(1)];
}
// 타는 곳까지 가는 길 + 저장한 경로. 걸리는 시간은 서버처럼 지금부터 도착까지
export function joinPlans(lead:Plan, tail:Plan, now:Date):Plan {
  const legs = joinLegs(lead.legs, tail.legs);
  return {...tail, kind: lead.kind === 'walk' || lead.kind === tail.kind ? tail.kind : 'mixed', leaveBy: lead.leaveBy, minutes: minutesUntil(now, tail.arrives),
    transfers: Math.max(0, legs.filter(leg => leg.type !== 'walk').length - 1),
    walkMinutes: Math.round(legs.reduce((sum, leg) => sum + (leg.type === 'walk' ? leg.seconds : 0), 0) / 60), legs};
}

// 저장한 경로를 맨 위로. 서버가 준 가장 빠른 길보다 오래 걸리면 얼마나 더인지도 이름표로
export function savedFirst(plans:readonly Plan[], saved:Plan):Plan[] {
  const others = plans.filter(plan => plan !== saved && rideSig(plan) !== rideSig(saved));
  const more = others.length ? saved.minutes - Math.min(...others.map(plan => plan.minutes)) : 0;
  const tags = [SAVED_TAG, ...(more > 0 ? [`가장 빠른 길보다 ${more}분 더`] : [])];
  return [{...saved, tag: SAVED_TAG, tags}, ...others];
}

export interface BoardStation { name: string; lat: number; lon: number; lines: readonly string[] }
export interface TicketTrip {
  answer: RouteAnswer;
  start: boolean;       // 바로 안내
  missing: boolean;     // 저장한 경로를 못 찾음
  fromSaved: boolean;   // 출발이 저장한 출발지
  spot: Spot | null;    // 지금 위치에서 찾았으면 그 자리(위치를 모르면 null)
}
export interface TicketPicks { list: readonly Ticket[]; prepare(): Promise<void>; find(index: number): Promise<TicketTrip> }
export interface TicketStartDeps {
  ask(from:Spot, to:Spot, at?:string):Promise<RouteAnswer>;   // /api/route(at 이 없으면 지금)
  here():Promise<Spot | null>;                               // 이미 허락된 위치만(없으면 null — 새로 묻지 않는다)
  stations(): readonly BoardStation[];   // 늦게 실려 올 수 있어 쓸 때 읽는다
  now?():Date;
}
export function createTicketStart({ ask, here, stations, now = () => new Date() }:TicketStartDeps) {
  // 타는 곳: 지하철은 역 자료에서(같은 이름 다른 역이 있어 노선도 맞춘다), 버스는 저장한 출발지에서 찾은 같은 길의 첫 정류장
  async function boardingSpot(ticket:Ticket, saved:SlimRoute):Promise<Spot | null> {
    const first = saved.legs.find(leg => leg.type !== 'walk');
    if (!first) return null;
    if (first.type === 'ride') {
      const station = stations().find(each => each.name === first.from && each.lines.some(line => line === first.line));
      return station ? {lat: station.lat, lng: station.lon} : null;
    }
    const answer = await ask(ticket.from, ticket.to);
    const plan = answer.ok ? endsWithSaved(answer.plans, saved) : null, bus = plan?.legs.filter(leg => leg.type !== 'walk').at(-saved.legs.filter(leg => leg.type !== 'walk').length);
    const stop = bus?.type === 'bus' ? bus.path[0] : undefined;
    return stop ? {lat: stop[1], lng: stop[0]} : null;
  }
  // 고르기 전에 미리 찾아 둘 수 있는 첫 요청: 근처(또는 저장한 경로가 없는 승차권)면 도착지까지, 멀면 타는 곳까지
  const direct = (ticket:Ticket, spot:Spot) => !ticket.route || !rideSig(ticket.route) || nearStart(ticket, spot);
  interface First { board:Spot | null; answer:RouteAnswer | null }
  async function firstAsk(ticket:Ticket, spot:Spot):Promise<First> {
    if (direct(ticket, spot)) return {board: null, answer: await ask(spot, ticket.to)};
    const board = await boardingSpot(ticket, ticket.route!);
    return {board, answer: board ? await ask(spot, board) : null};
  }
  let prepared:{ ticket:Ticket; spot:Spot; at:number; work:Promise<First> } | null = null;
  function first(ticket:Ticket, spot:Spot):Promise<First> {
    const ready = prepared;
    if (ready && ready.ticket === ticket && +now() - ready.at < PREPARED_MS && metresBetween(ready.spot, spot) < PREPARED_METRES && direct(ticket, ready.spot) === direct(ticket, spot)) return ready.work;
    const mine = {ticket, spot, at: +now(), work: firstAsk(ticket, spot)};
    prepared = mine;
    const drop = () => { if (prepared === mine) prepared = null; };
    mine.work.then(found => { if (!found.answer?.ok) drop(); }, drop);   // 실패한 것 · 길이 없다는 답은 다음에 다시 찾는다
    return mine.work;
  }
  async function prepare(ticket:Ticket | undefined) {
    if (!ticket) return;
    const spot = await here();
    if (spot) await first(ticket, spot).catch(() => undefined);
  }

  // 멀 때: 지금 위치 → 타는 곳(미리 찾은 것) → 거기 닿는 때부터 저장한 경로
  async function viaBoarding(ticket:Ticket, saved:SlimRoute, spot:Spot):Promise<Plan | null> {
    const { board, answer } = await first(ticket, spot), lead = answer?.ok ? quickestRoute(answer.plans) : null;
    if (!board || !lead) return null;
    const asked = now(), at = new Date(+asked + minutesUntil(asked, lead.arrives) * 60_000);
    const next = await ask(board, ticket.to, routeAt(at));
    if (!next.ok) return null;
    const { route, changed } = routeForTicket(next.plans, saved);   // 심야에도 ok 로 다른 길이 온다 — 같은 길인지로 본다
    return route && !changed ? joinPlans(lead, route, now()) : null;
  }
  const trip = (answer:RouteAnswer, ticket:Ticket, spot:Spot | null, fromSaved:boolean, saved:Plan | null, start = false):TicketTrip =>
    ({answer: saved ? {ok: true, plans: savedFirst(answer.ok ? answer.plans : [], saved)} : answer, start: start && !!saved, missing: !!ticket.route && !saved, fromSaved, spot});
  async function find(ticket:Ticket):Promise<TicketTrip> {
    const saved = ticket.route ?? null, spot = await here();
    if (!spot) {
      const answer = await ask(ticket.from, ticket.to);
      return trip(answer, ticket, null, true, saved && answer.ok ? endsWithSaved(answer.plans, saved) : null);
    }
    if (!saved) return trip((await first(ticket, spot)).answer!, ticket, spot, false, null);
    if (nearStart(ticket, spot)) {
      // 지금 선 자리에서 못 찾으면 저장한 출발지에서 찾은 같은 길로(타는 곳이 같다)
      const other = sameSpot(ticket.from, spot) ? null : ask(ticket.from, ticket.to).catch(() => null);
      const mine = (await first(ticket, spot)).answer!, same = mine.ok ? routeForTicket(mine.plans, saved) : null;
      if (same?.route && !same.changed) return trip(mine, ticket, spot, false, same.route, true);
      const fallback = await other, again = fallback?.ok ? routeForTicket(fallback.plans, saved) : null;
      if (again?.route && !again.changed) return trip(fallback!, ticket, spot, true, again.route, true);
      return trip(mine.ok || !fallback ? mine : fallback, ticket, spot, !mine.ok && !!fallback, null);
    }
    const joined = (rideSig(saved) ? viaBoarding(ticket, saved, spot) : Promise.resolve(null)).catch(() => null);
    const answer = rideSig(saved) ? await ask(spot, ticket.to) : (await first(ticket, spot)).answer!;
    return trip(answer, ticket, spot, false, (answer.ok ? endsWithSaved(answer.plans, saved) : null) ?? await joined);
  }
  // 길찾기에 넘길 것: 차례는 지금 시각으로 세운 그대로(목록의 번호 = 이 배열의 번호)
  function picks(tickets:readonly Ticket[]):TicketPicks {
    const list = ticketOrder(tickets, now());
    return {list, prepare: () => prepare(list[0]), find: index => find(list[index]!)};
  }
  return { picks };
}
