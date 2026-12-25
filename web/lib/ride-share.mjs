import { lineName, stationName, tr, trPieces } from "../i18n/index.mjs";
import { busLabel, placeLabel, spotWords } from "./place-name.mjs";
import { rideList } from "./ride-along.mjs";
// web/lib/ride-share.mts
var SHARE_PATH = /^\/(share|s)\/([^/]*)\/?$/;
var SHARE_ID = /^[A-Za-z0-9_-]{22}$/;
var sharePagePath = (id) => `/share/${id}`;
function shareIdFromPath(pathname) {
	const raw = SHARE_PATH.exec(pathname)?.[2] ?? "";
	const id = SHARE_ID.test(raw) ? raw : null;
	return {
		id,
		path: id && pathname !== sharePagePath(id) ? sharePagePath(id) : null
	};
}
var SHARE_POLL_MS = 2e4;
function shareSettled(reply) {
	return reply.status === "arrived" || reply.status === "ended";
}
function shareClock(seconds) {
	if (seconds === null || !Number.isFinite(seconds)) return null;
	const at = /* @__PURE__ */ new Date(seconds * 1e3), pad = (value) => String(value).padStart(2, "0");
	return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
}
function readShareReply(body) {
	if (!body || typeof body !== "object") return null;
	const row = body;
	const text = (value) => typeof value === "string" ? value : null;
	const count = (value) => typeof value === "number" && Number.isFinite(value) ? value : null;
	if (row["status"] === "ended") return {
		ok: true,
		status: "ended"
	};
	const vehicleOf = (value) => value === "subway" || value === "bus" ? value : null;
	const colorOf = (value) => typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null;
	const stationsOf = (list) => Array.isArray(list) && list.length >= 2 && list.every((name) => typeof name === "string") ? list : null;
	const legOf = (value) => {
		if (!value || typeof value !== "object") return null;
		const leg = value, from = text(leg["from"]), to = text(leg["to"]), status = leg["status"];
		if (!from || !to || status !== "done" && status !== "now" && status !== "later") return null;
		return {
			line: text(leg["line"]),
			vehicle: vehicleOf(leg["vehicle"]),
			color: colorOf(leg["color"]),
			from,
			to,
			stations: stationsOf(leg["stations"]),
			status
		};
	};
	const legsOf = (list) => {
		if (!Array.isArray(list) || !list.length) return null;
		const legs = list.map(legOf);
		return legs.every((leg) => !!leg) ? legs : null;
	};
	if (row["status"] === "arrived") return {
		ok: true,
		status: "arrived",
		name: text(row["name"]) ?? "",
		arrivedAt: count(row["arrivedAt"]),
		legs: legsOf(row["legs"])
	};
	const status = row["status"];
	if (status !== "walk" && status !== "wait" && status !== "ride") return null;
	const placeOf = (value) => {
		if (!value || typeof value !== "object") return null;
		const place = value, station = text(place["station"]);
		return station ? {
			station,
			line: text(place["line"]),
			vehicle: vehicleOf(place["vehicle"]),
			color: colorOf(place["color"])
		} : null;
	};
	const boardOf = (value) => {
		const place = placeOf(value);
		return place ? {
			...place,
			stations: stationsOf(value["stations"])
		} : null;
	};
	const stations = stationsOf(row["stations"]);
	return {
		ok: true,
		status,
		name: text(row["name"]) ?? "",
		to: text(row["to"]) ?? "",
		vehicle: vehicleOf(row["vehicle"]),
		line: text(row["line"]),
		color: colorOf(row["color"]),
		train: text(row["train"]),
		now: text(row["now"]),
		next: text(row["next"]),
		stopsLeft: count(row["stopsLeft"]),
		arrivesAt: count(row["arrivesAt"]),
		live: row["live"] === true,
		transfer: placeOf(row["transfer"]),
		board: boardOf(row["board"]),
		stations,
		from: text(row["from"]) || null,
		legs: legsOf(row["legs"])
	};
}
function toward(word) {
	const code = (word.codePointAt(word.length - 1) ?? 0) - 44032;
	if (code < 0 || code > 11171) return "로";
	const final = code % 28;
	return final === 0 || final === 8 ? "로" : "으로";
}
var busName = (line) => tr("{line}번", { line: busLabel(line) });
var vehicleName = (line, vehicle) => vehicle === "bus" ? busName(line) : lineName(line);
function shareNames(reply) {
	if (reply.status === "ended") return reply;
	const named = (name, vehicle) => vehicle === "bus" ? placeLabel(name) : stationName(name);
	const listed = (names, vehicle) => names && names.map((name) => named(name, vehicle));
	const legs = reply.legs && reply.legs.map((leg) => ({
		...leg,
		from: named(leg.from, leg.vehicle),
		to: named(leg.to, leg.vehicle),
		stations: listed(leg.stations, leg.vehicle)
	}));
	if (reply.status === "arrived") return {
		...reply,
		legs
	};
	const place = (spot) => spot && {
		...spot,
		station: named(spot.station, spot.vehicle)
	};
	const board = reply.board && {
		...reply.board,
		station: named(reply.board.station, reply.board.vehicle),
		stations: listed(reply.board.stations, reply.board.vehicle)
	};
	return {
		...reply,
		to: spotWords(reply.to, null, true).main,
		from: reply.from && spotWords(reply.from, null, true).main,
		now: reply.now && named(reply.now, reply.vehicle),
		next: reply.next && named(reply.next, reply.vehicle),
		stations: listed(reply.stations, reply.vehicle),
		transfer: place(reply.transfer),
		board,
		legs
	};
}
var placeName = (station, vehicle) => vehicle === "bus" ? tr("{station} 정류장", { station }) : station.endsWith("역") && stationName(station) === station ? station : tr("{station}역", { station: stationName(station) });
var who = (name) => name ? tr("{name}님", { name }) : tr("친구");
var SYUNG_APP_STORE = Object.freeze({
	ios: "",
	android: ""
});
function shareDevice(userAgent, touchPoints = 0) {
	if (/iPhone|iPad|iPod/.test(userAgent) || /Macintosh/.test(userAgent) && touchPoints > 1) return "ios";
	if (/Android/.test(userAgent)) return "android";
	return "desktop";
}
function shareStoreLinks(device, store = SYUNG_APP_STORE) {
	const ios = store.ios ? {
		store: "ios",
		label: device === "desktop" ? tr("App Store에서 받기") : tr("슝 앱 받기"),
		href: store.ios
	} : null;
	const android = store.android ? {
		store: "android",
		label: device === "desktop" ? tr("Google Play에서 받기") : tr("슝 앱 받기"),
		href: store.android
	} : null;
	if (device === "ios") return ios ? [ios] : [];
	if (device === "android") return android ? [android] : [];
	return [ios, android].filter((link) => !!link);
}
function shareEndedView(input) {
	return {
		title: tr("위치 공유가 끝났어요"),
		sub: tr("도착했거나 공유를 껐거나 링크 시간이 지났어요"),
		image: input.image,
		flip: input.flip,
		intro: {
			tag: tr("어디쯤이슝?"),
			head: tr("지금 열차가 어디쯤인지, 지도에서 보세요"),
			features: [
				{
					icon: "train",
					title: tr("열차가 지금 어디쯤인지 보여요"),
					body: tr("열차가 실제 선로를 따라 움직여요.")
				},
				{
					icon: "route",
					title: tr("어디로 갈지만 정하세요"),
					body: tr("지하철 · 버스 · 걷기를 이어 가장 빠른 길부터 보여 줘요.")
				},
				{
					icon: "ticket",
					title: tr("승차권 — 자주 타는 길을, 타는 시각에 맞춰"),
					body: tr("출퇴근길처럼 늘 같은 시각에 타는 길을 승차권 한 장으로 저장해 두세요.")
				}
			]
		},
		stores: input.stores,
		soon: input.stores.length ? null : tr("앱 출시 예정 · 지금은 웹에서 쓸 수 있어요"),
		web: {
			label: tr("웹에서 열기"),
			href: "/"
		}
	};
}
var PATH = "#888";
function alightOf(reply) {
	const last = reply.stations?.at(-1);
	if (last) return last;
	if (reply.transfer) return reply.transfer.station;
	if (reply.status === "ride" && reply.stopsLeft === 1) return reply.next;
	return null;
}
function shareWhere(reply) {
	const list = reply.stations, left = reply.stopsLeft;
	if (list && reply.status === "wait") return {
		now: list[0],
		next: null
	};
	if (list && left !== null && left >= 0 && left < list.length) {
		const spot = list.length - 1 - left;
		return {
			now: list[spot],
			next: list[spot + 1] ?? null
		};
	}
	return reply.now ? {
		now: reply.now,
		next: reply.next
	} : null;
}
function shareList(reply, input) {
	const tracking = reply && reply.status !== "arrived" && reply.status !== "ended" ? reply : null;
	const colorOf = (line, color = null) => color || line && input.colorOf(line) || PATH;
	const walkTo = tracking?.status === "walk" ? tracking.board ? placeName(tracking.board.station, tracking.board.vehicle) : tracking.to : null;
	const from = tracking?.from ?? null;
	const start = {
		kind: "stop",
		name: from ?? tr("출발"),
		color: PATH,
		edge: "first",
		off: false
	};
	if (from) start.tag = tr("출발");
	const rows = [start, { kind: "gap" }];
	let at = -1, note;
	if (walkTo) {
		at = 0;
		note = tr("{place}까지 걷는 중", { place: walkTo });
	}
	const transferRows = (transfer) => {
		if (!transfer?.line) return;
		rows.push({ kind: "gap" }, {
			kind: "leg",
			text: tr("{line} 갈아타기", { line: vehicleName(transfer.line, transfer.vehicle) }),
			color: colorOf(transfer.line, transfer.color)
		});
	};
	const stopRows = (names, color, done, final) => names.forEach((name, spot) => {
		const end = spot === names.length - 1, off = end && !done;
		const row = {
			kind: "stop",
			name,
			color,
			edge: spot === 0 ? "first" : end ? "last" : null,
			off
		};
		if (off && final) row.tag = tr("여기서 내려요");
		rows.push(row);
	});
	function currentRows(now, last) {
		const where = shareWhere(now), line = now.line ?? "", color = colorOf(line, now.color);
		const leg = {
			type: "ride",
			line: lineName(line),
			from: now.stations?.[0] ?? where?.now ?? "",
			to: alightOf(now) ?? now.next ?? where?.now ?? "",
			departs: "",
			arrives: "",
			direction: null,
			stops: now.stopsLeft ?? 0,
			wait: 0,
			stations: []
		};
		const part = where ? rideList([leg], 0, where, () => now.stations, () => color) : null;
		if (part) {
			at = rows.length + part.at;
			if (now.status === "wait") note = tr("여기서 기다려요");
			const end = part.rows.at(-1);
			if (last && end?.kind === "stop" && end.off) end.tag = tr("여기서 내려요");
			rows.push(...part.rows);
		} else if (now.stations) stopRows(now.stations, color, false, last);
		else rows.push({
			kind: "leg",
			text: now.status === "wait" ? tr("{line} 기다리는 중", { line: vehicleName(line, now.vehicle) }) : tr("{line} 타는 중", { line: vehicleName(line, now.vehicle) }),
			color
		});
	}
	const legs = reply && reply.status !== "ended" ? reply.legs : null;
	if (legs) {
		legs.forEach((leg, order) => {
			const color = colorOf(leg.line, leg.color), final = order === legs.length - 1;
			if (walkTo && leg.status === "later" && legs[order - 1]?.status !== "later") at = order ? rows.length - 1 : 0;
			if (order) rows.push({ kind: "gap" });
			if (leg.status === "now" && tracking) {
				currentRows(tracking, final);
				return;
			}
			const names = leg.stations;
			if (!names) {
				rows.push({
					kind: "leg",
					text: `${vehicleName(leg.line ?? "", leg.vehicle)} ${leg.from} → ${leg.to}`,
					color
				});
				return;
			}
			stopRows(names, color, leg.status === "done", final);
		});
		if (walkTo && !legs.some((leg) => leg.status === "later")) at = rows.length - 1;
	} else if (tracking?.status === "walk" && tracking.board) {
		const board = tracking.board, color = colorOf(board.line, board.color), transfer = tracking.transfer, names = board.stations;
		if (names) {
			names.forEach((name, order) => {
				const end = order === names.length - 1;
				const row = {
					kind: "stop",
					name,
					color,
					edge: order === 0 ? "first" : end ? "last" : null,
					off: end
				};
				if (end && !transfer) row.tag = tr("여기서 내려요");
				rows.push(row);
			});
			transferRows(transfer);
		} else {
			rows.push({
				kind: "stop",
				name: board.station,
				color,
				edge: "first",
				off: false
			});
			if (transfer) {
				rows.push({
					kind: "stop",
					name: transfer.station,
					color,
					edge: "last",
					off: true
				});
				transferRows(transfer);
			}
		}
	} else if (tracking && tracking.status !== "walk") {
		currentRows(tracking, !tracking.transfer);
		transferRows(tracking.transfer);
	}
	if (rows.at(-1)?.kind !== "gap") rows.push({ kind: "gap" });
	const goal = tracking?.to ?? "";
	if (reply?.status === "arrived") {
		at = rows.length;
		note = tr("슝 도착!");
	}
	rows.push({
		kind: "stop",
		name: goal || tr("도착"),
		color: PATH,
		edge: "last",
		off: false,
		...goal ? { tag: tr("도착") } : {}
	});
	return {
		rows,
		at,
		ahead: false,
		...walkTo ? { walking: true } : {},
		...note ? { note } : {},
		...at >= 0 ? { me: {
			image: input.image,
			flip: input.flip
		} } : {}
	};
}
function shareCard(reply, input, failed = false) {
	const base = {
		image: input.image,
		flip: input.flip,
		following: true,
		detour: false,
		say: null,
		watch: true
	};
	const info = {
		list: shareList(reply, input),
		talk: null
	};
	if (!reply) return failed ? {
		...base,
		title: tr("잠시 위치를 못 받았어요"),
		sub: tr("곧 다시 받아요"),
		info
	} : {
		...base,
		title: tr("친구 위치를 받는 중이에요"),
		sub: tr("잠깐만요"),
		info
	};
	if (reply.status === "ended") return {
		...base,
		title: tr("위치 공유가 끝났어요"),
		sub: tr("도착했거나 공유를 껐거나 링크 시간이 지났어요"),
		info
	};
	if (reply.status === "arrived") {
		const at = shareClock(reply.arrivedAt);
		return {
			...base,
			title: tr("{who} 슝 도착!", { who: who(reply.name) }),
			sub: at ? tr("{time}에 도착했어요", { time: at }) : tr("도착했어요"),
			info
		};
	}
	const subject = reply.name ? tr("{name}님은", { name: reply.name }) : tr("친구는"), at = shareClock(reply.arrivesAt), line = reply.line ?? "";
	const riding = reply.status === "ride" ? reply.legs?.find((leg) => leg.status === "now") : void 0;
	let timed = reply.to;
	if (riding) timed = riding.vehicle === "bus" ? riding.to : placeName(riding.to, riding.vehicle);
	const arrive = at ? tr("{place} {time}쯤 도착 예정", {
		place: timed,
		time: at
	}) : tr("{place}까지 가는 중", { place: reply.to });
	const planned = reply.status === "ride" && reply.vehicle === "subway" && !reply.live ? tr("실시간이 아니라 예정 시각으로 보여요") : null;
	const card = {
		...base,
		say: failed ? tr("잠시 위치를 못 받았어요 · 곧 다시 받아요") : planned,
		info
	};
	if (reply.status === "walk") {
		const board = reply.board;
		if (!board) return {
			...card,
			title: tr("{who} 걷는 중이에요", { who: subject }),
			sub: arrive
		};
		const what = board.line ? vehicleName(board.line, board.vehicle) : null;
		return {
			...card,
			title: tr("{who} {place}으로 걷는 중", {
				who: subject,
				place: placeName(board.station, board.vehicle)
			}),
			sub: [what ? tr("{line} 탈 예정", { line: what }) : null, arrive].filter(Boolean).join(" · ")
		};
	}
	if (reply.status === "wait") {
		const what = vehicleName(line, reply.vehicle);
		const title = reply.now ? tr("{who} {place}에서 {line} 기다리는 중", {
			who: subject,
			place: placeName(reply.now, reply.vehicle),
			line: what
		}) : tr("{who} {line} 기다리는 중", {
			who: subject,
			line: what
		});
		return {
			...card,
			title,
			sub: arrive
		};
	}
	if (reply.vehicle === "bus") return {
		...card,
		title: tr("{who} {line} 타는 중", {
			who: subject,
			line: busName(line)
		}),
		sub: [reply.next ? tr("{place}에서 내려요", { place: reply.next }) : null, arrive].filter(Boolean).join(" · ")
	};
	const alight = alightOf(reply), left = reply.stopsLeft;
	const title = alight ? tr("{who} {place}에서 내려요", {
		who: subject,
		place: alight
	}) : tr("{who} {line} 타는 중", {
		who: subject,
		line: lineName(line)
	});
	const spot = shareWhere(reply);
	const sub = [
		spot ? tr("지금 {place}", { place: spot.now }) : null,
		spot?.next && left !== 1 ? tr("다음 {place}", { place: spot.next }) : null,
		left !== null && left > 1 ? tr("{n}정거장", { n: left }) : null,
		left === 1 ? tr("다음 역에서 내려요") : null,
		at
	].filter(Boolean).join(" · ") || arrive;
	const talkTitle = alight ? trPieces("{who} {place}에서 내려요", { who: subject }, { place: {
		text: alight,
		mark: "line"
	} }) : trPieces("{who} {line} 타는 중", { who: subject }, { line: {
		text: lineName(line),
		mark: "line"
	} });
	const talkSub = left !== null && left <= 1 ? [{
		text: tr("다음 역에서 내려요!"),
		mark: "star"
	}] : [...left !== null ? trPieces("아직 {left} 남았어요. ", {}, { left: {
		text: tr("{n}정거장", { n: left }),
		mark: "bold"
	} }) : [], ...at ? trPieces("{place} {time}쯤 도착 예정이에요", { place: timed }, { time: {
		text: at,
		mark: "bold"
	} }) : [tr("{place}까지 가는 중이에요", { place: reply.to })]];
	const transfer = reply.transfer, what = transfer?.line ? vehicleName(transfer.line, transfer.vehicle) : null;
	const todo = what ? trPieces("내리면 {line}{_ro} 갈아타요", { _ro: toward(what) }, { line: {
		text: what,
		mark: "line"
	} }) : null;
	return {
		...card,
		title,
		sub,
		info: {
			...info,
			talk: {
				title: talkTitle,
				sub: talkSub,
				todo
			}
		}
	};
}
export { SHARE_POLL_MS, SYUNG_APP_STORE, readShareReply, shareCard, shareClock, shareDevice, shareEndedView, shareIdFromPath, shareNames, sharePagePath, shareSettled, shareStoreLinks, shareWhere };
