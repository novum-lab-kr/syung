// web/map/tile_stamp.mts
function createTileStamp(map) {
	const numbers = /* @__PURE__ */ new WeakMap();
	let last = 0;
	const numberOf = (thing) => {
		let found = numbers.get(thing);
		if (!found) {
			found = ++last;
			numbers.set(thing, found);
		}
		return found;
	};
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
export { createTileReader, createTileStamp, joinStamps };
