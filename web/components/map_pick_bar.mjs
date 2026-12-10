import { tr } from "../i18n/index.mjs";
import { render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
// web/components/map_pick_bar.tsx
function drawPickBar(box, view) {
	box.hidden = !view;
	K(view ? /* @__PURE__ */ a("div", {
		class: "pick-card",
		children: [/* @__PURE__ */ a("p", {
			class: "pick-hint",
			children: tr("지도를 움직여 핀을 맞춰 주세요")
		}), /* @__PURE__ */ a("div", {
			class: "pick-ends",
			role: "group",
			"aria-busy": view.waiting,
			children: [/* @__PURE__ */ a("button", {
				type: "button",
				disabled: view.waiting,
				onClick: view.cancel,
				children: tr("취소")
			}), /* @__PURE__ */ a("button", {
				type: "button",
				class: "to",
				disabled: view.waiting,
				onClick: view.ok,
				children: tr("이 자리로")
			})]
		})]
	}) : null, box);
}
export { drawPickBar };
