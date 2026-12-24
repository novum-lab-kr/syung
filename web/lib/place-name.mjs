import { lang, lineName, stationName, tr } from "../i18n/index.mjs";
import { LATIN_READER, hasHangul } from "./romanize.mjs";
import { katakanaKorean, katakanaRoad } from "./katakana.mjs";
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
function placeWords(name, station = false) {
	if (lang() === "ko" || !hasHangul(name)) return {
		main: name,
		ko: ""
	};
	const known = station ? stationName(name) : stationOf(name);
	return {
		main: known && known !== name ? known : nameReader().korean(name),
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
export { addressLabel, busLabel, busWords, crowdPlaceLabel, nameReader, placeLabel, placeWords, roadWords };
