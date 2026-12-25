// web/map/tile_refilter.mts
var looks = (layer) => JSON.stringify({
	...layer.serialize?.(),
	filter: null
});
function refilterTiles(map, layerId, filter, touched) {
	const style = map.style, layer = style?._layers?.[layerId], sourceId = layer?.source;
	const manager = sourceId ? style?.tileManagers?.[sourceId] : void 0, source = manager?._source, waiting = style?._updatedSources;
	const ready = !!(style && layer?.serialize && sourceId && manager?.reload && source && waiting && style._updatedLayers) && !waiting[sourceId] && !Object.hasOwn(manager, "reload");
	map.setFilter(layerId, filter, { validate: false });
	if (!ready || waiting[sourceId] !== "reload") return;
	const set = layer.filter, before = looks(layer), reload = manager.reload;
	let all = false;
	manager.reload = (changed, options) => {
		if (manager._paused) {
			all = true;
			reload.call(manager, changed, options);
			return;
		}
		delete manager.reload;
		const others = Object.keys(style._updatedLayers).some((id) => id !== layerId && style._layers[id]?.source === sourceId);
		if (all || changed || options || others || style._layers[layerId] !== layer || layer.filter !== set || looks(layer) !== before) {
			reload.call(manager, changed, options);
			return;
		}
		const own = Object.getOwnPropertyDescriptor(source, "shouldReloadTile");
		source.shouldReloadTile = (tile) => tile.state !== "loaded" || !tile.latestFeatureIndex?.rawTileData || touched(tile);
		try {
			reload.call(manager, false, {});
		} finally {
			if (own) Object.defineProperty(source, "shouldReloadTile", own);
			else delete source.shouldReloadTile;
		}
	};
}
function createTouched(sourceLayer, keyOf) {
	const kept = /* @__PURE__ */ new WeakMap();
	return (changed) => (tile) => {
		const raw = tile.latestFeatureIndex?.rawTileData;
		if (!raw || !tile.querySourceFeatures) return true;
		let keys = kept.get(raw);
		if (!keys) {
			const features = [];
			tile.querySourceFeatures(features, { sourceLayer });
			keys = /* @__PURE__ */ new Set();
			for (const feature of features) {
				const key = keyOf(feature);
				if (key !== null) keys.add(key);
			}
			kept.set(raw, keys);
		}
		for (const key of keys) if (changed.has(key)) return true;
		return false;
	};
}
export { createTouched, refilterTiles };
