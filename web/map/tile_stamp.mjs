// web/map/tile_stamp.mts
var createNumbers = () => {
	const numbers = /* @__PURE__ */ new WeakMap();
	let last = 0;
	return (thing) => {
		let found = numbers.get(thing);
		if (!found) {
			found = ++last;
			numbers.set(thing, found);
		}
		return found;
	};
};
function createTileStamp(map) {
	const numberOf = createNumbers();
	return (sourceId) => {
		const manager = map.style?.tileManagers?.[sourceId];
		if (!manager?.getRenderableIds || !manager.getTileByID) return null;
		let stamp = `${numberOf(manager)}`;
		for (const id of manager.getRenderableIds()) {
			const raw = manager.getTileByID(id)?.latestFeatureIndex?.rawTileData;
			stamp += `,${id}:${raw ? numberOf(raw) : 0}`;
		}
		return stamp;
	};
}
var joinStamps = (...parts) => parts.includes(null) ? null : parts.join("|");
function createTileReader(map) {
	const kept = /* @__PURE__ */ new Map();
	return (slot, sourceId, query, version, parse) => {
		const style = map.style, manager = style?.tileManagers?.[sourceId];
		const tiles = manager?.getRenderableIds && manager.getTileByID ? manager.getRenderableIds().map((id) => manager.getTileByID(id)) : null;
		if (!tiles?.every((tile) => tile?.tileID && tile.querySourceFeatures)) {
			kept.delete(slot);
			return [parse(map.querySourceFeatures(sourceId, query))];
		}
		const full = version === null ? null : joinStamps(sourceId, version, JSON.stringify(query)), before = kept.get(slot), old = full !== null && before?.version === full ? before.parts : null;
		const parts = /* @__PURE__ */ new WeakMap(), seen = /* @__PURE__ */ new Set(), found = [];
		for (const tile of tiles) {
			const { canonical: { key }, overscaledZ: zoom } = tile.tileID, raw = tile.latestFeatureIndex?.rawTileData;
			if (seen.has(key)) continue;
			seen.add(key);
			if (!raw) continue;
			let read = old?.get(raw);
			if (!read || read.zoom !== zoom) {
				const features = [];
				tile.querySourceFeatures(features, {
					...query,
					globalState: style?._globalState
				});
				read = {
					zoom,
					part: parse(features)
				};
			}
			parts.set(raw, read);
			found.push(read.part);
		}
		if (full === null) kept.delete(slot);
		else kept.set(slot, {
			version: full,
			parts
		});
		return found;
	};
}
var drawnTiles = (map, sourceId) => {
	const manager = map.style?.tileManagers?.[sourceId];
	if (!manager?.getRenderableIds || !manager.getTileByID) return null;
	const found = /* @__PURE__ */ new Map();
	for (const id of manager.getRenderableIds()) {
		const tile = manager.getTileByID(id);
		if (!tile?.tileID || !tile.querySourceFeatures) return null;
		const { z, x, y } = tile.tileID.canonical, key = `${z}/${x}/${y}`;
		if (!found.has(key)) found.set(key, tile);
	}
	return found;
};
function queryTiles(map, sourceId, sourceLayer, keys) {
	const tiles = drawnTiles(map, sourceId);
	if (!tiles) return null;
	const features = [];
	for (const [key, tile] of tiles) if (keys.has(key)) tile.querySourceFeatures(features, { sourceLayer });
	return features;
}
function createChangedTiles(map, sources) {
	const numberOf = createNumbers();
	let before = /* @__PURE__ */ new Map();
	return () => {
		const drawn = sources.map(([sourceId]) => drawnTiles(map, sourceId)), first = drawn[0];
		if (!first) {
			before = /* @__PURE__ */ new Map();
			return null;
		}
		const now = /* @__PURE__ */ new Map(), changed = /* @__PURE__ */ new Set();
		for (const [key, tile] of first) {
			if (!tile.latestFeatureIndex?.rawTileData) continue;
			const stamp = drawn.map((tiles) => {
				const raw = tiles?.get(key)?.latestFeatureIndex?.rawTileData;
				return raw ? numberOf(raw) : 0;
			}).join();
			if (before.get(key) !== stamp) changed.add(key);
			now.set(key, stamp);
		}
		const features = sources.map(([sourceId, sourceLayer]) => changed.size ? queryTiles(map, sourceId, sourceLayer, changed) ?? [] : []);
		before = now;
		return {
			keys: [...now.keys()],
			changed,
			features
		};
	};
}
export { createChangedTiles, createTileReader, createTileStamp, joinStamps, queryTiles };
