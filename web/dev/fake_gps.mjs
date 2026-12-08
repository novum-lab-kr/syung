import { metres } from "../lib/ride-along.mjs";
// web/dev/fake_gps.mts
function alongPath(path, distanceM) {
	let left = Math.max(0, distanceM);
	for (let index = 1; index < path.length; index++) {
		const from = path[index - 1], to = path[index], length = metres(from, to);
		if (left <= length && length > 0) {
			const share = left / length;
			return {
				spot: [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share],
				end: false
			};
		}
		left -= length;
	}
	return {
		spot: path[path.length - 1] ?? [0, 0],
		end: true
	};
}
var WALK_MPS = 1.3;
var BUS_MPS = 8;
var TICK_MS = 1e3;
var WOBBLE_DEG = 3e-6;
var SPEEDS = [
	1,
	3,
	10
];
var alightNow = (trainSpot, alightSpot) => !!trainSpot && !!alightSpot && metres(trainSpot, alightSpot) <= 150;
function installFakeGps() {
	const real = navigator.geolocation;
	if (!real) return null;
	const watches = /* @__PURE__ */ new Map();
	let nextId = 1, on = false, spot = null, accuracy = 10, frozen = null, cut = false;
	const position = (at) => {
		const coords = {
			latitude: at[1],
			longitude: at[0],
			accuracy,
			altitude: null,
			altitudeAccuracy: null,
			heading: null,
			speed: null
		};
		const timestamp = Date.now();
		return {
			coords: {
				...coords,
				toJSON: () => coords
			},
			timestamp,
			toJSON: () => ({
				coords,
				timestamp
			})
		};
	};
	const failure = (message) => ({
		code: 2,
		message,
		PERMISSION_DENIED: 1,
		POSITION_UNAVAILABLE: 2,
		TIMEOUT: 3
	});
	const sending = () => cut ? null : frozen ?? spot;
	let wobble = 1;
	const emit = () => {
		const at = sending();
		if (!on || !at) return;
		wobble = -wobble;
		const sent = frozen ? at : [at[0], at[1] + wobble * WOBBLE_DEG];
		for (const watch of watches.values()) watch.ok(position(sent));
		console.log(`[가짜 GPS] ${sent[1].toFixed(6)}, ${sent[0].toFixed(6)} ±${accuracy}m${frozen ? " (지하: 같은 좌표)" : ""}`);
	};
	Object.defineProperty(navigator, "geolocation", {
		value: {
			getCurrentPosition(ok, fail, options) {
				if (!on) {
					real.getCurrentPosition(ok, fail, options);
					return;
				}
				setTimeout(() => {
					const at = sending();
					if (at) ok(position(at));
					else fail?.(failure("가짜 GPS: 위치 없음"));
				}, 0);
			},
			watchPosition(ok, fail, options) {
				const id = nextId++;
				watches.set(id, {
					ok,
					fail,
					options,
					realId: on ? null : real.watchPosition(ok, fail, options)
				});
				if (on) setTimeout(() => {
					if (cut) fail?.(failure("가짜 GPS: 위치 끊김"));
					else emit();
				}, 0);
				return id;
			},
			clearWatch(id) {
				const watch = watches.get(id);
				if (watch?.realId != null) real.clearWatch(watch.realId);
				watches.delete(id);
			}
		},
		configurable: true
	});
	const setOn = (value) => {
		if (value === on) return;
		on = value;
		for (const watch of watches.values()) {
			if (on && watch.realId != null) {
				real.clearWatch(watch.realId);
				watch.realId = null;
			}
			if (!on && watch.realId == null) watch.realId = real.watchPosition(watch.ok, watch.fail, watch.options);
		}
	};
	return {
		faking: () => on,
		mount(deps) {
			let playing = false, speed = 1, legIndex = -1, walkedM = 0, off = false, note = "";
			let legPath = null;
			const playTick = () => {
				const ride = deps.ride();
				if (!ride) {
					note = "타고 가기가 꺼져 있어요";
					return;
				}
				const { step, legs, train } = ride, leg = step.kind === "done" ? void 0 : legs[step.leg];
				if (step.kind === "done" || !leg) {
					note = "도착";
					playing = false;
					return;
				}
				if (step.leg !== legIndex) {
					legIndex = step.leg;
					walkedM = 0;
					off = false;
					legPath = null;
				}
				if (step.kind === "walk" || leg.type === "bus" && step.kind === "ride") {
					legPath ??= pathOf(leg, legs[step.leg + 1]);
					const path = legPath;
					if (!path) {
						note = "걷는 길을 몰라요 — 지도를 눌러 옮겨 주세요";
						return;
					}
					walkedM += (leg.type === "bus" ? BUS_MPS : WALK_MPS) * speed * TICK_MS / 1e3;
					const where = alongPath(path, walkedM);
					spot = where.spot;
					note = `${leg.type === "bus" ? "버스" : "걷기"} ${step.leg + 1}/${legs.length} · ${Math.round(walkedM)}m${where.end ? " (끝)" : ""}`;
					return;
				}
				if (leg.type === "bus") {
					spot = leg.path[0] ?? spot;
					note = "버스 기다리는 중";
					return;
				}
				if (leg.type !== "ride") return;
				const board = deps.stationAt(leg.stations[0]), trainSpot = train ? deps.trainAt(train) : null;
				if (step.kind === "wait") {
					spot = board ?? spot;
					note = `${leg.from}역에서 기다리는 중${train ? ` · 열차 ${train}` : ""}`;
					return;
				}
				const alightSpot = deps.stationAt(leg.stations[leg.stations.length - 1]);
				if (alightNow(trainSpot, alightSpot)) off = true;
				if (off) {
					spot = alightSpot ?? spot;
					note = `${leg.to}역에서 내렸어요`;
					return;
				}
				if (trainSpot) {
					spot = trainSpot;
					note = `열차 ${train} 타고 가는 중`;
				} else note = "탄 열차가 지도에 없어요";
			};
			const pathOf = (leg, next) => {
				if (leg.type !== "walk") return leg.type === "bus" && leg.path.length >= 2 ? [...leg.path] : null;
				if (leg.path && leg.path.length >= 2) return [...leg.path];
				const target = next?.type === "ride" ? deps.stationAt(next.stations[0]) : next?.type === "bus" ? next.path[0] ?? null : null;
				return spot && target ? [spot, target] : null;
			};
			setInterval(() => {
				if (on && playing) playTick();
				emit();
				paint();
			}, TICK_MS);
			const box = document.createElement("div");
			box.className = "dev-fake-gps";
			box.innerHTML = `<style>
.dev-fake-gps{position:fixed;left:10px;top:76px;z-index:9999;width:240px;box-sizing:border-box;overflow:hidden;background:var(--paper);color:var(--ink);border-radius:var(--radius-16);box-shadow:var(--shadow);font-size:var(--text-13);line-height:1.4}
html[data-app=map] .dev-fake-gps{top:66px}
html[data-theme=dark] .dev-fake-gps{color-scheme:dark}
.dev-fake-gps [data-act=fold]{display:flex;align-items:center;justify-content:space-between;width:100%;min-height:40px;padding:0 var(--space-3);border:0;background:transparent;color:inherit;font:inherit;font-size:var(--text-14);font-weight:var(--weight-bold);text-align:left;cursor:pointer}
.dev-fake-gps [data-part=body]{border-top:1px solid var(--rule)}
.dev-fake-gps [data-part=body][hidden]{display:none}
.dev-fake-gps .row{display:flex;align-items:center;justify-content:space-between;gap:var(--space-2);min-height:36px;padding:0 var(--space-3);font-weight:var(--weight-semibold);cursor:pointer}
.dev-fake-gps .row+.row,.dev-fake-gps .acts,.dev-fake-gps .acts+.row{border-top:1px solid var(--rule)}
.dev-fake-gps input[type=checkbox]{appearance:none;flex:none;width:36px;height:22px;margin:0;border-radius:var(--radius-pill);background:radial-gradient(circle at 11px 50%,#fff 8px,transparent 8.5px) var(--rule);cursor:pointer;transition:background-color var(--duration-200)}
html[data-theme=dark] .dev-fake-gps input[type=checkbox]:not(:checked){background-color:#3a3c40}
.dev-fake-gps input[type=checkbox]:checked{background:radial-gradient(circle at 25px 50%,#fff 8px,transparent 8.5px) var(--syung)}
.dev-fake-gps .unit{display:flex;align-items:center;gap:var(--space-1);color:var(--secondary);font-weight:var(--weight-regular)}
.dev-fake-gps input[type=number],.dev-fake-gps select{height:28px;box-sizing:border-box;border:0;border-radius:var(--radius-8);background:var(--control);color:var(--ink);font:inherit;font-weight:var(--weight-semibold);font-variant-numeric:tabular-nums}
.dev-fake-gps input[type=number]{width:60px;padding:0 var(--space-2);text-align:right}
.dev-fake-gps select{padding:0 var(--space-1)}
.dev-fake-gps .acts{display:grid;grid-template-columns:1fr auto;gap:var(--space-2);padding:var(--space-2) var(--space-3)}
.dev-fake-gps .acts button{grid-column:1;height:30px;padding:0 var(--space-2);border:0;border-radius:var(--radius-10);background:var(--control);color:var(--ink);font:inherit;font-weight:var(--weight-semibold);text-align:left;cursor:pointer}
.dev-fake-gps .acts [data-act=pick]{grid-column:1/-1}
.dev-fake-gps .acts select{height:30px}
.dev-fake-gps .acts button.on{background:var(--syung);color:var(--syung-ink)}
.dev-fake-gps :focus-visible{outline:var(--focus-width-thin) solid var(--focus);outline-offset:var(--focus-offset)}
.dev-fake-gps .note{padding:var(--space-2) var(--space-3);border-top:1px solid var(--rule);background:var(--board);color:var(--secondary);font-size:var(--text-12);font-variant-numeric:tabular-nums;word-break:keep-all}
</style><button type="button" data-act="fold">가짜 GPS ▾</button><div data-part="body">
<label class="row">가짜 위치 켜기<input type="checkbox" data-act="on"></label>
<label class="row">정확도<span class="unit"><input type="number" min="1" max="2000" value="10" data-act="accuracy"> m</span></label>
<div class="acts"><button type="button" data-act="pick">① 지도 눌러 옮기기</button>
<button type="button" data-act="play">② 경로 따라 재생</button><select data-act="speed">${SPEEDS.map((value) => `<option value="${value}">×${value}</option>`).join("")}</select></div>
<label class="row">③ 지하(같은 좌표 되풀이)<input type="checkbox" data-act="under"></label>
<label class="row">④ 위치 끊김(오류 보내기)<input type="checkbox" data-act="cut"></label>
<div class="note" data-part="note"></div></div>`;
			document.body.append(box);
			const part = (selector) => box.querySelector(selector);
			const onBox = part("[data-act=on]"), underBox = part("[data-act=under]"), cutBox = part("[data-act=cut]");
			const pickBtn = part("[data-act=pick]"), playBtn = part("[data-act=play]"), noteEl = part("[data-part=note]");
			let picking = false;
			const canvas = deps.map.getCanvasContainer();
			const enable = () => {
				if (!on) {
					setOn(true);
					if (!spot) {
						const center = deps.map.getCenter();
						spot = [center.lng, center.lat];
					}
				}
				deps.locate();
			};
			const CHIP_GAP = 8;
			const place = () => {
				const chips = document.querySelector(".event-kind-float"), rect = chips && !chips.hidden ? chips.getBoundingClientRect() : null;
				box.style.top = rect && rect.height > 0 ? `${Math.round(rect.bottom + CHIP_GAP)}px` : "";
			};
			window.addEventListener("resize", place);
			const mapBox = canvas.parentElement;
			if (mapBox) new MutationObserver(place).observe(mapBox, {
				childList: true,
				subtree: true,
				attributes: true,
				attributeFilter: ["hidden"]
			});
			function paint() {
				place();
				onBox.checked = on;
				pickBtn.classList.toggle("on", picking);
				playBtn.classList.toggle("on", playing);
				playBtn.textContent = playing ? "② 재생 멈춤" : "② 경로 따라 재생";
				const at = sending();
				noteEl.textContent = !on ? "꺼짐 — 진짜 GPS" : [
					at ? `${at[1].toFixed(5)}, ${at[0].toFixed(5)} · ±${accuracy}m` : cut ? "끊김 — 보내지 않음" : "위치 없음",
					frozen ? "지하: 같은 좌표" : "",
					playing ? note : ""
				].filter(Boolean).join(" · ");
			}
			onBox.addEventListener("change", () => {
				if (onBox.checked) enable();
				else {
					setOn(false);
					playing = false;
				}
				paint();
			});
			part("[data-act=accuracy]").addEventListener("change", (event) => {
				const value = +event.target.value;
				if (value > 0) accuracy = value;
				paint();
			});
			part("[data-act=speed]").addEventListener("change", (event) => {
				speed = +event.target.value || 1;
			});
			part("[data-act=fold]").addEventListener("click", () => {
				const body = part("[data-part=body]");
				body.hidden = !body.hidden;
			});
			pickBtn.addEventListener("click", () => {
				picking = !picking;
				paint();
			});
			playBtn.addEventListener("click", () => {
				playing = !playing;
				if (playing) {
					enable();
					legIndex = -1;
					note = "";
					playTick();
					emit();
				}
				paint();
			});
			underBox.addEventListener("change", () => {
				frozen = underBox.checked ? sending() ?? spot : null;
				paint();
			});
			cutBox.addEventListener("change", () => {
				cut = cutBox.checked;
				if (cut && on) for (const watch of watches.values()) watch.fail?.(failure("가짜 GPS: 위치 끊김"));
				paint();
			});
			window.addEventListener("click", (event) => {
				if (!picking || !(event.target instanceof Node) || !canvas.contains(event.target)) return;
				event.stopPropagation();
				event.preventDefault();
				const rect = canvas.getBoundingClientRect(), at = deps.map.unproject([event.clientX - rect.left, event.clientY - rect.top]);
				enable();
				spot = [at.lng, at.lat];
				picking = false;
				playing = false;
				console.log(`[가짜 GPS] 지도 누름 → ${at.lat.toFixed(6)}, ${at.lng.toFixed(6)}`);
				if (frozen) frozen = spot;
				emit();
				paint();
			}, true);
			paint();
		}
	};
}
export { alightNow, alongPath, installFakeGps };
