// 층 거르기(시안 A): 건물(또는 지하상가) 가게를 층별로 — 아래 시트 몸통. 고르기 · 묶기는 ui/building_shops.mts · map/shop_floors.mts, 여기는 그리기만.
// 머리(이름 · 한 줄)는 다른 시트와 같은 class(.tp-dest · .tp-now) — 층 묶음은 .bshop-*(syung.css)
import { render } from 'preact';
import type { FloorGroup } from '../map/shop_floors.mts';

export interface BuildingShopsView { title:string; sub:string; groups:FloorGroup[] }
// 종류 아이콘 원판 색(map/layers.mts addPoiIcons 와 같은 색)
const ICON_COLOR:Record<string, string> = { cafe: '#a0704a', food: '#ee7a35', shop: '#4f86d9', other: '#8b95a1' };

function BuildingShops({ view }:{ view:BuildingShopsView }) {
  return <>
    <div class="tp-dest">{view.title}</div>
    <div class="tp-now">{view.sub}</div>
    <div class="bshop">
      {view.groups.map(group => <section class={`bshop-floor ${group.kind}`}>
        <h3><b>{group.label}</b><span>{group.shops.length}</span></h3>
        <ul>{group.shops.map(shop => <li><i style={`--c:${ICON_COLOR[shop.icon] ?? ICON_COLOR.other}`}></i>{shop.name}</li>)}</ul>
      </section>)}
    </div>
  </>;
}

export const drawBuildingShops = (body:HTMLElement, view:BuildingShopsView):void => render(<BuildingShops view={view} />, body);
export const clearBuildingShops = (body:HTMLElement):void => render(null, body);
