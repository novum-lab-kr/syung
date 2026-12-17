import { sameSpot } from "./place-search.mjs";
// web/lib/place-history.mts
var PLACE_HISTORY_KEY = "subway-place-history";
function readHit(value) {
	if (typeof value !== "object" || value === null) return null;
	const { name, address, lat, lng, lines, stationId, kind } = value;
	if (typeof name !== "string" || !name || typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
	const known = Array.isArray(lines) ? lines.filter((line) => typeof line?.name === "string" && typeof line?.color === "string").map((line) => ({
		name: line.name,
		color: line.color
	})) : [];
	return {
		name,
		lat,
		lng,
		...typeof address === "string" ? { address } : {},
		...known.length ? { lines: known } : {},
		...typeof stationId === "number" ? { stationId } : {},
		...kind === "place" || kind === "address" ? { kind } : {}
	};
}
var samePlace = (one, other) => one.name === other.name && sameSpot(one, other);
function withPlace(list, hit) {
	const clean = hit.event ? null : readHit(hit);
	return clean ? [clean, ...list.filter((each) => !samePlace(each, clean))].slice(0, 5) : [...list];
}
function readSaved(text) {
	try {
		const saved = JSON.parse(text ?? "null");
		if (Array.isArray(saved?.places)) return {
			owner: typeof saved.owner === "number" ? saved.owner : null,
			list: saved.places.map(readHit).filter((hit) => hit !== null).slice(0, 5)
		};
	} catch {}
	return {
		owner: null,
		list: []
	};
}
function createPlaceHistory(store) {
	let list = [], owner = null;
	let member;
	function read() {
		if (!store) return;
		try {
			({owner, list} = readSaved(store.getItem(PLACE_HISTORY_KEY)));
		} catch {}
	}
	function write() {
		try {
			store?.setItem(PLACE_HISTORY_KEY, JSON.stringify({
				owner,
				places: list
			}));
		} catch {}
	}
	function clear() {
		list = [];
		owner = null;
		try {
			store?.removeItem(PLACE_HISTORY_KEY);
		} catch {}
	}
	read();
	return {
		list: () => owner === null || owner === member ? list : [],
		add(hit) {
			read();
			if (member !== void 0) {
				if (owner !== null && owner !== member) list = [];
				owner = member;
			}
			list = withPlace(list, hit);
			write();
		},
		setMember(id) {
			member = id;
			read();
			if (owner !== null && owner !== id) clear();
			else if (owner !== id && list.length) {
				owner = id;
				write();
			}
		},
		reload: read,
		clear
	};
}
export { PLACE_HISTORY_KEY, createPlaceHistory, withPlace };
