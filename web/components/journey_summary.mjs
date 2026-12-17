import { tr } from "../i18n/index.mjs";
import { placeWords } from "../lib/place-name.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { KoName } from "./place_search.mjs";
// web/components/journey_summary.tsx
var SWAP = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	"aria-hidden": "true",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
	children: /* @__PURE__ */ a("path", { d: "M8 4v16M4 8l4-4 4 4M16 20V4M12 16l4 4 4-4" })
});
function JourneySummary({ summary, onEnd, onSwap }) {
	const from = placeWords(summary?.from ?? ""), to = placeWords(summary?.to ?? "");
	return /* @__PURE__ */ a("div", {
		class: "jsum",
		id: "jSum",
		role: "group",
		"aria-label": summary?.aria,
		children: [summary && /* @__PURE__ */ a("span", {
			class: "jsum-trip",
			children: [/* @__PURE__ */ a("button", {
				type: "button",
				class: "jsum-end",
				"aria-label": tr("출발 {place} 바꾸기", { place: from.main }),
				onClick: () => onEnd("from"),
				children: [/* @__PURE__ */ a("i", { class: "jdot from" }), /* @__PURE__ */ a("b", { children: [from.main, /* @__PURE__ */ a(KoName, { ko: from.ko })] })]
			}), /* @__PURE__ */ a("button", {
				type: "button",
				class: "jsum-end",
				"aria-label": tr("도착 {place} 바꾸기", { place: to.main }),
				onClick: () => onEnd("to"),
				children: [/* @__PURE__ */ a("i", { class: "jdot to" }), /* @__PURE__ */ a("b", { children: [to.main, /* @__PURE__ */ a(KoName, { ko: to.ko })] })]
			})]
		}), summary && onSwap && /* @__PURE__ */ a("button", {
			type: "button",
			class: "jsum-swap",
			id: "jSwap",
			"aria-label": tr("출발지와 도착지 바꾸기"),
			title: tr("바꾸기"),
			onClick: onSwap,
			children: SWAP
		})]
	});
}
export { JourneySummary };
