// web/city/road_width.mts
const KERB = {
	minW: 8,
	baseM: 1.5,
	perM: .15,
	maxM: 8
};
const kerbBand = (w) => w < KERB.minW ? 0 : Math.min(KERB.maxM, KERB.baseM + (w - KERB.minW) * KERB.perM);
const laneCount = (width, oneway) => oneway ? width < 7 ? 1 : Math.max(2, 2 * Math.round(width / 6.6)) : Math.max(1, Math.round(width / 3.5 / 2));
const MIN_CARRIAGE = 2.5;
const CELL = 40;
const key = (cx, cy) => (cx + 1e6) * 2e6 + cy + 1e6;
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
const STEP = 4;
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
// web/map/real_roads.mts
function readVarint(buf, at) {
	let value = 0, mul = 1, byte = 0;
	do {
		byte = buf[at.i++];
		value += (byte & 127) * mul;
		mul *= 128;
	} while (byte >= 128 && at.i < buf.length);
	return value;
}
function* fieldsOf(buf) {
	const at = { i: 0 };
	while (at.i < buf.length) {
		const tag = readVarint(buf, at), field = Math.floor(tag / 8), type = tag & 7;
		if (type === 0) yield [
			field,
			type,
			readVarint(buf, at),
			null
		];
		else if (type === 2) {
			const len = readVarint(buf, at);
			yield [
				field,
				type,
				0,
				buf.subarray(at.i, at.i + len)
			];
			at.i += len;
		} else if (type === 5) {
			yield [
				field,
				type,
				0,
				buf.subarray(at.i, at.i + 4)
			];
			at.i += 4;
		} else if (type === 1) {
			yield [
				field,
				type,
				0,
				buf.subarray(at.i, at.i + 8)
			];
			at.i += 8;
		} else return;
	}
}
const packed = (buf) => {
	const at = { i: 0 }, out = [];
	while (at.i < buf.length) out.push(readVarint(buf, at));
	return out;
};
const unzig = (n) => n % 2 ? -(n + 1) / 2 : n / 2;
function readValue(buf) {
	for (const [field, , num, body] of fieldsOf(buf)) {
		if (field === 1 && body) return new TextDecoder().decode(body);
		if (field === 3 && body) return new DataView(body.buffer, body.byteOffset, 8).getFloat64(0, true);
		if (field === 2 && body) return new DataView(body.buffer, body.byteOffset, 4).getFloat32(0, true);
		if (field === 4 || field === 5) return num;
		if (field === 6) return unzig(num);
		if (field === 7) return num ? "true" : "false";
	}
	return null;
}
function ringsOf(cmds) {
	const rings = [];
	let x = 0, y = 0, i = 0, cur = null;
	while (i < cmds.length) {
		const c = cmds[i++], id = c & 7, count = c >> 3;
		if (id === 7) {
			if (cur?.length) cur.push(cur[0]);
			continue;
		}
		for (let k = 0; k < count && i + 1 < cmds.length; k++) {
			x += unzig(cmds[i++]);
			y += unzig(cmds[i++]);
			if (id === 1) rings.push(cur = [[x, y]]);
			else cur?.push([x, y]);
		}
	}
	return rings;
}
function readLayer(tile, want) {
	for (const [field, , , layer] of fieldsOf(tile)) {
		if (field !== 3 || !layer) continue;
		let name = "", ext = 4096;
		const keys = [], values = [], raw = [];
		for (const [f, , num, body] of fieldsOf(layer)) if (f === 1 && body) name = new TextDecoder().decode(body);
		else if (f === 3 && body) keys.push(new TextDecoder().decode(body));
		else if (f === 4 && body) values.push(readValue(body));
		else if (f === 2 && body) raw.push(body);
		else if (f === 5) ext = num;
		if (name !== want) continue;
		return {
			feats: raw.map((feat) => {
				let tags = [], geom = [], type = 0, id;
				for (const [f, , num, body] of fieldsOf(feat)) if (f === 1) id = num;
				else if (f === 2 && body) tags = packed(body);
				else if (f === 3) type = num;
				else if (f === 4 && body) geom = packed(body);
				const props = {};
				for (let t = 0; t + 1 < tags.length; t += 2) props[keys[tags[t]] ?? ""] = values[tags[t + 1]] ?? null;
				return id === void 0 ? {
					type,
					geom,
					props
				} : {
					id,
					type,
					geom,
					props
				};
			}),
			extent: ext
		};
	}
	return {
		feats: [],
		extent: 4096
	};
}
function readRoadTile(tile) {
	const { feats, extent } = readLayer(tile, "road");
	return {
		polys: feats.filter((f) => f.type === 3).map((f) => ({
			rings: ringsOf(f.geom),
			w: Number(f.props.w ?? 0)
		})),
		extent
	};
}
function readLines(tile, layer) {
	const { feats, extent } = readLayer(tile, layer);
	return {
		feats: feats.filter((f) => f.type === 2).map((f) => ({
			props: f.props,
			lines: ringsOf(f.geom)
		})),
		extent
	};
}
function readPolygons(tile, layer) {
	const { feats, extent } = readLayer(tile, layer);
	return {
		polys: feats.filter((f) => f.type === 3).map((f) => ringsOf(f.geom)),
		extent
	};
}
function eachPoint(pts, step, fn) {
	for (let i = 1; i < pts.length; i++) {
		const a = pts[i - 1], b = pts[i], seg = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(seg / step));
		for (let k = 0; k < n; k++) {
			const u = (k + .5) / n;
			fn(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, seg / n, -(b[1] - a[1]) / (seg || 1), (b[0] - a[0]) / (seg || 1));
		}
	}
}
const ROAD_CLASSES = [
	"motorway",
	"trunk",
	"primary",
	"secondary",
	"tertiary",
	"minor",
	"service"
];
function lineRuns(polys, roads, scale, metersPerUnit, passages = []) {
	const out = [], flat = [];
	for (const f of roads) {
		const cls = String(f.props.class ?? "");
		if (!ROAD_CLASSES.includes(cls) || f.props.brunnel === "tunnel") continue;
		const props = { class: cls };
		for (const k of [
			"brunnel",
			"oneway",
			"ramp"
		]) {
			const v = f.props[k];
			if (v != null) props[k] = v;
		}
		for (const raw of f.lines) {
			if (raw.length < 2) continue;
			const run = {
				pts: raw.map(([x, y]) => [Math.round(x * scale), Math.round(y * scale)]),
				props: { ...props }
			};
			out.push(run);
			if (props.ramp !== 1) flat.push({
				run,
				oneway: Number(props.oneway ?? 0) || 0
			});
		}
	}
	if (metersPerUnit && polys.length && flat.length) {
		const toM = (pt) => [pt[0] * metersPerUnit, pt[1] * metersPerUnit];
		const got = measureLines(roadAreaIndex(polys.map((p) => ({
			rings: p.rings.map((r) => r.map(toM)),
			w: p.w
		}))), flat.map((l) => ({
			pts: l.run.pts.map(toM),
			oneway: l.oneway
		})));
		const r1 = (v) => Math.round(v * 10) / 10;
		flat.forEach((l, i) => {
			const m = got[i];
			if (m) Object.assign(l.run.props, {
				cw: r1(m.width),
				sb: r1(m.sidewalk),
				n: laneCount(m.width, !!l.oneway)
			});
		});
		flat.forEach((l, i) => {
			const m = got[i];
			if (m?.outer) Object.assign(l.run.props, {
				off: r1(m.off),
				co: r1(m.off + m.outer * m.sidewalk / 2)
			});
		});
	}
	return [...out, ...passages];
}
const UNDER_MIN = 16;
const PASSAGE_SHARE = .8;
const PASSAGE_STEP_M = 8;
function passageRuns(roads, buildings, scale = 1) {
	if (!buildings.length) return [];
	const index = roadAreaIndex(buildings.map((rings) => ({
		rings: rings.map((r) => r.map(([x, y]) => [x * scale, y * scale])),
		w: 1
	})));
	const pieces = [];
	for (const f of roads) {
		if (!ROAD_CLASSES.includes(String(f.props.class ?? "")) || f.props.brunnel !== "tunnel") continue;
		const props = { class: String(f.props.class) };
		for (const k of ["oneway", "ramp"]) {
			const v = f.props[k];
			if (v != null) props[k] = v;
		}
		for (const raw of f.lines) if (raw.length > 1) pieces.push({
			pts: raw.map(([x, y]) => [Math.round(x * scale), Math.round(y * scale)]),
			props
		});
	}
	const root = pieces.map((_, i) => i), find = (i) => root[i] === i ? i : root[i] = find(root[i]);
	const ends = /* @__PURE__ */ new Map();
	pieces.forEach((piece, i) => {
		for (const [x, y] of [piece.pts[0], piece.pts.at(-1)]) {
			const key = x + "," + y, j = ends.get(key);
			if (j == null) ends.set(key, i);
			else root[find(i)] = find(j);
		}
	});
	const total = /* @__PURE__ */ new Map(), inside = /* @__PURE__ */ new Map();
	pieces.forEach((piece, i) => eachPoint(piece.pts, PASSAGE_STEP_M, (x, y, len) => {
		const g = find(i);
		total.set(g, (total.get(g) || 0) + len);
		if (areaAt(index, x, y) >= 0) inside.set(g, (inside.get(g) || 0) + len);
	}));
	return pieces.filter((_, i) => {
		const g = find(i), inB = inside.get(g) || 0;
		return inB >= UNDER_MIN && inB >= PASSAGE_SHARE * (total.get(g) || 1);
	});
}
function writeVarint(out, value) {
	let v = value;
	while (v >= 128) {
		out.push(v % 128 | 128);
		v = Math.floor(v / 128);
	}
	out.push(v);
}
const zig = (n) => n < 0 ? -2 * n - 1 : 2 * n;
function writeBytes(out, field, body) {
	writeVarint(out, field * 8 + 2);
	writeVarint(out, body.length);
	for (let i = 0; i < body.length; i++) out.push(body[i]);
}
function writeValue(value) {
	const msg = [];
	if (typeof value === "string") writeBytes(msg, 1, new TextEncoder().encode(value));
	else if (Number.isInteger(value)) {
		writeVarint(msg, 48);
		writeVarint(msg, zig(value));
	} else {
		const v = /* @__PURE__ */ new Uint8Array(8);
		new DataView(v.buffer).setFloat64(0, value, true);
		writeVarint(msg, 25);
		for (const c of v) msg.push(c);
	}
	return msg;
}
function encodeLayer(name, feats, extent = 4096) {
	const layer = [], keys = /* @__PURE__ */ new Map(), values = /* @__PURE__ */ new Map();
	writeVarint(layer, 120);
	writeVarint(layer, 2);
	writeBytes(layer, 1, new TextEncoder().encode(name));
	for (const f of feats) {
		const geom = [];
		let x = 0, y = 0;
		for (const part of f.parts) {
			const pts = f.type === 3 && part.length > 1 && part[0][0] === part[part.length - 1][0] && part[0][1] === part[part.length - 1][1] ? part.slice(0, -1) : part;
			if (pts.length < (f.type === 3 ? 3 : 2)) continue;
			geom.push(9, zig(pts[0][0] - x), zig(pts[0][1] - y));
			[x, y] = pts[0];
			geom.push(2 | pts.length - 1 << 3);
			for (let i = 1; i < pts.length; i++) {
				geom.push(zig(pts[i][0] - x), zig(pts[i][1] - y));
				[x, y] = pts[i];
			}
			if (f.type === 3) geom.push(15);
		}
		if (!geom.length) continue;
		const tags = [];
		for (const [k, v] of Object.entries(f.props)) {
			if (!keys.has(k)) keys.set(k, keys.size);
			const vk = typeof v + ":" + v;
			if (!values.has(vk)) values.set(vk, [values.size, v]);
			writeVarint(tags, keys.get(k));
			writeVarint(tags, values.get(vk)[0]);
		}
		const feat = [], g = [];
		for (const v of geom) writeVarint(g, v);
		if (f.id !== void 0) {
			writeVarint(feat, 8);
			writeVarint(feat, f.id);
		}
		writeBytes(feat, 2, tags);
		writeVarint(feat, 24);
		writeVarint(feat, f.type);
		writeBytes(feat, 4, g);
		writeBytes(layer, 2, feat);
	}
	for (const k of keys.keys()) writeBytes(layer, 3, new TextEncoder().encode(k));
	for (const [, v] of values.values()) writeBytes(layer, 4, writeValue(v));
	writeVarint(layer, 40);
	writeVarint(layer, extent);
	const out = [];
	writeBytes(out, 3, layer);
	return new Uint8Array(out);
}
function buildRoadTile(roads, ofm, at) {
	const { polys, extent } = roads ? readRoadTile(roads) : {
		polys: [],
		extent: 4096
	}, parts = roads ? [roads] : [];
	if (ofm) {
		const lines = readLines(ofm, "transportation"), bld = readPolygons(ofm, "building"), scale = extent / lines.extent;
		const metersPerUnit = at ? 40075016.686 * Math.cos(Math.atan(Math.sinh(Math.PI * (1 - 2 * (at.y + .5) / 2 ** at.z)))) / (2 ** at.z * extent) : null;
		const runs = lineRuns(polys, lines.feats, scale, metersPerUnit, passageRuns(lines.feats, bld.polys, extent / bld.extent));
		if (runs.length) parts.push(encodeLayer("line", runs.map((run) => ({
			type: 2,
			parts: [run.pts],
			props: run.props
		})), extent));
	}
	if (parts.length === 1) return parts[0];
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let at0 = 0;
	for (const p of parts) {
		out.set(p, at0);
		at0 += p.length;
	}
	return out;
}
// web/map/building_props.mts
const FLOOR_M = 3.2;
const positive = (value) => {
	const n = Number(value);
	return value != null && Number.isFinite(n) && n > 0 ? n : NaN;
};
function buildingHeightM(props) {
	const height = positive(props.height), floors = positive(props.floors);
	if (height > 0 && !(floors > 0 && height / floors > 10)) return height;
	if (floors > 0) return floors * FLOOR_M;
	const osm = Number(props.render_height);
	return props.render_height != null && Number.isFinite(osm) ? osm : NaN;
}
function buildingBaseM(props) {
	const base = Number(props.render_min_height);
	return props.render_min_height != null && Number.isFinite(base) && base > 0 ? base : 0;
}
[
	"근린생활시설",
	"근생",
	"다세대주택",
	"다가구주택",
	"단독주택",
	"공동주택",
	"연립주택",
	"주택",
	"다세대",
	"다가구",
	"연립",
	"일반음식점",
	"휴게음식점",
	"음식점",
	"사무소",
	"사무실",
	"업무시설",
	"창고시설",
	"창고",
	"공장",
	"상가",
	"점포",
	"주차장",
	"경비실",
	"관리동",
	"관리사무소",
	"부속건물",
	"부속동",
	"화장실",
	"기계실",
	"전기실",
	"노유자시설",
	"교육연구시설",
	"판매시설",
	"숙박시설",
	"위락시설",
	"종교시설",
	"의료시설",
	"운동시설",
	"축사",
	"차고",
	"오피스텔",
	"아파트",
	"빌라",
	"원룸",
	"도시형생활주택",
	"근생시설",
	"빌딩",
	"임대주택",
	"복합주택",
	"다중주택"
].flatMap((word) => word === "근린생활시설" ? [
	"제1종",
	"제2종",
	"1종",
	"2종",
	""
].map((kind) => kind + word) : [word]).sort((left, right) => right.length - left.length);
// web/map/building_merge.mts
const GRID = 512;
const PAD = 12;
const SIDE = 536;
const OVERLAP_SHARE = .3;
const SAME_SHARE = .5;
const OTHER_SHARE = .2;
const OFM_DEFAULT_M = 5;
function eachCell(rings, cell, visit) {
	let top = Infinity, bottom = -Infinity;
	for (const ring of rings) for (const [, y] of ring) {
		if (y < top) top = y;
		if (y > bottom) bottom = y;
	}
	const rowFrom = Math.max(-12, Math.ceil(top / cell - .5)), rowTo = Math.min(523, Math.floor(bottom / cell - .5));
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
			const colFrom = Math.max(-12, Math.ceil(cross[k] / cell - .5)), colTo = Math.min(523, Math.floor(cross[k + 1] / cell - .5));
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
const INDEX = 32;
function shapeIndex(items, extent) {
	const cells = /* @__PURE__ */ new Map(), slot = (value) => Math.min(31, Math.max(0, Math.floor(value / extent * INDEX)));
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
const cleanProps = (props) => Object.fromEntries(Object.entries(props).filter((entry) => entry[1] !== null));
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
// web/map/tile_worker.mts
function runTileJob(job) {
	return job.kind === "bld" ? mergeBuildingTiles(new Uint8Array(job.kr), new Uint8Array(job.ofm)) : buildRoadTile(bytes(job.roads), bytes(job.ofm), {
		z: job.z,
		y: job.y
	});
}
function bytes(buffer) {
	return buffer ? new Uint8Array(buffer) : null;
}
self.onmessage = (event) => {
	const job = event.data, scope = self;
	try {
		const out = runTileJob(job);
		const data = out.byteOffset === 0 && out.byteLength === out.buffer.byteLength ? out.buffer : out.slice().buffer;
		scope.postMessage({
			id: job.id,
			data
		}, [data]);
	} catch (err) {
		scope.postMessage({
			id: job.id,
			error: String(err?.stack ?? err)
		}, []);
	}
};
