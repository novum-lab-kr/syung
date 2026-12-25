// 내 승차권 목록(모듈 저장소 — 목록 화면과 발권 화면이 같이 본다). 서버 /api/me/tickets(웹과 같은 주소 · 모양).
import { useSyncExternalStore } from 'react';
import { call, errorMessage, planOf, ticketOf, type Place, type Plan, type PlanLeg, type SlimLeg, type SlimRoute, type Ticket, type TicketBody } from './api';
import { endLabel, stopLabel } from '../i18n/placeName';
import { LANG, t } from '../i18n/t';
import type { TicketAlert } from './alert/time';
import { readToken } from './token';
import { quickestRoute, routeAt, routePath, nextRideDay, shortName, type Shaped } from './ticketRoutes';

export type ListState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; tickets: Ticket[] };
let state: ListState = { status: 'loading' };
const listeners = new Set<() => void>();
function set(next: ListState) { state = next; listeners.forEach(listener => listener()); }
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useTickets = () => useSyncExternalStore(subscribe, () => state);
export const ticketsNow = (): readonly Ticket[] => (state.status === 'ready' ? state.tickets : []);
export const resetTickets = () => set({ status: 'loading' });
// 길찾기 「승차권 등록」이 발권 화면에 넘길 값(웹 TicketStart): 출발 · 도착 · 시각(가까운 5분) · 출발이 내 위치였는지 · 고른 길(같은 모양을 다시 고른다).
// 화면 주소에 싣기엔 길이 커서 여기 한 칸에 두고, 발권 화면이 열릴 때 읽고(ticketDraft) 열린 뒤 비운다(clearTicketDraft — 다음 「+ 예매하기」는 빈 화면)
export interface TicketDraft { from: Place; to: Place; time: string; fromHere: boolean; plan: Shaped }
let draft: TicketDraft | null = null;
export const setTicketDraft = (next: TicketDraft) => { draft = next; };
export const ticketDraft = () => draft;
export const clearTicketDraft = () => { draft = null; };
export const ticketById = (id: number) => (state.status === 'ready' ? state.tickets.find(ticket => ticket.id === id) ?? null : null);

// 요청을 보낼 때의 토큰으로 보내고, 응답 때 토큰이 바뀌었으면(로그아웃 · 다른 계정 로그인) 그 응답은 앞 세션 것이라 목록에 넣지 않는다
const withToken = (token: string | null) => (token ? { token } : {});
const sessionChanged = async (token: string | null) => (await readToken()) !== token;

export async function loadTickets(): Promise<void> {
  if (state.status !== 'ready') set({ status: 'loading' });
  const token = await readToken();
  try {
    const reply = await call('GET', '/api/me/tickets', undefined, withToken(token));
    if (await sessionChanged(token)) return;
    const body = reply.body as { tickets?: unknown } | null;
    if (reply.ok && body && Array.isArray(body.tickets)) {
      set({ status: 'ready', tickets: body.tickets.map(ticketOf).filter((ticket): ticket is Ticket => ticket !== null) });
      return;
    }
    if (reply.status !== 401) set({ status: 'error', message: t('tickets.loadFailed') });
  } catch {
    if (await sessionChanged(token)) return;
    set({ status: 'error', message: t('tickets.loadOffline') });
  }
}

// 저장 · 지우기마다 하나씩 — 카드를 새로 만들어 뒤집힘을 처음 모양으로(웹 renderTickets)
let listTurn = 0;
export const ticketListTurn = () => listTurn;

export type SaveResult = { ok: true; ticket: Ticket } | { ok: false; message: string | null };   // message null = 401(세션 쪽이 이미 안내)

// 발권(id 없음) · 고치기(id)
export async function saveTicket(body: TicketBody, id?: number): Promise<SaveResult> {
  const token = await readToken();
  try {
    const reply = id === undefined ? await call('POST', '/api/me/tickets', body, withToken(token)) : await call('PUT', `/api/me/tickets/${id}`, body, withToken(token));
    if (await sessionChanged(token) || reply.status === 401) return { ok: false, message: null };
    const ticket = reply.ok ? ticketOf(reply.body) : null;
    if (!ticket) return { ok: false, message: errorMessage(reply.body) ?? t('tickets.saveFailed') };
    listTurn += 1;
    if (state.status === 'ready') {
      const tickets = id === undefined ? [...state.tickets, ticket] : state.tickets.map(each => (each.id === id ? ticket : each));
      set({ status: 'ready', tickets });
    }
    return { ok: true, ticket };
  } catch {
    return { ok: false, message: t('tickets.saveOffline') };
  }
}

// 출발 전 알림만 바꾸기 — listTurn 은 올리지 않는다(카드가 새로 만들어지면 뒤집힘 · 도장 움직임이 처음으로 돌아간다)
export async function saveTicketAlert(id: number, alert: TicketAlert | null): Promise<SaveResult> {
  const current = ticketById(id);
  if (!current) return { ok: false, message: t('tickets.saveFailed') };
  const { id: _id, ...body } = current;
  const token = await readToken();
  try {
    const reply = await call('PUT', `/api/me/tickets/${id}`, { ...body, alert }, withToken(token));
    if (await sessionChanged(token) || reply.status === 401) return { ok: false, message: null };
    const ticket = reply.ok ? ticketOf(reply.body) : null;
    // 켜 달라고 했는데 답에 없으면(알림을 모르는 서버) 저장되지 않은 것이다
    if (!ticket || (alert && !ticket.alert)) return { ok: false, message: errorMessage(reply.body) ?? t('tickets.saveFailed') };
    showTicket(ticket);
    return { ok: true, ticket };
  } catch {
    return { ok: false, message: t('tickets.saveOffline') };
  }
}
// 목록의 한 장만 바꿔 보인다
export function showTicket(ticket: Ticket) {
  if (state.status === 'ready') set({ status: 'ready', tickets: state.tickets.map(each => (each.id === ticket.id ? ticket : each)) });
}

export async function deleteTicket(id: number): Promise<{ ok: boolean; message: string | null }> {
  const token = await readToken();
  try {
    const reply = await call('DELETE', `/api/me/tickets/${id}`, undefined, withToken(token));
    if (await sessionChanged(token) || reply.status === 401) return { ok: false, message: null };
    if (!reply.ok && reply.status !== 404) return { ok: false, message: t('tickets.deleteFailed') };
    listTurn += 1;
    if (state.status === 'ready') set({ status: 'ready', tickets: state.tickets.filter(ticket => ticket.id !== id) });
    return { ok: true, message: null };
  } catch {
    return { ok: false, message: t('tickets.deleteOffline') };
  }
}

// 고른 경로를 저장할 칸만(웹 account.mts slimRoute · slimLeg 와 같다 — 서버 clean_ticket 이 그 밖은 버린다)
function slimLeg(leg: PlanLeg): SlimLeg {
  const wait = Math.max(0, Math.round(leg.wait ?? 0));
  const ends = { from: leg.from ?? '', to: leg.to ?? '', departs: leg.departs ?? '', arrives: leg.arrives ?? '' };
  if (leg.type === 'walk') return { type: 'walk', seconds: Math.max(0, Math.round(leg.seconds ?? 0)), ...(leg.exit ? { exit: leg.exit } : {}) };
  if (leg.type === 'bus') {
    const alternatives = (leg.alternatives ?? []).map(({ route, color, departs, arrives, boardAt, alightAt }) => ({
      route, color, departs, arrives, ...(boardAt ? { boardAt } : {}), ...(alightAt ? { alightAt } : {}),
    }));
    return { type: 'bus', route: leg.route ?? '', color: leg.color ?? '', ...ends, wait, ...(alternatives.length ? { alternatives } : {}) };
  }
  return { type: 'ride', line: leg.line ?? '', ...ends, wait };
}
export const slimRoute = (plan: Plan): SlimRoute => ({
  tag: plan.tag ?? '', minutes: plan.minutes, leaveBy: plan.leaveBy, arrives: plan.arrives, transfers: plan.transfers,
  walkMinutes: plan.walkMinutes, legs: plan.legs.map(slimLeg),
});

// /api/route 로 길 찾기(출발 · 도착 · 물을 시각) — 웹 승차권 경로 고르기와 같은 주소
export type RoutesResult = { ok: true; plans: Plan[] } | { ok: false; message: string };
export async function findPlans(from: { lat: number; lng: number }, to: { lat: number; lng: number }, at: string): Promise<RoutesResult> {
  try {
    const reply = await call('GET', routePath(from, to, at), undefined, { auth: false });
    const body = reply.body as { ok?: unknown; plans?: unknown; error?: unknown } | null;
    if (body?.ok === true && Array.isArray(body.plans)) return { ok: true, plans: body.plans.map(planOf).filter((plan): plan is Plan => plan !== null) };
    return { ok: false, message: typeof body?.error === 'string' ? body.error : t('tickets.noRoute') };
  } catch {
    return { ok: false, message: t('tickets.routeOffline') };
  }
}

// 뒷면 첫 줄(웹 chainHTML 과 같은 셈): 출발지 → (마지막 빼고) 탄 구간마다 내린 곳 → 도착지 · 환승 N(없으면 바로 · 타지 않으면 걸어서)
const stationOnly = (name: string) => name.replace(/^(.+역)\s+\S*선$/, '$1');
export interface Chain { names: string[]; tag: string }
// 뒷면 이름: 한국어는 전처럼 줄여 쓰고(shortName — 한글 길이 기준), 외국어는 읽을 이름(역 이름 표 · 로마자)으로 바꿔 줄이지 않는다(줄이면 「Gas‥ex」 처럼 못 읽는다)
export const chainName = ({ name, lat, lng }: Place) => (LANG === 'ko' ? shortName(name) : endLabel(name, { lat, lng }));
const chainStop = (name: string) => (LANG === 'ko' ? shortName(name) : stopLabel(name));   // 사이의 역 · 정류장
export function chainOf(ticket: Pick<Ticket, 'from' | 'to'>, legs: readonly { type: string; to?: string }[]): Chain {
  const rides = legs.filter(leg => leg.type !== 'walk');
  const end = (place: Place) => chainName({ ...place, name: stationOnly(place.name) });
  const names = [end(ticket.from), ...rides.slice(0, -1).map(leg => chainStop(leg.to ?? '')), end(ticket.to)];
  let tag = t('tickets.chainWalk');
  if (rides.length > 1) tag = t('tickets.chainTransfers', { n: rides.length - 1 });
  else if (rides.length) tag = t('tickets.chainDirect');
  return { names, tag };
}
// 고른 경로가 없는 옛 승차권: 다음 탈 날 그 시각으로 찾아 거른 뒤 가장 빠른 길로(웹 fillChain 과 같다)
// 이름은 그릴 때 만든다 — 번역된 이름 목록이 늦게 와도 뒷면이 따라 바뀌게 여기서는 길만 준다(못 찾으면 null)
type ChainLegs = readonly { type: string; to?: string }[];
const chainCache = new Map<string, ChainLegs>();
export async function findChainLegs(ticket: Ticket): Promise<ChainLegs | null> {
  if (ticket.route) return ticket.route.legs;
  const at = routeAt(nextRideDay(ticket.days, ticket.depart, new Date()));
  const key = `${ticket.id}|${ticket.from.lat},${ticket.from.lng}|${ticket.to.lat},${ticket.to.lng}|${at}`;
  const cached = chainCache.get(key);
  if (cached) return cached;
  const found = await findPlans(ticket.from, ticket.to, at);
  const plan = found.ok ? quickestRoute(found.plans) : null;
  if (!plan) return null;
  const legs = plan.legs.map(({ type, to: stop }) => ({ type, to: stop }));   // 이름 만들 칸만 둔다(길 모양까지 들고 있지 않게)
  chainCache.set(key, legs);
  return legs;
}
// legs: undefined 는 아직 찾는 중 · null 은 길 없음
export function chainView(ticket: Ticket, legs: ChainLegs | null | undefined): Chain {
  if (legs) return chainOf(ticket, legs);
  return { names: [chainName(ticket.from), chainName(ticket.to)], tag: legs === null ? t('tickets.noRoute') : '' };
}

export const DAYS = [t('day.mon'), t('day.tue'), t('day.wed'), t('day.thu'), t('day.fri'), t('day.sat'), t('day.sun')];   // 1(월) … 7(일)
export const QUICK = [[[1, 2, 3, 4, 5], t('days.weekdays')], [[6, 7], t('days.weekend')], [[1, 2, 3, 4, 5, 6, 7], t('days.everyday')]] as const;
export const daysText = (days: readonly number[]) => (days.length ? days.map(day => DAYS[day - 1]).join(' ') : t('days.none'));
export const todayDay = () => ((new Date().getDay() + 6) % 7) + 1;
export function timeParts(time: string) {
  const [hour = 8, minute = 0] = (time || '08:00').split(':').map(Number);
  return { ampm: hour < 12 ? t('time.am') : t('time.pm'), clock: `${hour % 12 || 12}:${String(minute).padStart(2, '0')}` };
}
