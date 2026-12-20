import { turnDeg, wrapDeg } from "../lib/heading.mjs";
// web/ui/heading_up.mts
var TURN_TAU = .08;
var FOLLOW_TAU = .25;
var SETTLE_DEG = .3;
var GAP_K = .75;
var GAP_MAX = .4;
var EASE_MS = 300;
var START_ZOOM = 16;
var NORTH_TRIES = 6;
var M_PER_DEG = 111320;
var SETTLE_M = .05;
var nextFrame = (run) => typeof requestAnimationFrame === "function" ? requestAnimationFrame(run) : setTimeout(() => run(Date.now()), 16);
var clock = () => typeof performance === "object" ? performance.now() : Date.now();
var metres = (from, to) => Math.hypot((to[0] - from[0]) * M_PER_DEG * Math.cos((from[1] + to[1]) / 2 * Math.PI / 180), (to[1] - from[1]) * M_PER_DEG);
function createHeadingUp({ map, here, paused, changed, follow = () => null, frame = nextFrame, now = clock, pace = false }) {
	let on = false, heading = null, timer = null, running = false, last = 0, chasing = false;
	let gap = 0, pushedAt = 0;
	let goal = null, aim = null;
	let tilt = null, tiltGoal = null, tiltAim = null;
	const tiltTarget = () => Math.max(0, Math.min(map.getMaxPitch(), tiltGoal));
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
		frame(step, false);
	}
	function step(time) {
		running = false;
		const seconds = last ? Math.min(.1, Math.max(1 / 120, (time - last) / 1e3)) : 1 / 60;
		last = time;
		if (map.isMoving()) {
			running = true;
			frame(step, false);
			return;
		}
		const move = {};
		if (on && goal !== null && !paused()) {
			const at = here();
			if (!at || !onScreen(at)) {
				set(false);
				return;
			}
			const bearing = map.getBearing(), part = 1 - Math.exp(-seconds / TURN_TAU), aimPart = 1 - Math.exp(-seconds / Math.max(TURN_TAU, gap * GAP_K));
			if (tiltGoal !== null) {
				const pitch = map.getPitch(), target = tiltTarget();
				if (tiltAim === null && Math.abs(target - pitch) > .3) tiltAim = pitch;
				if (tiltAim !== null) {
					tiltAim += (target - tiltAim) * aimPart;
					const most = 90 * seconds, lean = Math.max(-most, Math.min(most, (tiltAim - pitch) * part));
					if (Math.abs(pitch + lean - target) <= .3 && Math.abs(tiltAim - target) <= .3) {
						move.pitch = target;
						tiltAim = null;
					} else move.pitch = pitch + lean;
				}
			} else tiltAim = null;
			if (aim === null && Math.abs(turnDeg(bearing, goal)) > .3) aim = bearing;
			if (aim !== null) {
				aim = wrapDeg(aim + turnDeg(aim, goal) * aimPart);
				const left = turnDeg(bearing, aim), most = 180 * seconds, turn = Math.max(-most, Math.min(most, left * part));
				if (Math.abs(turnDeg(bearing + turn, goal)) <= .3 && Math.abs(turnDeg(aim, goal)) <= .3) {
					move.bearing = goal;
					aim = null;
				} else move.bearing = wrapDeg(bearing + turn);
				move.around = at;
			}
			if (move.pitch !== void 0) move.around = at;
		} else aim = tiltAim = null;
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
		if (move.bearing === void 0 && move.pitch === void 0 && !move.center) return;
		map.easeTo({
			...move,
			duration: 0
		}, ours);
		running = true;
		frame(step, aim !== null || tiltAim !== null);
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
		aim = tiltAim = null;
		goal = heading;
		tiltGoal = tilt;
		if (next) {
			map.easeTo({
				bearing: wrapDeg(heading),
				...tiltGoal === null ? {} : { pitch: tiltTarget() },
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
	map.on("pitchstart", byHand);
	return {
		set,
		push(next, pitch = null) {
			heading = next;
			tilt = next === null ? null : pitch;
			if (next === null) {
				pushedAt = 0;
				gap = 0;
			} else if (pace) {
				const at = now(), since = pushedAt ? (at - pushedAt) / 1e3 : 0;
				pushedAt = at;
				if (since >= .4) gap = 0;
				else if (since > 0) gap = Math.max(since, gap * Math.exp(-since / 1));
			}
			if (next === null || goal === null) goal = next;
			else {
				const off = turnDeg(goal, next);
				if (Math.abs(off) > 2) goal = wrapDeg(goal + off - Math.sign(off) * 2);
			}
			if (tilt === null || tiltGoal === null) tiltGoal = tilt;
			else {
				const off = tilt - tiltGoal;
				if (Math.abs(off) > 2) tiltGoal += off - Math.sign(off) * 2;
			}
			if (on) wake();
		},
		wake,
		get on() {
			return on;
		},
		get turning() {
			return aim !== null;
		}
	};
}
export { FOLLOW_TAU, GAP_K, GAP_MAX, SETTLE_DEG, TURN_TAU, createHeadingUp };
