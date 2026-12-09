import { tr } from "../i18n/index.mjs";
import { Fragment as M } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
// web/components/sheet_frame.tsx
var SheetFrame = ({ followLabel = tr("이 열차 따라가기"), followHidden = true, children }) => /* @__PURE__ */ a(M, { children: [
	/* @__PURE__ */ a("button", {
		type: "button",
		class: "sheet-grab",
		"aria-label": tr("시트 높이 바꾸기"),
		title: tr("눌러서 높이 바꾸기 · 끌어내려 닫기")
	}),
	/* @__PURE__ */ a("button", {
		type: "button",
		class: "sheet-close",
		"aria-label": tr("닫기"),
		children: "✕"
	}),
	/* @__PURE__ */ a("div", {
		class: "sheet-body",
		children
	}),
	/* @__PURE__ */ a("button", {
		type: "button",
		class: "sheet-follow",
		hidden: followHidden,
		children: followLabel
	})
] });
export { SheetFrame };
