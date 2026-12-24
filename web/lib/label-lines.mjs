import { lang } from "../i18n/index.mjs";
// web/lib/label-lines.mts
var NO_START = /^[ァィゥェォャュョヮッヵヶぁぃぅぇぉゃゅょゎっーゝゞヽヾ々・、。，．.,:;!?！？)\]}）」』】〕〉》…-]/;
var NO_END = /[(\[{（「『【〔〈《]$/;
var PIECES = /[!-~\u00a0-\u024f]+|\s+|[^]/gu;
var SLACK = 2;
var widthOf = (text) => {
	let width = 0;
	for (const char of text) width += /\s/.test(char) ? .3 : /[!-~\u00a0-\u024f]/.test(char) ? .58 : 1;
	return width;
};
var breakCost = (before, after) => /\s$/.test(before) || /[・.,/)）]$/.test(before) || /^[(（「]/.test(after) ? 0 : after.startsWith("ン") ? 14 : 8;
function breakJapanese(text, maxEm) {
	const total = widthOf(text);
	if (total <= maxEm + SLACK) return text;
	const units = [];
	for (const piece of text.match(PIECES) ?? []) {
		const last = units.at(-1);
		if (last !== void 0 && (/^\s/.test(piece) || NO_START.test(piece) || NO_END.test(last))) units[units.length - 1] = last + piece;
		else units.push(piece);
	}
	const target = total / Math.ceil(total / maxEm);
	const best = [{
		cost: 0,
		from: 0
	}];
	for (let end = 1; end <= units.length; end++) {
		let found = {
			cost: Infinity,
			from: 0
		};
		for (let from = end - 1; from >= 0; from--) {
			const width = widthOf(units.slice(from, end).join("").trim()), over = Math.max(0, width - maxEm);
			const cost = (best[from]?.cost ?? 0) + (width - target) ** 2 + over ** 2 * 20 + (from ? breakCost(units[from - 1] ?? "", units[from] ?? "") : 0);
			if (cost < found.cost) found = {
				cost,
				from
			};
			if (over > maxEm) break;
		}
		best.push(found);
	}
	const lines = [];
	for (let end = units.length; end > 0; end = best[end]?.from ?? 0) lines.unshift(units.slice(best[end]?.from ?? 0, end).join("").trim());
	return lines.join("\n");
}
var known = /* @__PURE__ */ new Map();
function withLines(features, field, maxEm) {
	if (lang() !== "ja") return features;
	return features.map((feature) => {
		const text = feature.properties[field];
		if (typeof text !== "string") return feature;
		const key = `${maxEm}|${text}`;
		let lines = known.get(key);
		if (lines === void 0) {
			lines = breakJapanese(text, maxEm);
			known.set(key, lines);
		}
		return lines === text ? feature : {
			...feature,
			properties: {
				...feature.properties,
				lines
			}
		};
	});
}
var linesText = (field) => lang() === "ja" ? [
	"coalesce",
	["get", "lines"],
	["get", field]
] : ["get", field];
var linesWidth = (maxEm) => lang() === "ja" ? 100 : maxEm;
export { breakJapanese, linesText, linesWidth, withLines };
