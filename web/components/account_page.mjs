import { legalHref, tr } from "../i18n/index.mjs";
import { Fragment as M } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { useEffect as A, useRef as T, useState as d } from "../npm/preact/hooks/dist/hooks.mjs";
import { LayerSheet } from "./layer_sheet.mjs";
// web/components/account_page.tsx
var LEGAL = [
	["./privacy.html", tr("개인정보처리방침")],
	["./terms.html", tr("이용약관")],
	["./location-terms.html", tr("위치기반서비스 이용약관")]
];
var OPEN = /* @__PURE__ */ a("svg", {
	class: "menu-chev",
	viewBox: "0 0 24 24",
	"aria-hidden": "true",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
	children: [/* @__PURE__ */ a("path", { d: "M14 4h6v6M20 4l-9 9" }), /* @__PURE__ */ a("path", { d: "M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" })]
});
var CHEVRON = /* @__PURE__ */ a("svg", {
	class: "menu-chev",
	viewBox: "0 0 24 24",
	"aria-hidden": "true",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
	children: /* @__PURE__ */ a("path", { d: "m9 6 6 6-6 6" })
});
var monthDay = (seconds) => {
	const date = /* @__PURE__ */ new Date(seconds * 1e3);
	return tr("{month}월 {day}일", {
		month: date.getMonth() + 1,
		day: date.getDate()
	});
};
function DeviceList({ sessions, busy, onLogoutDevice, onLogoutOthers, onExport }) {
	return /* @__PURE__ */ a(M, { children: [
		/* @__PURE__ */ a("p", {
			class: "acct-sub",
			children: tr("로그인한 기기 {n}대", { n: sessions.length })
		}),
		/* @__PURE__ */ a("ul", {
			class: "dv-list",
			children: sessions.map((item) => /* @__PURE__ */ a("li", {
				"data-session": item.id,
				children: [
					/* @__PURE__ */ a("span", {
						class: "dv-name",
						children: [item.device, item.current && /* @__PURE__ */ a("em", { children: tr("이 기기") })]
					}),
					/* @__PURE__ */ a("small", { children: tr("마지막 사용 {used} · 로그인 {login}", {
						used: monthDay(item.lastUsedAt),
						login: monthDay(item.createdAt)
					}) }),
					!item.current && /* @__PURE__ */ a("button", {
						type: "button",
						class: "dv-out",
						disabled: busy.includes(item.id),
						onClick: () => onLogoutDevice?.(item.id),
						children: tr("로그아웃")
					})
				]
			}))
		}),
		/* @__PURE__ */ a("div", {
			class: "dv-actions",
			children: [sessions.length > 1 && /* @__PURE__ */ a("button", {
				type: "button",
				id: "deviceOthers",
				onClick: () => onLogoutOthers?.(),
				children: tr("다른 기기 모두 로그아웃")
			}), /* @__PURE__ */ a("button", {
				type: "button",
				id: "dataExport",
				onClick: () => onExport?.(),
				children: tr("내 데이터 내려받기")
			})]
		}),
		/* @__PURE__ */ a("p", {
			class: "st-note",
			children: tr("내려받기: 회원 정보 · 로그인 기기 · 승차권 · 날짜별 사용 횟수를 JSON 파일 하나로 받아요.")
		})
	] });
}
function DeleteAsk({ busy, no, yes }) {
	const [open, setOpen] = d(false), sure = T(null);
	const busyRef = T(busy);
	busyRef.current = busy;
	const cancel = () => {
		if (busyRef.current) return;
		no();
		document.getElementById("accountDelete")?.focus({ preventScroll: true });
	};
	A(() => {
		const frame = requestAnimationFrame(() => setOpen(true));
		sure.current?.focus({ preventScroll: true });
		const key = (event) => {
			if (event.key === "Escape") {
				event.stopImmediatePropagation();
				cancel();
			}
		};
		window.addEventListener("keydown", key, true);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("keydown", key, true);
		};
	}, []);
	return /* @__PURE__ */ a("div", {
		id: "accountConfirm",
		class: `login-sheet account-ask${open ? " open" : ""}`,
		onClick: (event) => {
			if (event.target.classList.contains("login-scrim")) cancel();
		},
		children: /* @__PURE__ */ a(LayerSheet, {
			labelledBy: "accountConfirmTitle",
			children: [/* @__PURE__ */ a("h2", {
				id: "accountConfirmTitle",
				children: tr("탈퇴하면 승차권까지 모두 지워져요")
			}), /* @__PURE__ */ a("div", {
				class: "account-ask-do",
				children: [/* @__PURE__ */ a("button", {
					id: "accountConfirmNo",
					type: "button",
					class: "sy-btn sy-btn-secondary",
					disabled: busy,
					onClick: cancel,
					children: tr("취소")
				}), /* @__PURE__ */ a("button", {
					id: "accountConfirmYes",
					type: "button",
					class: "sy-btn sy-btn-primary danger",
					ref: sure,
					disabled: busy,
					onClick: yes,
					children: tr("탈퇴")
				})]
			})]
		})
	});
}
function AccountPage({ profile, statsShown, stats, safeShown, safe, confirmOpen, deleting = false, onLogout, onDeleteAsk, onDeleteNo, onDeleteYes }) {
	return /* @__PURE__ */ a(M, { children: [
		profile,
		/* @__PURE__ */ a("section", {
			id: "accountStats",
			class: "acct-sec",
			"aria-labelledby": "accountStatsTitle",
			hidden: !statsShown,
			children: [/* @__PURE__ */ a("h4", {
				id: "accountStatsTitle",
				class: "pf-l",
				children: tr("내 통계")
			}), /* @__PURE__ */ a("div", {
				id: "accountStatsBody",
				"aria-live": "polite",
				children: stats
			})]
		}),
		/* @__PURE__ */ a("section", {
			id: "accountSafe",
			class: "acct-sec",
			"aria-labelledby": "accountSafeTitle",
			hidden: !safeShown,
			children: [/* @__PURE__ */ a("h4", {
				id: "accountSafeTitle",
				class: "pf-l",
				children: tr("계정")
			}), /* @__PURE__ */ a("div", {
				id: "accountSafeBody",
				children: safe
			})]
		}),
		/* @__PURE__ */ a("h4", {
			id: "accountLegalTitle",
			class: "pf-l account-group-h",
			children: tr("약관 및 정책")
		}),
		/* @__PURE__ */ a("div", {
			class: "account-group",
			role: "group",
			"aria-labelledby": "accountLegalTitle",
			children: LEGAL.map(([href, label]) => /* @__PURE__ */ a("a", {
				class: "menu-item",
				href: legalHref(href),
				target: "_blank",
				rel: "noopener",
				children: [/* @__PURE__ */ a("span", {
					class: "setting-name",
					children: label
				}), OPEN]
			}))
		}),
		/* @__PURE__ */ a("div", {
			class: "account-group",
			children: [/* @__PURE__ */ a("button", {
				id: "accountLogout",
				class: "menu-item",
				type: "button",
				onClick: () => onLogout?.(),
				children: /* @__PURE__ */ a("span", {
					class: "setting-name",
					children: tr("로그아웃")
				})
			}), /* @__PURE__ */ a("button", {
				id: "accountDelete",
				type: "button",
				class: "menu-item account-delete",
				onClick: () => onDeleteAsk?.(),
				children: [/* @__PURE__ */ a("span", {
					class: "setting-name",
					children: tr("탈퇴하기")
				}), CHEVRON]
			})]
		}),
		confirmOpen && /* @__PURE__ */ a(DeleteAsk, {
			busy: deleting,
			no: () => onDeleteNo?.(),
			yes: () => onDeleteYes?.()
		})
	] });
}
export { AccountPage, DeviceList };
