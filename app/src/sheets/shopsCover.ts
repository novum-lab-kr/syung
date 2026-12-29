// 건물 가게 목록(웹 지도가 그리는 시트)이 앱 시트를 잠깐 가렸다 되돌리는 규칙. 화면(app/index.tsx · JourneySheet.tsx)이 쓰고 node 시험이 그대로 돌린다(타입만 import).
import type { BusSelection, StationInfo, TrainInfo } from '../map/bridge';
import type { BusSheetView } from './types';
import type { JourneyStart, SearchState } from './JourneySheet';
import type { MapPoint } from './MapPointSheet';

export type Selected =
  | { kind: 'station'; station: StationInfo; found?: string }   // found: 검색 막대에서 고른 역이면 그때 검색어(‹ 로 그 목록에 돌아간다)
  | { kind: 'train'; train: TrainInfo }
  | { kind: 'bus'; view: BusSheetView; selection: BusSelection }
  | { kind: 'journey'; initial?: JourneyStart; ticketId?: number; find?: string }   // ticketId: 출발 전 알림을 눌러 온 승차권 · find: 지도 아래 검색 막대로 연 역 · 장소 검색(처음 검색어)
  // 지도 빈 자리 길게 누름(다리 mapLongPress) — 출발 · 도착을 묻는 작은 시트
  | { kind: 'mapPoint'; at: MapPoint }
  // 건물 가게 목록(다리 shopsOpened) — 시트는 웹 지도가 그리고 앱은 제 시트 · 길찾기 단추만 치운다. half: 가린 길찾기의 한쪽만 정한 검색(닫히면 되돌린다)
  | { kind: 'shops'; half: JourneyStart | null }
  | null;

// 가게 목록이 열림: 다른 건물로 바뀔 때도 또 온다(이미 가게면 그대로 — 되돌릴 검색을 잃지 않게)
export function coverByShops(current: Selected, half: JourneyStart | null): Selected {
  return current?.kind === 'shops' ? current : { kind: 'shops', half: current?.kind === 'journey' ? half : null };
}

// 시트를 닫은 뒤 보일 것: 길찾기 중이면 길찾기 목록 · 가게 목록이 한쪽만 정한 검색을 가렸으면 그 검색 · 아니면 없음(길찾기 단추)
export function afterClose(current: Selected, journeyOn: boolean): Selected {
  if (journeyOn) return { kind: 'journey' };
  return current?.kind === 'shops' && current.half ? { kind: 'journey', initial: current.half } : null;
}

// 되돌릴 검색: 경로를 찾기 전(routed 아님) 한쪽만 정해진 검색이면 그 끝과 반대쪽에 입력하던 검색어까지
export function heldSearch(search: SearchState, place: Omit<JourneyStart['place'], 'name'> | null, routed: boolean, station: StationInfo | null): JourneyStart | null {
  const { fixed, query } = search;
  if (!fixed || !place || routed) return null;
  return { end: fixed.end, place: { ...place, name: fixed.name }, query, ...(station ? { station } : {}) };
}

// 그 시작값으로 여는 검색 화면
export function searchOf(start: JourneyStart): SearchState {
  return { which: start.end === 'from' ? 'to' : 'from', query: start.query ?? '', fixed: { end: start.end, name: start.place.name } };
}

// 열자마자 경로를 찾을지: 도착이 정해졌고 출발이 내 위치면 바로. 되돌린 검색(query 있음)은 출발을 고르던 중이라 찾지 않는다
export function startsRoute(start: JourneyStart, fromHere: boolean): boolean {
  return start.end === 'to' && fromHere && start.query === undefined;
}
