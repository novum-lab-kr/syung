import { lang, tr } from "../i18n/index.mjs";
import { Fragment as M, render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { EVENT_KINDS, EVENT_LOOK, eventKindColor, eventKindLabel, eventLookId } from "../map/events.mjs";
import { Segmented } from "./segmented.mjs";
import { FUN_PLACE_LOOK, SIGHT_GROUPS } from "../map/fun_places.mjs";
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
var GROUP_NAMES = {
	all: {
		ko: "전체",
		en: "All",
		ja: "すべて",
		"zh-Hans": "全部",
		"zh-Hant": "全部"
	},
	landmark: {
		ko: "랜드마크",
		en: "Landmarks",
		ja: "定番",
		"zh-Hans": "地标",
		"zh-Hant": "地標"
	},
	park: {
		ko: "공원",
		en: "Parks",
		ja: "公園",
		"zh-Hans": "公园",
		"zh-Hant": "公園"
	},
	history: {
		ko: "역사",
		en: "History",
		ja: "歴史",
		"zh-Hans": "历史",
		"zh-Hant": "歷史"
	},
	art: {
		ko: "전시",
		en: "Museums",
		ja: "展示",
		"zh-Hans": "展馆",
		"zh-Hant": "展館"
	},
	market: {
		ko: "시장",
		en: "Markets",
		ja: "市場",
		"zh-Hans": "市场",
		"zh-Hant": "市場"
	}
};
var GroupRow = ({ group, onGroup }) => /* @__PURE__ */ a("div", {
	class: "event-tabs sight-tabs",
	role: "group",
	"aria-label": tr("명소 종류"),
	children: SIGHT_GROUPS.map(({ id, look }) => /* @__PURE__ */ a("button", {
		type: "button",
		"data-group": id,
		"aria-pressed": id === group,
		style: id === "all" ? void 0 : `--k:${FUN_PLACE_LOOK[look].color}`,
		onClick: () => onGroup(id),
		children: [/* @__PURE__ */ a("i", { children: /* @__PURE__ */ a("svg", {
			viewBox: "0 0 24 24",
			fill: "none",
			stroke: "currentColor",
			"stroke-width": "2.2",
			"stroke-linecap": "round",
			"stroke-linejoin": "round",
			"aria-hidden": "true",
			children: FUN_PLACE_LOOK[look].icon.map((part) => /* @__PURE__ */ a("path", {
				d: part.d,
				fill: part.fill ? "currentColor" : "none"
			}))
		}) }), /* @__PURE__ */ a("span", { children: GROUP_NAMES[id][lang()] })]
	}))
});
var TAB_NAMES = {
	events: {
		ko: "행사",
		en: "Events",
		ja: "行事",
		"zh-Hans": "活动",
		"zh-Hant": "活動"
	},
	sights: {
		ko: "명소",
		en: "Sights",
		ja: "名所",
		"zh-Hans": "名胜",
		"zh-Hant": "名勝"
	}
};
var TABS = ["events", "sights"];
var TabRow = ({ tab, onTab }) => /* @__PURE__ */ a(Segmented, {
	label: tr("문화 · 명소"),
	class: "event-switch",
	attr: "tab",
	items: TABS.map((id) => ({
		id,
		name: TAB_NAMES[id][lang()],
		pressed: id === tab
	})),
	onPick: onTab
});
var hideBroken = (event) => {
	event.currentTarget.hidden = true;
};
var EventRowInner = ({ place, color }) => /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("span", {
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
			style: place.kind ? { background: color ?? eventKindColor(place.kind) } : void 0,
			children: [color ? place.kind : eventKindLabel(place.kind), place.walk].filter(Boolean).join(" · ")
		}),
		place.event && /* @__PURE__ */ a("span", {
			class: "course-event",
			children: place.event
		})
	]
})] });
var EventPick = ({ place, color, onPick }) => /* @__PURE__ */ a("div", {
	class: "course-place event-row",
	children: /* @__PURE__ */ a("button", {
		type: "button",
		class: "event-open",
		onClick: onPick,
		children: /* @__PURE__ */ a(EventRowInner, {
			place,
			color
		})
	})
});
function Body({ tab, state, onPick }) {
	const sights = tab === "sights";
	if (state.kind === "loading") return /* @__PURE__ */ a("p", {
		class: "muted empty",
		children: sights ? tr("명소 불러오는 중…") : tr("오늘 행사 불러오는 중…")
	});
	if (state.kind === "failed") return /* @__PURE__ */ a("p", {
		class: "muted empty",
		children: sights ? tr("명소를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.") : tr("행사를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.")
	});
	if (!state.rows.length && sights) return /* @__PURE__ */ a("p", {
		class: "muted empty",
		children: tr("이 종류의 명소가 없어요.")
	});
	if (!state.rows.length) return /* @__PURE__ */ a("p", {
		class: "muted empty",
		children: state.filtered ? tr("이 분류의 오늘 행사가 없어요.") : tr("오늘 하는 행사가 없어요.")
	});
	return /* @__PURE__ */ a("div", {
		class: "course",
		children: state.rows.map((row) => /* @__PURE__ */ a(EventPick, {
			place: row.place,
			color: row.color,
			onPick: () => onPick(row.i)
		}, `${tab}${row.i}`))
	});
}
var EventList = ({ tab, onTab, state, kind, onKind, group, onGroup, onPick }) => /* @__PURE__ */ a(M, { children: [
	/* @__PURE__ */ a("button", {
		class: "sheet-grab",
		type: "button",
		"aria-label": tr("시트 높이 바꾸기")
	}),
	/* @__PURE__ */ a("div", {
		class: "event-head station-sheet",
		children: [
			/* @__PURE__ */ a("div", {
				class: "course-h",
				children: /* @__PURE__ */ a("span", { children: tr("문화 · 명소") })
			}),
			/* @__PURE__ */ a(TabRow, {
				tab,
				onTab
			}),
			tab === "events" ? /* @__PURE__ */ a(KindRow, {
				kind,
				onKind
			}, "events") : /* @__PURE__ */ a(GroupRow, {
				group,
				onGroup
			}, "sights")
		]
	}),
	/* @__PURE__ */ a("div", {
		class: "event-rows",
		children: /* @__PURE__ */ a("div", {
			class: "event-rows-in train-inspect station-sheet event-list",
			children: /* @__PURE__ */ a(Body, {
				tab,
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
