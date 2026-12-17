// 가게 종류 그림(map/shop_kinds.mts SHOP_GLYPH)의 SVG 판 — 건물 목록 · 상단 줄이 쓴다. 가운데가 0,0(부르는 쪽이 viewBox 를 -5 ~ 5 쯤으로 잡는다)
import { SHOP_GLYPH, type ShopIconId } from '../map/shop_kinds.mts';

export const ShopGlyph = ({ kind, ink }:{ kind:ShopIconId; ink:string }) => <g fill="none" stroke={ink} stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
  {(SHOP_GLYPH[kind] ?? SHOP_GLYPH.other).map(part => part.text
    ? <text y=".4" fill={ink} stroke="none" font-size={part.size} font-weight="800" font-family="system-ui,sans-serif" text-anchor="middle" dominant-baseline="central">{part.text}</text>
    : <path d={part.d} {...(part.fill ? { fill: ink, 'fill-rule': 'evenodd' as const, stroke: 'none' } : {})} />)}
</g>;
