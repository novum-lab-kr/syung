import { tr } from "../i18n/index.mjs";
import { spotLabel, spotWords } from "../lib/place-name.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { PAST_CLOCK, TICKET_PAIR } from "./icons.mjs";
import { KoName, PlaceSearchField } from "./place_search.mjs";
import { useEffect as A, useLayoutEffect as F, useRef as T, useState as d } from "../npm/preact/hooks/dist/hooks.mjs";
// web/components/ticket_picks.tsx
var LIST_ID = "placeSaved";
var EDGE = 10;
var LEAST = 92;
function SearchCombo({ tickets, history, value, onInput, onClear, onEnter, onTicket, onPlace }) {
	const [wanted, setWanted] = d(false), [active, setActive] = d(-1);
	const box = T(null), list = T(null);
	const count = tickets.length + history.length, ready = count > 0 && !value.trim();
	const open = ready && wanted;
	const show = (on) => {
		setWanted(on);
		setActive(-1);
	};
	A(() => {
		if (!open) return;
		const outside = (event) => {
			if (!box.current?.contains(event.target)) show(false);
		};
		document.addEventListener("pointerdown", outside, true);
		return () => document.removeEventListener("pointerdown", outside, true);
	}, [open]);
	F(() => {
		const menu = list.current, sheet = menu?.closest(".sheet");
		if (!menu || !sheet) return;
		const fit = () => {
			menu.style.maxHeight = `${Math.max(LEAST, Math.floor(sheet.getBoundingClientRect().bottom - menu.getBoundingClientRect().top - EDGE))}px`;
		};
		fit();
		const watch = new ResizeObserver(fit);
		watch.observe(sheet);
		return () => watch.disconnect();
	}, [open]);
	A(() => {
		if (active >= 0) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
	}, [active]);
	function pick(index) {
		show(false);
		document.activeElement?.blur?.();
		const place = history[index - tickets.length];
		if (place) onPlace(place);
		else onTicket(index);
	}
	function onKey(event) {
		if (event.isComposing || !ready) return false;
		const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
		if (step) {
			event.preventDefault();
			if (!open) setWanted(true);
			setActive((at) => at < 0 ? step > 0 ? 0 : count - 1 : (at + step + count) % count);
			return true;
		}
		if (!open) return false;
		if (event.key === "Escape") {
			event.stopPropagation();
			show(false);
			return true;
		}
		if (event.key === "Enter" && active >= 0) {
			event.preventDefault();
			pick(active);
			return true;
		}
		return false;
	}
	const row = (index, label) => ({
		id: `${LIST_ID}${index}`,
		role: "option",
		"aria-selected": index === active,
		"aria-label": label,
		onClick: () => pick(index)
	});
	return /* @__PURE__ */ a("div", {
		class: "psc",
		ref: box,
		onFocusIn: () => show(true),
		onFocusOut: () => {
			if (document.activeElement?.id !== "placeInput") show(false);
		},
		onClick: (event) => {
			if (event.target.id === "placeInput" && !open) show(true);
		},
		children: [/* @__PURE__ */ a(PlaceSearchField, {
			value,
			onInput: (text) => {
				show(true);
				onInput(text);
			},
			onClear,
			onEnter,
			onKey,
			combo: count ? {
				role: "combobox",
				"aria-expanded": open,
				"aria-controls": LIST_ID,
				"aria-autocomplete": "none",
				...active >= 0 ? { "aria-activedescendant": `${LIST_ID}${active}` } : {}
			} : {}
		}), open && /* @__PURE__ */ a("ul", {
			class: "psc-list",
			id: LIST_ID,
			ref: list,
			role: "listbox",
			"aria-label": tr("승차권과 지난 장소"),
			onMouseDown: (event) => event.preventDefault(),
			children: [tickets.map((ticket, index) => /* @__PURE__ */ a("li", {
				...row(index, `${ticket.name}, ${spotLabel(ticket.from.name, ticket.from)} → ${spotLabel(ticket.to.name, ticket.to)}`),
				children: [TICKET_PAIR, /* @__PURE__ */ a("span", { children: ticket.name })]
			})), history.map((hit, at) => {
				const { main, ko } = spotWords(hit.name, hit, !!hit.lines);
				return /* @__PURE__ */ a("li", {
					...row(tickets.length + at, `${tr("지난 장소")}, ${main}`),
					children: [PAST_CLOCK, /* @__PURE__ */ a("span", { children: [main, /* @__PURE__ */ a(KoName, { ko })] })]
				});
			})]
		})]
	});
}
var SavedRouteGone = () => /* @__PURE__ */ a("p", {
	class: "tkp-gone",
	role: "status",
	children: tr("지금은 저장한 경로를 찾지 못했어요")
});
export { SavedRouteGone, SearchCombo };
