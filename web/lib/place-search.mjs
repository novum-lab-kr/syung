import { lang, stationName } from "../i18n/index.mjs";
import { hasHangul, romanizeKorean } from "./romanize.mjs";
import { eventWords } from "./course.mjs";
// web/lib/place-search.mts
var STATION_LIMIT = 8;
var FALLBACK_LINE_COLOR = "#52646a";
var SAME_STATION_METRES = 500;
var METRES_PER_DEGREE = 111320;
var RAD = Math.PI / 180;
var squeezed = (text) => text.replace(/\s+/g, "");
var stationQuery = (query) => query.trim().replace(/역$/, "");
var foreignWords = (text) => text.normalize("NFKC").toLowerCase().replace(/\band\b/g, " ").match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
var withoutStation = (words) => {
	const cut = (words.at(-1) ?? "").replace(/(?:station|[駅站])$/u, "");
	return [...words.slice(0, -1), ...cut ? [cut] : []];
};
var withoutParens = (name) => name.normalize("NFKC").replace(/\([^)]*\)/g, "");
var FOREIGN_MIN_LETTERS = 2;
var INSIDE_MIN_LETTERS = 3;
function foreignRank(name, wanted, latin) {
	const words = withoutStation(foreignWords(name)), whole = words.join("");
	if (whole === wanted) return 0;
	if (whole.startsWith(wanted)) return 1;
	return (latin ? wanted.length >= INSIDE_MIN_LETTERS && words.some((_, index) => words.slice(index).join("").startsWith(wanted)) : whole.includes(wanted)) ? 2 : -1;
}
function foreignStations(stations, query) {
	const wanted = withoutStation(foreignWords(query)).join(""), latin = /^[\p{Script=Latin}\p{N}]+$/u.test(wanted);
	if (!wanted || latin && wanted.length < FOREIGN_MIN_LETTERS) return [];
	return stations.map((station) => {
		const shown = stationName(station.name), ranks = [
			shown,
			withoutParens(shown),
			romanizeKorean(station.name)
		].map((name) => foreignRank(name, wanted, latin)).filter((rank) => rank >= 0);
		return {
			station,
			shown,
			rank: ranks.length ? Math.min(...ranks) : -1
		};
	}).filter(({ rank }) => rank >= 0).sort((one, other) => one.rank - other.rank || one.shown.length - other.shown.length).map(({ station }) => station);
}
function koreanStations(stations, query) {
	const wanted = stationQuery(query);
	if (!wanted) return [];
	const rank = (station) => {
		if (station.name === wanted) return 0;
		return station.name.startsWith(wanted) ? 1 : 2;
	};
	return stations.filter((station) => station.name.includes(wanted)).sort((one, other) => rank(one) - rank(other) || one.name.length - other.name.length);
}
function findStations(stations, query, colors) {
	return (lang() === "ko" || hasHangul(query) ? koreanStations(stations, query) : foreignStations(stations, query)).slice(0, STATION_LIMIT).map((station) => ({
		name: station.name,
		lat: station.lat,
		lng: station.lon,
		lines: station.lines.map((line) => ({
			name: line.name,
			color: colors[line.name] || FALLBACK_LINE_COLOR
		})),
		...station.id === void 0 ? {} : { stationId: station.id }
	}));
}
var EVENT_LIMIT = 5;
var EVENT_MIN_QUERY = 2;
function findEvents(events, query) {
	const wanted = squeezed(query).toLowerCase();
	if (Array.from(wanted).length < EVENT_MIN_QUERY) return [];
	const has = (text) => squeezed(text).toLowerCase().includes(wanted);
	const wordsOf = (event) => eventWords({
		name: event.name,
		venue: event.venue,
		fee: ""
	}, event.i18n);
	const rank = (event) => {
		const words = wordsOf(event);
		if ([event.name, words.name].some((name) => squeezed(name).toLowerCase().startsWith(wanted))) return 0;
		if (has(event.name) || has(words.name)) return 1;
		if (has(event.venue) || has(words.venue)) return 2;
		return has(event.category) ? 3 : -1;
	};
	return events.map((event, i) => ({
		event,
		i,
		rank: rank(event)
	})).filter(({ event, rank: order }) => order >= 0 && Number.isFinite(event.lat) && Number.isFinite(event.lng) && !!event.name.trim()).sort((one, other) => one.rank - other.rank || one.i - other.i).slice(0, EVENT_LIMIT).map(({ event, i }) => {
		const words = wordsOf(event);
		return {
			name: words.name,
			lat: event.lat,
			lng: event.lng,
			event: {
				i,
				kind: event.category.trim(),
				venue: words.venue
			}
		};
	});
}
function metresBetween(one, other) {
	const shrink = Math.cos((one.lat + other.lat) / 2 * RAD);
	return Math.hypot((one.lng - other.lng) * METRES_PER_DEGREE * shrink, (one.lat - other.lat) * METRES_PER_DEGREE);
}
var RAILWAY_NAMES = /* @__PURE__ */ new Set([
	"공항철도",
	"KTX",
	"SRT",
	"ITX",
	"ITX-새마을",
	"ITX-마음",
	"ITX-청춘",
	"GTX-A",
	"경부선",
	"경의선",
	"분당선",
	"수인선",
	"중앙선"
]);
function isLineName(word, station) {
	return RAILWAY_NAMES.has(word.toUpperCase()) || !!station.lines?.some((line) => line.name === word);
}
function isStationItself(place, station) {
	if (!place.name.startsWith(station.name)) return false;
	const rest = place.name.slice(station.name.length).replace(/^역/, "").trim();
	if (rest && !rest.split(/\s+/).every((word) => isLineName(word, station))) return false;
	return metresBetween(place, station) <= SAME_STATION_METRES;
}
var kindOf = (kind) => kind === "place" || kind === "address" ? { kind } : {};
function mergeHits(stationHits, places, { query = "", here = null, eventHits = [] } = {}) {
	const wanted = squeezed(query), named = (place) => wanted && squeezed(place.name).includes(wanted) ? 0 : 1;
	const away = (spot) => here ? { metres: metresBetween(here, spot) } : {};
	const others = places.filter((place) => !stationHits.some((station) => isStationItself(place, station))).sort((one, other) => named(one) - named(other));
	return [
		...stationHits,
		...eventHits.map((hit) => ({
			...hit,
			...away(hit)
		})),
		...others.map(({ name, address, lat, lng, kind }) => ({
			name,
			lat,
			lng,
			...address ? { address } : {},
			...kindOf(kind),
			...away({
				lat,
				lng
			})
		}))
	];
}
function distanceText(metres) {
	const rounded = Math.round(metres / 10) * 10;
	return rounded < 1e3 ? `${rounded}m` : `${(metres / 1e3).toFixed(1)}km`;
}
var SAME_SPOT_METRES = 30;
var sameSpot = (one, other) => metresBetween(one, other) <= SAME_SPOT_METRES;
var inkOn = (hex) => {
	const value = parseInt(String(hex).slice(1), 16);
	if (Number.isNaN(value)) return "#fff";
	const [red, green, blue] = [
		value >> 16,
		value >> 8 & 255,
		value & 255
	].map((channel) => {
		const unit = channel / 255;
		return unit <= .03928 ? unit / 12.92 : ((unit + .055) / 1.055) ** 2.4;
	});
	const light = .2126 * red + .7152 * green + .0722 * blue;
	if (1.05 / (light + .05) >= 4.5) return "#fff";
	return (light + .05) / .057 >= 4.5 ? "#141414" : "#000";
};
function sharedFromName(name, from) {
	const text = name.trim();
	return from?.kind === "place" && text && text.length <= 100 ? text : null;
}
var endName = (hit) => hit.lines && !/역$/.test(hit.name) ? `${hit.name}역` : hit.name;
var clockText = (total) => `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
function nearestFive(time) {
	const [hours = 0, minutes = 0] = time.split(":").map(Number);
	return clockText(Math.round((hours * 60 + minutes) / 5) * 5);
}
function ticketTime(leaveBy, now, tomorrow) {
	const nearest = nearestFive(leaveBy);
	if (tomorrow) return nearest;
	const [hours = 0, minutes = 0] = leaveBy.split(":").map(Number);
	const rounded = Math.round((hours * 60 + minutes) / 5) * 5, nowTotal = now.getHours() * 60 + now.getMinutes();
	return rounded <= nowTotal ? clockText(Math.floor(nowTotal / 5) * 5 + 5) : nearest;
}
function swappedEnds(names, picked, start, hereName) {
	return {
		names: {
			from: names.to,
			to: names.from
		},
		picked: {
			from: names.to === hereName ? null : picked.to,
			to: start ? {
				...start,
				name: names.from
			} : null
		}
	};
}
export { distanceText, endName, findEvents, findStations, inkOn, mergeHits, metresBetween, nearestFive, sameSpot, sharedFromName, stationQuery, swappedEnds, ticketTime };
