import { USER_PREFERENCES } from "../modes/index.mjs";
// web/user/prefs.mts
var PREF_KEYS = Object.freeze({
	themeChoice: "subway-theme",
	mapColor: "subway-map-color",
	prebuild: "subway-prebuild",
	saver: "subway-saver",
	events: "subway-events",
	crowd: "subway-crowd",
	shadows: "subway-shadows",
	lang: "subway-lang"
});
var DEVICE_PREFERENCES = Object.freeze({
	prebuild: Object.freeze(["on", "off"]),
	saver: Object.freeze(["on", "off"]),
	events: Object.freeze(["on", "off"]),
	crowd: Object.freeze(["on", "off"]),
	shadows: Object.freeze(["on", "off"]),
	lang: Object.freeze([
		"auto",
		"ko",
		"en",
		"ja",
		"zh-Hans",
		"zh-Hant"
	])
});
var EVENT_PLACE_KEY = "subway-event-sheet";
function createUserPrefs(opts = {}) {
	const allowed = opts.allowed || {
		...USER_PREFERENCES,
		...DEVICE_PREFERENCES
	};
	let storage = opts.storage;
	if (!("storage" in opts)) try {
		storage = globalThis.localStorage;
	} catch {
		storage = null;
	}
	const ok = (k, v) => !!allowed[k] && allowed[k].includes(v);
	const values = {};
	for (const k of Object.keys(PREF_KEYS)) {
		let v = null;
		try {
			v = storage?.getItem(PREF_KEYS[k]) ?? null;
		} catch {}
		values[k] = ok(k, v) ? v : null;
	}
	return {
		get: (k) => values[k] ?? null,
		set(k, v) {
			if (!ok(k, v)) throw new Error(`${k}: 허용되지 않는 내 설정 ${v}`);
			values[k] = v;
			try {
				storage?.setItem(PREF_KEYS[k], v);
			} catch {}
			return v;
		},
		eventPlace() {
			try {
				return storage?.getItem("subway-event-sheet") ?? null;
			} catch {
				return null;
			}
		},
		setEventPlace(place) {
			try {
				storage?.setItem(EVENT_PLACE_KEY, place);
			} catch {}
		},
		all: () => Object.fromEntries(Object.entries(values).filter(([, v]) => v != null))
	};
}
export { DEVICE_PREFERENCES, EVENT_PLACE_KEY, PREF_KEYS, createUserPrefs };
