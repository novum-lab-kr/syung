import { serverUrl } from "../lib/server_url.mjs";
import { romanizeKorean } from "../lib/romanize.mjs";
import { readTileJson, tileUrl } from "./tilejson.mjs";
// web/map/shops.mts
var SHOP_SOURCE = "shops";
var SHOP_LAYER = "bm-label-shop-kr";
var SHOP_LATIN_SOURCE = "bm-shop-latin";
var SHOP_LOAD_LAYER = "bm-shop-load";
var MINZOOM = 16;
function readShopTiles(json) {
	const tiles = readTileJson(json);
	return tiles && tiles.maxzoom >= MINZOOM ? tiles : null;
}
var CAFE_KINDS = [
	"I21201",
	"I21001",
	"I21008"
];
function shopIcon(props) {
	if (CAFE_KINDS.includes(String(props.kind))) return "cafe";
	if (props.cat === "I2") return "food";
	if (props.cat === "G2") return "shop";
	return "other";
}
var ICON_EXPR = [
	"match",
	["get", "kind"],
	CAFE_KINDS,
	"cafe",
	[
		"match",
		["get", "cat"],
		"I2",
		"food",
		"G2",
		"shop",
		"other"
	]
];
var RANK_EXPR = [
	"+",
	[
		"match",
		[
			"coalesce",
			["get", "floor"],
			""
		],
		[
			"",
			"1",
			"01"
		],
		0,
		3
	],
	[
		"match",
		["get", "cat"],
		["I2", "G2"],
		0,
		[
			"Q1",
			"I1",
			"S2",
			"P1",
			"R1"
		],
		1,
		2
	]
];
function shopName(props) {
	const name = typeof props.name === "string" ? props.name.trim() : "";
	if (!name) return null;
	const branch = typeof props.branch === "string" ? props.branch.trim() : "";
	return branch ? `${name} ${branch}` : name;
}
var NAME_EXPR = [
	"case",
	["has", "branch"],
	[
		"concat",
		["get", "name"],
		" ",
		["get", "branch"]
	],
	["get", "name"]
];
var OSM_ONLY_CLASSES = [
	"bank",
	"post",
	"police",
	"fire_station",
	"library",
	"place_of_worship",
	"town_hall",
	"townhall",
	"school",
	"college",
	"kindergarten",
	"museum",
	"art_gallery",
	"information",
	"embassy",
	"prison",
	"cemetery",
	"attraction",
	"castle",
	"monument",
	"stadium",
	"zoo",
	"park"
];
var CELL_N = 2 ** 16;
var cellLng = (x) => x / CELL_N * 360 - 180;
var cellLat = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / CELL_N))) * 180 / Math.PI;
function shopCells(found) {
	const cells = /* @__PURE__ */ new Set();
	for (const shop of found) {
		if (shop.geometry.type !== "Point") continue;
		const [lng, lat] = shop.geometry.coordinates;
		const x = Math.floor((lng + 180) / 360 * CELL_N), y = Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * CELL_N);
		if (x >= 0 && x < CELL_N && y >= 0 && y < CELL_N) cells.add(`${x}/${y}`);
	}
	return [...cells].sort();
}
function cellsPolygon(cells) {
	return {
		type: "MultiPolygon",
		coordinates: cells.map((cell) => {
			const [x, y] = cell.split("/").map(Number);
			const west = cellLng(x), east = cellLng(x + 1), north = cellLat(y), south = cellLat(y + 1);
			return [[
				[west, south],
				[east, south],
				[east, north],
				[west, north],
				[west, south]
			]];
		})
	};
}
function osmShopFilter(base, cells) {
	if (!cells.length) return base;
	return [
		"all",
		base,
		[
			"any",
			[
				"in",
				["get", "class"],
				["literal", OSM_ONLY_CLASSES]
			],
			["!", ["within", cellsPolygon(cells)]]
		]
	];
}
function followShopCells(map, osm, base) {
	let lastKey = "", timer = 0;
	const rebuild = () => {
		timer = 0;
		if (!map.getLayer(osm) || map.getZoom() < MINZOOM - .5) return;
		const cells = shopCells(map.querySourceFeatures(SHOP_SOURCE, { sourceLayer: "shop" })), key = cells.join(",");
		if (key === lastKey) return;
		lastKey = key;
		map.setFilter(osm, osmShopFilter(base, cells));
	};
	const soon = () => {
		if (!timer) timer = window.setTimeout(rebuild, 150);
	};
	map.on("moveend", soon);
	map.on("sourcedata", (event) => {
		if (event.sourceId === "shops" && event.isSourceLoaded) soon();
	});
	soon();
}
function shopLatinFeatures(found, box, labels) {
	const seen = /* @__PURE__ */ new Set();
	const features = [];
	for (const shop of found) {
		const name = shopName(shop.properties);
		if (shop.geometry.type !== "Point" || !name) continue;
		const [lng, lat] = shop.geometry.coordinates;
		if (lng < box.west || lng > box.east || lat < box.south || lat > box.north) continue;
		const key = `${name}|${lng}|${lat}`;
		if (seen.has(key)) continue;
		seen.add(key);
		let label = labels.get(name);
		if (label === void 0) {
			label = romanizeKorean(name);
			labels.set(name, label);
		}
		if (!label) continue;
		const { cat, kind, floor } = shop.properties;
		features.push({
			type: "Feature",
			geometry: {
				type: "Point",
				coordinates: [lng, lat]
			},
			properties: {
				name,
				label,
				cat,
				kind,
				...floor === void 0 ? {} : { floor }
			}
		});
	}
	return features;
}
function followLatinShops(map) {
	const labels = /* @__PURE__ */ new Map();
	let lastKey = "", timer = 0;
	const rebuild = () => {
		timer = 0;
		const source = map.getSource(SHOP_LATIN_SOURCE);
		if (!source || map.getZoom() < MINZOOM - .5) return;
		const bounds = map.getBounds(), padLng = (bounds.getEast() - bounds.getWest()) / 2, padLat = (bounds.getNorth() - bounds.getSouth()) / 2;
		const box = {
			west: bounds.getWest() - padLng,
			east: bounds.getEast() + padLng,
			south: bounds.getSouth() - padLat,
			north: bounds.getNorth() + padLat
		};
		const features = shopLatinFeatures(map.querySourceFeatures(SHOP_SOURCE, { sourceLayer: "shop" }), box, labels);
		const setKey = JSON.stringify(features);
		if (setKey === lastKey) return;
		lastKey = setKey;
		source.setData({
			type: "FeatureCollection",
			features
		});
	};
	const soon = () => {
		if (!timer) timer = window.setTimeout(rebuild, 150);
	};
	map.on("moveend", soon);
	map.on("sourcedata", (event) => {
		if (event.sourceId === "shops" && event.isSourceLoaded) soon();
	});
	soon();
}
var tilesAsk = null;
function addShopLayer(map, { font, halo, foreign }) {
	tilesAsk ??= fetch(serverUrl("./api/shops/tiles.json")).then((res) => res.ok ? res.json() : null).then(readShopTiles).catch(() => null);
	tilesAsk.then((tiles) => {
		if (!tiles || map.getSource("shops") || !map.getLayer("bm-label-shop")) return;
		map.addSource(SHOP_SOURCE, {
			type: "vector",
			tiles: [tileUrl(tiles.tiles)],
			minzoom: Math.max(MINZOOM, tiles.minzoom),
			maxzoom: tiles.maxzoom,
			...tiles.bounds ? { bounds: tiles.bounds } : {}
		});
		const osm = "bm-label-shop";
		const { "text-color": textColor = "#8a7f6d", "text-halo-color": haloColor, "text-opacity": textOpacity, "icon-opacity": iconOpacity } = (map.getLayer(osm)?.serialize())?.paint ?? {};
		const source = foreign ? { source: SHOP_LATIN_SOURCE } : {
			source: SHOP_SOURCE,
			"source-layer": "shop"
		};
		if (foreign) {
			map.addSource(SHOP_LATIN_SOURCE, {
				type: "geojson",
				data: {
					type: "FeatureCollection",
					features: []
				}
			});
			map.addLayer({
				id: SHOP_LOAD_LAYER,
				type: "circle",
				source: SHOP_SOURCE,
				"source-layer": "shop",
				minzoom: MINZOOM,
				paint: {
					"circle-opacity": 0,
					"circle-stroke-opacity": 0,
					"circle-radius": 0
				}
			}, osm);
		}
		map.addLayer({
			id: SHOP_LAYER,
			type: "symbol",
			...source,
			minzoom: MINZOOM,
			filter: ["has", "name"],
			layout: {
				"text-field": foreign ? ["get", "label"] : NAME_EXPR,
				"text-font": font,
				"text-size": 11,
				"text-anchor": "top",
				"text-offset": [0, .75],
				"text-max-width": 8,
				"icon-image": [
					"concat",
					"poi-",
					ICON_EXPR
				],
				"icon-size": 1,
				"symbol-sort-key": RANK_EXPR,
				visibility: map.getLayoutProperty(osm, "visibility") === "none" ? "none" : "visible"
			},
			paint: {
				...halo,
				"text-color": textColor,
				...haloColor === void 0 ? {} : { "text-halo-color": haloColor },
				...textOpacity === void 0 ? {} : { "text-opacity": textOpacity },
				...iconOpacity === void 0 ? {} : { "icon-opacity": iconOpacity }
			}
		}, osm);
		followShopCells(map, osm, map.getFilter(osm));
		if (foreign) followLatinShops(map);
	});
}
export { OSM_ONLY_CLASSES, SHOP_LAYER, SHOP_SOURCE, addShopLayer, osmShopFilter, readShopTiles, shopCells, shopIcon, shopLatinFeatures, shopName };
