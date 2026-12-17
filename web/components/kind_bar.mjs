import { tr } from "../i18n/index.mjs";
import { Fragment as M } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { Segmented } from "./segmented.mjs";
import { useLayoutEffect as F, useRef as T } from "../npm/preact/hooks/dist/hooks.mjs";
import { SHOP_COLOR, SHOP_KINDS } from "../map/shop_kinds.mjs";
import { EventPicture } from "./event_list.mjs";
import { ShopGlyph } from "./shop_glyph.mjs";
// web/components/kind_bar.tsx
var EVENT_COLOR = "#e8467c";
function KindBar({ events, kind, onEvents, onKind }) {
	const box = T(null);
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
		addEventListener("resize", edges);
		return () => {
			row.removeEventListener("scroll", edges);
			removeEventListener("resize", edges);
		};
	}, [events ? "events" : kind]);
	const items = [{
		id: "events",
		name: /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("i", {
			class: "event-kind-mark",
			style: { background: EVENT_COLOR },
			"aria-hidden": "true",
			children: /* @__PURE__ */ a(EventPicture, { kind: "all" })
		}), tr("행사")] }),
		pressed: events
	}, ...SHOP_KINDS.map(({ id, name }) => ({
		id,
		name: /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("i", {
			class: "event-kind-mark shop-kind-mark",
			style: { background: SHOP_COLOR[id] },
			"aria-hidden": "true",
			children: /* @__PURE__ */ a("svg", {
				viewBox: "-8 -8 16 16",
				children: /* @__PURE__ */ a(ShopGlyph, {
					kind: id,
					ink: "#fff"
				})
			})
		}), name] }),
		pressed: !events && id === kind
	}))];
	return /* @__PURE__ */ a("div", {
		class: "event-kinds-wrap",
		ref: box,
		children: /* @__PURE__ */ a(Segmented, {
			label: tr("가게 종류"),
			class: "jkinds event-kinds",
			attr: "kind",
			items,
			onPick: (id) => id === "events" ? onEvents() : onKind(id)
		})
	});
}
export { KindBar };
