import { Fragment as M, render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { EVENT_LOOK, eventKindColor, eventLookId } from "../map/events.mjs";
import { Segmented } from "./segmented.mjs";
import { useLayoutEffect as F, useRef as T } from "../npm/preact/hooks/dist/hooks.mjs";
// web/components/event_list.tsx
var EventKindMark = ({ kind }) => {
	const look = EVENT_LOOK[eventLookId(kind)];
	return /* @__PURE__ */ a("i", {
		class: "event-kind-mark",
		style: { background: look.color },
		"aria-hidden": "true",
		children: /* @__PURE__ */ a("svg", {
			viewBox: "0 0 24 24",
			fill: "#fff",
			stroke: "#fff",
			"stroke-width": "2.6",
			"stroke-linecap": "round",
			"stroke-linejoin": "round",
			children: look.icon.map((part) => /* @__PURE__ */ a("path", {
				d: part.d,
				fill: part.fill ? "#fff" : "none"
			}))
		})
	});
};
function EventKinds({ tabs, onKind }) {
	const box = T(null);
	const pressed = tabs.find((tab) => tab.pressed)?.id;
	F(() => {
		const row = box.current?.querySelector(".event-kinds");
		if (!row || !box.current) return;
		const wrap = box.current;
		const edges = () => {
			const sides = [row.scrollLeft > 2 && "left", row.scrollLeft + row.clientWidth < row.scrollWidth - 2 && "right"].filter(Boolean);
			wrap.dataset["more"] = sides.length === 2 ? "both" : String(sides[0] || "");
		};
		const chip = row.querySelector("button[aria-pressed=true]");
		if (chip) {
			const start = chip.offsetLeft - 32, end = chip.offsetLeft + chip.offsetWidth + 32;
			if (start < row.scrollLeft) row.scrollLeft = start;
			else if (end > row.scrollLeft + row.clientWidth) row.scrollLeft = end - row.clientWidth;
		}
		edges();
		row.addEventListener("scroll", edges, { passive: true });
		return () => row.removeEventListener("scroll", edges);
	}, [pressed, tabs.length]);
	return /* @__PURE__ */ a("div", {
		class: "event-kinds-wrap",
		ref: box,
		children: /* @__PURE__ */ a(Segmented, {
			label: "행사 분류",
			class: "jkinds event-kinds",
			attr: "kind",
			items: tabs.map((tab) => ({
				id: tab.id,
				name: tab.id === "all" ? tab.name : /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a(EventKindMark, { kind: tab.id }), tab.name] }),
				count: tab.count,
				pressed: tab.pressed
			})),
			onPick: onKind
		})
	});
}
var hideBroken = (event) => {
	event.currentTarget.hidden = true;
};
var EventRowInner = ({ place }) => /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("span", {
	class: "course-thumb event-face",
	children: place.image && /* @__PURE__ */ a("img", {
		src: place.image,
		alt: "",
		loading: "lazy",
		decoding: "async",
		referrerpolicy: "no-referrer",
		onError: hideBroken
	})
}), /* @__PURE__ */ a("span", {
	class: "course-text",
	children: [
		/* @__PURE__ */ a("b", { children: place.name }),
		/* @__PURE__ */ a("span", {
			class: "muted",
			style: place.kind ? { background: eventKindColor(place.kind) } : void 0,
			children: [place.kind, place.walk].filter(Boolean).join(" · ")
		}),
		place.event && /* @__PURE__ */ a("span", {
			class: "course-event",
			children: place.event
		})
	]
})] });
var EventPick = ({ place, onPick }) => /* @__PURE__ */ a("div", {
	class: "course-place event-row",
	children: /* @__PURE__ */ a("button", {
		type: "button",
		class: "event-open",
		onClick: onPick,
		children: /* @__PURE__ */ a(EventRowInner, { place })
	})
});
var Hide = ({ onHide }) => /* @__PURE__ */ a(M, { children: [" · ", /* @__PURE__ */ a("button", {
	type: "button",
	class: "event-hide",
	onClick: onHide,
	children: "지도에서 숨기기"
})] });
function Body({ state, onPick, onHide }) {
	if (state.kind === "loading") return /* @__PURE__ */ a("p", {
		class: "muted empty",
		children: "오늘 행사 불러오는 중…"
	});
	if (state.kind === "failed") return /* @__PURE__ */ a("p", {
		class: "muted empty",
		children: "행사를 불러오지 못했어요. 잠시 후 다시 눌러 주세요."
	});
	if (!state.rows.length) return /* @__PURE__ */ a("p", {
		class: "muted empty",
		children: state.filtered ? "이 분류의 오늘 행사가 없어요." : "오늘 하는 행사가 없어요."
	});
	return /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("p", {
		class: "course-where",
		children: [state.note, /* @__PURE__ */ a(Hide, { onHide })]
	}), state.rows.map((row) => /* @__PURE__ */ a(EventPick, {
		place: row.place,
		onPick: () => onPick(row.i)
	}))] });
}
var EventList = (props) => /* @__PURE__ */ a("div", {
	class: "train-inspect station-sheet event-list",
	children: /* @__PURE__ */ a("div", {
		class: "course",
		children: [/* @__PURE__ */ a("div", {
			class: "course-h",
			children: /* @__PURE__ */ a("span", { children: "오늘 문화행사" })
		}), /* @__PURE__ */ a(Body, { ...props })]
	})
});
var drawEventList = (body, props) => K(/* @__PURE__ */ a(EventList, { ...props }), body);
var clearEventList = (body) => K(null, body);
export { EventKindMark, EventKinds, EventList, clearEventList, drawEventList };
