import { tr } from "../i18n/index.mjs";
import { afterTurn } from "./heading_up.mjs";
import { buildingBaseM, buildingHeightExpr, buildingHeightM } from "../map/building_props.mjs";
import { createTileReader, createTileStamp, joinStamps } from "../map/tile_stamp.mjs";
import "../map/buildings.mjs";
import { groupByFloor, grownRing, headLines, heightOnSight, hiddenShopKeys, insideRing, isGroundFloor, keptOsmShops, readFloor, sameShopKind, shopCellM, sortShops } from "../map/shop_floors.mjs";
import { osmKind, shopIcon } from "../map/shop_kinds.mjs";
import { OSM_SHOP_LAYER, SHOP_LAYER, SHOP_SOURCE, hideShops, isFirstCat, osmShopBase, setShopKind, setShopsQuiet, shopKey, shopName, shopRank, showOsmShops } from "../map/shops.mjs";
// web/ui/building_shops.mts
var MALL_NAME = /지하\s*(쇼핑|상가)|쇼핑\s*센터|지하상가|지하도\s*상가/;
var MALL_RADIUS_M = 120;
var MIN_SHOPS = 2;
var GRID_DEG = 5e-4;
var M_PER_DEG_LAT = 111320;
var metersBetween = (one, two) => Math.hypot((one[0] - two[0]) * M_PER_DEG_LAT * Math.cos(one[1] * Math.PI / 180), (one[1] - two[1]) * M_PER_DEG_LAT);
var ringsOf = (feature) => {
	const geometry = feature.geometry;
	if (geometry.type === "Polygon") return geometry.coordinates[0] ? [geometry.coordinates[0]] : [];
	if (geometry.type === "MultiPolygon") return geometry.coordinates.flatMap((polygon) => polygon[0] ? [polygon[0]] : []);
	return [];
};
var box = (ring) => {
	let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
	for (const [lng, lat] of ring) {
		if (lng < west) west = lng;
		if (lng > east) east = lng;
		if (lat < south) south = lat;
		if (lat > north) north = lat;
	}
	return {
		west,
		east,
		south,
		north
	};
};
var ringCell = (col, row) => col * 1048576 + row;
var packRings = (features) => {
	const rings = features.flatMap(ringsOf), starts = new Uint32Array(rings.length + 1), edges = new Float64Array(rings.length * 4), cells = /* @__PURE__ */ new Map();
	rings.forEach((ring, index) => {
		starts[index + 1] = starts[index] + ring.length;
	});
	const points = new Float64Array(starts[rings.length] * 2);
	rings.forEach((ring, index) => {
		let to = starts[index] * 2;
		for (const [lng, lat] of ring) {
			points[to++] = lng;
			points[to++] = lat;
		}
		const edge = box(ring);
		edges.set([
			edge.west,
			edge.east,
			edge.south,
			edge.north
		], index * 4);
		for (let col = Math.floor(edge.west / GRID_DEG); col <= Math.floor(edge.east / GRID_DEG); col++) for (let row = Math.floor(edge.south / GRID_DEG); row <= Math.floor(edge.north / GRID_DEG); row++) {
			const cell = ringCell(col, row), list = cells.get(cell);
			if (list) list.push(index);
			else cells.set(cell, [index]);
		}
	});
	return {
		points,
		starts,
		edges,
		cells
	};
};
var insidePacked = ({ points, starts, edges }, index, at) => {
	const edge = index * 4;
	if (at[0] < edges[edge] || at[0] > edges[edge + 1] || at[1] < edges[edge + 2] || at[1] > edges[edge + 3]) return false;
	const from = starts[index], to = starts[index + 1];
	let inside = false;
	for (let corner = from, prev = to - 1; corner < to; prev = corner++) {
		const ax = points[corner * 2], ay = points[corner * 2 + 1], bx = points[prev * 2], by = points[prev * 2 + 1];
		if (ay > at[1] !== by > at[1] && at[0] < (bx - ax) * (at[1] - ay) / (by - ay) + ax) inside = !inside;
	}
	return inside;
};
var PICK_SOURCE = "bshop-pick";
var PICK_SOURCE_3D = "bshop-pick-solid";
var PICK_FILL = "bshop-pick-fill";
var PICK_LINE = "bshop-pick-line";
var PICK_3D = "bshop-pick-3d";
var PICK_COLOR = {
	light: {
		fill: "#ffd400",
		line: "#141414",
		solid: "#ffd400"
	},
	dark: {
		fill: "#ffd400",
		line: "#fff6c2",
		solid: "#ffd400"
	}
};
var SHEET_GAP_PX = 40;
var PICK_GROW_M = .6;
function createBuildingShops({ map, open, sheet, sheetPad, solid, dark, off, onShown }) {
	let malls = [], mallShops = /* @__PURE__ */ new Map();
	let kind = null;
	const ofKind = (list) => kind ? list.filter((shop) => shop.icon === kind) : list;
	let quiet = false;
	let picked = false, shown = false, swapping = false;
	const pickLayers = () => {
		const colors = PICK_COLOR[dark() ? "dark" : "light"];
		for (const id of [PICK_SOURCE, PICK_SOURCE_3D]) if (!map.getSource(id)) map.addSource(id, {
			type: "geojson",
			data: {
				type: "FeatureCollection",
				features: []
			}
		});
		if (!map.getLayer(PICK_FILL)) map.addLayer({
			id: PICK_FILL,
			type: "fill",
			source: PICK_SOURCE,
			paint: {
				"fill-color": colors.fill,
				"fill-opacity": .6
			}
		}, map.getLayer("routes") ? "routes" : void 0);
		if (!map.getLayer(PICK_LINE)) map.addLayer({
			id: PICK_LINE,
			type: "line",
			source: PICK_SOURCE,
			paint: {
				"line-color": colors.line,
				"line-width": 2.5
			}
		}, map.getLayer("routes") ? "routes" : void 0);
		if (!map.getLayer(PICK_3D)) {
			const order = map.getStyle().layers.map((layer) => layer.id), after = order[order.indexOf("bm-bld3d") + 1];
			map.addLayer({
				id: PICK_3D,
				type: "fill-extrusion",
				source: PICK_SOURCE_3D,
				paint: {
					"fill-extrusion-color": colors.solid,
					"fill-extrusion-opacity": .9,
					"fill-extrusion-height": [
						"interpolate",
						["linear"],
						["zoom"],
						15,
						0,
						16,
						[
							"+",
							buildingHeightExpr(10),
							.4
						]
					],
					"fill-extrusion-base": [
						"coalesce",
						["get", "render_min_height"],
						0
					]
				}
			}, order.includes("bm-bld3d") && after ? after : void 0);
		}
		for (const [id, prop, value] of [
			[
				PICK_FILL,
				"fill-color",
				colors.fill
			],
			[
				PICK_LINE,
				"line-color",
				colors.line
			],
			[
				PICK_3D,
				"fill-extrusion-color",
				colors.solid
			]
		]) map.setPaintProperty(id, prop, value);
		syncPick();
	};
	const syncPick = () => {
		if (!map.getLayer(PICK_3D)) return;
		const raised = !!map.getLayer("bm-bld3d") && solid();
		const want = (id, on) => {
			const value = on ? "visible" : "none";
			if (map.getLayoutProperty(id, "visibility") !== value) map.setLayoutProperty(id, "visibility", value);
		};
		want(PICK_3D, picked && raised);
		want(PICK_FILL, picked && !raised);
		want(PICK_LINE, picked);
	};
	map.on("styledata", () => {
		if (picked) syncPick();
	});
	const unpick = () => {
		if (!picked) return;
		picked = false;
		for (const id of [PICK_SOURCE, PICK_SOURCE_3D]) map.getSource(id)?.setData({
			type: "FeatureCollection",
			features: []
		});
		syncPick();
	};
	const gone = () => {
		unpick();
		if (shown && !swapping) {
			shown = false;
			onShown?.(false);
		}
	};
	const show = (view) => {
		swapping = true;
		try {
			open(view, gone);
		} finally {
			swapping = false;
		}
		shown = true;
		onShown?.(true);
	};
	const wasOpen = (record) => /(^|\s)open(\s|$)/.test(record.oldValue ?? "");
	new MutationObserver((records) => {
		if (shown && !sheet.classList.contains("open") && records.some(wasOpen)) gone();
	}).observe(sheet, {
		attributes: true,
		attributeFilter: ["class"],
		attributeOldValue: true
	});
	const pick = (ring, props) => {
		pickLayers();
		picked = true;
		const heights = Object.fromEntries([
			"height",
			"floors",
			"render_height",
			"render_min_height"
		].filter((key) => props[key] != null).map((key) => [key, Number(props[key])]));
		map.getSource(PICK_SOURCE)?.setData({
			type: "Feature",
			properties: {},
			geometry: {
				type: "Polygon",
				coordinates: [ring.map(([lng, lat]) => [lng, lat])]
			}
		});
		map.getSource(PICK_SOURCE_3D)?.setData({
			type: "Feature",
			properties: heights,
			geometry: {
				type: "Polygon",
				coordinates: [grownRing(ring, PICK_GROW_M)]
			}
		});
		syncPick();
		requestAnimationFrame(() => {
			if (!picked) return;
			const edge = box(ring), height = map.getContainer().clientHeight, pad = sheetPad();
			const corners = [
				[edge.west, edge.north],
				[edge.east, edge.north],
				[edge.west, edge.south],
				[edge.east, edge.south]
			].map((at) => map.project(at).y);
			if (Math.max(...corners) <= height - pad - SHEET_GAP_PX && Math.min(...corners) >= SHEET_GAP_PX) return;
			map.easeTo({
				center: [(edge.west + edge.east) / 2, (edge.south + edge.north) / 2],
				padding: {
					top: 0,
					bottom: pad,
					left: 0,
					right: 0
				},
				duration: 500
			});
		});
	};
	const readTiles = createTileReader(map);
	let twoCats = /* @__PURE__ */ new Set();
	const shops = () => {
		const parts = readTiles("shops", SHOP_SOURCE, { sourceLayer: "shop" }, "", (features) => {
			const list = [];
			for (const feature of features) {
				const name = shopName(feature.properties);
				if (feature.geometry.type !== "Point" || !name) continue;
				const at = feature.geometry.coordinates, twin = `${name}|${String(feature.properties.floor ?? "")}|${at[0].toFixed(6)},${at[1].toFixed(6)}`;
				const branch = typeof feature.properties.branch === "string" ? feature.properties.branch.trim() : "";
				list.push({
					twin,
					shop: {
						name: String(feature.properties.name).trim(),
						branch,
						icon: shopIcon(feature.properties),
						floor: feature.properties.floor,
						cat: feature.properties.cat,
						at,
						rank: shopRank(feature.properties),
						key: shopKey(feature.properties)
					}
				});
			}
			return list;
		});
		const found = [], seen = /* @__PURE__ */ new Map();
		twoCats = /* @__PURE__ */ new Set();
		for (const list of parts) for (const { shop, twin } of list) {
			const kept = seen.get(twin);
			if (!kept) {
				seen.set(twin, shop);
				found.push(shop);
			} else if (isFirstCat(kept.cat) !== isFirstCat(shop.cat)) twoCats.add(shop.key);
		}
		return found;
	};
	const ringGrid = () => {
		const parts = readTiles("rings", "bld", { sourceLayer: "building" }, "", packRings);
		return (at) => {
			const cell = ringCell(Math.floor(at[0] / GRID_DEG), Math.floor(at[1] / GRID_DEG));
			let first = 0;
			for (const part of parts) {
				for (const index of part.cells.get(cell) ?? []) if (insidePacked(part, index, at)) return first + index;
				first += part.starts.length - 1;
			}
			return -1;
		};
	};
	const stampOf = createTileStamp(map);
	let osmDone = null, osmDoneBase = null, shopsDone = null;
	const refreshOsm = () => {
		const zoom = map.getZoom(), cellM = shopCellM(zoom), base = osmShopBase();
		if (zoom < 16) return;
		if (!cellM || !base || !map.getSource("ofm")) {
			osmDone = null;
			showOsmShops(map, null);
			return;
		}
		const stamp = joinStamps(stampOf("ofm"), kind ?? "", cellM);
		if (stamp !== null && stamp === osmDone && base === osmDoneBase) return;
		const found = readTiles("osm", "ofm", {
			sourceLayer: "poi",
			filter: base
		}, kind ?? "", (features) => {
			const list = [];
			for (const feature of features) {
				const props = feature.properties, id = feature.id;
				if (feature.geometry.type !== "Point" || id == null) continue;
				if (kind && osmKind(props.class, props.subclass) !== kind) continue;
				list.push({
					id,
					name: String(props.name),
					cls: String(props.class),
					sub: String(props.subclass ?? ""),
					rank: Number(props.rank) || 0,
					at: feature.geometry.coordinates
				});
			}
			return list;
		}).flat();
		showOsmShops(map, keptOsmShops(found, cellM, !kind), new Set(found.map((shop) => shop.id)), `${kind ?? ""}|${cellM}`);
		osmDone = stamp;
		osmDoneBase = base;
	};
	let held = false, missed = false;
	const refresh = () => {
		if (quiet && !kind) return;
		if (held) {
			missed = true;
			return;
		}
		refreshOsm();
		if (!map.getSource("shops") || map.getZoom() < 16) return;
		const cellM = shopCellM(map.getZoom()), stamp = joinStamps(stampOf("ofm"), stampOf(SHOP_SOURCE), stampOf("bld"), kind ?? "", cellM);
		if (stamp !== null && stamp === shopsDone) return;
		const found = /* @__PURE__ */ new Map();
		for (const mall of readTiles("malls", "ofm", { sourceLayer: "poi" }, "", (features) => {
			const list = [];
			for (const feature of features) {
				const props = feature.properties, name = typeof props.name === "string" ? props.name : "";
				if (feature.geometry.type !== "Point" || !MALL_NAME.test(name) || !(Number(props.layer) < 0 || Number(props.level) < 0)) continue;
				list.push({
					name,
					at: feature.geometry.coordinates
				});
			}
			return list;
		}).flat()) if (!found.has(mall.name)) found.set(mall.name, mall);
		malls = [...found.values()];
		const all = shops(), ringOf = ringGrid(), next = /* @__PURE__ */ new Map();
		const where = new Map(all.map((shop) => [shop, ringOf(shop.at)]));
		const mallFloor = (floor) => {
			const level = readFloor(floor).kind;
			return level === "under" || level === "unknown" && !String(floor ?? "").trim();
		};
		for (const mall of malls) next.set(mall.name, all.filter((shop) => where.get(shop) === -1 && mallFloor(shop.floor) && metersBetween(shop.at, mall.at) <= MALL_RADIUS_M));
		mallShops = next;
		const inMall = new Set([...next.values()].flat());
		const hidden = hiddenShopKeys(ofKind(all).map((shop) => ({
			...shop,
			rank: kind ? 0 : shop.rank,
			name: shop.branch ? `${shop.name} ${shop.branch}` : shop.name,
			ring: where.get(shop) ?? -1,
			mall: inMall.has(shop)
		})), cellM);
		const present = new Set(all.map((shop) => shop.key)), scope = `${kind ?? ""}|${cellM}`;
		if (kind || !cellM) hideShops(map, hidden, present, scope);
		else {
			const gone = new Set(hidden), ground = all.filter((shop) => isGroundFloor(shop.floor));
			const firsts = /* @__PURE__ */ new Set([...ground.filter((shop) => isFirstCat(shop.cat)).map((shop) => shop.key), ...twoCats]);
			const also = [.../* @__PURE__ */ new Set([...ground.filter((shop) => !isFirstCat(shop.cat)).map((shop) => shop.key), ...twoCats])].filter((key) => !gone.has(key)).sort();
			hideShops(map, hidden.filter((key) => firsts.has(key)), present, scope, also);
		}
		shopsDone = stamp;
	};
	let timer = 0;
	const soon = () => {
		if (!timer) timer = window.setTimeout(() => {
			timer = 0;
			refresh();
		}, 300);
	};
	const later = afterTurn(soon);
	map.on("moveend", later);
	map.on("sourcedata", (event) => {
		if (event.isSourceLoaded && [
			"shops",
			"bld",
			"ofm"
		].includes(event.sourceId)) later();
	});
	const openMall = (name) => {
		const list = sameShopKind(mallShops.get(name) ?? []);
		if (!list.length) return false;
		if (sortShops(list).length < MIN_SHOPS) return false;
		const shopsSorted = sortShops(ofKind(list));
		if (!shopsSorted.length) return false;
		show({
			title: name,
			sub: tr("지하상가 · 가게 {n}곳", { n: shopsSorted.length }),
			floors: 0,
			groups: groupByFloor(shopsSorted)
		});
		return true;
	};
	const openBuilding = (ring, props) => {
		const edge = box(ring);
		const list = sameShopKind(shops().filter((shop) => shop.at[0] >= edge.west && shop.at[0] <= edge.east && shop.at[1] >= edge.south && shop.at[1] <= edge.north && insideRing(shop.at, ring)));
		if (!list.length) return "none";
		const floors = Number(props.floors) > 0 ? Number(props.floors) : 0;
		if (sortShops(list, floors).length < MIN_SHOPS) return "few";
		const ofThat = ofKind(list), shopsSorted = sortShops(ofThat, floors);
		if (!shopsSorted.length) return "few";
		show({
			...headLines(props.name, props.use, floors, ofThat),
			floors,
			groups: groupByFloor(shopsSorted)
		});
		pick(ring, props);
		return "opened";
	};
	const ringAt = (at) => {
		const pad = 1e-6, rings = [];
		for (const feature of map.querySourceFeatures("bld", { sourceLayer: "building" })) for (const ring of ringsOf(feature)) {
			const edge = box(ring);
			if (at[0] >= edge.west - pad && at[0] <= edge.east + pad && at[1] >= edge.south - pad && at[1] <= edge.north + pad && insideRing(at, ring)) rings.push({
				ring,
				props: feature.properties
			});
		}
		return rings[0] ?? null;
	};
	const solidsAt = (at) => {
		const view = map.painter.transform, eye = view.getCameraLngLat(), eyeM = view.getCameraAltitude(), hits = [];
		const sight = box([at, [eye.lng, eye.lat]]);
		const drawn = map.getFilter("bm-bld3d");
		for (const feature of map.querySourceFeatures("bld", {
			sourceLayer: "building",
			...drawn && { filter: drawn }
		})) for (const ring of ringsOf(feature)) {
			const edge = box(ring);
			if (edge.west > sight.east || edge.east < sight.west || edge.south > sight.north || edge.north < sight.south) continue;
			const height = buildingHeightM(feature.properties), seen = heightOnSight([eye.lng, eye.lat], eyeM, at, ring, buildingBaseM(feature.properties), Number.isFinite(height) ? height : 10);
			if (seen != null) hits.push({
				ring,
				props: feature.properties,
				seen
			});
		}
		return hits.sort((one, two) => two.seen - one.seen);
	};
	const isShopLabel = (label) => label.layer.id === "bm-label-shop-kr" || osmKind(label.properties.class, label.properties.subclass) !== "other";
	const layersHere = (ids) => ids.filter((id) => map.getLayer(id));
	return {
		hold(on) {
			held = on;
			if (!on && missed) {
				missed = false;
				refresh();
			}
		},
		setKind(next) {
			if (next === kind) return;
			kind = next;
			setShopKind(map, next);
			refresh();
		},
		setQuiet(on) {
			if (on === quiet) return;
			quiet = on;
			setShopsQuiet(map, on);
			refresh();
		},
		get kind() {
			return kind;
		},
		tap(point, lngLat) {
			if (quiet || off() || !map.getSource("shops") || map.getZoom() < 16) return false;
			const labels = map.queryRenderedFeatures(point, { layers: layersHere([
				SHOP_LAYER,
				OSM_SHOP_LAYER,
				"bm-label-poi"
			]) });
			for (const label of labels) {
				const name = typeof label.properties.name === "string" ? label.properties.name : "";
				const isMall = malls.some((mall) => mall.name === name);
				if (isMall && mallShops.get(name)?.length) return openMall(name);
				if (label.geometry.type === "Point") {
					const found = ringAt(label.geometry.coordinates);
					const result = found ? openBuilding(found.ring, found.props) : "none";
					if (result !== "none") return result === "opened";
				}
				if (!isMall && isShopLabel(label)) return false;
			}
			if (solid() && map.getLayer("bm-bld3d") && map.getLayoutProperty("bm-bld3d", "visibility") === "none") for (const { ring, props } of solidsAt([lngLat.lng, lngLat.lat])) {
				const result = openBuilding(ring, props);
				if (result !== "none") return result === "opened";
			}
			for (const building of map.queryRenderedFeatures(point, { layers: layersHere(["bm-bld3d", "bm-bld"]) })) {
				const found = ringsOf(building).find((ring) => insideRing([lngLat.lng, lngLat.lat], ring)) ?? ringsOf(building)[0];
				const result = found ? openBuilding(found, building.properties) : "none";
				if (result !== "none") return result === "opened";
			}
			const found = ringAt([lngLat.lng, lngLat.lat]);
			return !!found && openBuilding(found.ring, found.props) === "opened";
		}
	};
}
export { createBuildingShops };
