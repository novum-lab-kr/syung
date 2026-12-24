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
var LATIN_OR_DIGIT = /[A-Za-z0-9\u00c0-\u024f]/;
var UNITS = /* @__PURE__ */ new Set([
	"동",
	"가",
	"로",
	"길",
	"가길",
	"번길",
	"호",
	"호점",
	"호선",
	"층",
	"관",
	"번",
	"번지",
	"차",
	"단지",
	"시",
	"시간",
	"구역"
]);
var SHOP_NOUNS = [
	"음식점",
	"한식점",
	"중식점",
	"일식점",
	"양식점",
	"분식점",
	"백화점",
	"편의점",
	"전문점",
	"할인점",
	"면세점",
	"대리점",
	"판매점",
	"제과점",
	"양과점",
	"문구점",
	"완구점",
	"가구점",
	"안경점",
	"정육점",
	"철물점",
	"양복점",
	"도매점",
	"소매점",
	"가맹점",
	"영업점",
	"서점",
	"반점",
	"주점",
	"상점",
	"매점",
	"본점",
	"지점",
	"분점",
	"노점",
	"종점",
	"교차점"
];
var BRANCH_PLACES = [
	"파주",
	"광주",
	"양주",
	"여주",
	"제주",
	"전주",
	"원주",
	"청주",
	"충주",
	"진주",
	"경주",
	"상주",
	"공주",
	"나주",
	"성주",
	"영주",
	"완주",
	"무주",
	"울주",
	"강서",
	"달서",
	"화서",
	"대문구",
	"단지",
	"양지",
	"세종",
	"영종"
];
var STREET_NOUNS = [
	"사거리",
	"삼거리",
	"오거리",
	"육거리",
	"칠거리",
	"네거리",
	"세거리",
	"길거리",
	"먹거리",
	"볼거리",
	"놀거리"
];
var endsWithAny = (text, endings) => endings.some((ending) => text.endsWith(ending));
function jointWord(word) {
	if (word.length >= 3 && word.endsWith("점")) {
		const place = word.slice(0, -1);
		return endsWithAny(word, SHOP_NOUNS) && !endsWithAny(place, BRANCH_PLACES) ? word : `${place}점`;
	}
	if (word.length >= 4 && word.endsWith("거리") && !endsWithAny(word, STREET_NOUNS)) return `${word.slice(0, -2)}거리`;
	return word;
}
function spaceOut(text) {
	let spaced = "";
	for (const run of text.match(/[가-힣]+|[^가-힣]+/g) ?? []) {
		const touching = LATIN_OR_DIGIT.test(spaced.slice(-1));
		if (!hasHangul(run)) spaced += /[가-힣]$/.test(spaced) && LATIN_OR_DIGIT.test(run.charAt(0)) ? ` ${run}` : run;
		else if (touching && UNITS.has(run)) spaced += "" + run;
		else spaced += (touching ? " " : "") + jointWord(run);
	}
	return spaced;
}
function romanizeKorean(text) {
	if (!hasHangul(text)) return text;
	const pieces = [];
	let pendingFinal = 0;
	let wordStart = true;
	for (const char of spaceOut(text)) {
		const offset = (char.codePointAt(0) ?? 0) - SYLLABLE_FIRST;
		if (offset < 0 || offset >= SYLLABLE_COUNT) {
			if (pendingFinal) pieces.push(FINAL[pendingFinal] ?? "");
			pendingFinal = 0;
			pieces.push(char === "" ? "-" : char);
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
function romanizeRoad(name) {
	return romanizeKorean(name.replace(/(\d)([가-힣])길/g, (_, digit, branch) => `${digit}${romanizeKorean(branch).toLowerCase()}-gil`).replace(/([가-힣])(대로|로|길)(?![가-힣])/g, (found, before, kind) => before === "도" && kind === "로" ? found : `${before}${kind}`));
}
var LATIN_READER = {
	korean: romanizeKorean,
	road: romanizeRoad,
	latin: true
};
var ADDRESS_TAIL = /-(?:daero|ro|gil|dong|ri|ga|gu|eup|myeon)$/i;
var lettersOnly = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
function isRomanized(name, value) {
	if (ADDRESS_TAIL.test(value.trim()) && !/\s(?:of|and|the)\s/i.test(value)) return true;
	const letters = lettersOnly(value);
	return letters === lettersOnly(romanizeKorean(name)) || letters === lettersOnly(romanizeRoad(name));
}
function latinPlaceLabel(properties, keys, reader = LATIN_READER, road = false) {
	const name = typeof properties.name === "string" ? properties.name : "";
	for (const key of [...keys, ...reader.latin ? ["name:ko-Latn"] : []]) {
		const value = properties[key];
		if (typeof value !== "string" || !value.trim()) continue;
		if (!reader.latin && key !== "name:ja" && hasHangul(name) && (road || isRomanized(name, value))) continue;
		return reader.korean(value);
	}
	if (!name.trim()) return null;
	return road ? reader.road(name) : reader.korean(name);
}
function latinPoiFeatures(found, keys, box, labels, reader = LATIN_READER) {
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
			label = latinPlaceLabel(props, keys, reader);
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
function touches(coordinates, box) {
	let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
	for (const value of coordinates.flat(Infinity).entries()) {
		const [at, degree] = value;
		if (at % 2 === 0) {
			west = Math.min(west, degree);
			east = Math.max(east, degree);
		} else {
			south = Math.min(south, degree);
			north = Math.max(north, degree);
		}
	}
	return west <= box.east && east >= box.west && south <= box.north && north >= box.south;
}
function latinBaseFeatures(found, kind, box, labels, keys = [], reader = LATIN_READER) {
	const seen = /* @__PURE__ */ new Set();
	const features = [];
	for (const { properties, geometry } of found) {
		const name = properties.name;
		if (typeof name !== "string" || !name.trim() || !("coordinates" in geometry) || !touches(geometry.coordinates, box)) continue;
		const labelKey = [
			kind,
			name,
			...[...keys, "name:ko-Latn"].map((key) => String(properties[key] ?? ""))
		].join("|");
		let label = labels.get(labelKey);
		if (label === void 0) {
			label = latinPlaceLabel(properties, keys, reader, kind === "road") ?? name;
			labels.set(labelKey, label);
		}
		const copyKey = `${label}|${JSON.stringify(geometry.coordinates)}`;
		if (seen.has(copyKey)) continue;
		seen.add(copyKey);
		features.push({
			type: "Feature",
			geometry,
			properties: {
				kind,
				label,
				class: properties.class
			}
		});
	}
	return features;
}
export { LATIN_READER, hasHangul, isRomanized, latinBaseFeatures, latinPlaceLabel, latinPoiFeatures, romanizeKorean, romanizeRoad, spaceOut };
