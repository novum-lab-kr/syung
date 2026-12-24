import { serverUrl } from "../lib/server_url.mjs";
import { readTileJson, tileUrl } from "../map/tilejson.mjs";
import { decodeTile } from "./mvt.mjs";
// web/city/crosswalks.mts
var ZOOM = 14;
var TIMEOUT_MS = 15e3;
var RETRY_MS = 6e4;
function readCrosswalks(buffer) {
	const out = [], layer = decodeTile(buffer, /* @__PURE__ */ new Set(["crosswalk"])).crosswalk;
	if (!layer) return out;
	for (let index = 0; index < layer.length; index++) {
		const feature = layer.feature(index), { dir, len, dep } = feature.properties;
		if (typeof dir !== "number" || typeof len !== "number" || !(len > 0)) continue;
		for (const [point] of feature.loadGeometry()) {
			if (!point || point.x < 0 || point.y < 0 || point.x >= layer.extent || point.y >= layer.extent) continue;
			out.push(point.x / layer.extent, point.y / layer.extent, dir * Math.PI / 180, len, typeof dep === "number" && dep > 0 ? dep : 0);
		}
	}
	return out;
}
function createCrosswalks(get = (input, init) => fetch(input, init), clock = () => performance.now()) {
	const once = (ask) => {
		let held = null, failedAt = -Infinity;
		return () => {
			if (!held || clock() - failedAt > 6e4 && failedAt > -Infinity) {
				failedAt = -Infinity;
				held = ask().catch(() => null).then((value) => {
					if (value === null) failedAt = clock();
					return value;
				});
			}
			return held;
		};
	};
	const ask = (url) => get(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
	const address = once(async () => {
		const res = await ask(serverUrl("./api/crosswalks/tiles.json"));
		const tiles = res.ok ? readTileJson(await res.json()) : null;
		return tiles && tiles.minzoom <= ZOOM && tiles.maxzoom >= ZOOM ? tileUrl(tiles.tiles) : null;
	});
	const cells = /* @__PURE__ */ new Map();
	return (x, y) => {
		const key = `${x}/${y}`;
		let cell = cells.get(key);
		if (!cell) cells.set(key, cell = once(async () => {
			const template = await address();
			if (!template) return null;
			const res = await ask(template.replace("{z}", String(ZOOM)).replace("{x}", String(x)).replace("{y}", String(y)));
			if (res.status === 204) return [];
			return res.ok ? readCrosswalks(await res.arrayBuffer()) : null;
		}));
		return cell();
	};
}
var crosswalksAt = createCrosswalks();
export { RETRY_MS, createCrosswalks, crosswalksAt, readCrosswalks };
