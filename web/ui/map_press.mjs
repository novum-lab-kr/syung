import { tr, withLang } from "../i18n/index.mjs";
import { serverUrl } from "../lib/server_url.mjs";
var REVERSE_WAIT_MS = 3e3;
function placeFromReverse(body, lat, lng) {
	const address = body?.address;
	if (typeof address === "string" && address.trim()) return {
		name: address.trim(),
		lat,
		lng,
		kind: "address"
	};
	return {
		name: tr("지도에서 고른 곳"),
		lat,
		lng
	};
}
async function reversePlace(lat, lng, { fetcher = fetch, waitMs = REVERSE_WAIT_MS } = {}) {
	const limit = new AbortController(), timer = setTimeout(() => limit.abort(), waitMs);
	try {
		const response = await fetcher(serverUrl(`./api/place/reverse?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}`), withLang({ signal: limit.signal }));
		return placeFromReverse(response.ok ? await response.json() : null, lat, lng);
	} catch {
		return placeFromReverse(null, lat, lng);
	} finally {
		clearTimeout(timer);
	}
}
function createMapPress({ blockers, app, choose }) {
	return { press(point, lngLat) {
		if (blockers.busy() || blockers.hitAt(point)) return false;
		if (app) app.mapLongPress(lngLat.lat, lngLat.lng);
		else choose({
			lng: lngLat.lng,
			lat: lngLat.lat
		});
		return true;
	} };
}
function createMapPick({ center, pin, tuck, draw }) {
	let on = null;
	const paint = () => {
		if (on) draw({
			waiting: on.waiting,
			ok,
			cancel
		});
	};
	function end() {
		on = null;
		draw(null);
		pin(false);
		tuck(false);
	}
	function start(confirm) {
		if (on) return;
		on = {
			confirm,
			waiting: false
		};
		tuck(true);
		pin(true);
		paint();
	}
	async function ok() {
		const now = on;
		if (!now || now.waiting) return;
		now.waiting = true;
		paint();
		try {
			await now.confirm(center());
		} finally {
			if (on === now) end();
		}
	}
	function cancel() {
		if (on) end();
	}
	return {
		start,
		ok,
		cancel,
		get active() {
			return !!on;
		}
	};
}
export { REVERSE_WAIT_MS, createMapPick, createMapPress, placeFromReverse, reversePlace };
