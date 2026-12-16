// web/lib/romanize.mts
var INITIAL = [
	"g",
	"kk",
	"n",
	"d",
	"tt",
	"r",
	"m",
	"b",
	"pp",
	"s",
	"ss",
	"",
	"j",
	"jj",
	"ch",
	"k",
	"t",
	"p",
	"h"
];
var MEDIAL = [
	"a",
	"ae",
	"ya",
	"yae",
	"eo",
	"e",
	"yeo",
	"ye",
	"o",
	"wa",
	"wae",
	"oe",
	"yo",
	"u",
	"wo",
	"we",
	"wi",
	"yu",
	"eu",
	"ui",
	"i"
];
var FINAL = [
	"",
	"k",
	"k",
	"k",
	"n",
	"n",
	"n",
	"t",
	"l",
	"k",
	"m",
	"l",
	"l",
	"l",
	"p",
	"l",
	"m",
	"p",
	"p",
	"t",
	"t",
	"ng",
	"t",
	"t",
	"k",
	"t",
	"p",
	"t"
];
var CARRY = {
	1: ["", "g"],
	2: ["", "kk"],
	3: ["k", "s"],
	4: ["", "n"],
	5: ["n", "j"],
	6: ["", "n"],
	7: ["", "d"],
	8: ["", "r"],
	9: ["l", "g"],
	10: ["l", "m"],
	11: ["l", "b"],
	12: ["l", "s"],
	13: ["l", "t"],
	14: ["l", "p"],
	15: ["", "r"],
	16: ["", "m"],
	17: ["", "b"],
	18: ["p", "s"],
	19: ["", "s"],
	20: ["", "ss"],
	21: ["ng", ""],
	22: ["", "j"],
	23: ["", "ch"],
	24: ["", "k"],
	25: ["", "t"],
	26: ["", "p"],
	27: ["", ""]
};
var SYLLABLE_FIRST = 44032;
var SYLLABLE_COUNT = 11172;
var NIEUN = 2;
var RIEUL = 5;
var MIEUM = 6;
var IEUNG = 11;
var VOWEL_I = 20;
var PALATAL = {
	7: ["", "j"],
	25: ["", "ch"],
	13: ["l", "ch"]
};
var HANGUL = /[가-힣]/;
function hasHangul(text) {
	return HANGUL.test(text);
}
function join(finalIndex, initialIndex, medialIndex) {
	const tail = FINAL[finalIndex] ?? "";
	const head = INITIAL[initialIndex] ?? "";
	if (!finalIndex) return ["", head];
	const palatal = PALATAL[finalIndex];
	if (initialIndex === IEUNG && medialIndex === VOWEL_I && palatal) return [...palatal];
	if (initialIndex === IEUNG) return [...CARRY[finalIndex] ?? [tail, ""]];
	if (initialIndex === RIEUL) {
		if (tail === "l") return ["l", "l"];
		if (tail === "n") return ["l", "l"];
		if (tail === "m" || tail === "ng") return [tail, "n"];
		if (tail === "k") return ["ng", "n"];
		if (tail === "p") return ["m", "n"];
	}
	if (initialIndex === NIEUN && tail === "l") return ["l", "l"];
	if (initialIndex === NIEUN || initialIndex === MIEUM) {
		if (tail === "k") return ["ng", head];
		if (tail === "p") return ["m", head];
		if (tail === "t") return ["n", head];
	}
	return [tail, head];
}
var WORD_BREAK = /[\s(·\-/]/;
function capitalize(text) {
	return text.charAt(0).toUpperCase() + text.slice(1);
}
function romanizeKorean(text) {
	if (!hasHangul(text)) return text;
	const pieces = [];
	let pendingFinal = 0;
	let wordStart = true;
	for (const char of text) {
		const offset = (char.codePointAt(0) ?? 0) - SYLLABLE_FIRST;
		if (offset < 0 || offset >= SYLLABLE_COUNT) {
			if (pendingFinal) pieces.push(FINAL[pendingFinal] ?? "");
			pendingFinal = 0;
			pieces.push(char);
			wordStart = WORD_BREAK.test(char);
			continue;
		}
		const initialIndex = Math.floor(offset / 588);
		const medialIndex = Math.floor(offset % 588 / 28);
		const [tail, head] = join(pendingFinal, initialIndex, medialIndex);
		const syllable = head + (MEDIAL[medialIndex] ?? "");
		pieces.push(tail, wordStart ? capitalize(syllable) : syllable);
		pendingFinal = offset % 28;
		wordStart = false;
	}
	if (pendingFinal) pieces.push(FINAL[pendingFinal] ?? "");
	return pieces.join("");
}
function latinPlaceLabel(properties, keys) {
	for (const key of [
		...keys,
		"name:ko-Latn",
		"name"
	]) {
		const value = properties[key];
		if (typeof value === "string" && value.trim()) return romanizeKorean(value);
	}
	return null;
}
function latinPoiFeatures(found, keys, box, labels) {
	const seen = /* @__PURE__ */ new Set();
	const features = [];
	const nameKeys = [
		...keys,
		"name:ko-Latn",
		"name"
	];
	for (const poi of found) {
		const props = poi.properties;
		if (poi.geometry.type !== "Point" || typeof props.name !== "string") continue;
		const [lng, lat] = poi.geometry.coordinates;
		if (lng < box.west || lng > box.east || lat < box.south || lat > box.north) continue;
		const labelKey = nameKeys.map((name) => String(props[name] ?? "")).join("|");
		let label = labels.get(labelKey);
		if (label === void 0) {
			label = latinPlaceLabel(props, keys);
			labels.set(labelKey, label);
		}
		if (!label) continue;
		const properties = {
			name: props.name,
			label,
			class: props.class,
			subclass: props.subclass,
			rank: props.rank
		};
		const copyKey = poi.id == null ? JSON.stringify([
			lng,
			lat,
			properties
		]) : `id:${poi.id}`;
		if (seen.has(copyKey)) continue;
		seen.add(copyKey);
		features.push({
			type: "Feature",
			...poi.id == null ? {} : { id: poi.id },
			geometry: {
				type: "Point",
				coordinates: [lng, lat]
			},
			properties
		});
	}
	return features;
}
export { hasHangul, latinPlaceLabel, latinPoiFeatures, romanizeKorean };
