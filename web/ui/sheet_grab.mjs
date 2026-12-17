// web/ui/sheet_grab.mts
var SHEET_HIGH = .8;
var QUICK_SPEED = .6;
var CLOSE_PART = .3;
function growSteps(low, cap, overflow) {
	const high = overflow == null ? cap : Math.min(cap, low + Math.max(0, overflow));
	return high - low > 24 ? {
		low,
		high
	} : null;
}
function restHeight(at, low, high, dy, speed) {
	if (speed > .6 && Math.abs(dy) > 24) return dy < 0 ? high : low;
	if (at >= high - 1) return high;
	if (at <= low + 1) return low;
	return at;
}
function shouldClose(dy, height, speed) {
	return dy > Math.min(120, height * .3) || speed > .6 && dy > 24;
}
var SETTLE_MS = 260;
function bindSheetGrab({ grab, panel, steps, sizeTo, drop, changed }) {
	let held = null;
	let startY = 0, startAt = 0, raw = 0, startHeight = 0, dragging = false, moved = false, now = null;
	let settleTimer;
	const isTall = () => panel.classList.contains("tall");
	const height = () => panel.getBoundingClientRect().height;
	const mark = (tall, mid) => {
		panel.classList.toggle("tall", tall);
		panel.classList.toggle("mid", mid);
		grab.setAttribute("aria-expanded", String(tall));
	};
	const settle = (px, pair) => {
		const from = height(), tall = px > pair.low, mid = tall && px < pair.high;
		panel.classList.add("resizing");
		clearTimeout(settleTimer);
		sizeTo(px);
		mark(tall, mid);
		held = tall ? pair : null;
		settleTimer = setTimeout(() => {
			panel.classList.remove("resizing");
			sizeTo(null);
			if (Math.abs(from - px) > 1) changed?.(tall);
		}, SETTLE_MS);
	};
	grab.setAttribute("aria-expanded", "false");
	grab.addEventListener("pointerdown", (e) => {
		if (e.button) return;
		now = isTall() ? held : steps();
		dragging = true;
		moved = false;
		startY = e.clientY;
		startAt = performance.now();
		raw = 0;
		startHeight = height();
		grab.setPointerCapture(e.pointerId);
		panel.style.transition = "none";
	});
	grab.addEventListener("pointermove", (e) => {
		if (!dragging) return;
		raw = e.clientY - startY;
		if (Math.abs(raw) > 4) moved = true;
		if (now) sizeTo(Math.min(now.high, Math.max(now.low, startHeight - raw)));
		if (!isTall()) drop?.move(Math.max(0, raw));
	});
	const end = () => {
		if (!dragging) return;
		dragging = false;
		panel.style.transition = "";
		const speed = Math.abs(raw) / Math.max(1, performance.now() - startAt), tall = isTall();
		if (!moved) {
			if (now) sizeTo(null);
			drop?.move(0);
			return;
		}
		if (now) {
			const px = restHeight(height(), now.low, now.high, raw, speed);
			settle(px, now);
			if (tall || px > now.low) {
				drop?.move(0);
				return;
			}
		}
		if (drop && shouldClose(Math.max(0, raw), height(), speed)) drop.close();
		else drop?.move(0);
	};
	grab.addEventListener("pointerup", end);
	grab.addEventListener("pointercancel", end);
	grab.addEventListener("click", (e) => {
		if (moved) {
			e.preventDefault();
			moved = false;
			return;
		}
		const tall = isTall(), pair = tall ? held : steps();
		if (!pair) return;
		sizeTo(height());
		panel.offsetHeight;
		settle(tall && !panel.classList.contains("mid") ? pair.low : pair.high, pair);
	});
	return { reset() {
		clearTimeout(settleTimer);
		panel.classList.remove("resizing");
		held = null;
		if (isTall()) mark(false, false);
		sizeTo(null);
	} };
}
var EVENT_LOW = .44;
function foldRest(from, at, steps, dy, speed) {
	const stops = [
		steps.head,
		steps.low,
		steps.high
	];
	if (speed > .6 && Math.abs(dy) > 24) {
		if (dy < 0) return stops.find((stop) => stop > from + 1) ?? steps.high;
		return stops.reverse().find((stop) => stop < from - 1) ?? steps.head;
	}
	if (at < steps.low) return at - steps.head < steps.low - at ? steps.head : steps.low;
	if (steps.high - at <= 1) return steps.high;
	return at - steps.low <= 1 ? steps.low : at;
}
function foldTap(at, steps) {
	if (at < steps.low - 1) return steps.low;
	if (at > steps.low + 1) return steps.low;
	return steps.high > steps.low + 1 ? steps.high : steps.head;
}
export { CLOSE_PART, EVENT_LOW, QUICK_SPEED, SHEET_HIGH, bindSheetGrab, foldRest, foldTap, growSteps, restHeight, shouldClose };
