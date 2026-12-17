import { EVENT_LOW, SHEET_HIGH, foldRest, foldTap } from "./sheet_grab.mjs";
// web/ui/event_sheet.mts
function storedPlace(text) {
	if (text === null || text.trim() === "") return "head";
	const part = Number(text);
	return Number.isFinite(part) && part >= 0 && part <= 1 ? part : "head";
}
var heightOf = (place, { head, low, high }) => place === "head" ? head : low + place * (high - low);
function placeOf(height, { head, low, high }) {
	if (height < low - 1) return height <= (head + low) / 2 ? "head" : 0;
	return high > low ? Math.min(1, Math.max(0, (height - low) / (high - low))) : 0;
}
function createEventSheet({ panel, place: first, save }) {
	let place = first, open = false;
	const part = (name) => panel.querySelector(name);
	function steps() {
		const area = panel.parentElement?.clientHeight ?? 0, rows = part(".event-rows"), list = part(".event-rows-in");
		const top = rows.offsetTop, head = top + part(".event-safe").offsetHeight, low = Math.max(head, Math.round(area * EVENT_LOW));
		return {
			head,
			low,
			high: Math.max(low, Math.min(Math.round(area * SHEET_HIGH), top + list.offsetHeight))
		};
	}
	function fit(moving = false) {
		if (!open) return;
		const now = steps();
		panel.classList.toggle("resizing", moving);
		panel.classList.toggle("folded", place === "head");
		panel.style.height = `${heightOf(place, now)}px`;
		part(".event-rows").inert = place === "head";
		panel.parentElement?.style.setProperty("--event-head", `${now.head}px`);
	}
	function rest(next) {
		place = next;
		save(place);
		fit(true);
	}
	const grab = part(".sheet-grab");
	let drag = null;
	let skipClick = false;
	grab.addEventListener("pointerdown", (event) => {
		if (event.button) return;
		const now = steps(), from = heightOf(place, now);
		drag = {
			id: event.pointerId,
			startY: event.clientY,
			from,
			at: from,
			moved: false,
			steps: now,
			lastY: event.clientY,
			lastT: event.timeStamp,
			speed: 0
		};
		skipClick = false;
		grab.setPointerCapture(event.pointerId);
	});
	grab.addEventListener("pointermove", (event) => {
		if (!drag || event.pointerId !== drag.id) return;
		const dy = event.clientY - drag.startY;
		if (!drag.moved && Math.abs(dy) <= 4) return;
		drag.moved = true;
		if (event.timeStamp > drag.lastT) drag.speed = (event.clientY - drag.lastY) / (event.timeStamp - drag.lastT);
		drag.lastY = event.clientY;
		drag.lastT = event.timeStamp;
		drag.at = Math.min(drag.steps.high, Math.max(drag.steps.head, drag.from - dy));
		panel.classList.remove("resizing", "folded");
		panel.style.height = `${drag.at}px`;
	});
	const drop = (event, cancelled) => {
		if (!drag || event.pointerId !== drag.id) return;
		const done = drag;
		drag = null;
		if (!done.moved) return;
		skipClick = true;
		if (cancelled) {
			fit(true);
			return;
		}
		const quick = event.timeStamp - done.lastT > 80 ? 0 : Math.abs(done.speed);
		rest(placeOf(foldRest(done.from, done.at, done.steps, event.clientY - done.startY, quick), done.steps));
	};
	grab.addEventListener("pointerup", (event) => drop(event, false));
	grab.addEventListener("pointercancel", (event) => drop(event, true));
	grab.addEventListener("click", () => {
		if (skipClick) {
			skipClick = false;
			return;
		}
		const now = steps();
		rest(placeOf(foldTap(heightOf(place, now), now), now));
	});
	addEventListener("resize", () => {
		if (!drag) fit();
	});
	return {
		get open() {
			return open;
		},
		get place() {
			return place;
		},
		show(at) {
			if (at !== void 0) {
				place = at;
				save(place);
			}
			if (!open) {
				open = true;
				panel.hidden = false;
			}
			fit();
			requestAnimationFrame(() => {
				if (open) panel.classList.add("open");
			});
		},
		hide() {
			open = false;
			panel.classList.remove("open");
			setTimeout(() => {
				if (!open) panel.hidden = true;
			}, 340);
		},
		fold() {
			if (open && place !== "head") rest("head");
		},
		fit: () => {
			if (!drag) fit();
		}
	};
}
export { createEventSheet, heightOf, placeOf, storedPlace };
