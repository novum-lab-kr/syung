// 가게 종류 14칸(2026-12-17 사용자 「그자리에 이 카테고리를 선택해서 그카테고리만 볼수있게」 · 「그냥 아이콘 카테고리명만」): 이름 · 색 · 그림 · 어느 가게가 그 종류인가.
// 지도 아이콘(map/layers.mts poi-<종류>) · 상가정보 층(map/shops.mts) · 건물 목록(ui/building_shops_sheet.tsx) · 상단 줄(components/kind_bar.tsx)이 같은 표를 쓴다.
// 셈만 둔다(Node 시험이 읽는다). 다른 화면 파일을 import 하지 않는다(본체가 같은 단계에서 요청)
import type { ExpressionSpecification } from 'maplibre-gl';
import { tr } from '../i18n/index.mts';

type Expr = ExpressionSpecification;
// 칸 차례 그대로. 앱 다리 setShopKind 의 값도 이 id(ui/app_bridge.mts SHOP_KIND_IDS — 시험이 맞춰 본다)
export const SHOP_KINDS = [
  { id: 'food', name: tr('음식점') }, { id: 'cafe', name: tr('카페') }, { id: 'bar', name: tr('술집') }, { id: 'conv', name: tr('편의점') },
  { id: 'clothes', name: tr('옷') }, { id: 'shop', name: tr('쇼핑') }, { id: 'beauty', name: tr('미용') }, { id: 'hospital', name: tr('병원') },
  { id: 'pharmacy', name: tr('약국') }, { id: 'gym', name: tr('운동') }, { id: 'edu', name: tr('학원') }, { id: 'bank', name: tr('은행') },
  { id: 'estate', name: tr('부동산') }, { id: 'lodging', name: tr('숙박') },
] as const;
export type ShopKind = typeof SHOP_KINDS[number]['id'];
export type ShopIconId = ShopKind | 'other';   // other: 어느 칸에도 안 드는 곳(전체일 때만 보인다)

// 원판 색(지도 · 목록 · 상단 줄 같은 값)
export const SHOP_COLOR:Record<ShopIconId, string> = {
  food: '#ee7a35', cafe: '#a0704a', bar: '#d09000', conv: '#1b9fbd', clothes: '#5868d8', shop: '#4f86d9', beauty: '#e56aa6', hospital: '#e0485c',
  pharmacy: '#2f9e6e', gym: '#34465a', edu: '#7a9a2c', bank: '#2f5597', estate: '#5c7f8c', lodging: '#8a68c8', other: '#8b95a1',
};

// 그림: 원판 가운데가 0,0 · 16칸 기준 흰 조각(선 굵기 1.3) — 지도는 캔버스(Path2D), 목록 · 상단 줄은 SVG 로 같은 조각을 그린다.
//  d 는 선 · fill 이면 채움 · text 는 글자(편의점 24 · 은행 ₩). 구멍은 evenodd
export interface ShopGlyphPart { d?:string; fill?:boolean; text?:string; size?:number }
const round = (x:number, y:number, radius:number):string => `M${x - radius} ${y}a${radius} ${radius} 0 1 0 ${radius * 2} 0a${radius} ${radius} 0 1 0 ${-radius * 2} 0z`;
const rect = (x:number, y:number, width:number, height:number):string => `M${x} ${y}h${width}v${height}h${-width}z`;
export const SHOP_GLYPH:Record<ShopIconId, readonly ShopGlyphPart[]> = {
  cafe: [{ d: 'M-4.5 -3.5h7v5a2 2 0 0 1 -2 2h-3a2 2 0 0 1 -2 -2z', fill: true }, { d: 'M2.6 -2.4a1.9 1.9 0 0 1 0 3.8' }],   // 잔
  food: [{ d: 'M-2.5 -4.5v9M-4 -4.5v3h3v-3M2.5 4.5v-9Q4.5 -2.5 2.5 .5' }],   // 포크 · 칼
  shop: [{ d: 'M-3 -1.5h6a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-6a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1z', fill: true }, { d: 'M-2.2 -1.5a2.2 2.2 0 0 1 4.4 0' }],   // 쇼핑백
  hospital: [{ d: rect(-1.5, -4.5, 3, 9) + rect(-4.5, -1.5, 3, 3) + rect(1.5, -1.5, 3, 3), fill: true }],   // 십자
  pharmacy: [{ d: 'M1.84 -4.95a2.2 2.2 0 0 1 3.11 3.11l-6.79 6.79a2.2 2.2 0 0 1 -3.11 -3.11z' }, { d: 'M-1.56 -1.56l3.12 3.12l-3.4 3.39a2.2 2.2 0 0 1 -3.11 -3.11z', fill: true }],   // 알약(반쪽 채움)
  lodging: [{ d: 'M-4.5 -3.5v7M4.5 1.5v2' }, { d: 'M-4.5 -.5h7.5a1.5 1.5 0 0 1 1.5 1.5v1h-9z' + round(-2.3, -2.2, 1.2), fill: true }],   // 침대
  bar: [{ d: 'M-3 -3h4a1 1 0 0 1 1 1v5.5a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-5.5a1 1 0 0 1 1 -1z', fill: true }, { d: 'M2 -1.6a2.1 2.1 0 0 1 0 4.2' },
    { d: round(-3, -3.2, 1.4), fill: true }, { d: round(-1, -3.2, 1.4), fill: true }, { d: round(1, -3.2, 1.4), fill: true }],   // 맥주잔
  conv: [{ text: '24', size: 6.6 }],
  clothes: [{ d: 'M-1.8 -4L-5 -2L-3.8 .4L-2.8 0V4.3H2.8V0L3.8 .4L5 -2L1.8 -4L0 -2.6z', fill: true }],   // 윗옷
  beauty: [{ d: round(-2.6, 3, 1.5) + round(2.6, 3, 1.5) + 'M-1.8 1.8L2.6 -4.5M1.8 1.8L-2.6 -4.5' }],   // 가위
  gym: [{ d: rect(-3, -.7, 6, 1.4) + rect(-4.1, -3.5, 1.8, 7) + rect(2.3, -3.5, 1.8, 7) + rect(-5.6, -2, 1.2, 4) + rect(4.4, -2, 1.2, 4), fill: true }],   // 아령
  edu: [{ d: 'M0 -4L5.2 -1.4L0 1.2L-5.2 -1.4z', fill: true }, { d: 'M-3 .6V2.8L0 4L3 2.8V.6' }],   // 학사모
  bank: [{ text: '₩', size: 8.5 }],
  estate: [{ d: 'M0 -4.8L5 -.4H3.6V4H1.1V1H-1.1V4H-3.6V-.4H-5z', fill: true }],   // 집(문 구멍)
  other: [{ d: 'M-3.5 -4.5h7v9h-7zM-2 -3v1.5h1.5v-1.5zM.5 -3v1.5h1.5v-1.5zM-2 -.5v1.5h1.5v-1.5zM.5 -.5v1.5h1.5v-1.5z', fill: true }],   // 건물(창 넷)
};

// ---- 공공 상가정보(칸 cat 대분류 2자 · kind 소분류 6자) → 종류. 좁은 것부터 본다: JS 판과 지도 식이 같은 표(SHOP_RULES)를 차례대로 쓴다.
//  카페(카페 · 빵 · 아이스크림 — OSM cafe 와 같은 묶음) · 병의원(Q101 병원 · Q102 의원 — Q104 심리상담 · 안마는 그 밖) · 운동(R103 · 태권도 같은 P10601 · P10603 — 교육 P1 보다 먼저)
const SHOP_RULES:readonly (readonly [size:2 | 4 | 6, codes:readonly string[], kind:ShopKind])[] = [
  [6, ['I21201', 'I21001', 'I21008'], 'cafe'], [6, ['G21501'], 'pharmacy'], [6, ['G20405'], 'conv'], [6, ['P10601', 'P10603'], 'gym'],
  [4, ['Q101', 'Q102'], 'hospital'], [4, ['S207'], 'beauty'], [4, ['G209'], 'clothes'], [4, ['R103'], 'gym'], [4, ['I211'], 'bar'],
  [2, ['P1'], 'edu'], [2, ['L1'], 'estate'],
];
const CAT_KIND:readonly (readonly [cat:string, kind:ShopKind])[] = [['I1', 'lodging'], ['I2', 'food'], ['G2', 'shop']];
export function shopIcon(props:Readonly<Record<string, unknown>>):ShopIconId {
  const code = typeof props.kind === 'string' ? props.kind : '';
  return SHOP_RULES.find(([size, codes]) => codes.includes(code.slice(0, size)))?.[2] ?? CAT_KIND.find(([cat]) => cat === props.cat)?.[1] ?? 'other';
}
const CODE:Expr = ['coalesce', ['get', 'kind'], ''];
export const SHOP_ICON_EXPR = ['case',
  ...SHOP_RULES.flatMap(([size, codes, kind]) => [['in', ['slice', CODE, 0, size], ['literal', codes]], kind]),
  ...CAT_KIND.flatMap(([cat, kind]) => [['==', ['get', 'cat'], cat], kind]), 'other'] as unknown as Expr;   // (펼친 목록은 case 의 짝 꼴을 타입이 못 따라간다)

// ---- 바탕 지도(OpenMapTiles poi: class · subclass) → 종류. subclass 로 갈리는 것(편의점 · 부동산 · 미용실)을 먼저
const OSM_SUB:Readonly<Record<string, ShopKind>> = { convenience: 'conv', estate_agent: 'estate', beauty: 'beauty' };
const OSM_CLASS:readonly (readonly [kind:ShopKind, classes:readonly string[]])[] = [
  ['cafe', ['cafe', 'bakery', 'ice_cream']], ['food', ['restaurant', 'fast_food']], ['bar', ['bar', 'beer']], ['beauty', ['hairdresser']], ['clothes', ['clothing_store', 'shoe']], ['bank', ['bank']],
  ['shop', ['shop', 'grocery', 'convenience', 'butcher', 'alcohol_shop', 'jewelry', 'furniture', 'florist', 'hardware', 'mobile_phone', 'music', 'optician', 'toys', 'books', 'gift', 'electronics', 'sports', 'cosmetics']],
  ['hospital', ['hospital', 'doctors', 'dentist']], ['pharmacy', ['pharmacy']], ['lodging', ['lodging']],
];
export function osmKind(cls:unknown, sub:unknown):ShopIconId {
  const bySub = typeof sub === 'string' && Object.hasOwn(OSM_SUB, sub) ? OSM_SUB[sub] : undefined;
  return bySub ?? OSM_CLASS.find(([, classes]) => classes.includes(String(cls)))?.[0] ?? 'other';
}
export const OSM_ICON_EXPR = ['match', ['coalesce', ['get', 'subclass'], ''], ...Object.entries(OSM_SUB).flat(),
  ['match', ['coalesce', ['get', 'class'], ''], ...OSM_CLASS.flatMap(([kind, classes]) => [[...classes], kind]), 'other']] as unknown as Expr;
