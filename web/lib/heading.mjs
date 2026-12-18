// web/lib/heading.mts
var DECLINATION = -8.6;
var wrapDeg = (degrees) => (degrees % 360 + 360) % 360;
var turnDeg = (from, to) => wrapDeg(to - from + 180) - 180;
var trueHeading = (magnetic) => wrapDeg(magnetic + DECLINATION);
var COMPASS_POINTS = [
	"북",
	"북동",
	"동",
	"남동",
	"남",
	"남서",
	"서",
	"북서"
];
var compassPoint = (heading) => COMPASS_POINTS[Math.round(wrapDeg(heading) / 45) % 8];
var steadyCompassPoint = (heading, shown) => shown && Math.abs(turnDeg(COMPASS_POINTS.indexOf(shown) * 45, heading)) <= 27.5 ? shown : compassPoint(heading);
var headingYaw = (heading) => {
	const angle = heading * Math.PI / 180;
	return Math.atan2(-Math.cos(angle), Math.sin(angle));
};
function readOrientation(event, screenAngle = 0) {
	if (typeof event.webkitCompassHeading === "number") {
		const accuracy = event.webkitCompassAccuracy ?? null;
		if (!(event.webkitCompassHeading >= 0) || accuracy !== null && accuracy < 0) return null;
		return {
			heading: trueHeading(event.webkitCompassHeading + screenAngle),
			accuracy,
			pitch: phonePitch(event, screenAngle)
		};
	}
	if (!event.absolute || event.alpha === null) return null;
	const rad = Math.PI / 180, alpha = event.alpha * rad, beta = (event.beta ?? 0) * rad, gamma = (event.gamma ?? 0) * rad;
	const upright = Math.max(0, Math.sin(beta));
	const backEast = -(Math.cos(gamma) * Math.sin(alpha) * Math.sin(beta) + Math.cos(alpha) * Math.sin(gamma)), backNorth = -(Math.sin(alpha) * Math.sin(gamma) - Math.cos(alpha) * Math.cos(gamma) * Math.sin(beta));
	const east = -Math.cos(beta) * Math.sin(alpha) + upright * backEast, north = Math.cos(beta) * Math.cos(alpha) + upright * backNorth;
	if (Math.hypot(east, north) < .1) return null;
	return {
		heading: trueHeading(Math.atan2(east, north) / rad + screenAngle),
		accuracy: null,
		pitch: phonePitch(event, screenAngle)
	};
}
function phonePitch({ beta, gamma }, screenAngle) {
	if (typeof beta !== "number" || !Number.isFinite(beta)) return null;
	const rad = Math.PI / 180, b = beta * rad, g = (gamma ?? 0) * rad, turn = screenAngle * rad;
	const up = Math.sin(turn) * -Math.cos(b) * Math.sin(g) + Math.cos(turn) * Math.sin(b);
	return Math.max(0, Math.atan2(up, Math.cos(b) * Math.cos(g)) / rad);
}
var pitchMoved = (from, to) => (from.pitch ?? null) === null || (to.pitch ?? null) === null ? (from.pitch ?? null) !== (to.pitch ?? null) : Math.abs(to.pitch - from.pitch) >= 1;
function createHeadingGate({ now = () => performance.now() } = {}) {
	let last = null, at = 0;
	const faint = (reading) => isFaint(reading.accuracy);
	return {
		push(reading) {
			if (!reading || !usable(reading)) return null;
			const time = now();
			if (last && (time - at < 33 || Math.abs(turnDeg(last.heading, reading.heading)) < 1 && faint(last) === faint(reading) && !pitchMoved(last, reading))) return null;
			last = reading;
			at = time;
			return reading;
		},
		reset() {
			last = null;
			at = 0;
		}
	};
}
var LOST_MS = 1e3;
function createHeadingFeed(on, { now = () => performance.now() } = {}) {
	const gate = createHeadingGate({ now });
	let known = false, goodAt = 0;
	const clear = () => {
		gate.reset();
		if (known) {
			known = false;
			on(null);
		}
	};
	return {
		push(reading) {
			if (!reading || !usable(reading)) {
				if (known && now() - goodAt >= 1e3) clear();
				return;
			}
			goodAt = now();
			const next = gate.push(reading);
			if (next) {
				known = true;
				on(next);
			}
		},
		clear
	};
}
var usable = (reading) => Number.isFinite(reading.heading) && (reading.accuracy === null || reading.accuracy >= 0 && reading.accuracy <= 50);
var isFaint = (accuracy) => accuracy !== null && accuracy > 30;
export { COMPASS_POINTS, DECLINATION, LOST_MS, compassPoint, createHeadingFeed, createHeadingGate, headingYaw, isFaint, readOrientation, steadyCompassPoint, trueHeading, turnDeg, usable, wrapDeg };
