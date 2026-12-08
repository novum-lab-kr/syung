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
	const stationsOf = (list) => Array.isArray(list) && list.length >= 2 && list.every((name) => typeof name === "string") ? list : null;
	const legOf = (value) => {
		if (!value || typeof value !== "object") return null;
		const leg = value, from = text(leg["from"]), to = text(leg["to"]), status = leg["status"];
		if (!from || !to || status !== "done" && status !== "now" && status !== "later") return null;
		return {
			line: text(leg["line"]),
			vehicle: vehicleOf(leg["vehicle"]),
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
			vehicle: vehicleOf(place["vehicle"])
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
var busName = (line) => `${line}번`;
var vehicleName = (line, vehicle) => vehicle === "bus" ? busName(line) : line;
var placeName = (station, vehicle) => vehicle === "bus" ? `${station} 정류장` : station.endsWith("역") ? station : `${station}역`;
var who = (name) => name ? `${name}님` : "친구";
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
		label: device === "desktop" ? "App Store에서 받기" : "슝 앱 받기",
		href: store.ios
	} : null;
	const android = store.android ? {
		store: "android",
		label: device === "desktop" ? "Google Play에서 받기" : "슝 앱 받기",
		href: store.android
	} : null;
	if (device === "ios") return ios ? [ios] : [];
	if (device === "android") return android ? [android] : [];
	return [ios, android].filter((link) => !!link);
}
function shareEndedView(input) {
	return {
		title: "위치 공유가 끝났어요",
		sub: "도착했거나 공유를 껐거나 링크 시간이 지났어요",
		image: input.image,
		flip: input.flip,
		intro: {
			tag: "어디쯤이슝?",
			head: "지금 열차가 어디쯤인지, 지도에서 보세요",
			features: [
				{
					icon: "train",
					title: "열차가 지금 어디쯤인지 보여요",
					body: "열차가 실제 선로를 따라 움직여요."
				},
				{
					icon: "route",
					title: "어디로 갈지만 정하세요",
					body: "지하철 · 버스 · 걷기를 이어 가장 빠른 길부터 보여 줘요."
				},
				{
					icon: "ticket",
					title: "승차권 — 자주 타는 길을, 타는 시각에 맞춰",
					body: "출퇴근길처럼 늘 같은 시각에 타는 길을 승차권 한 장으로 저장해 두세요."
				}
			]
		},
		stores: input.stores,
		soon: input.stores.length ? null : "앱 출시 예정 · 지금은 웹에서 쓸 수 있어요",
		web: {
			label: "웹에서 열기",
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
	const colorOf = (line) => line && input.colorOf(line) || PATH;
	const walkTo = tracking?.status === "walk" ? tracking.board ? placeName(tracking.board.station, tracking.board.vehicle) : tracking.to : null;
	const from = tracking?.from ?? null;
	const start = {
		kind: "stop",
		name: from ?? "출발",
		color: PATH,
		edge: "first",
		off: false
	};
	if (from) start.tag = "출발";
	const rows = [start, { kind: "gap" }];
	let at = -1, note;
	if (walkTo) {
		at = 0;
		note = `${walkTo}까지 걷는 중`;
	}
	const transferRows = (transfer) => {
		if (!transfer?.line) return;
		rows.push({ kind: "gap" }, {
			kind: "leg",
			text: `${vehicleName(transfer.line, transfer.vehicle)} 갈아타기`,
			color: colorOf(transfer.line)
		});
	};
	function currentRows(now, last) {
		const where = shareWhere(now), line = now.line ?? "";
		const leg = {
			type: "ride",
			line,
			from: now.stations?.[0] ?? where?.now ?? "",
			to: alightOf(now) ?? now.next ?? where?.now ?? "",
			departs: "",
			arrives: "",
			direction: null,
			stops: now.stopsLeft ?? 0,
			wait: 0,
			stations: []
		};
		const part = where ? rideList([leg], 0, where, () => now.stations, () => colorOf(line)) : null;
		if (part) {
			at = rows.length + part.at;
			if (now.status === "wait") note = "여기서 기다려요";
			const end = part.rows.at(-1);
			if (last && end?.kind === "stop" && end.off) end.tag = "여기서 내려요";
			rows.push(...part.rows);
		} else rows.push({
			kind: "leg",
			text: `${vehicleName(line, now.vehicle)} ${now.status === "wait" ? "기다리는 중" : "타는 중"}`,
			color: colorOf(line)
		});
	}
	const legs = reply && reply.status !== "ended" ? reply.legs : null;
	if (legs) legs.forEach((leg, order) => {
		const color = colorOf(leg.line), final = order === legs.length - 1;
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
		names.forEach((name, spot) => {
			const end = spot === names.length - 1, off = end && leg.status !== "done";
			const row = {
				kind: "stop",
				name,
				color,
				edge: spot === 0 ? "first" : end ? "last" : null,
				off
			};
			if (off && final) row.tag = "여기서 내려요";
			rows.push(row);
		});
	});
	else if (tracking?.status === "walk" && tracking.board) {
		const board = tracking.board, color = colorOf(board.line), transfer = tracking.transfer, names = board.stations;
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
				if (end && !transfer) row.tag = "여기서 내려요";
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
		note = "슝 도착!";
	}
	rows.push({
		kind: "stop",
		name: goal || "도착",
		color: PATH,
		edge: "last",
		off: false,
		...goal ? { tag: "도착" } : {}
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
		title: "잠시 위치를 못 받았어요",
		sub: "곧 다시 받아요",
		info
	} : {
		...base,
		title: "친구 위치를 받는 중이에요",
		sub: "잠깐만요",
		info
	};
	if (reply.status === "ended") return {
		...base,
		title: "위치 공유가 끝났어요",
		sub: "도착했거나 공유를 껐거나 링크 시간이 지났어요",
		info
	};
	if (reply.status === "arrived") {
		const at = shareClock(reply.arrivedAt);
		return {
			...base,
			title: `${who(reply.name)} 슝 도착!`,
			sub: at ? `${at}에 도착했어요` : "도착했어요",
			info
		};
	}
	const subject = reply.name ? `${reply.name}님은` : "친구는", at = shareClock(reply.arrivesAt), line = reply.line ?? "";
	const arrive = at ? `${reply.to} ${at}쯤 도착 예정` : `${reply.to}까지 가는 중`;
	const planned = reply.status === "ride" && reply.vehicle === "subway" && !reply.live ? "실시간이 아니라 예정 시각으로 보여요" : null;
	const card = {
		...base,
		say: failed ? "잠시 위치를 못 받았어요 · 곧 다시 받아요" : planned,
		info
	};
	if (reply.status === "walk") {
		const board = reply.board;
		if (!board) return {
			...card,
			title: `${subject} 걷는 중이에요`,
			sub: arrive
		};
		const what = board.line ? vehicleName(board.line, board.vehicle) : null;
		return {
			...card,
			title: `${subject} ${placeName(board.station, board.vehicle)}으로 걷는 중`,
			sub: [what ? `${what} 탈 예정` : null, arrive].filter(Boolean).join(" · ")
		};
	}
	if (reply.status === "wait") {
		const what = vehicleName(line, reply.vehicle), place = reply.now ? `${placeName(reply.now, reply.vehicle)}에서 ` : "";
		return {
			...card,
			title: `${subject} ${place}${what} 기다리는 중`,
			sub: arrive
		};
	}
	if (reply.vehicle === "bus") return {
		...card,
		title: `${subject} ${busName(line)} 타는 중`,
		sub: [reply.next ? `${reply.next}에서 내려요` : null, arrive].filter(Boolean).join(" · ")
	};
	const alight = alightOf(reply), left = reply.stopsLeft;
	const title = alight ? `${subject} ${alight}에서 내려요` : `${subject} ${line} 타는 중`;
	const spot = shareWhere(reply);
	const sub = [
		spot ? `지금 ${spot.now}` : null,
		spot?.next && left !== 1 ? `다음 ${spot.next}` : null,
		left !== null && left > 1 ? `${left}정거장` : null,
		left === 1 ? "다음 역에서 내려요" : null,
		at
	].filter(Boolean).join(" · ") || arrive;
	const talkTitle = alight ? [
		`${subject} `,
		{
			text: alight,
			mark: "line"
		},
		"에서 내려요"
	] : [
		`${subject} `,
		{
			text: line,
			mark: "line"
		},
		" 타는 중"
	];
	const talkSub = left !== null && left <= 1 ? [{
		text: "다음 역에서 내려요!",
		mark: "star"
	}] : [...left !== null ? [
		"아직 ",
		{
			text: `${left}정거장`,
			mark: "bold"
		},
		" 남았어요. "
	] : [], ...at ? [
		`${reply.to} `,
		{
			text: at,
			mark: "bold"
		},
		"쯤 도착 예정이에요"
	] : [`${reply.to}까지 가는 중이에요`]];
	const transfer = reply.transfer, what = transfer?.line ? vehicleName(transfer.line, transfer.vehicle) : null;
	const todo = what ? [
		"내리면 ",
		{
			text: what,
			mark: "line"
		},
		`${toward(what)} 갈아타요`
	] : null;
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
export { SHARE_POLL_MS, SYUNG_APP_STORE, readShareReply, shareCard, shareClock, shareDevice, shareEndedView, shareIdFromPath, sharePagePath, shareSettled, shareStoreLinks, shareWhere };
