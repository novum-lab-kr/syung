import { tr } from "../i18n/index.mjs";
import { spotLabel } from "../lib/place-name.mjs";
import { Fragment as M } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { useEffect as A, useRef as T, useState as d } from "../npm/preact/hooks/dist/hooks.mjs";
import { SHARE_ASK, SHARE_COPY_BY_HAND, SHARE_LABEL, SHARE_LOGIN, SHARE_ON_LABEL, SHARE_ON_TICKET, SHARE_TICKET, shareUntil } from "../lib/ride-share-send.mjs";
// web/components/ride_share.tsx
var SHARE_ICON = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	width: "22",
	height: "22",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
	"aria-hidden": "true",
	children: [/* @__PURE__ */ a("path", { d: "M12 15V4M7.5 8.5 12 4l4.5 4.5" }), /* @__PURE__ */ a("path", { d: "M8 11H6a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-2" })]
});
function useShare(sender) {
	const [state, setState] = d(sender.state);
	A(() => {
		setState(sender.state);
		return sender.subscribe(setState);
	}, [sender]);
	return state;
}
function RideShare({ sender, top }) {
	const state = useShare(sender);
	if (!state.shown) return null;
	const label = state.stage === "on" ? `${SHARE_LABEL} ${SHARE_ON_LABEL} — ${tr("보내기 · 끄기")}` : SHARE_LABEL;
	return /* @__PURE__ */ a("button", {
		type: "button",
		class: top === void 0 ? "rg-share" : "rg-share rg-share-map",
		style: top === void 0 ? void 0 : `top:calc(${top}px + var(--safe-top))`,
		title: label,
		"aria-label": label,
		onClick: () => sender.press(),
		children: SHARE_ICON
	});
}
function RideShareSheet({ sender }) {
	const state = useShare(sender);
	return state.open ? /* @__PURE__ */ a(ShareTicket, {
		sender,
		state,
		route: state.route ?? {
			from: tr("출발"),
			to: tr("도착")
		}
	}) : null;
}
function ShareTicket({ sender, state, route }) {
	const [open, setOpen] = d(false), first = T(null);
	const close = () => sender.close();
	A(() => {
		const frame = requestAnimationFrame(() => setOpen(true));
		first.current?.focus({ preventScroll: true });
		const key = (event) => {
			if (event.key === "Escape") {
				event.stopImmediatePropagation();
				close();
			}
		};
		window.addEventListener("keydown", key, true);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("keydown", key, true);
		};
	}, []);
	const on = state.stage === "on", making = state.stage === "making";
	A(() => {
		if (on || state.login) first.current?.focus({ preventScroll: true });
	}, [on, state.login]);
	let title = SHARE_ASK.title;
	if (state.stage === "off") title = SHARE_LABEL;
	if (on) title = SHARE_ON_TICKET.title;
	return /* @__PURE__ */ a("div", {
		class: `rg-ticket-wrap${open ? " open" : ""}`,
		children: [/* @__PURE__ */ a("div", {
			class: "rg-ticket-scrim",
			onClick: close
		}), /* @__PURE__ */ a("div", {
			class: "rg-ticket",
			role: "dialog",
			"aria-modal": "true",
			"aria-labelledby": "rgShareTitle",
			children: [
				/* @__PURE__ */ a("div", {
					class: "rg-ticket-front",
					children: [
						/* @__PURE__ */ a("p", {
							class: "rg-ticket-kind",
							children: SHARE_TICKET.kind
						}),
						/* @__PURE__ */ a("p", {
							class: "rg-ticket-route",
							children: [
								/* @__PURE__ */ a("span", { children: spotLabel(route.from) }),
								/* @__PURE__ */ a("i", {
									"aria-hidden": "true",
									children: "→"
								}),
								/* @__PURE__ */ a("span", { children: spotLabel(route.to) })
							]
						}),
						/* @__PURE__ */ a("h2", {
							id: "rgShareTitle",
							class: "rg-ticket-title",
							children: title
						}),
						(state.stage === "ask" || making) && /* @__PURE__ */ a("ul", {
							class: "rg-share-points",
							children: SHARE_ASK.points.map((point) => /* @__PURE__ */ a("li", { children: point }, point))
						}),
						state.login && /* @__PURE__ */ a("p", {
							class: "rg-ticket-login",
							children: SHARE_LOGIN.text
						}),
						on && state.expiresAt !== null && /* @__PURE__ */ a("p", {
							class: "rg-ticket-until",
							children: shareUntil(state.expiresAt)
						}),
						state.note && /* @__PURE__ */ a("p", {
							class: "rg-share-note",
							role: "status",
							children: state.note
						}),
						on && state.url && state.note === SHARE_COPY_BY_HAND && /* @__PURE__ */ a("input", {
							class: "rg-ticket-url",
							type: "text",
							readOnly: true,
							value: state.url,
							"aria-label": tr("공유 링크"),
							onFocus: (event) => event.currentTarget.select()
						})
					]
				}),
				/* @__PURE__ */ a("div", {
					class: "rg-ticket-tear",
					"aria-hidden": "true"
				}),
				/* @__PURE__ */ a("div", {
					class: "rg-ticket-do",
					children: /* @__PURE__ */ a(TicketButtons, {
						sender,
						state,
						first,
						making
					})
				})
			]
		})]
	});
}
function TicketButtons({ sender, state, first, making }) {
	const close = () => sender.close();
	if (state.login) return /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("button", {
		type: "button",
		class: "sy-btn sy-btn-secondary",
		onClick: close,
		children: SHARE_LOGIN.no
	}), /* @__PURE__ */ a("button", {
		type: "button",
		class: "sy-btn sy-btn-primary",
		ref: first,
		onClick: () => sender.login(),
		children: SHARE_LOGIN.go
	})] });
	if (state.stage === "off") return /* @__PURE__ */ a("button", {
		type: "button",
		class: "sy-btn sy-btn-primary",
		ref: first,
		onClick: close,
		children: tr("확인")
	});
	if (state.stage === "on") return /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("button", {
		type: "button",
		class: "sy-btn sy-btn-secondary",
		onClick: () => void sender.stop(),
		children: SHARE_ON_TICKET.off
	}), /* @__PURE__ */ a("button", {
		type: "button",
		class: "sy-btn sy-btn-primary",
		ref: first,
		onClick: () => void sender.send(),
		children: SHARE_ON_TICKET.again
	})] });
	const start = async () => {
		await sender.start();
		if (sender.state.stage === "on") await sender.send(true);
	};
	return /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("button", {
		type: "button",
		class: "sy-btn sy-btn-secondary",
		onClick: close,
		children: SHARE_ASK.no
	}), /* @__PURE__ */ a("button", {
		type: "button",
		class: "sy-btn sy-btn-primary",
		ref: first,
		disabled: making,
		"aria-busy": making ? "true" : void 0,
		onClick: () => void start(),
		children: making ? SHARE_TICKET.making : SHARE_TICKET.yes
	})] });
}
export { RideShare, RideShareSheet };
