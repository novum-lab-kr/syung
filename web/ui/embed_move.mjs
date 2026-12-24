var PULSE_MS = 5e3;
var MODE_RETRY_MS = 3e3;
var EASE_ID = "embed";
var PARENTS = /* @__PURE__ */ new Set(["https://syung.novum-lab.com"]);
var LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
var introOrigin = (origin) => PARENTS.has(origin) || LOCAL.test(origin);
function inIntroSite(self) {
	if (self.parent === self) return false;
	const referrer = self.document.referrer;
	return introOrigin(self.location.ancestorOrigins?.[0] ?? (URL.canParse(referrer) ? new URL(referrer).origin : ""));
}
function fromIntroSite(event, self) {
	return self.parent !== self && event.source === self.parent && introOrigin(event.origin);
}
var turn = (from, to) => ((to - from) % 360 + 540) % 360 - 180;
function approach(from, goal, dt) {
	const part = 1 - Math.exp(-Math.max(0, dt) / 24), mix = (start, end) => start + (end - start) * part;
	const view = {
		lat: mix(from.lat, goal.lat),
		lng: mix(from.lng, goal.lng),
		zoom: mix(from.zoom, goal.zoom),
		pitch: mix(from.pitch, goal.pitch),
		bearing: from.bearing + turn(from.bearing, goal.bearing) * part
	};
	return Math.hypot(goal.lng - view.lng, goal.lat - view.lat) * 2 ** goal.zoom + Math.abs(goal.zoom - view.zoom) * 300 + Math.abs(goal.pitch - view.pitch) * 10 + Math.abs(turn(view.bearing, goal.bearing)) * 10 < .05 ? {
		view: { ...goal },
		arrived: true
	} : {
		view,
		arrived: false
	};
}
function createEmbedMove({ map, lngLat, held, begin, padding, wanted, mode, modeId, still, now = () => performance.now() }) {
	let goal = null, shown = null, left = null;
	let active = false, arrived = false, at = 0, since = 0, rest = null, zooming = false, tilting = false, turning = false;
	let asked = "", askedAt = -Infinity;
	const camera = () => {
		const center = map.getCenter();
		return {
			lat: center.lat,
			lng: center.lng,
			zoom: map.getZoom(),
			pitch: map.getPitch(),
			bearing: map.getBearing()
		};
	};
	const same = (one, two) => !!one && !!two && one.lat === two.lat && one.lng === two.lng && one.zoom === two.zoom && one.pitch === two.pitch && one.bearing === two.bearing;
	const clearRest = () => {
		if (rest !== null) clearTimeout(rest);
		rest = null;
	};
	map.on("moveend", () => {
		if (!active) return;
		active = false;
		clearRest();
		map.setTransformCameraUpdate(null);
		left = arrived ? camera() : null;
	});
	function advance() {
		const time = now(), next = approach(shown, goal, time - at);
		at = time;
		shown = next.view;
		arrived = next.arrived;
	}
	const step = () => {
		if (!goal || !shown) return {};
		advance();
		if (!arrived) clearRest();
		else rest ??= setTimeout(() => {
			rest = null;
			if (same(goal, shown)) map.stop();
		}, 120);
		if (at - since >= 5e3) {
			since = at;
			setTimeout(() => {
				if (active && !arrived) {
					map.stop();
					start();
				}
			}, 0);
		}
		return {
			center: lngLat(shown.lng, shown.lat),
			zoom: shown.zoom,
			pitch: shown.pitch,
			bearing: shown.bearing
		};
	};
	function ease() {
		const to = goal, from = shown;
		zooming ||= to.zoom !== from.zoom;
		tilting ||= to.pitch !== from.pitch;
		turning ||= to.bearing !== from.bearing;
		map.easeTo({
			...zooming ? { zoom: to.zoom } : {},
			...tilting ? { pitch: to.pitch } : {},
			...turning ? { bearing: to.bearing } : {},
			duration: Infinity,
			easing: () => 0,
			easeId: EASE_ID,
			essential: true
		});
	}
	function start() {
		if (active || !goal) return;
		map.stop();
		begin();
		shown = camera();
		at = since = now();
		arrived = false;
		left = null;
		zooming = tilting = turning = false;
		map.setTransformCameraUpdate(step);
		active = true;
		ease();
	}
	function put() {
		const view = goal;
		if (active) map.stop();
		begin();
		map.jumpTo({
			center: [view.lng, view.lat],
			zoom: view.zoom,
			pitch: view.pitch,
			bearing: view.bearing,
			padding: padding()
		});
		left = camera();
	}
	const settle = () => {
		if (!goal || active || held() || same(left, camera())) return;
		if (still()) put();
		else start();
	};
	function askMode(id) {
		if (modeId(id) === wanted()) return;
		if (id === asked && now() - askedAt < 3e3) return;
		asked = id;
		askedAt = now();
		Promise.resolve(mode(id)).then((done) => {
			if (done) settle();
		});
	}
	return function embedMove(view, id) {
		const first = !goal, moved = !same(goal, view);
		if (held()) {
			if (active) map.stop();
			askMode(id);
			return;
		}
		if (active && moved) advance();
		goal = { ...view };
		if (first || still()) {
			if (moved || !same(left, camera())) put();
		} else if (!active) {
			if (moved) start();
			else settle();
		} else if (!zooming && view.zoom !== shown.zoom || !tilting && view.pitch !== shown.pitch || !turning && view.bearing !== shown.bearing) ease();
		askMode(id);
	};
}
export { MODE_RETRY_MS, PULSE_MS, approach, createEmbedMove, fromIntroSite, inIntroSite };
