import { nameReader } from "../lib/place-name.mjs";
import { serverUrl } from "../lib/server_url.mjs";
import { afterTurn } from "../ui/heading_up.mjs";
import { linesText, linesWidth, withLines } from "../lib/label-lines.mjs";
import { buildingNameSpots, isBuildingTile, mergeNameSpots } from "./building_props.mjs";
import { createTileReader } from "./tile_stamp.mjs";
var BUILDING_NAME_LAYER = "bm-label-bld";
var BUILDING_NAME_SOURCE = "bm-bld-name";
var PROTOCOL = "syung-bld";
var OFM_TILEJSON = "https://tiles.openfreemap.org/planet";
var KR_BOX = {
	west: 124.5,
	east: 129.6,
	south: 35.9,
	north: 38.7
};
var NAME_MINZOOM = 17;
function inKrBox(z, x, y) {
	const n = 2 ** z, lng = (tx) => tx / n * 360 - 180, lat = (ty) => Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / n))) * 180 / Math.PI;
	return lng(x + 1) > KR_BOX.west && lng(x) < KR_BOX.east && lat(y) > KR_BOX.south && lat(y + 1) < KR_BOX.north;
}
var tileJsonAsk = null;
function ofmTemplate(map) {
	const known = map.getSource("ofm")?.tiles?.[0];
	if (known) return Promise.resolve(known);
	tileJsonAsk ??= fetch(OFM_TILEJSON).then((res) => res.json()).then((json) => {
		const first = json.tiles?.[0];
		if (typeof first !== "string") throw new Error("OpenFreeMap TileJSON 에 tiles 가 없다");
		return first;
	}).catch((err) => {
		tileJsonAsk = null;
		throw err;
	});
	return tileJsonAsk;
}
var asBuffer = (bytes) => bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer;
async function fetchKr(z, x, y, signal) {
	try {
		const res = await fetch(serverUrl(`./api/buildings/${z}/${x}/${y}.pbf`), { signal });
		if (res.status !== 200) return null;
		const data = new Uint8Array(await res.arrayBuffer());
		return isBuildingTile(data) ? data : null;
	} catch (err) {
		if (signal.aborted) throw err;
		return null;
	}
}
async function fetchOfm(map, z, x, y, signal) {
	const template = await ofmTemplate(map);
	const res = await fetch(template.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y)), { signal });
	if (res.status === 204 || res.status === 404) return /* @__PURE__ */ new Uint8Array(0);
	if (!res.ok) throw new Error(`건물 타일 ${z}/${x}/${y}: ${res.status}`);
	return new Uint8Array(await res.arrayBuffer());
}
async function loadTile(map, url, signal, merge = null) {
	const [kind, ...rest] = url.slice(`${PROTOCOL}://`.length).split("/"), [z, x, y] = rest.map(Number);
	if (kind !== "kr" || !inKrBox(z, x, y)) return { data: asBuffer(await fetchOfm(map, z, x, y, signal)) };
	const [kr, ofm] = await Promise.all([fetchKr(z, x, y, signal), fetchOfm(map, z, x, y, signal).then((data) => ({ data }), (err) => ({ err }))]);
	if (signal.aborted) throw new DOMException("aborted", "AbortError");
	if (!kr) {
		if ("err" in ofm) throw ofm.err;
		return { data: asBuffer(ofm.data) };
	}
	if (!merge || "err" in ofm || !ofm.data.length) return { data: asBuffer(kr) };
	const keep = kr.slice();
	try {
		return { data: asBuffer(await merge(kr, ofm.data, signal)) };
	} catch (err) {
		if (signal.aborted) throw err;
		console.warn("건물 타일 합치기 실패 — 국토부만", z, x, y, err);
		return { data: asBuffer(keep) };
	}
}
function sourceSpec(kind) {
	return {
		type: "vector",
		tiles: [`${PROTOCOL}://${kind}/{z}/{x}/{y}`],
		minzoom: 14,
		maxzoom: 14
	};
}
var current = null;
function addBuildingSource(map, maplibre, kind, merge = null) {
	maplibre.addProtocol(PROTOCOL, (params, abort) => loadTile(map, params.url, abort.signal, merge));
	map.addSource("bld", sourceSpec(kind));
	current = kind;
}
function setBuildingKind(map, kind) {
	if (kind === current || !map.getSource("bld")) return;
	const order = map.getLayersOrder();
	const saved = order.flatMap((id, index) => {
		const layer = map.getLayer(id);
		return layer && "source" in layer && layer.source === "bld" ? [{
			id,
			spec: layer.serialize(),
			before: order[index + 1]
		}] : [];
	});
	for (const { id } of saved) map.removeLayer(id);
	map.removeSource("bld");
	map.addSource("bld", sourceSpec(kind));
	current = kind;
	for (const { spec, before } of saved.reverse()) map.addLayer(spec, before && map.getLayer(before) ? before : void 0);
}
var NAME_EM = 7;
function addBuildingNames(map, { before, font, halo, foreign, filter }) {
	map.addSource(BUILDING_NAME_SOURCE, {
		type: "geojson",
		data: {
			type: "FeatureCollection",
			features: []
		}
	});
	map.addLayer({
		id: BUILDING_NAME_LAYER,
		type: "symbol",
		source: BUILDING_NAME_SOURCE,
		minzoom: NAME_MINZOOM,
		filter,
		layout: {
			"text-field": linesText("label"),
			"text-font": font,
			"text-size": [
				"interpolate",
				["linear"],
				["zoom"],
				17,
				9,
				19,
				10.5
			],
			"text-max-width": linesWidth(NAME_EM),
			"text-padding": 6,
			"symbol-sort-key": ["get", "rank"]
		},
		paint: {
			...halo,
			"text-halo-width": 1.6,
			"text-color": "#66737a"
		}
	}, before);
	const label = foreign ? nameReader().korean : (name) => name;
	let lastKey = "", timer = 0;
	const readTiles = createTileReader(map);
	const rebuild = () => {
		timer = 0;
		const source = map.getSource(BUILDING_NAME_SOURCE);
		if (!source || map.getZoom() < NAME_MINZOOM - .5) return;
		const bounds = map.getBounds(), padLng = (bounds.getEast() - bounds.getWest()) / 2, padLat = (bounds.getNorth() - bounds.getSouth()) / 2;
		const box = {
			west: bounds.getWest() - padLng,
			east: bounds.getEast() + padLng,
			south: bounds.getSouth() - padLat,
			north: bounds.getNorth() + padLat
		};
		let named = [];
		try {
			named = readTiles("names", "bld", {
				sourceLayer: "building",
				filter: ["has", "name"]
			}, "", buildingNameSpots);
		} catch {
			return;
		}
		const features = withLines(mergeNameSpots(named, box, label), "label", NAME_EM);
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
		if (event.sourceId === "bld" && event.isSourceLoaded) later();
	});
	soon();
}
export { BUILDING_NAME_LAYER, addBuildingNames, addBuildingSource, loadTile, setBuildingKind };
