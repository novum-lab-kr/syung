import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
var SPARK = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	"aria-hidden": "true",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2",
	"stroke-linejoin": "round",
	children: /* @__PURE__ */ a("path", { d: "M12 3l2.1 5.6L20 10.5l-5 3.6L16.5 20 12 16.6 7.5 20 9 14.1l-5-3.6 5.9-1.9z" })
});
var EventButtons = ({ on, onPress }) => /* @__PURE__ */ a("button", {
	class: "map-toggle event-toggle",
	type: "button",
	"aria-pressed": on,
	"aria-label": on ? "지도에서 문화행사 숨기기" : "오늘 문화행사 보기",
	title: on ? "문화행사 숨기기" : "오늘 문화행사 보기",
	onClick: onPress,
	children: SPARK
});
export { EventButtons };
