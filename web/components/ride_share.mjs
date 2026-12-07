import { Fragment as M } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { useEffect as A, useRef as T, useState as d } from "../npm/preact/hooks/dist/hooks.mjs";
import { SHARE_ASK, SHARE_LABEL, SHARE_ON_LABEL, SHARE_TICKET, shareSmsHref, shareUntil } from "../lib/ride-share-send.mjs";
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
var KAKAO_ICON = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	"aria-hidden": "true",
	children: /* @__PURE__ */ a("path", {
		d: "M12 4C7 4 3 7.1 3 11c0 2.5 1.7 4.7 4.2 5.9l-.9 3.3c-.1.3.3.6.6.4l3.9-2.6c.4 0 .8.1 1.2.1 5 0 9-3.1 9-7S17 4 12 4z",
		fill: "currentColor"
	})
});
var SMS_ICON = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
	"aria-hidden": "true",
	children: [/* @__PURE__ */ a("path", { d: "M4 5h16v11H9l-5 4z" }), /* @__PURE__ */ a("path", { d: "M8 9.5h8M8 12.5h5" })]
});
var MORE_ICON = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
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
	const label = state.stage === "on" ? `${SHARE_LABEL} ${SHARE_ON_LABEL} — 보내기 · 끄기` : SHARE_LABEL;
	return /* @__PURE__ */ a("button", {
		type: "button",
		class: top === void 0 ? "rg-share" : "rg-share rg-share-map",
		style: top === void 0 ? void 0 : `top:${top}px`,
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
			from: "출발",
			to: "도착"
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
		if (on) first.current?.focus({ preventScroll: true });
	}, [on]);
	if (on) return /* @__PURE__ */ a("div", {
		class: `rg-ticket-wrap${open ? " open" : ""}`,
		children: [/* @__PURE__ */ a("div", {
			class: "rg-ticket-scrim",
			onClick: close
		}), /* @__PURE__ */ a(ShareOnNote, {
			sender,
			state,
			route,
			first
		})]
	});
	const title = state.stage === "off" ? SHARE_LABEL : SHARE_ASK.title;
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
								/* @__PURE__ */ a("span", { children: route.from }),
								/* @__PURE__ */ a("i", {
									"aria-hidden": "true",
									children: "→"
								}),
								/* @__PURE__ */ a("span", { children: route.to })
							]
						}),
						/* @__PURE__ */ a("h2", {
							id: "rgShareTitle",
							class: "rg-ticket-title",
							children: title
						}),
						state.stage !== "off" && /* @__PURE__ */ a("ul", {
							class: "rg-share-points",
							children: SHARE_ASK.points.map((point) => /* @__PURE__ */ a("li", { children: point }, point))
						}),
						state.note && /* @__PURE__ */ a("p", {
							class: "rg-share-note",
							role: "status",
							children: state.note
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
	if (state.stage === "off") return /* @__PURE__ */ a("button", {
		type: "button",
		class: "sy-btn sy-btn-primary",
		ref: first,
		onClick: close,
		children: "확인"
	});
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
		onClick: () => void sender.start(),
		children: making ? SHARE_TICKET.making : SHARE_TICKET.yes
	})] });
}
function ShareOnNote({ sender, state, route, first }) {
	const url = state.url;
	return /* @__PURE__ */ a("div", {
		class: "rg-note",
		role: "dialog",
		"aria-modal": "true",
		"aria-labelledby": "rgShareTitle",
		children: [
			/* @__PURE__ */ a("svg", {
				class: "rg-note-defs",
				width: "0",
				height: "0",
				"aria-hidden": "true",
				children: /* @__PURE__ */ a("filter", {
					id: "rg-note-crayon",
					x: "-20%",
					y: "-20%",
					width: "140%",
					height: "140%",
					children: [
						/* @__PURE__ */ a("feTurbulence", {
							type: "fractalNoise",
							baseFrequency: ".12",
							numOctaves: "2",
							seed: "4",
							result: "wobble"
						}),
						/* @__PURE__ */ a("feDisplacementMap", {
							in: "SourceGraphic",
							in2: "wobble",
							scale: "2.6",
							result: "shape"
						}),
						/* @__PURE__ */ a("feTurbulence", {
							type: "fractalNoise",
							baseFrequency: ".8 .5",
							numOctaves: "2",
							seed: "9"
						}),
						/* @__PURE__ */ a("feColorMatrix", {
							values: "0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.6 2.4",
							result: "grain"
						}),
						/* @__PURE__ */ a("feComposite", {
							in: "shape",
							in2: "grain",
							operator: "in"
						})
					]
				})
			}),
			/* @__PURE__ */ a("div", {
				class: "rg-note-head",
				children: [/* @__PURE__ */ a("svg", {
					class: "rg-note-line",
					viewBox: "0 0 28 86",
					fill: "none",
					"stroke-linecap": "round",
					"aria-hidden": "true",
					children: /* @__PURE__ */ a("g", {
						filter: "url(#rg-note-crayon)",
						children: [/* @__PURE__ */ a("path", {
							d: "M14 0V58",
							"stroke-width": "4.4"
						}), /* @__PURE__ */ a("circle", {
							cx: "14",
							cy: "70",
							r: "7",
							"stroke-width": "4"
						})]
					})
				}), /* @__PURE__ */ a("div", {
					class: "rg-note-words",
					children: [
						/* @__PURE__ */ a("p", {
							class: "rg-note-route",
							children: [
								route.from,
								" → ",
								route.to
							]
						}),
						/* @__PURE__ */ a("h2", {
							id: "rgShareTitle",
							class: "rg-note-title",
							children: [/* @__PURE__ */ a("svg", {
								class: "rg-note-mark",
								viewBox: "0 0 200 24",
								preserveAspectRatio: "none",
								fill: "none",
								"stroke-linecap": "round",
								"aria-hidden": "true",
								children: /* @__PURE__ */ a("g", {
									filter: "url(#rg-note-crayon)",
									children: /* @__PURE__ */ a("path", {
										d: "M4 15C60 11 130 10 196 12",
										"stroke-width": "13"
									})
								})
							}), /* @__PURE__ */ a("span", { children: "지금 내 길 공유 중" })]
						}),
						state.expiresAt !== null && /* @__PURE__ */ a("p", {
							class: "rg-note-until",
							children: shareUntil(state.expiresAt)
						})
					]
				})]
			}),
			url && /* @__PURE__ */ a("div", {
				class: "rg-note-list",
				children: [
					state.kakao && /* @__PURE__ */ a("button", {
						type: "button",
						class: "rg-note-go",
						ref: first,
						onClick: () => void sender.sendKakao(),
						children: [/* @__PURE__ */ a("i", {
							class: "rg-note-ic kakao",
							children: KAKAO_ICON
						}), "카카오톡으로 보내기"]
					}),
					/* @__PURE__ */ a("a", {
						class: "rg-note-go",
						href: shareSmsHref(url),
						children: [/* @__PURE__ */ a("i", {
							class: "rg-note-ic",
							children: SMS_ICON
						}), "문자로 보내기"]
					}),
					/* @__PURE__ */ a("button", {
						type: "button",
						class: "rg-note-go",
						ref: state.kakao ? void 0 : first,
						onClick: () => void sender.send(),
						children: [/* @__PURE__ */ a("i", {
							class: "rg-note-ic",
							children: MORE_ICON
						}), "다른 앱 · 링크 복사"]
					})
				]
			}),
			url && /* @__PURE__ */ a("input", {
				class: "rg-note-url",
				type: "text",
				readOnly: true,
				value: url,
				"aria-label": "공유 링크",
				onFocus: (event) => event.currentTarget.select()
			}),
			state.note && /* @__PURE__ */ a("p", {
				class: "rg-share-note",
				role: "status",
				children: state.note
			}),
			/* @__PURE__ */ a("div", {
				class: "rg-note-off",
				children: [/* @__PURE__ */ a("span", { children: "그만 보여 주고 싶으면" }), /* @__PURE__ */ a("button", {
					type: "button",
					onClick: () => void sender.stop(),
					children: "공유 끄기"
				})]
			})
		]
	});
}
export { RideShare, RideShareSheet };
