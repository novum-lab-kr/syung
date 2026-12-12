import { serverUrl } from "../lib/server_url.mjs";
import { romanizeKorean } from "../lib/romanize.mjs";
import { buildingNamePoints, isBuildingTile } from "./building_props.mjs";
var BUILDING_NAME_LAYER = "bm-label-bld";
var BUILDING_NAME_SOURCE = "bm-bld-name";
var PROTOCOL = "syung-bld";
var OFM_TILEJSON = "https://tiles.openfreemap.org/planet";
var KR_BUILDINGS_ATTRIBUTION = "<a href=\"https://www.vworld.kr/\" target=\"_blank\" rel=\"noopener\">국토교통부 GIS건물통합정보(V-World)</a>";
var KR_BOX = {
	west: 124.5,
	east: 127.9,
	south: 36.8,
	north: 38.4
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
async function loadTile(map, url, signal) {
	const [kind, ...rest] = url.slice(`${PROTOCOL}://`.length).split("/"), [z, x, y] = rest.map(Number);
	if (kind === "kr" && inKrBox(z, x, y)) try {
		const res = await fetch(serverUrl(`./api/buildings/${z}/${x}/${y}.pbf`), { signal });
		if (res.status === 200) {
			const data = await res.arrayBuffer();
			if (isBuildingTile(new Uint8Array(data))) return { data };
		}
	} catch (err) {
		if (signal.aborted) throw err;
	}
	const template = await ofmTemplate(map);
	const res = await fetch(template.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y)), { signal });
	if (res.status === 204 || res.status === 404) return { data: /* @__PURE__ */ new ArrayBuffer(0) };
	if (!res.ok) throw new Error(`건물 타일 ${z}/${x}/${y}: ${res.status}`);
	return { data: await res.arrayBuffer() };
}
function sourceSpec(kind) {
	return {
		type: "vector",
		tiles: [`${PROTOCOL}://${kind}/{z}/{x}/{y}`],
		minzoom: 14,
		maxzoom: 14,
		...kind === "kr" ? { attribution: KR_BUILDINGS_ATTRIBUTION } : {}
	};
}
var current = null;
function addBuildingSource(map, maplibre, kind) {
	maplibre.addProtocol(PROTOCOL, (params, abort) => loadTile(map, params.url, abort.signal));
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
function addBuildingNames(map, { before, font, halo, foreign }) {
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
		layout: {
			"text-field": ["get", "label"],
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
			"text-max-width": 7,
			"text-padding": 6,
			"symbol-sort-key": ["get", "rank"]
		},
		paint: {
			...halo,
			"text-halo-width": 1.6,
			"text-color": "#66737a"
		}
	}, before);
	const label = foreign ? (name) => romanizeKorean(name) : (name) => name;
	let lastKey = "", timer = 0;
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
		let found = [];
		try {
			found = map.querySourceFeatures("bld", {
				sourceLayer: "building",
				filter: ["has", "name"]
			});
		} catch {
			return;
		}
		const features = buildingNamePoints(found, box, label);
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
		if (event.sourceId === "bld" && event.isSourceLoaded) soon();
	});
	soon();
}
export { BUILDING_NAME_LAYER, KR_BUILDINGS_ATTRIBUTION, addBuildingNames, addBuildingSource, loadTile, setBuildingKind };
