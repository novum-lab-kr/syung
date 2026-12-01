import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
// web/components/crowd_line.tsx
var Dot = ({ level }) => /* @__PURE__ */ a("i", {
	style: `--c:var(--crowd-${level})`,
	"aria-hidden": "true"
});
function CrowdNowLine({ view }) {
	return /* @__PURE__ */ a("p", {
		class: "crowd-line",
		children: [/* @__PURE__ */ a(Dot, { level: view.level }), /* @__PURE__ */ a("span", { children: [
			/* @__PURE__ */ a("b", { children: view.name }),
			" 지금 ",
			/* @__PURE__ */ a("b", { children: view.levelName }),
			view.next && ` · ${view.next}`
		] })]
	});
}
function CrowdArriveLine({ view }) {
	return /* @__PURE__ */ a("p", {
		class: "crowd-line row",
		children: [/* @__PURE__ */ a(Dot, { level: view.level }), /* @__PURE__ */ a("span", { children: [
			view.hour,
			"시쯤 도착 · ",
			view.name,
			" ",
			/* @__PURE__ */ a("b", { children: view.levelName })
		] })]
	});
}
export { CrowdArriveLine, CrowdNowLine };
