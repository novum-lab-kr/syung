import { SEOUL_CITY_STYLE } from "../modes/basic/city.mjs";
import { measureLines, roadAreaIndex } from "../city/road_width.mjs";
import { RoadGraph } from "../city/traffic.mjs";
import { busMercator } from "./mesh.mjs";
import { busPointAt } from "./motion.mjs";
// web/bus/roads.mts
var EARTH = 40075016.68557849;
var LAT = 37.5665;
var ORIGIN = busMercator([126.978, LAT]);
var MU = 1 / (EARTH * Math.cos(LAT * Math.PI / 180));
var CELL = 64;
var clamp = (v, a, b) => Math.max(a, Math.min(b, v));
var metric = (p) => {
	const w = busMercator(p);
	return [(w[0] - ORIGIN[0]) / MU, (w[1] - ORIGIN[1]) / MU];
};
var coordinate = ([x, y]) => [(ORIGIN[0] + x * MU - .5) * 360, Math.atan(Math.sinh(Math.PI * (1 - 2 * (ORIGIN[1] + y * MU)))) * 180 / Math.PI];
var cellId = (cx, cy) => (cx + 1e6) * 2e6 + (cy + 1e6);
var busMetresPerPixel = (zoom, lat = 37.5) => EARTH * Math.cos(lat * Math.PI / 180) / (512 * 2 ** zoom);
var laneCount = (width, oneway) => oneway ? width < 7 ? 1 : Math.max(2, 2 * Math.round(width / 6.6)) : Math.max(1, Math.round(width / 3.5 / 2));
function busRoadProfile(p, pack = SEOUL_CITY_STYLE) {
	const cls = pack.roads.aliases?.[p.class] ?? p.class, spec = pack.roads.classes[cls];
	if (!spec || p.brunnel === "tunnel") return null;
	const oneway = p.oneway === 1 ? 1 : p.oneway === -1 ? -1 : 0, ramp = p.ramp === 1;
	const width = spec.widthM * (oneway ? .72 : 1) * (ramp ? .55 : 1);
	const lanes = laneCount(width, oneway);
	return {
		cls: p.class,
		width,
		lanes,
		oneway,
		ramp,
		level: p.brunnel === "bridge" ? 1 : 0,
		sidewalk: ramp ? 0 : spec.sidewalkM,
		shift: 0,
		kerbSide: 0
	};
}
function busRoadLane(road, dir = 1) {
	if (!road) return {
		offset: 1.5,
		laneWidth: 3
	};
	const laneWidth = road.width / (road.lanes * (road.oneway ? 1 : 2));
	return {
		offset: Math.max(0, road.width / 2 - laneWidth / 2) + (road.shift || 0) * dir,
		laneWidth
	};
}
var BusRoadNetwork = class {
	constructor(keep = 32) {
		this.keep = keep;
		this.graph = new RoadGraph();
		this.tiles = /* @__PURE__ */ new Map();
		this.grid = /* @__PURE__ */ new Map();
		this.version = 0;
	}
	update(features, areas = null, drawn = []) {
		const areaBy = /* @__PURE__ */ new Map();
		for (const f of areas || []) {
			const t = f.tile, g = f.geometry, w = Number(f.properties?.w);
			if (!t || t.z < 14 || !g) continue;
			const key = `${t.z}/${t.x}/${t.y}`;
			let list = areaBy.get(key);
			if (!list) areaBy.set(key, list = []);
			const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
			for (const pg of polys) list.push({
				rings: pg.map((ring) => ring.map(metric)),
				w
			});
		}
		const groups = /* @__PURE__ */ new Map();
		for (const f of features) {
			const t = f.tile;
			if (t && t.z < 14) continue;
			const profile = busRoadProfile(f.properties || {}), g = f.geometry;
			if (!profile || !["LineString", "MultiLineString"].includes(g?.type)) continue;
			const key = t ? `${t.z}/${t.x}/${t.y}` : "fixture";
			if (!groups.has(key)) groups.set(key, {
				t,
				lines: [],
				seen: /* @__PURE__ */ new Set()
			});
			const group = groups.get(key);
			for (const cs of g.type === "LineString" ? [g.coordinates] : g.coordinates) {
				const id = JSON.stringify([profile, cs]);
				if (group.seen.has(id)) continue;
				group.seen.add(id);
				group.lines.push({
					...profile,
					pts: cs.map(metric)
				});
			}
		}
		let changed = false, kept = 0;
		for (const key of drawn) {
			const old = groups.has(key) ? void 0 : this.tiles.get(key);
			if (old === void 0) continue;
			this.tiles.delete(key);
			this.tiles.set(key, old);
			kept++;
		}
		for (const [key, g] of groups) {
			const polys = areaBy.get(key), signature = [...g.seen].sort().join("|") + (polys ? `|areas:${polys.length}` : ""), old = this.tiles.get(key);
			this.tiles.delete(key);
			this.tiles.set(key, signature);
			if (old === signature) continue;
			if (polys?.length) {
				const flat = g.lines.filter((line) => !line.ramp), got = measureLines(roadAreaIndex(polys), flat);
				flat.forEach((line, i) => {
					const m = got[i];
					if (!m) return;
					line.width = m.width;
					line.lanes = laneCount(m.width, line.oneway);
					line.sidewalk = m.sidewalk;
					line.shift = m.off;
					line.kerbSide = m.outer;
				});
			}
			const n = g.t ? 2 ** g.t.z : 0;
			const box = g.t ? [
				(g.t.x / n - ORIGIN[0]) / MU,
				(g.t.y / n - ORIGIN[1]) / MU,
				((g.t.x + 1) / n - ORIGIN[0]) / MU,
				((g.t.y + 1) / n - ORIGIN[1]) / MU
			] : [
				-1e6,
				-1e6,
				1e6,
				1e6
			];
			this.graph.addCell(key, g.lines, box);
			changed = true;
		}
		const limit = Math.max(this.keep, groups.size + kept);
		while (this.tiles.size > limit) {
			const key = this.tiles.keys().next().value;
			this.tiles.delete(key);
			this.graph.removeCell(key);
			changed = true;
		}
		if (!changed) return false;
		this.grid.clear();
		for (const e of this.graph.edges) for (let i = 1; i < e.xs.length; i++) {
			const a = [e.xs[i - 1], e.ys[i - 1]], b = [e.xs[i], e.ys[i]], len = e.cum[i] - e.cum[i - 1];
			if (len < .01) continue;
			const seg = {
				e,
				a,
				b,
				len,
				s: e.cum[i - 1]
			};
			for (let x = Math.floor(Math.min(a[0], b[0]) / CELL); x <= Math.floor(Math.max(a[0], b[0]) / CELL); x++) for (let y = Math.floor(Math.min(a[1], b[1]) / CELL); y <= Math.floor(Math.max(a[1], b[1]) / CELL); y++) {
				const key = cellId(x, y), list = this.grid.get(key);
				if (list) list.push(seg);
				else this.grid.set(key, [seg]);
			}
		}
		this.version++;
		return true;
	}
	near(x, y) {
		const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
		for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) if (this.grid.has(cellId(cx + gx, cy + gy))) return true;
		return false;
	}
	candidates(p, heading) {
		const [x, y] = metric(p), h = heading * Math.PI / 180, hx = Math.sin(h), hy = -Math.cos(h), found = [], seen = /* @__PURE__ */ new Set(), cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
		for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) for (const seg of this.grid.get(cellId(cx + gx, cy + gy)) || []) {
			if (seen.has(seg)) continue;
			seen.add(seg);
			const { e, a, b, len } = seg, dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len, dot = dx * hx + dy * hy, dir = e.oneway || (dot >= 0 ? 1 : -1);
			if (dot * dir < .15) continue;
			const along = clamp((x - a[0]) * dx + (y - a[1]) * dy, 0, len), error = Math.hypot(x - a[0] - along * dx, y - a[1] - along * dy);
			if (error > 45) continue;
			found.push({
				e,
				s: seg.s + along,
				dir,
				error,
				score: error + (1 - dot * dir) * 22 + (e.cls === "service" ? 5 : 0),
				x: a[0] + along * dx,
				y: a[1] + along * dy
			});
		}
		return found.sort((a, b) => a.score - b.score).filter((a, i, all) => all.findIndex((b) => b.e === a.e && b.dir === a.dir) === i).slice(0, 5);
	}
	connect(a, b, limit) {
		if (a.e === b.e && a.dir === b.dir && (b.s - a.s) * a.dir >= -.1) return {
			length: Math.abs(b.s - a.s),
			parts: [{
				e: a.e,
				from: a.s,
				to: b.s,
				dir: a.dir
			}]
		};
		const start = a.dir > 0 ? a.e.b : a.e.a, goal = b.dir > 0 ? b.e.a : b.e.b;
		const first = {
			e: a.e,
			from: a.s,
			to: a.dir > 0 ? a.e.len : 0,
			dir: a.dir
		}, last = {
			e: b.e,
			from: b.dir > 0 ? 0 : b.e.len,
			to: b.s,
			dir: b.dir
		};
		const tail = Math.abs(last.to - last.from), queue = [{
			node: start,
			cost: Math.abs(first.to - first.from),
			parts: [first]
		}], best = /* @__PURE__ */ new Map();
		let visits = 0;
		while (queue.length && visits++ < 160) {
			queue.sort((x, y) => y.cost - x.cost);
			const q = queue.pop();
			if (q.cost + tail > limit || q.cost >= (best.get(q.node) ?? Infinity)) continue;
			best.set(q.node, q.cost);
			if (q.node === goal) return {
				length: q.cost + tail,
				parts: [...q.parts, last]
			};
			for (const { e, end } of q.node.out) {
				const dir = end === 0 ? 1 : -1;
				if (e.oneway && e.oneway !== dir) continue;
				const next = dir > 0 ? e.b : e.a, cost = q.cost + e.len;
				if (cost + tail <= limit && cost < (best.get(next) ?? Infinity)) queue.push({
					node: next,
					cost,
					parts: [...q.parts, {
						e,
						from: dir > 0 ? 0 : e.len,
						to: dir > 0 ? e.len : 0,
						dir
					}]
				});
			}
		}
		return this.joinOnRoad(a, b);
	}
	joinOnRoad(a, b) {
		if (a.e.level !== b.e.level) return null;
		const A = this.graph.poseAt(a.e, a.s, 0, a.dir), B = this.graph.poseAt(b.e, b.s, 0, b.dir);
		if (A.fx * B.fx + A.fy * B.fy < .96) return null;
		const laneA = busRoadLane(a.e, a.dir), laneB = busRoadLane(b.e, b.dir), laneWidth = Math.min(laneA.laneWidth, laneB.laneWidth);
		const p = [A.x - A.fy * laneA.offset, A.y + A.fx * laneA.offset], q = [B.x - B.fy * laneB.offset, B.y + B.fx * laneB.offset], length = Math.hypot(q[0] - p[0], q[1] - p[1]);
		if (length > 45 || (q[0] - p[0]) * A.fx + (q[1] - p[1]) * A.fy < -.1) return null;
		const steps = Math.max(1, Math.ceil(length));
		for (let i = 0; i <= steps; i++) {
			const x = p[0] + (q[0] - p[0]) * i / steps, y = p[1] + (q[1] - p[1]) * i / steps, cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
			let inside = false;
			for (let gx = -1; gx <= 1 && !inside; gx++) for (let gy = -1; gy <= 1 && !inside; gy++) for (const seg of this.grid.get(cellId(cx + gx, cy + gy)) || []) {
				if (seg.e.level !== a.e.level) continue;
				const dx = seg.b[0] - seg.a[0], dy = seg.b[1] - seg.a[1], t = clamp(((x - seg.a[0]) * dx + (y - seg.a[1]) * dy) / (seg.len * seg.len), 0, 1);
				if (Math.hypot(x - seg.a[0] - dx * t, y - seg.a[1] - dy * t) + laneWidth * .46 <= seg.e.width / 2 + Math.abs(seg.e.shift || 0)) {
					inside = true;
					break;
				}
			}
			if (!inside) return null;
		}
		return {
			length,
			points: [{
				coordinate: coordinate(p),
				width: a.e.width,
				laneWidth,
				offset: laneA.offset,
				edge: a.e.id
			}, {
				coordinate: coordinate(q),
				width: b.e.width,
				laneWidth,
				offset: laneB.offset,
				edge: b.e.id
			}]
		};
	}
	partPoints({ e, from, to, dir }) {
		const { offset, laneWidth } = busRoadLane(e, dir), distances = [
			from,
			...Array.from(e.cum).filter((s) => s > Math.min(from, to) + .01 && s < Math.max(from, to) - .01),
			to
		].sort((a, b) => (a - b) * dir), points = [];
		for (let i = 0; i < distances.length; i++) {
			const s = distances[i], sides = i === 0 ? [dir] : i === distances.length - 1 ? [-dir] : [-dir, dir];
			for (const side of sides) {
				const centre = this.graph.poseAt(e, s, 0, dir), tangent = this.graph.poseAt(e, clamp(s + side * .01, 0, e.len), 0, dir);
				points.push({
					coordinate: coordinate([centre.x - tangent.fy * offset, centre.y + tangent.fx * offset]),
					width: e.width,
					laneWidth,
					offset,
					edge: e.id
				});
			}
		}
		return points;
	}
	snapLine(path, box = null, step = 6) {
		const inside = (p) => !box || p[0] >= box[0] && p[0] <= box[2] && p[1] >= box[1] && p[1] <= box[3], layers = [];
		const poses = [];
		for (let s = 0;; s = Math.min(path.total, s + step)) {
			poses.push(busPointAt(path, s));
			if (s >= path.total) break;
		}
		const at = poses.map((p) => metric(p.coordinate)), headings = chordHeadings(at, poses, step);
		for (let i = 0; i < poses.length; i++) {
			const s = Math.min(path.total, i * step), pose = poses[i], [x, y] = at[i], states = [{
				c: null,
				x,
				y,
				emit: SNAP_NONE
			}];
			const heading = headings[i], h = heading * Math.PI / 180, hx = Math.sin(h), hy = -Math.cos(h);
			if (inside(pose.coordinate) && this.near(x, y)) for (const c of this.candidates(pose.coordinate, heading)) {
				if (c.error > 25 || c.e.cls === "service") continue;
				states.push({
					c,
					x: c.x,
					y: c.y,
					emit: c.score
				});
			}
			const previous = layers.at(-1), gap = previous ? s - previous.s : 0;
			for (const st of states) {
				st.cost = st.emit;
				st.back = -1;
				if (!previous) continue;
				let best = Infinity;
				for (let k = 0; k < previous.states.length; k++) {
					const q = previous.states[k];
					const dx = st.x - q.x, dy = st.y - q.y, along = dx * hx + dy * hy, side = Math.abs(dx * hy - dy * hx);
					let move = Math.max(0, side - 1) * SNAP_HOP + Math.max(0, Math.abs(along - gap) - 2) * SNAP_HOP / 3;
					if (q.c && st.c && q.c.e === st.c.e && q.c.dir !== st.c.dir) move += SNAP_HOP * 10;
					else if (q.c && st.c && q.c.e !== st.c.e) move += .5;
					if (q.cost + move < best) {
						best = q.cost + move;
						st.back = k;
					}
				}
				st.cost += best;
			}
			layers.push({
				s,
				pose,
				states
			});
		}
		const samples = new Array(layers.length), xy = new Float64Array(layers.length * 2);
		let k = layers.at(-1).states.reduce((m, st, i, all) => st.cost < all[m].cost ? i : m, 0);
		for (let i = layers.length - 1; i >= 0; i--) {
			const { s, pose, states } = layers[i], c = states[k].c;
			xy[i * 2] = states[k].x;
			xy[i * 2 + 1] = states[k].y;
			if (c) {
				const { offset, laneWidth } = busRoadLane(c.e, c.dir), q = this.graph.poseAt(c.e, c.s, offset, c.dir);
				samples[i] = {
					distance: s,
					coordinate: coordinate([states[k].x, states[k].y]),
					lane: coordinate([q.x, q.y]),
					laneWidth,
					width: c.e.width
				};
			} else samples[i] = {
				distance: s,
				coordinate: pose.coordinate,
				lane: pose.coordinate,
				laneWidth: 3,
				width: null
			};
			k = states[k].back;
		}
		straightenHops(samples, headings, step, xy);
		easeSwitches(samples, headings, xy);
		smoothLanes(samples, step);
		return {
			samples,
			step,
			version: this.version
		};
	}
	roadAt(x, y, decks = true) {
		let hit = null;
		const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
		for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) for (const seg of this.grid.get(cellId(cx + gx, cy + gy)) || []) {
			if (seg.e.cls === "service" || !decks && seg.e.level !== 0) continue;
			const dx = (seg.b[0] - seg.a[0]) / seg.len, dy = (seg.b[1] - seg.a[1]) / seg.len, t = (x - seg.a[0]) * dx + (y - seg.a[1]) * dy;
			if (t < 0 || t > seg.len) continue;
			const d = (x - seg.a[0]) * -dy + (y - seg.a[1]) * dx - (seg.e.shift || 0), half = seg.e.width / 2;
			if (Math.abs(d) < half + 1.5 && (!hit || Math.abs(d) < Math.abs(hit.d))) hit = {
				d,
				nx: -dy,
				ny: dx,
				half,
				walk: seg.e.sidewalk || 3
			};
		}
		return hit;
	}
	onRoad(mx, my) {
		return !!this.roadAt((mx - ORIGIN[0]) / MU, (my - ORIGIN[1]) / MU, false);
	}
	kerbside(p) {
		const [x0, y0] = metric(p), far = this.kerbMove(x0, y0, true), best = far && far.moved <= 30 ? far : this.kerbMove(x0, y0, false);
		return best ? coordinate([best.x, best.y]) : p;
	}
	kerbMove(x0, y0, decks) {
		const first = this.roadAt(x0, y0, decks);
		if (!first) return null;
		let best = null;
		for (const side of [1, -1]) {
			const push = [first.nx * side, first.ny * side];
			let x = x0, y = y0, hit = first, ok = false;
			for (let round = 0; round < 8; round++) {
				const along = hit.nx * push[0] + hit.ny * push[1];
				if (Math.abs(along) < .3) break;
				const move = ((along > 0 ? 1 : -1) * (hit.half + Math.max(2, Math.min(hit.walk, 4) / 2)) - hit.d) / along;
				x += push[0] * move;
				y += push[1] * move;
				hit = this.roadAt(x, y, decks);
				if (!hit) {
					ok = true;
					break;
				}
			}
			const moved = Math.hypot(x - x0, y - y0);
			if (ok && (!best || moved < best.moved)) best = {
				x,
				y,
				moved
			};
		}
		return best;
	}
	match(path) {
		const chunks = [];
		let previous = null, chunk = null, matched = 0, total = 0;
		for (let i = 1; i < path.points.length; i++) {
			const start = path.distances[i - 1], length = path.distances[i] - start, steps = Math.max(1, Math.ceil(length / 24));
			for (let j = i === 1 ? 0 : 1; j <= steps; j++) {
				const distance = start + length * j / steps, pose = busPointAt(path, distance), candidates = this.candidates(pose.coordinate, pose.heading);
				total++;
				if (!candidates.length) {
					previous = null;
					chunk = null;
					continue;
				}
				let picked = candidates[0], link = null;
				if (previous) {
					const delta = distance - previous.distance;
					let score = Infinity;
					for (const c of candidates) {
						const joined = this.connect(previous, c, delta * 3 + 35);
						if (!joined) continue;
						const cost = c.score + Math.abs(joined.length - delta) * .6;
						if (cost < score) {
							score = cost;
							picked = c;
							link = joined;
						}
					}
				}
				matched++;
				if (link) {
					const points = link.points ?? link.parts.flatMap((part) => this.partPoints(part)), lengths = [0];
					for (let k = 1; k < points.length; k++) {
						const a = metric(points[k - 1].coordinate), b = metric(points[k].coordinate);
						lengths.push(lengths.at(-1) + Math.hypot(a[0] - b[0], a[1] - b[1]));
					}
					const length = lengths.at(-1) || 1;
					points.forEach((p, k) => {
						p.distance = previous.distance + (distance - previous.distance) * lengths[k] / length;
					});
					if (!chunk) {
						chunk = [];
						chunks.push(chunk);
					}
					chunk.push(...points);
				} else chunk = null;
				previous = {
					...picked,
					distance
				};
			}
		}
		return {
			chunks: chunks.filter((c) => c.length > 1),
			matched,
			total,
			version: this.version
		};
	}
};
var CHORD = 12;
var HOP_RUN = 6;
var SNAP_NONE = 45;
var SNAP_HOP = 6;
function chordHeadings(at, poses, step) {
	const n = Math.max(1, Math.round(CHORD / step));
	return at.map((p, i) => {
		const A = at[Math.max(0, i - n)], B = at[Math.min(at.length - 1, i + n)], dx = B[0] - A[0], dy = B[1] - A[1];
		return Math.hypot(dx, dy) < 1 ? poses[i].heading : (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
	});
}
function straightenHops(S, H, step, xy) {
	const jump = step * 1.5, dist = (i, j) => Math.hypot(xy[i * 2] - xy[j * 2], xy[i * 2 + 1] - xy[j * 2 + 1]);
	const turn = (i, j) => {
		const d = Math.abs(H[i] - H[j]) % 360;
		return Math.min(d, 360 - d);
	};
	const hop = (i, j) => !S[i].width !== !S[j].width || dist(i, j) > jump;
	for (let i = 1; i < S.length - 1; i++) {
		const a = S[i - 1];
		if (!hop(i - 1, i)) continue;
		for (let j = i; j < Math.min(S.length - 1, i + HOP_RUN); j++) {
			const b = S[j + 1];
			if (!a.width !== !b.width || !hop(j, j + 1)) continue;
			if (dist(i - 1, j + 1) > (b.distance - a.distance) * 1.3 + 8 || turn(i - 1, j + 1) > 30) continue;
			for (let k = i; k <= j; k++) {
				const t = (S[k].distance - a.distance) / (b.distance - a.distance), mix = (p, q) => p.map((v, n) => v + (q[n] - v) * t);
				S[k] = {
					distance: S[k].distance,
					coordinate: mix(a.coordinate, b.coordinate),
					lane: mix(a.lane, b.lane),
					laneWidth: a.laneWidth,
					width: a.width
				};
				for (const n of [0, 1]) xy[k * 2 + n] = xy[(i - 1) * 2 + n] + (xy[(j + 1) * 2 + n] - xy[(i - 1) * 2 + n]) * t;
			}
			i = j;
			break;
		}
	}
}
function easeSwitches(S, H, xy) {
	const W = [
		1,
		2,
		3,
		2,
		1
	], old = S.map((p) => ({
		coordinate: p.coordinate,
		lane: p.lane
	})), m = (p) => [xy[p * 2], xy[p * 2 + 1]];
	const turn = (i, j) => {
		const d = Math.abs(H[i] - H[j]) % 360;
		return Math.min(d, 360 - d);
	};
	for (let i = 3; i < S.length - 3; i++) {
		if (!S[i - 1].width || !S[i].width) continue;
		const a = m(i - 1), b = m(i), A = m(i - 2), dx = a[0] - A[0], dy = a[1] - A[1], l = Math.hypot(dx, dy);
		if (l < .5 || Math.abs((b[0] - a[0]) * dy - (b[1] - a[1]) * dx) / l < 2 || turn(i - 3, i + 2) > 30) continue;
		for (let k = Math.max(2, i - 2); k <= Math.min(S.length - 3, i + 1); k++) {
			if (!S[k].width) continue;
			const mix = (key) => [0, 1].map((n) => W.reduce((sum, w, j) => sum + w * old[k - 2 + j][key][n], 0) / 9);
			S[k] = {
				...S[k],
				coordinate: mix("coordinate"),
				lane: mix("lane")
			};
		}
	}
}
var LANE_LONG = 1.7;
var LANE_PAD = [2, 1];
var LANE_WIDEN = 6;
var LANE_RUN = 16;
function smoothLanes(S, step) {
	const lane = S.map((p) => metric(p.lane)), centre = S.map((p) => metric(p.coordinate)), last = S.length - 1;
	const unit = (a, b) => {
		const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y);
		return l < .01 ? [0, 0] : [x / l, y / l];
	};
	const dot = (a, b) => a[0] * b[0] + a[1] * b[1], at = (i) => Math.max(0, Math.min(last, i));
	const bad = (i) => {
		const v = [lane[i][0] - lane[i - 1][0], lane[i][1] - lane[i - 1][1]], gap = S[i].distance - S[i - 1].distance;
		return Math.hypot(...v) > Math.max(gap, step) * LANE_LONG || dot(v, unit(centre[at(i - 3)], centre[at(i + 2)])) < -.05;
	};
	for (let i = 1; i <= last; i++) {
		if (!bad(i)) continue;
		let end = i;
		for (let k = i + 1; k <= Math.min(last, end + 4); k++) if (bad(k)) end = k;
		if (end - i > LANE_RUN) end = i + LANE_RUN;
		const pad = LANE_PAD[dot(unit(centre[at(i - 8)], centre[at(i - 3)]), unit(centre[at(end + 2)], centre[at(end + 7)])) < .8 ? 1 : 0];
		for (let more = 0; more <= LANE_WIDEN; more++) {
			const from = i - 1 - pad - more, to = end + pad + more;
			if (from < 1 || to >= last) break;
			const curve = laneCurve(lane[from], unit(lane[from - 1], lane[from]), lane[to], unit(lane[to], lane[to + 1]));
			if (!curve) continue;
			const a = S[from].distance, b = S[to].distance;
			for (let k = from + 1; k < to; k++) {
				lane[k] = curve((S[k].distance - a) / (b - a));
				S[k] = {
					...S[k],
					lane: coordinate(lane[k])
				};
			}
			end = Math.max(end, to - 1);
			break;
		}
		i = end;
	}
}
function laneCurve(A, u, B, v) {
	const d = [B[0] - A[0], B[1] - A[1]], cross = u[0] * v[1] - u[1] * v[0], same = u[0] * v[0] + u[1] * v[1], length = Math.hypot(...d);
	if (length < 1 || !u[0] && !u[1] || !v[0] && !v[1]) return null;
	let P, Q;
	if (Math.abs(cross) > .35) {
		const s = (d[0] * v[1] - d[1] * v[0]) / cross, r = (u[0] * d[1] - u[1] * d[0]) / cross;
		if (!(s > 0) || !(r > 0) || s > length * 3 || r > length * 3) return null;
		P = [A[0] + u[0] * s * 2 / 3, A[1] + u[1] * s * 2 / 3];
		Q = [B[0] - v[0] * r * 2 / 3, B[1] - v[1] * r * 2 / 3];
	} else {
		if (same > 0 && (d[0] * u[0] + d[1] * u[1] < length * .6 || d[0] * v[0] + d[1] * v[1] < length * .6)) return null;
		const k = length * (same > 0 ? .4 : .66);
		P = [A[0] + u[0] * k, A[1] + u[1] * k];
		Q = [B[0] - v[0] * k, B[1] - v[1] * k];
	}
	const N = 24, point = (t) => {
		const m = 1 - t, a = m * m * m, b = 3 * m * m * t, c = 3 * m * t * t, e = t * t * t;
		return [a * A[0] + b * P[0] + c * Q[0] + e * B[0], a * A[1] + b * P[1] + c * Q[1] + e * B[1]];
	};
	const points = Array.from({ length: 25 }, (_, i) => point(i / N)), cum = [0];
	for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
	return (t) => {
		const want = clamp(t, 0, 1) * cum[N];
		let i = 1;
		while (i < N && cum[i] < want) i++;
		const f = (want - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), a = points[i - 1], b = points[i];
		return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
	};
}
function busLinePointAt(snapped, distance) {
	const S = snapped.samples, i = clamp(Math.floor(distance / snapped.step), 0, Math.max(0, S.length - 2)), a = S[i], b = S[Math.min(S.length - 1, i + 1)];
	const t = clamp((distance - a.distance) / (b.distance - a.distance || 1), 0, 1), A = metric(a.lane), B = metric(b.lane);
	let H = [B[0] - A[0], B[1] - A[1]];
	if (Math.hypot(...H) < .01) {
		const P = metric(S[Math.max(0, i - 1)].lane), Q = metric(S[Math.min(S.length - 1, i + 2)].lane);
		H = [Q[0] - P[0], Q[1] - P[1]];
	}
	return {
		coordinate: a.lane.map((v, k) => v + (b.lane[k] - v) * t),
		heading: (Math.atan2(H[0], -H[1]) * 180 / Math.PI + 360) % 360,
		laneWidth: Math.min(a.laneWidth, b.laneWidth),
		width: Math.min(a.width ?? 6, b.width ?? 6),
		distance
	};
}
export { BusRoadNetwork, busLinePointAt, busMetresPerPixel, busRoadLane, busRoadProfile };
