import { lineName, stationName, tr, trPieces } from "../i18n/index.mjs";
import { busLabel, placeLabel, spotLabel, walkLabel } from "./place-name.mjs";
var NEAR_HOLD_MS = 5e3;
var REROUTE_GAP_MS = 1e4;
var HURRY_SHARE = .8;
var SPEED_RANGE = [.5, 2.5];
function ridePlanProblem(plan) {
	const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
	const count = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;
	const text = (value) => typeof value === "string";
	if (!isRecord(plan) || !text(plan.arrives)) return "plan.arrives 는 도착 시각 글자(HH:MM)";
	const legs = plan.legs;
	if (!Array.isArray(legs) || !legs.length) return "plan.legs 는 구간 하나 이상";
	for (const [index, leg] of legs.entries()) {
		const at = `plan.legs[${index}]`, missing = (names, check) => names.find((name) => !check(leg[name]));
		if (!isRecord(leg)) return `${at} 가 객체가 아니다`;
		if (leg.type === "walk") {
			const name = missing(["seconds", "metres"], count);
			if (name) return `${at}.${name} 는 0 이상의 수`;
			continue;
		}
		if (leg.type !== "ride" && leg.type !== "bus") return `${at}.type 은 walk · ride · bus`;
		const word = missing(leg.type === "ride" ? [
			"line",
			"from",
			"to",
			"departs",
			"arrives"
		] : [
			"route",
			"from",
			"to",
			"departs",
			"arrives",
			"toward"
		], text);
		if (word) return `${at}.${word} 는 글자`;
		const number = missing(["stops", "wait"], count);
		if (number) return `${at}.${number} 는 0 이상의 수`;
		if (leg.type === "ride") {
			if (leg.direction !== null && !text(leg.direction)) return `${at}.direction 은 글자 · null`;
			if (!Array.isArray(leg.stations) || leg.stations.length < 2 || !leg.stations.every((id) => typeof id === "number")) return `${at}.stations 는 역 id 둘 이상`;
		} else if (!Array.isArray(leg.path) || leg.path.length < 2) return `${at}.path 는 [경도, 위도] 둘 이상`;
	}
	return null;
}
var M_PER_DEG = 111320;
function metres(from, to) {
	const across = (to[0] - from[0]) * Math.cos((from[1] + to[1]) / 2 * Math.PI / 180), up = to[1] - from[1];
	return Math.hypot(across, up) * M_PER_DEG;
}
function pathLength(path) {
	let total = 0;
	for (let index = 1; index < path.length; index++) total += metres(path[index - 1], path[index]);
	return total;
}
function onPath(point, path, within) {
	if (path.length < 2) return {
		off: path[0] ? metres(point, path[0]) : 0,
		at: 0,
		total: 0
	};
	const cos = Math.cos(point[1] * Math.PI / 180), flat = (spot) => [spot[0] * cos * M_PER_DEG, spot[1] * M_PER_DEG], here = flat(point);
	const min = within?.min ?? -Infinity, max = within?.max ?? Infinity;
	let best = Infinity, bestAt = 0, walked = 0;
	for (let index = 1; index < path.length; index++) {
		const start = flat(path[index - 1]), end = flat(path[index]), dx = end[0] - start[0], dy = end[1] - start[1], span = Math.hypot(dx, dy);
		if (walked + span >= min && walked <= max) {
			const low = span ? Math.max(0, (min - walked) / span) : 0, high = span ? Math.min(1, (max - walked) / span) : 0;
			const share = span ? Math.max(low, Math.min(high, ((here[0] - start[0]) * dx + (here[1] - start[1]) * dy) / (span * span))) : 0;
			const gap = Math.hypot(here[0] - start[0] - dx * share, here[1] - start[1] - dy * share);
			if (gap < best) {
				best = gap;
				bestAt = walked + span * share;
			}
		}
		walked += span;
	}
	return {
		off: best,
		at: bestAt,
		total: walked
	};
}
function onPathFrom(point, path, from) {
	const near = onPath(point, path, {
		min: from - 30,
		max: from + 300
	});
	return near.off <= 60 ? near : onPath(point, path);
}
function splitPath(path, at) {
	let walked = 0;
	for (let index = 1; index < path.length; index++) {
		const start = path[index - 1], end = path[index], span = metres(start, end);
		if (walked + span >= at) {
			const share = span ? (at - walked) / span : 0, cut = [start[0] + (end[0] - start[0]) * share, start[1] + (end[1] - start[1]) * share];
			return {
				done: [...path.slice(0, index), cut],
				rest: [cut, ...path.slice(index)]
			};
		}
		walked += span;
	}
	return {
		done: [...path],
		rest: path.length ? [path[path.length - 1]] : []
	};
}
var offFixes = (count, offM) => offM > 20 ? count + 1 : 0;
var shouldReroute = ({ offFixes: count, busy, nowMs, lastMs }) => count >= 3 && !busy && (!lastMs || nowMs - lastMs >= 1e4);
var WALK_AGAIN_MAX_S = 7200;
function walkEnd(legs, index) {
	const leg = legs[index], next = legs[index + 1];
	if (leg?.type !== "walk") return null;
	if (!next) return { goal: true };
	if (next.type === "ride") return next.stations[0] === void 0 ? null : { station: next.stations[0] };
	const end = next.type === "bus" ? next.path[0] : leg.path?.[leg.path.length - 1];
	return end ? { to: end } : null;
}
function walkQuery(spot, end, goal) {
	const from = `walk=1&from=${spot[1]},${spot[0]}`;
	if ("station" in end) return `${from}&station=${end.station}`;
	const [lng, lat] = "to" in end ? end.to : [goal.lng, goal.lat];
	return `${from}&to=${lat},${lng}`;
}
var isSpot = (value) => Array.isArray(value) && value.length >= 2 && Number.isFinite(value[0]) && Number.isFinite(value[1]);
function freshWalk(answer) {
	if (!answer || typeof answer !== "object" || answer.ok !== true) return null;
	const leg = answer.leg;
	if (!leg || typeof leg !== "object") return null;
	const { type, seconds, metres, path, exit, label, to, turns } = leg;
	if (type !== "walk" || typeof seconds !== "number" || !(seconds >= 0 && seconds <= 7200) || typeof metres !== "number" || !Number.isFinite(metres)) return null;
	if (!Array.isArray(path) || path.length < 2 || !path.every(isSpot)) return null;
	return {
		seconds,
		metres,
		path: path.map(([lng, lat]) => [lng, lat]),
		exit: typeof exit === "string" ? exit : "",
		label: typeof label === "string" ? label : "",
		to: typeof to === "string" ? to : null,
		...turns === void 0 ? {} : { turns }
	};
}
function spliceWalk(plan, index, fresh, end, now) {
	const legs = [...plan.legs], { turns: _oldTurns, ...old } = legs[index], previous = legs[index - 1];
	const station = "station" in end, transfer = !!previous && previous.type !== "walk";
	legs[index] = {
		...old,
		again: true,
		seconds: fresh.seconds,
		metres: fresh.metres,
		path: fresh.path,
		...fresh.turns === void 0 ? {} : { turns: fresh.turns },
		...station ? {
			exit: fresh.exit,
			...fresh.to ? { to: fresh.to } : {}
		} : {},
		...station && !transfer && fresh.label ? { label: fresh.label } : {}
	};
	const walkMinutes = Math.round(legs.reduce((sum, leg) => sum + (leg.type === "walk" ? leg.seconds : 0), 0) / 60);
	if (index < legs.length - 1) return {
		...plan,
		legs,
		walkMinutes
	};
	const pad = (value) => String(value).padStart(2, "0"), at = /* @__PURE__ */ new Date(+now + fresh.seconds * 1e3);
	const arrives = `${pad(at.getHours())}:${pad(at.getMinutes())}`, shift = (hm(arrives) - hm(plan.arrives) + 720 + 1440) % 1440 - 720;
	return {
		...plan,
		legs,
		walkMinutes,
		arrives,
		minutes: Math.max(0, plan.minutes + shift)
	};
}
var TALK = {
	miss: [tr("포탈 열면 가능한데… 그럴 거면 집으로 여시죠")],
	hurry: [tr("지금 출발하면 전설, 망설이면 다음 열차")],
	tight: [tr("경보 선수 모드 ON"), tr("엘리베이터 말고 에스컬레이터 각")],
	fit: [tr("열차랑 약속 잡은 사람처럼 걷는 중")],
	easy: [tr("열차가 아직 출근 준비 중이에요")],
	free: [tr("편의점 들렀다 가도 돼요"), tr("이 정도면 열차가 우릴 기다려야죠")]
};
function talkKind(arrivalS, walkS) {
	if (arrivalS < walkS * .8) return "miss";
	if (arrivalS < walkS) return "hurry";
	const spare = arrivalS - walkS;
	if (spare < 120) return "tight";
	if (spare < 300) return "fit";
	if (spare < 600) return "easy";
	return "free";
}
var runKind = (kind) => kind === "miss" ? "hurry" : kind;
var talkLine = (kind, turn) => {
	const lines = TALK[kind];
	return lines[Math.abs(turn) % lines.length];
};
var catchFromS = (walkS, runS = 0) => Math.min(walkS * HURRY_SHARE, walkS - runS);
function catchable(arrivalsS, walkS, runS = 0) {
	const from = catchFromS(walkS, runS), sorted = [...arrivalsS].sort((first, second) => first - second), next = sorted.filter((arrival) => arrival >= from);
	return {
		missed: next.length < sorted.length,
		next
	};
}
var hm = (time) => {
	const [hours = 0, minutes = 0] = String(time).split(":").map(Number);
	return hours * 60 + minutes;
};
function walkAccessS(legs, index) {
	const leg = legs[index];
	if (leg?.type !== "walk" || leg.again) return 0;
	return legs[index - 1]?.type === "ride" || legs[index + 1]?.type === "ride" ? 90 : 0;
}
function walkLengthM(leg) {
	if (leg?.type !== "walk") return 0;
	return leg.path && leg.path.length >= 2 ? pathLength(leg.path) : leg.metres;
}
function walkShare(leg, leftM) {
	const total = walkLengthM(leg);
	if (total > 0) return Math.max(0, Math.min(1, leftM / total));
	return leftM > 0 ? 1 : 0;
}
function measuredPace(track) {
	const latest = track[track.length - 1];
	if (!latest) return null;
	const earlier = [...track].reverse().find((item) => latest.t - item.t >= 15e3);
	if (!earlier || latest.at - earlier.at < 10) return null;
	return Math.max(SPEED_RANGE[0], Math.min(SPEED_RANGE[1], (latest.at - earlier.at) / ((latest.t - earlier.t) / 1e3)));
}
function walkPaceRatio(legs, index, pace) {
	const leg = legs[index];
	if (leg?.type !== "walk" || !pace) return 1;
	const total = walkLengthM(leg), planS = leg.seconds - walkAccessS(legs, index);
	if (!(total > 0) || !(planS > 0)) return 1;
	return total / planS / pace;
}
function walkLeftS(legs, index, leftM, ratio = 1) {
	const leg = legs[index];
	if (leg?.type !== "walk") return 0;
	const access = walkAccessS(legs, index);
	return Math.max(0, leg.seconds - access) * walkShare(leg, leftM) * ratio + access;
}
var walksHome = (legs, index) => index < legs.length && legs.slice(index).every((leg) => leg.type === "walk");
function walkGoalMs(legs, index, leftM, pace, nowMs) {
	if (!walksHome(legs, index)) return null;
	const afterS = legs.slice(index + 1).reduce((sum, leg) => sum + (leg.type === "walk" ? leg.seconds : 0), 0);
	return nowMs + (walkLeftS(legs, index, leftM, walkPaceRatio(legs, index, pace)) + afterS) * 1e3;
}
var walkLeftM = (legs, index, leftM) => {
	const leg = legs[index];
	return leg?.type === "walk" ? leg.metres * walkShare(leg, leftM) : 0;
};
var boardWalkS = (legs, index, leftM, ratio = 1) => walkLeftS(legs, index, leftM, ratio) + (legs[index + 1]?.type === "ride" && !walkAccessS(legs, index) ? 90 : 0);
function transferS(previous, next) {
	if (typeof next.transfer === "number" && Number.isFinite(next.transfer) && next.transfer >= 0) return next.transfer;
	const ready = hm(next.departs) * 60 - next.wait, arrived = hm(previous.arrives) * 60;
	return Math.max(60, (ready - arrived + 86400) % 86400) + 60;
}
function rideSteps(legs) {
	const steps = [];
	legs.forEach((leg, index) => {
		if (leg.type === "walk") steps.push({
			kind: "walk",
			leg: index
		});
		else steps.push({
			kind: "wait",
			leg: index
		}, {
			kind: "ride",
			leg: index
		});
	});
	steps.push({ kind: "done" });
	return steps;
}
function rideLegState(step, legs, train, alightAt = null) {
	if (!step || step.kind === "done") return null;
	const subway = step.kind !== "walk" && legs[step.leg]?.type === "ride";
	const home = step.kind === "walk" && walksHome(legs, step.leg), timed = home || subway && step.kind === "ride";
	const walk = home ? legs[step.leg] : null;
	return {
		leg: step.leg,
		step: step.kind,
		trainNo: subway ? train : null,
		alightAt: timed ? alightAt : null,
		...walk?.again && walk.path ? { walk: {
			seconds: walk.seconds,
			metres: walk.metres,
			path: walk.path
		} } : {}
	};
}
function ridePickable(view, id) {
	return !!view?.info?.list.rows.some((row) => row.kind === "stop" && !!row.marks?.some((mark) => !mark.mine && !mark.bus && mark.id === id));
}
function rideFixView({ step, undo, choosing, listed = false }) {
	if (choosing) return {
		title: tr("탄 열차를 지도에서 눌러 주세요"),
		say: null,
		fix: {
			buttons: [],
			links: [{
				act: "stay",
				text: tr("안 고를게요 ›")
			}]
		}
	};
	if (step === "ride") return {
		title: null,
		say: null,
		fix: {
			buttons: [],
			links: [{
				act: "missed",
				text: tr("못 탔어요 ›")
			}],
			...listed ? { hint: tr("다른 열차면 목록의 열차를 눌러요") } : {}
		}
	};
	const other = {
		act: "other",
		text: tr("다른 열차를 탔어요 ›")
	};
	if (undo) return {
		title: null,
		say: tr("못 탄 것 같아요"),
		fix: {
			buttons: [{
				act: "undo",
				text: tr("아니에요, 탔어요"),
				main: false
			}],
			links: [other]
		}
	};
	return {
		title: null,
		say: null,
		fix: {
			buttons: [],
			links: [{
				act: "boarded",
				text: tr("벌써 탔어요 ›")
			}, other]
		}
	};
}
var CHARACTER = {
	sprout: {
		file: "sprout-left.webp",
		flip: false
	},
	builder: {
		file: "builder-right.webp",
		flip: true
	},
	seonbi: {
		file: "seonbi-right.webp",
		flip: true
	},
	visitor: {
		file: "visitor-left.webp",
		flip: false
	}
};
var characterOf = (look) => CHARACTER[look ?? ""] ?? CHARACTER.sprout;
var minutes = (seconds) => Math.max(1, Math.round(seconds / 60));
var roundM = (value) => Math.max(10, Math.round(value / 10) * 10);
var shownStop = (leg, name) => leg.type === "bus" ? placeLabel(name) : stationName(name);
var placeOf = (leg, name) => leg.type === "bus" ? tr("{station} 정류장", { station: placeLabel(name) }) : tr("{station}역", { station: stationName(name) });
function goalLabel(to) {
	const station = stationName(to);
	if (station === to) return spotLabel(to);
	const suffix = tr("{station}역", { station: "" }).trim().toLowerCase();
	return to.endsWith("역") && !station.toLowerCase().endsWith(suffix) ? tr("{station}역", { station }) : station;
}
function walkTitle(legs, index, toName) {
	const leg = legs[index], next = legs[index + 1];
	if (!next) return tr("{place}까지 걸어요", { place: goalLabel(toName) });
	if (next.type === "walk") return leg?.type === "walk" && leg.label ? tr("{label} 걸어요", { label: walkLabel(leg.label, legs[index - 1]) }) : tr("다음 곳까지 걸어요");
	if (index === 0 && next.type === "ride" && leg?.type === "walk" && leg.label) return tr("{label} 걸어요", { label: leg.label });
	return tr("{place}까지 걸어요", { place: placeOf(next, next.from) });
}
var walkSub = (leftM, leftS) => `${roundM(leftM)}m · ${tr("{n}분", { n: minutes(leftS) })}`;
function waitTitle(leg) {
	return leg.type === "bus" ? tr("{line} {place} 방면 타는 곳으로", {
		line: busLabel(leg.route),
		place: placeLabel(leg.toward)
	}) : tr("{line} {place} 방면 타는 곳으로", {
		line: lineName(leg.line),
		place: stationName(leg.to)
	});
}
function waitText(legs, index, walkS, arrivalsS, turn, arrived = false, gone = false) {
	const parts = [];
	parts.push(walkS > 0 ? tr("걸어서 {n}분", { n: minutes(walkS) }) : legs[index]?.type === "bus" ? tr("정류장 도착") : tr("승강장 도착"));
	if (!arrivalsS?.length) return {
		say: gone ? talkLine("miss", turn) : null,
		sub: parts.join(" · ")
	};
	const leg = legs[index];
	const caught = catchable(arrivalsS, walkS, leg?.type === "ride" ? 60 : 0), missed = caught.missed || gone, [first, second] = caught.next;
	const noun = leg?.type === "bus" ? tr("{line}번", { line: busLabel(leg.route) }) : tr("열차");
	if (first !== void 0) parts.push(firstTrainText(first, missed, arrived, noun));
	if (second !== void 0) parts.push(missed && !arrived ? tr("그다음 {n}분 뒤", { n: minutes(second) }) : tr("다음 {n}분 뒤", { n: minutes(second) }));
	return {
		say: talkLine(missed || first === void 0 ? "miss" : runKind(talkKind(first, walkS)), turn),
		sub: parts.join(" · ")
	};
}
function firstTrainText(firstS, missed, arrived, noun) {
	if (arrived) return tr("{train} 도착 · 지금 타세요", { train: noun });
	return missed ? tr("다음 {train} {n}분 뒤", {
		train: noun,
		n: minutes(firstS)
	}) : tr("{train} {n}분 뒤", {
		train: noun,
		n: minutes(firstS)
	});
}
var rideTitle = (leg) => tr("{place}에서 내려요", { place: shownStop(leg, leg.to) });
function rideNextText(legs, index) {
	const leg = legs[index], next = legs[index + 1];
	if (!leg || leg.type === "walk") return null;
	const walk = next?.type === "walk" ? next : null, board = walk ? legs[index + 2] : next;
	const walkMin = walk && walk.seconds > 0 ? minutes(walk.seconds) : 0;
	const exit = walk?.exit ? {
		text: tr("{n}번 출구", { n: walk.exit }),
		mark: "bold"
	} : null;
	const walked = walkMin ? {
		text: tr("{n}분", { n: walkMin }),
		mark: "bold"
	} : null;
	if (board && board.type !== "walk") {
		const isBus = board.type === "bus", name = isBus ? tr("{line}번", { line: busLabel(board.route) }) : board.line;
		const time = {
			text: board.departs,
			mark: "bold"
		};
		const leaves = [" ", ...isBus ? trPieces("{time}쯤 와요", {}, { time }) : trPieces("{time}에 출발해요", {}, { time })];
		const line = {
			text: isBus ? name : lineName(name),
			mark: "line"
		};
		if (!exit && !walked) return [...trPieces("내리면 {line}{_ro} 갈아타요.", { _ro: toward(name) }, { line }), ...leaves];
		if (exit && walked) return [...trPieces("내리면 {exit}로 나가 {walk} 걷고, {line} 타요.", {}, {
			exit,
			walk: walked,
			line
		}), ...leaves];
		if (walked) return [...trPieces("내리면 {walk} 걷고, {line} 타요.", {}, {
			walk: walked,
			line
		}), ...leaves];
		return [...trPieces("내리면 {exit}로 나가서 {line} 타요.", {}, {
			exit,
			line
		}), ...leaves];
	}
	if (exit && walked) return trPieces("내리면 {exit}로 나가서 {walk}만 걸으면 도착이에요", {}, {
		exit,
		walk: walked
	});
	if (walked) return trPieces("내려서 {walk}만 걸으면 도착이에요", {}, { walk: walked });
	return exit ? trPieces("내리면 {exit}로 나가요", {}, { exit }) : null;
}
function toward(word) {
	const code = (word.codePointAt(word.length - 1) ?? 0) - 44032;
	if (code < 0 || code > 11171) return "로";
	const final = code % 28;
	return final === 0 || final === 8 ? "로" : "으로";
}
function rideTalk(legs, index, stopsLeft, arrives = null) {
	const leg = legs[index];
	const sub = stopsLeft <= 1 ? [{
		text: leg.type === "bus" ? tr("다음 정류장에서 내려요!") : tr("다음 역에서 내려요!"),
		mark: "star"
	}] : trPieces("아직 {left} 남았어요. {time}쯤 도착해요", {}, {
		left: {
			text: tr("{n}정거장", { n: stopsLeft }),
			mark: "bold"
		},
		time: {
			text: arrives ?? leg.arrives,
			mark: "bold"
		}
	});
	return {
		title: trPieces("{place}에서 내려요", {}, { place: {
			text: shownStop(leg, leg.to),
			mark: "line"
		} }),
		sub,
		todo: rideNextText(legs, index)
	};
}
function rideList(legs, index, where, namesOf, colorOf, trains = null) {
	const rows = [];
	let at = -1, before = null, othersFrom = -1;
	legs.forEach((leg, order) => {
		if (leg.type === "walk") return;
		if (before) rows.push({ kind: "gap" });
		before = leg;
		const color = colorOf(leg), known = namesOf(leg);
		let names = known && known.length >= 2 ? known : null, here = -1;
		if (order === index) {
			here = names ? names.findIndex((name, spot) => name === where.now && (where.next == null || names[spot + 1] === where.next)) : -1;
			if (here < 0 && names) here = names.indexOf(where.now);
			if (here < 0) {
				names = [
					where.now,
					where.next,
					leg.to
				].filter((name, spot, all) => !!name && all.indexOf(name) === spot);
				here = 0;
			} else if (names) othersFrom = rows.length;
		}
		if (!names) {
			rows.push({
				kind: "leg",
				text: `${leg.type === "bus" ? tr("{line}번", { line: busLabel(leg.route) }) : lineName(leg.line)} ${shownStop(leg, leg.from)} → ${shownStop(leg, leg.to)}`,
				color
			});
			return;
		}
		if (here >= 0) at = rows.length + here;
		const last = names.length - 1;
		names.forEach((name, spot) => rows.push({
			kind: "stop",
			name: shownStop(leg, name),
			color,
			edge: edgeOf(spot, last),
			off: spot === last
		}));
	});
	if (at < 0) return null;
	rows.forEach((row, order) => {
		if (order < at && row.kind === "stop") row.off = false;
	});
	const ahead = !!where.ahead && nextIsStop(rows, at);
	if (trains) {
		const mark = (row, item) => {
			const target = rows[row];
			if (target?.kind === "stop") target.marks = [...target.marks ?? [], item];
		};
		const mineRow = ahead ? at + 1 : at;
		const share = nextIsStop(rows, at) ? where.share ?? null : null;
		let slide = share ?? 0;
		if (share !== null && ahead) slide = share - 1;
		mark(mineRow, {
			id: trains.mine,
			mine: true,
			bus: trains.bus,
			...slide ? { slide } : {}
		});
		if (othersFrom >= 0) {
			for (const other of trains.others) if (othersFrom + other.at !== mineRow) mark(othersFrom + other.at, {
				id: other.id,
				mine: false,
				bus: trains.bus,
				...other.slide ? { slide: other.slide } : {},
				...other.name ? { name: other.name } : {}
			});
		}
	}
	return {
		rows,
		at,
		ahead
	};
}
function rideOffText(rows, order) {
	const row = rows[order];
	if (row?.kind !== "stop" || !row.off) return null;
	return order < rows.length - 1 ? tr("여기서 갈아타요") : tr("여기서 내려요");
}
var nameCharEm = (char) => {
	if (/[\uac00-\ud7a3\u3131-\u318e]/.test(char)) return .86;
	if (/[0-9A-Za-z]/.test(char)) return .64;
	if (/[\s.,·:;'"()[\]\-/]/.test(char)) return .34;
	return 1;
};
function rideNameEm(name) {
	return [...name].reduce((sum, char) => sum + nameCharEm(char), 0);
}
function rideTagPx(tag) {
	return tag ? Math.ceil(rideNameEm(tag) * 12 * 1.1) + 16 + 8 : 0;
}
function ridePassedPx(list) {
	const focus = list.ahead ? list.at + 1 : list.at;
	const height = (order) => order === focus ? 72 : 40;
	const focusRow = list.rows[focus], mine = focusRow?.kind === "stop" ? focusRow.marks?.find((mark) => mark.mine) : void 0;
	const row = mine ? focus : list.at, slide = mine?.slide ?? 0;
	const step = (height(row) + height(row + Math.sign(slide))) / 2;
	let top = 0;
	for (let order = 0; order < row; order++) top += height(order);
	const spot = top + height(row) / 2 + slide * step;
	return spot > height(0) / 2 ? spot : 0;
}
function transferList(legs, index, walkS, namesOf, colorOf) {
	const previous = legs[index - 1], leg = legs[index];
	if (previous?.type !== "ride" || leg?.type !== "ride") return null;
	if (walkS <= 0) return rideList(legs, index, {
		now: leg.from,
		next: null
	}, namesOf, colorOf);
	const list = rideList(legs, index - 1, {
		now: previous.to,
		next: null
	}, namesOf, colorOf);
	if (!list) return null;
	const rows = list.rows.map((row, order) => order === list.at && row.kind === "stop" ? {
		...row,
		off: false
	} : row);
	return {
		...list,
		rows,
		walking: true
	};
}
function rideSwapAsk(name) {
	return {
		title: tr("이 열차로 바꿀까요?"),
		name: name || null,
		yes: tr("바꾸기"),
		no: tr("취소")
	};
}
function rideEndAsk() {
	return {
		title: tr("타고 가기를 끝낼까요?"),
		yes: tr("끝내기"),
		no: tr("계속 가기")
	};
}
var RIDE_END_LABEL = tr("안내 종료");
var RIDE_END_ICON = {
	route: "M7.5 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h8.5",
	dots: [[5, 19], [19, 5]],
	dotR: 2.5,
	slash: "M3 3l18 18",
	stroke: 2.2,
	gap: 3.6
};
var RIDE_NO_LOCATION_SAY = tr("위치 없이 시간표로 따라가요");
function goingAlong(track, stations) {
	const order = stations.map((id) => track.seqIds.indexOf(id)).filter((spot) => spot >= 0);
	if (order.length < 2 || order.some((spot, index) => index > 0 && spot <= order[index - 1])) return null;
	const stops = rideStops(track, stations);
	if (!stops) return null;
	if (stops.next == null) return leftStation(track, stops.now) ? null : stops;
	return track.seqIds.includes(stops.next) ? stops : null;
}
function rideTrainSpots(tracks, stations, mine) {
	const spots = [];
	for (const { id, track } of tracks) {
		if (id === mine) continue;
		const stops = goingAlong(track, stations);
		if (!stops) continue;
		const ahead = rideAhead(track, stops.now, stops.next), share = rideShare(track, stops.now, stops.next);
		const at = stations.indexOf(ahead ? stops.next : stops.now), slide = ahead ? share - 1 : share;
		if (at >= 0) spots.push({
			id,
			at,
			...slide ? { slide } : {}
		});
	}
	return spots;
}
function boardedPick(tracks, stations) {
	let best = null, coming = null;
	for (const { id, track } of tracks) {
		const stops = goingAlong(track, stations);
		if (!stops) {
			const away = comingTo(track, stations);
			if (away !== null && (!coming || away < coming.away)) coming = {
				id,
				away
			};
			continue;
		}
		if (stops.next == null) continue;
		const spot = stations.indexOf(stops.now), left = track.cum[track.seqIds.indexOf(stops.next)] - track.dist;
		if (!best || spot < best.spot || spot === best.spot && left > best.left) best = {
			id,
			spot,
			left
		};
	}
	if (coming && (!best || best.spot >= 1)) return coming.id;
	return best?.id ?? null;
}
function mapArrived(tracks, stations) {
	const board = stations[0];
	return tracks.flatMap(({ id, track }) => {
		const stops = goingAlong(track, stations);
		return stops && board !== void 0 && stops.now === board && !leftStation(track, board) ? [id] : [];
	});
}
function comingTo(track, stations) {
	const board = stations[0], next = stations[1];
	if (board === void 0 || next === void 0) return null;
	const at = track.seqIds.indexOf(board), previous = track.seqIds[at - 1];
	if (at < 1 || previous === void 0 || track.seqIds.indexOf(next) <= at || reached(track, board) || !reached(track, previous)) return null;
	return track.cum[at] - track.dist;
}
var RING_SWAP_STATION = "성수";
function ringEnded(track, stations, ringId) {
	const at = stations.indexOf(ringId);
	return !!track && at >= 0 && at < stations.length - 1 && track.seqIds[track.seqIds.length - 1] === ringId && reached(track, ringId);
}
function ringSuccessor(tracks, stations, ringId, seen) {
	const rest = stations.slice(Math.max(0, stations.indexOf(ringId)));
	return boardedPick(tracks.filter(({ id }) => !seen.has(id)), rest);
}
function ringSwapAhead(track, fromId, nameOf) {
	const last = track.seqIds[track.seqIds.length - 1];
	return last !== void 0 && !track.seqIds.includes(fromId) && nameOf(last) === "성수";
}
function nextIsStop(rows, at) {
	const now = rows[at], next = rows[at + 1];
	return now?.kind === "stop" && next?.kind === "stop" && now.edge !== "last";
}
function edgeOf(spot, last) {
	if (spot === 0) return "first";
	return spot === last ? "last" : null;
}
function rideSub(legs, index, stopsLeft, where = null, arrives = null) {
	const leg = legs[index], parts = where ? [tr("지금 {place}", { place: shownStop(leg, where.now) })] : [];
	if (stopsLeft <= 1) return [...parts, leg.type === "bus" ? tr("다음 정류장에서 내려요") : tr("다음 역에서 내려요")].join(" · ");
	if (where?.next) parts.push(tr("다음 {place}", { place: shownStop(leg, where.next) }));
	return [
		...parts,
		tr("{n}정거장", { n: stopsLeft }),
		arrives ?? leg.arrives
	].join(" · ");
}
function doneParts(toName, now, startedMs) {
	const pad = (value) => String(value).padStart(2, "0");
	return {
		to: goalLabel(toName),
		time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
		took: minutes((+now - startedMs) / 1e3)
	};
}
function rideEndSpot(legs, stationSpot) {
	for (let index = legs.length - 1; index >= 0; index--) {
		const leg = legs[index];
		if (leg.type === "ride") {
			const id = leg.stations.at(-1), spot = id === void 0 ? null : stationSpot(id);
			if (spot) return spot;
			continue;
		}
		const end = leg.path?.at(-1);
		if (end) return end;
	}
	return null;
}
function doneSub(toName, now, startedMs) {
	const { to, time, took } = doneParts(toName, now, startedMs);
	return `${to} · ${time} · ${tr("{n}분 걸렸어요", { n: took })}`;
}
var gapAt = (cum, index) => Math.abs((cum[index + 1] ?? cum[index]) - (cum[index - 1] ?? cum[index])) / 2 || 1;
function reached({ seqIds, cum, dist }, stationId) {
	const index = seqIds.indexOf(stationId);
	return index >= 0 && dist >= cum[index] - gapAt(cum, index) * .03;
}
function leftStation({ seqIds, cum, dist }, stationId) {
	const index = seqIds.indexOf(stationId);
	if (index < 0) return seqIds.length > 0 && dist >= (cum[0] ?? 0);
	return dist > cum[index] + gapAt(cum, index) * .1;
}
function rideStops(track, stations) {
	const first = stations.findIndex((id) => track.seqIds.includes(id));
	if (first < 0) return null;
	let now = first > 0 ? stations[first - 1] : null;
	for (const id of stations.slice(first)) {
		if (!track.seqIds.includes(id) || !reached(track, id)) return now == null ? null : {
			now,
			next: id
		};
		now = id;
	}
	return now == null ? null : {
		now,
		next: null
	};
}
function rideShare({ seqIds, cum, dist }, nowId, nextId) {
	const from = nextId == null ? -1 : seqIds.indexOf(nowId), to = nextId == null ? -1 : seqIds.indexOf(nextId);
	if (from < 0 || to <= from) return 0;
	const start = cum[from], span = cum[to] - start;
	return span > 0 ? Math.min(1, Math.max(0, (dist - start) / span)) : 0;
}
function rideAhead(track, nowId, nextId) {
	if (nextId == null || !leftStation(track, nowId)) return false;
	const from = track.seqIds.indexOf(nowId), to = track.seqIds.indexOf(nextId);
	return from >= 0 && to > from;
}
function stopsLeft({ seqIds, cum, dist }, stations) {
	const goal = seqIds.indexOf(stations[stations.length - 1]);
	if (goal < 0) return null;
	let count = 0;
	for (let index = 0; index <= goal; index++) if (cum[index] > dist + gapAt(cum, index) * .03) count++;
	return count;
}
function stopsLeftByTime(leg, now) {
	const start = hm(leg.departs), span = (hm(leg.arrives) - start + 1440) % 1440 || 1, since = (now.getHours() * 60 + now.getMinutes() - start + 1440) % 1440;
	const gone = since < 720 ? since : 0;
	return Math.max(1, Math.ceil(leg.stops * (1 - Math.min(1, gone / span))));
}
function legOverByTime(legs, index, now, planArrives) {
	const leg = legs[index], next = legs[index + 1], nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
	const passed = (time, less = 0) => {
		const at = hm(time) - less;
		return (nowMin - at + 1440) % 1440 < 720;
	};
	if (!leg) return true;
	if (leg.type !== "walk") return passed(leg.arrives);
	if (!next) return passed(planArrives);
	if (next.type === "walk") return false;
	return passed(next.departs, next.wait / 60);
}
function walkOverByTime(legs, index, now, planArrives, walkSinceMs) {
	if (!legOverByTime(legs, index, now, planArrives)) return false;
	const leg = legs[index];
	if (leg?.type !== "walk" || legs[index + 1] || legs[index - 1]?.type !== "ride" || !Number.isFinite(leg.seconds)) return true;
	return now.getTime() - walkSinceMs >= (leg.seconds + (walkAccessS(legs, index) ? 0 : 90)) * 1e3;
}
var BOARD_FALLBACK_MS = 45e3;
var BOARD_GIVE_UP_MS = 18e4;
var pickedLeft = (track, stationId, seen) => (seen || track.seqIds.includes(stationId)) && leftStation(track, stationId);
var pickedArrived = ({ zeroSinceMs, pickedDueS, track, stationId }) => !!zeroSinceMs || pickedDueS !== null && pickedDueS <= 0 || !!track && reached(track, stationId) && !leftStation(track, stationId);
var LOST_FIX_MS = 3e4;
var lostUnderground = ({ nowMs, lastFixMs, stationM, exitM = null }) => !!lastFixMs && nowMs - lastFixMs > 3e4 && (stationM !== null && stationM <= 150 || atExit(exitM));
var atExit = (exitM) => exitM !== null && exitM <= 50;
var nearestM = (spot, points) => points.reduce((best, point) => {
	const away = metres(spot, point);
	return best === null || away < best ? away : best;
}, null);
var nearBoarding = ({ goalM, stationM, exitM }) => goalM <= 100 || stationM !== null && stationM <= 100 || atExit(exitM);
var walkedToBoarding = ({ goalM, stationM, exitM }) => goalM <= 30 || stationM !== null && stationM <= 30 || exitM !== null && exitM <= 20;
var farFromBoarding = ({ goalM, stationM, exitM }, accuracy) => stationM !== null && stationM - accuracy > 150 && goalM - accuracy > 50 && (exitM === null || exitM - accuracy > 50);
var boardingAway = (spot, boarding) => boarding ? {
	stationM: boarding.station ? metres(spot, boarding.station) : null,
	exitM: nearestM(spot, boarding.exits)
} : {
	stationM: null,
	exitM: null
};
function walkStepJudge({ spot, last, path, hasNext, boarding, nearSince, nowMs }) {
	if (path.length < 2) return {
		advance: false,
		nearSince
	};
	if (!spot) {
		if (!last) return {
			advance: false,
			nearSince
		};
		const { stationM, exitM } = boardingAway(last.spot, boarding);
		return lostUnderground({
			nowMs,
			lastFixMs: last.t,
			stationM,
			exitM
		}) ? {
			advance: true,
			why: "lost",
			leftM: 0,
			atMs: last.t
		} : {
			advance: false,
			nearSince
		};
	}
	const goalM = metres(spot, path[path.length - 1]), { stationM, exitM } = boardingAway(spot, boarding);
	if (!(hasNext ? walkedToBoarding({
		goalM,
		stationM,
		exitM
	}) : goalM <= 30)) return {
		advance: false,
		nearSince: 0
	};
	const since = nearSince || nowMs;
	return nowMs - since >= 5e3 ? {
		advance: true,
		why: "near",
		leftM: Math.min(goalM, exitM ?? Infinity),
		atMs: nowMs
	} : {
		advance: false,
		nearSince: since
	};
}
var waitStillHere = (spot, goal, boarding, accuracy) => {
	const { stationM, exitM } = boardingAway(spot, boarding);
	return !farFromBoarding({
		goalM: metres(spot, goal),
		stationM,
		exitM
	}, accuracy);
};
function arriveOutcome(walkS, arrived, runS = 0) {
	if (!arrived) return null;
	return walkS <= runS ? "board" : "missed";
}
function waitNote({ dueS, walkS, arrived, outcome, place }) {
	const parts = [];
	if (dueS !== null && Number.isFinite(dueS)) parts.push(`도착 예정 ${(Math.max(0, dueS) / 60).toFixed(1)}분`);
	if (Number.isFinite(walkS)) parts.push(`걸어갈 시간 ${Math.round(walkS)}초`);
	if (arrived !== null) parts.push(`${place}에 ${arrived ? "있음" : "없음"}`);
	if (outcome) parts.push(`판정 ${outcome}`);
	return parts.join(" · ");
}
function arrivedEarly(rows, walkS, station) {
	if (walkS <= 60) return [];
	const name = station.replace(/\([^)]*\)/g, "").trim();
	return rows.flatMap((row) => row.trainNo && (row.message === `${name} 도착` || row.message === `${name} 진입`) ? [row.trainNo] : []);
}
function stillComing(rows, guessed, walkS, station) {
	if (walkS > 60 || !guessed.size) return [];
	const name = station.replace(/\([^)]*\)/g, "").trim(), here = [
		`${name} 도착`,
		`${name} 진입`,
		`${name} 출발`
	];
	return rows.flatMap((row) => row.trainNo && guessed.has(row.trainNo) && !here.includes(row.message) ? [row.trainNo] : []);
}
function stayedFixes(count, track, nextId, atBoarding) {
	if (!track || nextId === void 0 || !atBoarding) return 0;
	return reached(track, nextId) || leftStation(track, nextId) ? count + 1 : 0;
}
var leftBehind = (count) => count >= 3;
function boardNow({ nowMs, zeroSinceMs, trainLeft, pickedDueS, trainGone, pickedMissing = false, pickedComing = false, listLength, listFresh, departsPassed }) {
	if (trainLeft && !(pickedDueS !== null && pickedDueS > 60) || trainGone) return true;
	if (zeroSinceMs && (trainLeft !== null ? nowMs - zeroSinceMs >= 18e4 : nowMs - zeroSinceMs >= 45e3)) return true;
	return !pickedComing && (!listLength || !listFresh || pickedMissing) && departsPassed;
}
function rideOver(track, stations, timeOver, longOver, sawLeg) {
	const toId = stations[stations.length - 1];
	if (!track || toId === void 0) return timeOver;
	if (track.seqIds.includes(toId)) return reached(track, toId);
	if (track.seqIds.some((id) => stations.includes(id))) return longOver;
	return sawLeg && track.seqIds.length > 0 || timeOver;
}
var offTrainFixes = (count, { stationM, exitM, trainM }) => nearBoarding({
	goalM: Infinity,
	stationM,
	exitM
}) && (trainM === null || trainM > 100) ? count + 1 : 0;
var gotOff = (count) => count >= 3;
var bareName = (name) => name.replace(/\(.*?\)/g, "").trim().replace(/역$/, "");
function arrivalFits(row, leg, trainSeq, nameOf) {
	if (row.line !== leg.line || row.direction !== leg.direction) return false;
	const toId = leg.stations[leg.stations.length - 1], onLeg = new Set(leg.stations);
	if (trainSeq && toId !== void 0) {
		const start = trainSeq.findIndex((id) => onLeg.has(id) && id !== toId);
		let offRun = 0;
		if (start >= 0) for (const id of trainSeq.slice(start)) {
			if (id === toId) {
				offRun = 0;
				break;
			}
			offRun = onLeg.has(id) ? 0 : offRun + 1;
		}
		if (offRun > 4) return false;
	}
	if (!row.destination) return true;
	const destination = bareName(row.destination);
	if (row.line === "2호선" && destination === "성수") return true;
	return !leg.stations.slice(0, -1).some((id) => {
		const name = nameOf(id);
		return !!name && bareName(name) === destination;
	});
}
function clockMs(time, nowMs) {
	const now = new Date(nowMs), at = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() + hm(time) * 6e4;
	const gap = at - nowMs;
	if (gap > 432e5) return at - 864e5;
	return gap < -432e5 ? at + 864e5 : at;
}
function alightMs(news, stations, hopS, nowMs) {
	const wait = {
		"진입": 25 + news.standS,
		"도착": news.standS,
		"출발": 0,
		"전역출발": 0
	}[news.status], at = stations.indexOf(news.station);
	if (news.express || !Number.isFinite(news.atMs) || wait === void 0 || at < 0) return null;
	const event = Math.min(news.atMs, nowMs), first = at - (news.status === "전역출발" ? 1 : 0);
	if (first < 0) return null;
	if (first === stations.length - 1) return news.status === "진입" ? Math.max(nowMs, event + 25e3) : event;
	let leaveMs = event + wait * 1e3, restS = 0;
	if (news.status === "도착" && news.departsAtMs !== null) leaveMs = Math.max(leaveMs, news.departsAtMs);
	for (let index = first; index < stations.length - 1; index++) {
		const hop = hopS(stations[index], stations[index + 1]);
		if (hop === null) return null;
		if (index === first) leaveMs += hop * 1e3;
		else restS += hop;
	}
	return Math.max(nowMs, leaveMs) + restS * 1e3;
}
var ALIGHT_SAME_MS = 6e4;
var nextAlightMs = (keptMs, freshMs) => Math.abs(freshMs - keptMs) < 6e4 ? keptMs : freshMs;
var ALIGHT_STALE_MS = 18e4;
function clockText(atMs) {
	const at = new Date(atMs), pad = (value) => String(value).padStart(2, "0");
	return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
}
function alightPlanMs(leg, boardMs) {
	const spanMs = (hm(leg.arrives) - hm(leg.departs) + 1440) % 1440 * 6e4, stops = Math.max(1, leg.stops);
	return boardMs + spanMs * (stops - 1) / stops;
}
function boardAlertText(leg) {
	return leg.type === "bus" ? {
		title: `🚌 ${tr("{line} 버스가 곧 와요", { line: busLabel(leg.route) })}`,
		body: ""
	} : {
		title: `🚇 ${tr("{line} {place} 방면 열차가 곧 와요", {
			line: lineName(leg.line),
			place: stationName(leg.to)
		})}`,
		body: tr("탈 준비하세요")
	};
}
function alightAlertText(leg) {
	return {
		title: leg.type === "bus" ? `🚌 ${tr("다음 정류장 {place}에서 내리세요", { place: shownStop(leg, leg.to) })}` : `🚇 ${tr("다음 역 {place}에서 내리세요", { place: shownStop(leg, leg.to) })}`,
		body: ""
	};
}
function rideAlerts({ legs, index, step, nowMs, tries, boardAtMs, boardedMs, leaveAtMs, stopsLeft }) {
	const leg = legs[index];
	if (!leg || leg.type === "walk") return [];
	const alerts = [];
	if (step === "wait" && boardAtMs !== null) alerts.push({
		id: `board:${index}:${tries}`,
		at: boardAtMs - 12e4,
		...boardAlertText(leg)
	});
	if (step === "wait" && boardAtMs === null) return alerts;
	const boardMs = (step === "ride" ? boardedMs : boardAtMs) ?? clockMs(leg.departs, nowMs);
	const last = step === "ride" && stopsLeft !== null && stopsLeft <= 1;
	alerts.push({
		id: `alight:${index}`,
		at: last ? nowMs : leaveAtMs ?? alightPlanMs(leg, boardMs),
		...alightAlertText(leg)
	});
	return alerts;
}
function dueAlerts(list, sent, fired, nowMs) {
	const out = [];
	for (const alert of list) {
		if (fired.has(alert.id)) continue;
		if (alert.at > nowMs) {
			out.push(alert);
			continue;
		}
		fired.add(alert.id);
		const was = sent.get(alert.id)?.at;
		if (was === void 0 || was > nowMs) out.push({
			...alert,
			at: nowMs
		});
	}
	return out;
}
var ALERT_MOVE_MS = 1e4;
function alertsChanged(next, sent) {
	if (next.length !== sent.size) return true;
	return next.some((alert) => {
		const was = sent.get(alert.id);
		return !was || was.text !== `${alert.title}\n${alert.body}` || Math.abs(was.at - alert.at) >= 1e4;
	});
}
export { ALERT_MOVE_MS, ALIGHT_SAME_MS, ALIGHT_STALE_MS, BOARD_FALLBACK_MS, BOARD_GIVE_UP_MS, HURRY_SHARE, LOST_FIX_MS, NEAR_HOLD_MS, REROUTE_GAP_MS, RIDE_END_ICON, RIDE_END_LABEL, RIDE_NO_LOCATION_SAY, RING_SWAP_STATION, WALK_AGAIN_MAX_S, alertsChanged, alightAlertText, alightMs, alightPlanMs, arrivalFits, arriveOutcome, arrivedEarly, boardAlertText, boardNow, boardWalkS, boardedPick, boardingAway, catchFromS, catchable, characterOf, clockMs, clockText, doneParts, doneSub, dueAlerts, farFromBoarding, freshWalk, gotOff, leftBehind, leftStation, legOverByTime, lostUnderground, mapArrived, measuredPace, metres, nearBoarding, nearestM, nextAlightMs, offFixes, offTrainFixes, onPath, onPathFrom, pathLength, pickedArrived, pickedLeft, reached, rideAhead, rideAlerts, rideEndAsk, rideEndSpot, rideFixView, rideLegState, rideList, rideNameEm, rideNextText, rideOffText, rideOver, ridePassedPx, ridePickable, ridePlanProblem, rideShare, rideSteps, rideStops, rideSub, rideSwapAsk, rideTagPx, rideTalk, rideTitle, rideTrainSpots, ringEnded, ringSuccessor, ringSwapAhead, shouldReroute, spliceWalk, splitPath, stayedFixes, stillComing, stopsLeft, stopsLeftByTime, talkKind, talkLine, transferList, transferS, waitNote, waitStillHere, waitText, waitTitle, walkAccessS, walkEnd, walkGoalMs, walkLeftM, walkLeftS, walkLengthM, walkOverByTime, walkPaceRatio, walkQuery, walkShare, walkStepJudge, walkSub, walkTitle, walkedToBoarding, walksHome };
