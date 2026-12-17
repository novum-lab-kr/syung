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
export { createTileStamp, joinStamps };
