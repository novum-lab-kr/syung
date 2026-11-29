// 지도 문화행사 층에서 누른 행사 하나의 작은 정보창(아래 시트 몸통). 카드 모양은 역 정보창 「오늘 뭐 하지?」 카드 그대로(station_sheet.tsx CoursePlaceCard).
// 글자 만들기는 map/events.mts `eventCardView` — 이 파일은 그리기만. 시트 열기 · 닫기는 본체(openSheetView).
import { render } from 'preact';
import type { CoursePlaceView } from '../lib/course.mts';
import { CoursePlaceCard } from './station_sheet.tsx';

export const EventSheet = ({ place }:{ place:CoursePlaceView }) =>
  <div class="train-inspect station-sheet event-sheet"><div class="course"><h3 class="course-h"><span>문화행사</span></h3><CoursePlaceCard place={place} /></div></div>;

export const drawEventSheet = (body:HTMLElement, place:CoursePlaceView):void => render(<EventSheet place={place} />, body);
export const clearEventSheet = (body:HTMLElement):void => render(null, body);
