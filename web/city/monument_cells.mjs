var cellOf = (x, y) => `${Math.floor(x / 150)},${Math.floor(y / 150)}`;
function splitPoints(at, lists) {
	const cells = /* @__PURE__ */ new Map();
	lists.forEach((points, kind) => {
		for (let i = 0; i < points.length; i += 2) {
			const wx = at[0] + points[i] / 10, wy = at[1] - points[i + 1] / 10, key = cellOf(wx, wy);
			let cell = cells.get(key);
			if (!cell) {
				cell = {
					rect: [
						Infinity,
						-Infinity,
						Infinity,
						-Infinity
					],
					items: lists.map(() => [])
				};
				cells.set(key, cell);
			}
			cell.items[kind].push(points[i], points[i + 1]);
			const r = cell.rect;
			r[0] = Math.min(r[0], wx - 3);
			r[1] = Math.max(r[1], wx + 3);
			r[2] = Math.min(r[2], wy - 3);
			r[3] = Math.max(r[3], wy + 3);
		}
	});
	return [...cells.values()];
}
function splitTriangles(data, stride, world) {
	const groups = /* @__PURE__ */ new Map(), size = stride * 3, owner = [];
	for (let i = 0; i < data.length; i += size) {
		const a = world(i), b = world(i + stride), c = world(i + stride * 2), key = cellOf((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3);
		let group = groups.get(key);
		if (!group) {
			group = {
				count: 0,
				at: 0,
				rect: [
					Infinity,
					-Infinity,
					Infinity,
					-Infinity
				],
				items: null
			};
			groups.set(key, group);
		}
		group.count++;
		owner.push(group);
		const r = group.rect;
		r[0] = Math.min(r[0], a[0], b[0], c[0]);
		r[1] = Math.max(r[1], a[0], b[0], c[0]);
		r[2] = Math.min(r[2], a[1], b[1], c[1]);
		r[3] = Math.max(r[3], a[1], b[1], c[1]);
	}
	owner.forEach((group, triangle) => {
		(group.items ??= new Float32Array(group.count * size)).set(data.subarray(triangle * size, (triangle + 1) * size), group.at);
		group.at += size;
	});
	return [...groups.values()].map((group) => ({
		rect: group.rect,
		items: group.items
	}));
}
function cellInView(MT, mu, rect, zTop) {
	let outside = 63, behind = true;
	for (let corner = 0; corner < 8; corner++) {
		const x = (corner & 1 ? rect[1] : rect[0]) * mu, y = (corner & 2 ? rect[3] : rect[2]) * mu, z = (corner & 4 ? zTop : 0) * mu;
		const cx = MT[0] * x + MT[4] * y + MT[8] * z + MT[12], cy = MT[1] * x + MT[5] * y + MT[9] * z + MT[13], cw = MT[3] * x + MT[7] * y + MT[11] * z + MT[15];
		if (cw > 0) behind = false;
		outside &= (cx < -cw ? 1 : 0) | (cx > cw ? 2 : 0) | (cy < -cw ? 4 : 0) | (cy > cw ? 8 : 0);
		if (!outside && !behind) return true;
	}
	return !(behind || outside);
}
var EDGE_COS = .8;
function edgeMasks(data, stride, kindAt = -1) {
	const triangles = Math.floor(data.length / (stride * 3)), masks = new Uint8Array(triangles), ids = /* @__PURE__ */ new Map(), corner = new Int32Array(triangles * 3), normals = new Float32Array(triangles * 3);
	for (let vertex = 0; vertex < triangles * 3; vertex++) {
		const at = vertex * stride, key = `${Math.round(data[at] * 1e3)},${Math.round(data[at + 1] * 1e3)},${Math.round(data[at + 2] * 1e3)}`;
		let id = ids.get(key);
		if (id === void 0) {
			id = ids.size;
			ids.set(key, id);
		}
		corner[vertex] = id;
	}
	for (let tri = 0; tri < triangles; tri++) {
		const a = tri * 3 * stride, b = a + stride, c = b + stride;
		const ux = data[b] - data[a], uy = data[b + 1] - data[a + 1], uz = data[b + 2] - data[a + 2], vx = data[c] - data[a], vy = data[c + 1] - data[a + 1], vz = data[c + 2] - data[a + 2];
		const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, length = Math.hypot(nx, ny, nz) || 1;
		normals.set([
			nx / length,
			ny / length,
			nz / length
		], tri * 3);
	}
	const count = ids.size, first = /* @__PURE__ */ new Map();
	const sharp = (one, other) => Math.abs(normals[one * 3] * normals[other * 3] + normals[one * 3 + 1] * normals[other * 3 + 1] + normals[one * 3 + 2] * normals[other * 3 + 2]) < EDGE_COS || kindAt >= 0 && data[one * 3 * stride + kindAt] !== data[other * 3 * stride + kindAt];
	for (let tri = 0; tri < triangles; tri++) for (let edge = 0; edge < 3; edge++) {
		const from = corner[tri * 3 + (edge + 1) % 3], to = corner[tri * 3 + (edge + 2) % 3];
		if (from === to) continue;
		const key = Math.min(from, to) * count + Math.max(from, to), seen = first.get(key);
		masks[tri] |= 1 << edge;
		if (seen === void 0) {
			first.set(key, tri * 4 + edge);
			continue;
		}
		if (seen < 0) continue;
		const other = seen >> 2;
		if (!sharp(tri, other)) {
			masks[tri] &= ~(1 << edge);
			masks[other] &= ~(1 << (seen & 3));
		}
		first.set(key, -1);
	}
	return masks;
}
function withEdges(data, stride, kindAt = -1) {
	const masks = edgeMasks(data, stride, kindAt), vertices = masks.length * 3, out = new Float32Array(vertices * (stride + 1));
	for (let vertex = 0; vertex < vertices; vertex++) {
		for (let k = 0; k < stride; k++) out[vertex * (stride + 1) + k] = data[vertex * stride + k];
		out[vertex * (stride + 1) + stride] = masks[Math.floor(vertex / 3)];
	}
	return out;
}
export { cellInView, edgeMasks, splitPoints, splitTriangles, withEdges };
