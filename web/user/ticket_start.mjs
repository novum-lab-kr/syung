import { metresBetween, sameSpot } from "../lib/place-search.mjs";
import { nextRideDay, quickestRoute, rideSig, routeAt, routeForTicket } from "./ticket_routes.mjs";
var PREPARED_MS = 6e4;
var PREPARED_METRES = 50;
var SAVED_TAG = "저장한 경로";
var clockMinutes = (text) => {
	const [hour = 0, minute = 0] = text.split(":").map(Number);
	return hour * 60 + minute;
};
var minutesOf = (when) => when.getHours() * 60 + when.getMinutes();
var JUST_PASSED = 1320;
var minutesUntil = (now, time) => {
	const left = (clockMinutes(time) - minutesOf(now) + 1440) % 1440;
	return left > JUST_PASSED ? 0 : left;
};
function ticketOrder(tickets, now) {
	const weekday = (now.getDay() + 6) % 7 + 1;
	const rank = (ticket) => {
		const today = !ticket.days.length || ticket.days.includes(weekday);
		return {
			ticket,
			today,
			away: today ? Math.abs(clockMinutes(ticket.depart) - minutesOf(now)) : +nextRideDay(ticket.days, ticket.depart, now)
		};
	};
	return tickets.map(rank).sort((one, other) => one.today === other.today ? one.away - other.away : one.today ? -1 : 1).map((each) => each.ticket);
}
var nearStart = (ticket, spot) => metresBetween(ticket.from, spot) <= 300;
function endsWithSaved(plans, saved) {
	const sig = rideSig(saved);
	return quickestRoute(plans.filter((plan) => rideSig(plan) === sig || sig !== "" && rideSig(plan).endsWith(`>${sig}`)));
}
function joinLegs(lead, tail) {
	const before = lead.at(-1), after = tail[0];
	if (before?.type !== "walk" || after?.type !== "walk") return [...lead, ...tail];
	const joined = {
		...after,
		seconds: before.seconds + after.seconds,
		metres: before.metres + after.metres,
		...before.path || after.path ? { path: [...before.path ?? [], ...after.path ?? []] } : {}
	};
	delete joined.road;
	return [
		...lead.slice(0, -1),
		joined,
		...tail.slice(1)
	];
}
function joinPlans(lead, tail, now) {
	const legs = joinLegs(lead.legs, tail.legs);
	return {
		...tail,
		kind: lead.kind === "walk" || lead.kind === tail.kind ? tail.kind : "mixed",
		leaveBy: lead.leaveBy,
		minutes: minutesUntil(now, tail.arrives),
		transfers: Math.max(0, legs.filter((leg) => leg.type !== "walk").length - 1),
		walkMinutes: Math.round(legs.reduce((sum, leg) => sum + (leg.type === "walk" ? leg.seconds : 0), 0) / 60),
		legs
	};
}
function savedFirst(plans, saved) {
	const others = plans.filter((plan) => plan !== saved && rideSig(plan) !== rideSig(saved));
	const more = others.length ? saved.minutes - Math.min(...others.map((plan) => plan.minutes)) : 0;
	const tags = [SAVED_TAG, ...more > 0 ? [`가장 빠른 길보다 ${more}분 더`] : []];
	return [{
		...saved,
		tag: SAVED_TAG,
		tags
	}, ...others];
}
function createTicketStart({ ask, here, stations, now = () => /* @__PURE__ */ new Date() }) {
	async function boardingSpot(ticket, saved) {
		const first = saved.legs.find((leg) => leg.type !== "walk");
		if (!first) return null;
		if (first.type === "ride") {
			const station = stations.find((each) => each.name === first.from && each.lines.some((line) => line.name === first.line));
			return station ? {
				lat: station.lat,
				lng: station.lon
			} : null;
		}
		const answer = await ask(ticket.from, ticket.to);
		const bus = (answer.ok ? endsWithSaved(answer.plans, saved) : null)?.legs.filter((leg) => leg.type !== "walk").at(-saved.legs.filter((leg) => leg.type !== "walk").length);
		const stop = bus?.type === "bus" ? bus.path[0] : void 0;
		return stop ? {
			lat: stop[1],
			lng: stop[0]
		} : null;
	}
	const direct = (ticket, spot) => !ticket.route || !rideSig(ticket.route) || nearStart(ticket, spot);
	async function firstAsk(ticket, spot) {
		if (direct(ticket, spot)) return {
			board: null,
			answer: await ask(spot, ticket.to)
		};
		const board = await boardingSpot(ticket, ticket.route);
		return {
			board,
			answer: board ? await ask(spot, board) : null
		};
	}
	let prepared = null;
	function first(ticket, spot) {
		const ready = prepared;
		if (ready && ready.ticket === ticket && +now() - ready.at < 6e4 && metresBetween(ready.spot, spot) < PREPARED_METRES && direct(ticket, ready.spot) === direct(ticket, spot)) return ready.work;
		const mine = {
			ticket,
			spot,
			at: +now(),
			work: firstAsk(ticket, spot)
		};
		prepared = mine;
		const forget = () => {
			if (prepared === mine) prepared = null;
		};
		mine.work.then(({ answer }) => {
			if (!answer?.ok) forget();
		}, forget);
		return mine.work;
	}
	async function prepare(ticket) {
		if (!ticket) return;
		const spot = await here();
		if (spot) await first(ticket, spot).catch(() => void 0);
	}
	async function viaBoarding(ticket, saved, spot) {
		const { board, answer } = await first(ticket, spot), lead = answer?.ok ? quickestRoute(answer.plans) : null;
		if (!board || !lead) return null;
		const asked = now(), at = /* @__PURE__ */ new Date(+asked + minutesUntil(asked, lead.arrives) * 6e4);
		const next = await ask(board, ticket.to, routeAt(at));
		if (!next.ok) return null;
		const { route, changed } = routeForTicket(next.plans, saved);
		return route && !changed ? joinPlans(lead, route, now()) : null;
	}
	const trip = (answer, ticket, fromSaved, saved, start = false) => ({
		answer: saved ? {
			ok: true,
			plans: savedFirst(answer.ok ? answer.plans : [], saved)
		} : answer,
		start: start && !!saved,
		missing: !!ticket.route && !saved,
		fromSaved
	});
	async function find(ticket) {
		const spot = await here();
		return {
			...await findFrom(ticket, spot),
			spot
		};
	}
	async function findFrom(ticket, spot) {
		const saved = ticket.route ?? null;
		if (!spot) {
			const answer = await ask(ticket.from, ticket.to);
			return trip(answer, ticket, true, saved && answer.ok ? endsWithSaved(answer.plans, saved) : null);
		}
		if (!saved) return trip((await first(ticket, spot)).answer, ticket, false, null);
		if (nearStart(ticket, spot)) {
			const other = sameSpot(ticket.from, spot) ? null : ask(ticket.from, ticket.to).catch(() => null);
			const mine = (await first(ticket, spot)).answer, same = mine.ok ? routeForTicket(mine.plans, saved) : null;
			if (same?.route && !same.changed) return trip(mine, ticket, false, same.route, true);
			const fallback = await other, again = fallback?.ok ? routeForTicket(fallback.plans, saved) : null;
			if (again?.route && !again.changed) return trip(fallback, ticket, true, again.route, true);
			return trip(mine.ok || !fallback ? mine : fallback, ticket, !mine.ok && !!fallback, null);
		}
		const joined = (rideSig(saved) ? viaBoarding(ticket, saved, spot) : Promise.resolve(null)).catch(() => null);
		const answer = rideSig(saved) ? await ask(spot, ticket.to) : (await first(ticket, spot)).answer;
		return trip(answer, ticket, false, (answer.ok ? endsWithSaved(answer.plans, saved) : null) ?? await joined);
	}
	function picks(tickets) {
		const list = ticketOrder(tickets, now());
		return {
			list,
			again: () => picks(tickets),
			prepare: () => prepare(list[0]),
			find: (index) => find(list[index])
		};
	}
	return { picks };
}
export { PREPARED_MS, createTicketStart, joinPlans, nearStart, savedFirst, ticketOrder };
