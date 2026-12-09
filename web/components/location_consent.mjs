import { legalHref } from "../i18n/index.mjs";
import { render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { LOCATION_CONSENT_TERMS, LOCATION_CONSENT_TEXT } from "../user/location_consent.mjs";
import { useEffect as A, useRef as T, useState as d } from "../npm/preact/hooks/dist/hooks.mjs";
import { LayerSheet } from "./layer_sheet.mjs";
// web/components/location_consent.tsx
function LocationConsent({ answer }) {
	const [open, setOpen] = d(false), card = T(null);
	A(() => {
		const frame = requestAnimationFrame(() => setOpen(true));
		card.current?.focus({ preventScroll: true });
		const key = (event) => {
			if (event.key === "Escape") {
				event.stopImmediatePropagation();
				answer(false);
			}
		};
		window.addEventListener("keydown", key, true);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("keydown", key, true);
		};
	}, []);
	return /* @__PURE__ */ a("div", {
		class: `login-sheet loc-consent${open ? " open" : ""}`,
		onClick: (event) => {
			if (event.target.classList.contains("login-scrim")) answer(false);
		},
		children: /* @__PURE__ */ a(LayerSheet, {
			labelledBy: "locConsentTitle",
			cardRef: card,
			children: [
				/* @__PURE__ */ a("h2", {
					id: "locConsentTitle",
					children: LOCATION_CONSENT_TEXT.title
				}),
				/* @__PURE__ */ a("p", {
					class: "loc-consent-body",
					children: LOCATION_CONSENT_TEXT.body
				}),
				/* @__PURE__ */ a("div", {
					class: "loc-consent-do",
					children: [/* @__PURE__ */ a("button", {
						type: "button",
						class: "loc-consent-btn agree",
						onClick: () => answer(true),
						children: LOCATION_CONSENT_TEXT.agree
					}), /* @__PURE__ */ a("button", {
						type: "button",
						class: "loc-consent-btn",
						onClick: () => answer(false),
						children: LOCATION_CONSENT_TEXT.cancel
					})]
				}),
				/* @__PURE__ */ a("a", {
					class: "loc-consent-link",
					href: legalHref(LOCATION_CONSENT_TERMS),
					target: "_blank",
					rel: "noopener noreferrer",
					children: LOCATION_CONSENT_TEXT.link
				})
			]
		})
	});
}
function askLocationConsent(box) {
	box.hidden = false;
	return new Promise((done) => {
		const answer = (ok) => {
			K(null, box);
			box.hidden = true;
			done(ok);
		};
		K(/* @__PURE__ */ a(LocationConsent, { answer }), box);
	});
}
export { LocationConsent, askLocationConsent };
