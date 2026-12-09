import { tr } from "../i18n/index.mjs";
import { Fragment as M } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { BUS } from "./icons.mjs";
import { CrowdArriveLine } from "./crowd_line.mjs";
import { Chip } from "./chip.mjs";
import { StepList } from "./step_list.mjs";
// web/components/route_card.tsx
function Track({ segs }) {
	return /* @__PURE__ */ a("div", {
		class: "jtrack",
		"aria-hidden": "true",
		children: segs.map((seg) => seg.k !== "ride" ? /* @__PURE__ */ a("i", {
			class: `jseg ${seg.k}`,
			style: `flex:${seg.flex} 1 0`
		}) : /* @__PURE__ */ a("i", {
			class: seg.bus ? "jseg ride bus" : "jseg ride",
			style: `flex:${seg.flex} 1 0;min-width:${seg.need}px;--c:${seg.color};--t:${seg.ink}`,
			children: [seg.icon && BUS, seg.label]
		}))
	});
}
var CARD_ROLE = { role: "button" };
function RouteCard({ plan, index, on, hidden = false, note, onPick, onTicket, onGo }) {
	const duration = plan.duration;
	return /* @__PURE__ */ a("article", {
		class: on ? "jp on" : "jp",
		"data-i": String(index),
		tabIndex: 0,
		...CARD_ROLE,
		"aria-label": plan.aria,
		"aria-expanded": on,
		hidden,
		onClick: () => onPick(index),
		onKeyDown: (event) => {
			if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
				event.preventDefault();
				event.currentTarget.click();
			}
		},
		children: [
			/* @__PURE__ */ a("div", {
				class: "jp-top",
				children: [
					/* @__PURE__ */ a("strong", {
						class: "jp-min",
						children: duration.hours !== null ? /* @__PURE__ */ a(M, { children: [
							`${duration.hours}`,
							/* @__PURE__ */ a("small", { children: tr("시간") }),
							` ${duration.minutes}`,
							/* @__PURE__ */ a("small", { children: tr("분") })
						] }) : /* @__PURE__ */ a(M, { children: [`${duration.minutes}`, /* @__PURE__ */ a("small", { children: tr("분") })] })
					}),
					/* @__PURE__ */ a("span", {
						class: "jp-arr",
						children: plan.arrive
					}),
					plan.tags.length > 0 && /* @__PURE__ */ a("span", {
						class: "jp-tags",
						children: plan.tags.map((name) => /* @__PURE__ */ a(Chip, {
							kind: "tag",
							children: name
						}))
					})
				]
			}),
			/* @__PURE__ */ a(Track, { segs: plan.track }),
			plan.crowd && /* @__PURE__ */ a(CrowdArriveLine, { view: plan.crowd }),
			on && /* @__PURE__ */ a("p", {
				class: "jp-meta",
				children: [plan.meta, plan.live && /* @__PURE__ */ a("span", {
					class: "jp-live",
					children: tr("실시간")
				})]
			}),
			/* @__PURE__ */ a(StepList, {
				steps: plan.steps,
				className: "jsteps"
			}),
			on && note && /* @__PURE__ */ a("p", {
				class: "jp-note",
				role: "status",
				children: note
			}),
			on && (onGo || onTicket) && /* @__PURE__ */ a("div", {
				class: "jp-go",
				children: [onGo && /* @__PURE__ */ a("button", {
					type: "button",
					class: "rg-go",
					onClick: (event) => {
						event.stopPropagation();
						onGo(index);
					},
					children: tr("이 길로 출발")
				}), onTicket && /* @__PURE__ */ a("button", {
					type: "button",
					class: "jp-ticket",
					onClick: (event) => {
						event.stopPropagation();
						onTicket(index);
					},
					children: tr("승차권 등록")
				})]
			})
		]
	});
}
function RouteFailed({ message, onRetry }) {
	return /* @__PURE__ */ a("div", {
		class: "jerr",
		children: [
			/* @__PURE__ */ a("b", { children: tr("경로를 찾지 못했어요") }),
			/* @__PURE__ */ a("p", { children: message }),
			/* @__PURE__ */ a("button", {
				type: "button",
				class: "jerr-retry",
				onClick: onRetry,
				children: tr("다시 찾기")
			})
		]
	});
}
function RouteNote() {
	return /* @__PURE__ */ a("p", {
		class: "jp-note",
		children: tr("경로를 누르면 지도에 보여요. 첫 열차는 실시간 위치로, 이후 열차는 배차 간격으로, 버스는 시간표로 계산한 예상 시간이에요.")
	});
}
function RouteLoading() {
	return /* @__PURE__ */ a("div", {
		class: "jload",
		"aria-hidden": "true",
		children: [
			0,
			1,
			2
		].map((row) => /* @__PURE__ */ a("div", {
			class: "jsk",
			children: [
				/* @__PURE__ */ a("i", { class: "jsk-min" }),
				/* @__PURE__ */ a("div", {
					class: "jsk-track",
					children: row === 0 && /* @__PURE__ */ a("span", {
						class: "jsk-run",
						children: /* @__PURE__ */ a("i", {})
					})
				}),
				/* @__PURE__ */ a("i", { class: "jsk-meta" })
			]
		}))
	});
}
export { RouteCard, RouteFailed, RouteLoading, RouteNote, Track };
