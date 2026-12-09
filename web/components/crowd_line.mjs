import { stationName, tr, trPieces } from "../i18n/index.mjs";
import { render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
// web/components/crowd_line.tsx
var placeName = (name) => {
	const shown = stationName(name);
	if (shown === name) return name;
	return name.endsWith("역") ? tr("{station}역", { station: shown }) : shown;
};
var Dot = ({ level }) => /* @__PURE__ */ a("i", {
	style: `--c:var(--crowd-${level})`,
	"aria-hidden": "true"
});
function CrowdNowLine({ view }) {
	return /* @__PURE__ */ a("p", {
		class: "crowd-line",
		children: [/* @__PURE__ */ a(Dot, { level: view.level }), /* @__PURE__ */ a("span", { children: [
			/* @__PURE__ */ a("b", { children: placeName(view.name) }),
			" ",
			tr("지금"),
			" ",
			/* @__PURE__ */ a("b", { children: view.levelName }),
			view.next && ` · ${view.next}`
		] })]
	});
}
function CrowdArriveLine({ view }) {
	return /* @__PURE__ */ a("p", {
		class: "crowd-line row",
		children: [/* @__PURE__ */ a(Dot, { level: view.level }), /* @__PURE__ */ a("span", { children: trPieces("{hour}시쯤 도착 · {name} {level}", {
			hour: view.hour,
			name: placeName(view.name)
		}, { level: /* @__PURE__ */ a("b", { children: view.levelName }) }) })]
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
export { CrowdArriveLine, CrowdNowLine, drawCrowdTip };
