// web/map/crowd.mts
var CROWD_URL = "/api/crowd";
var CROWD_LEVELS = [
	"여유",
	"보통",
	"약간 붐빔",
	"붐빔"
];
var CROWD_COLORS = {
	light: [
		"#1f9d5a",
		"#d9a400",
		"#ef7a1a",
		"#e0393e"
	],
	dark: [
		"#3fd68a",
		"#ffd23f",
		"#ff9a45",
		"#ff5a5f"
	]
};
var LABEL = {
	light: {
		color: "#2b2b2b",
		halo: "rgba(255,255,255,.92)"
	},
	dark: {
		color: "#f1f1ee",
		halo: "rgba(20,21,24,.92)"
	}
};
var isLevel = (value) => Number.isInteger(value) && value >= 0 && value < CROWD_LEVELS.length;
var isRing = (value) => Array.isArray(value) && value.length >= 4 && value.every((point) => Array.isArray(point) && point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]));
var isRings = (value) => Array.isArray(value) && value.length > 0 && value.every(isRing);
function isGeometry(value) {
	if (!value || typeof value !== "object") return false;
	const { type, coordinates } = value;
	if (type === "Polygon") return isRings(coordinates);
	return type === "MultiPolygon" && Array.isArray(coordinates) && coordinates.length > 0 && coordinates.every(isRings);
}
function crowdPlaces(body) {
	if (!body?.ok || !Array.isArray(body.features)) return [];
	return body.features.filter((feature) => feature?.properties && isLevel(feature.properties.level) && isGeometry(feature.geometry));
}
function inRings(lng, lat, rings) {
	let inside = false;
	for (const ring of rings) for (let index = 0, prev = ring.length - 1; index < ring.length; prev = index++) {
		const [x1, y1] = ring[index], [x2, y2] = ring[prev];
		if (y1 > lat !== y2 > lat && lng < (x2 - x1) * (lat - y1) / (y2 - y1) + x1) inside = !inside;
	}
	return inside;
}
function contains(geometry, lng, lat) {
	return geometry.type === "Polygon" ? inRings(lng, lat, geometry.coordinates) : geometry.coordinates.some((polygon) => inRings(lng, lat, polygon));
}
function labelPoint(geometry) {
	const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
	let best = null;
	for (const rings of polygons) {
		const outer = rings[0];
		if (!outer?.length) continue;
		let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
		for (const [lng, lat] of outer) {
			west = Math.min(west, lng);
			east = Math.max(east, lng);
			south = Math.min(south, lat);
			north = Math.max(north, lat);
		}
		const area = (east - west) * (north - south);
		if (!best || area > best.area) best = {
			rings,
			south,
			north,
			area
		};
	}
	if (!best) return null;
	const lat = (best.south + best.north) / 2, cuts = [];
	for (const ring of best.rings) for (let index = 0, prev = ring.length - 1; index < ring.length; prev = index++) {
		const [x1, y1] = ring[index], [x2, y2] = ring[prev];
		if (y1 > lat !== y2 > lat) cuts.push((x2 - x1) * (lat - y1) / (y2 - y1) + x1);
	}
	cuts.sort((left, right) => left - right);
	let point = null, widest = -1;
	for (let index = 0; index + 1 < cuts.length; index += 2) {
		const width = cuts[index + 1] - cuts[index];
		if (width > widest) {
			widest = width;
			point = [(cuts[index] + cuts[index + 1]) / 2, lat];
		}
	}
	return point;
}
function crowdAt(body, lat, lng) {
	if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
	let best = null;
	for (const feature of crowdPlaces(body)) {
		const place = feature.properties;
		if (best && place.areaM2 >= best.areaM2) continue;
		if (contains(feature.geometry, lng, lat)) best = place;
	}
	return best;
}
var KST_MS = 324e5;
var kstHour = (ms) => new Date(ms + KST_MS).getUTCHours();
function crowdNowView(place) {
	if (!place) return null;
	const now = Date.parse(place.updatedAt);
	const change = place.forecast.find((item) => isLevel(item.level) && item.level !== place.level && Date.parse(item.time) > now);
	const next = change ? `${kstHour(Date.parse(change.time))}시부터 ${CROWD_LEVELS[change.level]}` : "";
	return {
		level: place.level,
		name: place.name,
		levelName: CROWD_LEVELS[place.level],
		next
	};
}
function crowdArriveView(place, arriveMs) {
	if (!place || !Number.isFinite(arriveMs)) return null;
	const hourMs = Math.round(arriveMs / 36e5) * 36e5;
	const updated = Date.parse(place.updatedAt);
	let level = null;
	if (Number.isFinite(updated) && hourMs <= Math.floor(updated / 36e5) * 36e5) level = place.level;
	else level = place.forecast.find((item) => Date.parse(item.time) === hourMs && isLevel(item.level))?.level ?? null;
	if (level === null) return null;
	return {
		level,
		hour: kstHour(hourMs),
		name: place.name,
		levelName: CROWD_LEVELS[level]
	};
}
function arrivalMs(base, leaveBy, arrives) {
	const minutes = (text) => {
		const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
		return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
	};
	const leave = minutes(leaveBy), arrive = minutes(arrives);
	if (!Number.isFinite(arrive)) return NaN;
	const local = new Date(base.getTime() + KST_MS);
	const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - KST_MS;
	const baseMinutes = local.getUTCHours() * 60 + local.getUTCMinutes();
	let days = 0;
	if (Number.isFinite(leave) && leave < baseMinutes - 720) days += 1;
	if (Number.isFinite(leave) && arrive < leave) days += 1;
	return dayStart + days * 864e5 + arrive * 6e4;
}
function look(theme) {
	const colors = CROWD_COLORS[theme];
	const color = [
		"match",
		["get", "level"],
		0,
		colors[0],
		1,
		colors[1],
		2,
		colors[2],
		colors[3]
	];
	const base = theme === "dark" ? -.04 : 0;
	return {
		color,
		fillOpacity: [
			"interpolate",
			["linear"],
			["zoom"],
			10,
			.3 + base,
			13,
			.18 + base,
			16,
			.1 + base
		],
		text: [
			"format",
			"● ",
			{ "text-color": color },
			[
				"concat",
				["get", "name"],
				" ",
				["get", "levelName"]
			],
			{}
		]
	};
}
function mapData(body) {
	return {
		type: "FeatureCollection",
		features: crowdPlaces(body).map((feature) => ({
			type: "Feature",
			geometry: feature.geometry,
			properties: {
				code: feature.properties.code,
				name: feature.properties.name,
				level: feature.properties.level,
				levelName: CROWD_LEVELS[feature.properties.level],
				size: feature.properties.areaM2
			}
		}))
	};
}
function paintedBoxes(body) {
	const boxes = [];
	for (const feature of crowdPlaces(body)) {
		if (feature.properties.level < 2) continue;
		const box = [
			Infinity,
			Infinity,
			-Infinity,
			-Infinity
		];
		const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
		for (const rings of polygons) for (const [lng, lat] of rings[0] ?? []) {
			box[0] = Math.min(box[0], lng);
			box[1] = Math.min(box[1], lat);
			box[2] = Math.max(box[2], lng);
			box[3] = Math.max(box[3], lat);
		}
		if (box[0] <= box[2]) boxes.push(box);
	}
	return boxes;
}
var anyInView = (boxes, view) => boxes.some((box) => box[0] <= view[2] && box[2] >= view[0] && box[1] <= view[3] && box[3] >= view[1]);
function pickedPlace(body, hits) {
	let code = null, smallest = Infinity;
	for (const hit of hits) if (typeof hit.size === "number" && hit.size < smallest) {
		smallest = hit.size;
		code = hit.code;
	}
	if (typeof code !== "string") return null;
	return crowdPlaces(body).find((feature) => feature.properties.code === code && feature.properties.level >= 2)?.properties ?? null;
}
function labelData(body) {
	const features = [];
	for (const feature of mapData(body).features) {
		const point = labelPoint(feature.geometry);
		if (point) features.push({
			type: "Feature",
			geometry: {
				type: "Point",
				coordinates: point
			},
			properties: feature.properties
		});
	}
	return {
		type: "FeatureCollection",
		features
	};
}
var SOURCE = "crowd";
var LABEL_SOURCE = "crowd-label";
var CROWD_LAYERS = [
	"crowd-fill",
	"crowd-line",
	"crowd-label"
];
var REFRESH_MS = 3e5;
var STALE_MS = 18e5;
var FILTER = [
	">=",
	["get", "level"],
	2
];
function createCrowdLayer({ map, fetcher, theme, onLoad, onLegend }) {
	let body = null, fetchedAt = 0, loading = null, added = false, alpha = 1, now = theme;
	let boxes = [], legend = false;
	function legendCheck() {
		const bounds = map.getBounds();
		const shown = anyInView(boxes, [
			bounds.getWest(),
			bounds.getSouth(),
			bounds.getEast(),
			bounds.getNorth()
		]);
		if (shown !== legend) {
			legend = shown;
			onLegend?.(shown);
		}
	}
	map.on("moveend", legendCheck);
	function addLayers() {
		if (added) return;
		added = true;
		const paint = look(now);
		map.addSource(SOURCE, {
			type: "geojson",
			data: mapData(body)
		});
		map.addSource(LABEL_SOURCE, {
			type: "geojson",
			data: labelData(body)
		});
		const ground = map.getLayer("bm-label-water") ? "bm-label-water" : map.getLayer("routes") ? "routes" : void 0;
		const top = map.getLayer("routes") ? "routes" : void 0;
		map.addLayer({
			id: CROWD_LAYERS[0],
			type: "fill",
			source: SOURCE,
			filter: FILTER,
			paint: {
				"fill-color": paint.color,
				"fill-opacity": paint.fillOpacity
			}
		}, ground);
		map.addLayer({
			id: CROWD_LAYERS[1],
			type: "line",
			source: SOURCE,
			filter: FILTER,
			paint: {
				"line-color": paint.color,
				"line-opacity": .75,
				"line-width": [
					"interpolate",
					["linear"],
					["zoom"],
					10,
					.6,
					14,
					1.4,
					17,
					2.2
				]
			}
		}, ground);
		map.addLayer({
			id: CROWD_LAYERS[2],
			type: "symbol",
			source: LABEL_SOURCE,
			filter: FILTER,
			minzoom: 14,
			layout: {
				"text-field": paint.text,
				"text-font": ["Noto Sans Bold"],
				"text-size": 11.5,
				"symbol-placement": "point",
				"text-padding": 6,
				"symbol-sort-key": ["get", "size"]
			},
			paint: {
				"text-color": LABEL[now].color,
				"text-halo-color": LABEL[now].halo,
				"text-halo-width": 1.6,
				"text-opacity": alpha
			}
		}, top);
	}
	function show(next) {
		body = next;
		map.getSource(SOURCE)?.setData(mapData(body));
		map.getSource(LABEL_SOURCE)?.setData(labelData(body));
		boxes = paintedBoxes(body);
		legendCheck();
	}
	function current() {
		if (body && Date.now() - fetchedAt > STALE_MS) show(null);
		return body;
	}
	function refresh() {
		if (body && Date.now() - fetchedAt < REFRESH_MS) return Promise.resolve();
		loading ??= fetcher(CROWD_URL).then((res) => res.ok ? res.json() : null).then((next) => {
			if (!next || typeof next !== "object") return;
			const fresh = next.ok && Array.isArray(next.features) ? next : null;
			fetchedAt = Date.now();
			if (fresh) {
				body = fresh;
				addLayers();
			}
			show(fresh);
			onLoad?.();
		}).catch(() => {
			current();
		}).finally(() => {
			loading = null;
		});
		return loading;
	}
	setInterval(() => {
		if (document.visibilityState === "visible") refresh();
	}, REFRESH_MS);
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") refresh();
	});
	refresh();
	return {
		get body() {
			return current();
		},
		load: refresh,
		nowAt(lat, lng) {
			return crowdNowView(crowdAt(current(), lat, lng));
		},
		arriveAt(lat, lng, arriveMs) {
			return crowdArriveView(crowdAt(current(), lat, lng), arriveMs);
		},
		tapAt(point) {
			if (!map.getLayer(CROWD_LAYERS[0])) return null;
			const hits = map.queryRenderedFeatures([point.x, point.y], { layers: [CROWD_LAYERS[0]] }).map((feature) => feature.properties);
			return crowdNowView(pickedPlace(current(), hits));
		},
		setFade(next) {
			alpha = next;
			if (map.getLayer(CROWD_LAYERS[2])) map.setPaintProperty(CROWD_LAYERS[2], "text-opacity", alpha);
		},
		setTheme(next) {
			now = next;
			if (!map.getLayer(CROWD_LAYERS[0])) return;
			const paint = look(now);
			map.setPaintProperty(CROWD_LAYERS[0], "fill-color", paint.color);
			map.setPaintProperty(CROWD_LAYERS[0], "fill-opacity", paint.fillOpacity);
			map.setPaintProperty(CROWD_LAYERS[1], "line-color", paint.color);
			map.setLayoutProperty(CROWD_LAYERS[2], "text-field", paint.text);
			map.setPaintProperty(CROWD_LAYERS[2], "text-color", LABEL[now].color);
			map.setPaintProperty(CROWD_LAYERS[2], "text-halo-color", LABEL[now].halo);
		}
	};
}
export { CROWD_COLORS, CROWD_LAYERS, CROWD_LEVELS, CROWD_URL, anyInView, arrivalMs, createCrowdLayer, crowdArriveView, crowdAt, crowdNowView, crowdPlaces, labelPoint, paintedBoxes, pickedPlace };
