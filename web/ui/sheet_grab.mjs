// web/ui/sheet_grab.mts
var SHEET_HIGH = .72;
var SWITCH_PART = .3;
var QUICK_SPEED = .6;
var CLOSE_PART = .3;
function growSteps(low, cap, overflow) {
	const high = overflow == null ? cap : Math.min(cap, low + Math.max(0, overflow));
	return high - low > 24 ? {
		low,
		high
	} : null;
}
function shouldSwitch(toward, span, speed) {
	return toward > span * .3 || speed > .6 && toward > 24;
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
	const mark = (tall) => {
		panel.classList.toggle("tall", tall);
		grab.setAttribute("aria-expanded", String(tall));
	};
	const settle = (tall, pair) => {
		const was = isTall();
		panel.classList.add("resizing");
		clearTimeout(settleTimer);
		sizeTo(tall ? pair.high : pair.low);
		mark(tall);
		held = tall ? pair : null;
		settleTimer = setTimeout(() => {
			panel.classList.remove("resizing");
			sizeTo(null);
			if (was !== tall) changed?.(tall);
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
			const at = height();
			const flip = shouldSwitch(tall ? now.high - at : at - now.low, now.high - now.low, speed);
			settle(flip ? !tall : tall, now);
			if (tall || flip) {
				drop?.move(0);
				return;
			}
		}
		const dy = Math.max(0, raw);
		if (drop && shouldClose(dy, height(), dy / Math.max(1, performance.now() - startAt))) drop.close();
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
		const pair = isTall() ? held : steps();
		if (!pair) return;
		sizeTo(height());
		panel.offsetHeight;
		settle(!isTall(), pair);
	});
	return { reset() {
		clearTimeout(settleTimer);
		panel.classList.remove("resizing");
		held = null;
		if (isTall()) mark(false);
		sizeTo(null);
	} };
}
export { CLOSE_PART, QUICK_SPEED, SHEET_HIGH, SWITCH_PART, bindSheetGrab, growSteps, shouldClose, shouldSwitch };
