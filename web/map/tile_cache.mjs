// web/map/tile_cache.mts
function capTileCache(map, limits) {
	map.on("sourcedata", ({ sourceId }) => {
		const limit = limits[sourceId];
		if (limit === void 0) return;
		const manager = map.style?.tileManagers?.[sourceId];
		if (manager && manager._maxTileCacheSize !== limit) manager._maxTileCacheSize = limit;
	});
}
export { capTileCache };
