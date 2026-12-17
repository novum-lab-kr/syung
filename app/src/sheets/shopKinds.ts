// 지도 위 가게 종류 칸(차례 · id 는 다리 setShopKind 계약 그대로 — 계획서 20261217 「다리 계약」 · 웹 web/ui/app_bridge.mts SHOP_KIND_IDS 와 같은지 시험이 본다).
// 순수한 표만 둔다(node 시험이 그대로 읽는다) — 그림은 components/ShopKindMark.tsx, 이름은 i18n 「shopKind.<id>」.
export const SHOP_KINDS = ['food', 'cafe', 'bar', 'conv', 'clothes', 'shop', 'beauty', 'hospital', 'pharmacy', 'gym', 'edu', 'bank', 'estate', 'lodging'] as const;
export type ShopKind = (typeof SHOP_KINDS)[number];

// 칸을 눌렀을 때 고른 종류: 같은 칸을 다시 누르면 풀린다(null = 전체)
export const nextShopKind = (now: ShopKind | null, pressed: ShopKind): ShopKind | null => (now === pressed ? null : pressed);
