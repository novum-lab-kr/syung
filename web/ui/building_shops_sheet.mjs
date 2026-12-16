import { Fragment as M, render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
// web/ui/building_shops_sheet.tsx
var ICON_COLOR = {
	cafe: "#a0704a",
	food: "#ee7a35",
	shop: "#4f86d9",
	other: "#8b95a1"
};
function BuildingShops({ view }) {
	return /* @__PURE__ */ a(M, { children: [
		/* @__PURE__ */ a("div", {
			class: "tp-dest",
			children: view.title
		}),
		/* @__PURE__ */ a("div", {
			class: "tp-now",
			children: view.sub
		}),
		/* @__PURE__ */ a("div", {
			class: "bshop",
			children: view.groups.map((group) => /* @__PURE__ */ a("section", {
				class: `bshop-floor ${group.kind}`,
				children: [/* @__PURE__ */ a("h3", { children: [/* @__PURE__ */ a("b", { children: group.label }), /* @__PURE__ */ a("span", { children: group.shops.length })] }), /* @__PURE__ */ a("ul", { children: group.shops.map((shop) => /* @__PURE__ */ a("li", { children: [/* @__PURE__ */ a("i", { style: `--c:${ICON_COLOR[shop.icon] ?? ICON_COLOR.other}` }), shop.name] })) })]
			}))
		})
	] });
}
var drawBuildingShops = (body, view) => K(/* @__PURE__ */ a(BuildingShops, { view }), body);
var clearBuildingShops = (body) => K(null, body);
export { clearBuildingShops, drawBuildingShops };
