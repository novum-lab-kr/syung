import { PARK_DEFAULTS } from "../basic/park.mjs";
import { trackMetrics, zoomFade } from "./metrics.mjs";
import { SEOUL_CITY_STYLE } from "../basic/city.mjs";
// web/modes/coaster/track.mts
var BULB_EVERY = PARK_DEFAULTS.night.bulbEveryM;
var COL_SPAN = PARK_DEFAULTS.supports.spanM[0];
var COL_AFRAME = PARK_DEFAULTS.supports.aHeightM;
var COL_CLEAR = PARK_DEFAULTS.supports.clearM;
var PREP_MS = 8;
var NO_BULBS = /* @__PURE__ */ new Float64Array(0);
function createCoasterTrack({ buildCoasterTrackMesh, packCoasterTrack, quadIndex, coasterTrackVertexShader, COASTER_TRACK_FS, map, maplibregl, HOME, paths, byId, colors, geom, coasterProfile, coasterAt, coasterRises, loopD, corkOf, rolled, CORK_HEART, edgeOffset, hexRGB, coasterBodyPx, cityViaduct, PHONE, trainFrameSoon, isCoaster, isRaised, getSelected, getJourney = () => null }) {
	const RAIL_LEAD = 12;
	const TRACK_BYTES = PHONE ? PARK_DEFAULTS.performance.phoneTrackBytes : PARK_DEFAULTS.performance.trackBytes;
	class CoasterTrack {
		ibo = null;
		quadN = 0;
		init(gl) {
			const vs = coasterTrackVertexShader(CORK_HEART), fs = COASTER_TRACK_FS;
			const sh = (t, src) => {
				const x = gl.createShader(t);
				gl.shaderSource(x, src);
				gl.compileShader(x);
				if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x));
				return x;
			};
			this.p = gl.createProgram();
			gl.attachShader(this.p, sh(gl.VERTEX_SHADER, vs));
			gl.attachShader(this.p, sh(gl.FRAGMENT_SHADER, fs));
			gl.linkProgram(this.p);
			this.attr = Object.fromEntries([
				"a_pg",
				"a_r",
				"a_hs",
				"a_zc",
				"a_f",
				"a_u",
				"a_off"
			].map((n) => [n, gl.getAttribLocation(this.p, n)]));
			this.uni = Object.fromEntries([
				"u_matrix",
				"u_unit",
				"u_lane",
				"u_body",
				"u_girder",
				"u_post",
				"u_spine",
				"u_concrete",
				"u_rail",
				"u_bed",
				"u_size",
				"u_detail",
				"u_fade",
				"u_alpha",
				"u_route",
				"u_dim",
				"u_veil",
				"u_far",
				"u_band"
			].map((n) => [n, gl.getUniformLocation(this.p, n)]));
			this.gl = gl;
			this.M = /* @__PURE__ */ new Float32Array(16);
			this.cache = /* @__PURE__ */ new Map();
			this.O = maplibregl.MercatorCoordinate.fromLngLat(HOME.center);
			const seen = /* @__PURE__ */ new Set();
			this.edges = [];
			for (const [line, chunks] of Object.entries(paths)) for (const ids of chunks) for (let i = 1; i < ids.length; i++) {
				const lo = Math.min(ids[i - 1], ids[i]), hi = Math.max(ids[i - 1], ids[i]), id = `${line}:${lo}:${hi}`;
				if (seen.has(id) || !byId.has(lo) || !byId.has(hi)) continue;
				seen.add(id);
				this.edges.push({
					id,
					line,
					lo,
					hi
				});
			}
			this.bulbRgb = /* @__PURE__ */ new Uint8Array(0);
			this.begin();
		}
		begin() {
			const wait = this.prep?.wait ?? [];
			this.prep = {
				stage: 0,
				i: 0,
				list: [],
				cols: /* @__PURE__ */ new Map(),
				grid: /* @__PURE__ */ new Map(),
				order: [...this.edges].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
				out: [],
				rgb: [],
				wait
			};
		}
		step(ms) {
			const P = this.prep;
			if (!P) return true;
			const timed = ms < Infinity, t0 = timed ? performance.now() : 0;
			for (;;) {
				if (P.i >= this.edges.length) {
					if (++P.stage > 2) break;
					P.i = 0;
					continue;
				}
				if (P.stage === 0) this.edgePieces(this.edges[P.i++], P.list);
				else if (P.stage === 1) this.edgeColumns(P.order[P.i++], P);
				else this.edgeBulbs(this.edges[P.i++], P);
				if (timed && !(P.stage === 2 && P.i >= this.edges.length) && performance.now() - t0 >= ms) return false;
			}
			this.free(this.gl);
			this.list = P.list;
			this.cols = P.cols;
			this.bulbRgb = new Uint8Array(P.rgb);
			this.bulbPts = new Float64Array(P.out);
			this.prep = null;
			for (const done of P.wait) done();
			return true;
		}
		ready() {
			const P = this.prep;
			return P ? new Promise((done) => {
				P.wait.push(done);
			}) : null;
		}
		pieces() {
			this.step(Infinity);
			return this.list ?? [];
		}
		edgePieces(e, list) {
			const g = geom(e.line, e.lo, e.hi), mu = g.pts[0].meterInMercatorCoordinateUnits(), k = Math.max(1, Math.round(g.total / mu / 400)), H = coasterProfile(e.line, e.lo, e.hi);
			for (let j = 0; j < k; j++) {
				const s0 = g.total * j / k, s1 = g.total * (j + 1) / k;
				let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, top = 0;
				for (let i = Math.floor(j / k * H.n); i <= Math.min(H.n, Math.ceil((j + 1) / k * H.n)); i++) top = Math.max(top, H.h[i]);
				const pad = (70 + top * 1.5) * mu;
				for (let i = 0; i < g.pts.length; i++) {
					if (i + 1 < g.pts.length && g.cum[i + 1] < s0) continue;
					if (i && g.cum[i - 1] > s1) break;
					const q = g.pts[i];
					x0 = Math.min(x0, q.x);
					y0 = Math.min(y0, q.y);
					x1 = Math.max(x1, q.x);
					y1 = Math.max(y1, q.y);
				}
				list.push({
					id: `${e.id}:${j}`,
					e,
					s0,
					s1,
					box: [
						x0 - pad,
						y0 - pad,
						x1 + pad,
						y1 + pad
					]
				});
			}
		}
		sampler(e) {
			const g = geom(e.line, e.lo, e.hi);
			const ground = (s) => {
				let i = 1, j = g.pts.length - 1;
				while (i < j) {
					const m = i + j >> 1;
					if (g.cum[m] < s) i = m + 1;
					else j = m;
				}
				const A = g.pts[i - 1], B = g.pts[i], u = Math.max(0, Math.min(1, (s - g.cum[i - 1]) / (g.cum[i] - g.cum[i - 1] || 1))), l = Math.hypot(B.x - A.x, B.y - A.y) || 1;
				return {
					x: A.x + (B.x - A.x) * u,
					y: A.y + (B.y - A.y) * u,
					fx: (B.x - A.x) / l,
					fy: (B.y - A.y) / l
				};
			};
			return (s) => {
				const [sg, h, , roll, up, ox, oy] = coasterAt(e.line, e.lo, e.hi, s), q = ground(sg);
				q.x += ox;
				q.y += oy;
				q.h = h;
				q.up = up;
				q.roll = roll;
				q.loop = sg !== s || roll !== 0 || !!(g.spiral && s > g.spiral.r0 && s < g.spiral.r1);
				return q;
			};
		}
		columns() {
			this.step(Infinity);
			return this.cols ?? /* @__PURE__ */ new Map();
		}
		edgeColumns(e, { cols, grid }) {
			const cell = COL_CLEAR, key = (x, y) => Math.floor(x / cell) + "," + Math.floor(y / cell);
			const g = geom(e.line, e.lo, e.hi), mu = g.pts[0].meterInMercatorCoordinateUnits(), pos = this.sampler(e), list = [];
			cols.set(e.id, list);
			const near = (q) => {
				const X = q.x / mu, Y = q.y / mu, ix = Math.floor(X / cell), iy = Math.floor(Y / cell);
				for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const c of grid.get(ix + dx + "," + (iy + dy)) || []) if (c.line !== e.line && Math.hypot(c.X - X, c.Y - Y) < COL_CLEAR) return true;
				return false;
			};
			for (let s = 0; s < g.total;) {
				const q = pos(s);
				if (q.up < 3 * mu || q.loop || near(q)) {
					s += 10 * mu;
					continue;
				}
				list.push(s);
				const X = q.x / mu, Y = q.y / mu, k = key(X, Y);
				if (!grid.has(k)) grid.set(k, []);
				grid.get(k).push({
					X,
					Y,
					line: e.line
				});
				const h = q.h / mu;
				s += (h < 30 ? COL_SPAN : h < COL_AFRAME ? 80 : 100) * mu;
			}
		}
		bulbs() {
			return this.bulbPts ?? NO_BULBS;
		}
		raised() {
			return isRaised();
		}
		edgeBulbs(e, { out, rgb }) {
			const g = geom(e.line, e.lo, e.hi), mu = g.pts[0].meterInMercatorCoordinateUnits(), pos = this.sampler(e), v = parseInt((colors[e.line] || "#888888").slice(1), 16);
			for (let s = BULB_EVERY * mu / 2; s < g.total; s += BULB_EVERY * mu) {
				const q = pos(s);
				if (q.up < 6 * mu || q.loop) continue;
				out.push(q.x, q.y, q.h - 3 * mu);
				rgb.push(v >> 16 & 255, v >> 8 & 255, v & 255);
			}
		}
		piece(c, lvl, detail = false) {
			const ck = c.id + ":" + lvl + (detail ? "f" : "");
			let a = this.cache.get(ck);
			if (a) return a;
			const e = c.e, g = geom(e.line, e.lo, e.hi), mu = g.pts[0].meterInMercatorCoordinateUnits(), col = hexRGB(colors[e.line] || "#888888"), eo = edgeOffset(e.line, e.lo, e.hi), O = this.O;
			const pos = this.sampler(e);
			const at = (s) => {
				const q = pos(s), A = pos(Math.max(0, s - .5 * mu)), B = pos(Math.min(g.total, s + .5 * mu));
				let F = [
					B.x - A.x,
					B.y - A.y,
					B.h - A.h
				];
				const l = Math.hypot(...F) || 1;
				F = F.map((c) => c / l);
				const R = [-q.fy, q.fx], [, U] = rolled(R, F, q.roll);
				return {
					x: q.x - O.x,
					y: q.y - O.y,
					h: q.h,
					R,
					F,
					U,
					G: [
						q.fx,
						q.fy,
						0
					],
					loop: q.loop,
					roll: q.roll
				};
			};
			const parts = [];
			for (const [a, b] of coasterRises(e.line, e.lo, e.hi)) {
				const r0 = Math.max(c.s0, (a - RAIL_LEAD) * mu), r1 = Math.min(c.s1, (b + RAIL_LEAD) * mu);
				if (r1 - r0 < mu) continue;
				const fine = Math.min(lvl, 16), S = [r0], n = Math.max(1, Math.ceil(g.total / (fine * mu)));
				for (let i = Math.ceil(r0 / g.total * n); i <= n; i++) {
					const x = g.total * i / n;
					if (x >= r1) break;
					if (x > r0) S.push(x);
				}
				S.push(r1);
				const dense = [];
				if (loopD(g.total / mu, e.lo, e.hi, e.line)) {
					const D = loopD(g.total / mu, e.lo, e.hi, e.line) * mu;
					dense.push([
						g.total / 2 - D / 2,
						D,
						1
					]);
				}
				const C = corkOf(g.total / mu, e.lo, e.hi, e.line);
				if (C) dense.push([
					C[0] * mu,
					C[1] * mu,
					C[2]
				]);
				for (const [s0, D, T] of dense) {
					const m = Math.max(24, 768 / lvl | 0) * T;
					for (let i = 1; i < m; i++) {
						const x = s0 + D * i / m;
						if (x > r0 && x < r1) S.push(x);
					}
				}
				if (dense.length) S.sort((p, q) => p - q);
				let P = S.map((s) => Object.assign(at(s), { s }));
				if (lvl > fine) {
					const tol = lvl / 40 * mu, K = [P[0]];
					let k = 0;
					const off = (A, B, Q) => {
						const dx = B.x - A.x, dy = B.y - A.y, dh = B.h - A.h, l2 = dx * dx + dy * dy + dh * dh || 1, u = Math.max(0, Math.min(1, ((Q.x - A.x) * dx + (Q.y - A.y) * dy + (Q.h - A.h) * dh) / l2));
						return Math.hypot(A.x + dx * u - Q.x, A.y + dy * u - Q.y, A.h + dh * u - Q.h);
					};
					for (let j = k + 2; j < P.length; j++) {
						let bad = P[j].loop !== P[k].loop || !!P[j - 1].roll;
						for (let i = k + 1; i < j && !bad; i++) bad = off(P[k], P[j], P[i]) > tol;
						if (bad) {
							k = j - 1;
							K.push(P[k]);
						}
					}
					K.push(P[P.length - 1]);
					P = K;
				}
				parts.push(buildCoasterTrackMesh({
					points: P,
					at,
					columns: this.columns().get(e.id) || [],
					s0: r0,
					s1: r1,
					mu,
					offset: eo,
					lvl,
					color: col,
					fine: detail
				}));
			}
			let o = 0;
			for (const q of parts) o += q.length;
			const out = new Float32Array(o);
			o = 0;
			for (const q of parts) {
				out.set(q, o);
				o += q.length;
			}
			if (!o) {
				a = {
					b: null,
					n: 0
				};
				this.cache.set(ck, a);
				return a;
			}
			const gl = this.gl, b = gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, b);
			gl.bufferData(gl.ARRAY_BUFFER, packCoasterTrack(out), gl.STATIC_DRAW);
			a = {
				b,
				n: o / 22,
				off: eo
			};
			this.quads(gl, a.n / 6);
			this.cache.set(ck, a);
			this.bytes = (this.bytes || 0) + o * 4;
			return a;
		}
		use(gl, M, z) {
			const MT = this.M;
			MT.set(M);
			for (let r = 0; r < 4; r++) MT[12 + r] = M[r] * this.O.x + M[4 + r] * this.O.y + M[12 + r];
			gl.useProgram(this.p);
			gl.uniformMatrix4fv(this.uni.u_matrix, false, MT);
			gl.uniform1f(this.uni.u_unit, 1 / (512 * 2 ** z));
			{
				const deck = cityViaduct.deck(z, coasterBodyPx(z));
				gl.uniform1f(this.uni.u_lane, deck.lane);
				gl.uniform1f(this.uni.u_body, deck.body);
			}
			const pal = PARK_DEFAULTS.palette[document.documentElement.dataset.theme === "dark" ? "dark" : "light"], dims = trackMetrics(z);
			gl.uniform3fv(this.uni.u_post, hexRGB(pal.ivory));
			gl.uniform3fv(this.uni.u_spine, hexRGB(pal.teal));
			gl.uniform3fv(this.uni.u_concrete, hexRGB(pal.concrete));
			const vc = SEOUL_CITY_STYLE.viaduct.colors[document.documentElement.dataset.theme === "dark" ? "dark" : "light"];
			gl.uniform3fv(this.uni.u_rail, hexRGB(vc.rail));
			gl.uniform3fv(this.uni.u_bed, hexRGB(vc.bed));
			gl.uniform4f(this.uni.u_size, dims.rail, dims.spineWidth, dims.spineDepth, dims.post);
			gl.uniform1f(this.uni.u_girder, dims.girder);
			gl.uniform3f(this.uni.u_detail, dims.tie, zoomFade(z, PARK_DEFAULTS.lod.ties), zoomFade(z, PARK_DEFAULTS.lod.detail));
			const cv = gl.canvas;
			gl.uniform4f(this.uni.u_fade, PARK_DEFAULTS.fine.crossEveryM / dims.mpp, cv.clientWidth / 2, cv.clientHeight / 2, PARK_DEFAULTS.fine.fadePx);
			gl.disable(gl.CULL_FACE);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.enable(gl.DEPTH_TEST);
		}
		quads(gl, n) {
			if (n <= this.quadN) return;
			this.quadN = Math.max(n, this.quadN * 2, 4096);
			this.ibo ??= gl.createBuffer();
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
			gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, quadIndex(this.quadN), gl.STATIC_DRAW);
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
		}
		ptrs(gl) {
			const ptr = (n, size, type, unit, off) => {
				gl.enableVertexAttribArray(this.attr[n]);
				gl.vertexAttribPointer(this.attr[n], size, type, unit, 48, off);
			};
			ptr("a_pg", 4, gl.FLOAT, false, 0);
			ptr("a_r", 2, gl.SHORT, true, 16);
			ptr("a_f", 3, gl.SHORT, true, 20);
			ptr("a_u", 3, gl.SHORT, true, 26);
			ptr("a_hs", 4, gl.HALF_FLOAT, false, 32);
			ptr("a_zc", 4, gl.HALF_FLOAT, false, 40);
		}
		free(gl) {
			for (const a of this.cache.values()) if (a.b) gl.deleteBuffer(a.b);
			this.cache.clear();
			this.bytes = 0;
			if (this.ibo) gl.deleteBuffer(this.ibo);
			this.ibo = null;
			this.quadN = 0;
		}
		render(gl, M, occlude) {
			const z = map.getZoom();
			if (!isCoaster()) {
				if (this.cache?.size) this.free(gl);
				return;
			}
			if (z < 12.5) return;
			if (!this.p) this.init(gl);
			if (this.stale) {
				this.stale = false;
				this.begin();
			}
			const hold = !!this.prep && !this.step(PREP_MS);
			if (hold) {
				trainFrameSoon(16);
				if (!this.list) return;
			}
			if (!isRaised()) return;
			const view = map.getBounds(), lo = maplibregl.MercatorCoordinate.fromLngLat(view.getSouthWest()), hi = maplibregl.MercatorCoordinate.fromLngLat(view.getNorthEast()), w = hi.x - lo.x;
			const inside = (c, pad) => {
				const [x0, y0, x1, y1] = c.box;
				return !(x1 < lo.x - pad || x0 > hi.x + pad || y0 > lo.y + pad || y1 < hi.y - pad);
			};
			const sel = getSelected(), mine = (hold ? this.list : this.pieces()).filter((c) => sel === "all" || c.e.line === sel), vis = mine.filter((c) => inside(c, w * .1));
			const mpp = 40075016.686 * Math.cos(37.5 * Math.PI / 180) / (512 * 2 ** z), lvl = 8 * 2 ** Math.max(0, Math.ceil(Math.log2(6 * mpp / 8)));
			const t0 = performance.now(), draw = [], LV = [
				8,
				16,
				32,
				64,
				128,
				256
			], near = [
				lvl * 2,
				lvl / 2,
				lvl * 4,
				lvl / 4,
				...LV
			];
			let pending = false;
			const frame = this.frame = (this.frame || 0) + 1, hit = (k) => {
				const a = this.cache.get(k);
				if (a) {
					this.cache.delete(k);
					this.cache.set(k, a);
					a.f = frame;
				}
				return a;
			};
			const fine = lvl === 8 && zoomFade(z, PARK_DEFAULTS.lod.detail) > 0, now = lvl + (fine ? "f" : "");
			for (const c of vis) {
				const a = hit(c.id + ":" + now);
				if (a) {
					draw.push([a, c.e.id]);
					continue;
				}
				if (hold) {
					let b = null;
					for (const l of [
						lvl,
						lvl + "f",
						...near
					]) if (b = hit(c.id + ":" + l)) break;
					if (b) draw.push([b, c.e.id]);
					continue;
				}
				if (performance.now() - t0 < 4) {
					draw.push([this.piece(c, lvl, fine), c.e.id]);
					continue;
				}
				pending = true;
				let b = null;
				for (const l of [
					lvl,
					lvl + "f",
					...near
				]) if (b = hit(c.id + ":" + l)) break;
				if (!b && performance.now() - t0 < 12) b = this.piece(c, lvl, fine);
				if (b) draw.push([b, c.e.id]);
			}
			if (!hold && !pending && (this.bytes || 0) < TRACK_BYTES * .8) {
				for (const [l, pad] of [[lvl * 2, w * .6], [lvl / 2, 0]]) if (LV.includes(l)) for (const c of mine) {
					if (!inside(c, pad) || this.cache.has(c.id + ":" + l)) continue;
					if (performance.now() - t0 >= 4) {
						pending = true;
						break;
					}
					this.piece(c, l);
				}
			}
			if (pending) trainFrameSoon(16);
			for (const [a] of draw) a.f = frame;
			for (const [k, a] of this.cache) {
				if (this.bytes <= TRACK_BYTES || a.f === frame) break;
				if (a.b) gl.deleteBuffer(a.b);
				this.cache.delete(k);
				this.bytes -= a.n * 88;
			}
			if (!draw.length) return;
			this.use(gl, M, z);
			const J = cityViaduct.net?.paths ? cityViaduct.journeyFocus(getJourney()) : null, [d0, d1] = cityViaduct.V.lod.deck;
			gl.uniform1f(this.uni.u_dim, .75 - .25 * Math.max(0, Math.min(1, (z - d0) / (d1 - d0))));
			gl.uniform3fv(this.uni.u_veil, document.documentElement.dataset.theme === "dark" ? [
				.043,
				.047,
				.055
			] : [
				.984,
				.98,
				.957
			]);
			const far = 1 - zoomFade(z, PARK_DEFAULTS.lod.lineTop), V = cityViaduct.V;
			gl.uniform1f(this.uni.u_far, far);
			const W = cityViaduct.deck(z, coasterBodyPx(z));
			gl.uniform3f(this.uni.u_band, far, W.lane + W.body * .5 + V.marginPx, V.deckThicknessM / mpp);
			let was = -1;
			const each = () => {
				for (const [a, id] of draw) {
					if (!a.n) continue;
					const r = !J ? 0 : J.edges.has(id) ? 1 : 2;
					if (r !== was) {
						gl.uniform1f(this.uni.u_route, r);
						was = r;
					}
					gl.bindBuffer(gl.ARRAY_BUFFER, a.b);
					this.ptrs(gl);
					gl.vertexAttrib1f(this.attr.a_off, a.off);
					gl.drawElements(gl.TRIANGLES, a.n, gl.UNSIGNED_INT, 0);
				}
			};
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
			gl.disable(gl.CULL_FACE);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.enable(gl.DEPTH_TEST);
			if (occlude) {
				gl.depthMask(false);
				gl.depthFunc(gl.GREATER);
				gl.uniform1f(this.uni.u_alpha, occlude);
				each();
			}
			gl.depthMask(true);
			gl.depthFunc(gl.LEQUAL);
			gl.uniform1f(this.uni.u_alpha, 1);
			each();
			gl.depthMask(false);
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
			for (const n of Object.keys(this.attr)) gl.disableVertexAttribArray(this.attr[n]);
		}
	}
	return new CoasterTrack();
}
export { createCoasterTrack };
