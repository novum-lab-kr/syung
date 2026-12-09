import { tr, trPieces } from "../i18n/index.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
// web/components/route_head.tsx
function RouteHead({ when, from, to }) {
	return /* @__PURE__ */ a("div", {
		class: "rt-sum",
		children: [when && /* @__PURE__ */ a("div", {
			class: "rt-cal",
			id: "routeWhen",
			"aria-label": tr("{month}월 {day}일 {weekday}", {
				month: when.month,
				day: when.day,
				weekday: when.weekday
			}),
			children: [
				/* @__PURE__ */ a("span", {
					class: "rt-month",
					children: tr("{month}월", { month: when.month })
				}),
				/* @__PURE__ */ a("b", {
					class: "rt-day",
					children: when.day
				}),
				/* @__PURE__ */ a("span", {
					class: "rt-wd",
					children: when.weekday
				})
			]
		}), /* @__PURE__ */ a("div", {
			class: "rt-trip",
			children: [
				/* @__PURE__ */ a("p", {
					class: "rt-origin",
					children: trPieces("{place}에서", {}, { place: /* @__PURE__ */ a("b", {
						id: "routeFrom",
						children: from
					}) })
				}),
				/* @__PURE__ */ a("p", {
					class: "rt-dest",
					children: trPieces("{place}까지", {}, { place: /* @__PURE__ */ a("b", {
						id: "routeTo",
						children: to
					}) }).map((part) => typeof part === "string" ? /* @__PURE__ */ a("span", {
						class: "rt-to-sfx",
						children: part
					}) : part)
				}),
				when && /* @__PURE__ */ a("p", {
					class: "rt-time",
					children: [/* @__PURE__ */ a("b", { children: tr("{time} 출발", { time: when.time }) }), /* @__PURE__ */ a("span", { children: tr("이 시각 출발 기준으로 찾은 경로") })]
				})
			]
		})]
	});
}
export { RouteHead };
