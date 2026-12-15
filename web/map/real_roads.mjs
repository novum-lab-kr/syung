import { serverUrl } from "../lib/server_url.mjs";
import { areaAt, laneCount, measureLines, roadAreaIndex } from "../city/road_width.mjs";
// web/map/real_roads.mts
var ROAD_SOURCE = "roads";
var PROTOCOL = "syung-road";
var KR_BOX = {
	west: 124.5,
	east: 129.6,
	south: 35.9,
	north: 38.7
};
function inKrBox(z, x, y) {
	const n = 2 ** z, lng = (tx) => tx / n * 360 - 180, lat = (ty) => Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / n))) * 180 / Math.PI;
	return lng(x + 1) > KR_BOX.west && lng(x) < KR_BOX.east && lat(y) > KR_BOX.south && lat(y + 1) < KR_BOX.north;
}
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
var packed = (buf) => {
	const at = { i: 0 }, out = [];
	while (at.i < buf.length) out.push(readVarint(buf, at));
	return out;
};
var unzig = (n) => n % 2 ? -(n + 1) / 2 : n / 2;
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
var ROAD_CLASSES = [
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
var UNDER_MIN = 16;
var PASSAGE_SHARE = .8;
var PASSAGE_STEP_M = 8;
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
var PASSAGE_STEP = 4;
var PASSAGE_LIFT_PLACES = [{
	name: "낙원상가",
	west: 126.9874,
	south: 37.5719,
	east: 126.9887,
	north: 37.5737
}];
function passagePoints(base, bld, tile) {
	const n = 2 ** tile.z, lngAt = (tx) => tx / n * 360 - 180, latAt = (ty) => Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / n))) * 180 / Math.PI;
	const places = PASSAGE_LIFT_PLACES.filter((place) => lngAt(tile.x + 1) > place.west && lngAt(tile.x) < place.east && latAt(tile.y) > place.south && latAt(tile.y + 1) < place.north);
	if (!places.length) return null;
	const lines = readLines(base, "transportation"), polys = readPolygons(bld, "building");
	if (!lines.feats.length || !polys.polys.length) return null;
	const k = polys.extent / lines.extent, unit = 4096 / polys.extent, feats = lines.feats.map((f) => ({
		props: f.props,
		lines: f.lines.map((line) => line.map(([x, y]) => [x * k, y * k]))
	}));
	const out = [];
	const inPlace = (x, y) => {
		const lng = lngAt(tile.x + x / 4096), lat = latAt(tile.y + y / 4096);
		return places.some((place) => lng >= place.west && lng <= place.east && lat >= place.south && lat <= place.north);
	};
	for (const run of passageRuns(feats, polys.polys, unit)) if (run.props.class !== "service") eachPoint(run.pts, PASSAGE_STEP, (x, y) => {
		if (inPlace(x, y)) out.push(x / unit, y / unit);
	});
	return out.length ? new Float32Array(out) : null;
}
function writeVarint(out, value) {
	let v = value;
	while (v >= 128) {
		out.push(v % 128 | 128);
		v = Math.floor(v / 128);
	}
	out.push(v);
}
var zig = (n) => n < 0 ? -2 * n - 1 : 2 * n;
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
var asBuffer = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
async function fetchTile(url, signal) {
	try {
		const res = await fetch(url, { signal });
		return res.status === 200 ? new Uint8Array(await res.arrayBuffer()) : null;
	} catch (err) {
		if (signal.aborted) throw err;
		return null;
	}
}
var buildHere = (roads, ofm, at) => Promise.resolve(buildRoadTile(roads, ofm, at));
async function loadRoadTile(url, signal, ofmTiles = () => null, ofmReady = null, build = buildHere) {
	if (ofmReady) await new Promise((resolve, reject) => {
		const abort = () => reject(new DOMException("aborted", "AbortError"));
		if (signal.aborted) {
			abort();
			return;
		}
		signal.addEventListener("abort", abort, { once: true });
		ofmReady.then(() => {
			signal.removeEventListener("abort", abort);
			resolve();
		});
	});
	const [z, x, y] = url.slice(`${PROTOCOL}://`.length).split("/").map(Number), ofmUrl = ofmTiles();
	const [roads, ofm] = await Promise.all([inKrBox(z, x, y) ? fetchTile(serverUrl(`./api/roads/${z}/${x}/${y}.pbf`), signal) : null, ofmUrl ? fetchTile(ofmUrl.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y)), signal) : null]);
	return { data: asBuffer(await build(roads, ofm, {
		z,
		y
	}, signal)) };
}
function addRoadSource(map, maplibre, build = buildHere) {
	const ofmTiles = () => map.getSource("ofm")?.tiles?.[0] ?? null;
	let ofmReady = null;
	const waitOfm = () => ofmReady ??= new Promise((resolve) => {
		if (ofmTiles()) {
			resolve();
			return;
		}
		const check = () => {
			if (ofmTiles()) {
				map.off("sourcedata", check);
				resolve();
			}
		};
		map.on("sourcedata", check);
	});
	maplibre.addProtocol(PROTOCOL, (params, abort) => loadRoadTile(params.url, abort.signal, ofmTiles, waitOfm(), build));
	const spec = {
		type: "vector",
		tiles: [`${PROTOCOL}://{z}/{x}/{y}`],
		minzoom: 13,
		maxzoom: 14
	};
	map.addSource(ROAD_SOURCE, spec);
}
export { PASSAGE_LIFT_PLACES, ROAD_CLASSES, ROAD_SOURCE, addRoadSource, buildRoadTile, encodeLayer, lineRuns, loadRoadTile, passagePoints, passageRuns, readLayer, readLines, readPolygons, readRoadTile, ringsOf };
