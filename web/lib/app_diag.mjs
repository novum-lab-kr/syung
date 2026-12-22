// web/lib/app_diag.mts
var DIAG_BEAT_MS = 1e3;
var DIAG_REPEAT_MS = 1e3;
var QUERY = /(?<=\S)[?#][^\s'"<>()]+/g;
var dropQuery = (text) => text.replace(QUERY, "");
function errorEvent(message, stack) {
	const msg = dropQuery(String(message ?? "")).slice(0, 300);
	const lines = typeof stack === "string" ? dropQuery(stack).split("\n").slice(0, 5).join("\n") : "";
	return lines ? {
		k: "error",
		msg,
		stack: lines
	} : {
		k: "error",
		msg
	};
}
function apiPath(url, origin) {
	let parsed;
	try {
		parsed = new URL(url);
	} catch {
		return null;
	}
	if (parsed.origin !== origin || !parsed.pathname.startsWith("/api/")) return null;
	return parsed.pathname;
}
function installAppDiag({ origin, beat, event, now = Date.now, target = globalThis, hidden = () => globalThis.document?.hidden === true }) {
	const lastAt = /* @__PURE__ */ new Map();
	function emit(found) {
		const key = JSON.stringify(found.k === "net" ? [found.path, found.status] : [found.msg]), at = now(), last = lastAt.get(key);
		if (last !== void 0 && at - last < 1e3) return;
		if (lastAt.size > 200) lastAt.clear();
		lastAt.set(key, at);
		try {
			event(found);
		} catch {}
	}
	target.addEventListener("error", (raw) => {
		const error = raw;
		if (!("message" in error)) return;
		emit(errorEvent(error.message, error.error?.stack));
	});
	target.addEventListener("unhandledrejection", (raw) => {
		const reason = raw.reason;
		if (reason?.name === "AbortError") return;
		emit(errorEvent(reason instanceof Error ? reason.message : reason, reason instanceof Error ? reason.stack : void 0));
	});
	const realFetch = target.fetch.bind(target);
	target.fetch = (async (input, init) => {
		const path = apiPath(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, origin);
		if (!path) return realFetch(input, init);
		const started = now();
		try {
			const response = await realFetch(input, init);
			if (response.status >= 400) emit({
				k: "net",
				path,
				status: response.status,
				ms: now() - started
			});
			return response;
		} catch (error) {
			if (error?.name !== "AbortError") emit({
				k: "net",
				path,
				status: 0,
				ms: now() - started
			});
			throw error;
		}
	});
	let beating = false;
	return { startBeat() {
		if (beating) return;
		beating = true;
		const tick = () => {
			if (!hidden()) try {
				beat(now());
			} catch {}
		};
		tick();
		target.setInterval(tick, DIAG_BEAT_MS);
	} };
}
export { DIAG_BEAT_MS, DIAG_REPEAT_MS, apiPath, dropQuery, errorEvent, installAppDiag };
