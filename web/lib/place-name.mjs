import { lang, lineName, stationName } from "../i18n/index.mjs";
import { hasHangul, romanizeKorean, romanizeRoad } from "./romanize.mjs";
// web/lib/place-name.mts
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
		main: known && known !== name ? known : romanizeKorean(name),
		ko: name
	};
}
var roadWords = (name) => lang() === "ko" || !hasHangul(name) ? {
	main: name,
	ko: ""
} : {
	main: romanizeRoad(name),
	ko: name
};
var placeLabel = (name) => placeWords(name).main;
export { placeLabel, placeWords, roadWords };
