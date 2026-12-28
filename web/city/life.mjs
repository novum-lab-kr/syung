import { __vitePreload } from "../_virtual/_vite/preload-helper.mjs";
import { SEOUL_CITY_STYLE } from "../modes/basic/city.mjs";
import { queryTiles } from "../map/tile_stamp.mjs";
import { measureLines, roadAreaIndex } from "./road_width.mjs";
import { RoadGraph, TrafficSim, VehicleRenderer, compileProgram, hashi, sampleS, visibleRanges } from "./traffic.mjs";
import { PAPER_CAR, SketchTrees, inked, inkedVS, paperCarVS } from "./watercolor_trees.mjs";
import { BULB_FS, bulbSize } from "../modes/coaster/night.mjs";
import { MPP, hexRgb, toneRGB } from "./style.mjs";
import { cityGrow } from "./zoom_gate.mjs";
// web/city/life.mts
var EARTH = 40075016.68557849;
var ORIGIN = [126.978, 37.5665];
var mercX = (lon) => lon / 360 + .5;
var mercY = (lat) => .5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI);
var O = {
	x: mercX(ORIGIN[0]),
	y: mercY(ORIGIN[1])
};
var MU = 1 / (EARTH * Math.cos(ORIGIN[1] * Math.PI / 180));
var toM = (lon, lat) => [(mercX(lon) - O.x) / MU, (mercY(lat) - O.y) / MU];
var GROW_MS = 700;
var CELL_Z = 14;
var MINZ = 14.5;
var RASTER = 4;
var smooth = (a, b, x) => {
	const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
};
var ROAD = /* @__PURE__ */ new Set([
	"motorway",
	"trunk",
	"primary",
	"secondary",
	"tertiary",
	"minor",
	"service"
]);
var SIDEWALK_TREES = /* @__PURE__ */ new Set([
	"primary",
	"secondary",
	"tertiary"
]);
var kerbSides = (e) => e.kerbSide ? [e.kerbSide] : [-1, 1];
var EXIT_CLEAR = {
	wallM: 3,
	treeM: 7,
	maxMoveM: 25
};
function clearSpot(x, y, blocked, { wallM = EXIT_CLEAR.wallM, maxMoveM = EXIT_CLEAR.maxMoveM } = {}) {
	if (!blocked(x, y, wallM)) return [x, y];
	for (let r = 1; r <= maxMoveM; r++) for (let k = 0; k < 16; k++) {
		const a = k * Math.PI / 8, px = x + r * Math.cos(a), py = y + r * Math.sin(a);
		if (!blocked(px, py, wallM)) return [px, py];
	}
	return [x, y];
}
var PICK = (weights, r) => {
	let a = 0;
	for (let i = 0; i < weights.length; i++) {
		a += weights[i];
		if (r < a) return i;
	}
	return weights.length - 1;
};
function icosphere(subdiv) {
	const t = (1 + Math.sqrt(5)) / 2, V = [
		[
			-1,
			t,
			0
		],
		[
			1,
			t,
			0
		],
		[
			-1,
			-t,
			0
		],
		[
			1,
			-t,
			0
		],
		[
			0,
			-1,
			t
		],
		[
			0,
			1,
			t
		],
		[
			0,
			-1,
			-t
		],
		[
			0,
			1,
			-t
		],
		[
			t,
			0,
			-1
		],
		[
			t,
			0,
			1
		],
		[
			-t,
			0,
			-1
		],
		[
			-t,
			0,
			1
		]
	].map((v) => {
		const l = Math.hypot(...v);
		return v.map((c) => c / l);
	});
	let F = [
		[
			0,
			11,
			5
		],
		[
			0,
			5,
			1
		],
		[
			0,
			1,
			7
		],
		[
			0,
			7,
			10
		],
		[
			0,
			10,
			11
		],
		[
			1,
			5,
			9
		],
		[
			5,
			11,
			4
		],
		[
			11,
			10,
			2
		],
		[
			10,
			7,
			6
		],
		[
			7,
			1,
			8
		],
		[
			3,
			9,
			4
		],
		[
			3,
			4,
			2
		],
		[
			3,
			2,
			6
		],
		[
			3,
			6,
			8
		],
		[
			3,
			8,
			9
		],
		[
			4,
			9,
			5
		],
		[
			2,
			4,
			11
		],
		[
			6,
			2,
			10
		],
		[
			8,
			6,
			7
		],
		[
			9,
			8,
			1
		]
	];
	const mid = (a, b) => {
		const m = [
			(a[0] + b[0]) / 2,
			(a[1] + b[1]) / 2,
			(a[2] + b[2]) / 2
		], l = Math.hypot(...m);
		return m.map((c) => c / l);
	};
	let tris = F.map((f) => f.map((i) => V[i]));
	for (let s = 0; s < subdiv; s++) {
		const out = [];
		for (const [a, b, c] of tris) {
			const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
			out.push([
				a,
				ab,
				ca
			], [
				b,
				bc,
				ab
			], [
				c,
				ca,
				bc
			], [
				ab,
				bc,
				ca
			]);
		}
		tris = out;
	}
	return tris;
}
var trunkSides = (lod) => lod ? 5 : 4;
function treeMesh(lod) {
	const d = [], push = (p, n, part) => d.push(p[0], p[1], p[2], n[0], n[1], n[2], part);
	const sides = trunkSides(lod);
	for (let i = 0; i < sides; i++) {
		const a0 = i / sides * 2 * Math.PI, a1 = (i + 1) / sides * 2 * Math.PI, n = [
			Math.cos((a0 + a1) / 2),
			Math.sin((a0 + a1) / 2),
			0
		];
		const A = [
			Math.cos(a0),
			Math.sin(a0),
			0
		], B = [
			Math.cos(a1),
			Math.sin(a1),
			0
		], C = [
			Math.cos(a1),
			Math.sin(a1),
			1
		], D = [
			Math.cos(a0),
			Math.sin(a0),
			1
		];
		for (const p of [
			A,
			B,
			C,
			A,
			C,
			D
		]) push(p, n, 0);
	}
	for (const tri of icosphere(lod ? 1 : 0)) {
		const n = tri[0].map((c, k) => (c + tri[1][k] + tri[2][k]) / 3), l = Math.hypot(...n);
		for (const p of tri) push(p, n.map((c) => c / l), 1);
	}
	return new Float32Array(d);
}
var TREE_STRIDE = 9;
function treesInView(out, at, data, from, count, { matrix: M, keep, fade, shadow, trunkR }) {
	const last = keep + .0301, reach = fade * (shadow ? 1.53 : .53), least = trunkR * fade, slack = 2;
	const sides = [
		[0, 1],
		[0, -1],
		[1, 1],
		[1, -1]
	].map(([row, sign]) => {
		const at4 = (k) => M[k * 4 + 3] + sign * M[k * 4 + row], a = at4(0) * MU, b = at4(1) * MU;
		return [
			a,
			b,
			Math.max(0, at4(2) * MU),
			at4(3),
			Math.abs(a) + Math.abs(b)
		];
	});
	for (let i = from * TREE_STRIDE, end = i + count * TREE_STRIDE; i < end; i += TREE_STRIDE) {
		if (data[i + 6] >= last) continue;
		const x = data[i], y = data[i + 1], high = data[i + 2] * fade, wide = Math.max(data[i + 3] * reach, least) + slack;
		let seen = true;
		for (const [a, b, up, d, around] of sides) if (a * x + b * y + up * high + d + around * wide < 0) {
			seen = false;
			break;
		}
		if (!seen) continue;
		for (let k = 0; k < TREE_STRIDE; k++) out[at + k] = data[i + k];
		at += TREE_STRIDE;
	}
	return at;
}
var TORCH_FLAME_VERTS = 24;
function lampMesh(L) {
	const H = L.heightM, A = L.armM, r = L.poleDiameterM / 2, d = [];
	const quad = (P, n, part) => {
		for (const p of [
			P[0],
			P[1],
			P[2],
			P[0],
			P[2],
			P[3]
		]) d.push(p[0], p[1], p[2], p[3], p[4], p[5], n[0], n[1], n[2], part);
	};
	const box = (c0, c1, hy, hz, part, bottom = part) => {
		const V = (c, sy, sz) => [
			c[0],
			c[1],
			c[2],
			0,
			sy * hy,
			sz * hz
		];
		quad([
			V(c1, -1, -1),
			V(c1, 1, -1),
			V(c1, 1, 1),
			V(c1, -1, 1)
		], [
			1,
			0,
			0
		], part);
		quad([
			V(c0, 1, -1),
			V(c0, -1, -1),
			V(c0, -1, 1),
			V(c0, 1, 1)
		], [
			-1,
			0,
			0
		], part);
		quad([
			V(c1, 1, -1),
			V(c0, 1, -1),
			V(c0, 1, 1),
			V(c1, 1, 1)
		], [
			0,
			1,
			0
		], part);
		quad([
			V(c0, -1, -1),
			V(c1, -1, -1),
			V(c1, -1, 1),
			V(c0, -1, 1)
		], [
			0,
			-1,
			0
		], part);
		quad([
			V(c0, -1, 1),
			V(c1, -1, 1),
			V(c1, 1, 1),
			V(c0, 1, 1)
		], [
			0,
			0,
			1
		], part);
		quad([
			V(c0, 1, -1),
			V(c1, 1, -1),
			V(c1, -1, -1),
			V(c0, -1, -1)
		], [
			0,
			0,
			-1
		], bottom);
	};
	{
		const V = (z, sx, sy) => [
			0,
			0,
			z,
			sx * r,
			sy * r,
			0
		];
		quad([
			V(0, 1, -1),
			V(0, 1, 1),
			V(H - .25, 1, 1),
			V(H - .25, 1, -1)
		], [
			1,
			0,
			0
		], 0);
		quad([
			V(0, -1, 1),
			V(0, -1, -1),
			V(H - .25, -1, -1),
			V(H - .25, -1, 1)
		], [
			-1,
			0,
			0
		], 0);
		quad([
			V(0, 1, 1),
			V(0, -1, 1),
			V(H - .25, -1, 1),
			V(H - .25, 1, 1)
		], [
			0,
			1,
			0
		], 0);
		quad([
			V(0, -1, -1),
			V(0, 1, -1),
			V(H - .25, 1, -1),
			V(H - .25, -1, -1)
		], [
			0,
			-1,
			0
		], 0);
	}
	if (L.torch) {
		const F = L.torch, b0 = H + .05, b1 = b0 + F.basketM, fr = F.flameWidthM / 2, fz = b1 - .05, ft = fz + F.flameM;
		box([
			-F.basketWidthM / 2,
			0,
			b0 + F.basketM / 2
		], [
			F.basketWidthM / 2,
			0,
			b0 + F.basketM / 2
		], F.basketWidthM / 2, F.basketM / 2, 2);
		{
			const V = (z, sx, sy) => [
				0,
				0,
				z,
				sx * r,
				sy * r,
				0
			];
			quad([
				V(H - .25, 1, -1),
				V(H - .25, 1, 1),
				V(b0, 1, 1),
				V(b0, 1, -1)
			], [
				1,
				0,
				0
			], 0);
			quad([
				V(H - .25, -1, 1),
				V(H - .25, -1, -1),
				V(b0, -1, -1),
				V(b0, -1, 1)
			], [
				-1,
				0,
				0
			], 0);
			quad([
				V(H - .25, 1, 1),
				V(H - .25, -1, 1),
				V(b0, -1, 1),
				V(b0, 1, 1)
			], [
				0,
				1,
				0
			], 0);
			quad([
				V(H - .25, -1, -1),
				V(H - .25, 1, -1),
				V(b0, 1, -1),
				V(b0, -1, -1)
			], [
				0,
				-1,
				0
			], 0);
		}
		const ring = [
			0,
			1,
			2,
			3
		].map((k) => {
			const a = k * Math.PI / 2 + Math.PI / 4;
			return [
				Math.cos(a) * fr,
				Math.sin(a) * fr,
				fz + .3 * F.flameM
			];
		});
		const fv = (p, m) => d.push(p[0], p[1], p[2], 0, 0, 0, m, 0, 0, 3);
		for (let k = 0; k < 4; k++) {
			const a = ring[k], c = ring[(k + 1) % 4];
			fv(a, .3);
			fv(c, .3);
			fv([
				0,
				0,
				ft
			], 1);
			fv(c, .3);
			fv(a, .3);
			fv([
				0,
				0,
				fz
			], 0);
		}
		return new Float32Array(d);
	}
	if (L.lantern) {
		const top = H + .25, lw = L.lantern.widthM / 2, lh = L.lantern.heightM / 2, zc = H - .2;
		{
			const V = (z, sx, sy) => [
				0,
				0,
				z,
				sx * r,
				sy * r,
				0
			];
			quad([
				V(H - .25, 1, -1),
				V(H - .25, 1, 1),
				V(top, 1, 1),
				V(top, 1, -1)
			], [
				1,
				0,
				0
			], 0);
			quad([
				V(H - .25, -1, 1),
				V(H - .25, -1, -1),
				V(top, -1, -1),
				V(top, -1, 1)
			], [
				-1,
				0,
				0
			], 0);
			quad([
				V(H - .25, 1, 1),
				V(H - .25, -1, 1),
				V(top, -1, 1),
				V(top, 1, 1)
			], [
				0,
				1,
				0
			], 0);
			quad([
				V(H - .25, -1, -1),
				V(H - .25, 1, -1),
				V(top, 1, -1),
				V(top, -1, -1)
			], [
				0,
				-1,
				0
			], 0);
		}
		box([
			-r,
			0,
			top
		], [
			A + .05,
			0,
			top
		], r * .8, r * .8, 0);
		box([
			A,
			0,
			zc + lh
		], [
			A,
			0,
			top
		], .02, .02, 0);
		box([
			A - lw,
			0,
			zc
		], [
			A + lw,
			0,
			zc
		], lw, lh, 1, 1);
		box([
			A - lw * .7,
			0,
			zc + lh + .04
		], [
			A + lw * .7,
			0,
			zc + lh + .04
		], lw * .7, .04, 0);
		return new Float32Array(d);
	}
	box([
		-r,
		0,
		H - .3 + r * .8
	], [
		A,
		0,
		H - .3 + r * .8
	], r * .8, r * .8, 0);
	box([
		A - .3,
		0,
		H - .23
	], [
		A + .25,
		0,
		H - .23
	], .14, .11, 2, 1);
	return new Float32Array(d);
}
function personMesh() {
	const d = [], v = (f, z, part, t = 0) => d.push(f, z, part, t);
	const disc = (cf, cz, rf, rz, part, a0 = 0, a1 = 2 * Math.PI, N = 12, t = 0) => {
		for (let i = 0; i < N; i++) {
			const t0 = a0 + (a1 - a0) * i / N, t1 = a0 + (a1 - a0) * (i + 1) / N;
			v(cf, cz, part, t);
			v(cf + rf * Math.cos(t0), cz + rz * Math.sin(t0), part, t);
			v(cf + rf * Math.cos(t1), cz + rz * Math.sin(t1), part, t);
		}
	};
	const bar = (f0, z0, f1, z1, w, part) => {
		const dx = f1 - f0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nf = -dz / l * w, nz = dx / l * w;
		for (const [f, z, t] of [
			[
				f0 - nf,
				z0 - nz,
				0
			],
			[
				f0 + nf,
				z0 + nz,
				0
			],
			[
				f1 + nf,
				z1 + nz,
				1
			],
			[
				f0 - nf,
				z0 - nz,
				0
			],
			[
				f1 + nf,
				z1 + nz,
				1
			],
			[
				f1 - nf,
				z1 - nz,
				1
			]
		]) v(f, z, part, t);
	};
	const hip = 1, top = 2.7, hr = .95, hz = 3.45;
	for (const dd of [-1, 1]) {
		const k = dd < 0 ? 0 : 1;
		bar(dd * .38, hip, dd * .38, .25, .26, 10 + k);
		disc(dd * .38 + .08, .2, .3, .2, 12 + k, 0, 2 * Math.PI, 8, 1);
	}
	const bw = .85, br = .55;
	bar(0, 1.33, 0, top - br * .4, bw, 20);
	disc(0, 1.33, bw, br, 20, Math.PI, 2 * Math.PI, 8);
	disc(0, top - br * .4, bw, br, 20, 0, Math.PI, 8);
	for (const dd of [-1, 1]) {
		const k = dd < 0 ? 0 : 1;
		bar(dd * .75, 2.25, dd * 1.15, 1.75, .2, 30 + k);
		disc(dd * 1.15, 1.75, .22, .22, 32 + k, 0, 2 * Math.PI, 8, 1);
	}
	disc(0, hz, hr, hr, 40);
	disc(0, 3.5700000000000003, hr * 1.03, hr * .95, 50, Math.PI * .05, Math.PI * .95, 10);
	disc(-.32, 3.41, .085, .12, 41, 0, 2 * Math.PI, 8);
	disc(.32, 3.41, .085, .12, 41, 0, 2 * Math.PI, 8);
	disc(0, 3.1900000000000004, .06, .04, 42, 0, 2 * Math.PI, 6);
	bar(-.13, 3.0100000000000002, .13, 3.0100000000000002, .035, 43);
	const poly = (pts, part, t = 0) => {
		for (let i = 1; i < pts.length - 1; i++) for (const q of [
			pts[0],
			pts[i],
			pts[i + 1]
		]) v(q[0], q[1], part, t);
	}, PI = Math.PI;
	for (const dd of [-1, 1]) poly([
		[dd * 1.02, 3.5500000000000003],
		[dd * 1.02, 2.83],
		[dd * .72, 2.83],
		[dd * .72, 3.5500000000000003]
	], 61);
	disc(0, 3.5300000000000002, hr * 1.06, hr, 61, 0, PI, 10);
	bar(-.75, 3.83, .75, 3.83, .12, 61);
	poly([
		[-1.02, 3.6500000000000004],
		[1.02, 3.6500000000000004],
		[1.08, 2.35],
		[-1.08, 2.35]
	], 62);
	disc(-1.05, 3.1, .32, .72, 63, 0, 2 * PI, 10);
	disc(0, 4.470000000000001, .38, .36, 64, 0, 2 * PI, 10);
	disc(0, 3.6300000000000003, hr * 1.06, hr * .98, 65, PI * .02, PI * .98, 10);
	bar(.2, 3.7, 1.55, 3.7, .1, 65);
	disc(0, 3.6, hr * 1.02, hr * .9, 70, PI * .02, PI * .98, 10);
	bar(-.98, 3.77, .98, 3.77, .1, 71);
	disc(0, 4.470000000000001, .26, .3, 72, 0, 2 * PI, 8);
	poly([
		[-.55, 3.95],
		[.55, 3.95],
		[.45, 4.9],
		[-.45, 4.9]
	], 73);
	disc(0, 3.95, 1.75, .12, 73, 0, 2 * PI, 14);
	bar(.55, 3.85, .62, 2.7, .025, 73);
	poly([
		[-.6, 3.93],
		[.6, 3.93],
		[.25, 4.65],
		[-.25, 4.65]
	], 75);
	disc(0, 3.93, 1.3, .1, 75, 0, 2 * PI, 12);
	disc(.55, 4.2, .2, .2, 76, 0, 2 * PI, 8);
	disc(0, 3.5700000000000003, hr * 1.03, hr * .97, 77, 0, PI, 10);
	disc(-.95, 3.0300000000000002, .42, .36, 78, 0, 2 * PI, 10);
	bar(-1.45, 3.1500000000000004, -.45, 3.1500000000000004, .05, 79);
	bar(-.05, 3.0500000000000003, -.25, 1.75, .17, 80);
	poly([
		[-.48, 1.85],
		[-.02, 1.85],
		[.02, 1.45],
		[-.52, 1.45]
	], 81);
	bar(-.1, 3.0500000000000003, -.2, 2.4, .13, 82);
	disc(-.2, 2.35, .2, .12, 83, 0, 2 * PI, 8);
	poly([
		[-.85, 1.6],
		[.85, 1.6],
		[1.15, .32],
		[-1.15, .32]
	], 84);
	poly([
		[-.75, 2.3],
		[.75, 2.3],
		[1.25, .32],
		[-1.25, .32]
	], 89);
	bar(-.85, 2, .85, 2, .07, 85);
	bar(.05, 2.42, .32, 1.95, .07, 86);
	bar(.05, 2.42, -.12, 1.98, .06, 86);
	bar(-.35, 2.75, 0, 2.28, .06, 87);
	bar(.35, 2.75, 0, 2.28, .06, 87);
	for (const dd of [-1, 1]) {
		const k = dd < 0 ? 0 : 1, T = .6, x = dd * .38;
		poly([
			[x - .24, .61],
			[x + .24, .61],
			[x + .24, .49],
			[x - .24, .49]
		], 14 + k, T);
	}
	for (const dd of [-1, 1]) {
		const k = dd < 0 ? 0 : 1, A = [dd * .75, 2.25], H = [dd * 1.15, 1.75], at = (t) => [A[0] + (H[0] - A[0]) * t, A[1] + (H[1] - A[1]) * t];
		for (let b = 0; b < 4; b++) {
			const t0 = .35 + b * .15, a = at(t0), e = at(t0 + .08), w = .21, dx = e[0] - a[0], dz = e[1] - a[1], l = Math.hypot(dx, dz), nf = -dz / l * w, nz = dx / l * w;
			poly([
				[a[0] - nf, a[1] - nz],
				[a[0] + nf, a[1] + nz],
				[e[0] + nf, e[1] + nz],
				[e[0] - nf, e[1] - nz]
			], 34 + k, t0 + .04);
		}
	}
	return new Float32Array(d);
}
var PERSON_UNITS = 4.4;
var LIT = `float lit(vec3 n, vec3 L, vec2 k){ float d = max(dot(n, L), 0.); return k.x + k.y * (.5 + .5 * d); }`;
var TREE_VS = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in float a_part;
layout(location=3) in vec4 i_a;   // x, y (local m), height m, crown diameter m
layout(location=4) in vec4 i_b;   // shape (0 rounded, 1 upright), colour index, rank, yaw
layout(location=5) in float i_k;  // fade group: 0 street, 1 park
uniform mat4 u_matrix; uniform float u_mu, u_keep, u_trunkR, u_shadow, u_form; uniform vec2 u_fade, u_lit; uniform vec3 u_pal[3], u_trunk, u_light, u_shade;
out vec3 v_col; out float v_a;
${LIT}
void main(){
  float s = (i_k < .5 ? u_fade.x : u_fade.y) * (1. - smoothstep(u_keep - .03, u_keep + .03, i_b.z));
  if (s <= .002) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float H = i_a.z * s, D = i_a.w * s, up = u_form >= 0. ? u_form : i_b.x > .5 ? 1. : 0.;   // u_form: 모양을 하나로(-1 이면 나무마다)
  float rx = D * .5 * (1. - .12 * up), rz = mix(D * .5 * .84, H * .38, up), cz = H - rz;   // the crown: a flattened ball, or a tall egg
  vec3 p, n = a_nrm;
  if (u_shadow > .5) {                                                        // the ground shadow: the crown's disc, sheared off the sun
    if (a_part < .5) { gl_Position = vec4(2., 2., 2., 1.); return; }
    vec2 sh = -u_light.xy / max(u_light.z, .25) * cz; float l = length(sh); if (l > D) sh *= D / l;
    p = vec3(a_pos.xy * rx * 1.05 + sh, .04); v_a = .55;
  } else if (a_part > .5) { p = vec3(a_pos.xy * rx, cz + a_pos.z * rz); n = normalize(a_nrm * vec3(1. / rx, 1. / rx, 1. / rz)); v_a = 1.; }
  else { p = vec3(a_pos.xy * u_trunkR * s, a_pos.z * (cz + rz * .2)); v_a = 1.; }
  float c = cos(i_b.w), sn = sin(i_b.w);
  p.xy = vec2(p.x * c - p.y * sn, p.x * sn + p.y * c); n = vec3(n.x * c - n.y * sn, n.x * sn + n.y * c, n.z);
  gl_Position = u_matrix * vec4((i_a.xy + p.xy) * u_mu, p.z * u_mu, 1.);
  if (u_shadow > .5) { gl_Position.z -= 1.5e-5 * gl_Position.w; v_col = u_shade; return; }
  vec3 base = a_part > .5 ? u_pal[int(i_b.y + .5)] : u_trunk;
  v_col = base * lit(n, u_light, u_lit);
}`;
var FLAT_FS = `#version 300 es
precision highp float; in vec3 v_col; in float v_a; uniform float u_alpha; out vec4 o;
void main(){ float a = v_a * u_alpha; o = vec4(clamp(v_col, 0., 1.) * a, a); }`;
var LAMP_VS = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_off; layout(location=2) in vec3 a_nrm; layout(location=6) in float a_part;
layout(location=3) in vec4 i_a;   // x, y, yaw, rank
uniform mat4 u_matrix; uniform float u_mu, u_fade, u_keep, u_night, u_thick, u_time; uniform vec2 u_lit; uniform vec3 u_pole, u_glow, u_light, u_flame[2];
out vec3 v_col; out float v_a;
${LIT}
void main(){
  float s = u_fade * (1. - smoothstep(u_keep - .03, u_keep + .03, i_a.w));
  if (s <= .002) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float c = cos(i_a.z), sn = sin(i_a.z);
  vec3 p = a_pos + a_off * (a_part < .5 ? u_thick : sqrt(u_thick));
  if (a_part > 2.5) {   // 횃불의 불꽃: 기둥마다 다른 박자로 키가 들썩이고 끝이 흔들린다. 불꽃은 스스로 빛나서 조명을 받지 않는다
    float h = a_nrm.x, ph = i_a.w * 61.7, t = u_time;
    float f = 1. + .2 * sin(t * 9.3 + ph) + .12 * sin(t * 15.1 + ph * 1.7) + .06 * sin(t * 23.7 + ph * .6);
    p.z = mix(p.z, p.z + (f - 1.) * .35, h); p.xy *= mix(1.1 - .1 * f, 1., h); p.x += h * h * .05 * sin(t * 6.1 + ph); p.y += h * h * .04 * sin(t * 7.9 + ph * 1.3);
    p.z *= s; p.xy = vec2(p.x * c - p.y * sn, p.x * sn + p.y * c);
    gl_Position = u_matrix * vec4((i_a.xy + p.xy) * u_mu, p.z * u_mu, 1.);
    v_col = mix(u_flame[0], u_flame[1], h) * (u_night > .5 ? 1.25 : 1.); v_a = 1.; return;
  }
  p.z *= s; p.xy = vec2(p.x * c - p.y * sn, p.x * sn + p.y * c);
  vec3 n = vec3(a_nrm.x * c - a_nrm.y * sn, a_nrm.x * sn + a_nrm.y * c, a_nrm.z);
  gl_Position = u_matrix * vec4((i_a.xy + p.xy) * u_mu, p.z * u_mu, 1.);
  bool glass = a_part > .5 && a_part < 1.5;
  v_col = glass && u_night > .5 ? u_glow * 1.1 : (glass ? mix(u_pole, vec3(1.), .5) : u_pole) * lit(n, u_light, u_lit); v_a = 1.;
}`;
var POOL_VS = `#version 300 es
layout(location=0) in vec2 a_q;
layout(location=3) in vec4 i_a;
uniform mat4 u_matrix; uniform float u_mu, u_fade, u_keep, u_arm, u_radius; out vec2 v_q; out float v_s;
void main(){
  float s = u_fade * (1. - smoothstep(u_keep - .03, u_keep + .03, i_a.w)); v_s = s;
  if (s <= .002) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float c = cos(i_a.z), sn = sin(i_a.z);
  vec2 p = vec2(u_arm, 0.) + a_q * u_radius; p = vec2(p.x * c - p.y * sn, p.x * sn + p.y * c);
  gl_Position = u_matrix * vec4((i_a.xy + p) * u_mu, .03 * u_mu, 1.); gl_Position.z -= 2e-5 * gl_Position.w; v_q = a_q;
}`;
var POOL_FS = `#version 300 es
precision highp float; in vec2 v_q; in float v_s; uniform vec3 u_rgb; uniform float u_alpha; out vec4 o;
void main(){ float d2 = dot(v_q, v_q); if (d2 > 1.) discard; float a = u_alpha * v_s * (1. - d2) * (1. - d2); o = vec4(u_rgb * a, a); }`;
var BULB_VS = `#version 300 es
layout(location=3) in vec4 i_a;
uniform mat4 u_matrix; uniform float u_mu, u_fade, u_keep, u_arm, u_h, u_size, u_core; uniform vec3 u_rgb; out vec3 v_rgb; out vec2 v_mix;
void main(){
  float s = u_fade * (1. - smoothstep(u_keep - .03, u_keep + .03, i_a.w));
  if (s <= .002) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
  float c = cos(i_a.z), sn = sin(i_a.z); vec2 p = vec2(u_arm * c, u_arm * sn);
  gl_Position = u_matrix * vec4((i_a.xy + p) * u_mu, (u_h - .2) * u_mu, 1.); gl_Position.z -= 3e-4 * gl_Position.w;
  gl_PointSize = u_size * s; v_rgb = u_rgb; v_mix = vec2(u_core, .9);
}`;
var CROSS_VS = `#version 300 es
layout(location=0) in vec2 a_q;   // along the band (across the road) -1..1, across the band (along the road) -1..1
layout(location=3) in vec4 i_a;   // x, y, yaw (the road's heading — 걷는 축과 직각), walking length
layout(location=4) in float i_depth;   // 폭 m(걷는 축과 직각 — 흰 줄 길이)
uniform mat4 u_matrix; uniform float u_mu, u_fade; out vec2 v_q; out float v_w;
void main(){
  float c = cos(i_a.z), sn = sin(i_a.z);
  vec2 p = vec2(a_q.y * i_depth * .5, a_q.x * i_a.w * .5); p = vec2(p.x * c - p.y * sn, p.x * sn + p.y * c);
  gl_Position = u_matrix * vec4((i_a.xy + p) * u_mu, .02 * u_mu, 1.); gl_Position.z -= 1e-5 * gl_Position.w;
  v_q = a_q; v_w = i_a.w;
}`;
var CROSS_FS = `#version 300 es
precision highp float; in vec2 v_q; in float v_w; uniform vec3 u_rgb; uniform float u_alpha, u_stripe, u_gap; out vec4 o;
void main(){
  float x = (v_q.x * .5 + .5) * v_w, period = u_stripe + u_gap, m = mod(x + period * .5, period);
  float e = fwidth(x) * .7, bar = smoothstep(0., e, m) * (1. - smoothstep(u_stripe - e, u_stripe, m));
  float edge = 1. - smoothstep(.85, 1., abs(v_q.y)); float a = u_alpha * bar * edge; if (a <= .003) discard; o = vec4(u_rgb * a, a);
}`;
var PERSON_VS = `#version 300 es
layout(location=0) in vec4 a_v;   // f (across), z (up), part, t along the limb
layout(location=3) in vec4 i_a;   // x, y, phase, walking (0..1)
layout(location=4) in vec4 i_b;   // facing fx, fy, shirt index, scale
layout(location=5) in vec3 i_c;   // pants index, hair index, 모양 몫(0..1 — 현대: 머리 6가지, 조선: 옷차림 6가지)
uniform mat4 u_matrix; uniform float u_mu, u_time, u_unit, u_era, u_face; uniform vec2 u_right, u_lit; uniform vec3 u_shirt[4], u_pants[4], u_hair[4], u_skin, u_light, u_jshirt[6], u_jlow[6]; uniform float u_jcum[6]; uniform vec4 u_deck, u_deckR;   // 높은 바닥(월대): (원점 x · y, cos, sin) · (가운데 y, 반 폭, 반 깊이, 높이 — 높이 0 이면 없음)
out vec3 v_col; out float v_a;
bool is(float st, float k) { return abs(st - k) < .5; }
void main(){
  // 모양: 현대(u_era 0)는 머리 6가지 고르게, 조선(1)은 옷차림 6가지를 팩의 비율(u_jcum 누적)대로 — 양반 · 평민 · 보부상 · 부인 · 처녀 · 아이
  float r = i_c.z, J = u_era, st = 0.;
  if (J < .5) st = min(5., floor(r * 6.)); else { for (int k = 0; k < 5; k++) if (r >= u_jcum[k]) st = float(k + 1); }
  bool skirt = J > .5 && (is(st, 0.) || is(st, 3.) || is(st, 4.));
  float part = a_v.z, t = a_v.w;
  int k = int(part + .5); bool show = true; float layer = part;
  if (k == 10 || k == 11) show = !skirt;                                                     // 다리: 치마 · 도포면 숨김(발만)
  else if (k == 14 || k == 15) show = J > .5 && (is(st, 1.) || is(st, 2.) || is(st, 5.));    // 대님
  else if (k == 34 || k == 35) show = J > .5 && is(st, 5.);                                  // 색동 소매
  else if (k == 50) show = J < .5 && (is(st, 0.) || is(st, 2.) || is(st, 3.) || is(st, 4.));
  else if (k >= 61 && k <= 65) show = J < .5 && is(st, float(k - 60));   // 61 단발 · 62 긴 머리 · 63 포니테일 · 64 똥머리 · 65 모자
  else if (k == 70 || k == 71) show = J > .5 && st < 2.5;
  else if (k == 72) show = J > .5 && st < 1.5;
  else if (k == 73 || k == 85 || k == 84) show = J > .5 && is(st, 0.);
  else if (k == 75 || k == 76) show = J > .5 && is(st, 2.);
  else if (k == 77) show = J > .5 && st > 2.5;
  else if (k == 78 || k == 79) show = J > .5 && is(st, 3.);
  else if (k == 80 || k == 81) show = J > .5 && is(st, 4.);
  else if (k == 82 || k == 83) show = J > .5 && is(st, 5.);
  else if (k == 89 || k == 86) show = J > .5 && (is(st, 3.) || is(st, 4.));
  else if (k == 87) show = J > .5;
  else if (k >= 41 && k <= 43) show = u_face > .5;   // 얼굴: 사람 키가 화면에서 12 px 넘을 때만
  if (k == 62 || k == 63 || k == 78 || k == 80 || k == 81 || k == 82 || k == 83) layer = 5.; else if (k == 79) layer = 6.;   // 뒤로 늘어진 머리 · 쪽 · 댕기는 머리 · 몸 뒤
  else if (k == 84 || k == 89) layer = 18.; else if (k >= 85 && k <= 87) layer = 25. + float(k - 85);   // 자락은 다리 위 · 몸 아래, 세조대 · 고름 · 동정은 몸 위 · 팔 아래
  float s = i_b.w * (J > .5 && is(st, 5.) ? .72 : 1.);   // 아이는 작게
  if (s <= .002 || !show) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float ph = i_a.z + u_time * 7.5, sw = i_a.w * sin(ph), bob = i_a.w * abs(sin(ph)) * .18;
  float m = dot(vec2(i_b.x, i_b.y), u_right) >= 0. ? 1. : -1.;   // mirrored to the way it walks
  float f = a_v.x, z = a_v.y + bob;
  if (part < 20.) { float d = mod(part, 2.) < .5 ? -1. : 1.; f += d * sw * .35 * (part < 12. || part >= 14. ? t : 1.); }          // legs swing, feet with them (대님은 다리 몫 t 만큼)
  else if (part >= 30. && part < 40.) { float d = mod(part, 2.) < .5 ? -1. : 1.; f -= d * sw * .4 * (part < 32. || part >= 34. ? t : 1.); }   // arms the other way (색동 띠도 팔 몫 t 만큼)
  f *= m;
  float u = u_unit * s;
  vec2 dd = i_a.xy - u_deck.xy, md = vec2(u_deck.z * dd.x - u_deck.w * dd.y, -u_deck.w * dd.x - u_deck.z * dd.y);
  float lift = u_deckR.w * (1. - smoothstep(-1.2, 0., max(abs(md.x) - u_deckR.y, abs(md.y - u_deckR.x) - u_deckR.z)));   // 월대 가장자리 1.2 m 비탈로 올라선다
  vec3 p = vec3(i_a.xy + u_right * f * u, z * u + lift);
  gl_Position = u_matrix * vec4(p.xy * u_mu, p.z * u_mu, 1.);
  gl_Position.z -= layer * 3e-6 * gl_Position.w;   // 한 평면에 겹친 조각(머리 위 머리카락 · 몸 위 팔): 층 번호가 클수록 조금 앞으로 — 같은 깊이라 머리카락이 깜빡였다(2026-10-11 행님)
  int si = int(i_b.z + .5), pi = int(i_c.x + .5), hi = int(i_c.y + .5), sj = int(st + .5);
  vec3 shirt = J > .5 ? u_jshirt[sj] : u_shirt[si], low = J > .5 ? u_jlow[sj] : u_pants[pi], hair = u_hair[hi];
  vec3 shoe = J > .5 ? (is(st, 3.) || is(st, 4.) ? vec3(.93, .92, .89) : vec3(.29, .23, .17)) : low * .45;
  vec3 c = part < 12. ? low : part < 14. ? shoe : part < 20. ? low * .5 : part < 32. ? shirt : part < 34. ? u_skin : part < 36. ? (t < .45 ? vec3(.85, .26, .23) : t < .6 ? vec3(.91, .72, .24) : t < .75 ? vec3(.24, .56, .37) : vec3(.23, .39, .66)) : part < 50. ? u_skin : hair;
  if (k == 65) c = u_shirt[(si + 2) % 4];                          // 야구 모자
  else if (k == 71) c = vec3(.08);                                 // 망건
  else if (k == 73) c = vec3(.09, .09, .1);                        // 흑립 갓
  else if (k == 75) c = vec3(.75, .63, .42);                       // 패랭이
  else if (k == 76) c = vec3(.95, .94, .9);                        // 목화송이
  else if (k == 79) c = vec3(.79, .64, .23);                       // 비녀
  else if (k == 81 || k == 83) c = vec3(.78, .2, .18);             // 댕기
  else if (k == 84) c = shirt * .96;                               // 도포 자락
  else if (k == 89) c = low;                                       // 치마
  else if (k == 85) c = vec3(.55, .18, .16);                       // 세조대
  else if (k == 86) c = vec3(.7, .23, .23);                        // 고름
  else if (k == 87) c = vec3(.95, .93, .89);                       // 동정
  else if (k == 41) c = vec3(.16, .13, .12);                       // 눈
  else if (k == 42) c = u_skin * .8;                               // 코
  else if (k == 43) c = vec3(.43, .29, .25);                       // 입
  v_col = c * (u_lit.x + u_lit.y * .8); v_a = 1.;
}`;
var gridKey = (cx, cy) => cx * 1048576 + cy;
var CityLife = class {
	constructor({ pack = SEOUL_CITY_STYLE, exits = () => [], deck = () => null } = {}) {
		this.fresh = /* @__PURE__ */ new Map();
		this.pack = pack;
		this.exits = exits;
		this.deck = deck;
		this.cells = /* @__PURE__ */ new Map();
		this.spotMemo = /* @__PURE__ */ new Map();
		this.spotAtMemo = /* @__PURE__ */ new Map();
		this.spotGen = 0;
		this.keepOut = null;
		this.graph = new RoadGraph();
		this.stats = {};
		this._anim = false;
		this._animS = false;
		this._animM = false;
		this.lastQuery = 0;
		this.building = null;
		this.M = /* @__PURE__ */ new Float32Array(16);
		this.people = {
			list: [],
			poses: /* @__PURE__ */ new Float32Array(5600),
			count: 0,
			max: 400,
			seq: 0,
			simT: 0
		};
	}
	init(gl, maplibregl, map) {
		if (this.gl || this.broken) return;
		this.map = map;
		try {
			this._init(gl);
			this.gl = gl;
		} catch (e) {
			this.broken = true;
			console.error("city-life: off —", e);
		}
	}
	lampVA(gl, mesh) {
		const va = gl.createVertexArray();
		gl.bindVertexArray(va);
		gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b);
		for (const [loc, k, off] of [
			[
				0,
				3,
				0
			],
			[
				1,
				3,
				12
			],
			[
				2,
				3,
				24
			],
			[
				6,
				1,
				36
			]
		]) {
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribPointer(loc, k, gl.FLOAT, false, 40, off);
		}
		return va;
	}
	lampFor(gl, LM) {
		let e = this.lamps.get(LM);
		if (!e) {
			const m = lampMesh(LM), b = gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, b);
			gl.bufferData(gl.ARRAY_BUFFER, m, gl.STATIC_DRAW);
			const mesh = {
				b,
				n: m.length / 10
			};
			e = {
				va: this.lampVA(gl, mesh),
				mesh
			};
			this.lamps.set(LM, e);
		}
		return e;
	}
	useInk(gl, on) {
		if (!!this.inkOn === on) return;
		if (on) {
			this.progsPlain = [
				this.pL,
				this.uL,
				this.pH,
				this.uH
			];
			if (!this.progsInk) {
				const again = (vs, from) => {
					const prog = compileProgram(gl, inkedVS(vs), FLAT_FS);
					return [prog, Object.fromEntries(Object.keys(from).map((name) => [name, gl.getUniformLocation(prog, name)]))];
				};
				const lamp = again(LAMP_VS, this.uL), person = again(PERSON_VS, this.uH);
				this.progsInk = [...lamp, ...person];
				this.inkSkin = [gl.getUniformLocation(lamp[0], "u_skInk"), gl.getUniformLocation(person[0], "u_skInk")];
			}
		}
		[this.pL, this.uL, this.pH, this.uH] = on ? this.progsInk : this.progsPlain;
		this.inkOn = on;
	}
	paintLater(gl) {
		const paint = this.treesLater;
		if (!paint || this.broken) return;
		this.treesLater = void 0;
		gl.bindVertexArray(null);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(gl.LEQUAL);
		gl.disable(gl.CULL_FACE);
		try {
			paint();
		} catch (e) {
			console.error("city-life: 나무 —", e);
		}
		gl.bindVertexArray(null);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		gl.depthMask(true);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
	}
	paintTrees(gl, view, groups, depth = false) {
		const brush = this.sketchTrees ||= new SketchTrees(gl, compileProgram);
		brush.begin(gl, view);
		let last = NaN;
		const pass = () => {
			for (const [at, [list, keep]] of groups.entries()) for (const [cell, bin, first, count] of list) {
				const own = this.fresh.get(cell)?.[at] ?? keep;
				if (own !== last) brush.keep(gl, last = own);
				gl.bindBuffer(gl.ARRAY_BUFFER, bin.b);
				for (const [loc, size, off] of [
					[
						3,
						4,
						0
					],
					[
						4,
						4,
						16
					],
					[
						5,
						1,
						32
					]
				]) {
					gl.enableVertexAttribArray(loc);
					gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 36, first * 36 + off);
					gl.vertexAttribDivisor(loc, 1);
				}
				gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
			}
		};
		pass();
		if (depth) {
			brush.depthOnly(gl);
			pass();
		}
		brush.end(gl);
	}
	_init(gl) {
		const U = (p, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
		this.pT = compileProgram(gl, TREE_VS, FLAT_FS);
		this.uT = U(this.pT, [
			"u_matrix",
			"u_mu",
			"u_keep",
			"u_trunkR",
			"u_shadow",
			"u_form",
			"u_fade",
			"u_lit",
			"u_pal",
			"u_trunk",
			"u_light",
			"u_shade",
			"u_alpha"
		]);
		this.pL = compileProgram(gl, LAMP_VS, FLAT_FS);
		this.uL = U(this.pL, [
			"u_matrix",
			"u_mu",
			"u_fade",
			"u_keep",
			"u_night",
			"u_thick",
			"u_time",
			"u_lit",
			"u_pole",
			"u_glow",
			"u_light",
			"u_flame",
			"u_alpha"
		]);
		this.pP = compileProgram(gl, POOL_VS, POOL_FS);
		this.uP = U(this.pP, [
			"u_matrix",
			"u_mu",
			"u_fade",
			"u_keep",
			"u_arm",
			"u_radius",
			"u_rgb",
			"u_alpha"
		]);
		this.pB = compileProgram(gl, BULB_VS, BULB_FS);
		this.uB = U(this.pB, [
			"u_matrix",
			"u_mu",
			"u_fade",
			"u_keep",
			"u_arm",
			"u_h",
			"u_size",
			"u_core",
			"u_rgb",
			"u_wt"
		]);
		this.pX = compileProgram(gl, CROSS_VS, CROSS_FS);
		this.uX = U(this.pX, [
			"u_matrix",
			"u_mu",
			"u_fade",
			"u_rgb",
			"u_alpha",
			"u_stripe",
			"u_gap"
		]);
		this.pH = compileProgram(gl, PERSON_VS, FLAT_FS);
		this.uH = U(this.pH, [
			"u_matrix",
			"u_mu",
			"u_time",
			"u_unit",
			"u_right",
			"u_lit",
			"u_shirt",
			"u_pants",
			"u_hair",
			"u_skin",
			"u_light",
			"u_alpha",
			"u_era",
			"u_face",
			"u_jshirt",
			"u_jlow",
			"u_jcum",
			"u_deck",
			"u_deckR"
		]);
		const vbo = (data) => {
			const b = gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, b);
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
			return b;
		};
		this.meshT = [0, 1].map((lod) => {
			const m = treeMesh(lod);
			return {
				b: vbo(m),
				n: m.length / 7
			};
		});
		{
			const m = lampMesh(this.pack.props.lamps);
			this.meshL = {
				b: vbo(m),
				n: m.length / 10
			};
		}
		{
			const m = personMesh();
			this.meshH = {
				b: vbo(m),
				n: m.length / 4
			};
		}
		this.quad = vbo(new Float32Array([
			-1,
			-1,
			1,
			-1,
			1,
			1,
			-1,
			-1,
			1,
			1,
			-1,
			1
		]));
		this.vehicles = new VehicleRenderer(this.pack);
		this.vehicles.init(gl);
		this.traffic = new TrafficSim(this.graph, { pack: this.pack });
		this.treeInst = [gl.createBuffer(), gl.createBuffer()];
		this.treePing = 0;
		this.treePick = /* @__PURE__ */ new Float32Array(0);
		this.peopleInst = [gl.createBuffer(), gl.createBuffer()];
		this.ping = 0;
		this.vaH = gl.createVertexArray();
		gl.bindVertexArray(this.vaH);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.meshH.b);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
		this.vaQ = gl.createVertexArray();
		gl.bindVertexArray(this.vaQ);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
		this.vaL = this.lampVA(gl, this.meshL);
		this.lamps = /* @__PURE__ */ new Map([[this.pack.props.lamps, {
			va: this.vaL,
			mesh: this.meshL
		}]]);
		this.vaT = this.meshT.map((m) => {
			const va = gl.createVertexArray();
			gl.bindVertexArray(va);
			gl.bindBuffer(gl.ARRAY_BUFFER, m.b);
			this.meshPtr(gl);
			return va;
		});
		this.vaP = gl.createVertexArray();
		gl.bindVertexArray(this.vaP);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		gl.bindVertexArray(null);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
	}
	meshPtr(gl) {
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
		gl.enableVertexAttribArray(1);
		gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
		gl.enableVertexAttribArray(2);
		gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
	}
	cellBox(x, y, z = CELL_Z) {
		const n = 2 ** z;
		return [
			(x / n - O.x) / MU,
			(y / n - O.y) / MU,
			((x + 1) / n - O.x) / MU,
			((y + 1) / n - O.y) / MU
		];
	}
	needed(box) {
		const n = 2 ** CELL_Z, tx = (v) => Math.floor((v * MU + O.x) * n), ty = (v) => Math.floor((v * MU + O.y) * n), out = [];
		for (let x = tx(box[0]); x <= tx(box[2]); x++) for (let y = ty(box[1]); y <= ty(box[3]); y++) out.push([
			`${CELL_Z}/${x}/${y}`,
			x,
			y
		]);
		return out;
	}
	sourcesReady() {
		try {
			return [
				"ofm",
				"bld",
				"roads"
			].every((id) => this.map.isSourceLoaded?.(id) !== false);
		} catch {
			return false;
		}
	}
	gather(keys = /* @__PURE__ */ new Set()) {
		const map = this.map, by = /* @__PURE__ */ new Map(), key = (f) => {
			const t = f.tile;
			return t ? `${t.z}/${t.x}/${t.y}` : "";
		};
		if (!this.sourcesReady()) return by;
		const ask = (source, sourceLayer) => queryTiles(map, source, sourceLayer, keys) ?? map.querySourceFeatures(source, { sourceLayer });
		for (const layer of [
			"transportation",
			"building",
			"water",
			"landcover",
			"landuse",
			"poi"
		]) {
			let fs = [];
			try {
				fs = ask(layer === "building" ? "bld" : "ofm", layer);
			} catch {}
			for (const f of fs) {
				const k = key(f);
				if (!k) continue;
				let g = by.get(k);
				if (!g) by.set(k, g = {
					transportation: [],
					building: [],
					water: [],
					landcover: [],
					landuse: [],
					poi: []
				});
				g[layer].push(f);
			}
		}
		{
			let fs = [];
			try {
				fs = ask("roads", "road");
			} catch {}
			for (const f of fs) {
				const g = by.get(key(f));
				if (g) (g.road || (g.road = [])).push(f);
			}
		}
		return by;
	}
	*build(cell, F) {
		const pack = this.pack, P = pack.props, R = pack.roads, box = cell.box, [bx0, by0, bx1, by1] = box, t0 = performance.now();
		const spec = (c) => R.classes[R.aliases?.[c] ?? c] || R.classes.service, mark = (n) => {
			const t = performance.now(), cpu = (cell.cur || 0) + (t - (cell.s0 || t));
			(cell.phases || (cell.phases = [])).push([n, Math.round(cpu)]);
			cell.cur = -(t - (cell.s0 || t));
		};
		const lanesPerDir = (w) => Math.max(1, Math.round(w / 3.5 / 2)), onewayLanes = (w) => w < 7 ? 1 : Math.max(2, 2 * Math.round(w / 6.6));
		const lines = [], rails = [], paths = [];
		for (const f of F.transportation) {
			const p = f.properties, cls = p.class, g = f.geometry;
			if (g.type !== "LineString" && g.type !== "MultiLineString") continue;
			const parts = g.type === "LineString" ? [g.coordinates] : g.coordinates, level = p.brunnel === "tunnel" ? -1 : p.brunnel === "bridge" ? 1 : 0;
			if (ROAD.has(cls)) {
				if (level < 0) continue;
				const S = spec(cls), oneway = p.oneway === 1 ? 1 : p.oneway === -1 ? -1 : 0, ramp = p.ramp === 1, W = S.widthM * (oneway ? .72 : 1) * (ramp ? .55 : 1);
				for (const cs of parts) lines.push({
					pts: cs.map((c) => toM(c[0], c[1])),
					cls,
					oneway,
					level,
					ramp,
					width: W,
					lanes: oneway ? onewayLanes(W) : lanesPerDir(W),
					sidewalk: ramp ? 0 : S.sidewalkM,
					speed: 8
				});
			} else if ((cls === "rail" || cls === "transit") && level === 0) for (const cs of parts) rails.push(cs.map((c) => toM(c[0], c[1])));
			else if ((cls === "path" || cls === "track") && p.subclass !== "steps" && level >= 0) for (const cs of parts) paths.push({
				pts: cs.map((c) => toM(c[0], c[1])),
				sub: p.subclass || cls
			});
		}
		if (F.road?.length) {
			const polys = [];
			for (const f of F.road) {
				const g = f.geometry, w = Number(f.properties.w);
				if (g.type === "Polygon") polys.push({
					rings: g.coordinates.map((r) => r.map((c) => toM(c[0], c[1]))),
					w
				});
				else if (g.type === "MultiPolygon") for (const pg of g.coordinates) polys.push({
					rings: pg.map((r) => r.map((c) => toM(c[0], c[1]))),
					w
				});
			}
			const flat = lines.filter((l) => !l.ramp), got = measureLines(roadAreaIndex(polys), flat);
			flat.forEach((l, i) => {
				const m = got[i];
				if (!m) return;
				l.width = m.width;
				l.lanes = l.oneway ? onewayLanes(m.width) : lanesPerDir(m.width);
				l.sidewalk = m.sidewalk;
				l.shift = m.off;
				l.kerbSide = m.outer;
			});
		}
		mark("parse-roads");
		yield;
		const edges = (yield* this.graph.addCellGen(cell.key, lines, box)).edges;
		cell.inGraph = true;
		yield;
		const SG = /* @__PURE__ */ new Map(), SC = 20, sk = (x, y) => gridKey(Math.floor(x / SC), Math.floor(y / SC));
		for (const e of edges) for (let i = 0; i + 1 < e.xs.length; i++) {
			const x0 = Math.min(e.xs[i], e.xs[i + 1]), x1 = Math.max(e.xs[i], e.xs[i + 1]), y0 = Math.min(e.ys[i], e.ys[i + 1]), y1 = Math.max(e.ys[i], e.ys[i + 1]);
			for (let cx = Math.floor(x0 / SC); cx <= Math.floor(x1 / SC); cx++) for (let cy = Math.floor(y0 / SC); cy <= Math.floor(y1 / SC); cy++) {
				const k = gridKey(cx, cy);
				let a = SG.get(k);
				if (!a) SG.set(k, a = []);
				a.push([e, i]);
			}
		}
		yield;
		const segDist = (x, y, e, i) => {
			const ax = e.xs[i], ay = e.ys[i], dx = e.xs[i + 1] - ax, dy = e.ys[i + 1] - ay, l2 = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
			return Math.hypot(ax + dx * u - x, ay + dy * u - y);
		};
		const roadClear = (x, y, self, margin) => {
			const cx = Math.floor(x / SC), cy = Math.floor(y / SC);
			for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const [e, i] of SG.get(gridKey(cx + dx, cy + dy)) || []) {
				if (e === self) continue;
				if (segDist(x, y, e, i) < e.width / 2 + Math.abs(e.shift || 0) + margin) return false;
			}
			return true;
		};
		const railGrid = /* @__PURE__ */ new Map();
		for (const pts of rails) for (let i = 0; i + 1 < pts.length; i++) {
			const k = sk((pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
			let a = railGrid.get(k);
			if (!a) railGrid.set(k, a = []);
			a.push([pts[i], pts[i + 1]]);
		}
		const railClear = (x, y, m) => {
			const cx = Math.floor(x / SC), cy = Math.floor(y / SC);
			for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (const [A, B] of railGrid.get(gridKey(cx + dx, cy + dy)) || []) {
				const ex = B[0] - A[0], ey = B[1] - A[1], l2 = ex * ex + ey * ey || 1, u = Math.max(0, Math.min(1, ((x - A[0]) * ex + (y - A[1]) * ey) / l2));
				if (Math.hypot(A[0] + ex * u - x, A[1] + ey * u - y) < m) return false;
			}
			return true;
		};
		const pathGrid = /* @__PURE__ */ new Map();
		for (const pth of paths) for (let i = 0; i + 1 < pth.pts.length; i++) {
			const A = pth.pts[i], B = pth.pts[i + 1];
			const k = sk((A[0] + B[0]) / 2, (A[1] + B[1]) / 2);
			let a = pathGrid.get(k);
			if (!a) pathGrid.set(k, a = []);
			a.push([A, B]);
		}
		const pathClear = (x, y, m) => {
			const cx = Math.floor(x / SC), cy = Math.floor(y / SC);
			for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const [A, B] of pathGrid.get(gridKey(cx + dx, cy + dy)) || []) {
				const ex = B[0] - A[0], ey = B[1] - A[1], l2 = ex * ex + ey * ey || 1, u = Math.max(0, Math.min(1, ((x - A[0]) * ex + (y - A[1]) * ey) / l2));
				if (Math.hypot(A[0] + ex * u - x, A[1] + ey * u - y) < m) return false;
			}
			return true;
		};
		mark("graph+grids");
		yield;
		const polys = [], BG = /* @__PURE__ */ new Map(), BC = 30;
		const ringsOf = (g) => g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
		let nb = 0;
		for (const f of F.building) {
			if (++nb % 12 === 0) yield;
			for (const poly of ringsOf(f.geometry)) {
				const rings = poly.map((r) => r.map((c) => toM(c[0], c[1])));
				let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
				for (const p of rings[0]) {
					x0 = Math.min(x0, p[0]);
					y0 = Math.min(y0, p[1]);
					x1 = Math.max(x1, p[0]);
					y1 = Math.max(y1, p[1]);
				}
				if (x1 < bx0 - 5 || x0 > bx1 + 5 || y1 < by0 - 5 || y0 > by1 + 5) continue;
				const id = polys.length;
				polys.push({
					rings,
					box: [
						x0,
						y0,
						x1,
						y1
					]
				});
				for (let cx = Math.floor((x0 - 2) / BC); cx <= Math.floor((x1 + 2) / BC); cx++) for (let cy = Math.floor((y0 - 2) / BC); cy <= Math.floor((y1 + 2) / BC); cy++) {
					const k = gridKey(cx, cy);
					let a = BG.get(k);
					if (!a) BG.set(k, a = []);
					a.push(id);
				}
			}
		}
		const pip = (x, y, rings) => {
			let inside = false;
			for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
				const yi = r[i][1], yj = r[j][1];
				if (yi > y !== yj > y && x < (r[j][0] - r[i][0]) * (y - yi) / (yj - yi) + r[i][0]) inside = !inside;
			}
			return inside;
		};
		const edgeNear = (x, y, rings, m) => {
			for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
				const ax = r[j][0], ay = r[j][1], dx = r[i][0] - ax, dy = r[i][1] - ay, l2 = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
				if (Math.hypot(ax + dx * u - x, ay + dy * u - y) < m) return true;
			}
			return false;
		};
		const inGrid = (a, x, y, m) => {
			if (a) for (const id of a) {
				const P = polys[id], b = P.box;
				if (x < b[0] - m || x > b[2] + m || y < b[1] - m || y > b[3] + m) continue;
				if (pip(x, y, P.rings) || m > 0 && edgeNear(x, y, P.rings, m)) return true;
			}
			return false;
		};
		const inBuilding = (x, y, m) => {
			if (m <= 2) return inGrid(BG.get(gridKey(Math.floor(x / BC), Math.floor(y / BC))), x, y, m);
			for (let cx = Math.floor((x - m) / BC); cx <= Math.floor((x + m) / BC); cx++) for (let cy = Math.floor((y - m) / BC); cy <= Math.floor((y + m) / BC); cy++) if (inGrid(BG.get(gridKey(cx, cy)), x, y, m)) return true;
			return false;
		};
		cell.inBuilding = inBuilding;
		const exitSpots = /* @__PURE__ */ new Map(), exitPts = [];
		for (const [lon, lat] of this.exits() || []) {
			const [x, y] = toM(lon, lat);
			if (x < bx0 || x >= bx1 || y < by0 || y >= by1) continue;
			const deck = this.deck(x, y, EXIT_CLEAR.maxMoveM + EXIT_CLEAR.wallM), q = clearSpot(x, y, deck ? (px, py, m) => inBuilding(px, py, m) || deck(px, py, m) : inBuilding);
			exitSpots.set(lon + "," + lat, q);
			exitPts.push(q);
		}
		cell.exitSpots = exitSpots;
		const exitClear = (x, y) => {
			for (const [ex, ey] of exitPts) if (Math.abs(ex - x) < EXIT_CLEAR.treeM && Math.abs(ey - y) < EXIT_CLEAR.treeM && Math.hypot(ex - x, ey - y) < EXIT_CLEAR.treeM) return false;
			return true;
		};
		mark("buildings");
		yield;
		const NW = Math.ceil((bx1 - bx0) / RASTER) + 1, NH = Math.ceil((by1 - by0) / RASTER) + 1, mask = new Uint8Array(NW * NH);
		const rasterize = (rings, bit) => {
			const rows = /* @__PURE__ */ new Map();
			for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
				const ax = (r[i][0] - bx0) / RASTER, ay = (r[i][1] - by0) / RASTER, bx = (r[j][0] - bx0) / RASTER, by = (r[j][1] - by0) / RASTER;
				if (ay === by) continue;
				const ylo = Math.max(0, Math.ceil(Math.min(ay, by) - .5)), yhi = Math.min(NH - 1, Math.floor(Math.max(ay, by) - .5));
				for (let y = ylo; y <= yhi; y++) {
					const yc = y + .5;
					if (ay > yc === by > yc) continue;
					const x = ax + (bx - ax) * (yc - ay) / (by - ay);
					let a = rows.get(y);
					if (!a) rows.set(y, a = []);
					a.push(x);
				}
			}
			for (const [y, xs] of rows) {
				xs.sort((a, b) => a - b);
				for (let k = 0; k + 1 < xs.length; k += 2) {
					const x0 = Math.max(0, Math.ceil(xs[k] - .5)), x1 = Math.min(NW - 1, Math.floor(xs[k + 1] - .5));
					for (let x = x0; x <= x1; x++) mask[y * NW + x] |= bit;
				}
			}
		};
		const maskAt = (x, y) => {
			const ix = Math.floor((x - bx0) / RASTER), iy = Math.floor((y - by0) / RASTER);
			return ix < 0 || iy < 0 || ix >= NW || iy >= NH ? 0 : mask[iy * NW + ix];
		};
		for (const f of F.water) {
			for (const poly of ringsOf(f.geometry)) rasterize(poly.map((r) => r.map((c) => toM(c[0], c[1]))), 1);
			yield;
		}
		mark("water");
		yield;
		const PARKISH = /* @__PURE__ */ new Set([
			"park",
			"garden",
			"recreation_ground",
			"village_green",
			"golf_course",
			"cemetery",
			"zoo",
			"theme_park"
		]);
		for (const f of F.landcover) {
			const p = f.properties;
			if (p.class !== "wood" && p.class !== "grass") continue;
			const bit = p.class === "wood" ? 2 : PARKISH.has(p.subclass) ? 4 : 8;
			for (const poly of ringsOf(f.geometry)) rasterize(poly.map((r) => r.map((c) => toM(c[0], c[1]))), bit);
			if (++nb % 6 === 0) yield;
		}
		mark("landcover");
		yield;
		const ZC = 10, ZW = Math.ceil((bx1 - bx0) / ZC) + 1, ZH = Math.ceil((by1 - by0) / ZC) + 1, zone = new Uint8Array(ZW * ZH);
		const ZONE = {
			residential: 1,
			commercial: 2,
			retail: 3,
			industrial: 4,
			railway: 4,
			school: 5,
			university: 5,
			college: 5,
			hospital: 5,
			civic: 5,
			public: 5,
			cemetery: 6
		}, lus = [];
		for (const f of F.landuse) {
			const z = ZONE[f.properties.class];
			if (!z) continue;
			for (const poly of ringsOf(f.geometry)) {
				const rings = poly.map((r) => r.map((c) => toM(c[0], c[1])));
				let A = 0;
				const r = rings[0];
				for (let i = 0, j = r.length - 1; i < r.length; j = i++) A += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
				lus.push({
					rings,
					z,
					A: Math.abs(A)
				});
			}
		}
		lus.sort((a, b) => b.A - a.A);
		for (const L of lus) {
			if (++nb % 8 === 0) yield;
			const rows = /* @__PURE__ */ new Map();
			for (const r of L.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
				const ax = (r[i][0] - bx0) / ZC, ay = (r[i][1] - by0) / ZC, bx = (r[j][0] - bx0) / ZC, by = (r[j][1] - by0) / ZC;
				if (ay === by) continue;
				for (let y = Math.max(0, Math.ceil(Math.min(ay, by) - .5)); y <= Math.min(ZH - 1, Math.floor(Math.max(ay, by) - .5)); y++) {
					const yc = y + .5;
					if (ay > yc === by > yc) continue;
					const x = ax + (bx - ax) * (yc - ay) / (by - ay);
					let a = rows.get(y);
					if (!a) rows.set(y, a = []);
					a.push(x);
				}
			}
			for (const [y, xs] of rows) {
				xs.sort((a, b) => a - b);
				for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - .5)); x <= Math.min(ZW - 1, Math.floor(xs[k + 1] - .5)); x++) zone[y * ZW + x] = L.z;
			}
		}
		const zoneAt = (x, y) => {
			if (maskAt(x, y) & 14) return 7;
			const ix = Math.floor((x - bx0) / ZC), iy = Math.floor((y - by0) / ZC);
			return ix < 0 || iy < 0 || ix >= ZW || iy >= ZH ? 0 : zone[iy * ZW + ix];
		};
		const PG = /* @__PURE__ */ new Map(), PC = 50, hot = [];
		for (const f of F.poi) {
			if (++nb % 1500 === 0) yield;
			const g = f.geometry;
			if (g.type !== "Point") continue;
			const [x, y] = toM(g.coordinates[0], g.coordinates[1]), k = Math.floor(x / PC) + "," + Math.floor(y / PC);
			PG.set(k, (PG.get(k) || 0) + 1);
			const c = f.properties.class;
			if (c === "railway" || c === "bus" && f.properties.subclass === "bus_station") hot.push([x, y]);
		}
		const liveliness = (x, y) => {
			let n = 0;
			const cx = Math.floor(x / PC), cy = Math.floor(y / PC);
			for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) n += PG.get(cx + dx + "," + (cy + dy)) || 0;
			let h = 1;
			for (const [hx, hy] of hot) if (Math.hypot(hx - x, hy - y) < 160) {
				h = 2.5;
				break;
			}
			return h * (1 + Math.min(2, n / 12));
		};
		mark("zones+poi");
		yield;
		const T = P.trees, trees = [], lamps = [], walks = [];
		const hsh = (x, y, c) => hashi(Math.round(x * 2), Math.round(y * 2), c);
		const treeAt = (x, y, kind, hMin, hMax, cMin, cMax) => {
			const r = hsh(x, y, 1), up = hsh(x, y, 2) < T.shapeWeights.upright ? 1 : 0;
			trees.push(x, y, hMin + (hMax - hMin) * r, cMin + (cMax - cMin) * hsh(x, y, 3), up, PICK(T.weights, hsh(x, y, 4)), hsh(x, y, 5), hsh(x, y, 6) * 6.283, kind);
		};
		const keepOut = this.keepOut, okTree = (x, y, self, margin, rail = 4) => !keepOut?.(x, y) && x >= bx0 && x < bx1 && y >= by0 && y < by1 && !(maskAt(x, y) & 1) && !inBuilding(x, y, 1.2) && roadClear(x, y, self, margin) && railClear(x, y, rail) && exitClear(x, y);
		let n = 0;
		for (const e of edges) {
			if (e.level !== 0) continue;
			const sp = T.streetSpacingM[e.cls];
			if (!sp || e.ramp) continue;
			const off = e.width / 2 + e.sidewalk * .55;
			if (!e.sidewalk) continue;
			for (const side of kerbSides(e)) for (let s = sp * (.4 + .3 * hashi(e.id, side, 11)); s < e.len - 6; s += sp) {
				if (s < 6) continue;
				const p = this.graph.poseAt(e, s, side * off + (e.shift || 0), 1);
				if (okTree(p.x, p.y, e, 1)) treeAt(p.x, p.y, 0, T.streetHeightM[0], T.streetHeightM[1], T.streetCrownDiameterM[0], T.streetCrownDiameterM[1]);
			}
			if (++n % 60 === 0) yield;
		}
		mark("street-trees");
		yield;
		for (const [bit, area] of [
			[2, T.parkAreaPerTreeM2 * .7],
			[4, T.parkAreaPerTreeM2],
			[8, T.parkAreaPerTreeM2 * 3.2]
		]) {
			const sp = Math.sqrt(area), minSp = T.parkMinSpacingM, j = Math.max(0, Math.min(.45, (sp - minSp) / (2 * sp)));
			for (let gx = Math.floor(bx0 / sp); gx <= Math.floor(bx1 / sp); gx++) for (let gy = Math.floor(by0 / sp); gy <= Math.floor(by1 / sp); gy++) {
				if ((++n & 31) === 0 && performance.now() - (cell.s0 || 0) > 4) yield;
				const x = (gx + .5 + (hashi(gx, gy, 21) - .5) * 2 * j) * sp, y = (gy + .5 + (hashi(gx, gy, 22) - .5) * 2 * j) * sp;
				if (!(maskAt(x, y) & bit) || !okTree(x, y, null, 2.5, 5) || !pathClear(x, y, 1.6)) continue;
				treeAt(x, y, 1, T.parkHeightM[0], T.parkHeightM[1], T.parkCrownDiameterM[0], T.parkCrownDiameterM[1]);
			}
		}
		mark("park-trees");
		yield;
		const LM = P.lamps;
		for (const e of edges) {
			const minor = e.cls === "minor" && LM.minorSpacingM > 0;
			if (e.level !== 0 || e.ramp || !(SIDEWALK_TREES.has(e.cls) || minor)) continue;
			const off = e.width / 2 + .45, sides = e.kerbSide ? [e.kerbSide] : e.cls === "primary" ? [1, -1] : [1], step = minor ? LM.minorSpacingM : LM.spacingM;
			for (const side of sides) for (let s = (side > 0 ? step / 2 : step / 2 + LM.primaryStaggerM) % step; s < e.len; s += step) {
				if (s < LM.intersectionClearanceM || e.len - s < LM.intersectionClearanceM) continue;
				const p = this.graph.poseAt(e, s, side * off + (e.shift || 0), 1);
				if (p.x < bx0 || p.x >= bx1 || p.y < by0 || p.y >= by1 || maskAt(p.x, p.y) & 1 || inBuilding(p.x, p.y, .5) || !roadClear(p.x, p.y, e, .3)) continue;
				lamps.push(p.x, p.y, Math.atan2(-side * p.fx, side * p.fy), hashi(Math.round(p.x), Math.round(p.y), 31));
			}
		}
		mark("lamps");
		yield;
		for (const e of edges) {
			if (e.level !== 0 || e.cls === "motorway" || e.cls === "trunk" || e.ramp) continue;
			const p = this.graph.poseAt(e, e.len / 2, 0, 1), z = zoneAt(p.x, p.y), live = liveliness(p.x, p.y);
			for (const side of e.sidewalk ? kerbSides(e) : [1]) walks.push({
				e,
				side,
				off: e.sidewalk ? e.width / 2 + e.sidewalk * .5 + side * (e.shift || 0) : 0,
				zone: z,
				live,
				len: e.len,
				path: false
			});
		}
		for (const pth of paths) {
			if (pth.pts.length < 2) continue;
			const xs = new Float64Array(pth.pts.length), ys = new Float64Array(pth.pts.length), cum = new Float64Array(pth.pts.length);
			const bb = [
				Infinity,
				Infinity,
				-Infinity,
				-Infinity
			];
			for (let i = 0; i < pth.pts.length; i++) {
				xs[i] = pth.pts[i][0];
				ys[i] = pth.pts[i][1];
				if (i) cum[i] = cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
				if (xs[i] < bb[0]) bb[0] = xs[i];
				if (xs[i] > bb[2]) bb[2] = xs[i];
				if (ys[i] < bb[1]) bb[1] = ys[i];
				if (ys[i] > bb[3]) bb[3] = ys[i];
			}
			const len = cum[cum.length - 1];
			if (len < 10) continue;
			const mx = xs[xs.length >> 1], my = ys[ys.length >> 1];
			if (mx < bx0 || mx >= bx1 || my < by0 || my >= by1) continue;
			walks.push({
				e: {
					xs,
					ys,
					cum,
					len,
					a: null,
					b: null,
					width: 0,
					box: bb
				},
				side: 0,
				off: 0,
				zone: 7,
				live: liveliness(mx, my),
				len,
				path: true
			});
		}
		mark("walks");
		yield;
		const gl = this.gl, binned = (arr, stride) => this.binned(cell, arr, stride);
		const street = [], park = [];
		for (let i = 0; i < trees.length; i += 9) (trees[i + 8] < .5 ? street : park).push(...trees.slice(i, i + 9));
		cell.trees = binned(street, 9);
		cell.ptrees = binned(park, 9);
		cell.lamps = binned(lamps, 4);
		cell.walks = walks;
		cell.hot = hot;
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		cell.ms = performance.now() - t0;
		cell.counts = {
			trees: trees.length / 9,
			street: street.length / 9,
			lamps: lamps.length / 4,
			edges: edges.length,
			walks: walks.length
		};
		mark("gpu");
		cell.state = "ready";
		cell.readyAt = performance.now();
		this.spotsChanged();
	}
	binned(cell, arr, stride) {
		const gl = this.gl, SUB = 8, [bx0, by0, bx1, by1] = cell.box, sx = (bx1 - bx0) / SUB, sy = (by1 - by0) / SUB;
		cell.sub = {
			SUB,
			sx,
			sy
		};
		const n = arr.length / stride, idx = new Array(n);
		for (let i = 0; i < n; i++) idx[i] = i;
		const sub = (i) => Math.min(7, Math.max(0, Math.floor((arr[i * stride + 1] - by0) / sy))) * SUB + Math.min(7, Math.max(0, Math.floor((arr[i * stride] - bx0) / sx)));
		idx.sort((a, b) => sub(a) - sub(b));
		const data = new Float32Array(n * stride), start = (/* @__PURE__ */ new Int32Array(65)).fill(-1);
		for (let k = 0; k < n; k++) {
			const i = idx[k];
			for (let j = 0; j < stride; j++) data[k * stride + j] = arr[i * stride + j];
			const s = sub(i);
			if (start[s] < 0) start[s] = k;
		}
		start[64] = n;
		for (let s = 63; s >= 0; s--) if (start[s] < 0) start[s] = start[s + 1];
		const b = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, b);
		gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
		return {
			b,
			n,
			start,
			stride,
			data: stride === TREE_STRIDE ? data : void 0
		};
	}
	crossCells(ready, now) {
		for (const cell of ready) {
			if (cell.bare) continue;
			if (cell.crossIn) {
				const [bx0, by0, bx1, by1] = cell.box, list = cell.crossIn, cross = [];
				delete cell.crossIn;
				for (let i = 0; i < list.length; i += 5) cross.push(bx0 + list[i] * (bx1 - bx0), by0 + list[i + 1] * (by1 - by0), list[i + 2], list[i + 3], list[i + 4] || this.pack.roads.crossing.depthM);
				cell.cross = this.binned(cell, cross, 5);
				this.gl.bindBuffer(this.gl.ARRAY_BUFFER, null);
				(cell.counts ??= {}).cross = cross.length / 5;
			}
			if (cell.cross || cell.crossAsk > now) continue;
			cell.crossAsk = Infinity;
			__vitePreload(async () => {
				const { crosswalksAt, RETRY_MS } = await import("./crosswalks.mjs");
				return {
					crosswalksAt,
					RETRY_MS
				};
			}, [], import.meta.url).then(async ({ crosswalksAt, RETRY_MS }) => {
				const list = await crosswalksAt(cell.x, cell.y);
				if (list) {
					cell.crossIn = list;
					this.map.triggerRepaint?.();
				} else cell.crossAsk = performance.now() + RETRY_MS * 1.1;
			}).catch(() => {
				cell.crossAsk = performance.now() + 6e4;
			});
		}
	}
	dropCell(cell) {
		const gl = this.gl;
		for (const k of [
			"trees",
			"ptrees",
			"lamps",
			"cross"
		]) if (cell[k]?.b) gl.deleteBuffer(cell[k].b);
		this.graph.removeCell(cell.key);
		this.cells.delete(cell.key);
		this.spotsChanged();
	}
	ranges(cell, prop, box) {
		const B = cell[prop];
		if (!B || !B.n) return [];
		const { SUB, sx, sy } = cell.sub, [bx0, by0] = cell.box, out = [];
		const cx0 = Math.max(0, Math.floor((box[0] - bx0) / sx)), cx1 = Math.min(SUB - 1, Math.floor((box[2] - bx0) / sx)), cy0 = Math.max(0, Math.floor((box[1] - by0) / sy)), cy1 = Math.min(SUB - 1, Math.floor((box[3] - by0) / sy));
		for (let cy = cy0; cy <= cy1; cy++) {
			const a = B.start[cy * SUB + cx0], b = B.start[cy * SUB + cx1 + 1];
			if (b > a) out.push([a, b - a]);
		}
		return out;
	}
	within(cell, prop, box) {
		const B = cell[prop];
		if (!B || !B.n) return 0;
		const { SUB, sx, sy } = cell.sub, [bx0, by0] = cell.box;
		let total = 0;
		const part = (at, size, low, high) => Math.max(0, Math.min(1, (high - at) / size) - Math.max(0, (low - at) / size));
		for (let cy = 0; cy < SUB; cy++) {
			const down = part(by0 + cy * sy, sy, box[1] - sy / 2, box[3] + sy / 2);
			if (!down) continue;
			for (let cx = 0; cx < SUB; cx++) total += (B.start[cy * SUB + cx + 1] - B.start[cy * SUB + cx]) * down * part(bx0 + cx * sx, sx, box[0] - sx / 2, box[2] + sx / 2);
		}
		return total;
	}
	evenKeep(box, cap, fadeStreet, fadePark, capPark = cap) {
		const cells = [...this.cells.values()].filter((c) => c.state === "ready").sort((a, b) => (a.readyAt ?? 0) - (b.readyAt ?? 0)).map((cell) => ({
			cell,
			street: this.within(cell, "trees", box),
			park: this.within(cell, "ptrees", box),
			grown: smooth(0, GROW_MS, this.lastFrame - (cell.readyAt ?? -Infinity))
		}));
		const most = 1.01, blend = (done) => {
			let keepS = most, keepP = most, nS = 0, nP = 0;
			for (const { cell, street, park, grown } of cells) {
				nS += street;
				nP += park;
				const part = cell === done ? 1 : grown, used = nS * fadeStreet;
				keepS += (Math.min(most, cap / Math.max(1e-6, used)) - keepS) * part;
				keepP += (Math.min(most, Math.max(0, Math.min(capPark, cap - used)) / Math.max(1e-6, nP * fadePark)) - keepP) * part;
			}
			return {
				keepS,
				keepP,
				nS,
				nP
			};
		};
		this.fresh.clear();
		for (const { cell, grown } of cells) if (grown < 1) {
			const own = blend(cell), from = (keep) => keep * grown - .03 * (1 - grown);
			this.fresh.set(cell, [from(own.keepS), from(own.keepP)]);
			this._animS = true;
		}
		return blend();
	}
	render(gl, matrix, opts = {}) {
		if (this.broken || !this.gl) return;
		try {
			this._render(gl, matrix, opts);
		} catch (e) {
			this.broken = true;
			this._anim = this._animS = this._animM = false;
			console.error("city-life: off —", e);
			try {
				gl.bindVertexArray(null);
				gl.depthMask(true);
				gl.depthFunc(gl.LEQUAL);
				gl.enable(gl.BLEND);
				gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			} catch {}
		}
	}
	_render(gl, matrix, opts) {
		const t0 = performance.now(), { now = t0, zoom = 15, bearing = 0, dark = false, tone = "simcity", lampPool = 1.4, cars = true, crossings = true, people = true, phone = false, reducedMotion = false, pixelRatio = 1, bounds, mapOn = true, moving = false, sun, peopleDeck = null, treeKeepOut = null } = opts;
		if (!!treeKeepOut !== !!this.keepOut) {
			this.keepOut = treeKeepOut;
			this.building = null;
			for (const cell of [...this.cells.values()]) this.dropCell(cell);
		}
		const doT = opts.part === "trees", doS = opts.part !== "moving" && !doT, doM = opts.part !== "static" && !doT;
		const sketch = (opts.look || this.pack).props.toy?.sketch;
		this.useInk(gl, !!sketch);
		const look = opts.look || this.pack, LU = opts.units && opts.lifeUnits || null;
		this.treesLater = void 0;
		if (doS) {
			this._animS = false;
			this.flatTrees = false;
		}
		if (doM) this._animM = false;
		this._anim = this._animS || this._animM;
		if (!bounds || !mapOn || zoom < MINZ) {
			this._anim = this._animS = this._animM = false;
			this.stats.idle = true;
			return;
		}
		const pack = this.pack, box = [
			(bounds[0] - O.x) / MU,
			(bounds[1] - O.y) / MU,
			(bounds[2] - O.x) / MU,
			(bounds[3] - O.y) / MU
		];
		const pad = Math.min(400, (box[2] - box[0]) * .15), vbox = [
			box[0] - pad,
			box[1] - pad,
			box[2] + pad,
			box[3] + pad
		];
		const view = bounds.join();
		if (doS) {
			const need = this.needed(vbox), wanted = /* @__PURE__ */ new Set();
			for (const [key, x, y] of need) {
				wanted.add(key);
				if (!this.cells.has(key)) this.cells.set(key, {
					key,
					x,
					y,
					box: this.cellBox(x, y),
					state: "pending",
					tries: 0
				});
			}
			const pending = [...this.cells.values()].filter((c) => c.state === "pending");
			for (const c of pending) if (c.absent && c.absent !== view) {
				c.absent = "";
				c.missed = 0;
				c.retryAt = 0;
			}
			const due = pending.filter((c) => !(c.retryAt > now));
			if (!moving && due.length && now - this.lastQuery > 400) {
				this.lastQuery = now;
				const by = this.gather(new Set(due.map((c) => c.key))), came = by.size > 0 || [...this.cells.values()].some((c) => c.state !== "pending"), loading = !this.sourcesReady() || this.map.areTilesLoaded?.() === false, settled = came && !loading;
				for (const c of due) {
					const F = by.get(c.key);
					if (F && (F.transportation.length || F.building.length || F.landcover.length)) {
						c.state = "building";
						c.gen = this.build(c, F);
					} else if (F) {
						c.state = "ready";
						c.counts = {};
						c.walks = [];
						c.bare = true;
						this.spotsChanged();
					} else {
						if (loading) c.retryAt = now + 800;
						else {
							c.tries++;
							c.retryAt = now + Math.min(8e3, 400 * 2 ** Math.min(c.tries, 5));
						}
						c.missed = settled ? (c.missed ?? 0) + 1 : 0;
						if (c.missed === 1) c.retryAt = now + 800;
						if (c.missed >= 2) {
							c.absent = view;
							c.retryAt = now + 6e4;
						}
					}
				}
			}
			if (!this.building || this.building.state !== "building") {
				const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
				this.building = [...this.cells.values()].filter((c) => c.state === "building").sort((a, b) => Math.hypot((a.box[0] + a.box[2]) / 2 - cx, (a.box[1] + a.box[3]) / 2 - cy) - Math.hypot((b.box[0] + b.box[2]) / 2 - cx, (b.box[1] + b.box[3]) / 2 - cy))[0] || null;
			}
			if (this.building && !moving) {
				const deadline = t0 + Math.min(60, Math.max(12, (now - (this.lastFrame || now)) * .4)), c = this.building;
				let r;
				do {
					const s0 = c.s0 = performance.now();
					r = c.gen.next();
					const el = performance.now() - s0;
					c.cur = (c.cur || 0) + el;
					c.maxStep = Math.max(c.maxStep || 0, el);
					c.cpuMs = (c.cpuMs || 0) + el;
				} while (!r.done && performance.now() < deadline);
				if (r.done) {
					c.gen = null;
					this.building = null;
				}
			}
			if (this.cells.size > 10) for (const c of [...this.cells.values()]) {
				if (this.cells.size <= 8) break;
				if (!wanted.has(c.key) && c.state !== "building") this.dropCell(c);
			}
			this.lastFrame = now;
		}
		const stillBuilding = [...this.cells.values()].some((c) => c.state === "building" || c.state === "pending" && c.absent !== view && !(c.box[2] < box[0] || c.box[0] > box[2] || c.box[3] < box[1] || c.box[1] > box[3])), waiting = [...this.cells.values()].filter((c) => c.state === "pending").length;
		const MT = this.M;
		MT.set(matrix);
		for (let r = 0; r < 4; r++) MT[12 + r] = matrix[r] * O.x + matrix[4 + r] * O.y + matrix[12 + r];
		const theme = dark ? "dark" : "light", mode = pack.modes[tone] ? tone : "simcity", Lg = pack.lighting[theme], ref = pack.lighting.referenceSun;
		const az = (sun?.azimuth ?? ref.azimuthDeg) * Math.PI / 180, el = Math.max(sun?.elevation ?? ref.elevationDeg, 12) * Math.PI / 180;
		const light = [
			Math.sin(az) * Math.cos(el),
			-Math.cos(az) * Math.cos(el),
			Math.sin(el)
		], lit = [Lg.ambient, Lg.directional], tint = hexRgb(Lg.color);
		const col = (h) => {
			const c = toneRGB(hexRgb(h), pack, mode, theme);
			return [
				c[0] * tint[0],
				c[1] * tint[1],
				c[2] * tint[2]
			];
		};
		const lod = pack.lod, fadeStreet = smooth(lod.streetTrees[0], lod.streetTrees[1], zoom), fadePark = smooth(lod.parkTrees[0], lod.parkTrees[1], zoom), fadeLamp = smooth(lod.lamps[0], lod.lamps[1], zoom), fadeCar = smooth(lod.vehicles[0], lod.vehicles[1], zoom), fadePeople = smooth(lod.people[0], lod.people[1], zoom), fadeCross = smooth(pack.roads.crossing.minZoom, pack.roads.crossing.minZoom + .5, zoom);
		const ready = [...this.cells.values()].filter((c) => c.state === "ready" && c.trees && !(c.box[2] < vbox[0] || c.box[0] > vbox[2] || c.box[3] < vbox[1] || c.box[1] > vbox[3]));
		const stats = {
			cells: this.cells.size,
			ready: ready.length,
			trees: 0,
			lamps: 0,
			cross: 0,
			cars: 0,
			people: 0,
			building: stillBuilding,
			waiting,
			buildMs: Math.round(Math.max(0, ...ready.map((c) => c.ms || 0))),
			cpuMs: Math.round(Math.max(0, ...ready.map((c) => c.cpuMs || 0))),
			maxStep: Math.round(Math.max(0, ...ready.map((c) => c.maxStep || 0))),
			phases: ready.map((c) => c.phases),
			counts: ready.map((c) => c.counts)
		};
		gl.bindVertexArray(null);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(gl.LEQUAL);
		gl.depthMask(true);
		gl.disable(gl.BLEND);
		gl.disable(gl.CULL_FACE);
		const treeGrow = look.props.toy?.withBuildings ? cityGrow(phone, zoom) : 1;
		if ((doS || doT) && fadePark > 0 && treeGrow > 0) {
			const toy = look.props.toy, T = toy ? look.props.trees : pack.props.trees, far = toy?.far, farK = far ? 1 - smooth(far.zoom[0], far.zoom[1], zoom) : 0, near = toy?.near, nearK = near ? Math.max(0, Math.min(1, (zoom - near.zoom[0]) / (near.zoom[1] - near.zoom[0]))) : 0, treeK = (toy?.tree ?? 1) * (far ? 1 + (far.grow - 1) * farK : 1) * (near ? near.size ** nearK : 1), cap = T.maxVisible[phone ? "phone" : "desktop"], draws = [], pdraws = [];
			let nS = 0, nP = 0;
			for (const c of ready) {
				for (const [a, n] of this.ranges(c, "trees", box)) nS += n;
				for (const [a, n] of this.ranges(c, "ptrees", box)) nP += n;
				for (const r of this.ranges(c, "trees", vbox)) draws.push([
					c,
					c.trees,
					...r
				]);
				for (const r of this.ranges(c, "ptrees", vbox)) pdraws.push([
					c,
					c.ptrees,
					...r
				]);
			}
			let keepS = nS * fadeStreet > cap ? cap / (nS * fadeStreet) : 1.01, keepP = nP * fadePark > Math.max(0, cap - nS * fadeStreet * Math.min(1, keepS)) ? Math.max(0, cap - nS * fadeStreet * Math.min(1, keepS)) / (nP * fadePark) : 1.01;
			if (toy?.sketch) ({keepS, keepP, nS, nP} = this.evenKeep(box, cap, fadeStreet, fadePark, near ? cap * near.park ** nearK : cap));
			stats.trees = Math.round(Math.min(nS * fadeStreet, cap) + Math.min(nP * fadePark, Math.max(0, cap - Math.min(nS * fadeStreet, cap))));
			stats.treeCand = nS + nP;
			const lodI = zoom >= 16 ? 1 : 0, va = this.vaT[lodI], mesh = this.meshT[lodI], toFar = (rgb, hex) => {
				const flat = hexRgb(hex);
				return rgb.map((value, i) => value + (flat[i] - value) * farK);
			};
			const pal = T.colors[theme].map((hex) => far ? toFar(col(hex), far.leaf) : col(hex)), trunk = far ? toFar(col(T.trunk[theme]), far.trunk) : col(T.trunk[theme]), treeLit = far ? [lit[0] + (1 - lit[0]) * farK, lit[1] * (1 - farK)] : lit;
			const treeFade = (fade) => far && fade < .35 ? 0 : Math.min(fade, treeGrow) * treeK;
			if (toy?.sketch && doS) this.flatTrees = draws.length + pdraws.length > 0;
			if (toy?.sketch) {
				if (!(doS && opts.holdFlat)) {
					const paint = () => this.paintTrees(gl, {
						matrix: MT,
						mu: MU,
						fade: [treeFade(fadeStreet), treeFade(fadePark)],
						keep: 1,
						bearing,
						pitch: opts.pitch ?? 50,
						colors: pal.flat(),
						trunk,
						dark,
						pen: toy.sketch === "pen",
						ink: toy.sketch === "ink",
						mpp: MPP(zoom)
					}, [[draws, keepS], [pdraws, keepP]], doT);
					if (opts.treesLater && !doT) this.treesLater = paint;
					else paint();
				}
			} else if (doS) {
				const shadows = !dark && (sun ? sun.elevation > 2 : true) && zoom >= 15.5, trunkR = Math.max(T.trunkDiameterM / 2, .45 * MPP(zoom));
				let room = 0;
				for (const [, , , n] of draws) room += n;
				for (const [, , , n] of pdraws) room += n;
				if (this.treePick.length < room * TREE_STRIDE) this.treePick = new Float32Array(Math.ceil(room * 1.25) * TREE_STRIDE);
				const pick = (list, at, keep, fade) => {
					if (fade > 0) for (const [, B, a, n] of list) at = treesInView(this.treePick, at, B.data, a, n, {
						matrix: MT,
						keep,
						fade,
						shadow: shadows,
						trunkR
					});
					return at;
				};
				const streetEnd = pick(draws, 0, keepS, treeFade(fadeStreet)), parkEnd = pick(pdraws, streetEnd, keepP, treeFade(fadePark)), streetN = streetEnd / TREE_STRIDE, parkN = parkEnd / TREE_STRIDE - streetN;
				stats.treeDrawn = streetN + parkN;
				if (parkEnd) {
					gl.useProgram(this.pT);
					gl.uniformMatrix4fv(this.uT.u_matrix, false, MT);
					gl.uniform1f(this.uT.u_mu, MU);
					gl.uniform1f(this.uT.u_trunkR, trunkR);
					gl.uniform2f(this.uT.u_fade, treeFade(fadeStreet), treeFade(fadePark));
					gl.uniform1f(this.uT.u_form, toy ? Number(toy.upright) : -1);
					gl.uniform2fv(this.uT.u_lit, treeLit);
					gl.uniform3fv(this.uT.u_pal, pal.flat());
					gl.uniform3fv(this.uT.u_trunk, trunk);
					gl.uniform3fv(this.uT.u_light, light);
					gl.uniform3fv(this.uT.u_shade, hexRgb(pack.lighting.shadow.color));
					gl.uniform1f(this.uT.u_alpha, 1);
					gl.bindVertexArray(va);
					gl.bindBuffer(gl.ARRAY_BUFFER, this.treeInst[this.treePing ^= 1]);
					gl.bufferData(gl.ARRAY_BUFFER, this.treePick, gl.STREAM_DRAW, 0, parkEnd);
					const inst = (a) => {
						const o = a * 36;
						for (const [loc, n, off] of [
							[
								3,
								4,
								0
							],
							[
								4,
								4,
								16
							],
							[
								5,
								1,
								32
							]
						]) {
							gl.enableVertexAttribArray(loc);
							gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 36, o + off);
							gl.vertexAttribDivisor(loc, 1);
						}
					};
					const pass = (from) => {
						for (const [a, n, keep] of [[
							0,
							streetN,
							keepS
						], [
							streetN,
							parkN,
							keepP
						]]) if (n) {
							gl.uniform1f(this.uT.u_keep, keep);
							inst(a);
							gl.drawArraysInstanced(gl.TRIANGLES, from, mesh.n - from, n);
						}
					};
					if (shadows) {
						gl.uniform1f(this.uT.u_shadow, 1);
						gl.uniform1f(this.uT.u_alpha, pack.modes[mode].shadowOpacity[theme] * 1.4);
						gl.depthMask(false);
						gl.enable(gl.BLEND);
						gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
						pass(trunkSides(lodI) * 6);
						gl.depthMask(true);
						gl.disable(gl.BLEND);
						gl.uniform1f(this.uT.u_alpha, 1);
					}
					gl.uniform1f(this.uT.u_shadow, 0);
					pass(0);
				}
			}
		}
		if (doT) {
			gl.bindVertexArray(null);
			gl.bindBuffer(gl.ARRAY_BUFFER, null);
			gl.depthMask(true);
			gl.depthFunc(gl.LEQUAL);
			gl.enable(gl.DEPTH_TEST);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.disable(gl.CULL_FACE);
			return;
		}
		const NL = dark && opts.night?.lights ? (look.night || pack.night)?.lights : null, fadePool = NL?.lampPool ? smooth(NL.lampPool.lod[0], NL.lampPool.lod[1], zoom) : fadeLamp;
		const lampDraws = [];
		if (fadeLamp > 0 || dark && fadePool > 0) {
			const LM = look.props.lamps, LP = this.lampFor(gl, LM);
			let total = 0;
			for (const c of ready) for (const [a, n] of this.ranges(c, "lamps", vbox)) {
				lampDraws.push([
					c,
					a,
					n
				]);
				total += n;
			}
			const keep = phone ? .5 : 1.01;
			stats.lamps = Math.round(total * Math.min(1, keep));
			const inst = (c, a) => {
				gl.bindBuffer(gl.ARRAY_BUFFER, c.lamps.b);
				gl.enableVertexAttribArray(3);
				gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 16, a * 16);
				gl.vertexAttribDivisor(3, 1);
			};
			gl.useProgram(this.pL);
			gl.uniformMatrix4fv(this.uL.u_matrix, false, MT);
			gl.uniform1f(this.uL.u_mu, MU);
			gl.uniform1f(this.uL.u_fade, fadeLamp);
			gl.uniform1f(this.uL.u_keep, keep);
			gl.uniform1f(this.uL.u_night, dark ? 1 : 0);
			gl.uniform1f(this.uL.u_thick, Math.max(1, .55 * MPP(zoom) / (LM.poleDiameterM / 2)));
			gl.uniform2fv(this.uL.u_lit, lit);
			gl.uniform3fv(this.uL.u_pole, col(LM.pole[theme]));
			gl.uniform3fv(this.uL.u_glow, hexRgb(LM.light));
			gl.uniform3fv(this.uL.u_light, light);
			gl.uniform1f(this.uL.u_alpha, 1);
			if (LM.torch) {
				gl.uniform1f(this.uL.u_time, reducedMotion ? 0 : now % 1e6 / 1e3);
				gl.uniform3fv(this.uL.u_flame, [...hexRgb(LM.torch.flame[0]), ...hexRgb(LM.torch.flame[1])]);
			}
			const flameN = LM.torch && !reducedMotion ? TORCH_FLAME_VERTS : 0, bodyN = LP.mesh.n - flameN;
			if (fadeLamp > 0 && lampDraws.length) {
				gl.bindVertexArray(LP.va);
				for (const [c, a, n] of lampDraws) {
					inst(c, a);
					if (doS) {
						const body = () => gl.drawArraysInstanced(gl.TRIANGLES, 0, bodyN, n);
						if (sketch) inked(gl, this.inkSkin[0], sketch === "ink" ? "ink" : sketch === "pen", dark, pixelRatio, body);
						else body();
					}
					if (doM && flameN) gl.drawArraysInstanced(gl.TRIANGLES, bodyN, flameN, n);
				}
				if (doM && flameN) this._animM = true;
			}
		}
		if (!doM) {} else if (fadeCar > 0 && cars && !(phone && zoom < 16.3)) {
			const toy = look.props.toy, V = toy ? look.props.vehicles : pack.props.vehicles, dt = (now - (this.tick || now)) / 1e3, grow = Math.max(toy?.car ?? 1, 5 * MPP(zoom) / V.carSizeM[0]) * (.2 + .8 * fadeCar);
			this.traffic.step(dt, {
				box: vbox,
				cap: V.maxVisible[phone ? "phone" : "desktop"],
				fade: fadeCar,
				now: now / 1e3,
				reducedMotion,
				grow
			});
			if (!LU) this.vehicles.draw(gl, MT, MU, this.traffic.poses, this.traffic.count, {
				light,
				lit,
				night: dark,
				glass: col(pack.buildingDefaults.glass[theme]),
				dark: col("#2a2f33"),
				grow,
				sketch: toy?.sketch ? {
					pen: sketch === "ink" ? "ink" : sketch === "pen",
					skin: sketch === "ink" ? paperCarVS : inkedVS,
					paper: sketch === "ink" ? PAPER_CAR : void 0,
					inked
				} : void 0,
				beams: zoom >= (NL?.carBeam?.minZoom ?? 16.5),
				beamAlpha: NL?.carBeam?.opacity,
				pixelRatio
			});
			stats.cars = this.traffic.count;
			stats.traffic = this.traffic.stats;
			if (!reducedMotion && this.traffic.count) this._animM = true;
		} else this.traffic.clear();
		if (doM) this.tick = now;
		if (!doM) {} else if (people && fadePeople > 0) {
			const n = this.stepPeople(now, vbox, ready, fadePeople, phone, reducedMotion);
			stats.people = n;
			if (n && !LU) {
				const PP = look.props.people, mpp = MPP(zoom), unit = Math.max(PP.heightM, 6 * mpp) / PERSON_UNITS, b = bearing * Math.PI / 180;
				const buf = this.peopleInst[this.ping ^= 1];
				gl.bindBuffer(gl.ARRAY_BUFFER, buf);
				gl.bufferData(gl.ARRAY_BUFFER, this.people.poses.byteLength, gl.DYNAMIC_DRAW);
				gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.people.poses, 0, n * 14);
				const shirts = PP.clothes.map(col), pants = PP.clothes.map((h) => col(h).map((v) => v * .55)), hair = (PP.hair ?? [
					"#1C140F",
					"#332114",
					"#121214",
					"#4D331F"
				]).map(col);
				gl.useProgram(this.pH);
				gl.uniformMatrix4fv(this.uH.u_matrix, false, MT);
				gl.uniform1f(this.uH.u_mu, MU);
				gl.uniform1f(this.uH.u_time, reducedMotion ? 0 : now / 1e3);
				gl.uniform1f(this.uH.u_unit, unit);
				gl.uniform2f(this.uH.u_right, Math.cos(b), Math.sin(b));
				gl.uniform2fv(this.uH.u_lit, lit);
				gl.uniform3fv(this.uH.u_shirt, shirts.flat());
				gl.uniform3fv(this.uH.u_pants, pants.flat());
				gl.uniform3fv(this.uH.u_hair, hair.flat());
				gl.uniform3fv(this.uH.u_skin, col(PP.skin[theme]));
				gl.uniform3fv(this.uH.u_light, light);
				gl.uniform1f(this.uH.u_alpha, 1);
				if (peopleDeck) {
					gl.uniform4f(this.uH.u_deck, peopleDeck.x, peopleDeck.y, peopleDeck.cos, peopleDeck.sin);
					gl.uniform4f(this.uH.u_deckR, peopleDeck.centerY, peopleDeck.halfX, peopleDeck.halfY, peopleDeck.z);
				} else gl.uniform4f(this.uH.u_deckR, 0, 0, 0, 0);
				gl.uniform1f(this.uH.u_face, unit * PERSON_UNITS / mpp >= 12 ? 1 : 0);
				const OF = PP.outfits;
				gl.uniform1f(this.uH.u_era, OF ? 1 : 0);
				if (OF) {
					const w = PP.outfitWeights || OF.map(() => 1), tot = w.reduce((a, b) => a + b, 0);
					let acc = 0;
					gl.uniform3fv(this.uH.u_jshirt, OF.flatMap((o) => col(o.shirt)));
					gl.uniform3fv(this.uH.u_jlow, OF.flatMap((o) => col(o.lower)));
					gl.uniform1fv(this.uH.u_jcum, w.map((x) => (acc += x) / tot));
				}
				gl.bindVertexArray(this.vaH);
				gl.bindBuffer(gl.ARRAY_BUFFER, buf);
				for (const [loc, k, off] of [
					[
						3,
						4,
						0
					],
					[
						4,
						4,
						16
					],
					[
						5,
						3,
						32
					]
				]) {
					gl.enableVertexAttribArray(loc);
					gl.vertexAttribPointer(loc, k, gl.FLOAT, false, 56, off);
					gl.vertexAttribDivisor(loc, 1);
				}
				const body = () => gl.drawArraysInstanced(gl.TRIANGLES, 0, this.meshH.n, n);
				if (sketch) inked(gl, this.inkSkin[1], sketch === "ink" ? "ink" : sketch === "pen", dark, pixelRatio, body, true);
				else body();
				if (!reducedMotion) this._animM = true;
			}
		} else this.people.list.length = 0;
		if (LU && doM) {
			const PP = look.props.people, nP = people && fadePeople > 0 ? this.people.count : 0, nC = fadeCar > 0 && cars && !(phone && zoom < 16.3) ? this.traffic.count : 0;
			stats.units = LU.draw(gl, MT, MU, {
				people: this.people.poses,
				peopleN: nP,
				cars: this.traffic.poses,
				carsN: nC,
				carList: this.traffic.cars,
				units: opts.units,
				personH: Math.max(PP.heightM, 6 * MPP(zoom)),
				carLenM: Math.max(pack.props.vehicles.carSizeM[0], 14 * MPP(zoom)),
				mpp: MPP(zoom),
				now: reducedMotion ? 0 : now,
				light,
				lit
			});
			if (!reducedMotion && stats.units) this._animM = true;
		}
		gl.depthMask(false);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		if (doS && crossings && !moving && zoom > pack.roads.crossing.minZoom - .5) this.crossCells(ready, now);
		if (doS && fadeCross > 0 && crossings) {
			const X = pack.roads.crossing, draws = [];
			let total = 0;
			for (const c of ready) for (const [a, n] of this.ranges(c, "cross", vbox)) {
				draws.push([
					c,
					a,
					n
				]);
				total += n;
			}
			stats.cross = total;
			if (total) {
				gl.useProgram(this.pX);
				gl.uniformMatrix4fv(this.uX.u_matrix, false, MT);
				gl.uniform1f(this.uX.u_mu, MU);
				gl.uniform1f(this.uX.u_fade, fadeCross);
				gl.uniform3fv(this.uX.u_rgb, col(pack.roads.lane.colors[theme]));
				gl.uniform1f(this.uX.u_alpha, (dark ? .55 : .9) * fadeCross);
				gl.uniform1f(this.uX.u_stripe, X.stripeM);
				gl.uniform1f(this.uX.u_gap, X.gapM);
				gl.bindVertexArray(this.vaQ);
				for (const [c, a, n] of draws) {
					gl.bindBuffer(gl.ARRAY_BUFFER, c.cross.b);
					gl.enableVertexAttribArray(3);
					gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 20, a * 20);
					gl.vertexAttribDivisor(3, 1);
					gl.enableVertexAttribArray(4);
					gl.vertexAttribPointer(4, 1, gl.FLOAT, false, 20, a * 20 + 16);
					gl.vertexAttribDivisor(4, 1);
					gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
				}
				gl.disableVertexAttribArray(4);
			}
		}
		if (dark && lampDraws.length) {
			const LM = look.props.lamps, keep = phone ? .5 : 1.01, lp = lampPool ?? pack.modes[mode].lampPool, glow = hexRgb(LM.light), LPn = NL?.lampPool;
			const pool = LPn ? LPn.opacity * Math.max(.5, Math.min(1, lp / 1.4)) : Math.min(LM.poolOpacity * lp, LM.simcityPoolMaxOpacity);
			if (doS) {
				gl.useProgram(this.pP);
				gl.uniformMatrix4fv(this.uP.u_matrix, false, MT);
				gl.uniform1f(this.uP.u_mu, MU);
				gl.uniform1f(this.uP.u_fade, fadePool);
				gl.uniform1f(this.uP.u_keep, keep);
				gl.uniform1f(this.uP.u_arm, LM.armM);
				gl.uniform1f(this.uP.u_radius, LM.poolRadiusM * (LPn?.radiusMul ?? 1.6));
				gl.uniform3fv(this.uP.u_rgb, glow);
				gl.uniform1f(this.uP.u_alpha, pool);
				gl.bindVertexArray(this.vaQ);
				for (const [c, a, n] of lampDraws) {
					gl.bindBuffer(gl.ARRAY_BUFFER, c.lamps.b);
					gl.enableVertexAttribArray(3);
					gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 16, a * 16);
					gl.vertexAttribDivisor(3, 1);
					gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
				}
			}
			if (doM) {
				const sz = bulbSize(zoom, pixelRatio, .9 * (LM.torch?.glowMul ?? 1));
				gl.useProgram(this.pB);
				gl.uniformMatrix4fv(this.uB.u_matrix, false, MT);
				gl.uniform1f(this.uB.u_mu, MU);
				gl.uniform1f(this.uB.u_fade, fadePool);
				gl.uniform1f(this.uB.u_keep, keep);
				gl.uniform1f(this.uB.u_arm, LM.armM);
				gl.uniform1f(this.uB.u_h, LM.heightM + (LM.torch ? LM.torch.basketM + .5 * LM.torch.flameM : 0));
				gl.uniform1f(this.uB.u_size, sz.point);
				gl.uniform1f(this.uB.u_core, sz.coreFrac);
				gl.uniform3fv(this.uB.u_rgb, glow);
				gl.uniform2f(this.uB.u_wt, .85, .14);
				gl.bindVertexArray(this.vaP);
				for (const [c, a, n] of lampDraws) {
					gl.bindBuffer(gl.ARRAY_BUFFER, c.lamps.b);
					gl.enableVertexAttribArray(3);
					gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 16, a * 16);
					gl.vertexAttribDivisor(3, 0);
					gl.drawArrays(gl.POINTS, 0, n);
				}
			}
		}
		gl.bindVertexArray(null);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		gl.depthMask(true);
		gl.depthFunc(gl.LEQUAL);
		gl.enable(gl.DEPTH_TEST);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.disable(gl.CULL_FACE);
		if (doS && stillBuilding) this._animS = true;
		this._anim = this._animS || this._animM;
		if (doS && doM) {
			stats.ms = performance.now() - t0;
			this.stats = stats;
			return;
		}
		const prev = this.stats;
		if (doS) this.stats = {
			...stats,
			cars: prev.cars ?? 0,
			people: prev.people ?? 0,
			units: prev.units,
			traffic: prev.traffic,
			ms: performance.now() - t0
		};
		else {
			prev.cars = stats.cars;
			prev.people = stats.people;
			prev.units = stats.units;
			prev.traffic = stats.traffic;
			prev.idle = false;
		}
	}
	stepPeople(now, box, ready, fade, phone, reducedMotion) {
		const PP = this.pack.props.people, L = this.people.list, dt = Math.min(.1, (now - (this.ptick || now)) / 1e3);
		this.ptick = now;
		if (!reducedMotion) this.people.simT += dt;
		const RATE = {
			1: PP.per100M.residential,
			2: PP.per100M.commercial,
			3: PP.per100M.retail,
			4: PP.per100M.industrial,
			5: PP.per100M.residential,
			6: 1,
			7: PP.per100M.park,
			0: 2
		};
		const vis = [];
		let want = 0;
		for (const c of ready) for (const w of c.walks) {
			const e = w.e, B = e.box;
			if (B && (B[2] < box[0] || B[0] > box[2] || B[3] < box[1] || B[1] > box[3])) continue;
			const V = visibleRanges(e, box);
			if (!V.len) continue;
			const r = (RATE[w.zone] ?? 2) * w.live * (w.path ? 1 : .5);
			vis.push([
				w,
				r,
				V
			]);
			want += V.len / 100 * r;
		}
		const cap = PP.maxVisible[phone ? "phone" : "desktop"], target = Math.min(cap, Math.round(want * fade));
		const G = this.graph, at = (p) => {
			const e = p.w.e, q = G.poseAt(e, p.s, (p.w.side * p.w.off + p.jit) * (e.kerbSide ? p.dir : 1), p.dir), h = p.hop;
			p.fx = q.fx;
			p.fy = q.fy;
			if (h) {
				if (!h.T) {
					h.T = Math.hypot(q.x - h.x0, q.y - h.y0) / p.v;
					if (h.T < .05) p.hop = null;
				}
				if (p.hop) {
					const k = Math.min(1, h.t / h.T);
					p.x = h.x0 + (q.x - h.x0) * k;
					p.y = h.y0 + (q.y - h.y0) * k;
					return;
				}
			}
			p.x = q.x;
			p.y = q.y;
		};
		for (let i = L.length - 1; i >= 0; i--) {
			const p = L[i], e = p.w.e;
			if (!p.w.path && !G.edges.has(e)) {
				L.splice(i, 1);
				continue;
			}
			if (!reducedMotion) {
				if (p.pause > 0) p.pause -= dt;
				else if (p.hop) {
					p.hop.t += dt;
					if (p.hop.t >= p.hop.T) p.hop = null;
				} else p.s += p.v * dt * p.dir;
				if (Math.random() < dt * .02) p.pause = 1 + Math.random() * 3;
				if (p.s < 0 || p.s > e.len) {
					const node = p.s < 0 ? e.a : e.b, next = node ? node.out.filter((o) => o.e !== e && o.e.level === 0 && (o.e.sidewalk || o.e.cls === "minor" || o.e.cls === "service")) : [];
					if (next.length) {
						const o = next[Math.random() * next.length | 0], ne = o.e, dir = o.end === 0 ? 1 : -1;
						let w = null;
						for (const c of ready) for (const x of c.walks) if (x.e === ne && (w == null || Math.random() < .5)) w = x;
						if (w) {
							p.hop = {
								x0: p.x,
								y0: p.y,
								t: 0,
								T: 0
							};
							p.w = w;
							p.dir = dir;
							p.s = dir > 0 ? 0 : ne.len;
						} else {
							p.dir = -p.dir;
							p.s = Math.max(0, Math.min(e.len, p.s));
						}
					} else {
						p.dir = -p.dir;
						p.s = Math.max(0, Math.min(e.len, p.s));
						p.pause = Math.random() * 2;
					}
				}
			}
			if (p.dying) {
				p.sc -= dt * 2;
				if (p.sc <= 0) {
					L.splice(i, 1);
					continue;
				}
			} else if (p.sc < 1) p.sc = Math.min(1, p.sc + dt * 2);
			at(p);
			if (p.x < box[0] - 150 || p.x > box[2] + 150 || p.y < box[1] - 150 || p.y > box[3] + 150) {
				L.splice(i, 1);
				continue;
			}
		}
		let visible = 0;
		for (const p of L) if (!p.dying) visible++;
		if (vis.length && visible < target) for (let k = 0; k < 4 && visible < target && L.length < this.people.max; k++) {
			let r = Math.random() * want, pick = vis[0];
			for (const v of vis) {
				r -= v[2].len / 100 * v[1];
				if (r <= 0) {
					pick = v;
					break;
				}
			}
			const w = pick[0], p = {
				id: ++this.people.seq,
				w,
				s: sampleS(pick[2], Math.random()),
				dir: Math.random() < .5 ? 1 : -1,
				v: PP.speedMps[0] + Math.random() * (PP.speedMps[1] - PP.speedMps[0]),
				ph: Math.random() * 6.283,
				pause: 0,
				jit: (Math.random() - .5) * (w.path ? 1.2 : .6),
				shirt: Math.random() * 4 | 0,
				pants: Math.random() * 4 | 0,
				hair: Math.random() * 4 | 0,
				look: Math.random() * .9999,
				sc: 0,
				dying: false
			};
			at(p);
			L.push(p);
			visible++;
		}
		else if (visible > target * 1.3) {
			let n = Math.min(3, visible - target);
			for (const p of L) {
				if (n <= 0) break;
				if (!p.dying) {
					p.dying = true;
					n--;
				}
			}
		}
		const P = this.people.poses;
		let n = 0;
		for (const p of L) {
			if (n >= this.people.max) break;
			const o = n * 14;
			P[o] = p.x;
			P[o + 1] = p.y;
			P[o + 2] = p.ph;
			P[o + 3] = p.pause > 0 ? 0 : 1;
			P[o + 4] = p.fx * p.dir;
			P[o + 5] = p.fy * p.dir;
			P[o + 6] = p.shirt;
			P[o + 7] = p.sc * fade;
			P[o + 8] = p.pants;
			P[o + 9] = p.hair;
			P[o + 10] = p.look;
			P[o + 11] = p.dir;
			n++;
		}
		this.people.count = n;
		return n;
	}
	flush() {
		if (!this.gl) return 0;
		let n = 0;
		for (let round = 0; round < 3; round++) {
			const by = this.gather(new Set([...this.cells.values()].filter((c) => c.state === "pending").map((c) => c.key)));
			for (const c of this.cells.values()) if (c.state === "pending") {
				const F = by.get(c.key);
				if (F && (F.transportation.length || F.building.length || F.landcover.length)) {
					c.state = "building";
					c.gen = this.build(c, F);
				}
			}
			for (const c of this.cells.values()) if (c.state === "building" && c.gen) {
				let r;
				do {
					c.s0 = performance.now();
					r = c.gen.next();
				} while (!r.done);
				c.gen = null;
				if (this.building === c) this.building = null;
				n++;
			}
			if (![...this.cells.values()].some((c) => c.state === "pending")) break;
		}
		return n;
	}
	exitSpot(lon, lat) {
		const mk = lon + "," + lat;
		if (this.spotMemo.has(mk)) return this.spotMemo.get(mk);
		const r = this.findSpot(lon, lat);
		this.spotMemo.set(mk, r);
		return r;
	}
	spotsChanged() {
		this.spotMemo.clear();
		this.spotAtMemo.clear();
		this.spotGen++;
	}
	spotAt(lon, lat, wallM, deck = false, avoid = null) {
		let byLat = this.spotAtMemo.get(lon);
		if (!byLat) this.spotAtMemo.set(lon, byLat = /* @__PURE__ */ new Map());
		let known = byLat.get(lat);
		if (!known) byLat.set(lat, known = []);
		const key = avoid ? avoid.key : null, old = known.find((k) => k.wallM === wallM && k.deck === deck && k.key === null === (key === null));
		if (old && old.key === key) return old.spot;
		const [x, y] = toM(lon, lat);
		let r = null;
		for (const c of this.cells.values()) {
			const b = c.box;
			if (x < b[0] || x >= b[2] || y < b[1] || y >= b[3]) continue;
			if (c.state !== "ready") break;
			const probe = deck ? this.deck(x, y, 15 + wallM) : null;
			const blocked = (px, py, m) => this.buildingNear(px, py, m) || !!probe?.(px, py, m) || !!avoid?.at(px * MU + O.x, py * MU + O.y);
			let q = clearSpot(x, y, blocked, {
				wallM,
				maxMoveM: 15
			});
			if (q[0] === x && q[1] === y && blocked(x, y, 0)) for (const w of [
				wallM * .75,
				wallM * .5,
				.5
			]) {
				q = clearSpot(x, y, blocked, {
					wallM: w,
					maxMoveM: 15
				});
				if (q[0] !== x || q[1] !== y) break;
			}
			r = {
				x: q[0] * MU + O.x,
				y: q[1] * MU + O.y
			};
			break;
		}
		if (old) {
			old.key = key;
			old.spot = r;
		} else known.push({
			wallM,
			deck,
			key,
			spot: r
		});
		return r;
	}
	buildingNear(x, y, m) {
		for (const c of this.cells.values()) {
			if (c.state !== "ready" || c.bare || !c.inBuilding) continue;
			const b = c.box;
			if (x < b[0] - m || x >= b[2] + m || y < b[1] - m || y >= b[3] + m) continue;
			if (c.inBuilding(x, y, m)) return true;
		}
		return false;
	}
	freeAt(mx, my, m) {
		const x = (mx - O.x) / MU, y = (my - O.y) / MU;
		for (const c of this.cells.values()) {
			const b = c.box;
			if (x < b[0] || x >= b[2] || y < b[1] || y >= b[3]) continue;
			if (c.state !== "ready") return void 0;
			if (this.buildingNear(x, y, m)) return false;
			return !this.deck(x, y, m + 1)?.(x, y, m);
		}
	}
	findSpot(lon, lat) {
		const [x, y] = toM(lon, lat);
		for (const c of this.cells.values()) {
			const b = c.box;
			if (x < b[0] || x >= b[2] || y < b[1] || y >= b[3]) continue;
			const q = c.state === "ready" && c.exitSpots?.get(lon + "," + lat);
			return q ? {
				x: q[0] * MU + O.x,
				y: q[1] * MU + O.y
			} : null;
		}
		return null;
	}
	inBuilding(x, y) {
		for (const c of this.cells.values()) {
			const b = c.box;
			if (x < b[0] || x >= b[2] || y < b[1] || y >= b[3]) continue;
			if (c.state !== "ready") return void 0;
			return c.bare ? false : c.inBuilding ? c.inBuilding(x, y, 1.3) : false;
		}
	}
	animating() {
		return this._anim;
	}
	dispose(gl) {
		if (!this.gl) return;
		for (const c of [...this.cells.values()]) this.dropCell(c);
		this.sketchTrees?.dispose(gl);
		this.sketchTrees = void 0;
		this.useInk(gl, false);
		if (this.progsInk) {
			gl.deleteProgram(this.progsInk[0]);
			gl.deleteProgram(this.progsInk[2]);
			this.progsInk = void 0;
		}
		for (const p of [
			this.pT,
			this.pL,
			this.pP,
			this.pB,
			this.pX,
			this.pH
		]) gl.deleteProgram(p);
		for (const m of [
			...this.meshT,
			...[...this.lamps.values()].map((e) => e.mesh),
			this.meshH
		]) gl.deleteBuffer(m.b);
		for (const e of this.lamps.values()) if (e.va !== this.vaL) gl.deleteVertexArray(e.va);
		gl.deleteBuffer(this.quad);
		for (const b of [...this.peopleInst, ...this.treeInst]) gl.deleteBuffer(b);
		for (const va of [
			this.vaH,
			this.vaQ,
			this.vaL,
			this.vaP,
			...this.vaT
		]) gl.deleteVertexArray(va);
		this.vehicles.dispose(gl);
		this.gl = null;
	}
};
export { CityLife, CityLife as default, EXIT_CLEAR, O as MERC_ORIGIN, MU, ORIGIN, clearSpot, toM, treesInView };
