// web/modes/coaster/enter.mts
var TILT_WAIT_MS = 1500;
var MOVE_WAIT_MS = 5e3;
var POLL_MS = 50;
var TRACK_ZOOM = 12.5;
var SHOWN_WAIT_MS = 300;
var TILT_FROM = 50;
var TILT_TO = 60;
var TILT_ZOOM = 14.5;
var TILT_MS = 900;
function createCoasterEnter({ map, urls, loaded, trackReady, blocked, fetcher = (...args) => fetch(...args), now = () => performance.now(), frame = (done) => {
	requestAnimationFrame(done);
}, later = (done, ms) => window.setTimeout(done, ms), forget = (timer) => window.clearTimeout(timer) }) {
	let warming = null, warmed = false;
	function warm() {
		if (warmed || warming || loaded()) return;
		const files = urls.map((url) => fetcher(url, { cache: "no-cache" }).then(async (reply) => {
			await reply.arrayBuffer();
			return reply.ok;
		}));
		warming = Promise.all(files).then((oks) => {
			warmed = oks.every(Boolean);
		}, () => {}).finally(() => {
			warming = null;
		});
	}
	const ready = (load) => warming ? warming.then(load) : load();
	async function shown(load) {
		await load;
		await new Promise((done) => {
			later(done, SHOWN_WAIT_MS);
			frame(() => {
				later(done, 0);
			});
		});
	}
	let timer = 0, easing = false;
	function cancel() {
		if (timer) {
			forget(timer);
			timer = 0;
		}
		if (easing) {
			easing = false;
			map.stop();
		}
	}
	function tilt() {
		cancel();
		if (map.getPitch() >= TILT_FROM) return;
		const start = now();
		const step = () => {
			timer = 0;
			const waited = now() - start;
			if (blocked() || map.getPitch() >= TILT_FROM) return;
			if (map.isMoving()) {
				if (waited < MOVE_WAIT_MS) timer = later(step, POLL_MS);
				return;
			}
			if (map.getZoom() >= TRACK_ZOOM && !trackReady() && waited < TILT_WAIT_MS) {
				timer = later(step, POLL_MS);
				return;
			}
			map.easeTo({
				pitch: TILT_TO,
				zoom: Math.max(map.getZoom(), TILT_ZOOM),
				duration: TILT_MS
			});
			easing = map.isMoving();
			if (easing) map.once("moveend", () => {
				easing = false;
			});
		};
		step();
	}
	const box = map.getCanvasContainer();
	for (const name of [
		"pointerdown",
		"touchstart",
		"wheel"
	]) box.addEventListener(name, cancel, {
		capture: true,
		passive: true
	});
	return {
		warm,
		ready,
		shown,
		tilt,
		cancel
	};
}
export { createCoasterEnter };
