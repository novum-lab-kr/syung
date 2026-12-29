import { lang, lineName, liveText, stationName, tr, withLang } from "../i18n/index.mjs";
import { courseView } from "./course.mjs";
import { endName, findEvents, findStations, inkOn, mergeHits, sameSpot, sharedFromName, swappedEnds } from "./place-search.mjs";
import { busLabel, noteSpot, onPlaceNames, placeLabel, spotLabel, walkLabel } from "./place-name.mjs";
import { appMapMode, serverUrl } from "./server_url.mjs";
import { loadPlaceNames } from "./place-book.mjs";
import { createTimeWheel } from "./time-wheel.mjs";
import { turnList } from "./walk_turns.mjs";
import { freshWalk, spliceWalk, walkEnd, walkQuery } from "./ride-along.mjs";
import { arrivalMs } from "../map/crowd.mjs";
import { reversePlace } from "../ui/map_press.mjs";
// web/lib/journey-ui.mts
var TAG_TEXT = {
	"가장 빠른 길": () => tr("가장 빠른 길"),
	"환승 적은 길": () => tr("환승 적은 길"),
	"덜 걷는 길": () => tr("덜 걷는 길"),
	"걸어가기": () => tr("걸어가기"),
	"저장한 경로": () => tr("저장한 경로")
};
var SLOWER_TAG = /^가장 빠른 길보다 (\d+)분 더$/;
var tagText = (tag) => {
	const slower = SLOWER_TAG.exec(tag);
	return slower ? tr("가장 빠른 길보다 {n}분 더", { n: Number(slower[1]) }) : TAG_TEXT[tag]?.() ?? tag;
};
var planTags = (plan) => Array.isArray(plan.tags) ? plan.tags.filter((name) => typeof name === "string" && name !== "") : plan.tag ? [plan.tag] : [];
function arrivalStation(plan) {
	const ride = plan.legs.filter((leg) => leg.type === "ride" || leg.type === "bus").at(-1);
	const id = ride?.type === "ride" ? ride.stations?.at(-1) : void 0;
	return ride && Number.isInteger(id) ? {
		id,
		name: ride.to ?? ""
	} : null;
}
var TICKET_DRAFT_KEY = "syung-ticket-draft";
function forgetDraftHere() {
	try {
		const saved = JSON.parse(sessionStorage.getItem("syung-ticket-draft") ?? "null");
		if (!saved?.draft) return;
		const picked = saved.search?.picked;
		if (saved.draft.fromHere) {
			saved.draft.from = null;
			saved.draft.fromHere = false;
		}
		if (picked?.to?.live) {
			picked.to = null;
			saved.draft.to = null;
		}
		sessionStorage.setItem(TICKET_DRAFT_KEY, JSON.stringify(saved));
	} catch {}
}
var HERE_NAME = tr("내 위치");
var HERE_WAIT = tr("내 위치를 찾고 있어요");
var HERE_FAIL = tr("내 위치를 받지 못했어요. 출발할 곳을 검색해 주세요.");
var PICK_ZOOM = 16;
var SEEK_LIMIT_MS = 1e4;
var PICK_PAD = 200;
var STATION_SHEET = .62;
var esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	"\"": "&quot;"
})[c]);
var min = (s) => Math.max(1, Math.round(s / 60));
var hm = (t) => {
	const [h, m] = String(t).split(":").map(Number);
	return h * 60 + m;
};
var legSecs = (l) => l.type === "walk" ? l.seconds : Math.max(60, (hm(l.arrives) - hm(l.departs) + 1440) % 1440 * 60);
var legColorOf = (l, colors) => l.type === "bus" ? l.color : colors[l.line] || "#888";
var trainSpot = (text) => {
	const [, station, status] = /^(.+?) ((?:전전역 |전역 )?(?:진입|도착|출발)|운행 중)$/.exec(text) ?? [];
	return lang() === "ko" || !station || !status ? stationName(text) : `${stationName(station)} (${liveText(status)})`;
};
var legName = (l) => l.type === "bus" ? busLabel(l.route) : lineName(l.line);
var legShort = (l) => {
	if (l.type === "bus") return busLabel(l.route);
	const short = l.line.replace(/호선$/, "").replace(/선$/, "");
	return /^\d+$/.test(short) || lineName(l.line) === l.line ? short : lineName(l.line);
};
var BUS = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" fill=\"currentColor\"><path d=\"M5 3h14a2 2 0 0 1 2 2v11a2 2 0 0 1-1 1.7V20a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1H7v1a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2.3A2 2 0 0 1 3 16V5a2 2 0 0 1 2-2zm0 3v5h14V6zm2 8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm10 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z\"/></svg>";
var textW = (t) => [...String(t)].reduce((w, ch) => w + (/[가-힣]/.test(ch) ? 11.5 : 7), 0);
var rideMinutes = (leg) => leg.departs && leg.arrives ? Math.max(1, (hm(leg.arrives) - hm(leg.departs) + 1440) % 1440) : null;
function walkText(prev, next, exit, label) {
	const door = exit ? tr("{n}번 출구", { n: exit }) : "";
	const out = prev?.type === "ride" && door ? tr("{exit}로 나와 ", { exit: door }) : "";
	if (!next) return `${out}${tr("목적지까지 걸어서")}`;
	if (next.type === "walk") return `${out}${label ? tr("{label} 걸어서", { label: walkLabel(label, prev) }) : tr("걸어서 이동")}`;
	if (next.type === "bus") return `${out}${tr("{stop} 정류장까지 걸어서", { stop: placeLabel(next.from ?? "") })}`;
	return prev?.type !== "ride" && door ? tr("{station}역 {exit}까지 걸어서", {
		station: stationName(next.from ?? ""),
		exit: door
	}) : tr("{station}역까지 걸어서", { station: stationName(next.from ?? "") });
}
var sideStop = (stop) => stop.walkMinutes ? tr("{n}분", { n: stop.walkMinutes }) : `${stop.metres}m`;
function routeSteps(legs, ends, colors, times = null) {
	const rows = [{
		kind: "place",
		at: "start",
		name: spotLabel(ends.from, ends.fromAt),
		time: times?.start ?? null
	}];
	legs.forEach((leg, at) => {
		if (leg.type === "walk") {
			const minutes = min(leg.seconds ?? 0), turns = times ? turnList(leg) : [];
			rows.push({
				kind: "walk",
				text: walkText(legs[at - 1], legs[at + 1], leg.exit ?? "", leg.label),
				detail: `${tr("{n}분", { n: minutes })}${leg.metres ? ` · ${Math.round(leg.metres / 10) * 10}m` : ""}`,
				...turns.length ? { turns } : {}
			});
			return;
		}
		const bus = leg.type === "bus", place = (name) => bus ? placeLabel(name ?? "") : tr("{station}역", { station: stationName(name ?? "") });
		const color = bus ? leg.color ?? "#888" : colors[leg.line ?? ""] || "#888", ink = inkOn(color);
		const others = bus ? leg.alternatives ?? [] : [];
		const chips = bus ? [{
			route: leg.route ?? "",
			color,
			ink,
			side: null,
			detail: null
		}, ...others.map((other) => ({
			route: other.route,
			color: other.color,
			ink: inkOn(other.color),
			side: other.boardAt ? tr("옆 {far}", { far: sideStop(other.boardAt) }) : null,
			detail: other.boardAt ? `${placeLabel(other.boardAt.name)}${other.boardAt.ars ? ` ${other.boardAt.ars}` : ""} · ${tr("걸어서 {far}", { far: sideStop(other.boardAt) })}${other.boardAt.exit ? ` · ${tr("{n}번 출구 쪽", { n: other.boardAt.exit })}` : ""}` : null
		}))] : [];
		const minutes = rideMinutes(leg), waits = times && (leg.wait ?? 0) > 60 ? tr("{n}분 기다림", { n: min(leg.wait ?? 0) }) : null;
		const info = [
			leg.stops ? bus ? tr("{n}개 정류장", { n: leg.stops }) : tr("{n}개 역", { n: leg.stops }) : null,
			minutes ? tr("{n}분", { n: minutes }) : null,
			waits
		].filter(Boolean).join(" · ");
		const toward = bus ? leg.toward ? tr("{place} 방면", { place: placeLabel(leg.toward) }) : null : leg.destination ? tr("{place} 방면", { place: stationName(leg.destination) }) : leg.direction ? liveText(leg.direction) : null;
		rows.push({
			kind: "board",
			name: tr("{place} 승차", { place: place(leg.from) }),
			color,
			time: times ? leg.departs ?? null : null
		}, {
			kind: "ride",
			color,
			ink,
			bus,
			chip: bus ? busLabel(leg.route ?? "") : lineName(leg.line ?? ""),
			toward,
			chips,
			info,
			live: times && !bus && leg.realtime ? tr("실시간 · 지금 {place}", { place: trainSpot(leg.trainNow ?? "") }) : null
		}, {
			kind: "alight",
			name: tr("{place} 하차", { place: place(leg.to) }),
			color,
			time: times ? leg.arrives ?? null : null,
			chips: others.flatMap((other) => other.alightAt ? [{
				route: other.route,
				color: other.color,
				ink: inkOn(other.color),
				where: placeLabel(other.alightAt.name)
			}] : [])
		});
	});
	rows.push({
		kind: "place",
		at: "end",
		name: spotLabel(ends.to, ends.toAt),
		time: times?.end ?? null
	});
	return rows;
}
function trackParts(p, colors, width = 330) {
	const segs = [];
	for (const l of p.legs) {
		if (l.type !== "walk" && l.wait > 30) segs.push({
			k: "wait",
			s: l.wait
		});
		segs.push({
			k: l.type === "walk" ? "walk" : "ride",
			s: legSecs(l),
			l
		});
	}
	const total = segs.reduce((a, g) => a + g.s, 0) || 1;
	return segs.map((seg) => {
		if (seg.k !== "ride") return {
			k: seg.k,
			flex: seg.s
		};
		const px = seg.s / total * width, color = legColorOf(seg.l, colors), full = legName(seg.l), bus = seg.l.type === "bus";
		return {
			k: "ride",
			flex: seg.s,
			need: textW(legShort(seg.l)) + 12,
			color,
			ink: inkOn(color),
			bus,
			icon: bus && px >= textW(full) + 34,
			label: px >= textW(full) + 14 ? full : legShort(seg.l)
		};
	});
}
function routeTrack(p, colors, width = 330) {
	return `<div class="jtrack" aria-hidden="true">${trackParts(p, colors, width).map((seg) => seg.k !== "ride" ? `<i class="jseg ${seg.k}" style="flex:${seg.flex} 1 0"></i>` : `<i class="jseg ride${seg.bus ? " bus" : ""}" style="flex:${seg.flex} 1 0;min-width:${seg.need}px;--c:${seg.color};--t:${seg.ink}">${seg.icon ? BUS : ""}${esc(seg.label)}</i>`).join("")}</div>`;
}
function soonestWhen(now = /* @__PURE__ */ new Date()) {
	const at = new Date(now);
	at.setSeconds(0, 0);
	at.setMinutes(Math.floor(at.getMinutes() / 5) * 5 + 5);
	return at;
}
function keepPickable(at, now = /* @__PURE__ */ new Date()) {
	const latest = new Date(now);
	latest.setHours(23, 55, 0, 0);
	return new Date(Math.max(+soonestWhen(now), Math.min(+latest, +at)));
}
function wheelDate(time, now = /* @__PURE__ */ new Date()) {
	const [hours = 0, minutes = 0] = time.split(":").map(Number), at = new Date(now);
	at.setHours(hours, minutes, 0, 0);
	return at;
}
var TICKET_NO_START = tr("내 위치를 찾지 못했어요. 위에서 출발을 다시 골라 주세요.");
var TICKET_NO_END = tr("내 위치를 찾지 못했어요. 위에서 도착을 다시 골라 주세요.");
function initJourney({ openSheetView, closeSheet, map, colors, myLocation, locate, button, findButton, showRoute, clearRoute, drawJourney, clearJourney, stations, showStation, setPlaceMarker, pickOnMap, ticketDesk, rideStart, shownPlan, events, crowd, history }) {
	const picked = {
		from: null,
		to: null
	};
	const names = {
		from: HERE_NAME,
		to: ""
	};
	let last = null;
	let inSheet = false;
	let riding = false;
	let goSeq = 0;
	let trail = null, routeBack = null, originStation = null;
	const endJourney = () => {
		last = null;
		clearRoute?.();
		trail = null;
		view = freshView();
	};
	let body = null, mounted = 0, mountSeq = 0;
	const hereKnown = () => !!myLocation();
	const emptySearch = (fixed = null) => ({
		title: fixed?.which === "from" ? tr("어디로 갈까요?") : fixed ? tr("어디서 출발할까요?") : tr("어디로 갈까요?"),
		query: "",
		hits: [],
		pending: false,
		failed: false,
		fixed,
		here: fixed?.which === "to" && (hereKnown() || !!locate)
	});
	const findSearch = () => ({
		...emptySearch(),
		find: true
	});
	const freshView = () => ({
		stage: "search",
		search: emptySearch(),
		picked: null,
		done: false,
		summary: null,
		whenText: tr("지금 출발"),
		whenAt: false,
		whenOpen: false,
		status: {
			text: "",
			sr: false
		},
		result: { kind: "none" }
	});
	let view = freshView();
	let picks = null, chosenTicket = null;
	const paint = () => {
		if (body) {
			noteEnds();
			if (!view.search.fixed && !view.search.find) {
				view.search.tickets = picks?.list ?? [];
				view.search.history = history?.list() ?? [];
			}
			view.canBack = canGoBack();
			view.mapPick = !!pickOnMap;
			view.pickedOnly = pointShown() ? point.only : null;
			view.pickedCrowd = view.picked && crowd ? crowd.nowAt(view.picked.lat, view.picked.lng) : null;
			drawJourney(body, view, actions);
		}
	};
	const focusSearch = () => document.getElementById("placeInput")?.focus({ preventScroll: true });
	const pad = (n) => String(n).padStart(2, "0");
	let when = { k: "now" }, draft = null, wheel = null, wheelBox = null, wheelTimer = 0;
	const local = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
	const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
	const isTomorrow = (d) => d.toDateString() !== (/* @__PURE__ */ new Date()).toDateString();
	function whenValue() {
		return when.k === "at" ? local(when.d) : "";
	}
	function whenLabel() {
		return when.k === "at" ? isTomorrow(when.d) ? tr("내일 {time} 출발", { time: hhmm(when.d) }) : tr("오늘 {time} 출발", { time: hhmm(when.d) }) : tr("지금 출발");
	}
	function whenSet(chosen) {
		when = chosen;
		view.whenText = whenLabel();
		view.whenAt = chosen.k === "at";
		paint();
	}
	function wheelMoved(time) {
		draft = wheelDate(time);
		clearTimeout(wheelTimer);
		wheelTimer = setTimeout(() => {
			const kept = keepPickable(draft);
			if (+kept !== +draft) {
				draft = kept;
				wheel?.roll(hhmm(kept));
			}
		}, 180);
	}
	function whenOpen(on) {
		view.whenOpen = on;
		clearTimeout(wheelTimer);
		if (!on) {
			paint();
			return;
		}
		draft = keepPickable(when.k === "at" ? new Date(when.d) : soonestWhen());
		paint();
		const box = document.getElementById("jWhenWheel");
		if (box && box !== wheelBox) {
			wheelBox = box;
			wheel = createTimeWheel(box, wheelMoved);
		}
		wheel?.show(hhmm(draft));
		requestAnimationFrame(() => document.getElementById("jWhenPanel")?.scrollIntoView({
			block: "nearest",
			behavior: "smooth"
		}));
	}
	let seekTimer = 0, seekSeq = 0;
	let eventsAskedIn = null;
	function typed(text) {
		const search = view.search, query = text.trim(), mine = ++seekSeq, stationHits = findStations(stations, query, colors);
		const merged = () => {
			const spot = myLocation();
			return mergeHits(stationHits, search.places ?? [], {
				query,
				here: spot ? {
					lat: spot[1],
					lng: spot[0]
				} : null,
				eventHits: findEvents(events?.list() ?? [], query)
			});
		};
		if (events && !events.list() && query.length >= 2 && eventsAskedIn !== search) {
			eventsAskedIn = search;
			events.load().then(() => {
				if (view.search === search && search.query === text) {
					search.hits = merged();
					paint();
				}
			}, () => {});
		}
		clearTimeout(seekTimer);
		const asked = search.asked ?? "";
		if (query.length < 2 || !(query.startsWith(asked) || asked.startsWith(query))) search.places = [];
		search.query = text;
		search.hits = merged();
		search.failed = false;
		search.pending = query.length >= 2;
		search.cut = false;
		view.notice = "";
		paint();
		if (query.length < 2) return;
		seekTimer = setTimeout(async () => {
			const centre = map.getCenter(), limit = new AbortController(), timer = setTimeout(() => limit.abort(), SEEK_LIMIT_MS);
			const show = (places, isFailed) => {
				search.places = places;
				search.asked = query;
				search.hits = merged();
				search.failed = isFailed;
				search.pending = false;
				paint();
			};
			try {
				const answer = await (await fetch(serverUrl(`./api/place?q=${encodeURIComponent(query)}&near=${centre.lat.toFixed(5)},${centre.lng.toFixed(5)}`), withLang({ signal: limit.signal }))).json();
				if (mine === seekSeq) show(answer.ok ? answer.places : [], !answer.ok);
			} catch {
				if (mine === seekSeq) show([], true);
			} finally {
				clearTimeout(timer);
			}
		}, 300);
	}
	const stopSeeking = () => {
		clearTimeout(seekTimer);
		seekSeq++;
	};
	const cutSeek = () => {
		if (view.search.pending) view.search.cut = true;
		stopSeeking();
		view.search.pending = false;
	};
	const endOf = (hit) => ({
		name: endName(hit),
		lat: hit.lat,
		lng: hit.lng,
		...hit.kind ? { kind: hit.kind } : {}
	});
	const stationOf = (hit) => stations.find((one) => one.name === hit.name && one.lat === hit.lat);
	function placePicked(hit) {
		if (hit.event && events && !view.search.fixed) {
			document.activeElement?.blur?.();
			events.open(hit);
			return;
		}
		cutSeek();
		view.notice = "";
		history?.add(hit);
		const fixed = view.search.fixed;
		if (fixed) {
			fillOther(fixed.which, endOf(hit));
			return;
		}
		document.activeElement?.blur?.();
		const station = view.search.find ? stationOf(hit) : void 0;
		if (station) {
			showStation(station);
			flyToPick(hit, map.getContainer().clientHeight * STATION_SHEET);
			return;
		}
		view.picked = hit;
		view.stage = "picked";
		paint();
		setPlaceMarker([hit.lng, hit.lat]);
		flyToPick(hit, PICK_PAD);
	}
	function flyToPick(hit, bottom) {
		map.flyTo({
			center: [hit.lng, hit.lat],
			zoom: Math.max(map.getZoom(), PICK_ZOOM),
			padding: {
				top: 0,
				bottom,
				left: 0,
				right: 0
			},
			duration: 900
		});
	}
	function fillEnd(which, end) {
		picked[which] = end;
		names[which] = end.name;
	}
	function fillOther(fixed, end) {
		const kept = fixed === "from" ? fromOf() : picked.to;
		if (kept && sameSpot(kept, end)) {
			view.notice = tr("출발과 도착이 같아요");
			paint();
			return;
		}
		fillEnd(fixed === "from" ? "to" : "from", end);
		go();
	}
	const useHere = () => {
		picked.from = null;
		names.from = HERE_NAME;
	};
	function chooseEnd(which, end) {
		dispatchEvent(new CustomEvent("syung:place_end", { detail: which }));
		if (view.picked) trail = {
			hit: view.picked,
			search: view.search,
			point: pointShown() ? point : null
		};
		fillEnd(which, end);
		if (which === "to" && hereKnown()) {
			useHere();
			go();
			return;
		}
		if (which === "from") {
			picked.to = null;
			names.to = "";
		} else {
			picked.from = null;
			names.from = "";
		}
		searchFor(which, end.name);
	}
	function searchFor(which, name) {
		stopSeeking();
		whenOpen(false);
		view.search = emptySearch({
			which,
			name
		});
		view.picked = null;
		view.stage = "search";
		view.done = false;
		paint();
		focusSearch();
	}
	function changeEnd(which) {
		const other = which === "from" ? "to" : "from";
		searchFor(other, names[other]);
	}
	function swap() {
		const live = !picked.from, swapped = swappedEnds(names, picked, fromOf(), HERE_NAME);
		Object.assign(names, swapped.names);
		Object.assign(picked, swapped.picked);
		if (live && picked.to) picked.to.live = true;
		whenOpen(false);
		stopSeeking();
		go();
	}
	function hereRow() {
		if (hereKnown() || !locate) {
			useHere();
			cutSeek();
			go();
			return;
		}
		const mine = mounted, asked = view.search;
		view.notice = HERE_WAIT;
		paint();
		locate().then((got) => {
			if (mounted !== mine || view.search !== asked || view.stage !== "search") return;
			if (got && hereKnown()) {
				view.notice = "";
				useHere();
				cutSeek();
				go();
				return;
			}
			view.notice = HERE_FAIL;
			paint();
		});
	}
	let point = null;
	function showPoint(at, from) {
		cutSeek();
		view.notice = "";
		const hit = {
			name: tr("주소 찾는 중…"),
			lat: at.lat,
			lng: at.lng
		};
		const only = from.fixed ? from.fixed === "from" ? "to" : "from" : null;
		const mine = {
			hit,
			place: reversePlace(at.lat, at.lng),
			going: null,
			only,
			...from
		};
		point = mine;
		view.picked = hit;
		view.stage = "picked";
		paint();
		setPlaceMarker([at.lng, at.lat]);
		mine.place.then((place) => {
			hit.name = place.name;
			if (place.kind) hit.kind = place.kind;
			if (view.picked === hit) paint();
		});
	}
	function pointEnd(which, hit) {
		const mine = point;
		if (!mine || mine.hit !== hit) return false;
		if (mine.going) return true;
		mine.going = which;
		mine.place.then((place) => {
			if (held) return;
			mine.going = null;
			if (view.picked !== hit || view.stage !== "picked") return;
			if (!mine.fixed) {
				chooseEnd(which, place);
				return;
			}
			view.stage = "search";
			view.picked = null;
			setPlaceMarker(null);
			fillOther(mine.fixed, place);
		});
		return true;
	}
	let held = false;
	function holdPoint(on) {
		held = on;
	}
	function pointShown() {
		return point && inSheet && mounted && view.stage === "picked" && view.picked === point.hit ? {
			lat: point.hit.lat,
			lng: point.hit.lng
		} : null;
	}
	function movePoint(lat, lng) {
		const was = point;
		if (!was || !pointShown()) return;
		const going = was.going;
		was.going = null;
		if (was.hit.lat.toFixed(5) === lat.toFixed(5) && was.hit.lng.toFixed(5) === lng.toFixed(5)) {
			if (going) pointEnd(going, was.hit);
			return;
		}
		showPoint({
			lat,
			lng
		}, {
			pressed: was.pressed,
			fixed: was.fixed
		});
		if (going && point) pointEnd(going, point.hit);
	}
	function pickPoint(lat, lng) {
		const fixed = inSheet && mounted && !last && view.stage !== "route" ? view.search.fixed?.which ?? null : null;
		if (fixed) {
			document.activeElement?.blur?.();
			showPoint({
				lat,
				lng
			}, {
				pressed: false,
				fixed
			});
			return;
		}
		last = null;
		picked.from = picked.to = null;
		clearRoute?.();
		open();
		view.search = emptySearch();
		showPoint({
			lat,
			lng
		}, {
			pressed: true,
			fixed: null
		});
	}
	function mapPick() {
		if (!pickOnMap || view.stage !== "search") return;
		document.activeElement?.blur?.();
		const at = map.getCenter();
		showPoint({
			lat: at.lat,
			lng: at.lng
		}, {
			pressed: false,
			fixed: view.search.fixed?.which ?? null
		});
		map.flyTo({
			center: [at.lng, at.lat],
			zoom: map.getZoom(),
			padding: {
				top: 0,
				bottom: PICK_PAD,
				left: 0,
				right: 0
			},
			duration: 600
		});
	}
	let quietHere = null;
	const hereSpot = () => {
		const here = myLocation();
		return here ? {
			lat: here[1],
			lng: here[0]
		} : quietHere;
	};
	const fromOf = () => picked.from || (names.from === HERE_NAME ? hereSpot() : null);
	let hereTurn = 0;
	const dropHere = (ends) => {
		if (ends.to?.live) ends.to = null;
	};
	function forgetHere() {
		hereTurn++;
		quietHere = null;
		dropHere(picked);
		if (last) dropHere(last.picked);
		if (routeBack?.end?.live) routeBack.end = null;
	}
	function noteEnds() {
		if (picked.from) noteSpot(names.from, picked.from);
		if (picked.to) noteSpot(names.to, picked.to);
	}
	onPlaceNames(() => {
		if (!body) return;
		if (view.stage === "route" && view.summary) fold();
		if (last) cardsOf().forEach((card, index) => {
			const plan = last?.d.plans[index];
			if (plan) card.plan = planView(plan);
		});
		paint();
	});
	function fold() {
		noteEnds();
		const label = whenLabel();
		view.done = true;
		view.stage = "route";
		view.summary = {
			from: names.from,
			to: names.to,
			when: label,
			aria: tr("{from}에서 {to}까지, {when}", {
				from: spotLabel(names.from),
				to: spotLabel(names.to),
				when: label
			})
		};
	}
	const durParts = (total) => total >= 60 ? {
		hours: Math.floor(total / 60),
		minutes: total % 60
	} : {
		hours: null,
		minutes: total
	};
	function planView(plan) {
		const tags = planTags(plan).map(tagText);
		return {
			aria: tr("{tag} {min}분, {time} 도착, 지도에서 보기", {
				tag: tags.join(", ") || tr("경로"),
				min: plan.minutes,
				time: plan.arrives
			}),
			duration: durParts(plan.minutes),
			arrive: `${plan.leaveBy} → ${plan.arrives}`,
			tags,
			track: trackParts(plan, colors),
			meta: tr("환승 {n}번 · 걷기 {walk}분", {
				n: plan.transfers,
				walk: plan.walkMinutes
			}),
			live: plan.legs.some((leg) => leg.realtime),
			steps: routeSteps(plan.legs, {
				from: last?.from || tr("출발"),
				to: last?.to || tr("도착")
			}, colors, {
				start: plan.leaveBy,
				end: plan.arrives
			}),
			crowd: planCrowd(plan)
		};
	}
	function planCrowd(plan) {
		const to = last?.picked.to;
		if (!crowd || !to) return null;
		return crowd.arriveAt(to.lat, to.lng, arrivalMs(last?.when.k === "at" ? last.when.d : /* @__PURE__ */ new Date(), plan.leaveBy, plan.arrives));
	}
	const KINDS = [
		["all", tr("전체")],
		["subway", tr("지하철")],
		["bus", tr("버스")],
		["mixed", tr("지하철+버스")]
	];
	const cardsOf = () => view.result.kind === "plans" ? view.result.cards : [];
	function pick(index, opened = true) {
		last.sel = index;
		last.opened = opened;
		cardsOf().forEach((card, other) => {
			card.on = opened && other === index;
			card.note = "";
		});
		paint();
		try {
			showRoute?.(last.d.plans[index]);
		} catch (error) {
			console.warn("지도에 경로를 그리지 못했어요", error);
		}
		showNear(last.d.plans[index]);
	}
	const nearAsked = /* @__PURE__ */ new Map();
	let nearWant = 0;
	function showNear(plan) {
		const station = plan ? arrivalStation(plan) : null;
		nearWant = station?.id ?? 0;
		view.near = null;
		if (!station) {
			paint();
			return;
		}
		let ask = nearAsked.get(station.id);
		if (!ask) {
			ask = fetch(serverUrl(`./api/course?station=${station.id}`), withLang({ cache: "no-store" })).then(async (res) => res.ok ? courseView(await res.json()) : null).catch(() => null);
			nearAsked.set(station.id, ask);
			ask.then((course) => {
				if (!course) nearAsked.delete(station.id);
			});
		}
		ask.then((course) => {
			if (nearWant !== station.id) return;
			view.near = course ? {
				station: station.name,
				course
			} : null;
			paint();
		});
	}
	function filter(kind) {
		last.tab = kind;
		if (view.result.kind === "plans") view.result.tabs?.forEach((tab) => {
			tab.pressed = tab.kind === kind;
		});
		const cards = cardsOf();
		cards.forEach((card) => {
			card.hidden = !(kind === "all" || card.kind === kind);
		});
		paint();
		if (cards[last.sel]?.hidden) {
			const first = cards.findIndex((card) => !card.hidden);
			if (first >= 0) pick(first, false);
		}
	}
	function render(answer, sel) {
		const count = (kind) => answer.plans.filter((plan) => kind === "all" || plan.kind === kind).length;
		const kinds = KINDS.filter(([kind]) => kind !== "all" && count(kind));
		if (kinds.length < 2) last.tab = "all";
		const tabs = kinds.length < 2 ? null : KINDS.filter(([kind]) => kind === "all" || count(kind)).map(([kind, name]) => ({
			kind,
			name,
			count: count(kind),
			pressed: (last.tab || "all") === kind
		}));
		view.result = {
			kind: "plans",
			tabs,
			cards: answer.plans.map((plan) => ({
				plan: planView(plan),
				kind: plan.kind,
				on: false,
				hidden: false
			}))
		};
		paint();
		pick(sel, !!last.opened);
		filter(last.tab || "all");
	}
	function cardPressed(index) {
		if (last.sel === index && cardsOf()[index]?.on) {
			foldCards();
			return;
		}
		pick(index);
		revealOpened();
	}
	function foldCards() {
		last.opened = false;
		cardsOf().forEach((card) => {
			card.on = false;
		});
		paint();
	}
	function revealOpened() {
		requestAnimationFrame(() => {
			const opened = document.querySelector(".jp.on"), port = opened?.closest(".sheet-body");
			if (!opened || !port) return;
			const card = opened.getBoundingClientRect(), box = port.getBoundingClientRect();
			if (card.top < box.top || card.bottom > box.bottom) opened.scrollIntoView({
				block: "start",
				behavior: "smooth"
			});
		});
	}
	function failed(message) {
		view.status = {
			text: tr("경로를 찾지 못했어요. {why}", { why: message }),
			sr: true
		};
		view.result = {
			kind: "failed",
			message
		};
		paint();
	}
	async function savedTicket(from, index) {
		const ticket = from?.list[index];
		if (!from || !ticket) return;
		const my = ++goSeq, mine = mounted, turn = hereTurn;
		cutSeek();
		whenOpen(false);
		whenSet({ k: "now" });
		const chosen = chosenTicket = {
			picks: from,
			index
		};
		const ends = (fromSaved) => {
			if (fromSaved) {
				picked.from = ticket.from;
				names.from = ticket.from.name;
			} else useHere();
			picked.to = ticket.to;
			names.to = ticket.to.name;
		};
		ends(!hereKnown());
		last = null;
		view.notice = "";
		view.savedGone = false;
		view.picked = null;
		setPlaceMarker(null);
		view.status = {
			text: tr("경로를 찾고 있어요"),
			sr: false
		};
		view.result = { kind: "loading" };
		fold();
		paint();
		const current = () => my === goSeq && inSheet && mine !== 0 && mounted === mine && view.stage === "route";
		try {
			const trip = await from.find(index);
			if (!current()) return;
			quietHere = turn === hereTurn ? trip.spot : null;
			ends(trip.fromSaved);
			fold();
			if (!trip.answer.ok) {
				failed(trip.answer.error || tr("출발지나 도착지를 바꿔 보세요."));
				return;
			}
			view.status.text = "";
			last = {
				d: trip.answer,
				sel: 0,
				from: names.from,
				to: names.to,
				at: "",
				when: { k: "now" },
				picked: { ...picked }
			};
			dispatchEvent(new CustomEvent("syung:route"));
			if (trip.start && rideStart) {
				try {
					showRoute?.(trip.answer.plans[0]);
				} catch (error) {
					console.warn("지도에 경로를 그리지 못했어요", error);
				}
				rideGo(0);
				return;
			}
			render(trip.answer, 0);
			view.savedGone = trip.missing;
			paint();
			chosenTicket = chosen;
			const sheetBody = body?.closest(".sheet-body");
			if (sheetBody) sheetBody.scrollTop = 0;
		} catch {
			if (current()) failed(tr("연결이 불안정해요. 잠시 뒤 다시 찾아 주세요."));
		}
	}
	function savedTickets(next) {
		picks = next;
		if (inSheet && view.stage === "search") {
			paint();
			prepareTicket();
		}
	}
	function placeMember(id) {
		history?.setMember(id);
		if (inSheet && view.stage === "search") paint();
	}
	function placesChanged() {
		history?.reload();
		if (inSheet && view.stage === "search") paint();
	}
	const prepareTicket = () => {
		if (picks?.list.length && !view.search.fixed) picks.prepare();
	};
	async function go() {
		chosenTicket = null;
		view.savedGone = false;
		const from = fromOf(), to = picked.to, my = ++goSeq, mine = mounted, turn = hereTurn;
		const trip = {
			from: names.from,
			to: names.to,
			picked: { ...picked }
		};
		if (!from || !to) {
			searchFor(from ? "from" : "to", from ? names.from : names.to);
			return;
		}
		if (sameSpot(from, to)) {
			if (view.stage === "route") failed(tr("출발과 도착이 같아요"));
			else {
				view.notice = tr("출발과 도착이 같아요");
				paint();
			}
			return;
		}
		view.notice = "";
		const fixed = view.stage === "search" ? view.search.fixed : null;
		if (fixed) routeBack = {
			search: view.search,
			which: fixed.which,
			end: picked[fixed.which],
			name: names[fixed.which]
		};
		const at = whenValue();
		setPlaceMarker(null);
		view.status = {
			text: tr("경로를 찾고 있어요"),
			sr: false
		};
		view.result = { kind: "loading" };
		view.picked = null;
		fold();
		paint();
		document.activeElement?.blur?.();
		const current = () => my === goSeq && mine !== 0 && mounted === mine;
		try {
			const answer = await (await fetch(serverUrl(`./api/route?from=${from.lat},${from.lng}&to=${to.lat},${to.lng}${at ? `&at=${encodeURIComponent(at)}` : ""}`), withLang())).json();
			if (!current()) return;
			if (!answer.ok) {
				failed(answer.error || tr("출발지나 도착지를 바꿔 보세요."));
				return;
			}
			view.status.text = "";
			if (turn !== hereTurn) dropHere(trip.picked);
			last = {
				d: answer,
				sel: 0,
				from: trip.from,
				to: trip.to,
				at,
				when: { ...when },
				picked: trip.picked
			};
			render(answer, 0);
			dispatchEvent(new CustomEvent("syung:route"));
			paint();
			const sheetBody = body?.closest(".sheet-body");
			if (sheetBody) sheetBody.scrollTop = 0;
		} catch {
			if (current()) failed(tr("연결이 불안정해요. 잠시 뒤 다시 찾아 주세요."));
		}
	}
	async function ticket(index) {
		const search = last, plan = search?.d.plans[index];
		if (!search || !plan) return;
		search.sel = index;
		view.status = {
			text: "",
			sr: false
		};
		const desk = await ticketDesk?.();
		if (last !== search) return;
		if (!desk) {
			view.status = {
				text: tr("지금은 승차권을 등록할 수 없어요."),
				sr: false
			};
			paint();
			return;
		}
		const here = search.picked.from ? null : fromOf(), start = search.picked.from ?? here, end = search.picked.to;
		if (!start || !end) {
			const card = cardsOf()[index];
			if (card) {
				card.note = start ? TICKET_NO_END : TICKET_NO_START;
				paint();
			}
			return;
		}
		desk.start({
			from: {
				name: search.from,
				lat: start.lat,
				lng: start.lng
			},
			to: {
				name: search.to,
				lat: end.lat,
				lng: end.lng
			},
			leaveBy: plan.leaveBy,
			tomorrow: search.when.k === "at" && isTomorrow(search.when.d),
			fromHere: !!here,
			plan
		}, search);
	}
	function ticketReturn(search) {
		const saved = search;
		if (!saved?.d?.plans?.length) return null;
		return { back() {
			if (!inSheet || !last) {
				last = saved;
				open();
			}
			requestAnimationFrame(() => {
				const again = body?.querySelector(".jp.on .jp-ticket");
				again?.scrollIntoView({ block: "nearest" });
				again?.focus({ preventScroll: true });
			});
		} };
	}
	const actions = {
		typed,
		place: placePicked,
		here: hereRow,
		mapPick,
		swap,
		clear() {
			typed("");
			focusSearch();
		},
		enter() {
			const first = view.search.hits[0];
			if (first && (first.lines || !view.search.pending)) placePicked(first);
			else document.activeElement?.blur?.();
		},
		retrySeek() {
			typed(view.search.query);
		},
		leave() {
			if (!back()) closeSheet?.();
		},
		end(which) {
			const hit = view.picked;
			if (hit && !pointEnd(which, hit)) chooseEnd(which, endOf(hit));
		},
		arrivals() {
			const hit = view.picked, station = hit && stationOf(hit);
			if (station) showStation(station);
		},
		changeEnd,
		whenRow() {
			whenOpen(!view.whenOpen);
		},
		whenNow() {
			whenSet({ k: "now" });
			whenOpen(false);
			go();
		},
		whenGo() {
			draft = keepPickable(draft);
			whenSet({
				k: "at",
				d: new Date(draft)
			});
			whenOpen(false);
			go();
		},
		tab: filter,
		card: cardPressed,
		ticket: (index) => {
			ticket(index);
		},
		retry: () => {
			if (chosenTicket) savedTicket(chosenTicket.picks, chosenTicket.index);
			else go();
		},
		savedTicket: (index) => {
			savedTicket(picks, index);
		},
		go: (index) => {
			rideGo(index);
		}
	};
	function showResults() {
		const search = last;
		names.from = search.from;
		names.to = search.to;
		whenSet(search.when ? {
			...search.when,
			d: search.when.d && new Date(search.when.d)
		} : { k: "now" });
		Object.assign(picked, search.picked);
		fold();
		render(search.d, search.sel);
	}
	function mountView() {
		openSheetView((target) => {
			const id = ++mountSeq;
			body = target;
			mounted = id;
			paint();
			return () => {
				if (mounted === id) {
					mounted = 0;
					body = null;
				}
				clearTimeout(wheelTimer);
				setPlaceMarker(null);
				clearJourney(target);
			};
		});
	}
	function open(find = false) {
		loadPlaceNames();
		stopSeeking();
		const kept = trail?.search ?? (view.search.fixed ? null : view.search), keep = !last && !!kept?.query.trim() && !!kept.find === find, unfinished = keep && (kept.pending || !!kept.cut);
		view = freshView();
		if (keep) view.search = kept;
		else if (find) view.search = findSearch();
		trail = routeBack = originStation = null;
		chosenTicket = null;
		picks = picks?.again() ?? null;
		mountView();
		inSheet = true;
		armHistory();
		if (!last) {
			when = { k: "now" };
			quietHere = null;
			useHere();
			picked.to = null;
			names.to = "";
			if (!hereKnown()) names.from = "";
		}
		whenSet(when);
		if (last) showResults();
		else if (unfinished) typed(kept.query);
	}
	function start() {
		open();
		if (!last) {
			focusSearch();
			prepareTicket();
		}
	}
	function startFind() {
		if (last) {
			last = null;
			clearRoute?.();
		}
		open(true);
		focusSearch();
	}
	function openWith(end, place) {
		last = null;
		picked.from = picked.to = null;
		clearRoute?.();
		open();
		originStation = stations.find((one) => one.lat === place.lat && one.lon === place.lng) ?? null;
		view.search = emptySearch();
		chooseEnd(end, place);
	}
	const resumeSeek = () => {
		if (view.search.cut) typed(view.search.query);
	};
	function toRouteBack() {
		if (!routeBack) return false;
		const { search, which, end, name } = routeBack, other = which === "from" ? "to" : "from";
		picked[which] = end;
		names[which] = name;
		picked[other] = null;
		names[other] = "";
		view.search = search;
		routeBack = null;
		view.stage = "search";
		view.done = false;
		view.status = {
			text: "",
			sr: false
		};
		view.result = { kind: "none" };
		paint();
		resumeSeek();
		return true;
	}
	function toOrigin() {
		stopSeeking();
		if (trail) {
			const { hit, search } = trail;
			if (trail.point) {
				point = trail.point;
				point.going = null;
			}
			picked.from = picked.to = null;
			useHere();
			names.to = "";
			if (!hereKnown()) names.from = "";
			view.search = search;
			view.picked = hit;
			view.stage = "picked";
			view.done = false;
			view.status = {
				text: "",
				sr: false
			};
			view.result = { kind: "none" };
			routeBack = null;
			paint();
			setPlaceMarker([hit.lng, hit.lat]);
			return true;
		}
		if (originStation) {
			const station = originStation;
			originStation = null;
			inSheet = false;
			disarmHistory();
			showStation(station);
			return true;
		}
		return false;
	}
	const hasPlans = () => view.result.kind === "plans";
	function beforeRoute() {
		goSeq++;
		whenOpen(false);
		last = null;
		clearRoute?.();
		view.near = null;
		nearWant = 0;
		chosenTicket = null;
		quietHere = null;
		view.savedGone = false;
		view.stage = "search";
		view.done = false;
		view.status = {
			text: "",
			sr: false
		};
		view.result = { kind: "none" };
		const port = body?.closest(".sheet-body");
		if (port) port.scrollTop = 0;
		if (toRouteBack()) return true;
		if (toOrigin()) return true;
		picked.from = picked.to = null;
		useHere();
		names.to = "";
		if (!hereKnown()) names.from = "";
		view.search = emptySearch();
		paint();
		return true;
	}
	const pressedShown = () => !!pointShown() && point.pressed;
	function canGoBack() {
		if (view.stage === "picked") return !pressedShown();
		if (hasPlans()) return true;
		if (view.stage === "search") return view.search.fixed ? !!(last || trail || originStation) : !!view.search.query.trim();
		return !!(last || chosenTicket || routeBack || trail || originStation);
	}
	function back() {
		if (!inSheet) return false;
		if (!mounted) {
			mountView();
			if (view.picked) setPlaceMarker([view.picked.lng, view.picked.lat]);
			else if (view.stage === "search") resumeSeek();
			return true;
		}
		view.notice = "";
		if (pressedShown()) return false;
		if (view.stage === "picked") {
			if (!(pointShown() && point.fixed)) trail = null;
			setPlaceMarker(null);
			view.stage = "search";
			view.picked = null;
			paint();
			resumeSeek();
			return true;
		}
		if (view.stage === "search") {
			if (!view.search.fixed) {
				if (!view.search.query.trim()) return false;
				typed("");
				return true;
			}
			if (last) {
				stopSeeking();
				showResults();
				return true;
			}
			return toOrigin();
		}
		if (hasPlans()) {
			if (last?.opened) {
				foldCards();
				return true;
			}
			return beforeRoute();
		}
		if (chosenTicket) return beforeRoute();
		goSeq++;
		whenOpen(false);
		if (last) {
			showResults();
			return true;
		}
		if (toRouteBack()) return true;
		return toOrigin();
	}
	const pageHistory = appMapMode() ? null : globalThis.history ?? null;
	let armed = false, walking = false;
	function armHistory() {
		if (!pageHistory || armed) return;
		armed = true;
		if (!walking) pageHistory.pushState(pageHistory.state, "");
	}
	function disarmHistory() {
		if (!pageHistory || !armed) return;
		armed = false;
		if (walking) return;
		walking = true;
		pageHistory.back();
	}
	if (pageHistory) globalThis.addEventListener("popstate", () => {
		if (walking) {
			walking = false;
			if (armed) pageHistory.pushState(pageHistory.state, "");
			return;
		}
		if (!armed) return;
		armed = false;
		if (back() && inSheet) armHistory();
		else if (inSheet) closeSheet?.();
	});
	function sheetClosed() {
		const was = inSheet;
		inSheet = false;
		disarmHistory();
		setPlaceMarker(null);
		if (!last || !was) return false;
		if (riding) return true;
		endJourney();
		return false;
	}
	function rideGo(index) {
		const search = last, plan = search?.d.plans[index];
		if (!search || !plan || !rideStart) return;
		if (search.sel !== index) pick(index);
		riding = true;
		if (inSheet) closeSheet?.();
		rideStart(plan, search.to, search.from);
	}
	function rideEnded() {
		riding = false;
		endJourney();
	}
	function fromHere() {
		riding = false;
		const search = last, to = search?.picked.to;
		last = null;
		clearRoute?.();
		when = { k: "now" };
		open();
		if (!search || !to) return;
		fillEnd("to", {
			...to,
			name: search.to
		});
		useHere();
		go();
	}
	async function reroute(spot, riding, index) {
		const search = last, to = search?.picked.to, at = search ? search.d.plans.findIndex((plan) => plan.legs === riding.legs) : -1, plan = search?.d.plans[at];
		if (at < 0) return rerouteShown(spot, riding, index);
		const end = plan ? walkEnd(plan.legs, index) : null;
		if (!search || !to || !plan || !end) return null;
		try {
			const response = await fetch(serverUrl(`./api/route?${walkQuery(spot, end, to)}`), withLang());
			const fresh = freshWalk(await response.json());
			if (!fresh || last !== search) return null;
			const next = spliceWalk(plan, index, fresh, end, /* @__PURE__ */ new Date());
			return {
				plan: next,
				use() {
					if (last !== search) return;
					last = {
						...search,
						d: {
							...search.d,
							plans: search.d.plans.map((each, which) => which === at ? next : each)
						}
					};
					if (at === search.sel) try {
						showRoute?.(next, false, false);
					} catch (error) {
						console.warn("지도에 경로를 그리지 못했어요", error);
					}
					if (inSheet && mounted && hasPlans()) showResults();
				}
			};
		} catch {
			return null;
		}
	}
	async function rerouteShown(spot, riding, index) {
		const plan = shownPlan?.();
		if (!plan || plan.legs !== riding.legs) return null;
		const leg = plan.legs[index], end = walkEnd(plan.legs, index), tail = leg?.type === "walk" ? leg.path?.at(-1) : void 0;
		if (!end || !tail) return null;
		try {
			const response = await fetch(serverUrl(`./api/route?${walkQuery(spot, end, {
				lng: tail[0],
				lat: tail[1]
			})}`), withLang());
			const fresh = freshWalk(await response.json());
			if (!fresh || shownPlan?.() !== plan) return null;
			const next = spliceWalk(plan, index, fresh, end, /* @__PURE__ */ new Date());
			return {
				plan: next,
				use() {
					if (shownPlan?.() !== plan) return;
					try {
						showRoute?.(next, false, false);
					} catch (error) {
						console.warn("지도에 경로를 그리지 못했어요", error);
					}
				}
			};
		} catch {
			return null;
		}
	}
	function sheetReplaced() {
		if (inSheet) {
			inSheet = false;
			if (last) sheetClosed();
		}
	}
	function drop() {
		last = null;
	}
	function reset() {
		riding = false;
		goSeq++;
		stopSeeking();
		endJourney();
		picked.from = picked.to = null;
		names.from = HERE_NAME;
		names.to = "";
		when = { k: "now" };
		routeBack = originStation = null;
		chosenTicket = null;
		quietHere = null;
		picks = null;
		history?.clear();
		if (inSheet) closeSheet?.();
	}
	function rideSnapshot() {
		return riding && last ? last : null;
	}
	const rideFrom = () => riding && last ? sharedFromName(last.from, last.picked.from) : null;
	function rideResume(saved) {
		if (typeof saved !== "object" || saved === null) return null;
		const search = saved;
		const plans = search.d?.plans, sel = search.sel;
		if (!Array.isArray(plans) || typeof sel !== "number" || !Number.isInteger(sel) || !plans[sel] || typeof search.to !== "string" || typeof search.from !== "string" || typeof search.picked !== "object" || search.picked === null) return null;
		const at = search.when?.k === "at" ? new Date(String(search.when.d)) : null;
		last = {
			...search,
			when: at && !Number.isNaN(+at) ? {
				k: "at",
				d: at
			} : { k: "now" }
		};
		riding = true;
		if (last.picked.from) noteSpot(last.from, last.picked.from);
		if (last.picked.to) noteSpot(last.to, last.picked.to);
		const plan = plans[sel];
		try {
			showRoute?.(plan, false, false);
		} catch (error) {
			console.warn("지도에 경로를 그리지 못했어요", error);
		}
		return plan;
	}
	button.addEventListener("click", start);
	findButton?.addEventListener("click", startFind);
	return {
		open,
		openWith,
		pickPoint,
		pointShown,
		holdPoint,
		movePoint,
		back,
		sheetClosed,
		sheetReplaced,
		drop,
		reset,
		ticketReturn,
		rideEnded,
		fromHere,
		reroute,
		rideSnapshot,
		rideFrom,
		rideResume,
		savedTickets,
		forgetHere,
		placeMember,
		placesChanged
	};
}
export { TICKET_DRAFT_KEY, arrivalStation, forgetDraftHere, initJourney, keepPickable, planTags, routeSteps, routeTrack, soonestWhen, tagText, trackParts, wheelDate };
