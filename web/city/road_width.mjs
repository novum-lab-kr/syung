// web/city/road_width.mts
var KERB = {
	minW: 8,
	baseM: 1.5,
	perM: .15,
	maxM: 8
};
var kerbBand = (w) => w < KERB.minW ? 0 : Math.min(KERB.maxM, KERB.baseM + (w - KERB.minW) * KERB.perM);
var laneCount = (width, oneway) => oneway ? width < 7 ? 1 : Math.max(2, 2 * Math.round(width / 6.6)) : Math.max(1, Math.round(width / 3.5 / 2));
var MIN_CARRIAGE = 2.5;
var CELL = 40;
var key = (cx, cy) => (cx + 1e6) * 2e6 + cy + 1e6;
function roadAreaIndex(polys) {
	const areas = [], grid = /* @__PURE__ */ new Map();
	for (const p of polys) {
		if (!(p.w > 0) || !p.rings[0]?.length) continue;
		let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
		for (const ring of p.rings) for (const pt of ring) {
			x0 = Math.min(x0, pt[0]);
			y0 = Math.min(y0, pt[1]);
			x1 = Math.max(x1, pt[0]);
			y1 = Math.max(y1, pt[1]);
		}
		const id = areas.length;
		areas.push({
			rings: p.rings,
			w: p.w,
			box: [
				x0,
				y0,
				x1,
				y1
			]
		});
		for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy++) {
			const k = key(cx, cy);
			let a = grid.get(k);
			if (!a) grid.set(k, a = []);
			a.push(id);
		}
	}
	return {
		areas,
		grid,
		cell: CELL,
		flat: []
	};
}
function inside(x, y, rings) {
	let hit = false;
	for (const r of rings) {
		let xj = r[r.length - 2], yj = r[r.length - 1];
		for (let i = 0; i < r.length; i += 2) {
			const xi = r[i], yi = r[i + 1];
			if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
			xj = xi;
			yj = yi;
		}
	}
	return hit;
}
function flatRings(index, id) {
	return index.flat[id] ??= index.areas[id].rings.map((ring) => {
		const out = new Float64Array(ring.length * 2);
		ring.forEach((pt, i) => {
			out[i * 2] = pt[0];
			out[i * 2 + 1] = pt[1];
		});
		return out;
	});
}
function areaAt(index, x, y) {
	return areaIn(index, index.grid.get(key(Math.floor(x / index.cell), Math.floor(y / index.cell))), x, y);
}
function areaIn(index, ids, x, y) {
	let best = -1, wide = 0;
	if (!ids) return best;
	for (const id of ids) {
		const A = index.areas[id], b = A.box;
		if (best >= 0 && !(A.w > wide) || x < b[0] || x > b[2] || y < b[1] || y > b[3] || !inside(x, y, flatRings(index, id))) continue;
		best = id;
		wide = A.w;
	}
	return best;
}
var STEP = 4;
function mainArea(index, pts) {
	const cum = [0];
	for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
	const len = cum[cum.length - 1];
	if (!(len > 0)) return -1;
	const trim = Math.min(12, len / 4), count = /* @__PURE__ */ new Map();
	let seg = 1, cellX = NaN, cellY = NaN, ids;
	for (let s = trim; s <= len - trim + 1e-9; s += STEP) {
		while (seg < pts.length - 1 && cum[seg] < s) seg++;
		const a = pts[seg - 1], b = pts[seg], span = cum[seg] - cum[seg - 1] || 1, u = (s - cum[seg - 1]) / span;
		const x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u, cx = Math.floor(x / index.cell), cy = Math.floor(y / index.cell);
		if (cx !== cellX || cy !== cellY) {
			cellX = cx;
			cellY = cy;
			ids = index.grid.get(key(cx, cy));
		}
		const id = areaIn(index, ids, x, y);
		if (id >= 0) count.set(id, (count.get(id) || 0) + 1);
	}
	let best = -1, most = 0;
	for (const [id, n] of count) if (n > most || n === most && index.areas[id].w > index.areas[best].w) {
		best = id;
		most = n;
	}
	return best;
}
function measureLines(index, lines) {
	const main = lines.map((l) => mainArea(index, l.pts)), byArea = /* @__PURE__ */ new Map();
	lines.forEach((l, i) => {
		const id = main[i], a = l.pts[0], b = l.pts[l.pts.length - 1];
		if (!l.oneway || id < 0 || !a || !b) return;
		const sign = Math.sign(l.oneway), list = byArea.get(id) ?? [];
		list.push([(b[0] - a[0]) * sign, (b[1] - a[1]) * sign]);
		byArea.set(id, list);
	});
	const got = lines.map((l, i) => {
		const id = main[i];
		if (id < 0) return null;
		const [dx, dy] = heading(l);
		const half = !!l.oneway && (byArea.get(id) ?? []).some(([ox, oy]) => dx * ox + dy * oy < 0);
		const w = index.areas[id].w, total = half ? w / 2 : w, sidewalk = kerbBand(w);
		return {
			width: Math.max(MIN_CARRIAGE, total - (half ? 1 : 2) * sidewalk),
			sidewalk,
			total,
			half,
			area: id,
			off: 0,
			outer: 0
		};
	});
	const halves = /* @__PURE__ */ new Map();
	got.forEach((m, i) => {
		if (m?.half) {
			const list = halves.get(m.area) ?? [];
			list.push(i);
			halves.set(m.area, list);
		}
	});
	for (const list of halves.values()) for (const i of list) {
		const m = got[i], [dx, dy] = heading(lines[i]);
		const partners = list.filter((j) => j !== i && (([ox, oy]) => dx * ox + dy * oy < 0)(heading(lines[j]))).map((j) => lines[j].pts);
		if (!partners.length) continue;
		const near = [
			.25,
			.5,
			.75
		].map((u) => nearestSide(lines[i].pts, u, partners)).filter((x) => !!x).sort((x, y) => x[0] - y[0]);
		const mid = near[near.length >> 1];
		if (!mid) continue;
		const [dist, side] = mid;
		if (dist > 2 * m.width && dist <= index.areas[m.area].w) m.width = dist / 2;
		const push = Math.max(-m.width / 2, Math.min(m.width / 2, m.width / 2 - dist / 2));
		m.off = -side * push;
		m.outer = -side;
	}
	return got;
}
function heading(l) {
	const a = l.pts[0], b = l.pts[l.pts.length - 1], sign = Math.sign(l.oneway || 0) || 1;
	return [(b[0] - a[0]) * sign, (b[1] - a[1]) * sign];
}
function nearestSide(pts, u, partners) {
	let at = null;
	let left = 0;
	for (let i = 1; i < pts.length; i++) left += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
	left *= u;
	for (let i = 1; i < pts.length && !at; i++) {
		const a = pts[i - 1], b = pts[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
		if (left <= len || i === pts.length - 1) {
			const t = len ? Math.min(1, left / len) : 0;
			at = [
				a[0] + (b[0] - a[0]) * t,
				a[1] + (b[1] - a[1]) * t,
				b[0] - a[0],
				b[1] - a[1]
			];
		}
		left -= len;
	}
	if (!at) return null;
	const [x, y, dx, dy] = at;
	let best = null;
	for (const line of partners) for (let i = 1; i < line.length; i++) {
		const a = line[i - 1], b = line[i], ex = b[0] - a[0], ey = b[1] - a[1], ll = ex * ex + ey * ey;
		const t = ll ? Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / ll)) : 0, px = a[0] + ex * t - x, py = a[1] + ey * t - y, d = Math.hypot(px, py);
		if (!best || d < best[0]) best = [d, Math.sign(px * -dy + py * dx) || 1];
	}
	return best;
}
export { KERB, areaAt, kerbBand, laneCount, measureLines, roadAreaIndex };
