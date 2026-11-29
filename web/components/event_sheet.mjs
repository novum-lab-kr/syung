import { render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { CoursePlaceCard } from "./station_sheet.mjs";
// web/components/event_sheet.tsx
var EventSheet = ({ place }) => /* @__PURE__ */ a("div", {
	class: "train-inspect station-sheet event-sheet",
	children: /* @__PURE__ */ a("div", {
		class: "course",
		children: [/* @__PURE__ */ a("h3", {
			class: "course-h",
			children: /* @__PURE__ */ a("span", { children: "문화행사" })
		}), /* @__PURE__ */ a(CoursePlaceCard, { place })]
	})
});
var drawEventSheet = (body, place) => K(/* @__PURE__ */ a(EventSheet, { place }), body);
var clearEventSheet = (body) => K(null, body);
export { EventSheet, clearEventSheet, drawEventSheet };
