import { tr } from "../i18n/index.mjs";
import { eventText, safeLink } from "../lib/course.mjs";
// web/map/events.mts
var EVENTS_URL = "/api/course/events";
var SOURCE = "day-events";
var EVENT_LAYERS = [
	"day-events-dot",
	"day-events-name",
	"day-events-pin"
];
var REFRESH_MS = 18e5;
var DOT = "#e8467c";
var PIN_IMAGE = "day-event-pin-";
var PIN_SHAPE = "M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z";
var PIN_SCALE = 1.6;
var PIN_RATIO = 3;
var PIN_ZOOM = 13;
var ICON_IN_PIN = 7.6;
function pinImage(look) {
	const { color, icon } = EVENT_LOOK[look];
	const width = 15 * PIN_SCALE, height = 19 * PIN_SCALE;
	const canvas = document.createElement("canvas");
	canvas.width = Math.round(width * PIN_RATIO);
	canvas.height = Math.round(height * PIN_RATIO);
	const pen = canvas.getContext("2d");
	if (!pen) return null;
	pen.scale(PIN_RATIO * PIN_SCALE, PIN_RATIO * PIN_SCALE);
	pen.translate(-4.5, -2.6);
	pen.shadowColor = "rgba(0,0,0,.28)";
	pen.shadowBlur = 1.2 * PIN_RATIO;
	pen.shadowOffsetY = .4;
	pen.fillStyle = color;
	pen.fill(new Path2D(PIN_SHAPE));
	pen.shadowColor = "transparent";
	pen.lineWidth = 1.3;
	pen.lineJoin = "round";
	pen.strokeStyle = "#ffffff";
	pen.stroke(new Path2D(PIN_SHAPE));
	pen.translate(12, 10);
	pen.scale(ICON_IN_PIN / 24, ICON_IN_PIN / 24);
	pen.translate(-12, -12);
	pen.strokeStyle = pen.fillStyle = "#ffffff";
	pen.lineWidth = 2.6;
	pen.lineCap = "round";
	for (const part of icon) {
		const path = new Path2D(part.d);
		if (part.fill) {
			pen.fill(path);
			pen.stroke(path);
		} else pen.stroke(path);
	}
	return pen.getImageData(0, 0, canvas.width, canvas.height);
}
var LABEL = {
	light: {
		color: "#141414",
		halo: "#ffffff"
	},
	dark: {
		color: "#f4f1e8",
		halo: "#141414"
	}
};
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
function eventKindCounts(body) {
	const counts = {
		all: 0,
		exhibit: 0,
		program: 0,
		stage: 0,
		film: 0,
		festival: 0
	};
	for (const feature of eventPoints(body).features) {
		counts.all += 1;
		const kind = feature.properties.kind;
		if (kind) counts[kind] += 1;
	}
	return counts;
}
function eventPoints(body) {
	const features = [];
	(body?.ok ? body.events : []).forEach((event, i) => {
		if (!Number.isFinite(event.lat) || !Number.isFinite(event.lng) || !event.name.trim()) return;
		features.push({
			type: "Feature",
			geometry: {
				type: "Point",
				coordinates: [event.lng, event.lat]
			},
			properties: {
				i,
				name: eventLabel(event.name),
				kind: eventKind(event.category)
			}
		});
	});
	return {
		type: "FeatureCollection",
		features
	};
}
function eventCardView(event) {
	return {
		name: event.name.trim(),
		kind: event.category.trim(),
		walk: "",
		event: eventText(event),
		link: safeLink(event.link),
		image: safeLink(event.image)
	};
}
function eventModalView(event) {
	return {
		name: event.name.trim(),
		kind: event.category.trim(),
		venue: event.venue.trim(),
		date: event.date.trim(),
		fee: event.free ? tr("무료") : event.fee.trim(),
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
var LOOK_OF = [
	"case",
	[
		"==",
		["get", "kind"],
		""
	],
	"etc",
	["get", "kind"]
];
var LOOK_COLOR = [
	"match",
	LOOK_OF,
	...Object.entries(EVENT_LOOK).flatMap(([id, look]) => [id, look.color]),
	DOT
];
var LOOK_IMAGE = [
	"concat",
	PIN_IMAGE,
	LOOK_OF
];
function createEventLayer({ map, fetcher, beforeId, theme, onLoad }) {
	let body = null, fetchedAt = 0, loading = null, enabled = false, added = false, look = theme, kind = "all", alpha = 1;
	const visibility = () => enabled ? "visible" : "none";
	const filter = () => kind === "all" ? null : [
		"==",
		["get", "kind"],
		kind
	];
	const applyFilter = () => {
		for (const id of EVENT_LAYERS) if (map.getLayer(id)) map.setFilter(id, filter());
	};
	const FADE_PAINT = [
		[EVENT_LAYERS[0], "circle-opacity"],
		[EVENT_LAYERS[0], "circle-stroke-opacity"],
		[EVENT_LAYERS[2], "icon-opacity"],
		[EVENT_LAYERS[1], "text-opacity"]
	];
	const applyFade = () => {
		for (const [id, key] of FADE_PAINT) if (map.getLayer(id)) map.setPaintProperty(id, key, alpha);
	};
	function addLayers() {
		if (added) return;
		added = true;
		map.addSource(SOURCE, {
			type: "geojson",
			data: eventPoints(body)
		});
		const before = beforeId && map.getLayer(beforeId) ? beforeId : void 0;
		for (const id of Object.keys(EVENT_LOOK)) if (!map.hasImage(PIN_IMAGE + id)) {
			const image = pinImage(id);
			if (image) map.addImage(PIN_IMAGE + id, image, { pixelRatio: PIN_RATIO });
		}
		map.addLayer({
			id: EVENT_LAYERS[0],
			type: "circle",
			source: SOURCE,
			maxzoom: PIN_ZOOM,
			layout: { visibility: visibility() },
			paint: {
				"circle-color": LOOK_COLOR,
				"circle-radius": [
					"interpolate",
					["linear"],
					["zoom"],
					10,
					4,
					14,
					7,
					17,
					9
				],
				"circle-stroke-color": "#ffffff",
				"circle-stroke-width": 2
			}
		}, before);
		map.addLayer({
			id: EVENT_LAYERS[2],
			type: "symbol",
			source: SOURCE,
			minzoom: PIN_ZOOM,
			layout: {
				visibility: visibility(),
				"icon-image": LOOK_IMAGE,
				"icon-anchor": "bottom",
				"icon-size": [
					"interpolate",
					["linear"],
					["zoom"],
					PIN_ZOOM,
					.8,
					17,
					1.1
				],
				"icon-allow-overlap": true,
				"icon-ignore-placement": true
			}
		}, before);
		map.addLayer({
			id: EVENT_LAYERS[1],
			type: "symbol",
			source: SOURCE,
			minzoom: 14,
			layout: {
				visibility: visibility(),
				"text-field": ["get", "name"],
				"text-font": ["Noto Sans Bold"],
				"text-size": 12,
				"text-anchor": "top",
				"text-offset": [0, .25],
				"text-max-width": 9,
				"text-optional": true
			},
			paint: {
				"text-color": LABEL[look].color,
				"text-halo-color": LABEL[look].halo,
				"text-halo-width": 1.6
			}
		}, before);
		if (kind !== "all") applyFilter();
		if (alpha !== 1) applyFade();
	}
	function refresh() {
		if (!(!body || Date.now() - fetchedAt > REFRESH_MS)) return Promise.resolve();
		loading ??= fetcher(EVENTS_URL).then((res) => res.ok ? res.json() : null).then((next) => {
			if (next?.ok && Array.isArray(next.events)) {
				body = next;
				fetchedAt = Date.now();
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
			applyFilter();
		},
		setEnabled(on) {
			enabled = on;
			if (on) {
				addLayers();
				refresh();
			}
			for (const id of EVENT_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visibility());
		},
		setFade(next) {
			alpha = next;
			applyFade();
		},
		setTheme(next) {
			look = next;
			if (!map.getLayer(EVENT_LAYERS[1])) return;
			map.setPaintProperty(EVENT_LAYERS[1], "text-color", LABEL[look].color);
			map.setPaintProperty(EVENT_LAYERS[1], "text-halo-color", LABEL[look].halo);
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
export { EVENTS_URL, EVENT_KINDS, EVENT_LAYERS, EVENT_LOOK, createEventLayer, distanceText, eventCardView, eventKind, eventKindColor, eventKindCounts, eventLabel, eventLookId, eventModalView, eventPoints, eventRowView, eventRows, eventTapInfo };
