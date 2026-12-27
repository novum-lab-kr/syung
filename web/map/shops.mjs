import { nameReader } from "../lib/place-name.mjs";
import { serverUrl } from "../lib/server_url.mjs";
import { afterTurn } from "../ui/heading_up.mjs";
import { linesText, linesWidth, withLines } from "../lib/label-lines.mjs";
import { readTileJson, tileUrl } from "./tilejson.mjs";
import { GROUND_FLOORS, OSM_REDUCED_CLASSES } from "./shop_floors.mjs";
import { OSM_ICON_EXPR, SHOP_ICON_EXPR, shopIcon } from "./shop_kinds.mjs";
import { createTouched, refilterTiles } from "./tile_refilter.mjs";
// web/map/shops.mts
var SHOP_SOURCE = "shops";
var NAME_EM = 8;
var SHOP_LAYER = "bm-label-shop-kr";
var SHOP_LATIN_SOURCE = "bm-shop-latin";
var SHOP_LOAD_LAYER = "bm-shop-load";
var MINZOOM = 16;
function readShopTiles(json) {
	const tiles = readTileJson(json);
	return tiles && tiles.maxzoom >= MINZOOM ? tiles : null;
}
var CAT_FIRST = ["I2", "G2"];
var CAT_NEXT = [
	"Q1",
	"I1",
	"S2",
	"P1",
	"R1"
];
function shopRank(props) {
	const floor = GROUND_FLOORS.includes(typeof props.floor === "string" ? props.floor : "") ? 0 : 3;
	const cat = String(props.cat);
	return floor + (CAT_FIRST.includes(cat) ? 0 : CAT_NEXT.includes(cat) ? 1 : 2);
}
var RANK_EXPR = [
	"+",
	[
		"match",
		[
			"coalesce",
			["get", "floor"],
			""
		],
		GROUND_FLOORS,
		0,
		3
	],
	[
		"match",
		["get", "cat"],
		CAT_FIRST,
		0,
		CAT_NEXT,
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
var GROUND_EXPR = [
	"in",
	[
		"coalesce",
		["get", "floor"],
		""
	],
	["literal", GROUND_FLOORS]
];
var shopKey = (props) => `${String(props.name)}|${typeof props.branch === "string" ? props.branch : ""}`;
var hiddenKeys = /* @__PURE__ */ new Set();
var alsoKeys = null;
var shownKind = null;
var shopsQuiet = false;
var kindOnly = (icon) => shownKind ? [[
	"==",
	icon,
	shownKind
]] : [];
var NOT_SHOP = [
	"all",
	[
		"in",
		["get", "class"],
		["literal", [
			"school",
			"college",
			"library",
			"town_hall",
			"police",
			"fire_station",
			"post",
			"park",
			"stadium",
			"castle",
			"monument",
			"museum",
			"attraction",
			"place_of_worship"
		]]
	],
	[
		"!=",
		["get", "subclass"],
		"books"
	]
];
var BIG_NOT_SHOP = [
	"any",
	NOT_SHOP,
	[
		"==",
		["get", "subclass"],
		"hospital"
	]
];
var BUILDING_NAME_LAYER = "bm-label-bld";
var buildingNameFilter = () => shopsQuiet ? [
	"all",
	["has", "label"],
	false
] : ["has", "label"];
var osmKindOnly = (notShop) => shopsQuiet && !shownKind ? [notShop] : kindOnly(OSM_ICON_EXPR);
var FIRST_EXPR = [
	"match",
	["get", "cat"],
	CAT_FIRST,
	true,
	false
];
var isFirstCat = (cat) => CAT_FIRST.includes(String(cat));
var FOREIGN_KEY = ["get", "key"];
var OWN_KEY = [
	"concat",
	["get", "name"],
	"|",
	[
		"coalesce",
		["get", "branch"],
		""
	]
];
function shopFilter(foreign) {
	if (shopsQuiet && !shownKind) return [
		"all",
		["has", "name"],
		false
	];
	const keyExpr = foreign ? FOREIGN_KEY : OWN_KEY;
	return [
		"all",
		["has", "name"],
		GROUND_EXPR,
		...alsoKeys && !shownKind ? [[
			"any",
			FIRST_EXPR,
			[
				"in",
				keyExpr,
				["literal", [...alsoKeys]]
			]
		]] : [],
		...hiddenKeys.size ? [[
			"match",
			keyExpr,
			[...hiddenKeys],
			false,
			true
		]] : [],
		...kindOnly(SHOP_ICON_EXPR)
	];
}
var KEEP_MAX = 8e3;
function nextPicked(was, wanted, present, keep) {
	const next = new Set(wanted), changed = /* @__PURE__ */ new Set();
	if (keep) {
		let same = true;
		for (const key of present) if (was.has(key) !== next.has(key)) {
			same = false;
			break;
		}
		if (same) return null;
	}
	for (const key of next) if (!was.has(key)) changed.add(key);
	for (const key of was) if (!next.has(key)) {
		if (keep && !present.has(key) && next.size < KEEP_MAX) next.add(key);
		else changed.add(key);
	}
	return changed.size ? {
		picked: next,
		changed
	} : null;
}
var shopTouched = createTouched("shop", ({ properties }) => {
	if (!GROUND_FLOORS.includes(properties.floor ?? "")) return null;
	return typeof properties.key === "string" ? properties.key : shopKey(properties);
});
var osmTouched = createTouched("poi", (feature) => feature.id ?? null);
var hiddenScope = "";
var shownScope = "";
function hideShops(map, keys, present, scope, also = null) {
	const turned = also === null !== (alsoKeys === null), next = nextPicked(hiddenKeys, keys, present, scope === hiddenScope && !turned);
	const wasAlso = alsoKeys ?? /* @__PURE__ */ new Set(), nextAlso = new Set(also ?? []), changed = new Set(next?.changed);
	for (const key of nextAlso) if (!wasAlso.has(key)) changed.add(key);
	for (const key of wasAlso) if (!nextAlso.has(key)) changed.add(key);
	hiddenScope = scope;
	if (!changed.size && !turned) return;
	if (next) hiddenKeys = next.picked;
	alsoKeys = also && nextAlso;
	if (!map.getLayer("bm-label-shop-kr")) return;
	const filter = shopFilter(map.getSource(SHOP_LATIN_SOURCE) !== void 0);
	if (turned) map.setFilter(SHOP_LAYER, filter, { validate: false });
	else refilterTiles(map, SHOP_LAYER, filter, shopTouched(changed));
}
var OSM_SHOP_LAYER = "bm-label-shop";
var BIG_POI_LAYER = "bm-label-poi";
var shownOsm = null;
var osmBase = null;
var bigBase = null;
var pickedIds = (ids) => ids.length && ids.every((id) => Number.isSafeInteger(id)) ? [
	"match",
	["id"],
	ids,
	true,
	false
] : [
	"in",
	["id"],
	["literal", ids]
];
var NOT_REDUCED = ["!", [
	"in",
	["get", "class"],
	["literal", OSM_REDUCED_CLASSES]
]];
function osmShopFilter(base) {
	osmBase = base;
	const kept = shownOsm ? [[
		"any",
		NOT_REDUCED,
		pickedIds([...shownOsm])
	]] : [], kind = osmKindOnly(NOT_SHOP);
	return kept.length || kind.length ? [
		"all",
		base,
		...kept,
		...kind
	] : base;
}
var pickTag = (props, id) => ({
	key: typeof props.key === "string" ? props.key : shopKey(props),
	id,
	reduced: OSM_REDUCED_CLASSES.includes(String(props.class)),
	first: isFirstCat(props.cat)
});
function splitPicked(filter) {
	if (!Array.isArray(filter) || filter[0] !== "all") return {
		base: filter,
		keeps: null
	};
	const same = (one, other) => JSON.stringify(one) === JSON.stringify(other), tests = [];
	const base = filter.filter((part) => {
		if (!Array.isArray(part)) return true;
		if (part[0] === "match" && Array.isArray(part[2]) && part[3] === false && part[4] === true && (same(part[1], OWN_KEY) || same(part[1], FOREIGN_KEY))) {
			const hidden = new Set(part[2]);
			tests.push((tag) => !hidden.has(tag.key));
			return false;
		}
		if (part[0] === "any" && part.length === 3 && same(part[1], FIRST_EXPR)) {
			const [, input, list] = part[2];
			if (!same(input, OWN_KEY) && !same(input, FOREIGN_KEY)) return true;
			const also = new Set(list[1]);
			tests.push((tag) => tag.first || also.has(tag.key));
			return false;
		}
		if (part[0] === "any" && part.length === 3 && same(part[1], NOT_REDUCED)) {
			const [name, input, list] = part[2], ids = name === "match" ? list : list?.[1];
			if (!same(input, ["id"]) || !Array.isArray(ids)) return true;
			const shown = new Set(ids);
			tests.push((tag) => !tag.reduced || shown.has(tag.id));
			return false;
		}
		return true;
	});
	return tests.length ? {
		base,
		keeps: (tag) => tests.every((test) => test(tag))
	} : {
		base: filter,
		keeps: null
	};
}
function bigPoiFilter(base) {
	bigBase = base;
	const kind = osmKindOnly(BIG_NOT_SHOP);
	return kind.length ? [
		"all",
		base,
		...kind
	] : base;
}
function setShopKind(map, kind) {
	if (kind === shownKind) return;
	shownKind = kind;
	refilter(map);
}
function setShopsQuiet(map, on) {
	if (on === shopsQuiet) return;
	shopsQuiet = on;
	if (map.getLayer(BUILDING_NAME_LAYER)) map.setFilter(BUILDING_NAME_LAYER, buildingNameFilter());
	if (!shownKind) refilter(map);
}
function refilter(map) {
	if (map.getLayer("bm-label-shop-kr")) map.setFilter(SHOP_LAYER, shopFilter(map.getSource(SHOP_LATIN_SOURCE) !== void 0));
	if (osmBase && map.getLayer("bm-label-shop")) map.setFilter(OSM_SHOP_LAYER, osmShopFilter(osmBase));
	if (bigBase && map.getLayer(BIG_POI_LAYER)) map.setFilter(BIG_POI_LAYER, bigPoiFilter(bigBase));
}
var osmShopBase = () => osmBase;
function showOsmShops(map, ids, present = /* @__PURE__ */ new Set(), scope = "") {
	if (!ids || !shownOsm) {
		if (!ids && !shownOsm) return;
		shownOsm = ids && new Set(ids);
		shownScope = scope;
		if (osmBase && map.getLayer("bm-label-shop")) map.setFilter(OSM_SHOP_LAYER, osmShopFilter(osmBase));
		return;
	}
	const next = nextPicked(shownOsm, ids, present, scope === shownScope);
	shownScope = scope;
	if (!next) return;
	shownOsm = next.picked;
	if (osmBase && map.getLayer("bm-label-shop")) refilterTiles(map, OSM_SHOP_LAYER, osmShopFilter(osmBase), osmTouched(next.changed));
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
			label = nameReader().korean(name);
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
				key: shopKey(shop.properties),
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
		const features = withLines(shopLatinFeatures(map.querySourceFeatures(SHOP_SOURCE, { sourceLayer: "shop" }), box, labels), "label", NAME_EM);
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
	const later = afterTurn(soon);
	map.on("moveend", later);
	map.on("sourcedata", (event) => {
		if (event.sourceId === "shops" && event.isSourceLoaded) later();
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
			filter: shopFilter(foreign),
			layout: {
				"text-field": foreign ? linesText("label") : NAME_EXPR,
				"text-font": font,
				"text-size": 11,
				"text-anchor": "top",
				"text-offset": [0, .75],
				"text-max-width": linesWidth(NAME_EM),
				"icon-image": [
					"concat",
					"poi-",
					SHOP_ICON_EXPR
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
		if (foreign) followLatinShops(map);
	});
}
export { OSM_SHOP_LAYER, SHOP_LAYER, SHOP_SOURCE, addShopLayer, bigPoiFilter, buildingNameFilter, hideShops, isFirstCat, nextPicked, osmShopBase, osmShopFilter, pickTag, readShopTiles, setShopKind, setShopsQuiet, shopIcon, shopKey, shopLatinFeatures, shopName, shopRank, shopTouched, showOsmShops, splitPicked };
