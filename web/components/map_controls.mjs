import { tr } from "../i18n/index.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { EVENT_PIN } from "./icons.mjs";
var PIN = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	"aria-hidden": "true",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
	children: EVENT_PIN
});
var EventButtons = ({ on, onPress }) => /* @__PURE__ */ a("button", {
	class: "map-toggle event-toggle",
	type: "button",
	"aria-pressed": on,
	"aria-label": on ? tr("지도에서 문화행사 숨기기") : tr("오늘 문화행사 보기"),
	title: on ? tr("문화행사 숨기기") : tr("오늘 문화행사 보기"),
	onClick: onPress,
	children: PIN
});
export { EventButtons };
