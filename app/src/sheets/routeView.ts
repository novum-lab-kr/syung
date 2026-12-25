// 길찾기 그릴 거리 셈: web/lib/journey-ui.mts 의 routeSteps · trackParts · inkOn · walkText 를 그대로 옮겼다(웹 파일은 DOM 을 함께 다뤄 import 하지 않는다). 칸 이름은 서버 응답(/api/route) 그대로.
import { lineName, liveText, stationName } from '../i18n/names';
import { endLabel } from '../i18n/placeName';
import { routeTagText } from '../i18n/serverWords';
import { LANG, t } from '../i18n/t';
import { busLabel, placeLabel, walkLabel } from '../../../web/lib/place-name.mts';
import { foundPlaceOf, isRecord, planOf, type Plan as AccountPlan, type PlanLeg } from '../account/api';
import type { LineColors } from './types';
import { sheetColors } from './webColors';
import { turnList, type TurnView } from '../../../web/lib/walk_turns.mts';

export interface SideStop { name: string; metres: number; walkMinutes?: number; exit?: string; id?: string; ars?: string }
export interface BusAlternative { route: string; color: string; departs: string; arrives: string; boardAt?: SideStop; alightAt?: SideStop }
export interface WalkLeg { type: 'walk'; seconds: number; metres: number; exit: string; label?: string; path?: [number, number][]; turns?: unknown }   // turns: 회전 안내(2026-12-18 · 옛 서버에는 없다 — 모양 확인은 walk_turns)
export interface TrainLeg {
  type: 'ride'; line: string; from: string; to: string; departs: string; arrives: string; direction: string; destination: string | null;
  stops: number; wait: number; realtime: boolean; trainNow: string | null; stations: number[]; trainNo?: string | null;
}
export interface BusLeg {
  type: 'bus'; route: string; color: string; from: string; to: string; departs: string; arrives: string; toward: string;
  stops: number; wait: number; realtime: boolean; alts?: string[]; alternatives?: BusAlternative[]; path: [number, number][];
}
export type Leg = WalkLeg | TrainLeg | BusLeg;
// 계획 칸은 승차권과 같은 모양(account/api.ts) — 구간만 그리는 데 필요한 칸까지 좁힌다
export type Plan = Omit<AccountPlan, 'legs'> & { legs: Leg[] };
// kind: 카카오 키워드 장소 place · 주소 address(account/api foundPlaceOf) — 위치 공유 출발 이름은 place 로 고른 출발만
export interface Place { name: string; address: string; lat: number; lng: number; kind?: 'place' | 'address' }

export type TrackSegView = { kind: 'walk'; flex: number } | { kind: 'wait'; flex: number } | { kind: 'ride'; flex: number; need: number; color: string; ink: string; bus: boolean; icon: boolean; label: string };
export interface DurationView { hours: number | null; minutes: number }
// route: 원문(누름 · 줄 열쇠) — 보일 때 busLabel
export interface BusChipView { route: string; color: string; ink: string; side: string | null; detail: string | null }
export interface AlightChipView { route: string; color: string; ink: string; where: string }
export type StepView =
  | { kind: 'place'; at: 'start' | 'end'; name: string; time: string }
  | { kind: 'walk'; text: string; detail: string; turns: TurnView[] }
  | { kind: 'board'; name: string; color: string; time: string }
  | { kind: 'ride'; color: string; ink: string; bus: boolean; chip: string; toward: string | null; chips: BusChipView[]; info: string; live: string | null }
  | { kind: 'alight'; name: string; color: string; time: string; chips: AlightChipView[] };
export interface PlanView { aria: string; duration: DurationView; arrive: string; tags: string[]; track: TrackSegView[]; meta: string; live: boolean; steps: StepView[] }

export const ALT_SHOWN = 3;
const toMinutes = (seconds: number) => Math.max(1, Math.round(seconds / 60));
function clockMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}
const spanMinutes = (departs: string, arrives: string) => (clockMinutes(arrives) - clockMinutes(departs) + 1440) % 1440;
const legSeconds = (leg: Leg) => (leg.type === 'walk' ? leg.seconds : Math.max(60, spanMinutes(leg.departs, leg.arrives) * 60));
const legColor = (leg: TrainLeg | BusLeg, colors: LineColors) => (leg.type === 'bus' ? leg.color : colors[leg.line] || sheetColors.fallbackLeg);
// 노선 이름은 보일 때만 바꾼다(leg.line 은 색 · 비교 열쇠라 한국어 그대로)
const legName = (leg: TrainLeg | BusLeg) => (leg.type === 'bus' ? busLabel(leg.route) : lineName(leg.line));
// 지금 열차 자리: 서버는 「상갈 운행 중」 · 「사당 전역 출발」 처럼 역과 상태를 한 글로 준다. 외국어 화면은 「역 (상태)」(웹 journey-ui trainSpot)
function trainSpot(text: string): string {
  const [, station, status] = /^(.+?) ((?:전전역 |전역 )?(?:진입|도착|출발)|운행 중)$/.exec(text) ?? [];
  return LANG === 'ko' || !station || !status ? stationName(text) : `${stationName(station)} (${liveText(status)})`;
}
// 짧은 이름: 「2호선」 → 「2」 · 「경의중앙선」 → 「경의중앙」. 외국어 화면은 숫자만 남는 노선만 줄이고 나머지는 바꾼 이름 그대로
function legShort(leg: TrainLeg | BusLeg): string {
  if (leg.type === 'bus') return busLabel(leg.route);
  const short = leg.line.replace(/호선$/, '').replace(/선$/, '');
  return LANG === 'ko' || /^\d+$/.test(short) ? short : lineName(leg.line);
}
// 글자 폭 어림: 한글 · 가나 · 한자는 넓게
const textWidth = (text: string) => [...text].reduce((width, letter) => width + (/[가-힣\u3040-\u30ff\u4e00-\u9fff]/.test(letter) ? 11.5 : 7), 0);

// 노선 색 위 글자: 더 잘 읽히는 쪽(밝은 노선은 어두운 글자, 나머지는 흰 글자)
export function inkOn(hex: string): string {
  const packed = parseInt(hex.slice(1), 16);
  if (Number.isNaN(packed)) return sheetColors.onColor;
  const linear = (part: number) => { const value = part / 255; return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4; };
  const luminance = 0.2126 * linear(packed >> 16) + 0.7152 * linear((packed >> 8) & 255) + 0.0722 * linear(packed & 255);
  return 1.05 / (luminance + 0.05) >= (luminance + 0.05) / 0.057 ? sheetColors.onColor : sheetColors.inkDark;
}

function walkText(prev: Leg | undefined, next: Leg | undefined, exit: string, label: string | undefined): string {
  const door = exit ? t('station.exit', { n: exit }) : '';
  const out = prev?.type === 'ride' && door ? t('step.outVia', { door }) : '';
  if (!next) return out + t('step.walkToGoal');
  // label 은 서버가 Accept-Language 따라 틀 · 역 이름만 번역해 보낸다(계약 「앱 · 웹 → 서버」) — 버스 정류장 이름은 walkLabel 이 바꾼다
  if (next.type === 'walk') return out + (label ? t('step.walkLabel', { label: walkLabel(label, prev) }) : t('step.walkMove'));
  if (next.type === 'bus') return out + t('step.walkToStop', { stop: placeLabel(next.from) });
  return t('step.walkToStation', { station: t('station.named', { name: stationName(next.from) }) + (prev?.type !== 'ride' && door ? ` ${door}` : '') });
}

const sideStop = (stop: SideStop) => (stop.walkMinutes ? t('unit.min', { n: stop.walkMinutes }) : `${stop.metres}m`);
function busChip(other: BusAlternative): BusChipView {
  const stop = other.boardAt;
  return {
    route: other.route, color: other.color, ink: inkOn(other.color), side: stop ? t('step.sideStop', { dist: sideStop(stop) }) : null,
    detail: stop ? `${placeLabel(stop.name)}${stop.ars ? ` ${stop.ars}` : ''} · ${t('step.walkDist', { dist: sideStop(stop) })}${stop.exit ? ` · ${t('step.exitSide', { n: stop.exit })}` : ''}` : null,
  };
}

export function routeSteps(legs: readonly Leg[], ends: { from: string; to: string }, colors: LineColors, times: { start: string; end: string }): StepView[] {
  // 끝 이름(역은 역 이름 표 · 장소는 로마자 — 한국어 화면은 그대로)
  const rows: StepView[] = [{ kind: 'place', at: 'start', name: endLabel(ends.from), time: times.start }];
  legs.forEach((leg, at) => {
    if (leg.type === 'walk') {
      rows.push({ kind: 'walk', text: walkText(legs[at - 1], legs[at + 1], leg.exit, leg.label), detail: `${t('unit.min', { n: toMinutes(leg.seconds) })}${leg.metres ? ` · ${Math.round(leg.metres / 10) * 10}m` : ''}`, turns: turnList(leg) });
      return;
    }
    const bus = leg.type === 'bus';
    const place = (name: string) => (bus ? placeLabel(name) : t('station.named', { name: stationName(name) }));
    const color = legColor(leg, colors);
    const ink = inkOn(color);
    const others = bus ? leg.alternatives ?? [] : [];
    const chips: BusChipView[] = bus ? [{ route: leg.route, color, ink, side: null, detail: null }, ...others.map(busChip)] : [];
    const minutes = Math.max(1, spanMinutes(leg.departs, leg.arrives));
    const waits = leg.wait > 60 ? t('step.wait', { n: toMinutes(leg.wait) }) : null;
    const info = [leg.stops ? t(bus ? 'step.stopsBus' : 'step.stopsTrain', { n: leg.stops }) : null, t('unit.min', { n: minutes }), waits].filter(Boolean).join(' · ');
    const towardTrain = leg.type === 'ride' ? (leg.destination ? t('step.toward', { dir: stationName(leg.destination) }) : (leg.direction && liveText(leg.direction)) || null) : null;
    rows.push(
      { kind: 'board', name: t('step.board', { place: place(leg.from) }), color, time: leg.departs },
      {
        kind: 'ride', color, ink, bus, chip: legName(leg), toward: leg.type === 'bus' ? (leg.toward ? t('step.toward', { dir: placeLabel(leg.toward) }) : null) : towardTrain, chips, info,
        live: leg.type === 'ride' && leg.realtime ? t('step.liveNow', { now: trainSpot(leg.trainNow ?? '') }) : null,
      },
      {
        kind: 'alight', name: t('step.alight', { place: place(leg.to) }), color, time: leg.arrives,
        chips: others.flatMap((other) => (other.alightAt ? [{ route: other.route, color: other.color, ink: inkOn(other.color), where: placeLabel(other.alightAt.name) }] : [])),
      },
    );
  });
  rows.push({ kind: 'place', at: 'end', name: endLabel(ends.to), time: times.end });
  return rows;
}

type Part = { kind: 'wait'; seconds: number } | { kind: 'walk'; seconds: number } | { kind: 'ride'; seconds: number; leg: TrainLeg | BusLeg };

export function trackParts(legs: readonly Leg[], colors: LineColors, width = 330): TrackSegView[] {
  const parts: Part[] = [];
  for (const leg of legs) {
    if (leg.type === 'walk') { parts.push({ kind: 'walk', seconds: legSeconds(leg) }); continue; }
    if (leg.wait > 30) parts.push({ kind: 'wait', seconds: leg.wait });
    parts.push({ kind: 'ride', seconds: legSeconds(leg), leg });
  }
  const total = parts.reduce((sum, part) => sum + part.seconds, 0) || 1;
  return parts.map((part) => {
    if (part.kind === 'walk') return { kind: 'walk', flex: part.seconds };
    if (part.kind === 'wait') return { kind: 'wait', flex: part.seconds };
    const room = (part.seconds / total) * width;
    const color = legColor(part.leg, colors);
    const full = legName(part.leg);
    const bus = part.leg.type === 'bus';
    return {
      kind: 'ride', flex: part.seconds, need: textWidth(legShort(part.leg)) + 12, color, ink: inkOn(color), bus,
      icon: bus && room >= textWidth(full) + 34, label: room >= textWidth(full) + 14 ? full : legShort(part.leg),
    };
  });
}

export const durationParts = (total: number): DurationView => (total >= 60 ? { hours: Math.floor(total / 60), minutes: total % 60 } : { hours: null, minutes: total });

// 경로의 이름표 전부(웹 journey-ui.mts planTags 와 같다). tags 가 없는 옛 응답이면 tag 하나로
export function planTags(plan: Pick<Plan, 'tag' | 'tags'>): string[] {
  if (plan.tags) return plan.tags.filter((name) => name !== '');
  return plan.tag ? [plan.tag] : [];
}

export function planView(plan: Plan, ends: { from: string; to: string }, colors: LineColors): PlanView {
  const tags = planTags(plan).map(routeTagText);   // 서버 이름표는 보일 때만 바꾼다(PlanView.tags 는 그리기만)
  return {
    aria: t('journey.planAria', { tags: tags.join(', ') || t('ticketEdit.route'), min: plan.minutes, arrive: plan.arrives }), duration: durationParts(plan.minutes), arrive: `${plan.leaveBy} → ${plan.arrives}`, tags,
    track: trackParts(plan.legs, colors), meta: t('route.meta', { n: plan.transfers, walk: plan.walkMinutes }), live: plan.legs.some((leg) => leg.type !== 'walk' && leg.realtime),
    steps: routeSteps(plan.legs, { from: ends.from || t('place.from'), to: ends.to || t('place.to') }, colors, { start: plan.leaveBy, end: plan.arrives }),
  };
}

// ---- 서버 응답 검사(/api/route · /api/place — 바깥 입력이라 모양이 틀리면 버린다)
const isText = (value: unknown): value is string => typeof value === 'string';
function isLeg(value: PlanLeg): value is PlanLeg & Leg {
  if (value.type === 'walk') return typeof value.seconds === 'number';
  const stops = [value.from, value.to, value.departs, value.arrives].every(isText);
  if (value.type === 'ride') return stops && isText(value.line);
  return value.type === 'bus' && stops && isText(value.route) && isText(value.color);
}
function routePlanOf(value: unknown): Plan | null {
  const plan = planOf(value);
  if (!plan || !plan.legs.every(isLeg)) return null;
  return { ...plan, legs: plan.legs.filter(isLeg) };
}
const answerError = (answer: Record<string, unknown>) => (isText(answer.error) && answer.error ? answer.error : null);

export type RouteAnswer = { ok: true; plans: Plan[] } | { ok: false; error: string | null };
export function routeAnswerOf(value: unknown): RouteAnswer {
  if (!isRecord(value)) return { ok: false, error: null };
  if (value.ok !== true || !Array.isArray(value.plans)) return { ok: false, error: answerError(value) };
  const plans = value.plans.map(routePlanOf).filter((plan): plan is Plan => plan !== null);
  return plans.length ? { ok: true, plans } : { ok: false, error: null };
}

export type PlaceAnswer = { ok: true; places: Place[] } | { ok: false; error: string | null };
export function placeAnswerOf(value: unknown): PlaceAnswer {
  if (!isRecord(value)) return { ok: false, error: null };
  if (value.ok !== true || !Array.isArray(value.places)) return { ok: false, error: answerError(value) };
  return { ok: true, places: value.places.map(foundPlaceOf).filter((place): place is Place => place !== null) };
}
