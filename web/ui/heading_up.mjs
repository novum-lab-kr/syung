import { turnDeg, wrapDeg } from "../lib/heading.mjs";
var EASE_MS = 300;
var START_ZOOM = 16;
var NORTH_TRIES = 6;
function createHeadingUp({ map, here, paused, changed }) {
	let on = false, heading = null, timer = null;
	const ours = { geolocateSource: true };
	const stop = () => {
		if (timer !== null) clearTimeout(timer);
		timer = null;
	};
	const onScreen = (at) => {
		const point = map.project(at), box = map.getContainer();
		return point.x >= 0 && point.y >= 0 && point.x <= box.clientWidth && point.y <= box.clientHeight;
	};
	function turn() {
		if (!on || timer !== null || heading === null || paused()) return;
		const at = here();
		if (!at || !onScreen(at)) return set(false);
		if (Math.abs(turnDeg(map.getBearing(), heading)) < 8) return;
		timer = setTimeout(() => {
			timer = null;
			turn();
		}, 500);
		if (!map.isMoving()) map.easeTo({
			bearing: wrapDeg(heading),
			around: at,
			duration: EASE_MS
		}, ours);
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
			timer = setTimeout(() => {
				timer = null;
				turn();
			}, 500);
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
			turn();
		},
		get on() {
			return on;
		}
	};
}
export { createHeadingUp };
