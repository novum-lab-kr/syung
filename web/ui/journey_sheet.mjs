import { tr } from "../i18n/index.mjs";
import { Fragment as M, render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { JourneyStep, PlaceEndsCard, PlaceHereRow, PlaceMapRow, PlacePickedSheet, PlaceSearch, PlaceSearchField } from "../components/place_search.mjs";
import { JourneySummary } from "../components/journey_summary.mjs";
import { JourneyWhen } from "../components/journey_when.mjs";
import { RouteCard, RouteFailed, RouteLoading, RouteNote } from "../components/route_card.mjs";
import { SavedRouteGone, SearchCombo } from "../components/ticket_picks.mjs";
import { Segmented } from "../components/segmented.mjs";
import { Course } from "../components/station_sheet.mjs";
// web/ui/journey_sheet.tsx
var nearWhere = (station) => station ? tr("{station} 근처", { station: station.endsWith("역") ? station : `${station}역` }) : "";
var Near = ({ near }) => /* @__PURE__ */ a("div", {
	class: "station-sheet jnear",
	children: /* @__PURE__ */ a(Course, {
		course: near.course,
		where: nearWhere(near.station)
	})
});
function Result({ result, near, actions }) {
	if (result.kind === "none") return null;
	if (result.kind === "loading") return /* @__PURE__ */ a(RouteLoading, {});
	if (result.kind === "failed") return /* @__PURE__ */ a(RouteFailed, {
		message: result.message,
		onRetry: actions.retry
	});
	return /* @__PURE__ */ a(M, { children: [
		result.tabs && /* @__PURE__ */ a(Segmented, {
			label: tr("경로 종류"),
			class: "jkinds",
			attr: "k",
			items: result.tabs.map((tab) => ({
				id: tab.kind,
				name: tab.name,
				count: tab.count,
				pressed: tab.pressed
			})),
			onPick: (kind) => actions.tab(kind)
		}),
		/* @__PURE__ */ a("div", {
			class: "jplans",
			children: result.cards.map((card, index) => /* @__PURE__ */ a(RouteCard, {
				plan: card.plan,
				index,
				on: card.on,
				hidden: card.hidden,
				note: card.note,
				onPick: (pick) => actions.card(pick),
				onTicket: (pick) => actions.ticket(pick),
				onGo: (pick) => actions.go(pick)
			}))
		}),
		near && /* @__PURE__ */ a(Near, { near }),
		/* @__PURE__ */ a(RouteNote, {})
	] });
}
var rows = (here, onMap, actions) => here || onMap ? /* @__PURE__ */ a(M, { children: [here && /* @__PURE__ */ a(PlaceHereRow, { onPick: actions.here }), onMap && /* @__PURE__ */ a(PlaceMapRow, { onPick: actions.mapPick })] }) : null;
function Search({ view, actions }) {
	const { title, query, hits, pending, failed, fixed, find = false, here, tickets = [], history = [] } = view.search;
	return /* @__PURE__ */ a(PlaceSearch, {
		title,
		query,
		hits,
		pending,
		failed,
		notice: view.notice ?? "",
		onPick: actions.place,
		onRetry: actions.retrySeek,
		here: rows(here, !!view.mapPick && !query.trim(), actions),
		children: fixed ? /* @__PURE__ */ a(PlaceEndsCard, {
			fixedName: fixed.name,
			fixed: fixed.which,
			value: query,
			onInput: actions.typed,
			onClear: actions.clear,
			onEnter: actions.enter
		}) : find ? /* @__PURE__ */ a(PlaceSearchField, {
			value: query,
			onInput: actions.typed,
			onClear: actions.clear,
			onEnter: actions.enter
		}) : /* @__PURE__ */ a(SearchCombo, {
			tickets,
			history,
			value: query,
			onInput: actions.typed,
			onClear: actions.clear,
			onEnter: actions.enter,
			onTicket: actions.savedTicket,
			onPlace: actions.place
		})
	});
}
function JourneySheet({ view, actions }) {
	const step = /* @__PURE__ */ a(JourneyStep, {
		canBack: !!view.canBack,
		onPress: actions.leave
	});
	if (view.stage === "search") return /* @__PURE__ */ a("div", {
		class: "journey",
		children: [step, /* @__PURE__ */ a(Search, {
			view,
			actions
		})]
	});
	if (view.stage === "picked" && view.picked) return /* @__PURE__ */ a("div", {
		class: "journey",
		children: [step, /* @__PURE__ */ a(PlacePickedSheet, {
			hit: view.picked,
			notice: view.notice ?? "",
			crowd: view.pickedCrowd ?? null,
			only: view.pickedOnly ?? null,
			onEnd: actions.end,
			onArrivals: actions.arrivals
		})]
	});
	return /* @__PURE__ */ a("div", {
		class: "journey done",
		children: [
			step,
			/* @__PURE__ */ a("div", {
				class: "jtop",
				children: [/* @__PURE__ */ a(JourneySummary, {
					summary: view.summary,
					onEnd: actions.changeEnd,
					onSwap: actions.swap
				}), /* @__PURE__ */ a(JourneyWhen, {
					text: view.whenText,
					isSet: view.whenAt,
					open: view.whenOpen,
					onRow: actions.whenRow,
					onNow: actions.whenNow,
					onGo: actions.whenGo
				})]
			}),
			/* @__PURE__ */ a("div", {
				class: view.status.sr ? "jf-status sr" : "jf-status",
				id: "jStatus",
				role: "status",
				"aria-live": "polite",
				children: view.status.text
			}),
			view.savedGone && /* @__PURE__ */ a(SavedRouteGone, {}),
			/* @__PURE__ */ a("div", {
				id: "jResult",
				children: /* @__PURE__ */ a(Result, {
					result: view.result,
					near: view.near ?? null,
					actions
				})
			})
		]
	});
}
var drawJourney = (body, view, actions) => K(/* @__PURE__ */ a(JourneySheet, {
	view,
	actions
}), body);
var clearJourney = (body) => K(null, body);
export { JourneySheet, clearJourney, drawJourney };
