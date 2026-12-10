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
function createPinFollow({ shown, project, unproject, mark, settle, hold }) {
	let pinned = null;
	return {
		start(byHand) {
			const at = byHand ? shown() : null;
			if (at && !pinned) {
				pinned = project(at);
				hold(true);
			}
		},
		move() {
			if (!pinned) return;
			if (!shown()) {
				pinned = null;
				hold(false);
				return;
			}
			mark(unproject(pinned));
		},
		end() {
			if (!pinned) return;
			const at = unproject(pinned);
			pinned = null;
			hold(false);
			if (shown()) settle(at);
		}
	};
}
export { REVERSE_WAIT_MS, createMapPress, createPinFollow, placeFromReverse, reversePlace };
