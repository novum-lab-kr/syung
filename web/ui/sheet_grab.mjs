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
function bodyStep({ pull, height, scroll }, dy, { low, high, scrollMax, canPull }) {
	let left = Math.abs(dy);
	const take = (room) => {
		const used = Math.min(left, Math.max(0, room));
		left -= used;
		return used;
	};
	if (dy < 0) {
		pull -= take(pull);
		height += take(high - height);
		scroll += take(scrollMax - scroll);
	} else {
		scroll -= take(scroll);
		height -= take(height - low);
		if (canPull) pull += left;
	}
	return {
		pull,
		height,
		scroll
	};
}
var FLICK_MS = 100;
var HOLD_MS = 80;
function flickSpeed(spots, now) {
	const last = spots.at(-1);
	if (!last || now - last.t > HOLD_MS) return 0;
	const first = spots.find((spot) => last.t - spot.t <= FLICK_MS);
	return last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0;
}
var speedAlong = (dy, velocity) => dy * velocity > 0 ? Math.abs(velocity) : 0;
var FRICTION = .998;
var FLING_STOP = .02;
function ownsTouch(target, panel, scroller) {
	if (target.closest("textarea,select,input[type=range]")) return true;
	for (let el = target; el && el !== panel; el = el.parentElement) {
		if (el === scroller) continue;
		const style = getComputedStyle(el);
		if (style.touchAction === "none" || /auto|scroll/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1) return true;
	}
	return false;
}
function bindBodyDrag({ panel, scroller, begin, apply, end }) {
	let cancel = null, fling = 0;
	const stopFling = () => {
		const was = fling !== 0;
		cancelAnimationFrame(fling);
		fling = 0;
		return was;
	};
	const coast = (list, first) => {
		let velocity = first, at = list.scrollTop, before = performance.now();
		const step = (now) => {
			fling = 0;
			if (Math.abs(list.scrollTop - at) > 2) return;
			const ms = Math.max(0, now - before);
			before = now;
			at = Math.min(list.scrollHeight - list.clientHeight, Math.max(0, at - velocity * ms));
			velocity *= FRICTION ** ms;
			list.scrollTop = at;
			if (Math.abs(velocity) > FLING_STOP && at > 0 && at < list.scrollHeight - list.clientHeight) fling = requestAnimationFrame(step);
		};
		fling = requestAnimationFrame(step);
	};
	panel.addEventListener("wheel", stopFling, { passive: true });
	panel.addEventListener("touchmove", () => {}, { passive: false });
	panel.addEventListener("touchstart", (e) => {
		const caught = stopFling();
		if (cancel) {
			cancel();
			return;
		}
		const touch = e.touches[0], target = e.target, list = scroller();
		if (e.touches.length > 1 || ownsTouch(target, panel, list)) return;
		const { identifier, clientX: startX, clientY: startY } = touch, inList = !!list?.contains(target);
		let range = null, at = {
			pull: 0,
			height: 0,
			scroll: 0
		}, lastY = startY, spots = [];
		const scrollMax = () => list && inList ? Math.max(0, list.scrollHeight - list.clientHeight - (range.high - at.height)) : 0;
		const move = (event) => {
			const now = [...event.touches].find((item) => item.identifier === identifier);
			if (!now) return;
			if (!range) {
				const dx = now.clientX - startX, dy = now.clientY - startY;
				if (Math.hypot(dx, dy) <= 4) return;
				if (Math.abs(dx) > Math.abs(dy) || !event.cancelable || !(range = begin())) {
					off();
					return;
				}
				at = {
					pull: 0,
					height: range.height,
					scroll: inList ? list.scrollTop : 0
				};
				lastY = now.clientY;
				spots = [{
					y: lastY,
					t: event.timeStamp
				}];
				event.preventDefault();
				return;
			}
			event.preventDefault();
			const next = bodyStep(at, now.clientY - lastY, {
				...range,
				scrollMax: scrollMax()
			});
			lastY = now.clientY;
			spots.push({
				y: lastY,
				t: event.timeStamp
			});
			if (spots.length > 30) spots.shift();
			if (next.height !== at.height || next.pull !== at.pull) apply(next);
			if (inList && next.scroll !== at.scroll) list.scrollTop = next.scroll;
			at = next;
		};
		const done = (event) => {
			if ([...event.touches].some((item) => item.identifier === identifier)) return;
			const held = range;
			off();
			if (!held) {
				if (caught && event.type === "touchend" && event.cancelable) event.preventDefault();
				return;
			}
			const velocity = event.type === "touchend" ? flickSpeed(spots, event.timeStamp) : 0;
			if (event.type === "touchend" && event.cancelable) event.preventDefault();
			end(at, velocity);
			if (inList && velocity && (velocity < 0 ? at.height >= held.high - 1 : at.scroll > 0)) coast(list, velocity);
		};
		const off = () => {
			cancel = null;
			target.removeEventListener("touchmove", move);
			target.removeEventListener("touchend", done);
			target.removeEventListener("touchcancel", done);
		};
		cancel = () => {
			const held = range;
			off();
			if (held) end(at, 0);
		};
		target.addEventListener("touchmove", move, { passive: false });
		target.addEventListener("touchend", done, { passive: false });
		target.addEventListener("touchcancel", done);
	}, { passive: true });
	return { stop() {
		stopFling();
		cancel?.();
	} };
}
var SETTLE_MS = 260;
function bindSheetGrab({ grab, panel, steps, sizeTo, drop, body, changed }) {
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
	const settle = (px, pair, from = height()) => {
		const tall = px > pair.low, mid = tall && px < pair.high;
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
	let pair = {
		low: 0,
		high: 0
	}, from = 0;
	const bodyDrag = bindBodyDrag({
		panel,
		scroller: body.scroller,
		begin() {
			if (dragging || !body.enabled()) return null;
			if (panel.classList.contains("resizing")) {
				clearTimeout(settleTimer);
				panel.classList.remove("resizing");
				sizeTo(null);
			}
			const tall = isTall(), list = body.scroller();
			from = height();
			const rest = list ? list.scrollHeight - list.clientHeight : 0, steady = tall ? held : steps();
			pair = steady ? {
				low: Math.min(steady.low, from),
				high: Math.max(from, Math.min(steady.high, from + rest))
			} : {
				low: from,
				high: from
			};
			panel.style.transition = "none";
			return {
				...pair,
				height: from,
				canPull: !tall && !!drop
			};
		},
		apply(at) {
			if (pair.high > pair.low) sizeTo(at.height);
			if (!isTall()) drop?.move(at.pull);
		},
		end(at, velocity) {
			panel.style.transition = "";
			const dy = from - at.height, px = restHeight(at.height, pair.low, pair.high, dy, speedAlong(dy, velocity));
			if (Math.abs(dy) > 0 || px !== from) settle(px, pair, from);
			else if (pair.high > pair.low) sizeTo(null);
			if (drop && at.pull > 0 && shouldClose(at.pull, at.height, Math.max(0, velocity))) drop.close();
			else drop?.move(0);
		}
	});
	return { reset() {
		bodyDrag.stop();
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
export { CLOSE_PART, EVENT_LOW, QUICK_SPEED, SHEET_HIGH, bindBodyDrag, bindSheetGrab, bodyStep, flickSpeed, foldRest, foldTap, growSteps, restHeight, shouldClose, speedAlong };
