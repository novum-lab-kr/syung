import { render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { EXTERNAL, ROUTE } from "./icons.mjs";
import { useEffect as A, useRef as T, useState as d } from "../npm/preact/hooks/dist/hooks.mjs";
import { LayerSheet } from "./layer_sheet.mjs";
// web/components/event_modal.tsx
var CLOSE = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	"aria-hidden": "true",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2.2",
	"stroke-linecap": "round",
	children: /* @__PURE__ */ a("path", { d: "M6 6l12 12M18 6L6 18" })
});
function EventModal({ view, onRoute, onClose }) {
	const [open, setOpen] = d(false), [broken, setBroken] = d(false), closeBtn = T(null);
	const hasImage = Boolean(view.image) && !broken;
	A(() => {
		const frame = requestAnimationFrame(() => setOpen(true));
		closeBtn.current?.focus({ preventScroll: true });
		const key = (event) => {
			if (event.key === "Escape") {
				event.stopImmediatePropagation();
				onClose();
			}
		};
		window.addEventListener("keydown", key, true);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("keydown", key, true);
		};
	}, []);
	const facts = [
		["장소", view.venue],
		["날짜", view.date],
		["요금", view.fee]
	].filter(([, text]) => text);
	return /* @__PURE__ */ a("div", {
		class: `login-sheet event-modal${open ? " open" : ""}`,
		onClick: (event) => {
			if (event.target.classList.contains("login-scrim")) onClose();
		},
		children: /* @__PURE__ */ a(LayerSheet, {
			labelledBy: "eventModalTitle",
			children: [
				/* @__PURE__ */ a("div", {
					class: "em-media",
					children: [hasImage ? /* @__PURE__ */ a("img", {
						class: "em-img",
						src: view.image,
						alt: "",
						decoding: "async",
						referrerpolicy: "no-referrer",
						onError: () => setBroken(true)
					}) : /* @__PURE__ */ a("div", {
						class: "em-face",
						"aria-hidden": "true"
					}), /* @__PURE__ */ a("button", {
						type: "button",
						class: "profile-x em-x",
						"aria-label": "닫기",
						ref: closeBtn,
						onClick: onClose,
						children: CLOSE
					})]
				}),
				/* @__PURE__ */ a("h2", {
					id: "eventModalTitle",
					class: "em-name",
					children: view.name
				}),
				view.kind && /* @__PURE__ */ a("span", {
					class: "em-kind",
					children: view.kind
				}),
				facts.length > 0 && /* @__PURE__ */ a("dl", {
					class: "em-facts",
					children: facts.map(([label, text]) => /* @__PURE__ */ a("div", { children: [/* @__PURE__ */ a("dt", { children: label }), /* @__PURE__ */ a("dd", { children: text })] }))
				}),
				/* @__PURE__ */ a("div", {
					class: "em-do",
					children: [/* @__PURE__ */ a("button", {
						type: "button",
						class: "sy-btn sy-btn-primary em-route",
						onClick: onRoute,
						children: [ROUTE, /* @__PURE__ */ a("span", { children: "가는 길" })]
					}), view.link && /* @__PURE__ */ a("a", {
						class: "sy-btn em-link",
						href: view.link,
						target: "_blank",
						rel: "noopener noreferrer",
						children: [EXTERNAL, /* @__PURE__ */ a("span", { children: "행사 홈페이지" })]
					})]
				})
			]
		})
	});
}
var drawEventModal = (box, props) => K(/* @__PURE__ */ a(EventModal, { ...props }), box);
var clearEventModal = (box) => K(null, box);
export { EventModal, clearEventModal, drawEventModal };
