// 혼잡도 글 한 줄(서울 실시간 도시데이터): 색 점 + 장소 이름 · 단계. 그릴 거리는 map/crowd.mts(crowdNowView · crowdArriveView)가 만든다 — 없으면(자료 없음) 부르는 쪽이 안 그린다.
// 점 색은 지도 혼잡 층과 같은 색(syung.css --crowd-0~3 · 라이트 · 다크) · 지도 범례 · 누른 영역 말풍선도 여기
import { render } from 'preact';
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

// 지도 범례(지도 위 단추 묶음 아래 한 줄): 칠한 색의 뜻 — 「● 약간 붐빔 ● 붐빔 · 서울시 실시간」. 보일지는 map/crowd.mts(onLegend)가 정한다
export function CrowdLegend() {
  return <p class="crowd-legend-line"><span><Dot level={2} />약간 붐빔</span><span><Dot level={3} />붐빔</span><span class="src">· 서울시 실시간</span></p>;
}

// 칠한 영역을 누르면 그 자리 위 말풍선(역 시트 · 장소 카드와 같은 한 줄). view 가 없으면 비운다
export function drawCrowdTip(box:HTMLElement, view:CrowdNowView | null, at?:{ x:number; y:number }) {
  box.hidden = !view;
  render(view ? <CrowdNowLine view={view} /> : null, box);
  if (!view || !at) return;
  // 화면 끝에서 잘리지 않게 말풍선만 안쪽으로 밀고 꼬리는 누른 자리에 둔다
  const half = box.offsetWidth / 2, width = box.parentElement?.clientWidth ?? 0;
  const left = Math.max(half + 8, Math.min(at.x, width - half - 8));
  box.style.left = `${left}px`; box.style.top = `${at.y}px`;
  box.style.setProperty('--tail', `${at.x - left}px`);
}
