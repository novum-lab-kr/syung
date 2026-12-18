import { turnDeg, wrapDeg } from "../lib/heading.mjs";
// web/ui/heading_up.mts
var TURN_TAU = .15;
var FOLLOW_TAU = .25;
var SETTLE_DEG = .3;
var EASE_MS = 300;
var START_ZOOM = 16;
var NORTH_TRIES = 6;
var M_PER_DEG = 111320;
var SETTLE_M = .05;
var nextFrame = (run) => typeof requestAnimationFrame === "function" ? requestAnimationFrame(run) : setTimeout(() => run(Date.now()), 16);
var metres = (from, to) => Math.hypot((to[0] - from[0]) * M_PER_DEG * Math.cos((from[1] + to[1]) / 2 * Math.PI / 180), (to[1] - from[1]) * M_PER_DEG);
function createHeadingUp({ map, here, paused, changed, follow = () => null, frame = nextFrame }) {
	let on = false, heading = null, timer = null, running = false, last = 0, chasing = false;
	const ours = { geolocateSource: true };
	const stop = () => {
		if (timer !== null) clearTimeout(timer);
		timer = null;
	};
	const onScreen = (at) => {
		const point = map.project(at), box = map.getContainer();
		return point.x >= 0 && point.y >= 0 && point.x <= box.clientWidth && point.y <= box.clientHeight;
	};
	function wake() {
		if (running) return;
		running = true;
		last = 0;
		frame(step);
	}
	function step(time) {
		running = false;
		const seconds = last ? Math.min(.1, Math.max(1 / 120, (time - last) / 1e3)) : 1 / 60;
		last = time;
		if (map.isMoving()) {
			running = true;
			frame(step);
			return;
		}
		const move = {};
		if (on && heading !== null && !paused()) {
			const at = here();
			if (!at || !onScreen(at)) {
				set(false);
				return;
			}
			const bearing = map.getBearing(), left = turnDeg(bearing, heading);
			if (Math.abs(left) > .3) {
				const most = 180 * seconds, turn = Math.max(-most, Math.min(most, left * (1 - Math.exp(-seconds / TURN_TAU))));
				move.bearing = wrapDeg(Math.abs(left - turn) <= .3 ? heading : bearing + turn);
				move.around = at;
			}
		}
		const spot = follow(), center = spot && map.getCenter?.();
		if (spot && center) {
			const off = metres([center.lng, center.lat], spot.at);
			chasing = off > SETTLE_M && (spot.walking || chasing || off > 3);
			if (chasing) {
				const part = off - SETTLE_M <= SETTLE_M ? 1 : 1 - Math.exp(-seconds / FOLLOW_TAU);
				move.center = [center.lng + (spot.at[0] - center.lng) * part, center.lat + (spot.at[1] - center.lat) * part];
				delete move.around;
			}
		} else chasing = false;
		if (move.bearing === void 0 && !move.center) return;
		map.easeTo({
			...move,
			duration: 0
		}, ours);
		running = true;
		frame(step);
	}
	function toNorth(tries = NORTH_TRIES) {
		const at = here();
		if (on || !tries || Math.abs(turnDeg(map.getBearing(), 0)) < 1) return;
		if (tries === NORTH_TRIES || !map.isMoving()) map.easeTo({
			bearing: 0,
			...at && onScreen(at) ? { around: at } : {},
			duration: EASE_MS
		}, ours);
		timer = setTimeout(() => {
			timer = null;
			toNorth(tries - 1);
		}, EASE_MS + 50);
	}
	function set(next, { north = false } = {}) {
		const at = here();
		if (next === on || next && (heading === null || !at)) return;
		on = next;
		stop();
		if (next) {
			map.easeTo({
				bearing: wrapDeg(heading),
				center: at,
				zoom: Math.max(map.getZoom(), START_ZOOM),
				duration: EASE_MS
			}, ours);
			wake();
		} else if (north) toNorth();
		changed(on);
	}
	const byHand = (event) => {
		if (!event.originalEvent) return;
		stop();
		set(false);
	};
	map.on("dragstart", byHand);
	map.on("rotatestart", byHand);
	return {
		set,
		push(next) {
			heading = next;
			if (on) wake();
		},
		wake,
		get on() {
			return on;
		}
	};
}
export { FOLLOW_TAU, SETTLE_DEG, TURN_TAU, createHeadingUp };
