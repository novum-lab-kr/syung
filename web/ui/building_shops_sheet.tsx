// 건물(또는 지하상가) 가게 목록 — 아래 시트 몸통. 층별로 묶고(2026-12-17 사용자 「층별로 정리해줘」) 층 안은 이름 차례 한 줄씩.
// 모양(2026-12-16 사용자 시안 c · 머리 띠는 2026-12-17 8차): 머리는 노란 띠 + 오른쪽 도시 풍경 그림 · 줄 왼쪽 종류 색 막대 · 이름 둥근 글꼴 · 층 제목(모르면 끝의 「층 정보 없음」) · 이름 옆 작은 층 글은 여러 층을 쓰는 가게만 · 지점 오른쪽 · 종류 그림(지도 이름표와 같은 그림) 오른쪽 끝.
// 머리는 제자리고 층별 목록(.bshop-list)만 스크롤한다(2026-12-17 사용자 「상단 타이틀은 고정하고 하단 리스트만 스크롤되게」).
// 고르기 · 차례는 ui/building_shops.mts · map/shop_floors.mts sortShops · groupByFloor, 여기는 그리기만.
// 머리 두 줄은 자료의 건물 이름 · 없으면 용도 · 가게 종류 공통 말 + 자료에서 센 가게 수 · 층수(map/shop_floors.mts headLines). 목록은 .bshop-*(syung.css)
import { render } from 'preact';
import { ShopGlyph } from '../components/shop_glyph.tsx';
import { KoName } from '../components/place_search.tsx';
import { placeLabel, placeWords } from '../lib/place-name.mts';
import { SHOP_COLOR, type ShopIconId } from '../map/shop_kinds.mts';
import type { FloorGroup } from '../map/shop_floors.mts';

// title: 첫 줄(늘 있다) · sub: 둘째 줄(없으면 '') · floors: 건물 지상 층수(자료 · 모르면 0 — 지하상가도 0 · 0 이면 앞 건물 그림 없음) · groups: 층 묶음(label '' 이면 제목 없음)
export interface BuildingShopsView { title:string; sub:string; floors:number; groups:FloorGroup[] }
// 종류 그림 — 지도 이름표와 같은 그림(map/shop_kinds.mts), 바탕 없이 종류 색으로
const colorOf = (kind:string):string => SHOP_COLOR[kind as ShopIconId] ?? SHOP_COLOR.other;
const ShopIcon = ({ kind }:{ kind:string }) => <svg class="bshop-ic" viewBox="-5 -5 10 10" aria-hidden="true"><ShopGlyph kind={kind as ShopIconId} ink={colorOf(kind)} /></svg>;

// 머리 띠 그림(2026-12-17 사용자 확정 — 8차 「나 도시」): 오른쪽 그림 자리(SCENE_W × SCENE_H · 좁으면 왼쪽부터 잘림)에
//  뒤 도시 풍경(뒤 건물 줄 그늘 한 겹 + 앞 낮은 건물 줄 + 보도 — 글 쪽으로 갈수록 노랑 속으로 흐려진다 · syung.css mask) + 앞 민트 건물(자료 층수만큼 창 줄 · FACADE_MAX 까지) · 「슝」 출구 기둥 · 나무.
//  층수를 모르면(0 — 지하상가 포함) 앞 건물 없이 풍경 · 기둥 · 나무만. 그림체 · 색은 타고 가기 풍경(tools/ride_motion/make.mjs · 색 --bs-* syung.css)
const SCENE_W = 320, SCENE_H = 120, GROUND = 117, FACADE_MAX = 10, FLOOR_PX = 7;
const PILLAR_MARK = '슝';   // 기둥 글자 — 브랜드 이름(그림 · aria-hidden 이라 번역하지 않는다)
const PILLAR_LINE = '#00A84D';   // 출구 기둥 위 색(지도 출구 기둥 map/platform.mts 모양 · 2호선 초록 — 시안 그대로)
const WALLS = ['--bs-cream', '--bs-blue', '--bs-pink', '--bs-mint', '--bs-coral'];
const paint = (name:string):string => `var(${name})`;

// 뒤 건물 하나: kind 0 창 칸 · 1 유리 띠 + 안테나 · 2 창 칸 + 물탱크, far 면 그늘 한 겹
function Block({ left, width, height, wall, far, kind }:{ left:number; width:number; height:number; wall:string; far:boolean; kind:number }) {
  const top = GROUND - height, rows = Math.max(0, Math.ceil((height - 16) / 8)), cols = Math.max(0, Math.floor((width - 4) / 10));
  return <>
    <rect x={left} y={top} width={width} height={height + 6} rx="4" fill={paint(wall)} />
    {Array.from({ length: rows }, (_, row) => kind === 1
      ? <rect x={left + 4} y={top + 6 + row * 8} width={width - 8} height="3.4" rx="1.5" fill={paint('--bs-glass')} />
      : Array.from({ length: cols }, (_, col) => <rect x={left + 5 + col * 10} y={top + 6 + row * 8} width="6" height="4" rx="1.2" fill={paint('--bs-win')} />))}
    {kind === 2 ? <rect x={left + width - 14} y={top - 7} width="9" height="7" rx="2" fill={paint('--bs-roof')} /> : null}
    {kind === 1 ? <path d={`M${left + width / 2} ${top}v-10`} stroke={paint('--bs-roof')} stroke-width="2" stroke-linecap="round" /> : null}
    {far ? <rect x={left} y={top} width={width} height={height + 6} rx="4" fill={paint('--bs-shade')} /> : null}
  </>;
}
// 건물 줄 하나(그림 자리 끝까지 되풀이)
function Row({ widths, heights, far, gap, offset }:{ widths:number[]; heights:number[]; far:boolean; gap:number; offset:number }) {
  const blocks:{ left:number; width:number; height:number; wall:string; kind:number }[] = [];
  for (let left = -6 + offset, index = 0; left < SCENE_W; index++) {
    const width = widths[index % widths.length]!;
    blocks.push({ left, width, height: heights[index % heights.length]!, wall: WALLS[(index * 2 + (far ? 1 : 0)) % WALLS.length]!, kind: index % 3 });
    left += width + gap;
  }
  return <>{blocks.map(block => <Block {...block} far={far} />)}</>;
}

// 면 하나(채움 + 같은 색 테두리 — 둥근 모서리) · 그늘 · 빛을 덧칠한 면
const Face = ({ d, fill }:{ d:string; fill:string }) => <path d={d} fill={fill} stroke={fill} stroke-width="1.6" stroke-linejoin="round" />;
const Shaded = ({ d, wall, over }:{ d:string; wall:string; over:string }) => <><Face d={d} fill={paint(wall)} /><Face d={d} fill={paint(over)} /></>;

// 앞 민트 건물(비스듬 입체: 앞면 + 오른쪽 옆면 그늘 + 윗면 빛 · 층마다 창 줄 · 1층 차양 · 옥상 물탱크)
function Apartment({ floors, left, base }:{ floors:number; left:number; base:number }) {
  const width = 44, height = floors * FLOOR_PX + 4, depth = 14, top = base - height, rise = depth * .55, wall = '--bs-mint', side = depth - 6;
  return <>
    <Shaded d={`M${left + width} ${base}V${top}l${depth} -${rise}V${base - rise}z`} wall={wall} over="--bs-shade" />
    <Face d={`M${left} ${base}V${top}h${width}V${base}z`} fill={paint(wall)} />
    <Shaded d={`M${left} ${top}l${depth} -${rise}h${width}l-${depth} ${rise}z`} wall={wall} over="--bs-lit" />
    {Array.from({ length: floors - 1 }, (_, row) => <>
      {[0, 1, 2].map(col => <rect x={left + 6 + col * 12.5} y={top + 5 + row * FLOOR_PX} width="7.5" height="4.4" rx="1.2" fill={paint('--bs-win')} />)}
      <path d={`M${left + width + 3} ${top + 5 + row * FLOOR_PX}l${side} -${side * .55}v3.6l-${side} ${side * .55}z`} fill={paint('--bs-win')} opacity=".55" />
    </>)}
    <rect x={left + 26} y={top - 15} width="11" height="9" rx="2" fill={paint('--bs-roof')} />
    <rect x={left - 1} y={base - 11} width={width + 2} height="4.5" rx="1.5" fill={paint('--bs-red')} />
    <rect x={left + 4} y={base - 5.5} width="20" height="4" rx="1" fill={paint('--bs-win')} />
    <rect x={left + width - 11} y={base - 6.5} width="7" height="6.5" rx="1" fill={paint('--bs-door')} />
  </>;
}
// 「슝」 출구 기둥(지도 출구 기둥 모양: 아래 38 % 회색 · 위 노선 색 · 옆면 그늘 · 뚜껑 빛)
function Pillar({ left, base }:{ left:number; base:number }) {
  const side = 15, tall = 36, dx = 5, dy = 3, split = base - tall * .38, top = base - tall;
  const sideGrey = `M${left + side} ${base}V${split}l${dx} -${dy}V${base - dy}z`, sideColor = `M${left + side} ${split}V${top}l${dx} -${dy}V${split - dy}z`;
  const lid = `M${left} ${top}l${dx} -${dy}h${side}l-${dx} ${dy}z`;
  return <>
    <path d={sideGrey} fill={paint('--bs-grey')} /><path d={sideGrey} fill={paint('--bs-shade')} />
    <path d={sideColor} fill={PILLAR_LINE} /><path d={sideColor} fill={paint('--bs-shade')} />
    <path d={`M${left} ${base}V${split}h${side}V${base}z`} fill={paint('--bs-grey')} />
    <path d={`M${left} ${split}V${top}h${side}V${split}z`} fill={PILLAR_LINE} />
    <path d={lid} fill={PILLAR_LINE} /><path d={lid} fill={paint('--bs-lit')} />
    <text x={left + side / 2} y={top + tall * .42} text-anchor="middle" font-weight="800" font-size="11" fill="#fff">{PILLAR_MARK}</text>
  </>;
}
const Tree = ({ left, base }:{ left:number; base:number }) => <>
  <rect x={left - 1.5} y={base - 12} width="3" height="12" rx="1" fill={paint('--bs-trunk')} />
  <ellipse cx={left} cy={base - 18} rx="9" ry="10" fill={paint('--bs-leaf')} />
  <path d={`M${left} ${base - 28}a9 10 0 0 1 0 20z`} fill={paint('--bs-shade')} />
  <ellipse cx={left - 3} cy={base - 22} rx="3.5" ry="3" fill={paint('--bs-leaf2')} />
</>;

function Scene({ floors }:{ floors:number }) {
  const box = `0 0 ${SCENE_W} ${SCENE_H}`;
  return <span class="bshop-art" aria-hidden="true">
    <svg class="bshop-scene" viewBox={box} preserveAspectRatio="xMaxYMax slice">
      <Row widths={[30, 24, 34, 26]} heights={[96, 80, 104, 88]} far gap={3} offset={4} />
      <Row widths={[28, 36, 24]} heights={[44, 58, 36]} far={false} gap={5} offset={0} />
      <rect x="0" y={GROUND} width={SCENE_W} height={SCENE_H - GROUND} fill={paint('--bs-walk')} />
    </svg>
    <svg viewBox={box} preserveAspectRatio="xMaxYMax slice">
      <g transform={`translate(${SCENE_W - 112} 15)`}>
        {floors > 0 ? <Apartment floors={Math.min(floors, FACADE_MAX)} left={20} base={102} /> : null}
        <Pillar left={floors > 0 ? -2 : 40} base={103} />
        <Tree left={86} base={103} />
      </g>
    </svg>
  </span>;
}

// 건물 이름이 두 줄이면 낮은 머리(60) 안에 다 들어가게 글자를 줄인다(.two · syung.css) — 큰 글자로 재서 정하고, 화면 폭이 바뀌면 다시 잰다
function fitTitle(text:HTMLDivElement | null):(() => void) | void {
  if (!text) return;
  const title = text.querySelector<HTMLElement>('.tp-dest')!;
  const watch = new ResizeObserver(() => {
    text.classList.remove('two');
    text.classList.toggle('two', title.scrollHeight > parseFloat(getComputedStyle(title).lineHeight) * 1.5);
  });
  watch.observe(text);
  return () => watch.disconnect();
}

// 머리 띠(8차): 왼쪽 글 칸(첫 줄 크고 굵게 · 둘째 줄 작고 옅게)과 오른쪽 그림 자리를 떼어 둔다 — 글은 map/shop_floors.mts headLines
function Header({ view }:{ view:BuildingShopsView }) {
  const title = placeWords(view.title);
  return <div class="bshop-head">
    <div class="bshop-head-text" key={view.title} ref={fitTitle}>
      <div class="tp-dest">{title.main}<KoName ko={title.ko} /></div>
      {view.sub ? <div class="tp-now">{view.sub}</div> : null}
    </div>
    <Scene floors={view.floors} />
  </div>;
}

// 외국어 화면: 이름 · 지점은 화면 언어 글, 간판과 맞춰 볼 원문(이름 지점)은 이름 뒤에 한 번
const signName = (shop:{ name:string; branch:string }) => placeWords(`${shop.name} ${shop.branch}`.trim()).ko;

function BuildingShops({ view }:{ view:BuildingShopsView }) {
  return <div class="train-inspect bshop-sheet">
    <Header view={view} />
    <div class="bshop-list">{view.groups.map(group => <section class="bshop-group">
      {group.label ? <h3 class="bshop-level">{group.label}</h3> : null}
      <ul class="bshop">{group.shops.map(shop => <li style={`--k:${colorOf(shop.icon)}`}>
        <span class="bshop-text">
          <span class="bshop-main">
            <b class="bshop-name">{placeLabel(shop.name)}<KoName ko={signName(shop)} /></b>
            {shop.floors.length > 1 ? <span class="bshop-floor">{shop.floors.join(' · ')}</span> : null}
          </span>
          {shop.branch ? <span class="bshop-branch">{placeLabel(shop.branch)}</span> : null}
        </span>
        <ShopIcon kind={shop.icon} />
      </li>)}</ul>
    </section>)}</div>
  </div>;
}

export const drawBuildingShops = (body:HTMLElement, view:BuildingShopsView):void => render(<BuildingShops view={view} />, body);
export const clearBuildingShops = (body:HTMLElement):void => render(null, body);
