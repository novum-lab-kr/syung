// 혼잡도 글 한 줄(서울 실시간 도시데이터): 색 점 + 장소 이름 · 단계. 그릴 거리는 map/crowd.mts(crowdNowView · crowdArriveView)가 만든다 — 없으면(자료 없음) 부르는 쪽이 안 그린다.
// 점 색은 지도 혼잡 층과 같은 색(syung.css --crowd-0~3 · 라이트 · 다크)
import type { CrowdArriveView, CrowdNowView } from '../map/crowd.mts';

const Dot = ({ level }:{ level:number }) => <i style={`--c:var(--crowd-${level})`} aria-hidden="true"></i>;

// 역 시트 · 장소 카드: 「● 광화문·덕수궁 지금 보통 · 18시부터 약간 붐빔」
export function CrowdNowLine({ view }:{ view:CrowdNowView }) {
  return <p class="crowd-line"><Dot level={view.level} /><span><b>{view.name}</b> 지금 <b>{view.levelName}</b>{view.next && ` · ${view.next}`}</span></p>;
}

// 길찾기 경로 카드: 「● 18시쯤 도착 · 광화문·덕수궁 약간 붐빔」
export function CrowdArriveLine({ view }:{ view:CrowdArriveView }) {
  return <p class="crowd-line row"><Dot level={view.level} /><span>{view.hour}시쯤 도착 · {view.name} <b>{view.levelName}</b></span></p>;
}
