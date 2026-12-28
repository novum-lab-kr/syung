import { buildingBaseM, buildingHeightM } from "./building_props.mjs";
import { encodeLayer, readLayer, ringsOf } from "./real_roads.mjs";
// web/map/building_merge.mts
var GRID = 512;
var PAD = 12;
var SIDE = GRID + PAD * 2;
var OVERLAP_SHARE = .3;
var SAME_SHARE = .5;
var OTHER_SHARE = .2;
var OFM_DEFAULT_M = 5;
function eachCell(rings, cell, visit) {
	let top = Infinity, bottom = -Infinity;
	for (const ring of rings) for (const [, y] of ring) {
		if (y < top) top = y;
		if (y > bottom) bottom = y;
	}
	const rowFrom = Math.max(-PAD, Math.ceil(top / cell - .5)), rowTo = Math.min(GRID + PAD - 1, Math.floor(bottom / cell - .5));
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
			const colFrom = Math.max(-PAD, Math.ceil(cross[k] / cell - .5)), colTo = Math.min(GRID + PAD - 1, Math.floor(cross[k + 1] / cell - .5));
			for (let col = colFrom; col <= colTo; col++) visit((row + PAD) * SIDE + col + PAD);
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
	const col = Math.floor(sumX / outer.length / cell) + PAD, row = Math.floor(sumY / outer.length / cell) + PAD;
	return col >= 0 && col < SIDE && row >= 0 && row < SIDE ? row * SIDE + col : -1;
}
function signedArea(ring) {
	let twice = 0;
	for (let i = 1; i < ring.length; i++) twice += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
	return twice / 2;
}
function shapeOf(rings) {
	let area = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
	for (const ring of rings) {
		area += signedArea(ring);
		for (const [x, y] of ring) {
			x0 = Math.min(x0, x);
			y0 = Math.min(y0, y);
			x1 = Math.max(x1, x);
			y1 = Math.max(y1, y);
		}
	}
	return {
		rings,
		area: Math.abs(area),
		x0,
		y0,
		x1,
		y1
	};
}
function splitPolygons(rings) {
	const out = [];
	let outerSign = 0;
	for (const ring of rings) {
		const sign = Math.sign(signedArea(ring));
		if (!sign) continue;
		outerSign ||= sign;
		if (sign === outerSign) out.push([ring]);
		else out.at(-1).push(ring);
	}
	return out;
}
function crossings(rings, y) {
	const cross = [];
	for (const ring of rings) for (let i = 1; i < ring.length; i++) {
		const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
		if (ay <= y !== by <= y) cross.push(ax + (y - ay) / (by - ay) * (bx - ax));
	}
	return cross.sort((left, right) => left - right);
}
function sharedArea(one, two) {
	const top = Math.max(one.y0, two.y0), bottom = Math.min(one.y1, two.y1);
	if (bottom <= top || Math.min(one.x1, two.x1) <= Math.max(one.x0, two.x0)) return 0;
	const rows = Math.ceil(bottom - top), step = (bottom - top) / rows;
	let sum = 0;
	for (let row = 0; row < rows; row++) {
		const y = top + (row + .5) * step, left = crossings(one.rings, y), right = crossings(two.rings, y);
		for (let i = 0, k = 0; i + 1 < left.length && k + 1 < right.length;) {
			sum += Math.max(0, Math.min(left[i + 1], right[k + 1]) - Math.max(left[i], right[k]));
			if (left[i + 1] < right[k + 1]) i += 2;
			else k += 2;
		}
	}
	return sum * step;
}
var INDEX = 32;
function shapeIndex(items, extent) {
	const cells = /* @__PURE__ */ new Map(), slot = (value) => Math.min(INDEX - 1, Math.max(0, Math.floor(value / extent * INDEX)));
	const visit = (at, each) => {
		for (let row = slot(at.y0); row <= slot(at.y1); row++) for (let col = slot(at.x0); col <= slot(at.x1); col++) each(row * INDEX + col);
	};
	for (const item of items) visit(item.shape, (key) => {
		const list = cells.get(key);
		if (list) list.push(item);
		else cells.set(key, [item]);
	});
	return (at) => {
		const found = /* @__PURE__ */ new Set();
		visit(at, (key) => {
			for (const item of cells.get(key) ?? []) found.add(item);
		});
		return found;
	};
}
function fillHeights(own, osm, extent) {
	const unknown = own.filter(({ shape, feat }) => shape.area > 0 && Number.isNaN(buildingHeightM(feat.props)));
	if (!unknown.length || !osm.length) return 0;
	const osmNear = shapeIndex(osm, extent), ownNear = shapeIndex(own, extent), found = [];
	for (const building of unknown) {
		const { shape } = building, shares = [...osmNear(shape)].map((item) => ({
			item,
			area: sharedArea(shape, item.shape)
		}));
		const match = shares.find(({ item, area }) => area >= shape.area * SAME_SHARE && area >= item.shape.area * SAME_SHARE);
		if (!match) continue;
		const { heightM, baseM, shape: osmShape } = match.item;
		if (!(heightM > 0) || heightM === OFM_DEFAULT_M || baseM > 0) continue;
		if (shares.some(({ item, area }) => item.heightM !== heightM && area > shape.area * OTHER_SHARE)) continue;
		if ([...ownNear(osmShape)].some((other) => other !== building && sharedArea(other.shape, osmShape) > osmShape.area * OTHER_SHARE)) continue;
		found.push([building, heightM]);
	}
	for (const [{ feat }, heightM] of found) feat.props = {
		...feat.props,
		render_height: heightM
	};
	return found.length;
}
var cleanProps = (props) => Object.fromEntries(Object.entries(props).filter((entry) => entry[1] !== null));
function mergeBuildingTiles(kr, ofm) {
	const own = readLayer(kr, "building"), extra = readLayer(ofm, "building");
	if (!extra.feats.length) return kr;
	const extent = own.extent, cell = extent / GRID, scale = extent / extra.extent;
	const taken = new Uint8Array(SIDE * SIDE), ownBuildings = [];
	for (const feat of own.feats) {
		if (feat.type !== 3) continue;
		const rings = ringsOf(feat.geom);
		eachCell(rings, cell, (index) => {
			taken[index] = 1;
		});
		ownBuildings.push({
			shape: shapeOf(rings),
			feat: {
				type: 3,
				parts: rings,
				props: cleanProps(feat.props)
			}
		});
	}
	const added = [], osm = [];
	for (const feat of extra.feats) {
		if (feat.type !== 3) continue;
		const rings = ringsOf(feat.geom).map((ring) => ring.map(([x, y]) => [Math.round(x * scale), Math.round(y * scale)]));
		const heightM = buildingHeightM(feat.props), baseM = buildingBaseM(feat.props), props = cleanProps(feat.props);
		for (const polygon of splitPolygons(rings)) {
			osm.push({
				shape: shapeOf(polygon),
				heightM,
				baseM
			});
			let cells = 0, covered = 0;
			eachCell(polygon, cell, (index) => {
				cells++;
				covered += taken[index];
			});
			if (!cells) {
				const index = centerCell(polygon, cell);
				cells = 1;
				covered = index >= 0 ? taken[index] : 0;
			}
			if (covered / cells >= OVERLAP_SHARE) continue;
			added.push({
				...feat.id === void 0 ? {} : { id: feat.id },
				type: 3,
				parts: polygon,
				props
			});
		}
	}
	const filled = fillHeights(ownBuildings, osm, extent);
	if (!added.length && !filled) return kr;
	return encodeLayer("building", [...ownBuildings.map(({ feat }) => feat), ...added], extent);
}
export { mergeBuildingTiles };
