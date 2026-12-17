// 가게 종류 그림: 지도 이름표 · 웹 상단 줄과 같은 색 · 같은 조각(web/map/shop_kinds.mts — 가운데 0,0 · 16칸)을 SVG 로 그린다.
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';
import { SHOP_COLOR, SHOP_GLYPH, type ShopGlyphPart } from '../../../web/map/shop_kinds.mts';
import type { ShopKind } from '../sheets/shopKinds';

function Part({ part }: { part: ShopGlyphPart }) {
  if (part.text) {
    const size = part.size ?? 8;
    return <SvgText x={0} y={size * 0.36} fontSize={size} fontWeight="800" fontFamily="Arial" textAnchor="middle" fill="#ffffff">{part.text}</SvgText>;
  }
  if (part.fill) return <Path d={part.d} fill="#ffffff" fillRule="evenodd" />;
  return <Path d={part.d} fill="none" stroke="#ffffff" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />;
}
export function ShopKindMark({ kind, size = 16 }: { kind: ShopKind; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="-8 -8 16 16">
      <Circle cx={0} cy={0} r={8} fill={SHOP_COLOR[kind]} />
      {SHOP_GLYPH[kind].map((part) => <Part key={part.d ?? part.text} part={part} />)}
    </Svg>
  );
}
