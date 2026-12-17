import { tr } from "../i18n/index.mjs";
import { createElement as k, render as K } from "../npm/preact/dist/preact.mjs";
import { SheetFrame } from "../components/sheet_frame.mjs";
import { SHEET_HIGH, bindSheetGrab, growSteps } from "./sheet_grab.mjs";
// web/ui/sheet.mts
function createBottomSheet({ map, maplibregl, planner, trackPoint, trainPose, laneOffsetPx, animFrame, FOLLOW_FPS, trainFrameSoon, fitRoute, live }) {
	const sheet = document.createElement("section");
	sheet.className = "sheet";
	sheet.hidden = true;
	sheet.setAttribute("aria-label", tr("상세 정보"));
	K(k(SheetFrame, null), sheet);
	const sheetBody = sheet.querySelector(".sheet-body"), followBtn = sheet.querySelector(".sheet-follow");
	let sheetToken = 0, sheetTrain = null, following = null, easing = false;
	let followBus = null, busMiss = 0;
	let unmountBody = null;
	function fillBody(fill, source) {
		tuck(false);
		grabCtl.reset();
		if (source !== "bus") live.busLayer?.clearSelection();
		const u = unmountBody;
		unmountBody = null;
		u?.();
		fill();
		sheet.hidden = false;
		sheet.style.transform = "";
		sheet.style.transition = "";
		requestAnimationFrame(() => sheet.classList.add("open"));
		return ++sheetToken;
	}
	function openSheetView(mount, source = "subway") {
		return fillBody(() => {
			sheetBody.textContent = "";
			unmountBody = mount(sheetBody);
		}, source);
	}
	function closeSheet() {
		if (!live.appMode || !sheet.classList.contains("open")) live.busLayer?.clearSelection();
		if (sheet.hidden) return;
		if (live.appMode) {
			sheet.classList.remove("open");
			sheetToken++;
			if (live.appPad != null && !following && !followBus && !map.isMoving()) map.easeTo({
				padding: {
					top: 0,
					bottom: live.appPad,
					left: 0,
					right: 0
				},
				duration: 300
			});
			hideAfterSlide();
			return;
		}
		if (sheet.contains(document.activeElement)) document.activeElement.blur();
		sheet.classList.remove("open");
		sheetToken++;
		sheetTrain = null;
		following = null;
		followBus = null;
		followBtn.hidden = true;
		const routeStays = live.journey.sheetClosed();
		if (live.routeBounds && routeStays) fitRoute(110);
		else map.easeTo({
			padding: {
				top: 0,
				bottom: 0,
				left: 0,
				right: 0
			},
			duration: 300
		});
		hideAfterSlide();
	}
	function hideAfterSlide() {
		setTimeout(() => {
			if (!sheet.classList.contains("open")) {
				sheet.hidden = true;
				sheet.style.setProperty("--kb", "0px");
				sheet.classList.remove("kb");
				grabCtl.reset();
			}
		}, 340);
	}
	function closeByHand() {
		if (!sheet.hidden && live.journey.back()) {
			if (sheet.contains(document.activeElement)) document.activeElement.blur();
			sheet.style.transform = "";
			sheet.style.transition = "";
			return;
		}
		closeSheet();
	}
	function sheetBusy() {
		const b = live.busLayer, working = !!(following || followBus || b?.selection?.kind === "bus" || b?.followView?.());
		return live.appMode ? working : !sheet.hidden && (working || !!sheetBody.querySelector(".journey"));
	}
	sheet.querySelector(".sheet-close").onclick = closeByHand;
	const scroller = () => sheetBody.querySelector(".bshop-list") ?? sheetBody;
	const grabCtl = bindSheetGrab({
		grab: sheet.querySelector(".sheet-grab"),
		panel: sheet,
		steps: () => {
			if (sheet.classList.contains("kb")) return null;
			const list = scroller(), area = sheet.offsetParent?.clientHeight ?? 0;
			return growSteps(sheet.offsetHeight, area * SHEET_HIGH, list.scrollHeight - list.clientHeight);
		},
		sizeTo: (px) => {
			if (px == null) {
				if (sheet.classList.contains("tall")) sheet.style.setProperty("--tall-h", `${sheet.offsetHeight}px`);
				else sheet.style.removeProperty("--tall-h");
			}
			const v = px == null ? "" : `${px}px`;
			sheet.style.height = v;
			sheet.style.maxHeight = v;
		},
		body: {
			scroller,
			enabled: () => !sheet.classList.contains("kb")
		},
		drop: {
			move: (dy) => {
				sheet.style.transform = dy ? `translateY(${dy}px)` : "";
			},
			close: () => {
				sheet.style.transform = "translateY(calc(105% + var(--kb,0px)))";
				closeByHand();
			}
		},
		changed: () => {
			if (live.routeBounds && sheetBody.querySelector(".journey.done")) fitRoute(sheet.offsetHeight + 30);
		}
	});
	{
		const stage = () => [
			".ps",
			".journey.done",
			".journey"
		].find((sel) => sheetBody.querySelector(sel)) ?? "";
		let last = stage();
		new MutationObserver(() => {
			const now = stage();
			if (now !== last) {
				last = now;
				if (sheet.classList.contains("tall")) grabCtl.reset();
			}
		}).observe(sheetBody, {
			childList: true,
			subtree: true
		});
	}
	if (window.visualViewport) {
		const vv = visualViewport;
		let dropTimer = 0;
		const fitKeyboard = () => {
			const H = document.documentElement.clientHeight || innerHeight;
			const kb = vv.scale > 1.01 ? 0 : Math.max(0, Math.round(H - vv.height - vv.offsetTop));
			if (!sheet.classList.contains("open")) return;
			const now = parseInt(sheet.style.getPropertyValue("--kb")) || 0, put = (v) => {
				sheet.style.setProperty("--kb", v + "px");
				sheet.classList.toggle("kb", v > 40);
			};
			if (kb >= now) {
				clearTimeout(dropTimer);
				dropTimer = 0;
				if (kb !== now) put(kb);
			} else if (!dropTimer) dropTimer = setTimeout(() => {
				dropTimer = 0;
				const H2 = document.documentElement.clientHeight || innerHeight;
				const k2 = vv.scale > 1.01 ? 0 : Math.max(0, Math.round(H2 - vv.height - vv.offsetTop));
				if (k2 < (parseInt(sheet.style.getPropertyValue("--kb")) || 0)) put(k2);
			}, 250);
			if (scrollY || document.documentElement.scrollTop || document.body.scrollTop) {
				scrollTo(0, 0);
				document.body.scrollTop = 0;
			}
		};
		let until = 0;
		const settle = () => {
			fitKeyboard();
			if (performance.now() < until) requestAnimationFrame(settle);
		};
		const watch = () => {
			const run = performance.now() >= until;
			until = performance.now() + 1100;
			if (run) requestAnimationFrame(settle);
		};
		vv.addEventListener("resize", watch);
		vv.addEventListener("scroll", watch);
		for (const ev of [
			"focusin",
			"focusout",
			"pointerup"
		]) sheet.addEventListener(ev, (e) => {
			if (ev !== "pointerup" || e.target.closest("input,select,textarea")) watch();
		});
		addEventListener("scroll", () => {
			if (sheet.classList.contains("kb")) fitKeyboard();
		}, { passive: true });
		let tx = 0, ty = 0;
		sheet.addEventListener("touchstart", (e) => {
			const t = e.touches[0];
			tx = t.clientX;
			ty = t.clientY;
		}, { passive: true });
		sheet.addEventListener("touchend", (e) => {
			const f = e.target.closest?.("input[type=text],input[type=search],input:not([type])");
			const t = e.changedTouches[0];
			if (!f || document.activeElement === f || Math.hypot(t.clientX - tx, t.clientY - ty) > 10) return;
			e.preventDefault();
			f.focus({ preventScroll: true });
			const n = f.value.length;
			try {
				f.setSelectionRange(n, n);
			} catch {}
			watch();
		}, { passive: false });
		if (location.hash.includes("kbdebug")) {
			const o = document.createElement("pre");
			o.style.cssText = "position:fixed;z-index:99;left:4px;top:4px;margin:0;padding:6px 8px;font:11px/1.35 ui-monospace,monospace;background:rgba(0,0,0,.78);color:#ffd400;border-radius:8px;pointer-events:none;white-space:pre";
			document.body.append(o);
			const log = [];
			const snap = () => `H ${document.documentElement.clientHeight} iH ${innerHeight}\nvv ${Math.round(vv.height)} top ${Math.round(vv.offsetTop)} s ${vv.scale.toFixed(2)}\nscrollY ${Math.round(scrollY)} kb ${sheet.style.getPropertyValue("--kb") || "-"}\nfocus ${document.activeElement?.id || document.activeElement?.tagName}`;
			const tick = () => {
				o.textContent = snap() + "\n" + log.slice(-6).join("\n");
				requestAnimationFrame(tick);
			};
			tick();
			for (const ev of ["resize", "scroll"]) vv.addEventListener(ev, () => log.push(`${(performance.now() / 1e3).toFixed(2)} vv.${ev} ${Math.round(vv.height)}/${Math.round(vv.offsetTop)}`));
			addEventListener("scroll", () => log.push(`${(performance.now() / 1e3).toFixed(2)} win.scroll ${Math.round(scrollY)}`), { passive: true });
			document.addEventListener("focusin", (e) => log.push(`${(performance.now() / 1e3).toFixed(2)} focus ${e.target.id || e.target.tagName}`));
		}
	}
	addEventListener("keydown", (e) => {
		if (e.key === "Escape") {
			if (live.rider.ride) live.stopRide(true);
			else closeByHand();
		}
	});
	const sheetPad = () => {
		if (live.appPad != null && !sheet.classList.contains("open")) return live.appPad;
		if (sheet.classList.contains("tucked")) {
			const p = map.getContainer().querySelector(".bfu-panel");
			return p ? p.offsetHeight + 24 : 0;
		}
		return sheet.hidden ? 0 : Math.min(sheet.offsetHeight, map.getContainer().clientHeight * .75);
	};
	function tuck(on) {
		sheet.classList.toggle("tucked", !!on);
		sheet.inert = !!on;
	}
	function trainLngLat(plan) {
		const z = map.getZoom(), unit = 1 / (512 * 2 ** z), q = trackPoint(plan, trainPose(plan).dist), o = (q.off + laneOffsetPx(z)) * unit;
		return new maplibregl.MercatorCoordinate(q.x + q.r[0] * o, q.y + q.r[1] * o, 0).toLngLat();
	}
	function follow(id) {
		following = id;
		followBus = null;
		followBtn.hidden = true;
		followBtn.textContent = tr("이 열차 따라가기");
		const plan = planner.plans.find((p) => p.id === id);
		if (!plan) return;
		easing = true;
		cam = null;
		map.once("moveend", () => {
			easing = false;
			map.triggerRepaint();
		});
		map.easeTo({
			center: trainLngLat(plan),
			zoom: Math.max(map.getZoom(), 16),
			padding: {
				top: 0,
				bottom: sheetPad(),
				left: 0,
				right: 0
			},
			duration: 700
		});
	}
	const busFollowChanged = () => live.busLayer?.followChanged?.();
	function followBusStart(id, { zoom = 16 } = {}) {
		following = null;
		followBus = id;
		busMiss = 0;
		followBtn.hidden = true;
		const c = live.busLayer?.vehiclePosition(id);
		if (!c) {
			followBus = null;
			busFollowChanged();
			return;
		}
		busFollowChanged();
		easing = true;
		cam = null;
		map.once("moveend", () => {
			easing = false;
			followSoon();
		});
		map.easeTo({
			center: c,
			zoom: Math.max(map.getZoom(), zoom),
			padding: {
				top: 0,
				bottom: sheetPad(),
				left: 0,
				right: 0
			},
			duration: 700
		});
	}
	followBtn.onclick = () => {
		if (sheetTrain) follow(sheetTrain);
		else if (live.busLayer?.selection?.kind === "bus") followBusStart(live.busLayer.selection.id);
	};
	let sheetStation = null;
	sheetBody.addEventListener("click", (e) => {
		const b = e.target.closest(".st-journey [data-end]");
		if (!b || !sheetStation) return;
		const st = sheetStation;
		live.journey.openWith(b.dataset.end, {
			name: /역$/.test(st.name) ? st.name : st.name + "역",
			lat: st.lat,
			lng: st.lon
		});
	});
	const FOLLOW_EASE = .25;
	let followAt = "", followRaf = 0, followLast = 0, cam = null, camAt = 0;
	const FOLLOW_STEP_PX = 1;
	let camLast = null, padLast = -1, camMoved = false;
	function followCamTo(at) {
		const pad = sheetPad();
		if (camLast && pad === padLast) {
			const world = 512 * 2 ** map.getZoom(), from = maplibregl.MercatorCoordinate.fromLngLat(camLast), to = maplibregl.MercatorCoordinate.fromLngLat(at);
			if (Math.hypot(to.x - from.x, to.y - from.y) * world < FOLLOW_STEP_PX) return;
		}
		camLast = at;
		padLast = pad;
		camMoved = true;
		map.jumpTo({
			center: at,
			padding: {
				top: 0,
				bottom: pad,
				left: 0,
				right: 0
			}
		});
	}
	function followSoon() {
		if (!followRaf) followRaf = requestAnimationFrame(followLoop);
	}
	const RIDE_FOLLOW_MS = 500;
	let followTimer = 0;
	const followLater = (ms) => {
		if (!followTimer) followTimer = setTimeout(() => {
			followTimer = 0;
			followSoon();
		}, ms);
	};
	const touching = /* @__PURE__ */ new Set();
	map.getCanvasContainer().addEventListener("pointerdown", (e) => touching.add(e.pointerId));
	for (const t of ["pointerup", "pointercancel"]) addEventListener(t, (e) => touching.delete(e.pointerId), true);
	addEventListener("blur", () => touching.clear());
	const handsOn = () => {
		if (!(touching.size > 0 || map.isMoving())) return false;
		const m = map.getCenter();
		cam = {
			lng: m.lng,
			lat: m.lat
		};
		camAt = performance.now();
		followAt = "";
		camLast = null;
		return true;
	};
	function followLoop(ts) {
		followRaf = 0;
		if (!(following || live.rider.ride || followBus || live.rideFollow) || easing) return;
		const rideOnly = !(following || live.rider.ride || followBus), gap = Math.max(rideOnly ? RIDE_FOLLOW_MS : 1e3 / FOLLOW_FPS, live.frameMs || 0);
		if (!live.rider.ride && ts - followLast < gap - 4) {
			if (rideOnly) followLater(gap - (ts - followLast));
			else followSoon();
			return;
		}
		followLast = ts;
		if (live.rider.ride) planner.setFrame(ts);
		camMoved = false;
		for (const f of animFrame) f();
		if (camMoved || live.rider.ride || followBus || live.rideFollow) map.triggerRepaint();
		else trainFrameSoon(0);
		if (followBus) followSoon();
	}
	animFrame.push(() => {
		const sel = following && !easing && !handsOn() && sheetTrain && planner.plans.find((p) => p.id === sheetTrain);
		if (!sel) return;
		const c = trainLngLat(sel), now = performance.now();
		if (!cam || now - camAt > 1e3) cam = {
			lng: c.lng,
			lat: c.lat
		};
		else {
			const a = 1 - Math.exp(-(now - camAt) / 1e3 / FOLLOW_EASE);
			cam = {
				lng: cam.lng + (c.lng - cam.lng) * a,
				lat: cam.lat + (c.lat - cam.lat) * a
			};
		}
		camAt = now;
		followCamTo(cam);
	});
	animFrame.push(() => {
		if (!followBus || easing || handsOn()) return;
		const b = live.busLayer;
		if (!(b?.selection?.kind === "bus" && b.selection.id === followBus || b?.stopFollow === followBus)) {
			followBus = null;
			busFollowChanged();
			return;
		}
		const p = b.vehiclePosition(followBus), now = performance.now();
		if (!p) {
			if (!busMiss) busMiss = now;
			else if (now - busMiss > 1e4) {
				followBus = null;
				busFollowChanged();
			}
			return;
		}
		busMiss = 0;
		if (!cam || now - camAt > 1e3) cam = {
			lng: p[0],
			lat: p[1]
		};
		else {
			const a = 1 - Math.exp(-(now - camAt) / 1e3 / FOLLOW_EASE);
			cam = {
				lng: cam.lng + (p[0] - cam.lng) * a,
				lat: cam.lat + (p[1] - cam.lat) * a
			};
		}
		camAt = now;
		const k = `${cam.lng.toFixed(7)},${cam.lat.toFixed(7)}`;
		if (k === followAt) return;
		followAt = k;
		map.jumpTo({
			center: cam,
			padding: {
				top: 0,
				bottom: sheetPad(),
				left: 0,
				right: 0
			}
		});
	});
	function stopFollow() {
		if (following) {
			following = null;
			followBtn.hidden = !sheetTrain;
		}
		if (followBus) {
			followBus = null;
			followBtn.textContent = tr("이 버스 따라가기");
			followBtn.hidden = live.busLayer?.selection?.kind !== "bus";
			busFollowChanged();
		}
	}
	map.on("dragstart", stopFollow);
	return {
		sheet,
		sheetBody,
		followBtn,
		openSheetView,
		closeSheet,
		sheetBusy,
		sheetPad,
		tuck,
		trainLngLat,
		follow,
		followBusStart,
		followSoon,
		stopFollow,
		get sheetTrain() {
			return sheetTrain;
		},
		set sheetTrain(v) {
			sheetTrain = v;
		},
		get following() {
			return following;
		},
		set following(v) {
			following = v;
		},
		get easing() {
			return easing;
		},
		set easing(v) {
			easing = v;
		},
		get followBus() {
			return followBus;
		},
		set followBus(v) {
			followBus = v;
		},
		get sheetStation() {
			return sheetStation;
		},
		set sheetStation(v) {
			sheetStation = v;
		},
		get sheetToken() {
			return sheetToken;
		}
	};
}
export { createBottomSheet };
