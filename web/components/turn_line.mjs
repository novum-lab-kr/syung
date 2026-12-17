import { Fragment as M } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
// web/components/turn_line.tsx
var LEFT = "M19 20v-6a4 4 0 0 0-4-4H5M10 5l-5 5 5 5";
var SLIGHT_LEFT = "M16 21v-6L7 6M7 13V6h7";
var SHAPE = {
	left: LEFT,
	right: LEFT,
	slight_left: SLIGHT_LEFT,
	slight_right: SLIGHT_LEFT,
	uturn: "M18 20V10a5.5 5.5 0 0 0-11 0v8M2.5 13.5 7 18l4.5-4.5"
};
var mirrored = (dir) => dir === "right" || dir === "slight_right";
function TurnLine({ turn }) {
	return /* @__PURE__ */ a("span", {
		class: "turn-line",
		children: [/* @__PURE__ */ a("svg", {
			viewBox: "0 0 24 24",
			"aria-hidden": "true",
			fill: "none",
			stroke: "currentColor",
			"stroke-width": "2.6",
			"stroke-linecap": "round",
			"stroke-linejoin": "round",
			children: /* @__PURE__ */ a("path", {
				transform: mirrored(turn.dir) ? "matrix(-1 0 0 1 24 0)" : void 0,
				d: SHAPE[turn.dir]
			})
		}), /* @__PURE__ */ a("span", { children: [turn.text, turn.ko && /* @__PURE__ */ a(M, { children: [" ", /* @__PURE__ */ a("span", {
			class: "ko-name",
			lang: "ko",
			children: turn.ko
		})] })] })]
	});
}
export { TurnLine };
