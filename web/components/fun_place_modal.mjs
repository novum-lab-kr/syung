import { tr } from "../i18n/index.mjs";
import { Fragment as M, render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { EXTERNAL, ROUTE } from "./icons.mjs";
import { useEffect as A, useRef as T, useState as d } from "../npm/preact/hooks/dist/hooks.mjs";
import { LayerSheet } from "./layer_sheet.mjs";
import { funPlaceLook } from "../map/fun_places.mjs";
// web/components/fun_place_modal.tsx
var FunPlaceGlyph = ({ kind }) => /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	"aria-hidden": "true",
	fill: "none",
	stroke: "#fff",
	"stroke-width": "2.4",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
	children: funPlaceLook(kind).icon.map((part) => /* @__PURE__ */ a("path", {
		d: part.d,
		fill: part.fill ? "#fff" : "none"
	}))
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
function Words({ view }) {
	const [full, setFull] = d(false), [cut, setCut] = d(false), box = T(null), text = T(null);
	A(() => {
		const line = text.current;
		if (!line || full) return;
		const watch = new ResizeObserver(() => setCut(line.scrollHeight > line.clientHeight + 1));
		watch.observe(line);
		return () => watch.disconnect();
	}, [view.overview, full]);
	A(() => {
		if (full) box.current?.focus({ preventScroll: true });
	}, [full]);
	return /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("div", {
		ref: box,
		class: `fun-words${view.overview && full ? " full" : ""}`,
		"aria-live": "polite",
		tabIndex: full ? 0 : void 0,
		children: [
			view.address && /* @__PURE__ */ a("p", {
				class: "fun-address",
				children: view.address
			}),
			view.overview && /* @__PURE__ */ a("p", {
				ref: text,
				class: "fun-overview",
				children: view.overview
			}),
			view.state === "loading" && /* @__PURE__ */ a("p", {
				class: "fun-address",
				children: tr("소개를 불러오고 있어요")
			}),
			view.state === "failed" && /* @__PURE__ */ a("p", {
				class: "fun-address",
				children: tr("소개를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.")
			})
		]
	}), view.overview && cut && !full && /* @__PURE__ */ a("button", {
		type: "button",
		class: "fun-more",
		onClick: () => setFull(true),
		children: tr("더 보기")
	})] });
}
function FunPlaceModal({ view, others = [], onOther, onRoute, onClose }) {
	const [open, setOpen] = d(false), [broken, setBroken] = d(""), root = T(null);
	const look = funPlaceLook(view.kind), image = view.image === broken ? "" : view.image;
	A(() => {
		const frame = requestAnimationFrame(() => setOpen(true));
		const card = root.current?.querySelector(".login-card");
		if (card) {
			card.tabIndex = -1;
			card.focus({ preventScroll: true });
		}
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
	return /* @__PURE__ */ a("div", {
		ref: root,
		class: `login-sheet event-modal fun-modal${open ? " open" : ""}`,
		onClick: (event) => {
			if (event.target.classList.contains("login-scrim")) onClose();
		},
		children: /* @__PURE__ */ a(LayerSheet, {
			labelledBy: "funPlaceTitle",
			children: [
				/* @__PURE__ */ a("div", {
					class: `em-media${image ? " has-img" : ""}`,
					children: [image ? /* @__PURE__ */ a("img", {
						class: "em-img",
						src: image,
						alt: "",
						decoding: "async",
						referrerpolicy: "no-referrer",
						onError: () => setBroken(image)
					}) : /* @__PURE__ */ a("div", {
						class: "em-face",
						"aria-hidden": "true"
					}), /* @__PURE__ */ a("button", {
						type: "button",
						class: "profile-x em-x",
						"aria-label": tr("닫기"),
						onClick: onClose,
						children: CLOSE
					})]
				}),
				/* @__PURE__ */ a("h2", {
					id: "funPlaceTitle",
					class: "em-name",
					children: view.name
				}),
				/* @__PURE__ */ a("span", {
					class: "em-kind fun-kind",
					style: { background: look.color },
					children: [/* @__PURE__ */ a(FunPlaceGlyph, { kind: view.kind }), look.name]
				}),
				/* @__PURE__ */ a(Words, { view }),
				others.length > 0 && /* @__PURE__ */ a("div", {
					class: "fun-others",
					children: [/* @__PURE__ */ a("p", { children: tr("이 자리의 다른 곳") }), others.map((other) => /* @__PURE__ */ a("button", {
						type: "button",
						onClick: () => onOther?.(other.id),
						children: [/* @__PURE__ */ a("i", {
							style: { background: funPlaceLook(other.kind).color },
							children: /* @__PURE__ */ a(FunPlaceGlyph, { kind: other.kind })
						}), other.name]
					}, other.id))]
				}),
				/* @__PURE__ */ a("div", {
					class: "em-do",
					children: [view.homepage && /* @__PURE__ */ a("a", {
						class: "sy-btn fun-link",
						href: view.homepage,
						target: "_blank",
						rel: "noopener noreferrer",
						children: [EXTERNAL, /* @__PURE__ */ a("span", { children: tr("자세히 보기") })]
					}), /* @__PURE__ */ a("button", {
						type: "button",
						class: "sy-btn sy-btn-primary em-route",
						onClick: onRoute,
						children: [ROUTE, /* @__PURE__ */ a("span", { children: tr("가는 길") })]
					})]
				}),
				view.source && /* @__PURE__ */ a("p", {
					class: "fun-source",
					children: tr("자료: {name}", { name: view.source })
				})
			]
		})
	});
}
var drawFunPlaceModal = (box, props) => K(/* @__PURE__ */ a(FunPlaceModal, { ...props }), box);
var clearFunPlaceModal = (box) => K(null, box);
export { FunPlaceGlyph, FunPlaceModal, clearFunPlaceModal, drawFunPlaceModal };
