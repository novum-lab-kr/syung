import { serverUrl } from "../lib/server_url.mjs";
// web/map/tilejson.mts
function readTileJson(json) {
	if (!json || typeof json !== "object") return null;
	const { tiles, minzoom, maxzoom, bounds } = json;
	const first = Array.isArray(tiles) ? tiles[0] : null;
	if (typeof first !== "string" || !first.includes("{z}") || typeof minzoom !== "number" || typeof maxzoom !== "number") return null;
	return {
		tiles: first,
		minzoom,
		maxzoom,
		bounds: Array.isArray(bounds) && bounds.length === 4 && bounds.every((value) => typeof value === "number" && Number.isFinite(value)) ? bounds : null
	};
}
function tileUrl(path) {
	return new URL(serverUrl(path.replace(/^\//, "./")), globalThis.location?.href).href.replace(/%7B/gi, "{").replace(/%7D/gi, "}");
}
export { readTileJson, tileUrl };
