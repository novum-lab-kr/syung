import { serverUrl } from "../lib/server_url.mjs";
import { readTileJson, tileUrl } from "./tilejson.mjs";
// web/map/sidewalks.mts
var SIDEWALK_SOURCE = "sidewalks";
var SIDEWALK_LAYER = "bm-sidewalk";
var MINZOOM = 14;
var BOX = [
	124.5,
	35.9,
	129.6,
	38.7
];
var tilesAsk = null;
var BEFORE = "bm-road-far";
var LOOK = "bm-road-walk";
function addSidewalkLayer(map) {
	tilesAsk ??= fetch(serverUrl("./api/sidewalks/tiles.json")).then((res) => res.ok ? res.json() : null).then(readTileJson).catch(() => null);
	tilesAsk.then((tiles) => {
		if (!tiles || tiles.maxzoom < MINZOOM || map.getSource("sidewalks") || !map.getLayer(BEFORE) || !map.getLayer(LOOK)) return;
		map.addSource(SIDEWALK_SOURCE, {
			type: "vector",
			tiles: [tileUrl(tiles.tiles)],
			minzoom: tiles.minzoom,
			maxzoom: tiles.maxzoom,
			bounds: BOX
		});
		const paint = (map.getLayer(LOOK)?.serialize())?.paint ?? {};
		const color = typeof paint["line-color"] === "string" ? paint["line-color"] : "#e2ddd3", opacity = typeof paint["line-opacity"] === "number" ? paint["line-opacity"] : 1;
		map.addLayer({
			id: SIDEWALK_LAYER,
			type: "fill",
			source: SIDEWALK_SOURCE,
			"source-layer": "sidewalk",
			minzoom: MINZOOM,
			paint: {
				"fill-color": color,
				"fill-opacity": opacity
			}
		}, BEFORE);
	});
}
export { SIDEWALK_LAYER, SIDEWALK_SOURCE, addSidewalkLayer };
