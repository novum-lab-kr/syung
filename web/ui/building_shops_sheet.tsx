// 건물(또는 지하상가) 가게 목록 — 아래 시트 몸통. 층으로 나누지 않고 이름 차례 한 줄씩(2026-12-16 사용자 A안).
// 모양(2026-12-16 사용자 시안 c · 머리 띠 3안): 머리는 노란 띠 + 오른쪽 아래 층수 건물 그림 · 줄 왼쪽 종류 색 막대 · 이름 둥근 글꼴 · 이름 옆 작은 층 글(확인된 층만 — sortShops) · 지점 오른쪽 · 종류 그림(지도 이름표와 같은 그림) 오른쪽 끝.
// 고르기 · 차례는 ui/building_shops.mts · map/shop_floors.mts sortShops, 여기는 그리기만.
// 머리 이름은 자료의 건물 이름(없으면 비움 — 지어낸 머리말을 쓰지 않는다) · 한 줄은 자료에서 센 가게 수 · 층수. 목록은 .bshop-*(syung.css)
import { render } from 'preact';
import type { ListShop } from '../map/shop_floors.mts';

// floors: 건물 지상 층수(자료 · 모르면 0 — 지하상가도 0 · 0 이면 건물 그림 없음)
export interface BuildingShopsView { title:string; sub:string; floors:number; shops:ListShop[] }
// 종류 색(map/layers.mts addPoiIcons 와 같은 색)
const ICON_COLOR:Record<string, string> = { cafe: '#a0704a', food: '#ee7a35', shop: '#4f86d9', other: '#8b95a1' };

// 종류 그림 — map/layers.mts addPoiIcons 의 캔버스 그림을 SVG 로 옮긴 것(잔 · 포크와 칼 · 쇼핑백 · 창 넷 건물), 바탕 없이 종류 색으로
function ShopIcon({ kind }:{ kind:string }) {
  const ink = ICON_COLOR[kind] ?? ICON_COLOR.other;
  const glyph = (() => {
    if (kind === 'cafe') return <><path d="M3.5 4.5h7v5a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2z" fill={ink} /><path d="M10.6 5.6a1.9 1.9 0 0 1 0 3.8" /></>;
    if (kind === 'food') return <path d="M5.5 3.5v9M4 3.5v3h3v-3M10.5 12.5v-9q2 2 0 5" />;
    if (kind === 'shop') return <><rect x="4" y="6.5" width="8" height="6" rx="1" fill={ink} stroke="none" /><path d="M5.8 6.5a2.2 2.2 0 0 1 4.4 0" /></>;
    return <><rect x="4.5" y="3.5" width="7" height="9" fill={ink} stroke="none" />
      <path d="M6 5h1.5v1.5H6zM8.5 5H10v1.5H8.5zM6 7.5h1.5V9H6zM8.5 7.5H10V9H8.5z" fill="var(--paper)" stroke="none" /></>;
  })();
  return <svg class="bshop-ic" viewBox="3 3 10 10" aria-hidden="true">
    <g fill="none" stroke={ink} stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">{glyph}</g>
  </svg>;
}

// 머리 건물 그림(2026-12-16 사용자 머리 띠 3안): 자료 층수만큼 창 줄(높으면 FACADE_MAX 줄까지 — 그 위는 지붕 쪽을 잘라 그린다) · 띠 아래 변에 붙는다
const FACADE_MAX = 10, FLOOR_PX = 7;
function Facade({ floors }:{ floors:number }) {
  const rows = Math.min(floors, FACADE_MAX), height = rows * FLOOR_PX + 4, cut = floors > FACADE_MAX;
  return <svg class="bshop-facade" viewBox={`0 0 44 ${height}`} style={`height:${height}px`} aria-hidden="true">
    <path d={cut ? `M4 ${height}V3l3-3h30l3 3v${height - 3}` : `M4 ${height}V2h36v${height - 2}`} fill="var(--syung-ink)" />
    {Array.from({ length: rows }, (_, row) => [9, 17, 25, 32].map(left =>
      <rect x={left} y={4 + row * FLOOR_PX} width="4" height="3.4" rx=".6" fill="var(--syung)" opacity={row === rows - 1 ? 1 : .8} />))}
  </svg>;
}

function Header({ view }:{ view:BuildingShopsView }) {
  const named = view.title !== '';
  return <div class={`bshop-head${named ? '' : ' unnamed'}`}>
    <div class="bshop-head-text">
      {named ? <div class="tp-dest">{view.title}</div> : null}
      <div class="tp-now">{view.sub}</div>
    </div>
    {view.floors > 0 ? <Facade floors={view.floors} /> : null}
  </div>;
}

function BuildingShops({ view }:{ view:BuildingShopsView }) {
  return <div class="train-inspect bshop-sheet">
    <Header view={view} />
    <ul class="bshop">
      {view.shops.map(shop => <li style={`--k:${ICON_COLOR[shop.icon] ?? ICON_COLOR.other}`}>
        <span class="bshop-text">
          <span class="bshop-main">
            <b class="bshop-name">{shop.name}</b>
            {shop.floors.length ? <span class="bshop-floor">{shop.floors.join(' · ')}</span> : null}
          </span>
          {shop.branch ? <span class="bshop-branch">{shop.branch}</span> : null}
        </span>
        <ShopIcon kind={shop.icon} />
      </li>)}
    </ul>
  </div>;
}

export const drawBuildingShops = (body:HTMLElement, view:BuildingShopsView):void => render(<BuildingShops view={view} />, body);
export const clearBuildingShops = (body:HTMLElement):void => render(null, body);
