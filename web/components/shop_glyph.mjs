import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { SHOP_GLYPH } from "../map/shop_kinds.mjs";
// web/components/shop_glyph.tsx
var ShopGlyph = ({ kind, ink }) => /* @__PURE__ */ a("g", {
	fill: "none",
	stroke: ink,
	"stroke-width": "1.3",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
	children: (SHOP_GLYPH[kind] ?? SHOP_GLYPH.other).map((part) => part.text ? /* @__PURE__ */ a("text", {
		y: ".4",
		fill: ink,
		stroke: "none",
		"font-size": part.size,
		"font-weight": "800",
		"font-family": "system-ui,sans-serif",
		"text-anchor": "middle",
		"dominant-baseline": "central",
		children: part.text
	}) : /* @__PURE__ */ a("path", {
		d: part.d,
		...part.fill ? {
			fill: ink,
			"fill-rule": "evenodd",
			stroke: "none"
		} : {}
	}))
});
export { ShopGlyph };
