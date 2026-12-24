import { lang, lineName, liveText, locale, stationName, towardText, tr, withLang } from "../i18n/index.mjs";
import { serverUrl } from "../lib/server_url.mjs";
import { courseView } from "../lib/course.mjs";
import { clearPanel, drawStationSheet } from "./station_sheet.mjs";
import { TRAIN_SHEET_CSS } from "../components/train_sheet.mjs";
import { drawTrainSheet } from "./train_sheet.mjs";
import { LIVE_NOTICE_CSS } from "../components/live_notice.mjs";
// web/ui/popups.mts
function createPopups({ map, maplibregl, planner, colors, age, destLabel, trainPose, trackPoint, mercStop, TRAIN_MIN_PX, TRAIN_ICON_RATIO, trainIcon, trainBodyPx, canRide, laneOffsetPx, cityViaduct, seatPickerHTML, seatLabel, rideRows, rider, openSheetView, follow, sheetUI, sheetBody, followBtn, live }) {
	function trainState(plan) {
		let el = age(plan.t.receivedAt) + plan.lead, ph = plan.phases[plan.phases.length - 1];
		plan.phases.length - 1;
		for (let i = 0; i < plan.phases.length; i++) {
			const x = plan.phases[i];
			if (el < x.dur) {
				ph = x;
				break;
			}
			el -= x.dur;
		}
		if (ph.dur === Infinity) return `${ph.to.name}에서 대기 (예측 끝 · 다음 데이터 대기)`;
		const left = Math.max(0, ph.dur - el);
		if (ph.k0 === ph.k1) return `${ph.k0 === 0 ? ph.from.name : ph.to.name} 정차 중 · 출발까지 ${Math.round(left)}초`;
		const k = ph.k0 + (ph.k1 - ph.k0) * Math.min(1, el / ph.dur);
		return `${ph.from.name} → ${ph.to.name} 주행 중 · ${Math.round(k * 100)}% · 도착까지 ${Math.round(left)}초 (구간 ${Math.round(ph.k1 - ph.k0 ? ph.dur / (ph.k1 - ph.k0) : ph.dur)}초)`;
	}
	function riderState(plan) {
		if (trainPose(plan).moving === false && plan.hold != null) {
			const i = plan.cum.findIndex((c) => Math.abs(c - plan.hold) < 1e-9);
			if (i >= 0) return tr("{station}역에 정차 중", { station: stationName(plan.seq[i].name) });
		}
		let el = age(plan.t.receivedAt) + plan.lead, ph = plan.phases[plan.phases.length - 1];
		for (const x of plan.phases) {
			if (el < x.dur) {
				ph = x;
				break;
			}
			el -= x.dur;
		}
		if (ph.dur === Infinity) return tr("{station}역에 있어요", { station: stationName(ph.to.name) });
		const left = Math.max(0, ph.dur - el), when = left < 60 ? tr("{n}초", { n: Math.round(left / 10) * 10 }) : tr("{n}분", { n: Math.round(left / 60) });
		if (ph.k0 === ph.k1) return tr("{station}역에 정차 중", { station: stationName(ph.k0 === 0 ? ph.from.name : ph.to.name) });
		return left < 10 ? tr("{from} → {to} · 곧 도착", {
			from: stationName(ph.from.name),
			to: stationName(ph.to.name)
		}) : tr("{from} → {to} · 약 {when} 뒤 도착", {
			from: stationName(ph.from.name),
			to: stationName(ph.to.name),
			when
		});
	}
	function trainView(plan, ride) {
		const t = plan.t;
		return {
			color: String(colors[t.line]),
			line: lineName(String(t.line)),
			trainNo: String(t.trainNo),
			express: !!t.express,
			last: !!t.last,
			dest: destLabel(t) || tr("행선지 정보 없음"),
			now: riderState(plan),
			ride,
			raw: rawFeed(t)
		};
	}
	function rawFeed(t) {
		const kst = (v) => v ? new Date(v).toLocaleTimeString(locale(), {
			timeZone: "Asia/Seoul",
			hour12: false
		}) : "-";
		return {
			station: stationName(String(t.station)),
			status: liveText(String(t.status)),
			direction: liveText(String(t.direction)),
			destination: stationName(String(t.destination || "-")),
			recorded: String(t.receivedAt || "-").slice(11),
			ageSec: Math.round(age(t.receivedAt)),
			fetched: kst(live.feed.fetchedAt)
		};
	}
	const trainNow = (plan) => ({
		dest: destLabel(plan.t) || tr("행선지 정보 없음"),
		now: riderState(plan),
		raw: rawFeed(plan.t)
	});
	function showTrainPopup(plan) {
		const first = trainView(plan, canRide() ? {
			seatsHTML: seatPickerHTML(plan.cars, rideRows(plan), rider.seat),
			goLabel: tr("{seat}에 타기", { seat: seatLabel(rider.seat) })
		} : null), token = openSheetView((body) => {
			drawTrainSheet(body, first);
			return () => clearPanel(body);
		});
		sheetUI.sheetTrain = plan.id;
		requestAnimationFrame(() => follow(plan.id));
		const timer = setInterval(() => {
			if (token !== sheetUI.sheetToken) return clearInterval(timer);
			const pl = planner.plans.find((p) => p.id === sheetUI.sheetTrain);
			if (!pl) return;
			drawTrainSheet(sheetBody, {
				...first,
				dest: destLabel(pl.t) || tr("행선지 정보 없음"),
				now: riderState(pl),
				raw: rawFeed(pl.t)
			});
		}, 1e3);
	}
	document.head.insertAdjacentHTML("beforeend", `<style>${TRAIN_SHEET_CSS}</style>`);
	function pickTrain(point) {
		if (!live.trainsEnabled || !live.feed.on || live.subwayOff) return null;
		const unit = 1 / (512 * 2 ** map.getZoom());
		let best = null;
		for (const plan of planner.plans) {
			const pose = trainPose(plan);
			if (!live.trainShown(plan, pose.dist)) continue;
			const Z = map.getZoom();
			const m = mercStop(plan.t.line, plan.seq[0]).meterInMercatorCoordinateUnits(), half = (trainIcon() ? trainBodyPx(Z) * TRAIN_ICON_RATIO * unit : Math.max(plan.cars * plan.carMetres * m, TRAIN_MIN_PX * unit)) / 2;
			const lane = live.settings.track.kind !== "ground" ? cityViaduct.train(Z, trainBodyPx(Z)).lanePx : laneOffsetPx(Z, trainBodyPx(Z)), P = (d) => {
				const q = trackPoint(plan, d), o = (q.off + lane) * unit, X = q.x + q.r[0] * o, Y = q.y + q.r[1] * o;
				return live.settings.track.kind !== "ground" ? cityViaduct.screen(map, X, Y, q.h) : map.project(new maplibregl.MercatorCoordinate(X, Y, 0).toLngLat());
			};
			const A = P(pose.dist - half), B = P(pose.dist + half), dx = B.x - A.x, dy = B.y - A.y, l2 = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((point.x - A.x) * dx + (point.y - A.y) * dy) / l2));
			const d = Math.hypot(point.x - (A.x + dx * u), point.y - (A.y + dy * u));
			if (d < 14 && (!best || d < best.d)) best = {
				plan,
				d
			};
		}
		return best && best.plan;
	}
	const liveNotice = document.createElement("div");
	liveNotice.className = "live-notice";
	liveNotice.hidden = true;
	liveNotice.setAttribute("role", "status");
	document.head.insertAdjacentHTML("beforeend", `<style>${LIVE_NOTICE_CSS}</style>`);
	function updateLiveNotice(msg) {
		if (!msg && live.feed.fetchedAt && live.feed.on && Date.now() - new Date(live.feed.fetchedAt).getTime() > 18e4) msg = tr("실시간 정보가 {time} 이후 갱신되지 않았어요.", { time: new Date(live.feed.fetchedAt).toLocaleTimeString(locale(), {
			hour: "2-digit",
			minute: "2-digit",
			timeZone: "Asia/Seoul"
		}) });
		liveNotice.textContent = msg || "";
		liveNotice.hidden = !msg || !live.feed.on;
	}
	setInterval(() => updateLiveNotice(liveNotice.hidden ? null : liveNotice.textContent), 3e4);
	function arrivalText(a) {
		if (a.eta > 0) {
			const left = Math.max(0, a.eta - age(a.receivedAt));
			return left < 60 ? tr("곧 도착") : tr("{n}분 후", { n: Math.floor(left / 60) });
		}
		if (lang() !== "ko") {
			const shown = liveText(a.message);
			if (shown !== a.message) return shown;
		}
		return a.message.replace(/\[(\d+)\]번째 전역/, "$1번째 전역") || "-";
	}
	function arrivingNow(a) {
		if (a.eta > 0) return a.eta - age(a.receivedAt) < 60;
		return /도착|진입/.test(a.message) && !/전역/.test(a.message);
	}
	function arrivalRank(a) {
		if (a.eta > 0) return Math.max(0, a.eta - age(a.receivedAt));
		const m = a.message;
		if (/도착|진입/.test(m) && !/전역/.test(m)) return 0;
		const n = +(m.match(/\[(\d+)\]/) || [])[1];
		return n ? n * 120 : /전역/.test(m) ? 90 : 600;
	}
	function exitItems(st) {
		const list = live.exits[st.id];
		if (!list || !list.length) return [];
		const seen = /* @__PURE__ */ new Set();
		return list.filter((e) => !seen.has(e[2]) && seen.add(e[2])).map(([, , ref, wc]) => ({
			ref,
			wheelchair: wc === 1
		}));
	}
	function arrivalCards(st, d) {
		const groups = /* @__PURE__ */ new Map();
		for (const a of d.arrivals || []) {
			const k = `${a.line}|${a.direction}`;
			if (!groups.has(k)) groups.set(k, []);
			groups.get(k).push(a);
		}
		const lines = st.lines.map((x) => x.name);
		return [...groups.keys()].sort((x, y) => lines.indexOf(x.split("|")[0]) - lines.indexOf(y.split("|")[0]) || x.localeCompare(y, "ko")).map((k) => {
			const [line, dir] = k.split("|"), list = groups.get(k).sort((a, b) => arrivalRank(a) - arrivalRank(b)).slice(0, 2);
			return {
				line: lineName(line),
				direction: liveText(dir),
				toward: towardText((list[0].heading.split("-")[1] || "").trim()),
				color: colors[line] || "#52646a",
				rows: list.map((a) => ({
					text: arrivalText(a),
					destination: stationName(a.destination),
					express: a.express,
					last: a.last,
					now: arrivingNow(a)
				}))
			};
		});
	}
	async function showStationPopup(st, lngLat) {
		if (!st) return;
		sheetUI.following = null;
		sheetUI.sheetTrain = null;
		followBtn.hidden = true;
		sheetUI.sheetStation = st;
		let course = null;
		const view = (state) => ({
			name: stationName(st.name),
			chips: st.lines.map((x) => ({
				name: lineName(x.name),
				color: colors[x.name] || "#52646a"
			})),
			exits: exitItems(st),
			state,
			course,
			crowd: live.crowd?.nowAt(st.lat, st.lon) ?? null
		});
		const ready = (d) => ({
			kind: "ready",
			time: new Date(d.fetchedAt).toLocaleTimeString(locale(), {
				hour: "2-digit",
				minute: "2-digit",
				timeZone: "Asia/Seoul"
			}),
			cards: arrivalCards(st, d)
		});
		const failed = { kind: "failed" };
		const seq = ++stationSeq;
		let d = null, err = false;
		const settled = fetch(serverUrl(`./api/live?arrivals=${encodeURIComponent(st.name.replace(/\([^)]*\)/g, ""))}`), withLang({ cache: "no-store" })).then(async (r) => {
			const x = await r.json();
			if (!r.ok || !x.ok) throw Error();
			d = x;
		}, () => {
			err = true;
		});
		const courseAsk = fetch(serverUrl(`./api/course?station=${st.id}`), withLang({ cache: "no-store" })).then(async (r) => {
			if (r.ok) course = courseView(await r.json());
		}, () => {});
		await Promise.race([settled, new Promise((r) => setTimeout(r, 700))]);
		if (seq !== stationSeq) return;
		const skeleton = {
			kind: "loading",
			rows: Math.min(4, Math.max(2, st.lines.length * 2))
		};
		const first = d ? ready(d) : err ? failed : skeleton;
		const token = openSheetView((body) => {
			drawStationSheet(body, view(first));
			return () => clearPanel(body);
		});
		const put = (s) => {
			if (token === sheetUI.sheetToken) drawStationSheet(sheetBody, view(s));
		};
		let shown = first;
		const putState = (s) => {
			shown = s;
			put(s);
		};
		courseAsk.then(() => {
			if (course) put(shown);
		});
		if (!d && !err) {
			await settled;
			putState(d ? ready(d) : failed);
		}
		if (d) {
			const timer = setInterval(() => {
				if (token !== sheetUI.sheetToken) return clearInterval(timer);
				putState(ready(d));
			}, 15e3);
		}
	}
	let stationSeq = 0;
	document.head.insertAdjacentHTML("beforeend", "<style>.station-pop table{border-collapse:collapse;font-size:12px;margin-top:6px;width:100%}.station-pop th{text-align:left;font-weight:700;padding:5px 10px 5px 0;vertical-align:top;white-space:nowrap}.station-pop td{padding:5px 0}.station-pop td div+div{margin-top:2px}.station-pop tr+tr th,.station-pop tr+tr td{border-top:1px solid rgba(120,140,150,.2)}.station-pop .dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--c);margin-right:5px}.station-pop .muted{color:#7a8a90;font-weight:500}.station-pop .foot{margin-top:8px;font-size:11px}.station-pop .exits{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-top:8px;padding-top:8px;border-top:1px solid rgba(120,140,150,.2)}.station-pop .exits .muted{margin-right:4px;font-size:12px}.station-pop .exit{min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:#ffd200;color:#1d1d1d;font-size:11px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;gap:1px}.station-pop .exit i{font-style:normal;font-size:10px}</style>");
	return {
		trainState,
		riderState,
		trainNow,
		showTrainPopup,
		pickTrain,
		liveNotice,
		updateLiveNotice,
		arrivalText,
		arrivalRank,
		showStationPopup
	};
}
export { createPopups };
