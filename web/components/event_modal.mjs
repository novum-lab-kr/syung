import { tr } from "../i18n/index.mjs";
import { render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { EXTERNAL, ROUTE } from "./icons.mjs";
import { eventKindColor, eventKindLabel } from "../map/events.mjs";
import { useEffect as A, useRef as T, useState as d } from "../npm/preact/hooks/dist/hooks.mjs";
import { LayerSheet } from "./layer_sheet.mjs";
// web/components/event_modal.tsx
var ZOOM = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	"aria-hidden": "true",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2.2",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
	children: /* @__PURE__ */ a("path", { d: "M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6" })
});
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
	const [open, setOpen] = d(false), [broken, setBroken] = d(false), [zoom, setZoom] = d(false);
	const zoomRef = T(zoom), zoomBtn = T(null), zoomBox = T(null), root = T(null);
	const zoomByKey = T(false);
	zoomRef.current = zoom;
	const hasImage = Boolean(view.image) && !broken;
	const focusCard = () => {
		const card = root.current?.querySelector(".login-card");
		if (!card) return;
		card.tabIndex = -1;
		card.focus({ preventScroll: true });
	};
	A(() => {
		const frame = requestAnimationFrame(() => setOpen(true));
		focusCard();
		const key = (event) => {
			if (event.key !== "Escape") return;
			event.stopImmediatePropagation();
			if (zoomRef.current) {
				zoomByKey.current = true;
				setZoom(false);
			} else onClose();
		};
		window.addEventListener("keydown", key, true);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("keydown", key, true);
		};
	}, []);
	const zoomOpened = T(false);
	A(() => {
		if (zoom) zoomBox.current?.focus({ preventScroll: true });
		else if (zoomOpened.current && zoomByKey.current) zoomBtn.current?.focus({ preventScroll: true });
		else if (zoomOpened.current) focusCard();
		zoomOpened.current = zoom;
		zoomByKey.current = false;
	}, [zoom]);
	const facts = [
		[tr("장소"), view.venue],
		[tr("날짜"), view.date],
		[tr("요금"), view.fee]
	].filter(([, text]) => text);
	return /* @__PURE__ */ a("div", {
		ref: root,
		class: `login-sheet event-modal${open ? " open" : ""}`,
		onClick: (event) => {
			if (event.target.classList.contains("login-scrim")) onClose();
		},
		children: [/* @__PURE__ */ a(LayerSheet, {
			labelledBy: "eventModalTitle",
			children: [
				/* @__PURE__ */ a("div", {
					class: `em-media${hasImage ? " has-img" : ""}`,
					children: [
						hasImage && /* @__PURE__ */ a("img", {
							class: "em-blur",
							src: view.image,
							alt: "",
							"aria-hidden": "true",
							decoding: "async",
							referrerpolicy: "no-referrer"
						}),
						hasImage ? /* @__PURE__ */ a("img", {
							class: "em-img",
							src: view.image,
							alt: "",
							decoding: "async",
							referrerpolicy: "no-referrer",
							onError: () => setBroken(true),
							onClick: () => setZoom(true)
						}) : /* @__PURE__ */ a("div", {
							class: "em-face",
							"aria-hidden": "true"
						}),
						hasImage && /* @__PURE__ */ a("button", {
							type: "button",
							class: "em-zoom-btn",
							"aria-label": tr("그림 크게 보기"),
							ref: zoomBtn,
							onClick: () => setZoom(true),
							children: ZOOM
						}),
						/* @__PURE__ */ a("button", {
							type: "button",
							class: "profile-x em-x",
							"aria-label": tr("닫기"),
							onClick: onClose,
							children: CLOSE
						})
					]
				}),
				/* @__PURE__ */ a("h2", {
					id: "eventModalTitle",
					class: "em-name",
					children: view.name
				}),
				view.kind && /* @__PURE__ */ a("span", {
					class: "em-kind",
					style: { background: eventKindColor(view.kind) },
					children: eventKindLabel(view.kind)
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
						children: [ROUTE, /* @__PURE__ */ a("span", { children: tr("가는 길") })]
					}), view.link && /* @__PURE__ */ a("a", {
						class: "sy-btn em-link",
						href: view.link,
						target: "_blank",
						rel: "noopener noreferrer",
						children: [EXTERNAL, /* @__PURE__ */ a("span", { children: tr("행사 홈페이지") })]
					})]
				})
			]
		}), zoom && hasImage && /* @__PURE__ */ a("div", {
			class: "em-zoom",
			role: "dialog",
			"aria-label": tr("행사 그림 크게 보기"),
			tabIndex: -1,
			ref: zoomBox,
			onClick: (event) => {
				zoomByKey.current = event.detail === 0;
				setZoom(false);
			},
			children: [/* @__PURE__ */ a("img", {
				src: view.image,
				alt: view.name,
				decoding: "async",
				referrerpolicy: "no-referrer"
			}), /* @__PURE__ */ a("button", {
				type: "button",
				class: "profile-x em-zoom-x",
				"aria-label": tr("크게 보기 닫기"),
				children: CLOSE
			})]
		})]
	});
}
var drawEventModal = (box, props) => K(/* @__PURE__ */ a(EventModal, { ...props }), box);
var clearEventModal = (box) => K(null, box);
export { EventModal, clearEventModal, drawEventModal };
