import { Fragment as M, render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
// web/components/event_list.tsx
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
function Body({ state, onPick }) {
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
		children: "오늘 하는 행사가 없어요."
	});
	return /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("p", {
		class: "course-where",
		children: state.note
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
export { EventList, clearEventList, drawEventList };
