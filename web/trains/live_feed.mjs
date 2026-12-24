import { lineName, locale, tr, withLang } from "../i18n/index.mjs";
import { key } from "../lib/routing.mjs";
import { serverUrl } from "../lib/server_url.mjs";
var LONG_LAST_LEG_SECONDS = 1200;
var KEEP_ARRIVED = /* @__PURE__ */ new Set(["3호선:구파발"]);
var SLOW_ARRIVED = /* @__PURE__ */ new Set([
	"2호선:성수",
	"1호선:구로",
	"1호선:동묘앞"
]);
var KEEP_DEPARTED = /* @__PURE__ */ new Set(["4호선:사당"]);
var LONG_LAST_LEG = /* @__PURE__ */ new Set(["7호선:천왕", "7호선:강남구청"]);
var normStatus = (t) => String(t.status || "").replace(/\s/g, "");
function staleLimit(t, leg) {
	if (t.departsAt) return 600;
	const status = normStatus(t), place = `${t.line}:${t.station}`;
	if (leg.atDestination) {
		if (KEEP_ARRIVED.has(place)) return 600;
		if (status === "도착") return SLOW_ARRIVED.has(place) ? 180 : 0;
		if (status === "진입" || status === "출발" && !KEEP_DEPARTED.has(place)) return 360;
		return 600;
	}
	if (leg.lastLegSeconds == null) return 600;
	if (status === "출발") return LONG_LAST_LEG.has(place) ? LONG_LAST_LEG_SECONDS : Math.min(600, leg.lastLegSeconds + 240);
	if (status === "도착" || status === "진입") return Math.min(600, leg.lastLegSeconds + 360);
	return 600;
}
var ARRIVAL_MEMORY_SECONDS = 1800;
var AFTER_ARRIVAL = /* @__PURE__ */ new Set([
	"도착",
	"출발",
	"운행중"
]);
function createArrivalMemory(age) {
	const arrived = /* @__PURE__ */ new Map();
	function finished(t, leg) {
		const id = `${t.line}:${t.trainNo}`, status = normStatus(t), last = arrived.get(id);
		if (leg.atDestination && status === "도착" && t.receivedAt && staleLimit(t, leg) === 0) {
			if (!last || last.station !== t.station || last.destination !== t.destination || t.receivedAt > last.receivedAt) arrived.set(id, {
				station: t.station,
				destination: t.destination,
				receivedAt: t.receivedAt
			});
			return true;
		}
		if (!last) return false;
		if (last.station !== t.station || last.destination !== t.destination) {
			arrived.delete(id);
			return false;
		}
		return AFTER_ARRIVAL.has(status) && !!t.receivedAt && t.receivedAt >= last.receivedAt;
	}
	function forgetOld() {
		for (const [id, last] of arrived) if (age(last.receivedAt) > 1800) arrived.delete(id);
	}
	return {
		finished,
		forgetOld
	};
}
var RING_LINE = "2호선";
var RING_SWAP = "성수";
var RING_ENDED = /* @__PURE__ */ new Set([
	"도착",
	"진입",
	"운행중"
]);
var RING_LEAVING = /* @__PURE__ */ new Set(["출발", "운행중"]);
var stampSeconds = (v) => {
	const m = String(v || "").match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
	return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1e3 : NaN;
};
var atSwap = (name) => key(name) === RING_SWAP && !/지선/.test(name);
function ringRenames(list) {
	const here = list.filter((t) => t.line === RING_LINE && atSwap(t.station) && !Number.isNaN(stampSeconds(t.receivedAt))).sort((a, b) => stampSeconds(a.receivedAt) - stampSeconds(b.receivedAt));
	const ended = (t) => RING_ENDED.has(normStatus(t)) && atSwap(t.destination);
	const renames = /* @__PURE__ */ new Map(), taken = /* @__PURE__ */ new Set();
	for (const next of [...here.filter((t) => normStatus(t) === "출발"), ...here.filter((t) => normStatus(t) !== "출발")]) {
		if (taken.has(next) || !RING_LEAVING.has(normStatus(next))) continue;
		const at = stampSeconds(next.receivedAt);
		const old = here.findLast((t) => !taken.has(t) && t !== next && t.trainNo !== next.trainNo && t.direction === next.direction && ended(t) && stampSeconds(t.receivedAt) < at && at - stampSeconds(t.receivedAt) <= 300);
		if (old) {
			taken.add(old);
			taken.add(next);
			renames.set(`${old.line}:${old.trainNo}`, `${next.line}:${next.trainNo}`);
		}
	}
	return renames;
}
function createRingRenames() {
	let links = /* @__PURE__ */ new Map();
	function apply(list) {
		const byId = new Map(list.map((t) => [`${t.line}:${t.trainNo}`, t])), next = /* @__PURE__ */ new Map();
		for (const [from, link] of links) if (byId.get(from)?.receivedAt === link.receivedAt && byId.has(link.to)) next.set(from, { ...link });
		const fresh = ringRenames(list);
		for (const link of next.values()) {
			const to = fresh.get(link.to);
			if (to) link.to = to;
		}
		for (const [from, to] of fresh) if (!next.has(from)) next.set(from, {
			to,
			receivedAt: byId.get(from).receivedAt
		});
		links = next;
		return links.size ? list.filter((t) => !links.has(`${t.line}:${t.trainNo}`)) : [...list];
	}
	return {
		apply,
		renamed: (id) => links.get(id)?.to ?? null,
		clear() {
			links = /* @__PURE__ */ new Map();
		}
	};
}
function createLiveFeed({ map, stations, liveState, getSelected, getSheetTrain, hasPlans, age, destinationLeg, updateLiveNotice, onTrains, onClear, journeyLines = () => null, onState }) {
	let trains = [], request = 0, on = false, failures = 0, key = "", at = 0, fetchedAt = null, freshAt = 0;
	const rings = createRingRenames();
	const arrivals = createArrivalMemory(age);
	function liveLines() {
		const journey = journeyLines();
		if (journey) {
			on = true;
			return journey;
		}
		on = map.getZoom() >= 13 || on && map.getZoom() >= 12.5;
		if (!on) return [];
		const selected = getSelected();
		if (selected !== "all") return [selected];
		const b = map.getBounds(), n = {};
		for (const s of stations) if (b.contains([s.lon, s.lat])) for (const x of s.lines) n[x.name] = (n[x.name] || 0) + 1;
		const c = map.getCenter();
		const w = Math.max((b.getEast() - b.getWest()) * .75, .019), h = Math.max((b.getNorth() - b.getSouth()) * .75, .0135);
		for (const s of stations) if (Math.abs(s.lon - c.lng) < w && Math.abs(s.lat - c.lat) < h) for (const x of s.lines) n[x.name] ??= .5;
		return Object.keys(n).sort((x, y) => n[y] - n[x]).slice(0, 24);
	}
	async function refresh(force = false) {
		const lines = liveLines();
		if (!lines.length) {
			request++;
			key = "";
			if (hasPlans()) {
				trains = [];
				onClear();
			}
			liveState.parentElement.dataset.state = "idle";
			liveState.textContent = !on ? tr("줌 13 이상에서 실시간 열차를 표시합니다") : tr("이 화면에는 운행 노선이 없습니다");
			onState?.();
			return;
		}
		const sheetTrain = getSheetTrain(), focus = sheetTrain ? sheetTrain.split(":")[0] : "";
		const k = lines.join(",") + (focus ? "|" + focus : "");
		if (!force && k === key && Date.now() - at < 3e4) return;
		const mine = ++request;
		key = k;
		at = Date.now();
		if (!hasPlans()) liveState.parentElement.dataset.state = "loading";
		liveState.textContent = tr("{lines} 열차 위치 확인 중", { lines: lines.map(lineName).join(" · ") });
		onState?.();
		try {
			const r = await fetch(serverUrl(`./api/live?lines=${encodeURIComponent(lines.join(","))}${focus ? `&focus=${encodeURIComponent(focus)}` : ""}`), withLang({ cache: "no-store" })), d = await r.json();
			if (mine !== request) return;
			if (!r.ok || !d.ok) throw Error(d.error || r.status);
			const all = d.trains || [];
			arrivals.forgetOld();
			trains = all.filter((t) => {
				const leg = destinationLeg(t);
				return !arrivals.finished(t, leg) && age(t.receivedAt) <= staleLimit(t, leg);
			});
			trains = rings.apply(trains);
			const stale = all.length - trains.length;
			if (d.mode === "all" || !d.warnings?.length) freshAt = Date.parse(d.fetchedAt) || 0;
			fetchedAt = d.fetchedAt;
			failures = 0;
			updateLiveNotice(d.quotaExhausted ? tr("오늘 실시간 조회 한도를 다 썼어요. 내일 첫차 무렵부터 다시 보여요.") : d.warnings && d.warnings.length ? tr("실시간 정보 일부가 지연되고 있어요. 이전 자료로 표시 중이에요.") : null);
			const placed = onTrains(trains), unplaced = trains.length - placed, shown = d.lines || lines;
			liveState.parentElement.dataset.state = "ok";
			liveState.textContent = `${tr("추정 위치 {n}대", { n: placed })}${unplaced ? ` ${tr("(역 미확인 {n})", { n: unplaced })}` : ""}${stale ? ` ${tr("(오래된 기록 {n} 제외)", { n: stale })}` : ""} · ${shown.map(lineName).join(" · ")} · ${new Date(d.fetchedAt).toLocaleTimeString(locale(), {
				hour: "2-digit",
				minute: "2-digit",
				timeZone: "Asia/Seoul"
			})}`;
			onState?.();
			map.triggerRepaint();
		} catch {
			if (mine === request) {
				key = "";
				failures++;
				liveState.parentElement.dataset.state = "error";
				liveState.textContent = tr("실시간 위치 연결 실패 · 잠시 후 재시도");
				onState?.();
				if (failures >= 2 || !hasPlans()) updateLiveNotice(tr("실시간 열차 정보에 연결하지 못했어요. 20초마다 다시 시도해요."));
			}
		}
	}
	function reset() {
		request++;
		trains = [];
		key = "";
		rings.clear();
	}
	function start() {
		setInterval(() => {
			if (!document.hidden && (getSheetTrain() || Date.now() - at >= 19e3)) refresh(true);
		}, 1e4);
		document.addEventListener("visibilitychange", () => {
			if (!document.hidden) refresh(true);
		});
		let moveTimer = 0;
		map.on("moveend", () => {
			clearTimeout(moveTimer);
			moveTimer = setTimeout(() => refresh(), 600);
		});
	}
	return {
		refresh,
		reset,
		start,
		get trains() {
			return trains;
		},
		renamed: rings.renamed,
		get on() {
			return on;
		},
		get fetchedAt() {
			return fetchedAt;
		},
		get freshAt() {
			return freshAt;
		}
	};
}
export { ARRIVAL_MEMORY_SECONDS, LONG_LAST_LEG_SECONDS, createArrivalMemory, createLiveFeed, createRingRenames, ringRenames, staleLimit };
