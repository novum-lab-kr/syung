import { lang } from "../i18n/index.mjs";
import { latinBaseFeatures, latinPoiFeatures } from "../lib/romanize.mjs";
import { nameReader } from "../lib/place-name.mjs";
import { afterTurn } from "../ui/heading_up.mjs";
import { linesText, linesWidth, withLines } from "../lib/label-lines.mjs";
import { buildingHeightExpr } from "./building_props.mjs";
import { addBuildingNames, addBuildingSource } from "./buildings.mjs";
import { ROAD_SOURCE, addRoadSource } from "./real_roads.mjs";
import { buildRoadTileOff, mergeBuildingTilesOff } from "./tile_jobs.mjs";
import { OSM_ICON_EXPR, SHOP_COLOR, SHOP_GLYPH, osmKind, shopIcon } from "./shop_kinds.mjs";
import { addShopLayer, bigPoiFilter, buildingNameFilter, osmShopFilter } from "./shops.mjs";
import { addSidewalkLayer } from "./sidewalks.mjs";
// web/map/layers.mts
function placeNameKeys(code) {
	if (code === "ko") return ["name:ko"];
	return [
		...code === "zh-Hans" || code === "zh-Hant" ? [`name:${code}`, "name:zh"] : code === "en" ? [] : [`name:${code}`],
		"name:en",
		"name:latin"
	];
}
function registerTransitLayers({ map, shapesReady, buildLineFeatures, buildStationFeatures, basicRouteCache, rebuildLabels, stationNames, STATION_WIDTH_STOPS, PHONE, signCollisionLayout, live }) {
	let labelsStale = false;
	map.addSource("routes", {
		type: "geojson",
		data: {
			type: "FeatureCollection",
			features: buildLineFeatures()
		}
	});
	shapesReady.then(() => {
		map.getSource("routes").setData({
			type: "FeatureCollection",
			features: buildLineFeatures()
		});
		map.getSource("stations").setData({
			type: "FeatureCollection",
			features: buildStationFeatures()
		});
		rebuildLabels();
		map.triggerRepaint();
	});
	map.on("zoom", () => {
		if (live.track.kind !== "ground") return;
		let changed = false;
		for (const [key, t] of basicRouteCache) {
			const [line, a, b] = key.split(":");
			if (t.zoom && t.zoom !== map.getZoom()) {
				changed = true;
				break;
			}
		}
		if (!changed) return;
		map.getSource("routes").setData({
			type: "FeatureCollection",
			features: buildLineFeatures()
		});
		map.getSource("stations").setData({
			type: "FeatureCollection",
			features: buildStationFeatures()
		});
		labelsStale = true;
	});
	map.on("zoomend", () => {
		if (labelsStale) {
			labelsStale = false;
			rebuildLabels();
		}
	});
	map.addLayer({
		id: "routes",
		type: "line",
		source: "routes",
		layout: {
			"line-cap": "round",
			"line-join": "round"
		},
		paint: {
			"line-color": ["get", "color"],
			"line-width": [
				"interpolate",
				["linear"],
				["zoom"],
				8,
				1.5,
				15,
				4
			],
			"line-offset": ["get", "offset"],
			"line-opacity": .9
		}
	});
	map.addSource("stations", {
		type: "geojson",
		data: {
			type: "FeatureCollection",
			features: buildStationFeatures()
		}
	});
	map.addLayer({
		id: "stations-casing",
		type: "line",
		source: "stations",
		layout: {
			"line-cap": "butt",
			"line-join": "miter"
		},
		paint: {
			"line-opacity": 0,
			"line-color": ["get", "color"],
			"line-offset": ["get", "offset"],
			"line-width": [
				"interpolate",
				["linear"],
				["zoom"],
				...STATION_WIDTH_STOPS.flat()
			]
		}
	});
	map.addLayer({
		id: "stations",
		type: "line",
		source: "stations",
		layout: {
			"line-cap": "butt",
			"line-join": "miter"
		},
		paint: {
			"line-opacity": 0,
			"line-color": ["get", "color"],
			"line-offset": ["get", "offset"],
			"line-width": [
				"interpolate",
				["linear"],
				["zoom"],
				...STATION_WIDTH_STOPS.map(([z, w]) => [z, Math.max(1, w - 4)]).flat()
			]
		}
	});
	map.addLayer(stationNames);
	map.addSource("station-labels", {
		type: "geojson",
		data: {
			type: "FeatureCollection",
			features: []
		}
	});
	{
		const R = 2;
		map.addImage("station-sign", {
			width: 64,
			height: 64,
			data: new Uint8Array(2048 * R * 4)
		}, {
			pixelRatio: R,
			stretchX: [[0, 64]],
			stretchY: [[0, 64]],
			content: [
				0,
				0,
				64,
				64
			]
		});
	}
	const SIGN_LAYOUT = {
		"text-font": ["Noto Sans Bold"],
		"text-size": [
			"interpolate",
			["linear"],
			["zoom"],
			13,
			10,
			16,
			12.5,
			18,
			14
		],
		"symbol-sort-key": ["get", "rank"],
		...signCollisionLayout()
	};
	const SIGN_PAINT = {
		"text-color": "#141414",
		"text-halo-color": "#ffffff",
		"text-halo-width": 0,
		"text-opacity": 0,
		"icon-opacity": 0
	};
	map.addLayer({
		id: "station-labels",
		type: "symbol",
		source: "station-labels",
		minzoom: PHONE ? 12.01 : 13.01,
		layout: {
			"text-field": ["get", "ph"],
			...SIGN_LAYOUT
		},
		paint: SIGN_PAINT
	});
}
var CREDIT_MS = 5e3;
function dropCreditLater({ map, credit, cover = 0 }) {
	let covered = cover, left = CREDIT_MS, drawn = false;
	const timer = setInterval(() => {
		if (document.hidden) return;
		if (covered > 0) {
			covered -= 250;
			return;
		}
		drawn ||= !!map.getContainer().querySelector(".maplibregl-ctrl-attrib a") && !!map.getSource("ofm") && map.isSourceLoaded("ofm");
		if (!drawn || (left -= 250) > 0) return;
		clearInterval(timer);
		map.removeControl(credit);
	}, 250);
}
function registerLocationLayers({ map, geolocate, live, dotMaxzoom = 24 }) {
	map.addSource("me", {
		type: "geojson",
		data: {
			type: "FeatureCollection",
			features: []
		}
	});
	const pa = {
		"circle-pitch-alignment": "map",
		"circle-pitch-scale": "map"
	};
	map.addLayer({
		id: "me-ring",
		type: "circle",
		source: "me",
		maxzoom: dotMaxzoom,
		paint: {
			...pa,
			"circle-radius": 14,
			"circle-color": "#ffffff",
			"circle-blur": .15
		}
	});
	map.addLayer({
		id: "me-dot",
		type: "circle",
		source: "me",
		maxzoom: dotMaxzoom,
		paint: {
			...pa,
			"circle-radius": 9,
			"circle-color": "#ffd400",
			"circle-stroke-color": "#141414",
			"circle-stroke-width": 2.5
		}
	});
	geolocate.on("geolocate", (e) => {
		const { longitude: x, latitude: y } = e.coords;
		live.myLocation = [x, y];
		map.getSource("me").setData({
			type: "Feature",
			geometry: {
				type: "Point",
				coordinates: [x, y]
			},
			properties: {}
		});
	});
}
function registerExitLayers({ map, exitsReady, exitFeatures, EXIT_MINZOOM }) {
	map.addSource("exits", {
		type: "geojson",
		data: {
			type: "FeatureCollection",
			features: []
		}
	});
	for (const [image, fill] of [["exit-sign", "#ffd400"], ["exit-sign-dark", "#e3c54f"]]) {
		const R = 2, S = 52, canvas = document.createElement("canvas");
		canvas.width = S;
		canvas.height = 56;
		const paint = canvas.getContext("2d");
		paint.beginPath();
		paint.roundRect(R, R, 48, 48, 8);
		paint.fillStyle = "#141414";
		paint.fill();
		paint.beginPath();
		paint.roundRect(2.2 * R, 2.2 * R, S - 4.4 * R, S - 4.4 * R, 6);
		paint.fillStyle = fill;
		paint.fill();
		map.addImage(image, paint.getImageData(0, 0, S, 56), {
			pixelRatio: R,
			stretchX: [[20, 32]],
			stretchY: [[20, 32]],
			content: [
				10,
				8,
				42,
				44
			]
		});
	}
	map.addLayer({
		id: "exit-refs",
		type: "symbol",
		source: "exits",
		minzoom: EXIT_MINZOOM,
		layout: {
			"text-field": ["get", "ref"],
			"text-font": ["Noto Sans Bold"],
			"text-size": [
				"interpolate",
				["linear"],
				["zoom"],
				16,
				10,
				18,
				12.5
			],
			"icon-image": "exit-sign",
			"icon-text-fit": "both",
			"icon-text-fit-padding": [
				2,
				3,
				2,
				3
			],
			"icon-allow-overlap": true,
			"text-allow-overlap": true
		},
		paint: {
			"text-color": "#141414",
			"text-opacity": 0,
			"icon-opacity": 0
		}
	});
	map.moveLayer("exit-refs", "station-labels");
	exitsReady.then(() => map.getSource("exits").setData({
		type: "FeatureCollection",
		features: exitFeatures()
	}));
}
var poiKind = (props) => typeof props.kind === "string" ? shopIcon(props) : osmKind(props.class, props.subclass);
function addPoiIcons(map) {
	const R = 2, S = 32, C = S / 2;
	for (const [kind, parts] of Object.entries(SHOP_GLYPH)) {
		const canvas = document.createElement("canvas");
		canvas.width = S;
		canvas.height = S;
		const pen = canvas.getContext("2d");
		pen.beginPath();
		pen.arc(C, C, C - .5 * R, 0, Math.PI * 2);
		pen.fillStyle = SHOP_COLOR[kind];
		pen.fill();
		pen.lineWidth = R;
		pen.strokeStyle = "rgba(255,255,255,.9)";
		pen.stroke();
		pen.translate(C, C);
		pen.scale(R, R);
		pen.fillStyle = pen.strokeStyle = "#ffffff";
		pen.lineWidth = 1.3;
		pen.lineCap = "round";
		pen.lineJoin = "round";
		for (const part of parts) if (part.text) {
			pen.font = `800 ${part.size}px system-ui,sans-serif`;
			pen.textAlign = "center";
			pen.textBaseline = "middle";
			pen.fillText(part.text, 0, .4);
		} else {
			const shape = new Path2D(part.d);
			if (part.fill) pen.fill(shape, "evenodd");
			else pen.stroke(shape);
		}
		map.addImage(`poi-${kind}`, pen.getImageData(0, 0, S, S), { pixelRatio: R });
	}
}
var POI_LATIN_SOURCE = "bm-poi-latin";
var POI_LATIN_MINZOOM = 15;
var POI_EM = 8;
var BASE_EM = 10;
function followLatinPoi(map, keys) {
	const labels = /* @__PURE__ */ new Map();
	followTileNames(map, POI_LATIN_SOURCE, POI_LATIN_MINZOOM, (box) => withLines(latinPoiFeatures(map.querySourceFeatures("ofm", {
		sourceLayer: "poi",
		filter: ["has", "name"]
	}), keys, box, labels, nameReader()), "label", POI_EM));
}
var BASE_LATIN_SOURCE = "bm-base-latin";
var BASE_LATIN_LAYERS = [
	{
		kind: "place",
		layer: "place",
		minzoom: 10
	},
	{
		kind: "water",
		layer: "water_name",
		minzoom: 11
	},
	{
		kind: "road",
		layer: "transportation_name",
		minzoom: 13
	},
	{
		kind: "park",
		layer: "park",
		minzoom: 14
	}
];
var tileNameKeys = (code) => code === "ja" ? ["name:ja"] : placeNameKeys(code);
function followLatinBase(map, keys) {
	const labels = /* @__PURE__ */ new Map();
	followTileNames(map, BASE_LATIN_SOURCE, 10, (box) => BASE_LATIN_LAYERS.filter(({ minzoom }) => map.getZoom() >= minzoom).flatMap(({ kind, layer }) => {
		const own = BASE_LABEL_FILTER[kind];
		const features = latinBaseFeatures(map.querySourceFeatures("ofm", {
			sourceLayer: layer,
			filter: [
				"all",
				["has", "name:nonlatin"],
				...keys.map((key) => ["!", ["has", key]]),
				...own ? [own] : []
			]
		}), kind, box, labels, placeNameKeys(lang()), nameReader());
		return kind === "road" ? features : withLines(features, "label", BASE_EM);
	}));
}
function followTileNames(map, sourceId, minzoom, build) {
	let lastKey = "", timer = 0;
	const rebuild = () => {
		timer = 0;
		const source = map.getSource(sourceId);
		if (!source || map.getZoom() < minzoom) return;
		const bounds = map.getBounds(), padLng = (bounds.getEast() - bounds.getWest()) / 2, padLat = (bounds.getNorth() - bounds.getSouth()) / 2;
		const features = build({
			west: bounds.getWest() - padLng,
			east: bounds.getEast() + padLng,
			south: bounds.getSouth() - padLat,
			north: bounds.getNorth() + padLat
		});
		const setKey = JSON.stringify(features);
		if (setKey === lastKey) return;
		lastKey = setKey;
		source.setData({
			type: "FeatureCollection",
			features
		});
	};
	const soon = () => {
		if (!timer) timer = window.setTimeout(rebuild, 120);
	};
	const later = afterTurn(soon);
	map.on("moveend", later);
	map.on("sourcedata", (event) => {
		if (event.sourceId === "ofm" && event.isSourceLoaded) later();
	});
	soon();
}
var BASE_LABEL_FILTER = {
	road: [
		"in",
		["get", "class"],
		["literal", [
			"motorway",
			"trunk",
			"primary",
			"secondary",
			"tertiary"
		]]
	],
	place: [
		"in",
		["get", "class"],
		["literal", [
			"city",
			"town",
			"suburb",
			"quarter",
			"neighbourhood"
		]]
	]
};
var BASE_ROAD_LAYERS = [
	"bm-road-far",
	"bm-road-path",
	"bm-road-walk",
	"bm-road-alley-case",
	"bm-road-alley",
	"bm-road-case",
	"bm-road-car"
];
var MPP_Z0 = 78271.517 * Math.cos(37.5 * Math.PI / 180);
var groundPx = (meters, z) => [
	"/",
	meters,
	MPP_Z0 / 2 ** z
];
var byGround = (fn) => [
	"interpolate",
	["exponential", 2],
	["zoom"],
	13,
	fn(13),
	20,
	fn(20)
];
function addBaseRoads(L) {
	const cls = ["get", "class"], lay = {
		"line-cap": "round",
		"line-join": "round"
	};
	const cw = [
		"coalesce",
		["get", "cw"],
		[
			"match",
			cls,
			[
				"motorway",
				"trunk",
				"primary"
			],
			14,
			"secondary",
			10,
			"tertiary",
			7,
			"minor",
			5,
			3
		]
	];
	const sb = [
		"coalesce",
		["get", "sb"],
		0
	];
	const alley = [
		"all",
		[
			"in",
			cls,
			["literal", ["minor", "service"]]
		],
		[
			"==",
			sb,
			0
		]
	];
	const road = ["!", alley], alleyOnly = alley;
	const off = byGround((z) => groundPx([
		"coalesce",
		["get", "off"],
		0
	], z)), walkOff = byGround((z) => groundPx([
		"coalesce",
		["get", "co"],
		["get", "off"],
		0
	], z));
	const line = {
		type: "line",
		source: ROAD_SOURCE,
		"source-layer": "line",
		layout: lay
	};
	L({
		id: "bm-road-far",
		type: "line",
		source: "ofm",
		"source-layer": "transportation",
		maxzoom: 13,
		filter: [
			"in",
			["get", "class"],
			["literal", [
				"motorway",
				"trunk",
				"primary",
				"secondary"
			]]
		],
		paint: {
			"line-color": "#ffffff",
			"line-width": [
				"interpolate",
				["linear"],
				["zoom"],
				10,
				.8,
				13,
				2.4
			]
		}
	});
	L({
		id: "bm-road-path",
		type: "line",
		source: "ofm",
		"source-layer": "transportation",
		minzoom: 15,
		filter: [
			"all",
			[
				"in",
				["get", "class"],
				["literal", ["path", "track"]]
			],
			[
				"!=",
				[
					"coalesce",
					["get", "brunnel"],
					""
				],
				"tunnel"
			],
			[
				"!=",
				["get", "subclass"],
				"platform"
			],
			[
				"==",
				["geometry-type"],
				"LineString"
			]
		],
		layout: lay,
		paint: {
			"line-color": "#d5cebf",
			"line-width": byGround((z) => [
				"max",
				1,
				groundPx(3, z)
			])
		}
	});
	L({
		id: "bm-road-walk",
		...line,
		filter: road,
		paint: {
			"line-color": "#e2ddd3",
			"line-width": byGround((z) => [
				"max",
				1,
				groundPx([
					"+",
					cw,
					[
						"*",
						2,
						sb
					]
				], z)
			]),
			"line-offset": walkOff
		}
	});
	L({
		id: "bm-road-alley-case",
		...line,
		filter: alleyOnly,
		paint: {
			"line-color": "#d9cdb5",
			"line-width": byGround((z) => [
				"+",
				1,
				[
					"max",
					.8,
					groundPx(cw, z)
				]
			]),
			"line-offset": off
		}
	});
	L({
		id: "bm-road-alley",
		...line,
		filter: alleyOnly,
		paint: {
			"line-color": "#f3ead8",
			"line-width": byGround((z) => [
				"max",
				.8,
				groundPx(cw, z)
			]),
			"line-offset": off
		}
	});
	L({
		id: "bm-road-case",
		...line,
		filter: road,
		paint: {
			"line-color": "#b9c4c9",
			"line-width": byGround((z) => [
				"+",
				1,
				[
					"max",
					1,
					groundPx(cw, z)
				]
			]),
			"line-offset": off
		}
	});
	L({
		id: "bm-road-car",
		...line,
		filter: road,
		paint: {
			"line-color": [
				"match",
				cls,
				[
					"motorway",
					"trunk",
					"primary"
				],
				"#fff1c2",
				"#ffffff"
			],
			"line-width": byGround((z) => [
				"max",
				1,
				groundPx(cw, z)
			]),
			"line-offset": off
		}
	});
}
[...BASE_ROAD_LAYERS];
function addBasemap({ map, maplibre, buildingKind, sunShadows, PHONE, CITY_STYLE, addCityLayers, applyTheme }) {
	map.addSource("ofm", {
		type: "vector",
		url: "https://tiles.openfreemap.org/planet",
		attribution: "<a href=\"https://openmaptiles.org/\" target=\"_blank\" rel=\"noopener\">© OpenMapTiles</a> <a href=\"https://www.openstreetmap.org/copyright\" target=\"_blank\" rel=\"noopener\">© OpenStreetMap</a>"
	});
	addBuildingSource(map, maplibre, buildingKind, mergeBuildingTilesOff);
	addRoadSource(map, maplibre, buildRoadTileOff);
	const L = (o) => map.addLayer(o, "routes");
	L({
		id: "bm-landcover",
		type: "fill",
		source: "ofm",
		"source-layer": "landcover",
		filter: [
			"in",
			["get", "class"],
			["literal", ["wood", "grass"]]
		],
		paint: {
			"fill-color": "#e1eadf",
			"fill-opacity": .7
		}
	});
	L({
		id: "bm-park",
		type: "fill",
		source: "ofm",
		"source-layer": "park",
		paint: {
			"fill-color": "#dde8da",
			"fill-opacity": .8
		}
	});
	L({
		id: "bm-water",
		type: "fill",
		source: "ofm",
		"source-layer": "water",
		paint: { "fill-color": "#cfe0e8" }
	});
	L({
		id: "bm-bld",
		type: "fill",
		source: "bld",
		"source-layer": "building",
		minzoom: 15,
		paint: {
			"fill-color": "#dfe4e6",
			"fill-opacity": [
				"interpolate",
				["linear"],
				["zoom"],
				15,
				0,
				16,
				.9
			]
		}
	});
	L({
		id: "bm-bld-line",
		type: "line",
		source: "bld",
		"source-layer": "building",
		minzoom: 15,
		paint: {
			"line-color": "#b3bec7",
			"line-width": [
				"interpolate",
				["linear"],
				["zoom"],
				15,
				.4,
				17,
				1
			]
		}
	});
	map.addLayer(sunShadows, "routes");
	map.addLayer({
		id: "bm-bld3d",
		type: "fill-extrusion",
		source: "bld",
		"source-layer": "building",
		minzoom: PHONE ? 16 : 15,
		paint: {
			"fill-extrusion-color": "#d9dde0",
			"fill-extrusion-height": [
				"interpolate",
				["linear"],
				["zoom"],
				15,
				0,
				16,
				buildingHeightExpr(10)
			],
			"fill-extrusion-base": [
				"coalesce",
				["get", "render_min_height"],
				0
			],
			"fill-extrusion-opacity": .5
		}
	});
	addBaseRoads(L);
	addSidewalkLayer(map);
	try {
		addPoiIcons(map);
	} catch (err) {
		console.warn("가게 아이콘을 못 그렸다 — 이름만 보인다", err);
	}
	try {
		if (!map.getGlyphs?.()) map.setGlyphs("https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf");
	} catch {}
	const foreign = lang() !== "ko";
	const plain = foreign ? [
		"case",
		["has", "name:nonlatin"],
		"",
		["get", "name"]
	] : ["get", "name"];
	const name = [
		"coalesce",
		...tileNameKeys(lang()).map((key) => ["get", key]),
		plain
	], font = ["Noto Sans Regular"], halo = {
		"text-halo-color": "rgba(255,255,255,.9)",
		"text-halo-width": 1.4
	};
	L({
		id: "bm-rail",
		type: "line",
		source: "ofm",
		"source-layer": "transportation",
		filter: [
			"==",
			["get", "class"],
			"rail"
		],
		minzoom: 12,
		paint: {
			"line-color": "#c3cbcf",
			"line-width": 1.2,
			"line-dasharray": [3, 2]
		}
	});
	if (foreign) map.addSource(BASE_LATIN_SOURCE, {
		type: "geojson",
		data: {
			type: "FeatureCollection",
			features: []
		}
	});
	const sym = (kind, layer, minzoom, layout, paint) => {
		const id = `bm-label-${kind}`, own = BASE_LABEL_FILTER[kind], look = {
			type: "symbol",
			minzoom,
			paint: {
				...halo,
				...paint
			}
		};
		map.addLayer({
			...look,
			id,
			source: "ofm",
			"source-layer": layer,
			...own ? { filter: own } : {},
			layout: {
				"text-field": name,
				"text-font": font,
				...layout
			}
		}, "routes");
		if (foreign) map.addLayer({
			...look,
			id: `${id}-latin`,
			source: BASE_LATIN_SOURCE,
			filter: [
				"==",
				["get", "kind"],
				kind
			],
			layout: {
				"text-field": linesText("label"),
				"text-font": font,
				"text-max-width": linesWidth(BASE_EM),
				...layout
			}
		}, "routes");
	};
	sym("water", "water_name", 11, {
		"text-size": 12,
		"text-letter-spacing": .1
	}, { "text-color": "#5d8aa3" });
	sym("park", "park", 14, {
		"text-size": 11,
		"symbol-placement": "point"
	}, { "text-color": "#5f8a5a" });
	sym("road", "transportation_name", 13, {
		"text-size": [
			"interpolate",
			["linear"],
			["zoom"],
			13,
			10,
			17,
			13
		],
		"symbol-placement": "line",
		"text-max-angle": 30
	}, { "text-color": "#7a8589" });
	const BIG_POI = [
		"all",
		[
			"<=",
			["get", "rank"],
			8
		],
		[
			"in",
			["get", "class"],
			["literal", [
				"college",
				"school",
				"hospital",
				"park",
				"stadium",
				"castle",
				"monument",
				"museum",
				"townhall",
				"attraction"
			]]
		]
	];
	if (foreign) map.addSource(POI_LATIN_SOURCE, {
		type: "geojson",
		data: {
			type: "FeatureCollection",
			features: []
		}
	});
	const poiSource = foreign ? { source: POI_LATIN_SOURCE } : {
		source: "ofm",
		"source-layer": "poi"
	};
	const poiText = foreign ? linesText("label") : name;
	map.addLayer({
		id: "bm-label-shop",
		type: "symbol",
		...poiSource,
		minzoom: 16,
		filter: osmShopFilter([
			"all",
			["has", "name"],
			["!", BIG_POI],
			["!", [
				"in",
				["get", "class"],
				["literal", [
					"bus",
					"parking",
					"entrance",
					"bicycle_rental",
					"railway",
					"recycling",
					"garden",
					"playground",
					"gate",
					"toilets",
					"pitch",
					"shelter",
					"waste_basket",
					"bollard",
					"bench",
					"drinking_water"
				]]
			]]
		]),
		layout: {
			"text-field": poiText,
			"text-font": font,
			"text-size": 11,
			"text-anchor": "top",
			"text-offset": [0, .75],
			"text-max-width": linesWidth(POI_EM),
			"icon-image": [
				"concat",
				"poi-",
				OSM_ICON_EXPR
			],
			"icon-size": 1,
			"symbol-sort-key": ["get", "rank"]
		},
		paint: {
			...halo,
			"text-color": "#8a7f6d"
		}
	});
	map.addLayer({
		id: "bm-label-poi",
		type: "symbol",
		...poiSource,
		filter: bigPoiFilter(BIG_POI),
		minzoom: 15,
		layout: {
			"text-field": poiText,
			"text-font": font,
			"text-size": 11,
			"text-max-width": linesWidth(BASE_EM),
			"text-anchor": "top",
			"text-offset": [
				"match",
				["get", "class"],
				"hospital",
				["literal", [0, .75]],
				["literal", [0, .3]]
			],
			"icon-image": [
				"match",
				["get", "class"],
				"hospital",
				"poi-hospital",
				""
			],
			"icon-size": 1
		},
		paint: {
			...halo,
			"text-color": "#8a7f6d"
		}
	});
	addBuildingNames(map, {
		before: "bm-label-shop",
		font,
		halo,
		foreign,
		filter: buildingNameFilter()
	});
	addShopLayer(map, {
		font,
		halo,
		foreign
	});
	if (map.getLayer("station-labels")) map.moveLayer("station-labels");
	sym("place", "place", 10, {
		"text-size": [
			"match",
			["get", "class"],
			"suburb",
			14,
			"quarter",
			12,
			"neighbourhood",
			11,
			15
		],
		"text-letter-spacing": .05
	}, { "text-color": "#56656a" });
	if (foreign) {
		followLatinPoi(map, placeNameKeys(lang()));
		followLatinBase(map, tileNameKeys(lang()));
	}
	addCityLayers(map, { pack: CITY_STYLE });
	applyTheme();
}
export { BASE_ROAD_LAYERS, CREDIT_MS, addBasemap, dropCreditLater, placeNameKeys, poiKind, registerExitLayers, registerLocationLayers, registerTransitLayers };
