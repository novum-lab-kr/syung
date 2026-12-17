import { ridePlanProblem } from "./ride-along.mjs";
// web/lib/ride_resume.mts
var RIDE_SAVE_KEY = "subway-ride";
var VERSION = 1;
var RIDE_SAVE_MAX_MS = 216e5;
var RIDE_SAVE_LATE_MS = 36e5;
function saveRide(store, saved) {
	if (!store) return;
	try {
		if (saved) store.setItem(RIDE_SAVE_KEY, JSON.stringify({
			v: VERSION,
			...saved
		}));
		else store.removeItem(RIDE_SAVE_KEY);
	} catch {}
}
function forgetRideHere(store) {
	try {
		const saved = JSON.parse(store?.getItem("subway-ride") ?? "null");
		const picked = saved?.journey?.picked;
		if (!picked?.to?.live) return;
		picked.to = null;
		store?.setItem(RIDE_SAVE_KEY, JSON.stringify(saved));
	} catch {}
}
function plannedArrivalMs(arrives, startedMs) {
	const match = /^(\d{1,2}):(\d{2})$/.exec(arrives);
	if (!match) return null;
	const day = new Date(startedMs);
	day.setHours(Number(match[1]), Number(match[2]), 0, 0);
	return day.getTime() < startedMs ? day.getTime() + 864e5 : day.getTime();
}
function loadRide(store, nowMs) {
	if (!store) return null;
	let raw = null;
	try {
		raw = store.getItem(RIDE_SAVE_KEY);
	} catch {
		return null;
	}
	if (raw === null) return null;
	const saved = checkSaved(raw, nowMs);
	if (!saved) saveRide(store, null);
	return saved;
}
function checkSaved(raw, nowMs) {
	let data;
	try {
		data = JSON.parse(raw);
	} catch {
		return null;
	}
	if (typeof data !== "object" || data === null) return null;
	const value = data;
	const count = (item) => typeof item === "number" && Number.isFinite(item) && item >= 0;
	if (value.v !== VERSION || ridePlanProblem(value.plan) || typeof value.toName !== "string") return null;
	if (!count(value.at) || !Number.isInteger(value.at) || !count(value.startedMs) || !count(value.boardedMs)) return null;
	if (value.train !== null && typeof value.train !== "string") return null;
	if (!Array.isArray(value.missed) || !value.missed.every((item) => typeof item === "string")) return null;
	const waitFrom = value.waitFrom;
	if (typeof waitFrom !== "object" || waitFrom === null || !count(waitFrom.s) || !count(waitFrom.at)) return null;
	const plan = value.plan;
	const steps = plan.legs.reduce((sum, leg) => sum + (leg.type === "walk" ? 1 : 2), 0);
	if (value.at >= steps) return null;
	const arrivalMs = plannedArrivalMs(plan.arrives, value.startedMs);
	if (value.startedMs > nowMs || nowMs - value.startedMs > 216e5) return null;
	if (arrivalMs !== null && nowMs > arrivalMs + 36e5) return null;
	return {
		plan,
		toName: value.toName,
		at: value.at,
		startedMs: value.startedMs,
		train: value.train,
		boardedMs: value.boardedMs,
		missed: value.missed,
		waitFrom: {
			s: waitFrom.s,
			at: waitFrom.at
		},
		journey: value.journey ?? null
	};
}
export { RIDE_SAVE_KEY, RIDE_SAVE_LATE_MS, RIDE_SAVE_MAX_MS, forgetRideHere, loadRide, plannedArrivalMs, saveRide };
