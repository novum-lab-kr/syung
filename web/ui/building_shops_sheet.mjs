import { Fragment as M, render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
// web/ui/building_shops_sheet.tsx
var ICON_COLOR = {
	cafe: "#a0704a",
	food: "#ee7a35",
	shop: "#4f86d9",
	other: "#8b95a1"
};
function ShopIcon({ kind }) {
	const ink = ICON_COLOR[kind] ?? ICON_COLOR.other;
	return /* @__PURE__ */ a("svg", {
		class: "bshop-ic",
		viewBox: "3 3 10 10",
		"aria-hidden": "true",
		children: /* @__PURE__ */ a("g", {
			fill: "none",
			stroke: ink,
			"stroke-width": "1.3",
			"stroke-linecap": "round",
			"stroke-linejoin": "round",
			children: (() => {
				if (kind === "cafe") return /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("path", {
					d: "M3.5 4.5h7v5a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2z",
					fill: ink
				}), /* @__PURE__ */ a("path", { d: "M10.6 5.6a1.9 1.9 0 0 1 0 3.8" })] });
				if (kind === "food") return /* @__PURE__ */ a("path", { d: "M5.5 3.5v9M4 3.5v3h3v-3M10.5 12.5v-9q2 2 0 5" });
				if (kind === "shop") return /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("rect", {
					x: "4",
					y: "6.5",
					width: "8",
					height: "6",
					rx: "1",
					fill: ink,
					stroke: "none"
				}), /* @__PURE__ */ a("path", { d: "M5.8 6.5a2.2 2.2 0 0 1 4.4 0" })] });
				return /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("rect", {
					x: "4.5",
					y: "3.5",
					width: "7",
					height: "9",
					fill: ink,
					stroke: "none"
				}), /* @__PURE__ */ a("path", {
					d: "M6 5h1.5v1.5H6zM8.5 5H10v1.5H8.5zM6 7.5h1.5V9H6zM8.5 7.5H10V9H8.5z",
					fill: "var(--paper)",
					stroke: "none"
				})] });
			})()
		})
	});
}
var FACADE_MAX = 10;
var FLOOR_PX = 7;
function Facade({ floors }) {
	const rows = Math.min(floors, FACADE_MAX), height = rows * FLOOR_PX + 4, cut = floors > FACADE_MAX;
	return /* @__PURE__ */ a("svg", {
		class: "bshop-facade",
		viewBox: `0 0 44 ${height}`,
		style: `height:${height}px`,
		"aria-hidden": "true",
		children: [/* @__PURE__ */ a("path", {
			d: cut ? `M4 ${height}V3l3-3h30l3 3v${height - 3}` : `M4 ${height}V2h36v${height - 2}`,
			fill: "var(--syung-ink)"
		}), Array.from({ length: rows }, (_, row) => [
			9,
			17,
			25,
			32
		].map((left) => /* @__PURE__ */ a("rect", {
			x: left,
			y: 4 + row * FLOOR_PX,
			width: "4",
			height: "3.4",
			rx: ".6",
			fill: "var(--syung)",
			opacity: row === rows - 1 ? 1 : .8
		})))]
	});
}
function Header({ view }) {
	const named = view.title !== "";
	return /* @__PURE__ */ a("div", {
		class: `bshop-head${named ? "" : " unnamed"}`,
		children: [/* @__PURE__ */ a("div", {
			class: "bshop-head-text",
			children: [named ? /* @__PURE__ */ a("div", {
				class: "tp-dest",
				children: view.title
			}) : null, /* @__PURE__ */ a("div", {
				class: "tp-now",
				children: view.sub
			})]
		}), view.floors > 0 ? /* @__PURE__ */ a(Facade, { floors: view.floors }) : null]
	});
}
function BuildingShops({ view }) {
	return /* @__PURE__ */ a("div", {
		class: "train-inspect bshop-sheet",
		children: [/* @__PURE__ */ a(Header, { view }), /* @__PURE__ */ a("ul", {
			class: "bshop",
			children: view.shops.map((shop) => /* @__PURE__ */ a("li", {
				style: `--k:${ICON_COLOR[shop.icon] ?? ICON_COLOR.other}`,
				children: [/* @__PURE__ */ a("span", {
					class: "bshop-text",
					children: [/* @__PURE__ */ a("span", {
						class: "bshop-main",
						children: [/* @__PURE__ */ a("b", {
							class: "bshop-name",
							children: shop.name
						}), shop.floors.length ? /* @__PURE__ */ a("span", {
							class: "bshop-floor",
							children: shop.floors.join(" · ")
						}) : null]
					}), shop.branch ? /* @__PURE__ */ a("span", {
						class: "bshop-branch",
						children: shop.branch
					}) : null]
				}), /* @__PURE__ */ a(ShopIcon, { kind: shop.icon })]
			}))
		})]
	});
}
var drawBuildingShops = (body, view) => K(/* @__PURE__ */ a(BuildingShops, { view }), body);
var clearBuildingShops = (body) => K(null, body);
export { clearBuildingShops, drawBuildingShops };
