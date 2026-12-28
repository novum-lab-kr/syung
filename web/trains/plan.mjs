import { serverUrl } from "../lib/server_url.mjs";
// web/trains/plan.mts
function stopTiming(tm) {
	const dwell = Math.max(15, tm.zone - 20), stand = Math.min(dwell, Math.max(20, Math.min(tm.stand || 30, dwell - 20)));
	return {
		dwell,
		stand,
		brake: dwell - stand,
		pullOut: tm.zone - dwell
	};
}
function createTrainPlanner({ stations, stationByLine, key, normStatus, route, merc, realGeom, geom, trainPose, mercStop, catchup, catchupAt, predictStops, isRide, getTrains, rawPose = trainPose, near = () => true }) {
	const KST_MAX = 2e3, kstSeen = /* @__PURE__ */ new Map();
	function kstMs(v) {
		if (typeof v !== "string") return parseKst(v);
		let ms = kstSeen.get(v);
		if (ms !== void 0) return ms;
		if (kstSeen.size >= KST_MAX) kstSeen.clear();
		ms = parseKst(v);
		kstSeen.set(v, ms);
		return ms;
	}
	function parseKst(v) {
		const m = String(v || "").match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
		return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 9, +m[5], +m[6]) : NaN;
	}
	function now() {
		return clock() === frameClock ? frameEpoch : Date.now();
	}
	function age(v, at = now()) {
		const t = kstMs(v);
		return t === t ? Math.max(0, (at - t) / 1e3) : 0;
	}
	let frameClock = -1e9, frameEpoch = 0;
	function clock() {
		const t = performance.now();
		return isRide() && t - frameClock < 250 ? frameClock : t;
	}
	let edgeTimes = {};
	let liveTiming = {
		lines: {},
		default: {
			pace: 1,
			zone: 62,
			approach: 40
		}
	};
	fetch(serverUrl("./live-timing.json"), { cache: "no-cache" }).then((r) => r.ok ? r.json() : null).then((d) => {
		if (d && d.lines) {
			liveTiming = d;
			replacePlans(getTrains().map(planTrain).filter(Boolean));
		}
	}).catch(() => {});
	const RUSH = [[
		"am",
		420,
		570
	], [
		"pm",
		1050,
		1200
	]];
	const isHoliday = (date) => Array.isArray(liveTiming.holidays) && liveTiming.holidays.includes(date);
	const rushHalf = () => {
		const k = new Date(Date.now() + 324e5), d = k.getUTCDay(), m = k.getUTCHours() * 60 + k.getUTCMinutes();
		return d > 0 && d < 6 && !isHoliday(k.toISOString().slice(0, 10)) ? RUSH.find(([, a, b]) => m >= a && m < b)?.[0] : void 0;
	};
	const timingFor = (line) => {
		const tm = {
			...liveTiming.default,
			...liveTiming.lines[line]
		};
		if (tm.rushPace && rushHalf()) tm.pace = tm.rushPace;
		return tm;
	};
	fetch(serverUrl("./edge_times.json"), { cache: "no-cache" }).then((r) => r.ok ? r.json() : {}).then((d) => {
		edgeTimes = d.edges || {};
		d.dwell;
		plans = getTrains().map(planTrain).filter(Boolean);
	}).catch(() => {});
	function segmentSeconds(a, b, line) {
		const sched = line && edgeTimes[`${line}:${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`];
		if (sched) return sched;
		const A = merc(a), B = merc(b), chord = Math.hypot(B.x - A.x, B.y - A.y), track = line ? realGeom(line, a.id, b.id).total : chord, metres = Math.max(chord, track) / A.meterInMercatorCoordinateUnits();
		return Math.max(30, Math.min(180, metres / 12.4));
	}
	const EXPRESS_LINES = new Set(stations.flatMap((s) => s.express || []));
	const CONSIST = {
		"1호선": [10, 20],
		"2호선": [10, 20],
		"3호선": [10, 20],
		"4호선": [10, 20],
		"5호선": [8, 20],
		"6호선": [8, 20],
		"7호선": [8, 20],
		"8호선": [6, 18],
		"9호선": [6, 19.5],
		"GTX-A": [8, 23.5],
		"경강선": [4, 20],
		"경의중앙선": [8, 20],
		"경춘선": [8, 20],
		"공항철도": [6, 22],
		"김포골드라인": [2, 13],
		"서해선": [4, 20],
		"수인분당선": [6, 20],
		"신림선": [3, 13],
		"신분당선": [6, 19.5],
		"에버라인선": [1, 12],
		"우이신설선": [2, 13],
		"의정부선": [2, 13],
		"인천1호선": [8, 18],
		"인천2호선": [2, 18]
	};
	function planTrain(t) {
		const s = stationByLine.get(`${t.line}:${key(t.station)}`);
		if (!s) return null;
		const expressLine = t.express && EXPRESS_LINES.has(t.line), dest = stationByLine.get(`${t.line}:${key(t.destination)}`);
		const stops = (st) => !expressLine || (st.express || []).includes(t.line) || st === dest;
		const r = route(t, s), previous = r.previous, status = normStatus(t.status), phases = [];
		let upto = r.ahead.length - 1;
		for (let j = 1, n = 0; j < r.ahead.length; j++) if (stops(r.ahead[j]) && ++n === predictStops()) {
			upto = j;
			break;
		}
		const ahead = r.ahead.slice(0, Math.max(1, upto) + 1);
		const tm = timingFor(t.line), { dwell: DWELL, stand: STAND, brake: BRAKE } = stopTiming(tm);
		const half = rushHalf(), period = half ? "rush" : "day", dayZone = period === "day" ? tm.dayZone ?? 0 : 0;
		const waitAt = (st, when) => when && tm.waits?.[`${st.id}:${t.direction}:${when}`];
		const zoneAt = (st) => (t.express ? null : waitAt(st, half) || waitAt(st, period) || null) ?? (tm.stops?.[st.id] ?? tm.zone) + dayZone;
		const more = (st) => zoneAt(st) - tm.zone, stand = (st) => Math.max(5, STAND + more(st));
		const paced = (from, to) => {
			const D = tm.runs?.[`${from.id}:${to.id}`];
			if (D != null) return Math.max(10, D + 15 + BRAKE);
			const R = segmentSeconds(from, to, t.line);
			return Math.max(.5 * R, tm.pace * (R + 30) - STAND);
		};
		const run = (from, to, k0 = 0, k1 = 1, dur = paced(from, to)) => {
			const a = k0 === 0 && stops(from), b = k1 === 1 && stops(to);
			phases.push({
				from,
				to,
				k0,
				k1,
				dur: dur * (a && b ? 1 : a || b ? .9 : .8),
				ease: a && b ? "both" : a ? "in" : b ? "out" : "none"
			});
		};
		const dwell = (at, i, dur = STAND) => {
			const nx = ahead[i + 1];
			phases.push(nx ? {
				from: at,
				to: nx,
				k0: 0,
				k1: 0,
				dur
			} : {
				from: previous && i === 0 ? previous : ahead[i - 1] || at,
				to: at,
				k0: 1,
				k1: 1,
				dur
			});
		};
		const brakes = previous && BRAKE > 0 && (status === "진입" || status === "도착");
		if (status === "진입" && previous) run(previous, s, .75, brakes ? .85 : 1, tm.approach);
		if (status === "전역출발" && previous) run(previous, s);
		if (brakes) phases.push({
			from: previous,
			to: s,
			k0: .85,
			k1: 1,
			dur: BRAKE,
			ease: "out"
		});
		const wait = t.departsAt ? (kstMs(t.departsAt) - kstMs(t.receivedAt)) / 1e3 : 0;
		if (status !== "출발" && (stops(s) || status === "도착")) dwell(s, 0, Math.max((brakes ? STAND : DWELL) + more(s), wait || 0));
		for (let i = 0; i < ahead.length - 1; i++) {
			run(ahead[i], ahead[i + 1]);
			if (i + 1 < ahead.length - 1 && stops(ahead[i + 1])) dwell(ahead[i + 1], i + 1, stand(ahead[i + 1]));
		}
		const last = ahead[ahead.length - 1], before = ahead.length > 1 ? ahead[ahead.length - 2] : previous;
		phases.push(before ? {
			from: before,
			to: last,
			k0: 1,
			k1: 1,
			dur: Infinity
		} : {
			from: last,
			to: last,
			k0: 0,
			k1: 0,
			dur: Infinity
		});
		const seq = previous ? [previous, ...r.ahead] : [...r.ahead], cum = [0];
		for (let i = 1; i < seq.length; i++) cum.push(cum[i - 1] + geom(t.line, seq[i - 1].id, seq[i].id).total);
		let [cars, carMetres] = CONSIST[t.line] || [8, 20];
		if (t.line === "2호선") {
			const where = `${t.station} ${t.destination}`;
			if (/신설동|용두|신답|용답|성수지선/.test(where)) cars = 4;
			else if (/까치산|신정네거리|양천구청|도림천|신도림지선/.test(where)) cars = 6;
		}
		return {
			t,
			id: `${t.line}:${t.trainNo}`,
			phases,
			seq,
			cum,
			cars,
			carMetres,
			lead: status === "출발" ? 15 : 0
		};
	}
	let plans = [];
	const GLIDE_MAX_M = 1e3, HOLD_MAX_M = 3e3, CREEP_MPS = 4;
	function spotOf(o) {
		const d = trainPose(o).dist;
		let i = 0;
		while (i < o.seq.length - 2 && o.cum[i + 1] < d) i++;
		const len = o.cum[i + 1] - o.cum[i];
		return {
			a: o.seq[i].id,
			b: o.seq[i + 1].id,
			f: (d - o.cum[i]) / (len || 1),
			len,
			v0: o.glide ? catchupAt(o.glide.c, (clock() - o.glide.at) / 1e3).v : 0
		};
	}
	const KEEP_WAIT_S = 30;
	function secondsUntil(p, { a, b, f }) {
		let at = -(age(p.t.receivedAt) + p.lead);
		for (const x of p.phases) {
			if (x.from.id === a && x.to.id === b && x.k1 > x.k0 && f <= x.k1 + 1e-9) return at + x.dur * Math.max(0, f - x.k0) / (x.k1 - x.k0);
			at += x.dur;
		}
		return Infinity;
	}
	function keep() {
		return new Map(plans.filter((p) => p.seq.length > 1 && near(p, trainPose(p).dist)).map((p) => [p.id, spotOf(p)]));
	}
	function rebuild(kept) {
		const next = getTrains().map(planTrain).filter(Boolean);
		if (kept) carry(next, (p) => kept.get(p.id), true);
		plans = next;
	}
	function replacePlans(next) {
		const old = new Map(plans.map((p) => [p.id, p]));
		carry(next, (p) => {
			const o = old.get(p.id);
			return o && o.seq.length > 1 ? spotOf(o) : void 0;
		}, false);
		plans = next;
	}
	function carry(next, spot, switched) {
		for (const p of next) {
			const s0 = spot(p);
			if (!s0) continue;
			const { a, b, f, len, v0 } = s0;
			let from;
			const j = p.seq.findIndex((s, k) => s.id === a && p.seq[k + 1]?.id === b);
			if (j >= 0) from = p.cum[j] + (p.cum[j + 1] - p.cum[j]) * f;
			else {
				const k = p.seq.findIndex((s) => s.id === b);
				if (k < 0) continue;
				from = Math.max(0, p.cum[k] - (1 - f) * len);
			}
			const to = (switched ? rawPose : trainPose)(p).dist, m = mercStop(p.t.line, p.seq[0]).meterInMercatorCoordinateUnits();
			if (switched && (Math.abs(from - to) / m <= 1 || from > to && secondsUntil(p, s0) > KEEP_WAIT_S)) continue;
			if (from > to) {
				if ((from - to) / m < HOLD_MAX_M) {
					const k = p.cum.findIndex((c) => c >= from - 1e-9), next = k >= 0 ? p.cum[k] : from;
					p.hold = next;
					if (next > from) p.creep = {
						from,
						at: clock(),
						ms: Math.max(2e3, (next - from) / m / CREEP_MPS * 1e3),
						linear: true
					};
				}
			} else if ((to - from) / m > 1 && (to - from) / m < GLIDE_MAX_M) p.glide = {
				c: catchup((to - from) / m, v0),
				at: clock()
			};
		}
	}
	function destinationLeg(t) {
		const s = stationByLine.get(`${t.line}:${key(t.station)}`), dest = stationByLine.get(`${t.line}:${key(t.destination)}`);
		if (!s || !dest) return {
			atDestination: false,
			lastLegSeconds: null
		};
		if (s.id === dest.id) return {
			atDestination: true,
			lastLegSeconds: null
		};
		if (route(t, s).ahead[1]?.id !== dest.id) return {
			atDestination: false,
			lastLegSeconds: null
		};
		return {
			atDestination: false,
			lastLegSeconds: edgeTimes[`${t.line}:${Math.min(s.id, dest.id)}:${Math.max(s.id, dest.id)}`] ?? null
		};
	}
	const dayTiming = (line) => ({
		...liveTiming.default,
		...liveTiming.lines[line]
	});
	function alightNews({ t }) {
		const s = stationByLine.get(`${t.line}:${key(t.station)}`);
		return s ? {
			station: s.id,
			status: normStatus(t.status),
			atMs: kstMs(t.receivedAt),
			express: !!t.express,
			standS: Math.max(15, dayTiming(t.line).zone - 10),
			departsAtMs: t.departsAt ? kstMs(t.departsAt) : null
		} : null;
	}
	function hopSeconds(line, a, b) {
		const run = edgeTimes[`${line}:${Math.min(a, b)}:${Math.max(a, b)}`];
		return run ? Math.round(dayTiming(line).pace * (run + 30)) : null;
	}
	return {
		planTrain,
		replacePlans,
		keep,
		rebuild,
		age,
		now,
		clock,
		destinationLeg,
		timingFor,
		alightNews,
		hopSeconds,
		get plans() {
			return plans;
		},
		get frameClock() {
			return frameClock;
		},
		clear() {
			plans = [];
		},
		setFrame(ts) {
			frameClock = ts;
			frameEpoch = Date.now() - (performance.now() - ts);
		}
	};
}
export { createTrainPlanner, stopTiming };
