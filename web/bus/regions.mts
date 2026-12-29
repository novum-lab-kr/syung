// 서울 밖 버스 지역: 노선이 많아(경기 2,778개) 전부 받지 않고, 목록에서 화면에 걸친 칸의 노선만 골라 그 노선 파일만 받는다.
// 자료: <base>/index.json(노선 목록 + 칸 → 노선 번호) · <base>/<노선 id>.json(선 + 정류소) — pipeline/build_gyeonggi_live_bus.py
// 받기 · 그리기는 layer.mts. 첫 화면 요청이 한 단계 늦어지지 않게 본체(maplibre_runtime.mts)도 이 파일을 직접 import 한다
import type { Box, LngLatPt } from './motion.mts';

// staleMs: 자리가 이보다 오래되면 흐리게 세운다. 경기는 노선 8개를 도는 데 약 73초라, 갱신이 두 번 빠져도(약 219초) 그대로 두는 길이
// stopMs · meterMs: 정류소 사이를 가는 시간 = stopMs(서고 떠나는 몫) + 거리(m) × meterMs. 경기는 2026-12-29 05~10시 운행 기록
//   (/var/lib/subway-live/bus-gyeonggi · 버스 440대)에 맞춘 값이다 — 나머지 버스로 재면 그린 자리와의 차이 중앙 571 → 168 m
export interface BusRegion { id:string; prefix:string; base:string; staleMs:number; stopMs:number; meterMs:number }
// 지역을 더할 때는 여기에 한 줄(노선 id 앞글자 · 자료 폴더)
export const BUS_REGIONS:readonly BusRegion[] = [
  {id: 'gyeonggi', prefix: 'g', base: '/data/bus/gyeonggi', staleMs: 240000, stopMs: 51000, meterMs: 67},
];
export const busRegionOf = (routeId:string):BusRegion | null => BUS_REGIONS.find(region => routeId.startsWith(region.prefix)) ?? null;

// 정류소(mark)를 since(ms)에 지난 버스가 at(ms)에 있을 자리. 다음 정류소(next)를 지났는지는 소식이 와야 아니 그 앞에서 멈춘다
// (바로 앞까지 붙이면 버스 시트가 그 정류소를 지난 것으로 적는다). next 가 없으면(종점) 그대로 선다
const REGION_SHORT_M = 20;
export const regionLimit = (mark:number, next:number | undefined) => Math.max(mark, (next ?? mark) - REGION_SHORT_M);
export function regionLead({stopMs, meterMs}:Pick<BusRegion, 'stopMs' | 'meterMs'>, mark:number, next:number | undefined, since:number, at:number) {
  const length = Math.max(0, (next ?? mark) - mark);
  return Math.min(regionLimit(mark, next), mark + length * Math.max(0, at - since) / (stopMs + length * meterMs));
}

interface RegionRouteRow { id:string; name:string; type:string; region?:string; start?:string; end?:string }
export interface RegionIndex { routes:RegionRouteRow[]; cell:readonly [number, number]; cells:Record<string, number[]> }
export interface RegionStop { id:string; name:string; lng:number; lat:number }
// points[i] = stops[i] 가 놓인 선의 점 번호. 정류소 순번(stopSequence)은 i + 1
export interface RegionRoute { id:string; name:string; type:string; start?:string; end?:string; path:LngLatPt[]; stops:RegionStop[]; points:number[]; passing:boolean[] }

export function readRegionIndex(raw:unknown):RegionIndex {
  const index = raw as Partial<RegionIndex> & { schemaVersion?:number } | null;
  if (index?.schemaVersion !== 1 || !Array.isArray(index.routes) || !Array.isArray(index.cell) || !index.cells) throw new Error('Unsupported bus region index');
  return {routes: index.routes, cell: index.cell, cells: index.cells};
}

// 노선 파일 → 선 · 정류소. path 는 [경도, 위도, 차, 차, …] 정수(누적합 / 100000), stops 는 [점 번호, 정류소 id, 이름, (지나치기만 하면 1)]
export function readRegionRoute(raw:unknown):RegionRoute {
  const file = raw as { schemaVersion?:number; id:string; name:string; type:string; start?:string; end?:string; path:number[]; stops:[number, string, string, 1?][] } | null;
  if (file?.schemaVersion !== 1 || typeof file.id !== 'string' || !Array.isArray(file.path) || file.path.length < 4 || !Array.isArray(file.stops)) throw new Error('Unsupported bus region route');
  const path:LngLatPt[] = [];
  let lng = 0, lat = 0;
  for (let at = 0; at + 1 < file.path.length; at += 2) {
    lng += file.path[at]!; lat += file.path[at + 1]!;
    path.push([lng / 1e5, lat / 1e5]);
  }
  const stops = file.stops.map(([point, id, name]):RegionStop => {
    const at = path[point];
    if (!at) throw new Error('Unsupported bus region route');
    return {id, name, lng: at[0], lat: at[1]};
  });
  return {id: file.id, name: file.name, type: file.type === 'maeul' ? 'village' : file.type, start: file.start, end: file.end,
    path, stops, points: file.stops.map(stop => stop[0]), passing: file.stops.map(stop => stop[3] === 1)};
}

// 화면에 걸친 칸의 노선 id — 화면 가운데(centre)에 가까운 칸부터(칸 안에서는 목록 차례)
export function regionCandidates(index:RegionIndex, box:Readonly<Box>, centre:Readonly<LngLatPt>):string[] {
  const [tall, wide] = index.cell, centreX = centre[0] / wide - .5, centreY = centre[1] / tall - .5;
  const cells:{ key:string; distance:number }[] = [];
  for (let row = Math.floor(box[1] / tall); row <= Math.floor(box[3] / tall); row++)
    for (let column = Math.floor(box[0] / wide); column <= Math.floor(box[2] / wide); column++)
      cells.push({key: `${row}_${column}`, distance: Math.hypot(column - centreX, row - centreY)});
  cells.sort((first, second) => first.distance - second.distance);
  return [...new Set(cells.flatMap(cell => index.cells[cell.key] ?? []))].flatMap(at => index.routes[at]?.id ?? []);
}

// 화면 안의 점이면 화면 가운데까지의 거리(견주기용), 밖이면 null — 서울 busRoutesNearStops 와 같은 기준을 layer.mts 가 준다
export type Measure = (point:Readonly<LngLatPt>)=>number | null;
// 화면 가운데에서 가장 가까운 정류소까지의 거리 — 화면 안에 서는 정류소가 없으면 null
export function regionRouteRank(route:RegionRoute, measure:Measure):number | null {
  let best:number | null = null;
  route.stops.forEach((stop, at) => {
    const distance = route.passing[at] ? null : measure([stop.lng, stop.lat]);
    if (distance != null && (best == null || distance < best)) best = distance;
  });
  return best;
}

const PICK = 8, FILES_MAX = 40;   // 한 요청 노선 수 · 한 번 고를 때 살펴볼 노선 파일 수(가운데 칸에 노선이 170개인 곳도 화면 안을 지나는 것은 넷 중 하나쯤)
// 화면 안에 서는 노선 최대 8개. ids 는 regionCandidates, load 는 노선 하나를 준다(받은 것은 기억해 둔 것을 — 못 받으면 null). 8개가 모이면 더 받지 않는다
export async function pickRegionRoutes(ids:readonly string[], measure:Measure, load:(id:string)=>Promise<RegionRoute | null>):Promise<RegionRoute[]> {
  const look = ids.slice(0, FILES_MAX), found:{ route:RegionRoute; rank:number }[] = [];
  for (let at = 0; at < look.length && found.length < PICK; at += PICK) {
    for (const route of await Promise.all(look.slice(at, at + PICK).map(load))) {
      const rank = route && regionRouteRank(route, measure);
      if (route && rank != null) found.push({route, rank});
    }
  }
  return found.sort((first, second) => first.rank - second.rank || first.route.id.localeCompare(second.route.id)).slice(0, PICK).map(item => item.route);
}

const FILES_KEEP = 400;   // 기억해 둘 노선 파일 수(지도를 오래 밀고 다녀도 쌓이지 않게 — 오래전에 쓴 것부터 버린다)
// 한 지역의 받기 상태. 서울 몫(layer.mts 의 requested · pollTimer · liveController …)과 따로라, 한쪽이 늦거나 끊겨도 다른 쪽 버스는 그대로다
export class BusRegionFeed {
  readonly region:BusRegion;
  index:RegionIndex | null = null; indexLoading = false; files = new Map<string, RegionRoute>();
  // 지금 주변 노선 묶음과 고른 자리(until: 노선 파일을 못 받았으면 이때 다시 고른다) · 고르는 중인 묶음
  picked:{ at:readonly number[]; zoom:number; ids:string[]; until:number } | null = null; picking:{ at:readonly number[]; zoom:number } | null = null;
  requested:string[] = []; key:string | null = null; mode = 'unavailable'; states:Record<string, { status?:string }> = {};
  pollMs = 30000; rtt = 500; nearbyAt = -Infinity;
  controller:AbortController | null = null; timer:ReturnType<typeof setTimeout> | 0 = 0; retry:ReturnType<typeof setTimeout> | 0 = 0;
  constructor(region:BusRegion) { this.region = region; }
  // 위치 묻기만 멈춘다(노선이 바뀜 · 없음). 노선 파일을 다시 받기로 한 예약은 남긴다
  halt() {
    clearTimeout(this.timer); this.timer = 0;
    this.controller?.abort(); this.controller = null; this.key = null;
  }
  // 모두 멈춘다(화면을 숨김 · 줌을 줄임): 고르던 중이면 남은 노선 파일도 받지 않는다
  stop() { this.halt(); clearTimeout(this.retry); this.retry = 0; this.picking = null; }
  remember(route:RegionRoute) {
    this.files.delete(route.id); this.files.set(route.id, route);
    if (this.files.size > FILES_KEEP) this.files.delete(this.files.keys().next().value!);
  }
}
