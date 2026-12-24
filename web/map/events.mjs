import { lang, liveText, tr } from "../i18n/index.mjs";
import { eventText, eventWords, safeLink } from "../lib/course.mjs";
// web/map/events.mts
var wordsOf = (event) => eventWords(event, event.i18n);
var EVENTS_URL = "/api/course/events";
var SOURCE = "day-events";
var EVENT_LAYERS = [
	"day-events-dot",
	"day-events-long",
	"day-events-soon",
	"day-events-picked"
];
var REFRESH_MS = 18e5;
var DOT = "#e8467c";
var INK = "#141414";
var PAPER = "#ffffff";
var YELLOW = "#ffd400";
var EDGE = {
	light: INK,
	dark: "#f4f1e8"
};
var PLATE_IMAGE = "day-event-plate-";
var PLATE_RATIO = 3;
var LONG_ZOOM = 15;
var SOON_ZOOM = 12.5;
function plateImage(fill, edge) {
	const canvas = document.createElement("canvas"), pen = canvas.getContext("2d");
	if (!pen) return null;
	canvas.width = 40 * PLATE_RATIO;
	canvas.height = 28 * PLATE_RATIO;
	pen.scale(PLATE_RATIO, PLATE_RATIO);
	pen.fillStyle = edge;
	pen.fillRect(19, 20, 2, 8);
	pen.beginPath();
	pen.roundRect(1, 1, 38, 20, 2.5);
	pen.fillStyle = fill;
	pen.fill();
	pen.strokeStyle = edge;
	pen.lineWidth = 1.4;
	pen.stroke();
	return pen.getImageData(0, 0, canvas.width, canvas.height);
}
var PLATE_FIT = {
	pixelRatio: PLATE_RATIO,
	stretchX: [[15, 51], [69, 105]],
	stretchY: [[15, 48]],
	content: [
		12,
		9,
		108,
		57
	]
};
var UNTIL = [
	tr("일요일까지"),
	"",
	tr("화요일까지"),
	tr("수요일까지"),
	tr("목요일까지"),
	tr("금요일까지"),
	tr("토요일까지")
];
var dayOf = (text) => (/* @__PURE__ */ new Date(`${text}T00:00:00+09:00`)).getTime() / 864e5;
function eventEnd(event, today) {
	const end = event.date.split("~").at(-1)?.trim() ?? "";
	const weekday = (/* @__PURE__ */ new Date(`${today}T12:00:00+09:00`)).getUTCDay();
	const left = Math.round(dayOf(end) - dayOf(today));
	if (left === 0) return {
		rank: 0,
		when: tr("오늘까지"),
		end
	};
	if (left > 0 && left <= (7 - weekday) % 7) return {
		rank: 1,
		when: UNTIL[(weekday + left) % 7] ?? "",
		end
	};
	return {
		rank: 2,
		when: "",
		end
	};
}
var LABEL_CHARS = 8;
function eventLabel(name) {
	const chars = Array.from(name.trim());
	return chars.length <= LABEL_CHARS ? chars.join("") : `${chars.slice(0, LABEL_CHARS).join("").trimEnd()}…`;
}
var EVENT_KINDS = [
	{
		id: "all",
		name: tr("전체")
	},
	{
		id: "exhibit",
		name: tr("전시")
	},
	{
		id: "program",
		name: tr("체험")
	},
	{
		id: "stage",
		name: tr("공연")
	},
	{
		id: "film",
		name: tr("영화")
	},
	{
		id: "festival",
		name: tr("축제")
	}
];
var KIND_OF = {
	"전시/미술": "exhibit",
	"교육/체험": "program",
	"콘서트": "stage",
	"클래식": "stage",
	"국악": "stage",
	"뮤지컬/오페라": "stage",
	"연극": "stage",
	"무용": "stage",
	"독주/독창회": "stage",
	"영화": "film"
};
function eventKind(category) {
	const name = category.trim();
	if (name.startsWith("축제")) return "festival";
	return Object.hasOwn(KIND_OF, name) ? KIND_OF[name] ?? "" : "";
}
var EVENT_LOOK = {
	exhibit: {
		name: tr("전시"),
		color: "#7048e8",
		icon: [{ d: "M4 5h16v14H4z" }, {
			d: "M4 18l5.5-6 4 4 2.5-2.5 4 4.5z",
			fill: true
		}]
	},
	program: {
		name: tr("체험"),
		color: "#0c9a7a",
		icon: [{ d: "M15 4l5 5L9 20H4v-5z" }, { d: "M12.5 6.5l5 5" }]
	},
	stage: {
		name: tr("공연"),
		color: DOT,
		icon: [{ d: "M9 17V6l11-2.5v11" }, {
			d: "M9 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 14.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
			fill: true
		}]
	},
	film: {
		name: tr("영화"),
		color: "#2f5bd3",
		icon: [{ d: "M3.5 5.5h17v13h-17z" }, {
			d: "M10 8.8v6.4l5.2-3.2z",
			fill: true
		}]
	},
	festival: {
		name: tr("축제"),
		color: "#e8590c",
		icon: [{ d: "M6 21V3.5" }, {
			d: "M6 4h13l-3.5 4.5L19 13H6z",
			fill: true
		}]
	},
	etc: {
		name: tr("기타"),
		color: "#6b7280",
		icon: [{
			d: "m12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z",
			fill: true
		}]
	}
};
var eventLookId = (kind) => kind === "" || kind === "all" ? "etc" : kind;
var eventKindColor = (category) => EVENT_LOOK[eventLookId(eventKind(category))].color;
function eventKindLabel(category) {
	const shown = liveText(category);
	return category && lang() !== "ko" && shown === category && /[가-힣]/.test(category) ? eventKind(category) === "festival" ? tr("축제") : tr("기타") : shown;
}
var signName = (name) => eventLabel(name.replace(/^\s*\[[^\]]*\]\s*/, "") || name);
function eventPoints(body) {
	return {
		type: "FeatureCollection",
		features: (body?.ok ? body.events : []).flatMap((event, i) => !Number.isFinite(event.lat) || !Number.isFinite(event.lng) || !event.name.trim() ? [] : [{
			i,
			event,
			...eventEnd(event, body?.date ?? "")
		}]).sort((left, right) => left.rank - right.rank || left.end.localeCompare(right.end)).map(({ i, event, rank, when }, order) => ({
			type: "Feature",
			geometry: {
				type: "Point",
				coordinates: [event.lng, event.lat]
			},
			properties: {
				i,
				name: signName(wordsOf(event).name),
				kind: eventKind(event.category),
				order,
				rank,
				when
			}
		}))
	};
}
function eventCardView(event) {
	const words = wordsOf(event);
	return {
		name: words.name,
		kind: event.category.trim(),
		walk: "",
		event: eventText({
			...event,
			venue: words.venue,
			fee: words.fee
		}),
		link: safeLink(event.link),
		image: safeLink(event.image)
	};
}
function eventModalView(event) {
	const words = wordsOf(event);
	return {
		name: words.name,
		kind: event.category.trim(),
		venue: words.venue,
		date: event.date.trim(),
		fee: event.free ? tr("무료") : words.fee,
		link: safeLink(event.link),
		image: safeLink(event.image)
	};
}
function metresBetween(lat1, lng1, lat2, lng2) {
	const rad = Math.PI / 180, dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
	const half = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
	return 12742e3 * Math.asin(Math.min(1, Math.sqrt(half)));
}
function distanceText(metres) {
	const tens = Math.round(metres / 10) * 10;
	return tens < 1e3 ? `${Math.max(10, tens)}m` : `${(metres / 1e3).toFixed(1)}km`;
}
function eventRows(body, from, kind = "all") {
	const rows = [];
	(body?.ok ? body.events : []).forEach((event, i) => {
		if (!Number.isFinite(event.lat) || !Number.isFinite(event.lng) || !event.name.trim()) return;
		if (kind !== "all" && eventKind(event.category) !== kind) return;
		rows.push({
			i,
			event,
			metres: metresBetween(from.lat, from.lng, event.lat, event.lng)
		});
	});
	return rows.sort((left, right) => left.metres - right.metres);
}
function eventRowView(row) {
	return {
		...eventCardView(row.event),
		walk: distanceText(row.metres)
	};
}
function eventTapInfo(event) {
	return {
		name: event.name.trim(),
		category: event.category.trim(),
		venue: event.venue.trim(),
		date: event.date.trim(),
		free: event.free === true,
		fee: event.fee.trim(),
		link: safeLink(event.link),
		image: safeLink(event.image),
		walk: null,
		lat: event.lat,
		lng: event.lng
	};
}
var SOON = [
	"<",
	["get", "rank"],
	2
];
var SIGN_TEXT = [
	"case",
	SOON,
	[
		"format",
		["get", "when"],
		{ "text-color": YELLOW },
		"  ",
		{},
		["get", "name"],
		{ "text-color": PAPER }
	],
	["get", "name"]
];
function createEventLayer({ map, fetcher, beforeId, theme, onLoad }) {
	let body = null, fetchedAt = 0, loading = null, enabled = false, added = false, look = theme, kind = "all", alpha = 1, picked = -1;
	const [DOTS, LONG, SOON_SIGN, PICKED] = EVENT_LAYERS;
	const visibility = () => enabled ? "visible" : "none";
	const filterOf = (id) => {
		const parts = kind === "all" ? [] : [[
			"==",
			["get", "kind"],
			kind
		]];
		if (id === LONG) parts.push(["!", SOON]);
		if (id === SOON_SIGN) parts.push(SOON);
		if (id === PICKED) parts.push([
			"==",
			["get", "i"],
			picked
		]);
		return ["all", ...parts];
	};
	const applyFilter = () => {
		for (const id of EVENT_LAYERS) if (map.getLayer(id)) map.setFilter(id, filterOf(id));
	};
	const under = () => beforeId && map.getLayer(beforeId) ? beforeId : void 0;
	const pick = (index) => {
		picked = index;
		if (!map.getLayer(PICKED)) return;
		map.setFilter(PICKED, filterOf(PICKED));
		if (index >= 0) map.moveLayer(PICKED, under());
	};
	const FADE_PAINT = [
		[DOTS, "circle-opacity"],
		[DOTS, "circle-stroke-opacity"],
		...[
			LONG,
			SOON_SIGN,
			PICKED
		].flatMap((id) => [[id, "icon-opacity"], [id, "text-opacity"]])
	];
	const applyFade = () => {
		for (const [id, key] of FADE_PAINT) if (map.getLayer(id)) map.setPaintProperty(id, key, alpha);
	};
	const plate = (name) => `${PLATE_IMAGE}${name}-${look}`;
	const plateOf = {
		[LONG]: () => plate("long"),
		[SOON_SIGN]: () => plate("soon"),
		[PICKED]: () => [
			"case",
			SOON,
			plate("soon"),
			plate("long")
		]
	};
	function addPlates() {
		for (const [name, fill] of [["soon", INK], ["long", PAPER]]) {
			if (map.hasImage(plate(name))) continue;
			const image = plateImage(fill, name === "soon" ? EDGE[look] : INK);
			if (image) map.addImage(plate(name), image, PLATE_FIT);
		}
	}
	function addLayers() {
		if (added) return;
		added = true;
		map.addSource(SOURCE, {
			type: "geojson",
			data: eventPoints(body)
		});
		const before = under();
		addPlates();
		map.addLayer({
			id: DOTS,
			type: "circle",
			source: SOURCE,
			filter: filterOf(DOTS),
			layout: {
				visibility: visibility(),
				"circle-sort-key": [
					"-",
					0,
					["get", "order"]
				]
			},
			paint: {
				"circle-radius": [
					"case",
					SOON,
					5,
					3.6
				],
				"circle-color": [
					"case",
					SOON,
					YELLOW,
					INK
				],
				"circle-stroke-width": [
					"case",
					SOON,
					2,
					1.5
				],
				"circle-stroke-color": [
					"case",
					SOON,
					INK,
					PAPER
				]
			}
		}, before);
		const sign = (id) => ({
			visibility: visibility(),
			"icon-image": plateOf[id](),
			"icon-text-fit": "both",
			"icon-text-fit-padding": [
				2,
				4,
				2,
				4
			],
			"text-field": SIGN_TEXT,
			"text-font": ["Noto Sans Bold"],
			"text-size": [
				"case",
				SOON,
				13,
				11
			],
			"text-anchor": "bottom",
			"text-offset": [0, -1.2],
			"text-max-width": 40,
			"symbol-sort-key": ["get", "order"]
		});
		const paint = { "text-color": [
			"case",
			SOON,
			PAPER,
			INK
		] };
		map.addLayer({
			id: LONG,
			type: "symbol",
			source: SOURCE,
			minzoom: LONG_ZOOM,
			filter: filterOf(LONG),
			layout: sign(LONG),
			paint
		}, before);
		map.addLayer({
			id: SOON_SIGN,
			type: "symbol",
			source: SOURCE,
			minzoom: SOON_ZOOM,
			filter: filterOf(SOON_SIGN),
			layout: sign(SOON_SIGN),
			paint
		}, before);
		map.addLayer({
			id: PICKED,
			type: "symbol",
			source: SOURCE,
			filter: filterOf(PICKED),
			layout: {
				...sign(PICKED),
				"icon-allow-overlap": true,
				"text-allow-overlap": true
			},
			paint
		}, before);
		if (alpha !== 1) applyFade();
	}
	function refresh() {
		if (!(!body || Date.now() - fetchedAt > REFRESH_MS)) return Promise.resolve();
		loading ??= fetcher(EVENTS_URL).then((res) => res.ok ? res.json() : null).then((next) => {
			if (next?.ok && Array.isArray(next.events)) {
				body = next;
				fetchedAt = Date.now();
				pick(-1);
				map.getSource(SOURCE)?.setData(eventPoints(body));
				onLoad?.();
			}
		}).catch(() => {}).finally(() => {
			loading = null;
		});
		return loading;
	}
	return {
		get enabled() {
			return enabled;
		},
		get body() {
			return body;
		},
		load: refresh,
		get kind() {
			return kind;
		},
		setKind(next) {
			kind = next;
			picked = -1;
			applyFilter();
		},
		setEnabled(on) {
			enabled = on;
			if (on) {
				addLayers();
				refresh();
			} else pick(-1);
			for (const id of EVENT_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visibility());
		},
		setFade(next) {
			alpha = next;
			applyFade();
		},
		setTheme(next) {
			look = next;
			if (!added) return;
			addPlates();
			for (const id of [
				LONG,
				SOON_SIGN,
				PICKED
			]) map.setLayoutProperty(id, "icon-image", plateOf[id]());
		},
		choose(event) {
			pick(event && body ? body.events.indexOf(event) : -1);
		},
		pickAt(point) {
			if (!enabled || !body || !map.getLayer(EVENT_LAYERS[0])) return null;
			const box = [[point.x - 10, point.y - 10], [point.x + 10, point.y + 10]];
			const hit = map.queryRenderedFeatures(box, { layers: [...EVENT_LAYERS] })[0];
			const index = Number(hit?.properties?.i);
			return Number.isInteger(index) ? body.events[index] ?? null : null;
		}
	};
}
export { EVENTS_URL, EVENT_KINDS, EVENT_LAYERS, EVENT_LOOK, createEventLayer, distanceText, eventCardView, eventEnd, eventKind, eventKindColor, eventKindLabel, eventLabel, eventLookId, eventModalView, eventPoints, eventRowView, eventRows, eventTapInfo, wordsOf };
