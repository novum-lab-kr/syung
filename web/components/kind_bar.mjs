import { tr } from "../i18n/index.mjs";
import { Fragment as M } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { useLayoutEffect as F, useRef as T } from "../npm/preact/hooks/dist/hooks.mjs";
import { Segmented } from "./segmented.mjs";
import { SHOP_COLOR, SHOP_KINDS } from "../map/shop_kinds.mjs";
import { ShopGlyph } from "./shop_glyph.mjs";
// web/components/kind_bar.tsx
var POSTER = /* @__PURE__ */ a("svg", {
	class: "event-kind-poster",
	viewBox: "0 0 24 24",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2.4",
	"stroke-linejoin": "round",
	"aria-hidden": "true",
	children: [/* @__PURE__ */ a("path", { d: "M4 2.5h16v19H4z" }), /* @__PURE__ */ a("path", {
		d: "M12 7l1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z",
		fill: "currentColor",
		stroke: "none"
	})]
});
function KindBar({ events, far, failed, onRetry, kind, onEvents, onNear, onKind }) {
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
		name: /* @__PURE__ */ a(M, { children: [POSTER, tr("문화 · 명소")] }),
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
	return /* @__PURE__ */ a(M, { children: [
		/* @__PURE__ */ a("div", {
			class: "event-kinds-wrap",
			ref: box,
			children: /* @__PURE__ */ a(Segmented, {
				label: tr("가게 종류"),
				class: "jkinds event-kinds",
				attr: "kind",
				items,
				onPick: (id) => {
					if (id === "events") onEvents();
					else onKind(id);
				}
			})
		}),
		/* @__PURE__ */ a("div", {
			role: "status",
			children: failed && /* @__PURE__ */ a("button", {
				type: "button",
				class: "fun-near fun-failed",
				onClick: onRetry,
				children: tr("명소를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.")
			})
		}),
		far && !failed && /* @__PURE__ */ a("button", {
			type: "button",
			class: "fun-near",
			onClick: onNear,
			children: tr("확대해서 명소 보기")
		})
	] });
}
export { KindBar };
