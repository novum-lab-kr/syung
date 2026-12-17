import { lang, liveText, tr } from "../i18n/index.mjs";
import { Fragment as M, render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { EVENT_KINDS, EVENT_LOOK, eventKindColor, eventLookId } from "../map/events.mjs";
// web/components/event_list.tsx
var CALENDAR = [{ d: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" }];
var EventPicture = ({ kind }) => /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	fill: "currentColor",
	stroke: "currentColor",
	"stroke-width": "2.6",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
	"aria-hidden": "true",
	children: (kind === "all" ? CALENDAR : EVENT_LOOK[eventLookId(kind)].icon).map((part) => /* @__PURE__ */ a("path", {
		d: part.d,
		fill: part.fill ? "currentColor" : "none"
	}))
});
var SHORT_EN = {
	all: "All",
	exhibit: "Exhibits",
	program: "Activity",
	stage: "Shows",
	film: "Film",
	festival: "Festival"
};
var KindRow = ({ kind, onKind }) => /* @__PURE__ */ a("div", {
	class: "event-tabs",
	role: "group",
	"aria-label": tr("행사 분류"),
	children: EVENT_KINDS.map(({ id, name }) => /* @__PURE__ */ a("button", {
		type: "button",
		"data-kind": id,
		"aria-pressed": id === kind,
		"aria-label": name,
		style: id === "all" ? void 0 : `--k:${EVENT_LOOK[eventLookId(id)].color}`,
		onClick: () => onKind(id),
		children: [/* @__PURE__ */ a("i", { children: /* @__PURE__ */ a(EventPicture, { kind: id }) }), /* @__PURE__ */ a("span", { children: lang() === "en" ? SHORT_EN[id] : name })]
	}))
});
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
			children: [liveText(place.kind), place.walk].filter(Boolean).join(" · ")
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
		children: tr("오늘 행사 불러오는 중…")
	});
	if (state.kind === "failed") return /* @__PURE__ */ a("p", {
		class: "muted empty",
		children: tr("행사를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.")
	});
	if (!state.rows.length) return /* @__PURE__ */ a("p", {
		class: "muted empty",
		children: state.filtered ? tr("이 분류의 오늘 행사가 없어요.") : tr("오늘 하는 행사가 없어요.")
	});
	return /* @__PURE__ */ a("div", {
		class: "course",
		children: state.rows.map((row) => /* @__PURE__ */ a(EventPick, {
			place: row.place,
			onPick: () => onPick(row.i)
		}, row.i))
	});
}
var EventList = ({ state, kind, onKind, onPick }) => /* @__PURE__ */ a(M, { children: [
	/* @__PURE__ */ a("button", {
		class: "sheet-grab",
		type: "button",
		"aria-label": tr("시트 높이 바꾸기")
	}),
	/* @__PURE__ */ a("div", {
		class: "event-head station-sheet",
		children: [/* @__PURE__ */ a("div", {
			class: "course-h",
			children: /* @__PURE__ */ a("span", { children: tr("오늘 문화행사") })
		}), /* @__PURE__ */ a(KindRow, {
			kind,
			onKind
		})]
	}),
	/* @__PURE__ */ a("div", {
		class: "event-rows",
		children: /* @__PURE__ */ a("div", {
			class: "event-rows-in train-inspect station-sheet event-list",
			children: /* @__PURE__ */ a(Body, {
				state,
				onPick
			})
		})
	}),
	/* @__PURE__ */ a("i", {
		class: "event-safe",
		"aria-hidden": "true"
	})
] });
var drawEventList = (panel, props) => K(/* @__PURE__ */ a(EventList, { ...props }), panel);
export { EventList, EventPicture, drawEventList };
