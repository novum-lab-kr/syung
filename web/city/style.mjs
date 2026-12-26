import { SEOUL_CITY_STYLE } from "../modes/basic/city.mjs";
// web/city/style.mts
var EARTH = 40075016.68557849;
var LAT = 37.5;
var MPP = (z) => EARTH * Math.cos(LAT * Math.PI / 180) / (512 * 2 ** z);
var hexRgb = (h) => {
	h = String(h).replace("#", "");
	return [
		0,
		2,
		4
	].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
};
var rgbHex = (c) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");
var toLin = (c) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
var toSrgb = (c) => c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055;
var mixHex = (a, b, t) => {
	const A = hexRgb(a), B = hexRgb(b);
	return rgbHex(A.map((v, i) => v + (B[i] - v) * t));
};
function tone(hex, pack = SEOUL_CITY_STYLE, mode = "simcity", theme = "light") {
	const m = pack.modes?.[mode] || pack.modes?.simcity, sat = m?.saturation?.[theme] ?? 1, bri = m?.brightness?.[theme] ?? 1;
	if (sat === 1 && bri === 1) return hex;
	const [wr, wg, wb] = pack.modes?.colorMath?.lumaWeights || [
		.2126,
		.7152,
		.0722
	];
	const lin = hexRgb(hex).map(toLin), Y = wr * lin[0] + wg * lin[1] + wb * lin[2];
	return rgbHex(lin.map((c) => (Y + (c - Y) * sat) * bri).map(toSrgb));
}
function toneRGB(rgb, pack = SEOUL_CITY_STYLE, mode = "simcity", theme = "light") {
	return hexRgb(tone(rgbHex(rgb), pack, mode, theme));
}
var LANDUSE_KEY = {
	residential: "residential",
	commercial: "commercial",
	retail: "retail",
	industrial: "industrial",
	railway: "railway",
	garages: "industrial",
	quarry: "industrial",
	military: "industrial",
	dam: "industrial",
	bus_station: "commercial",
	school: "school",
	university: "university",
	college: "college",
	hospital: "hospital",
	civic: "civic",
	public: "public",
	stadium: "civic",
	cemetery: "park",
	theme_park: "park",
	zoo: "park",
	pitch: "grass",
	playground: "grass",
	track: "grass"
};
function groundHex(pack, theme, key, ride = false) {
	const G = pack.ground, a = G.aliases || {}, T = G[theme] || G.light, k = a[key] ?? key, R = ride ? G.ride?.[theme] || {} : {};
	return R[k] ?? T[k] ?? R[a.unknown ?? "base"] ?? T[a.unknown ?? "base"] ?? T.base;
}
function landuseColor(pack, theme, mode, ride = false) {
	const by = /* @__PURE__ */ new Map();
	for (const [cls, key] of Object.entries(LANDUSE_KEY)) {
		const c = tone(groundHex(pack, theme, key, ride), pack, mode, theme);
		if (!by.has(c)) by.set(c, []);
		by.get(c).push(cls);
	}
	const base = tone(groundHex(pack, theme, "unknown", ride), pack, mode, theme), out = ["match", ["get", "class"]];
	for (const [c, cls] of by) if (c !== base) out.push(cls, c);
	out.push(base);
	return out;
}
var ROAD_CLASSES = [
	"motorway",
	"trunk",
	"primary",
	"secondary",
	"tertiary",
	"minor",
	"service"
];
var roadSpec = (pack, c) => pack.roads.classes[pack.roads.aliases?.[c] ?? c] || pack.roads.classes.service;
var lanesPerDir = (pack, c) => Math.max(1, Math.round(roadSpec(pack, c).widthM / 3.5 / 2));
var px = (m, z, floor = 0) => Math.max(floor, m / MPP(z));
var matchClass = (fn) => [
	"match",
	["get", "class"],
	...ROAD_CLASSES.flatMap((c) => [c, fn(c)]),
	fn("service")
];
var ONEWAY_K = .72;
var RAMP_K = .55;
var fac = [
	"*",
	[
		"case",
		[
			"==",
			["get", "ramp"],
			1
		],
		RAMP_K,
		1
	],
	[
		"case",
		["has", "oneway"],
		ONEWAY_K,
		1
	]
];
var zoomCurve = (fn, stops = [
	14,
	15,
	16,
	17,
	18
]) => [
	"interpolate",
	["exponential", 2],
	["zoom"],
	...stops.flatMap((z) => [z, fn(z)])
];
var floorFor = (c) => c === "service" ? .8 : c === "minor" ? 1.3 : c === "tertiary" ? 1.8 : 2.4;
var roadPx = (pack, z) => [
	"*",
	matchClass((c) => px(roadSpec(pack, c).widthM, z, floorFor(c))),
	fac
];
var roadWidth = (pack) => zoomCurve((z) => roadPx(pack, z));
var casePx = (pack, z) => [
	"+",
	roadPx(pack, z),
	matchClass((c) => {
		const s = roadSpec(pack, c);
		return px(2 * (s.sidewalkM || .6), z, s.sidewalkM ? 1.4 : .8);
	})
];
var caseWidth = (pack) => zoomCurve((z) => casePx(pack, z));
var realCarriage = (z) => [
	"max",
	matchClass(floorFor),
	[
		"/",
		["get", "cw"],
		MPP(z)
	]
];
var REAL_STOPS = [
	14,
	15,
	16,
	17,
	18,
	19,
	20
];
var REAL_LANE_STOPS = [
	16,
	17,
	18,
	19,
	20
];
var realRoadWidth = (pack) => zoomCurve((z) => [
	"case",
	["has", "cw"],
	realCarriage(z),
	roadPx(pack, z)
], REAL_STOPS);
var realCaseWidth = (pack) => zoomCurve((z) => [
	"case",
	["has", "cw"],
	[
		"+",
		realCarriage(z),
		[
			"max",
			.8,
			[
				"/",
				[
					"*",
					[
						"case",
						["has", "co"],
						1,
						2
					],
					["get", "sb"]
				],
				MPP(z)
			]
		]
	],
	casePx(pack, z)
], REAL_STOPS);
var realOffset = (prop) => zoomCurve((z) => [
	"/",
	[
		"coalesce",
		["get", prop],
		0
	],
	MPP(z)
], REAL_STOPS);
var onewayLanes = (w) => w < 7 ? 1 : Math.max(2, 2 * Math.round(w / 6.6));
var notTunnel = [
	"!=",
	[
		"coalesce",
		["get", "brunnel"],
		""
	],
	"tunnel"
];
var onGround = ["!", ["has", "brunnel"]];
var ROAD_SOURCE = "roads";
var realId = (id) => "city-real-" + id.slice(5);
var REAL_LANE_K = [
	1,
	2,
	3,
	4
];
var roadFilter = (classes, ...more) => [
	"all",
	[
		"in",
		["get", "class"],
		["literal", classes]
	],
	notTunnel,
	[
		"!=",
		["geometry-type"],
		"Polygon"
	],
	...more
];
var laneWidthPx = [
	"step",
	["zoom"],
	.8,
	17,
	1,
	18,
	1.3
];
function laneDash(pack) {
	const d = pack.roads.lane.dashM, g = pack.roads.lane.gapM, w = (z) => z < 17 ? .8 : z < 18 ? 1 : 1.3, out = ["step", ["zoom"]];
	const at = (z) => ["literal", [d / MPP(z) / w(z), g / MPP(z) / w(z)]];
	out.push(at(16.2));
	for (const z of [
		16.5,
		17,
		17.5,
		18
	]) out.push(z, at(z));
	return out;
}
var NIGHT_GROUND_IDS = [
	"city-night-roads",
	"city-night-roads-core",
	"city-night-downtown"
];
var SHOPS = [
	"shop",
	"grocery",
	"restaurant",
	"fast_food",
	"cafe",
	"bar",
	"beer",
	"ice_cream",
	"clothing_store",
	"alcohol_shop",
	"bakery",
	"cinema",
	"theatre",
	"lodging",
	"entertainment",
	"music",
	"jewelry",
	"mobile_phone",
	"shoe",
	"gift",
	"department_store",
	"mall"
];
function nightGround(pack) {
	const G = pack.night?.ground;
	if (!G) return [];
	const hidden = { visibility: "none" }, UNDER = [
		"sun-shadows",
		"bm-rail",
		"routes"
	], out = [];
	const rgba = (hex, a) => {
		const [r, g, b] = hexRgb(hex);
		return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
	};
	if (G.roads) {
		const R = G.roads, classes = Object.keys(R.colors || {}).flatMap((c) => c === "motorway" ? ["motorway", "trunk"] : [c]), K = (c) => c === "trunk" ? "motorway" : c;
		const w = (k) => zoomCurve((z) => [
			"*",
			matchClass((c) => px(roadSpec(pack, c).widthM * k, z, floorFor(c) * k)),
			fac
		]);
		const color = (C) => [
			"match",
			["get", "class"],
			...classes.flatMap((c) => [c, (C || R.colors)[K(c)] || R.colors[K(c)]]),
			"#FFD3A0"
		], op = (o) => [
			"match",
			["get", "class"],
			...classes.flatMap((c) => [c, o?.[K(c)] ?? 0]),
			0
		];
		for (const [id, L] of [["city-night-roads", R.halo], ["city-night-roads-core", R.core]]) if (L) out.push({
			before: UNDER,
			layer: {
				id,
				type: "line",
				source: "ofm",
				"source-layer": "transportation",
				minzoom: 13,
				filter: roadFilter(classes),
				layout: {
					"line-cap": "round",
					"line-join": "round",
					...hidden
				},
				paint: {
					"line-color": color(L.colors),
					"line-width": w(L.widthMul || 1),
					"line-blur": w(L.blurMul || .3),
					"line-opacity": op(L.opacity)
				}
			}
		});
	}
	if (G.downtown) {
		const D = G.downtown, [c0, c1, c2] = D.colors;
		out.push({
			before: UNDER,
			layer: {
				id: "city-night-downtown",
				type: "heatmap",
				source: "ofm",
				"source-layer": "poi",
				minzoom: D.minZoom ?? 13,
				filter: [
					"in",
					["get", "class"],
					["literal", SHOPS]
				],
				layout: { ...hidden },
				paint: {
					"heatmap-weight": 1,
					"heatmap-intensity": D.intensity ?? 1,
					"heatmap-radius": zoomCurve((z) => px(D.radiusM || 70, z, 2), [
						12,
						14,
						16,
						18
					]),
					"heatmap-color": [
						"interpolate",
						["linear"],
						["heatmap-density"],
						0,
						rgba(c0, 0),
						.12,
						rgba(c0, .16),
						.35,
						rgba(c1, .34),
						.7,
						rgba(c2, .5),
						1,
						rgba(c2, .62)
					],
					"heatmap-opacity": D.opacity ?? .7
				}
			}
		});
	}
	return out;
}
function cityLayers({ pack = SEOUL_CITY_STYLE, theme = "light", mode = "simcity", ride = false } = {}) {
	const t = (h) => tone(h, pack, mode, theme), G = pack.ground[theme] || pack.ground.light, R = pack.roads, tr = { duration: pack.modes?.transitionMs ?? 180 };
	const sidewalk = t(G.sidewalk), kerb = t(mixHex(roadSpec(pack, "motorway").colors[theme], theme === "dark" ? "#000000" : "#1a1a1a", .3));
	const hidden = { visibility: "none" }, L = (id, before, def) => ({
		before,
		layer: {
			id,
			source: "ofm",
			...def,
			layout: {
				...def.layout || {},
				...hidden
			}
		}
	});
	const UNDER = [
		"sun-shadows",
		"bm-rail",
		"routes"
	], BOTTOM = [
		"bm-landcover",
		"bm-park",
		"routes"
	];
	const fill = (classes, more) => L("city-road-" + classes[0], UNDER, {
		type: "line",
		"source-layer": "transportation",
		minzoom: classes[0] === "service" ? 15 : 14,
		filter: roadFilter(classes, ...more || []),
		layout: {
			"line-cap": "round",
			"line-join": "round"
		},
		paint: {
			"line-color": t(roadSpec(pack, classes[0]).colors[theme]),
			"line-width": roadWidth(pack),
			"line-color-transition": tr
		}
	});
	const laneK = (k, sign, stops) => {
		const two = R.lane.classes.filter((c) => lanesPerDir(pack, c) > k), one = R.lane.classes.filter((c) => onewayLanes(roadSpec(pack, c).widthM * ONEWAY_K) / 2 > k);
		const byClass = (classes, fn) => classes.length ? [
			"match",
			["get", "class"],
			...classes.flatMap((c) => [c, fn(c)]),
			0
		] : 0;
		const offset = (z) => [
			"case",
			["has", "oneway"],
			byClass(one, (c) => {
				const W = roadSpec(pack, c).widthM * ONEWAY_K;
				return sign * k * px(W / onewayLanes(W), z);
			}),
			byClass(two, (c) => sign * k * px(roadSpec(pack, c).widthM / (2 * lanesPerDir(pack, c)), z))
		];
		return L(`city-lane-${k}${sign > 0 ? "p" : "n"}`, UNDER, {
			type: "line",
			"source-layer": "transportation",
			minzoom: R.lane.minZoom,
			filter: [
				"all",
				notTunnel,
				[
					"!=",
					["get", "ramp"],
					1
				],
				[
					"!=",
					["geometry-type"],
					"Polygon"
				],
				[
					"any",
					[
						"all",
						["has", "oneway"],
						[
							"in",
							["get", "class"],
							["literal", one]
						]
					],
					[
						"all",
						["!", ["has", "oneway"]],
						[
							"in",
							["get", "class"],
							["literal", two]
						]
					]
				]
			],
			paint: {
				"line-color": t(R.lane.colors[theme]),
				"line-opacity": R.lane.opacity[theme],
				"line-width": laneWidthPx,
				"line-dasharray": laneDash(pack),
				"line-offset": zoomCurve(offset, stops),
				"line-color-transition": tr
			}
		});
	};
	const byClass = [
		L("city-road-case", UNDER, {
			type: "line",
			"source-layer": "transportation",
			minzoom: 14,
			filter: roadFilter(ROAD_CLASSES.slice(2)),
			layout: {
				"line-cap": "round",
				"line-join": "round"
			},
			paint: {
				"line-color": sidewalk,
				"line-width": caseWidth(pack),
				"line-color-transition": tr
			}
		}),
		L("city-road-case-hwy", UNDER, {
			type: "line",
			"source-layer": "transportation",
			minzoom: 14,
			filter: roadFilter(["motorway", "trunk"]),
			layout: {
				"line-cap": "round",
				"line-join": "round"
			},
			paint: {
				"line-color": kerb,
				"line-width": caseWidth(pack),
				"line-color-transition": tr
			}
		}),
		fill(["service"]),
		fill(["minor"]),
		fill(["tertiary"]),
		fill(["secondary"]),
		fill(["primary"]),
		fill(["motorway", "trunk"])
	];
	const gradeLanes = (stops) => [
		laneK(1, 1, stops),
		laneK(1, -1, stops),
		laneK(2, 1, stops),
		laneK(2, -1, stops),
		L("city-lane-center", UNDER, {
			type: "line",
			"source-layer": "transportation",
			minzoom: R.lane.minZoom,
			filter: roadFilter(R.lane.classes, ["!", ["has", "oneway"]], [
				"!=",
				["get", "ramp"],
				1
			]),
			paint: {
				"line-color": t(R.centerLine.colors[theme]),
				"line-opacity": R.centerLine.opacity?.[theme] ?? 1,
				"line-width": [
					"step",
					["zoom"],
					.8,
					17,
					1,
					18,
					1.4
				],
				"line-color-transition": tr
			}
		}),
		L("city-lane-center-1way", UNDER, {
			type: "line",
			"source-layer": "transportation",
			minzoom: R.lane.minZoom,
			filter: roadFilter(R.lane.classes.filter((c) => onewayLanes(roadSpec(pack, c).widthM * ONEWAY_K) >= 2), ["has", "oneway"], [
				"!=",
				["get", "ramp"],
				1
			]),
			paint: {
				"line-color": t(R.lane.colors[theme]),
				"line-opacity": R.lane.opacity[theme],
				"line-width": laneWidthPx,
				"line-dasharray": laneDash(pack),
				"line-color-transition": tr
			}
		})
	];
	const realLayer = ({ before, layer }, width, more) => ({
		before,
		layer: {
			...layer,
			id: realId(layer.id),
			source: ROAD_SOURCE,
			"source-layer": "line",
			...more ? { filter: [...layer.filter, ...more] } : {},
			...width ? { paint: {
				...layer.paint,
				"line-width": width
			} } : {}
		}
	});
	const realByClass = byClass.map((x) => {
		const edge = x.layer.id.startsWith("city-road-case"), real = realLayer(x, edge ? realCaseWidth(pack) : realRoadWidth(pack));
		return {
			...real,
			layer: {
				...real.layer,
				paint: {
					...real.layer.paint,
					"line-offset": realOffset(edge ? "co" : "off")
				}
			}
		};
	});
	const measuredLane = (id, filter, paint) => ({
		before: UNDER,
		layer: {
			id,
			type: "line",
			source: ROAD_SOURCE,
			"source-layer": "line",
			minzoom: R.lane.minZoom,
			filter: [
				"all",
				[
					"in",
					["get", "class"],
					["literal", R.lane.classes]
				],
				["has", "cw"],
				[
					"!=",
					["get", "ramp"],
					1
				],
				...filter
			],
			layout: { ...hidden },
			paint: {
				...paint,
				"line-color-transition": tr
			}
		}
	});
	const laneGap = [
		"case",
		["has", "oneway"],
		[
			"/",
			["get", "cw"],
			["get", "n"]
		],
		[
			"/",
			["get", "cw"],
			[
				"*",
				2,
				["get", "n"]
			]
		]
	];
	const dash = {
		"line-color": t(R.lane.colors[theme]),
		"line-opacity": R.lane.opacity[theme],
		"line-width": laneWidthPx,
		"line-dasharray": laneDash(pack)
	};
	const realLanes = [
		...gradeLanes(REAL_LANE_STOPS).map((x) => realLayer(x, void 0, [["!", ["has", "cw"]]])),
		...REAL_LANE_K.flatMap((k) => [1, -1].map((sign) => measuredLane(`city-real-lane-w${k}${sign > 0 ? "p" : "n"}`, [[
			">",
			[
				"case",
				["has", "oneway"],
				[
					"/",
					["get", "n"],
					2
				],
				["get", "n"]
			],
			k
		]], {
			...dash,
			"line-offset": zoomCurve((z) => [
				"/",
				[
					"+",
					[
						"*",
						sign * k,
						laneGap
					],
					[
						"coalesce",
						["get", "off"],
						0
					]
				],
				MPP(z)
			], REAL_LANE_STOPS)
		}))),
		measuredLane("city-real-lane-wcenter", [["!", ["has", "oneway"]]], {
			"line-color": t(R.centerLine.colors[theme]),
			"line-opacity": R.centerLine.opacity?.[theme] ?? 1,
			"line-width": [
				"step",
				["zoom"],
				.8,
				17,
				1,
				18,
				1.4
			]
		}),
		measuredLane("city-real-lane-wcenter-1way", [["has", "oneway"], [
			">=",
			["get", "n"],
			2
		]], {
			...dash,
			"line-offset": zoomCurve((z) => [
				"/",
				[
					"coalesce",
					["get", "off"],
					0
				],
				MPP(z)
			], REAL_LANE_STOPS)
		})
	];
	return [
		L("city-landuse", BOTTOM, {
			type: "fill",
			"source-layer": "landuse",
			paint: {
				"fill-color": landuseColor(pack, theme, mode, ride),
				"fill-antialias": false,
				"fill-color-transition": tr
			}
		}),
		L("city-plaza", UNDER, {
			type: "fill",
			"source-layer": "transportation",
			minzoom: 15,
			filter: [
				"==",
				["geometry-type"],
				"Polygon"
			],
			paint: {
				"fill-color": sidewalk,
				"fill-antialias": false,
				"fill-color-transition": tr
			}
		}),
		L("city-rail-bed", UNDER, {
			type: "line",
			"source-layer": "transportation",
			minzoom: 15,
			filter: [
				"all",
				[
					"in",
					["get", "class"],
					["literal", ["rail", "transit"]]
				],
				onGround
			],
			paint: {
				"line-color": t(G.ballast),
				"line-width": zoomCurve((z) => px(5.5, z, 1.5)),
				"line-color-transition": tr
			}
		}),
		L("city-road-tunnel", UNDER, {
			type: "line",
			"source-layer": "transportation",
			minzoom: 15,
			filter: [
				"all",
				[
					"in",
					["get", "class"],
					["literal", ROAD_CLASSES.slice(0, 5)]
				],
				[
					"==",
					["get", "brunnel"],
					"tunnel"
				]
			],
			paint: {
				"line-color": sidewalk,
				"line-opacity": .4,
				"line-width": zoomCurve((z) => matchClass((c) => px(roadSpec(pack, c).widthM * .35, z, 1))),
				"line-dasharray": ["literal", [2.5, 2]]
			}
		}),
		...realByClass,
		...nightGround(pack),
		L("city-path", UNDER, {
			type: "line",
			"source-layer": "transportation",
			minzoom: 16,
			filter: [
				"all",
				[
					"in",
					["get", "class"],
					["literal", ["path", "track"]]
				],
				notTunnel,
				[
					"!=",
					["geometry-type"],
					"Polygon"
				],
				[
					"!=",
					["get", "subclass"],
					"steps"
				]
			],
			layout: {
				"line-cap": "round",
				"line-join": "round"
			},
			paint: {
				"line-color": sidewalk,
				"line-opacity": .95,
				"line-width": zoomCurve((z) => px(1.6, z, 1), [
					16,
					17,
					18
				]),
				"line-color-transition": tr
			}
		}),
		...realLanes
	];
}
var CITY_LAYER_IDS = cityLayers().map((x) => x.layer.id);
function addCityLayers(map, { pack = SEOUL_CITY_STYLE } = {}) {
	for (const { layer, before } of cityLayers({ pack })) {
		if (map.getLayer(layer.id) || map.getSource && !map.getSource(layer.source)) continue;
		const at = before.find((id) => map.getLayer(id));
		map.addLayer(layer, at);
	}
}
var BASE_LINE_IDS = [
	"bm-road-far",
	"bm-road-path",
	"bm-road-walk",
	"bm-road-alley-case",
	"bm-road-alley",
	"bm-road-case",
	"bm-road-car",
	"bm-bld-line"
];
function applyCityStyle(map, { on = false, theme = "light", tone = "simcity", mapOn = true, pack = SEOUL_CITY_STYLE, ride = false, groundLight = false } = {}) {
	if (!map.getLayer || !map.getLayer(CITY_LAYER_IDS[0])) return false;
	const show = on && mapOn, mode = tone;
	for (const { layer, before } of cityLayers({
		pack,
		theme,
		mode,
		ride
	})) {
		const night = NIGHT_GROUND_IDS.includes(layer.id);
		const vis = show && (!night || groundLight && theme === "dark");
		if (night && vis && !map.getLayer(layer.id)) {
			const at = before.find((id) => map.getLayer(id));
			map.addLayer({
				...layer,
				layout: {
					...layer.layout,
					visibility: "visible"
				}
			}, at);
		}
		if (!map.getLayer(layer.id)) continue;
		map.setLayoutProperty(layer.id, "visibility", vis ? "visible" : "none");
		if (show) {
			for (const [k, v] of Object.entries(layer.paint)) if (!k.endsWith("-transition")) map.setPaintProperty(layer.id, k, v);
		}
	}
	{
		const has = new Set(nightGround(pack).map((x) => x.layer.id));
		for (const id of NIGHT_GROUND_IDS) if (!has.has(id) && map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none");
	}
	for (const id of BASE_LINE_IDS) if (map.getLayer(id)) map.setPaintProperty(id, "line-opacity", show ? 0 : 1);
	if (map.getLayer("bm-bld-line")) map.setLayoutProperty("bm-bld-line", "visibility", show ? "none" : "visible");
	if (map.getLayer("bm-sidewalk")) map.setPaintProperty("bm-sidewalk", "fill-opacity", show ? 0 : 1);
	for (const [id, op] of [["bm-landcover", .7], ["bm-park", .8]]) if (map.getLayer(id)) map.setPaintProperty(id, "fill-opacity", show ? 1 : op);
	return show;
}
var H32 = (a, b, c) => {
	let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2246822519);
	h = Math.imul(h ^ h >>> 13, 1274126177);
	return ((h ^ h >>> 16) >>> 0) / 4294967296;
};
function dirtPattern(hex, T, dark = false) {
	const n = T.size, [r0, g0, b0] = hexRgb(hex), px = new Float32Array(n * n), k = dark ? .6 : 1;
	const vn = (x, y, cell, seed) => {
		const m = n / cell, fx = x / cell, fy = y / cell, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
		const h = (i, j) => H32((i % m + m) % m, (j % m + m) % m, seed);
		return (h(ix, iy) * (1 - sx) + h(ix + 1, iy) * sx) * (1 - sy) + (h(ix, iy + 1) * (1 - sx) + h(ix + 1, iy + 1) * sx) * sy;
	};
	for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) px[y * n + x] = 1 + k * (T.blotch * (vn(x, y, n / 4, 1) - .5) * 2 + T.blotch * .6 * (vn(x, y, n / 16, 2) - .5) * 2 + T.grain * (H32(x, y, 3) - .5) * 2);
	const data = new Uint8ClampedArray(n * n * 4), warm = [
		1.02,
		1,
		.96
	];
	for (let i = 0; i < n * n; i++) {
		const v = px[i];
		data[i * 4] = Math.round(r0 * v * 255);
		data[i * 4 + 1] = Math.round(g0 * v * 255);
		data[i * 4 + 2] = Math.round(b0 * v * 255);
		data[i * 4 + 3] = 255;
	}
	const dot = (cx, cy, rad, mul, tint = [
		1,
		1,
		1
	]) => {
		for (let y = Math.floor(cy - rad - 1); y <= cy + rad + 1; y++) for (let x = Math.floor(cx - rad - 1); x <= cx + rad + 1; x++) {
			const d = Math.hypot(x + .5 - cx, y + .5 - cy), a = Math.max(0, Math.min(1, rad + .5 - d));
			if (a <= 0) continue;
			const i = ((y % n + n) % n * n + (x % n + n) % n) * 4;
			for (let c = 0; c < 3; c++) data[i + c] = data[i + c] * (1 - a) + Math.min(255, data[i + c] * mul * tint[c]) * a;
		}
	};
	for (let i = 0; i < T.crumbs; i++) {
		const lighter = H32(i, 7, 4) < .4;
		dot(H32(i, 1, 4) * n, H32(i, 2, 4) * n, .5 + H32(i, 3, 4) * .9, lighter ? 1 + .14 * k : 1 - .2 * k, lighter ? warm : [
			1,
			1,
			1
		]);
	}
	for (let i = 0; i < T.pebbles; i++) {
		const x = H32(i, 1, 5) * n, y = H32(i, 2, 5) * n, rad = 1.2 + H32(i, 3, 5) * 1.6;
		dot(x + .8, y + .9, rad, 1 - .22 * k);
		dot(x, y, rad, 1 + .16 * k, [
			.97,
			.98,
			1.01
		]);
	}
	return {
		width: n,
		height: n,
		data
	};
}
var GROUND_ART = {
	tuft: [
		"#...#",
		".#.#.",
		"..#.."
	],
	sprig: ["#.#", ".#."],
	flower: [
		".p.",
		"pyp",
		".p."
	],
	pebble: [
		".oo.",
		"oooo",
		"dddd"
	],
	crumb: ["dd"],
	wave: [
		".oo....",
		"o..oo.o",
		".....o."
	],
	ripple: ["ooo"]
};
function villagePattern(hex, T, dark = false) {
	const dot = T.dot ?? 4, cells = Math.floor(T.size / dot), size = cells * dot, data = new Uint8ClampedArray(size * size * 4), base = hexRgb(hex).map((part) => part * 255);
	const [red, green, blue] = base, kind = blue > green && blue > red ? "water" : green > red ? "grass" : "soil", dim = dark ? .5 : 1;
	const mul = (factor) => base.map((part) => part * factor), lit = (color) => hexRgb(color).map((part) => part * 255 * dim);
	const paint = (col, row, color) => {
		const left = (col + cells) % cells * dot, top = (row + cells) % cells * dot;
		for (let y = top; y < top + dot; y++) for (let x = left; x < left + dot; x++) data.set([...color.map(Math.round), 255], (y * size + x) * 4);
	};
	const stamp = (art, col, row, colors) => art.forEach((line, dy) => [...line].forEach((mark, dx) => {
		const color = colors[mark];
		if (color) paint(col + dx, row + dy, color);
	}));
	for (let row = 0; row < cells; row++) for (let col = 0; col < cells; col++) paint(col, row, base);
	const step = 8, slots = Math.floor(cells / step);
	for (let row = 0; row < slots; row++) for (let col = 0; col < slots; col++) {
		const pick = H32(col, row, 21), at = [col * step + Math.floor(H32(col, row, 22) * 3), row * step + Math.floor(H32(col, row, 23) * 4)];
		if (kind === "water") stamp(pick < .6 ? GROUND_ART.wave : GROUND_ART.ripple, ...at, { o: mul(1.35) });
		else if (kind === "soil") {
			if (pick < .3) stamp(GROUND_ART.pebble, ...at, {
				o: mul(1.12),
				d: mul(.72)
			});
			else if (pick < .75) stamp(GROUND_ART.crumb, ...at, { d: mul(.8) });
		} else if (pick < .16) stamp(GROUND_ART.flower, ...at, {
			p: lit(H32(col, row, 24) < .5 ? "#F6757A" : "#FEE761"),
			y: lit(H32(col, row, 24) < .5 ? "#FEE761" : "#F77622")
		});
		else if (pick < .8) stamp(pick < .5 ? GROUND_ART.tuft : GROUND_ART.sprig, ...at, { "#": mul(.68) });
	}
	return {
		width: size,
		height: size,
		data
	};
}
function applyGroundTexture(map, { on = false, theme = "light", pack = SEOUL_CITY_STYLE } = {}) {
	const T = pack.ground?.texture, layers = [["city-landuse", "fill-pattern"], ["background", "background-pattern"]], stock = [
		["bm-water", "fill-pattern"],
		["bm-park", "fill-pattern"],
		["bm-landcover", "fill-pattern"]
	];
	const clear = (list) => {
		for (const [id, prop] of list) if (map.getLayer?.(id) && map.getPaintProperty(id, prop) != null) map.setPaintProperty(id, prop, void 0);
	};
	if (!on || !T) {
		clear([...layers, ...stock]);
		return false;
	}
	if (!T.dot) clear(stock);
	const draw = T.dot ? villagePattern : dirtPattern, name = (hex) => `city-${T.dot ? "village" : "dirt"}-${theme}-${hex.replace("#", "")}`, need = (hex) => {
		const id = name(hex);
		if (!map.hasImage(id)) map.addImage(id, draw(hex, T, theme === "dark"), { pixelRatio: T.pixelRatio });
		return id;
	};
	const by = /* @__PURE__ */ new Map();
	for (const [cls, key] of Object.entries(LANDUSE_KEY)) {
		const id = need(tone(groundHex(pack, theme, key), pack, "simcity", theme));
		if (!by.has(id)) by.set(id, []);
		by.get(id).push(cls);
	}
	const base = need(tone(groundHex(pack, theme, "unknown"), pack, "simcity", theme)), expr = ["match", ["get", "class"]];
	for (const [id, cls] of by) if (id !== base) expr.push(cls, id);
	expr.push(base);
	if (map.getLayer("city-landuse")) map.setPaintProperty("city-landuse", "fill-pattern", expr);
	if (map.getLayer("background")) map.setPaintProperty("background", "background-pattern", base);
	if (T.dot) {
		const G = pack.ground[theme], floor = (hex) => need(tone(hex, pack, "simcity", theme));
		for (const [id, pattern] of [
			["bm-water", floor(G.water)],
			["bm-park", floor(G.park)],
			["bm-landcover", [
				"match",
				["get", "class"],
				"wood",
				floor(G.forest),
				floor(G.grass)
			]]
		]) if (map.getLayer(id)) map.setPaintProperty(id, "fill-pattern", pattern);
	}
	return true;
}
function cityPalette(theme = "light", { pack = SEOUL_CITY_STYLE, tone: mode = "simcity", ride = false } = {}) {
	const t = (h) => tone(h, pack, mode, theme), G = {
		...pack.ground[theme] || pack.ground.light,
		...ride ? pack.ground.ride?.[theme] : null
	}, R = pack.roads.classes;
	const ink = theme === "dark" ? "#ffffff" : "#000000";
	return {
		bg: t(G.base),
		water: t(G.water),
		park: t(G.park),
		land: [
			"match",
			["get", "class"],
			"wood",
			t(G.forest),
			"grass",
			t(G.grass),
			t(G.grass)
		],
		bld: t(mixHex(G.base, ink, .07)),
		roadCar: t(R.minor.colors[theme]),
		roadMajor: t(R.primary.colors[theme]),
		rail: t(mixHex(G.ballast, ink, .3)),
		shadow: (pack.modes?.[mode])?.shadowOpacity?.[theme] ?? .18,
		light: pack.lighting?.[theme]?.color ?? "#ffffff",
		lightK: pack.lighting?.[theme]?.directional ?? .36,
		cityMode: mode
	};
}
export { CITY_LAYER_IDS, MPP, NIGHT_GROUND_IDS, ONEWAY_K, RAMP_K, REAL_LANE_STOPS, REAL_STOPS, addCityLayers, applyCityStyle, applyGroundTexture, cityLayers, cityPalette, dirtPattern, groundHex, hexRgb, mixHex, rgbHex, tone, toneRGB, villagePattern };
