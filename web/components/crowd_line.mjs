import { render as K } from "../npm/preact/dist/preact.mjs";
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
function CrowdLegend() {
	return /* @__PURE__ */ a("p", {
		class: "crowd-legend-line",
		children: [
			/* @__PURE__ */ a("span", { children: [/* @__PURE__ */ a(Dot, { level: 2 }), "약간 붐빔"] }),
			/* @__PURE__ */ a("span", { children: [/* @__PURE__ */ a(Dot, { level: 3 }), "붐빔"] }),
			/* @__PURE__ */ a("span", {
				class: "src",
				children: "· 서울시 실시간"
			})
		]
	});
}
function drawCrowdTip(box, view, at) {
	box.hidden = !view;
	K(view ? /* @__PURE__ */ a(CrowdNowLine, { view }) : null, box);
	if (!view || !at) return;
	const half = box.offsetWidth / 2, width = box.parentElement?.clientWidth ?? 0;
	const left = Math.max(half + 8, Math.min(at.x, width - half - 8));
	box.style.left = `${left}px`;
	box.style.top = `${at.y}px`;
	box.style.setProperty("--tail", `${at.x - left}px`);
}
export { CrowdArriveLine, CrowdLegend, CrowdNowLine, drawCrowdTip };
