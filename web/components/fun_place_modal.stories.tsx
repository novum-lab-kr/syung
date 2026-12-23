// 즐길 곳 자세히 보기 창(가짜 자료): 받는 중 · 다 받음 · 긴 소개 · 소개 없음 · 못 받음
import { FunPlaceModal } from './fun_place_modal.tsx';
import type { FunPlaceView } from '../map/fun_places.mts';

export default { title: '컴포넌트/즐길 곳 창' };
const view:FunPlaceView = { name: '남산서울타워', kind: 'landmark', address: '서울특별시 용산구 남산공원길 105', overview: '남산 위에 있는 전망대예요. 서울 시내를 둘러볼 수 있어요.', homepage: 'https://example.com', image: '', source: '한국관광공사 TourAPI', state: 'ready' };
const Shown = (props:Partial<FunPlaceView>) => <FunPlaceModal view={{ ...view, ...props }} onRoute={() => {}} onClose={() => {}} />;
export const Ready = { name: '다 받음', render: () => <Shown /> };
export const Long = { name: '긴 소개(글만 스크롤)', render: () => <Shown overview={view.overview.repeat(12)} /> };
export const Bare = { name: '소개 · 홈페이지 없음', render: () => <Shown overview="" homepage="" /> };
export const Others = { name: '겹친 곳', render: () => <FunPlaceModal view={{ ...view, overview: view.overview.repeat(12) }} others={[{ id: 'a', name: '남산공원', kind: 'park' }, { id: 'b', name: '남산', kind: 'nature' }]} onRoute={() => {}} onClose={() => {}} /> };
export const Loading = { name: '받는 중', render: () => <Shown address="" overview="" homepage="" state="loading" /> };
export const Failed = { name: '못 받음', render: () => <Shown address="" overview="" homepage="" state="failed" /> };
