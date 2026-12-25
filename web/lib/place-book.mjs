import { lang, withLang } from "../i18n/index.mjs";
import { learnPlaces, placesLearnedAt } from "./place-name.mjs";
import { serverUrl } from "./server_url.mjs";
import { __vitePreload } from "../_virtual/_vite/preload-helper.mjs";
// web/lib/place-book.mts
var LISTS = [{
	source: "sights",
	url: "./api/fun-places",
	key: "places"
}, {
	source: "events",
	url: "./api/course/events",
	key: "events"
}];
var FRESH_MS = 36e5;
var loading = /* @__PURE__ */ new Map();
async function load({ source, url, key }) {
	try {
		const response = await fetch(serverUrl(url), withLang());
		const list = response.ok ? (await response.json())?.[key] : null;
		if (Array.isArray(list) && list.length) learnPlaces(source, list);
	} catch {} finally {
		loading.delete(source);
	}
}
async function loadFamous() {
	if (placesLearnedAt("famous") > 0) return;
	try {
		const { FAMOUS_PLACES } = await __vitePreload(async () => {
			const { FAMOUS_PLACES } = await import("./famous-places.mjs");
			return { FAMOUS_PLACES };
		}, [], import.meta.url);
		if (!(placesLearnedAt("famous") > 0)) learnPlaces("famous", FAMOUS_PLACES);
	} catch {}
}
async function loadPlaceNames() {
	if (lang() === "ko") return;
	await Promise.all([loadFamous(), ...LISTS.map((entry) => {
		if (Date.now() - placesLearnedAt(entry.source) < FRESH_MS) return void 0;
		const asked = loading.get(entry.source) ?? load(entry);
		if (!loading.has(entry.source)) loading.set(entry.source, asked);
		return asked;
	})]);
}
export { loadPlaceNames };
