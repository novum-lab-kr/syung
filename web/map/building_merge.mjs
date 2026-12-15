import { encodeLayer, readLayer, ringsOf } from "./real_roads.mjs";
// web/map/building_merge.mts
var GRID = 512;
var OVERLAP_SHARE = .3;
function eachCell(rings, cell, visit) {
	let top = Infinity, bottom = -Infinity;
	for (const ring of rings) for (const [, y] of ring) {
		if (y < top) top = y;
		if (y > bottom) bottom = y;
	}
	const rowFrom = Math.max(0, Math.ceil(top / cell - .5)), rowTo = Math.min(GRID - 1, Math.floor(bottom / cell - .5));
	const cross = [];
	for (let row = rowFrom; row <= rowTo; row++) {
		const y = (row + .5) * cell;
		cross.length = 0;
		for (const ring of rings) for (let i = 1; i < ring.length; i++) {
			const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
			if (ay <= y !== by <= y) cross.push(ax + (y - ay) / (by - ay) * (bx - ax));
		}
		cross.sort((left, right) => left - right);
		for (let k = 0; k + 1 < cross.length; k += 2) {
			const colFrom = Math.max(0, Math.ceil(cross[k] / cell - .5)), colTo = Math.min(GRID - 1, Math.floor(cross[k + 1] / cell - .5));
			for (let col = colFrom; col <= colTo; col++) visit(row * GRID + col);
		}
	}
}
function centerCell(rings, cell) {
	const outer = rings[0];
	if (!outer?.length) return -1;
	let sumX = 0, sumY = 0;
	for (const [x, y] of outer) {
		sumX += x;
		sumY += y;
	}
	const col = Math.floor(sumX / outer.length / cell), row = Math.floor(sumY / outer.length / cell);
	return col >= 0 && col < GRID && row >= 0 && row < GRID ? row * GRID + col : -1;
}
var cleanProps = (props) => Object.fromEntries(Object.entries(props).filter((entry) => entry[1] !== null));
function mergeBuildingTiles(kr, ofm) {
	const own = readLayer(kr, "building"), extra = readLayer(ofm, "building");
	if (!extra.feats.length) return kr;
	const extent = own.extent, cell = extent / GRID, scale = extent / extra.extent;
	const taken = new Uint8Array(GRID * GRID), ownFeats = [];
	for (const feat of own.feats) {
		if (feat.type !== 3) continue;
		const rings = ringsOf(feat.geom);
		eachCell(rings, cell, (index) => {
			taken[index] = 1;
		});
		ownFeats.push({
			type: 3,
			parts: rings,
			props: cleanProps(feat.props)
		});
	}
	const added = [];
	for (const feat of extra.feats) {
		if (feat.type !== 3) continue;
		const rings = ringsOf(feat.geom).map((ring) => ring.map(([x, y]) => [Math.round(x * scale), Math.round(y * scale)]));
		let cells = 0, covered = 0;
		eachCell(rings, cell, (index) => {
			cells++;
			covered += taken[index];
		});
		if (!cells) {
			const index = centerCell(rings, cell);
			cells = 1;
			covered = index >= 0 ? taken[index] : 0;
		}
		if (covered / cells >= OVERLAP_SHARE) continue;
		added.push({
			...feat.id === void 0 ? {} : { id: feat.id },
			type: 3,
			parts: rings,
			props: cleanProps(feat.props)
		});
	}
	if (!added.length) return kr;
	return encodeLayer("building", [...ownFeats, ...added], extent);
}
export { mergeBuildingTiles };
