// 스토리용 가짜 /api/course 응답(모양은 server/services/course.py `_build` 그대로 — 값은 보기용이다)
// 목록은 문화행사만(2026-11-29 사용자 결정 ←6). 썸네일은 열린데이터광장 sample 응답의 MAIN_IMG 주소(보기용)
import type { CourseResponse } from '../lib/course.mts';
import type { EventsResponse } from '../map/events.mts';

const STATION = { id: 222, name: '강남', lat: 37.4979, lng: 127.0276 };
const ATTRIBUTION = ['서울 열린데이터광장 문화행사 정보(OA-15486)', '서울 열린데이터광장 상권분석 추정매출(OA-15572) · 상권영역'];
const IMG = (id:string) => `https://culture.seoul.go.kr/cmmn/file/getImage.do?atchFileId=${id}&thumb=Y`;

export const SAMPLE_COURSE:CourseResponse = {
  ok: true, station: STATION, updatedAt: '2026-11-29T18:00:00+09:00', attribution: ATTRIBUTION,
  places: [
    { name: '귀를 기울이면 필름 콘서트', kind: 'event', category: '클래식', lat: 37.4991, lng: 127.0262, link: 'https://culture.seoul.go.kr/', source: 'seoul_event', walkMin: 4,
      event: { venue: '강남구민회관 대강당', date: '2026-12-30~2026-12-31', free: false, fee: 'R석 165,000원 / S석 143,000원', image: IMG('ec2dc46c23404497a55e4e7e8f884546') } },
    { name: '겨울 빛 정원 사진전', kind: 'event', category: '전시/미술', lat: 37.4970, lng: 127.0290, link: 'https://culture.seoul.go.kr/', source: 'seoul_event', walkMin: 7,
      event: { venue: '역삼 갤러리', date: '2026-11-20~2026-12-31', free: true, fee: '', image: IMG('63916726906c488cbe08ad40791e8ba8') } },
    { name: '연말 콘서트 [제니스 크리스마스]', kind: 'event', category: '콘서트', lat: 37.4962, lng: 127.0281, link: 'https://culture.seoul.go.kr/', source: 'seoul_event', walkMin: 9,
      event: { venue: '강남 아트홀', date: '2026-12-26', free: false, fee: '일반예매 40,000원', image: IMG('82e85949a4e24c15bfc9647f7712c63c') } },
  ],
  area: { name: '강남역', kind: '발달상권', quarter: '20262', top: ['한식음식점', '커피-음료', '일반의류'], source: 'seoul_area' },
};

// 썸네일 없음 · 못 불러오는 썸네일(숨김) · 링크 없음 · 긴 이름 · 상권 없음(출처도 그만큼만)
export const SAMPLE_COURSE_PAID:CourseResponse = {
  ...SAMPLE_COURSE, area: null, attribution: [ATTRIBUTION[0] ?? ''],
  places: [
    { name: '2026 송년음악회 [One Voice, One Dream]', kind: 'event', category: '국악', lat: 37.4991, lng: 127.0262, link: 'https://example.com/ticket', source: 'seoul_event', walkMin: 9,
      event: { venue: '역삼 아트홀', date: '2026-12-24', free: false, fee: 'S석 50,000원 / A석 30,000원', image: '' } },
    { name: '이름이 아주 아주 길어서 두 줄로 넘어가는 동네 겨울 축제의 이름입니다', kind: 'event', category: '축제-문화/예술', lat: 37.4970, lng: 127.0290, link: '', source: 'seoul_event', walkMin: 12,
      event: { venue: '강남대로 일대', date: '2026-12-20~2026-12-21', free: true, fee: '', image: 'https://example.invalid/broken.jpg' } },
  ],
};

// 지도 문화행사 층용 가짜 GET /api/course/events 응답(강남 · 역삼 둘레 — 값은 보기용)
export const SAMPLE_EVENTS:EventsResponse = {
  ok: true, date: '2026-11-29', updatedAt: '2026-11-29T18:00:00+09:00', attribution: [ATTRIBUTION[0] ?? ''],
  events: [
    { name: '귀를 기울이면 필름 콘서트', category: '클래식', venue: '강남구민회관 대강당', date: '2026-11-29~2026-12-31', free: false, fee: 'R석 165,000원 / S석 143,000원',
      lat: 37.4991, lng: 127.0262, link: 'https://culture.seoul.go.kr/', image: IMG('ec2dc46c23404497a55e4e7e8f884546') },
    { name: '겨울 빛 정원 사진전', category: '전시/미술', venue: '역삼 갤러리', date: '2026-11-20~2026-12-31', free: true, fee: '',
      lat: 37.5022, lng: 127.0398, link: 'https://culture.seoul.go.kr/', image: IMG('63916726906c488cbe08ad40791e8ba8') },
    { name: '연말 콘서트 [제니스 크리스마스]', category: '콘서트', venue: '강남 아트홀', date: '2026-11-29', free: false, fee: '일반예매 40,000원',
      lat: 37.4945, lng: 127.0290, link: 'https://culture.seoul.go.kr/', image: IMG('82e85949a4e24c15bfc9647f7712c63c') },
    { name: '이름이 아주 아주 길어서 두 줄로 넘어가는 동네 겨울 축제의 이름입니다', category: '축제-문화/예술', venue: '강남대로 일대', date: '2026-11-28~2026-11-30', free: true, fee: '',
      lat: 37.4968, lng: 127.0249, link: '', image: '' },
  ],
};
