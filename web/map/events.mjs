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
var PIN_IMAGE = "day-event-pin";
var PIN_SHAPE = "M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z";
var PIN_STAR = "m12 6.6 1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z";
var PIN_SCALE = 1.6;
var PIN_RATIO = 3;
var PIN_ZOOM = 13;
function pinImage() {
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
	pen.fillStyle = DOT;
	pen.fill(new Path2D(PIN_SHAPE));
	pen.shadowColor = "transparent";
	pen.lineWidth = 1.3;
	pen.lineJoin = "round";
	pen.strokeStyle = "#ffffff";
	pen.stroke(new Path2D(PIN_SHAPE));
	pen.translate(12, 9.7);
	pen.scale(1.35, 1.35);
	pen.translate(-12, -9.7);
	pen.fillStyle = "#ffffff";
	pen.fill(new Path2D(PIN_STAR));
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
				name: eventLabel(event.name)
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
		fee: event.free ? "무료" : event.fee.trim(),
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
function eventRows(body, from) {
	const rows = [];
	(body?.ok ? body.events : []).forEach((event, i) => {
		if (!Number.isFinite(event.lat) || !Number.isFinite(event.lng) || !event.name.trim()) return;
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
		walk: null
	};
}
function createEventLayer({ map, fetcher, beforeId, theme, onLoad }) {
	let body = null, fetchedAt = 0, loading = null, enabled = false, added = false, look = theme;
	const visibility = () => enabled ? "visible" : "none";
	function addLayers() {
		if (added) return;
		added = true;
		map.addSource(SOURCE, {
			type: "geojson",
			data: eventPoints(body)
		});
		const before = beforeId && map.getLayer(beforeId) ? beforeId : void 0;
		if (!map.hasImage(PIN_IMAGE)) {
			const image = pinImage();
			if (image) map.addImage(PIN_IMAGE, image, { pixelRatio: PIN_RATIO });
		}
		map.addLayer({
			id: EVENT_LAYERS[0],
			type: "circle",
			source: SOURCE,
			maxzoom: PIN_ZOOM,
			layout: { visibility: visibility() },
			paint: {
				"circle-color": DOT,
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
				"icon-image": PIN_IMAGE,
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
		setEnabled(on) {
			enabled = on;
			if (on) {
				addLayers();
				refresh();
			}
			for (const id of EVENT_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visibility());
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
export { EVENTS_URL, EVENT_LAYERS, createEventLayer, distanceText, eventCardView, eventLabel, eventModalView, eventPoints, eventRowView, eventRows, eventTapInfo };
