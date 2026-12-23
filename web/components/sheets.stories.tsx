// 역 시트 · 열차 시트 스토리. 시트 스타일(.sheet …) 안에서 보이도록 아래 시트 틀에 넣는다. 라이트 · 다크는 위 막대 '테마'
import type { Meta, StoryObj } from '@storybook/preact-vite';
import type { ComponentChildren } from 'preact';
import { courseView } from '../lib/course.mts';
import type { CourseView } from '../lib/course.mts';
import { seatPickerHTML, seatLabel } from '../modes/coaster/first_person.mts';
import { eventModalView, eventRows, eventRowView } from '../map/events.mts';
import type { EventKind } from '../map/events.mts';
import { EventModal } from './event_modal.tsx';
import { EventList } from './event_list.tsx';
import type { EventListState, ListTab } from './event_list.tsx';
import { funPlaceRowView } from '../map/fun_places.mts';
import type { SightGroup } from '../map/fun_places.mts';
import { Course } from './station_sheet.tsx';
import { SAMPLE_COURSE, SAMPLE_COURSE_PAID, SAMPLE_EVENTS } from './sample_course.mts';
import { SheetFrame } from './sheet_frame.tsx';
import { StationSheet } from './station_sheet.tsx';
import type { ArrivalCard, StationChip, StationSheetState } from './station_sheet.tsx';
import { focusFirst } from './story_state.mts';
import { TRAIN_SHEET_CSS, TrainSheet } from './train_sheet.tsx';
import type { TrainSheetProps } from './train_sheet.tsx';

const meta:Meta = { title: '컴포넌트/역 · 열차 시트' };
export default meta;

const LINE2 = '#00a84d', NEW = '#d4003b';
const CHIPS:StationChip[] = [{ name: '2호선', color: LINE2 }, { name: '신분당선', color: NEW }];
const CARDS:ArrivalCard[] = [
  { line: '2호선', direction: '내선', toward: '역삼 방면', color: LINE2, rows: [{ text: '곧 도착', destination: '성수', express: false, last: false }, { text: '3분 후', destination: '잠실', express: false, last: false }] },
  { line: '신분당선', direction: '상행', toward: '', color: NEW, rows: [{ text: '5분 후', destination: '신사', express: true, last: false }, { text: '12분 후', destination: '신사', express: false, last: true }] },
];
const EXITS = [{ ref: '1', wheelchair: false }, { ref: '2', wheelchair: true }, { ref: '10-1', wheelchair: false }];
const LONG = '이름이 아주 아주 아주 길어서 한 줄에 다 들어가지 않는 경우의 제목입니다';

const Sheet = ({ children, follow }:{ children:ComponentChildren; follow?:boolean }) =>
  <div class="sb-stage"><style>{TRAIN_SHEET_CSS}</style><section class="sheet open" aria-label="상세 정보"><SheetFrame followHidden={!follow}>{children}</SheetFrame></section></div>;
const Station = ({ state, name = '강남', exits = EXITS, course }:{ state:StationSheetState; name?:string; exits?:typeof EXITS; course?:CourseView | null }) =>
  <Sheet><StationSheet name={name} chips={CHIPS} exits={exits} state={state} course={course} /></Sheet>;
const READY:StationSheetState = { kind: 'ready', time: '08:12', cards: CARDS };

export const 역_받음:StoryObj = { name: '역 시트 · 도착 정보', render: () => <Station state={READY} /> };
export const 역_받는중:StoryObj = { name: '역 시트 · 불러오는 중', render: () => <Station state={{ kind: 'loading', rows: 3 }} /> };
export const 역_실패:StoryObj = { name: '역 시트 · 못 받음', render: () => <Station state={{ kind: 'failed' }} /> };
export const 역_빈:StoryObj = { name: '역 시트 · 곧 오는 열차 없음', render: () => <Station state={{ kind: 'ready', time: '01:30', cards: [] }} exits={[]} /> };
export const 역_출구없음:StoryObj = { name: '역 시트 · 출구 자료 없음', render: () => <Station state={READY} exits={[]} /> };
export const 역_긴이름:StoryObj = { name: '역 시트 · 긴 이름', render: () => <Station state={READY} name={LONG} /> };
// 오늘 뭐 하지?(가짜 /api/course 응답 — 서버 머지 전 시안)
export const 역_갈곳:StoryObj = { name: '역 시트 · 오늘 뭐 하지?', render: () => <Station state={READY} course={courseView(SAMPLE_COURSE)} /> };
export const 역_갈곳_유료:StoryObj = { name: '역 시트 · 오늘 뭐 하지? · 유료 행사 · 링크 없음', render: () => <Station state={READY} exits={[]} course={courseView(SAMPLE_COURSE_PAID)} /> };
// 문화행사 자세히 보기 모달(목록 줄 · 지도 점 — 가짜 /api/course/events 응답)
const ModalStory = ({ index }:{ index:number }) => { const event = SAMPLE_EVENTS.events[index]; return <div class="sb-stage">{event && <EventModal view={eventModalView(event)} onRoute={() => {}} onClose={() => {}} />}</div>; };
export const 행사_모달:StoryObj = { name: '문화행사 모달 · 그림', render: () => <ModalStory index={0} /> };
export const 행사_모달_그림없음:StoryObj = { name: '문화행사 모달 · 그림 없음 · 링크 없음 · 긴 이름', render: () => <ModalStory index={3} /> };
// 오늘 문화행사 목록(상단 줄 「문화 · 명소」 칸을 켜면 · 제목 · 종류 줄은 고정): 시청 근처에서 가까운 차례
const listRows = ():EventListState => { const rows = eventRows(SAMPLE_EVENTS, { lat: 37.5657, lng: 126.9769 }); return { kind: 'rows', rows: rows.map(row => ({ i: row.i, place: eventRowView(row) })), filtered: false }; };
const ListStory = ({ state, kind = 'all', tab = 'events', group = 'all' }:{ state:EventListState; kind?:EventKind; tab?:ListTab; group?:SightGroup }) =>
  <div class="sb-stage"><section class="sheet event-sheet open" style="height:44%" aria-label="문화 · 명소"><EventList tab={tab} onTab={() => {}} state={state} kind={kind} onKind={() => {}} group={group} onGroup={() => {}} onPick={() => {}} /></section></div>;
export const 행사_목록:StoryObj = { name: '문화 · 명소 목록 · 가까운 차례', render: () => <ListStory state={listRows()} /> };
export const 행사_목록_받는중:StoryObj = { name: '문화 · 명소 목록 · 받는 중', render: () => <ListStory state={{ kind: 'loading' }} /> };
export const 행사_목록_못받음:StoryObj = { name: '문화 · 명소 목록 · 못 받음', render: () => <ListStory state={{ kind: 'failed' }} /> };
export const 행사_목록_없음:StoryObj = { name: '문화 · 명소 목록 · 오늘 0곳', render: () => <ListStory state={{ kind: 'rows', rows: [], filtered: false }} /> };
export const 행사_목록_분류없음:StoryObj = { name: '문화 · 명소 목록 · 고른 분류 0곳', render: () => <ListStory state={{ kind: 'rows', rows: [], filtered: true }} kind="film" /> };
// 명소 탭: 종류 줄(전체 + 다섯 묶음) · 줄 모양은 행사와 같다
const SIGHTS:EventListState = { kind: 'rows', filtered: false, rows: [
  { id: 'hp-1', kind: 'heritage_site', name: '덕수궁', lat: 37.5658, lng: 126.9752, thumbnail: '' },
  { id: 'hp-2', kind: 'market', name: '남대문시장', lat: 37.5592, lng: 126.9777, thumbnail: '' },
].map((place, i) => ({ i, ...funPlaceRowView({ i, place, metres: 150 + i * 600 }) })) };
export const 명소_목록:StoryObj = { name: '문화 · 명소 목록 · 명소 탭', render: () => <ListStory tab="sights" state={SIGHTS} /> };
export const 명소_목록_분류없음:StoryObj = { name: '문화 · 명소 목록 · 고른 명소 종류 0곳', render: () => <ListStory tab="sights" group="history" state={{ kind: 'rows', rows: [], filtered: true }} /> };
export const 명소_목록_받는중:StoryObj = { name: '문화 · 명소 목록 · 명소 받는 중', render: () => <ListStory tab="sights" state={{ kind: 'loading' }} /> };
export const 명소_목록_못받음:StoryObj = { name: '문화 · 명소 목록 · 명소 못 받음', render: () => <ListStory tab="sights" state={{ kind: 'failed' }} /> };
// 길찾기 결과의 도착역 근처(ui/journey_sheet.tsx Near 와 같은 모양)
const nearCourse = courseView(SAMPLE_COURSE);
export const 길찾기_도착역_근처:StoryObj = { name: '길찾기 결과 · 도착역 근처 오늘 뭐 하지?', render: () => <Sheet><div class="journey done"><div class="station-sheet jnear">{nearCourse && <Course course={nearCourse} where="시청역 근처" />}</div></div></Sheet> };
export const 역_포커스:StoryObj = { name: '역 시트 · 단추 포커스', render: () => <div ref={box => box?.querySelector<HTMLElement>('.st-journey button')?.focus()}><Station state={READY} /></div> };

const RAW = { station: '강남', status: '진입', direction: '내선', destination: '성수', recorded: '08:12:04', ageSec: 18, fetched: '08:12:20' };
const TRAIN:TrainSheetProps = { color: LINE2, line: '2호선', trainNo: '2214', express: false, last: false, dest: '성수행', now: '강남 진입 중', ride: null, raw: RAW };
const Train = (props:Partial<TrainSheetProps>) => <Sheet follow><TrainSheet {...TRAIN} {...props} /></Sheet>;
const SEAT = { car: 1, row: 1, side: -1 } as const;

export const 열차_기본:StoryObj = { name: '열차 시트 · 기본', render: () => <Train /> };
export const 열차_급행막차:StoryObj = { name: '열차 시트 · 급행 · 막차', render: () => <Train express last /> };
export const 열차_행선지없음:StoryObj = { name: '열차 시트 · 행선지 정보 없음', render: () => <Train dest="행선지 정보 없음" raw={{ ...RAW, destination: '-', recorded: '-' }} /> };
export const 열차_긴이름:StoryObj = { name: '열차 시트 · 긴 이름', render: () => <Train dest={LONG} now={LONG} /> };
export const 열차_타기:StoryObj = { name: '열차 시트 · 롤코 자리 고르기', render: () => <Train ride={{ seatsHTML: seatPickerHTML(4, 6, SEAT), goLabel: `${seatLabel(SEAT)}에 타기` }} /> };
export const 열차_타기포커스:StoryObj = { name: '열차 시트 · 타기 단추 포커스', render: () => <div ref={box => box?.querySelector<HTMLElement>('.ride-go')?.focus()}><Train ride={{ seatsHTML: seatPickerHTML(4, 6, SEAT), goLabel: `${seatLabel(SEAT)}에 타기` }} /></div> };
export const 시트_포커스틀:StoryObj = { name: '열차 시트 · 손잡이 포커스', render: () => <div ref={focusFirst}><Train /></div> };
