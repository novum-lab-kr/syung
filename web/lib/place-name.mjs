import { lang, lineName, stationName, tr } from "../i18n/index.mjs";
import { LATIN_READER, hasHangul } from "./romanize.mjs";
import { katakanaKorean, katakanaRoad } from "./katakana.mjs";
import { metresBetween } from "./place-search.mjs";
// web/lib/place-name.mts
var KANA_READER = {
	korean: katakanaKorean,
	road: katakanaRoad,
	latin: false
};
var nameReader = () => lang() === "ja" ? KANA_READER : LATIN_READER;
var RAILWAY = /^(?:공항철도|KTX|SRT|ITX(?:-\S+)?|GTX-[A-Z]|수도권\S*호선|(?:경부|경의|경원|경인|분당|수인|중앙|안산|과천|일산)선)$/;
var isLine = (word) => RAILWAY.test(word) || lineName(word) !== word;
function stationOf(name) {
	const [head = "", ...rest] = name.trim().split(/\s+/);
	if (!/.역(?:\([^)]*\))?$/.test(head) || !rest.every(isLine)) return null;
	const shown = stationName(head);
	return shown === head ? null : shown;
}
function stationWord(name, station) {
	const known = station ? stationName(name) : stationOf(name);
	return known && known !== name ? known : null;
}
function placeWords(name, station = false) {
	if (lang() === "ko" || !hasHangul(name)) return {
		main: name,
		ko: ""
	};
	return {
		main: stationWord(name, station) ?? nameReader().korean(name),
		ko: name
	};
}
var roadWords = (name) => lang() === "ko" || !hasHangul(name) ? {
	main: name,
	ko: ""
} : {
	main: nameReader().road(name),
	ko: name
};
var placeLabel = (name) => placeWords(name).main;
var walkLabel = (label, previous) => previous?.type === "bus" && previous.to ? label.replace(previous.to, () => placeLabel(previous.to)) : label;
var SAME_PLACE_METRES = 1e3;
var book = /* @__PURE__ */ new Map();
var listeners = /* @__PURE__ */ new Set();
var tight = (name) => name.replace(/\s+/g, "");
var TAIL = /\s*(?:\[[^\]]*\]|\([^()]*\))$/;
function bareNames(name) {
	let bare = name;
	while (TAIL.test(bare)) bare = bare.replace(TAIL, "");
	return [bare, bare.replace(/^서울 /, "")].map(tight).filter(Boolean);
}
var searchedName = (name) => tight(name.replace(/^대한불교\S{1,3}종\s*/, "")) || tight(name);
var SHOWN_TAIL = /\s*(?:[([（［](?:Seoul|ソウル|首尔|首爾)[)\]）］]|[[［](?:UNESCO|ユネスコ|联合国教科文|聯合國教科文)[^\]］]*[\]］]|\[[^\]]*[가-힣][^\]]*\]|\([^)]*[가-힣][^)]*\))$/;
function cleanShown(shown) {
	let clean = shown.trim();
	while (SHOWN_TAIL.test(clean)) clean = clean.replace(SHOWN_TAIL, "");
	return clean;
}
var WRONG_SHOWN = {
	"서울시립 북서울미술관": {
		wrong: "Seoul Museum of Art (SeMA)",
		official: {
			en: "Seoul Museum of Art Buk Seoul",
			"zh-Hans": "首尔市立北首尔美术馆",
			"zh-Hant": "北首爾市立美術館"
		}
	},
	"숙명여자대학교 박물관": { wrong: "Sookmyung Women's University Chung Young Yang Embroidery Museum" }
};
function trustedShown(name, shown, code = lang()) {
	const known = WRONG_SHOWN[name.trim()];
	return known && known.wrong === shown.trim() ? known.official?.[code] ?? "" : shown.trim();
}
function learnPlaces(source, list) {
	const code = lang();
	if (code === "ko") return;
	const places = /* @__PURE__ */ new Map();
	for (const { name, lat, lng, i18n } of list) {
		const shown = i18n?.[code]?.name;
		if (typeof name !== "string" || typeof shown !== "string" || !shown.trim() || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
		const known = {
			lat,
			lng,
			name: name.trim(),
			shown: trustedShown(name, cleanShown(shown), code)
		};
		if (!known.shown) continue;
		for (const key of new Set(source === "events" ? [known.name] : [
			known.name,
			tight(known.name),
			...bareNames(known.name)
		])) {
			const same = places.get(key);
			if (same) same.push(known);
			else places.set(key, [known]);
		}
	}
	book.set(source, {
		places,
		at: Date.now()
	});
	listeners.forEach((listener) => listener());
}
var placesLearnedAt = (source) => book.get(source)?.at ?? -Infinity;
var onPlaceNames = (listener) => {
	listeners.add(listener);
};
var spots = /* @__PURE__ */ new Map();
function noteSpot(name, { lat, lng }, rough = false) {
	if (lang() === "ko" || !hasHangul(name)) return;
	const key = name.trim(), known = spots.get(key);
	if (rough && known && metresBetween(known, {
		lat,
		lng
	}) <= SAME_PLACE_METRES) return;
	spots.set(key, {
		lat,
		lng
	});
}
function bookName(name, at) {
	const lists = [...book.values()], exact = lists.flatMap(({ places }) => places.get(name) ?? []).filter((place) => place.name === name);
	if (!at) return new Set(exact.map(({ shown }) => shown)).size === 1 ? exact[0].shown : null;
	const nearest = (found) => found.map((place) => ({
		shown: place.shown,
		far: metresBetween(place, at)
	})).filter(({ far }) => far <= SAME_PLACE_METRES).sort((one, other) => one.far - other.far)[0]?.shown ?? null;
	return nearest(exact) ?? nearest(lists.flatMap(({ places }) => places.get(searchedName(name)) ?? []));
}
function spotWords(name, at, station = false) {
	const words = placeWords(name, station);
	if (!words.ko || stationWord(name, station)) return words;
	const spot = at?.lat !== void 0 && at.lng !== void 0 ? {
		lat: at.lat,
		lng: at.lng
	} : spots.get(name.trim());
	return {
		main: bookName(name.trim(), spot) ?? words.main,
		ko: name
	};
}
var spotLabel = (name, at) => spotWords(name, at).main;
var addressLabel = (address) => roadWords(address).main;
function crowdPlaceLabel(name) {
	const shown = stationName(name);
	if (shown === name) return placeLabel(name);
	return name.endsWith("역") ? tr("{station}역", { station: shown }) : shown;
}
var BUS_TIMES = {
	출근: () => tr("출근"),
	퇴근: () => tr("퇴근"),
	새벽: () => tr("새벽"),
	심야: () => tr("심야")
};
function busWords(name) {
	if (lang() === "ko" || !hasHangul(name)) return {
		main: name,
		ko: ""
	};
	return {
		main: name.replace(/[가-힣]+/g, (word, at) => {
			const shown = BUS_TIMES[word]?.() ?? placeWords(word, true).main;
			const before = /[0-9A-Za-z]/.test(name[at - 1] ?? ""), after = /[0-9A-Za-z]/.test(name[at + word.length] ?? "");
			return `${before ? " " : ""}${shown}${after ? " " : ""}`;
		}),
		ko: name
	};
}
var busLabel = (name) => busWords(name).main;
export { addressLabel, busLabel, busWords, crowdPlaceLabel, learnPlaces, nameReader, noteSpot, onPlaceNames, placeLabel, placeWords, placesLearnedAt, roadWords, spotLabel, spotWords, trustedShown, walkLabel };
