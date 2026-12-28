import { wirePaper } from "../lib/paper_grain.mjs";
import { lookFont, shaderLook, styledShaders } from "../lib/shader_look.mjs";
// web/map/platform.mts
var NAME_PX = 40;
var NAME_ROW = 50;
var QUAD_CORNERS = [
	[-1, -1],
	[1, -1],
	[1, 1],
	[-1, -1],
	[1, 1],
	[-1, 1]
];
var StationNameLayer = class {
	constructor(deps) {
		this.d = deps;
		this.id = "station-names";
		this.type = "custom";
		this.renderingMode = "3d";
		this.atlasKey = "";
		this.look = shaderLook();
		this.built = null;
		this.lastZoom = NaN;
	}
	onAdd(map, gl) {
		this.map = map;
		this.built = null;
		this.program(gl);
		this.b = gl.createBuffer();
		this.tex = gl.createTexture();
	}
	program(gl) {
		const vs = `#version 300 es
in vec2 a_px;in vec2 a_local;in vec2 a_size;in vec4 a_uv;in vec3 a_color;in vec2 a_tw;
uniform mat4 u_matrix;out vec2 v_local;out vec2 v_size;out vec4 v_uv;out vec3 v_color;out vec2 v_tw;
// a_px: mercator position relative to the view centre (drawn on the ground, so pitch and bearing apply)
void main(){v_local=a_local;v_size=a_size;v_uv=a_uv;v_color=a_color;v_tw=a_tw;gl_Position=u_matrix*vec4(a_px,0.,1.);}`;
		const fs = `#version 300 es
precision highp float;in vec2 v_local;in vec2 v_size;in vec4 v_uv;in vec3 v_color;in vec2 v_tw;uniform sampler2D u_tex;uniform float u_dpr;uniform float u_dark;uniform float u_alpha;out vec4 o;
void main(){
  // 연결된 승강장 리본: 누적 거리와 폭으로 바깥 가장자리만 부드럽게 처리해요.
  if(v_tw.x<-3.5){float r=min(v_size.y*.12,v_size.x*.5);vec2 q=abs(v_local)-(v_size*.5-r);
    float sd=length(max(q,0.))+min(max(q.x,q.y),0.)-r,aa=max(fwidth(sd),1e-3),c=clamp(.5-sd/aa,0.,1.);
    if(c<=0.)discard;o=vec4(v_color*c,c)*u_alpha;return;}
  // v_tw.x: >0 name cell, 0 box, -1 exit passage (solid line colour), -3 its white casing, -2 soft shadow (size includes 6px blur)
  if(v_tw.x<-1.5){vec2 hs=v_size*.5-6.,q=abs(v_local)-(hs-min(hs.y,hs.x));float sd=length(max(q,0.))+min(max(q.x,q.y),0.)-min(hs.y,hs.x);
    float a=(1.-smoothstep(-2.,6.,sd))*mix(.16,.4,u_dark);if(a<=0.)discard;o=vec4(0.,0.,0.,a)*u_alpha;return;}
  if(v_tw.x<-.5){vec2 hs=v_size*.5,q=abs(v_local)-(hs-hs.y);float sd=length(max(q,0.))-hs.y+min(max(q.x,q.y),0.),aa=max(fwidth(sd),1e-3),c=clamp(.5-sd/aa,0.,1.);if(c<=0.)discard;
    vec3 col=v_tw.x<-2.5?mix(vec3(1.),vec3(.12,.17,.2),u_dark):v_color;o=vec4(col*c,c)*u_alpha;return;}
  // rounded rectangle: white fill, line-colour border, dark name
  float r=abs(v_size.x-v_size.y)<.5?v_size.x*.5:min(v_size.y*(v_tw.x>0.?.32:.12),v_size.x*.5),border=(abs(v_size.x-v_size.y)<.5?1.8:2.2)*u_dpr;   // square box → dot
  vec2 q=abs(v_local)-(v_size*.5-r);float sd=length(max(q,0.))+min(max(q.x,q.y),0.)-r;
  float aa=max(fwidth(sd),1e-3),cover=clamp(.5-sd/aa,0.,1.);if(cover<=0.)discard;
  vec3 fill=mix(vec3(1.),vec3(.12,.17,.2),u_dark),ink=mix(vec3(.11,.17,.19),vec3(.93,.96,.97),u_dark);   // dark mode: dark box, light name
  vec3 col=v_tw.x>0.?mix(fill,v_color,smoothstep(-border-aa,-border+aa,sd)):v_color;   // platform: solid line colour, set into the map
  if(v_tw.x>0.){vec2 t=(v_local+v_tw*.5)/v_tw;   // v_tw = text cell size (width, font × row ratio)
    if(t.x>0.&&t.x<1.&&t.y>0.&&t.y<1.){float a=texture(u_tex,vec2(mix(v_uv.x,v_uv.z,t.x),mix(v_uv.y,v_uv.w,t.y))).a;col=mix(col,ink,a);}}
  o=vec4(col*cover,cover)*u_alpha;   // premultiplied; faded behind a 길찾기 route
}`;
		const sh = (type, src) => {
			const x = gl.createShader(type);
			gl.shaderSource(x, src);
			gl.compileShader(x);
			if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x));
			return x;
		};
		const styled = styledShaders("platform", vs, fs);
		this.look = shaderLook();
		this.p = gl.createProgram();
		gl.attachShader(this.p, sh(gl.VERTEX_SHADER, styled.vs));
		gl.attachShader(this.p, sh(gl.FRAGMENT_SHADER, styled.fs));
		gl.linkProgram(this.p);
		wirePaper(gl, this.p);
		if (!gl.getProgramParameter(this.p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(this.p));
		this.attr = Object.fromEntries([
			"a_px",
			"a_local",
			"a_size",
			"a_uv",
			"a_color",
			"a_tw"
		].map((n) => [n, gl.getAttribLocation(this.p, n)]));
		this.uni = Object.fromEntries([
			"u_matrix",
			"u_tex",
			"u_dpr",
			"u_dark",
			"u_alpha"
		].map((n) => [n, gl.getUniformLocation(this.p, n)]));
	}
	buildAtlas(gl) {
		const labels = this.d.getLabels(), { document } = this.d;
		if (labels === this.atlasOf) return;
		this.atlasOf = labels;
		const texts = [...new Set(labels.map((l) => l.text))], key = texts.join("|");
		if (key === this.atlasKey) return;
		this.atlasKey = key;
		const c = document.createElement("canvas"), ctx = c.getContext("2d"), W = 2048;
		ctx.font = `700 ${NAME_PX}px "Noto Sans KR",sans-serif`;
		let x = 0, y = 0;
		const pos = /* @__PURE__ */ new Map();
		for (const t of texts) {
			const w = Math.ceil(ctx.measureText(t).width) + 4;
			if (x + w > W) {
				x = 0;
				y += NAME_ROW;
			}
			pos.set(t, [
				x,
				y,
				w
			]);
			x += w;
		}
		c.width = W;
		c.height = Math.max(NAME_ROW, y + NAME_ROW);
		ctx.font = `700 ${NAME_PX}px "Noto Sans KR",sans-serif`;
		ctx.textBaseline = "middle";
		ctx.fillStyle = "#000";
		for (const [t, [px, py]] of pos) ctx.fillText(t, px + 2, py + NAME_ROW / 2);
		this.uv = new Map([...pos].map(([t, [px, py, w]]) => [t, [
			px / W,
			py / c.height,
			(px + w) / W,
			(py + NAME_ROW) / c.height,
			(w - 4) / NAME_PX
		]]));
		gl.bindTexture(gl.TEXTURE_2D, this.tex);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	}
	layout(z, pointsOnly, box, ox, oy, bright) {
		const { map, maplibregl, stationRects, exitCol, cityViaduct, colors, hexRGB3, stationWidthPx, platformPx, PLATFORM_SCALE, closestPlatformPoint, platformStroke, EXIT_MINZOOM, EXIT_MAX_M, EXIT_PASSAGES } = this.d;
		const selected = this.d.getSelected(), exits = this.d.getExits(), kind = this.d.getTrack().kind, unit = 1 / (512 * 2 ** z), hgt = stationWidthPx(z);
		let data = this.verts ??= /* @__PURE__ */ new Float32Array(23040), used = 0;
		const room = (more) => {
			if (used + more > data.length) {
				const next = new Float32Array(Math.max(data.length * 2, used + more));
				next.set(data);
				data = this.verts = next;
			}
		};
		const quad = (cx, cy, ax, ay, bw, h, uv, col, tw, th) => {
			const nx = -ay, ny = ax, hw = bw / 2, hh = h / 2;
			room(90);
			for (const [sx, sy] of QUAD_CORNERS) {
				const lx = sx * hw, ly = sy * hh;
				data[used] = cx - ox + (ax * lx + nx * ly) * unit;
				data[used + 1] = cy - oy + (ay * lx + ny * ly) * unit;
				data[used + 2] = lx;
				data[used + 3] = ly;
				data[used + 4] = bw;
				data[used + 5] = h;
				data[used + 6] = uv[0];
				data[used + 7] = uv[1];
				data[used + 8] = uv[2];
				data[used + 9] = uv[3];
				data[used + 10] = col[0];
				data[used + 11] = col[1];
				data[used + 12] = col[2];
				data[used + 13] = tw;
				data[used + 14] = th;
				used += 15;
			}
		};
		const dot = Math.max(7, Math.min(10, hgt * .55));
		const geo = /* @__PURE__ */ new Map();
		const shown = /* @__PURE__ */ new Set();
		for (const [k, r] of stationRects) {
			const cut = r.id === void 0 ? k.lastIndexOf(":") : 0, line = r.line ??= k.slice(0, cut), id = r.id ??= k.slice(cut + 1);
			if (selected !== "all" && line !== selected) continue;
			if (!r.box) {
				let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
				for (const c of r.coords) {
					const m = maplibregl.MercatorCoordinate.fromLngLat(c);
					x0 = Math.min(x0, m.x);
					x1 = Math.max(x1, m.x);
					y0 = Math.min(y0, m.y);
					y1 = Math.max(y1, m.y);
				}
				r.box = [
					x0,
					y0,
					x1,
					y1
				];
			}
			const [x0, y0, x1, y1] = r.box;
			if (!(x1 < box[0] || x0 > box[2] || y0 > box[3] || y1 < box[1])) shown.add(id);
		}
		for (const [k, r] of stationRects) {
			const line = r.line, id = r.id;
			if (selected !== "all" && line !== selected) continue;
			if (!shown.has(id)) continue;
			const m0 = maplibregl.MercatorCoordinate.fromLngLat(r.coords[0]), m1 = maplibregl.MercatorCoordinate.fromLngLat(r.coords[r.coords.length - 1]);
			let ax = m1.x - m0.x, ay = m1.y - m0.y;
			const lenU = Math.hypot(ax, ay) || 1e-12;
			ax /= lenU;
			ay /= lenU;
			const mid = r.center ? maplibregl.MercatorCoordinate.fromLngLat(r.center) : null, cx = (mid?.x ?? (m0.x + m1.x) / 2) - ay * r.offset * unit, cy = (mid?.y ?? (m0.y + m1.y) / 2) + ax * r.offset * unit;
			const col = hexRGB3(colors[line] || "#52646a"), h = platformPx(r, hgt) * PLATFORM_SCALE, len = lenU / unit;
			const p0 = map.project(r.coords[0]), flip = map.project(r.coords[r.coords.length - 1]).x < p0.x ? -1 : 1;
			let points = r.center ? r.coords.map((c) => maplibregl.MercatorCoordinate.fromLngLat(c)) : null;
			if (points && r.offset) {
				const P = points, o = r.offset * unit;
				points = P.map((p, i) => {
					const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-12;
					return {
						x: p.x - dy / d * o,
						y: p.y + dx / d * o
					};
				});
			}
			let reach = null;
			if (points && r.reach) {
				const q = maplibregl.MercatorCoordinate.fromLngLat(r.reach), a = points[0], b = points[points.length - 1];
				reach = [Math.hypot(q.x - a.x, q.y - a.y) < Math.hypot(q.x - b.x, q.y - b.y) ? a : b, q];
			}
			geo.set(k, {
				points,
				reach,
				cx,
				cy,
				ax: ax * flip,
				ay: ay * flip,
				len,
				h,
				col,
				id
			});
		}
		if (!pointsOnly && z >= EXIT_MINZOOM) {
			const byStation = /* @__PURE__ */ new Map();
			for (const g of geo.values()) {
				if (!byStation.has(g.id)) byStation.set(g.id, []);
				byStation.get(g.id).push(g);
			}
			const w = Math.max(3, Math.min(5, hgt * .18)), pass = [];
			for (const [id, boxes] of byStation) for (const [lon, lat] of exits[id] || []) {
				if (kind === "viaduct" && cityViaduct.hasStair(id, lon, lat)) continue;
				const e = maplibregl.MercatorCoordinate.fromLngLat([lon, lat]);
				let best = null;
				for (const g of boxes) {
					if (g.points) {
						const foot = closestPlatformPoint(e, g.points);
						if (foot && (!best || foot.distance / unit < best.d)) best = {
							sx: foot.x,
							sy: foot.y,
							d: foot.distance / unit,
							g
						};
						const rf = g.reach && closestPlatformPoint(e, g.reach);
						if (rf && (!best || rf.distance / unit < best.d)) best = {
							sx: rf.x,
							sy: rf.y,
							d: rf.distance / unit,
							g,
							via: Math.hypot(rf.x - g.reach[0].x, rf.y - g.reach[0].y) / unit
						};
						continue;
					}
					const rx = (e.x - g.cx) / unit, ry = (e.y - g.cy) / unit, half = Math.max(0, (Math.max(g.len, g.h) - g.h) / 2), t = Math.max(-half, Math.min(half, rx * g.ax + ry * g.ay));
					const sx = g.cx + g.ax * t * unit, sy = g.cy + g.ay * t * unit, d = Math.hypot(e.x - sx, e.y - sy) / unit;
					if (!best || d < best.d) best = {
						sx,
						sy,
						d,
						g
					};
				}
				if (best) exitCol.set(lon + "," + lat, best.g.col);
				if (best?.via != null && best.d * unit * 40075016.686 * Math.cos(lat * Math.PI / 180) <= EXIT_MAX_M) best.g.reachUsed = Math.max(best.g.reachUsed || 0, best.via);
				if (!best || best.d * unit * 40075016.686 * Math.cos(lat * Math.PI / 180) > EXIT_MAX_M || best.d < best.g.h / 2) continue;
				if (best.g.points && best.via != null) {
					pass.push([
						(best.sx + e.x) / 2,
						(best.sy + e.y) / 2,
						(e.x - best.sx) / unit / best.d,
						(e.y - best.sy) / unit / best.d,
						best.d + w,
						w,
						best.g.col
					]);
					continue;
				}
				if (best.g.points) {
					const foot = closestPlatformPoint(e, best.g.points), d = foot?.distance / unit;
					if (!foot || d < best.g.h / 2) continue;
					pass.push([
						(foot.x + e.x) / 2,
						(foot.y + e.y) / 2,
						(e.x - foot.x) / unit / d,
						(e.y - foot.y) / unit / d,
						d + w,
						w,
						best.g.col
					]);
					continue;
				}
				const g = best.g, t = ((e.x - g.cx) * g.ax + (e.y - g.cy) * g.ay) / unit, half = Math.max(0, (Math.max(g.len, g.h) - g.h) / 2);
				if (Math.abs(t) > half) {
					const side = t > 0 ? 1 : -1;
					g.trunk = g.trunk || {};
					g.trunk[side] = Math.max(g.trunk[side] || half, Math.abs(t));
				}
				const sx = g.cx + g.ax * t * unit, sy = g.cy + g.ay * t * unit, d = Math.hypot(e.x - sx, e.y - sy) / unit;
				if (d < g.h / 2) continue;
				pass.push([
					(sx + e.x) / 2,
					(sy + e.y) / 2,
					(e.x - sx) / unit / d,
					(e.y - sy) / unit / d,
					d + w,
					w,
					g.col
				]);
			}
			for (const g of geo.values()) if (g.reachUsed) {
				const [a, q] = g.reach, l = Math.hypot(q.x - a.x, q.y - a.y) / unit || 1, ux = (q.x - a.x) / unit / l, uy = (q.y - a.y) / unit / l, m = g.reachUsed / 2;
				pass.unshift([
					a.x + ux * m * unit,
					a.y + uy * m * unit,
					ux,
					uy,
					g.reachUsed + w,
					w,
					g.col
				]);
				delete g.reachUsed;
			}
			for (const g of geo.values()) for (const [side, far] of Object.entries(g.trunk || {})) {
				const half = Math.max(0, (Math.max(g.len, g.h) - g.h) / 2), m = (half + far) / 2 * side;
				pass.unshift([
					g.cx + g.ax * m * unit,
					g.cy + g.ay * m * unit,
					g.ax * side,
					g.ay * side,
					far - half + w,
					w,
					g.col
				]);
				delete g.trunk;
			}
			if (EXIT_PASSAGES) {
				for (const [cx, cy, ux, uy, l, ww, col] of pass) quad(cx, cy, ux, uy, l + 3, ww + 3, [
					0,
					0,
					0,
					0
				], col, -3, 0);
				for (const [cx, cy, ux, uy, l, ww, col] of pass) quad(cx, cy, ux, uy, l, ww, [
					0,
					0,
					0,
					0
				], col, -1, 0);
			}
		}
		const ordered = [...geo.values()].filter((g) => !bright?.has(g.id)), lit = bright ? [...geo.values()].filter((g) => bright.has(g.id)) : [];
		let litFrom = -1;
		for (const g of [...ordered, ...lit]) {
			if (litFrom < 0 && lit.length && g === lit[0]) litFrom = used;
			if (pointsOnly) {
				quad(g.cx, g.cy, 1, 0, dot, dot, [
					0,
					0,
					0,
					0
				], g.col, 0, 0);
				continue;
			}
			if (g.points) {
				const stroke = platformStroke(g.points, unit, g.h);
				room(stroke.vertices.length * 15);
				for (const v of stroke.vertices) {
					data[used] = v.x - ox;
					data[used + 1] = v.y - oy;
					data[used + 2] = v.s;
					data[used + 3] = v.t;
					data[used + 4] = stroke.length;
					data[used + 5] = g.h;
					data.fill(0, used + 6, used + 10);
					data[used + 10] = g.col[0];
					data[used + 11] = g.col[1];
					data[used + 12] = g.col[2];
					data[used + 13] = -4;
					data[used + 14] = 0;
					used += 15;
				}
				continue;
			}
			quad(g.cx, g.cy, g.ax, g.ay, Math.max(g.len, g.h), g.h, [
				0,
				0,
				0,
				0
			], g.col, 0, 0);
		}
		return {
			used,
			litFrom
		};
	}
	render(gl, options) {
		const { map, maplibregl, stationRects, matchMedia, document } = this.d;
		const selected = this.d.getSelected(), exits = this.d.getExits(), stationAlpha = this.d.getStationAlpha(), kind = this.d.getTrack().kind, bright = stationAlpha < 1 ? this.d.getBright() : null;
		if (!stationRects.size) return;
		this.buildAtlas(gl);
		const z = map.getZoom(), still = z === this.lastZoom;
		this.lastZoom = z;
		const hide = this.d.getTrack().platformHideZoom;
		if (hide && z >= hide[0] && z < hide[1]) return;
		const pointsOnly = z <= ((this.phone ??= matchMedia("(max-width:720px),(pointer:coarse)")).matches ? 12 : 13);
		const b = map.getBounds(), lo = maplibregl.MercatorCoordinate.fromLngLat(b.getSouthWest()), hi = maplibregl.MercatorCoordinate.fromLngLat(b.getNorthEast()), width = hi.x - lo.x;
		const view = (pad) => [
			lo.x - pad,
			hi.y - pad,
			hi.x + pad,
			lo.y + pad
		];
		const key = [
			z,
			selected,
			exits,
			kind,
			pointsOnly,
			stationRects.size,
			this.d.getRectsVersion?.(),
			bright && [...bright].join()
		], near = view(width * .2), old = this.built;
		let bars = kind !== "viaduct" && this.d.getRectsVersion && old && key.every((value, i) => value === old.key[i]) && near[0] >= old.box[0] && near[1] >= old.box[1] && near[2] <= old.box[2] && near[3] <= old.box[3] ? old : null;
		const fresh = !bars;
		if (!bars) {
			const box = still ? view(width * .6) : near, O = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
			bars = this.built = {
				key,
				box,
				ox: O.x,
				oy: O.y,
				...this.layout(z, pointsOnly, box, O.x, O.y, bright)
			};
		}
		const { used, litFrom, ox, oy } = bars;
		if (!used) return;
		const M = options.defaultProjectionData.mainMatrix, MT = Array.from(M);
		for (let r = 0; r < 4; r++) MT[12 + r] = M[r] * ox + M[4 + r] * oy + M[12 + r];
		if (this.look !== shaderLook()) {
			gl.deleteProgram(this.p);
			this.program(gl);
		}
		gl.useProgram(this.p);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.b);
		if (fresh) gl.bufferData(gl.ARRAY_BUFFER, this.verts.subarray(0, used), gl.DYNAMIC_DRAW);
		const S = 60, ptr = (n, size, off) => {
			gl.enableVertexAttribArray(this.attr[n]);
			gl.vertexAttribPointer(this.attr[n], size, gl.FLOAT, false, S, off * 4);
		};
		ptr("a_px", 2, 0);
		ptr("a_local", 2, 2);
		ptr("a_size", 2, 4);
		ptr("a_uv", 4, 6);
		ptr("a_color", 3, 10);
		ptr("a_tw", 2, 13);
		gl.uniformMatrix4fv(this.uni.u_matrix, false, new Float32Array(MT));
		gl.uniform1f(this.uni.u_dpr, 1);
		gl.uniform1f(this.uni.u_dark, document.documentElement.dataset.theme === "dark" ? 1 : 0);
		gl.uniform1f(this.uni.u_alpha, stationAlpha);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.tex);
		gl.uniform1i(this.uni.u_tex, 0);
		if (kind !== "ground") {
			gl.enable(gl.DEPTH_TEST);
			gl.depthFunc(gl.LEQUAL);
			gl.depthMask(false);
		} else gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.CULL_FACE);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		if (litFrom < 0) {
			gl.drawArrays(gl.TRIANGLES, 0, used / 15);
			return;
		}
		if (litFrom) gl.drawArrays(gl.TRIANGLES, 0, litFrom / 15);
		gl.uniform1f(this.uni.u_alpha, 1);
		gl.drawArrays(gl.TRIANGLES, litFrom / 15, (used - litFrom) / 15);
	}
};
var SEOUL_M_PER_PX = 40075016.686 * Math.cos(37.5665 * Math.PI / 180) / 512;
var PILLAR_PX = [[
	16,
	11,
	22
], [
	18,
	17,
	38
]];
var PILLAR_STYLE = {
	ink: [
		1,
		1,
		1
	],
	inkOnLight: [
		.08,
		.08,
		.08
	],
	cap: 1,
	grey: {
		light: [
			.4,
			.42,
			.44
		],
		dark: [
			.56,
			.59,
			.62
		]
	},
	segs: [[
		0,
		.38,
		"grey"
	], [
		.38,
		1,
		1,
		1
	]]
};
var SPOT_MOVE_M = 30;
var NEAR_SQUARE = [
	[-1, -1],
	[1, -1],
	[1, 1],
	[-1, 1]
];
var GROUP_UNIT = 2 ** -14;
var ExitPillars = class {
	constructor(deps) {
		this.d = deps;
		this.flat = null;
		this.verts = /* @__PURE__ */ new Float32Array(30720);
	}
	init(gl) {
		const vs = `#version 300 es
in vec3 a_pos;in vec2 a_local;in vec3 a_col;in vec3 a_ink;in vec4 a_glyph;in vec4 a_guv;in float a_mode;uniform vec2 u_view;
out vec2 v_local;out vec3 v_col;out vec3 v_ink;flat out vec4 v_glyph;flat out vec4 v_guv;out float v_mode;
void main(){v_local=a_local;v_col=a_col;v_ink=a_ink;v_glyph=a_glyph;v_guv=a_guv;v_mode=a_mode;gl_Position=vec4(a_pos.xy/u_view*vec2(2.,-2.)+vec2(-1.,1.),a_pos.z,1.);}`;
		const fs = `#version 300 es
precision highp float;in vec2 v_local;in vec3 v_col;in vec3 v_ink;flat in vec4 v_glyph;flat in vec4 v_guv;in float v_mode;uniform sampler2D u_tex,u_face;uniform float u_time;out vec4 o;
void main(){
  if(v_mode<.5){float d=length(v_local);float a=(1.-smoothstep(.15,1.,d))*.3;if(a<=0.)discard;o=vec4(0.,0.,0.,a);return;}   // ground shadow
  if(v_mode>2.5&&v_mode<3.5){vec3 t=texture(u_face,mix(v_guv.xy,v_guv.zw,vec2(v_local.x,1.-v_local.y))).rgb;o=vec4(t*v_col,1.);return;}   // 장승 얼굴(아틀라스)
  if(v_mode>3.5&&v_mode<4.5){   // 횃불 불꽃: 아래 둥글고 위로 뾰족, 흔들림(v_ink.x 위상)
    float ph=u_time*7.+v_ink.x,y=v_local.y,x=v_local.x+.18*sin(ph+y*3.)*y,w=(1.-y)*.55+.45*sqrt(max(0.,y))*(1.-y)*1.6;
    float a=1.-smoothstep(w*.75,w,abs(x));a*=smoothstep(0.,.08,y)*(1.-smoothstep(.82+.1*sin(ph*1.3),1.,y));if(a<=.01)discard;
    vec3 c=mix(vec3(1.,.93,.62),vec3(.94,.4,.1),smoothstep(.15,.85,abs(x)/max(w,1e-3)*.6+y*.7));o=vec4(c*a,a);return;}
  if(v_mode>4.5){float d=length(v_local),a=(1.-smoothstep(0.,1.,d))*.42*v_col.r*(.85+.15*sin(u_time*9.+v_ink.x));if(a<=.004)discard;o=vec4(vec3(1.,.62,.28)*a,a*.6);return;}   // 밤 불빛 번짐
  vec3 col=v_col;
  if(v_mode>1.5){vec2 q=(v_local-v_glyph.xy)/(v_glyph.zw-v_glyph.xy);   // the number, printed on this face
    if(all(greaterThanEqual(q,vec2(0.)))&&all(lessThanEqual(q,vec2(1.)))){float a=texture(u_tex,mix(v_guv.xy,v_guv.zw,vec2(q.x,1.-q.y))).a;col=mix(col,v_ink,a);}}
  o=vec4(col,1.);
}`;
		const sh = (t, src) => {
			const x = gl.createShader(t);
			gl.shaderSource(x, src);
			gl.compileShader(x);
			if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x));
			return x;
		};
		const styled = styledShaders("pillar", vs, fs);
		this.look = shaderLook();
		this.p = gl.createProgram();
		gl.attachShader(this.p, sh(gl.VERTEX_SHADER, styled.vs));
		gl.attachShader(this.p, sh(gl.FRAGMENT_SHADER, styled.fs));
		gl.linkProgram(this.p);
		wirePaper(gl, this.p);
		this.attr = Object.fromEntries([
			"a_pos",
			"a_local",
			"a_col",
			"a_ink",
			"a_glyph",
			"a_guv",
			"a_mode"
		].map((n) => [n, gl.getAttribLocation(this.p, n)]));
		this.uView = gl.getUniformLocation(this.p, "u_view");
		this.uTex = gl.getUniformLocation(this.p, "u_tex");
		this.uFace = gl.getUniformLocation(this.p, "u_face");
		this.uTime = gl.getUniformLocation(this.p, "u_time");
		this.b = gl.createBuffer();
		this.tex = gl.createTexture();
		this.gl = gl;
		this.key = "";
		this.atlasOf = null;
	}
	atlas() {
		const exits = this.d.getExits(), { document } = this.d;
		if (exits === this.atlasOf) return;
		this.atlasOf = exits;
		const refs = [...new Set(Object.values(exits).flatMap((l) => l.map((e) => String(e[2]))))].sort(), key = refs.join("|");
		if (key === this.key) return;
		this.key = key;
		const F = 26, ROW = 30, W = 1024, c = document.createElement("canvas"), x = c.getContext("2d");
		x.font = `800 ${F}px ${lookFont() ?? "\"Noto Sans KR\""},system-ui,sans-serif`;
		let px = 0, py = 0;
		const pos = /* @__PURE__ */ new Map();
		for (const r of refs) {
			const w = Math.ceil(x.measureText(r).width) + 4;
			if (px + w > W) {
				px = 0;
				py += ROW;
			}
			pos.set(r, [
				px,
				py,
				w
			]);
			px += w;
		}
		c.width = W;
		c.height = py + ROW;
		x.font = `800 ${F}px ${lookFont() ?? "\"Noto Sans KR\""},system-ui,sans-serif`;
		x.textBaseline = "middle";
		x.textAlign = "center";
		x.fillStyle = "#000";
		for (const [r, [a, b, w]] of pos) x.fillText(r, a + w / 2, b + ROW / 2 + 1);
		this.uv = new Map([...pos].map(([r, [a, b, w]]) => [r, [
			a / W,
			b / c.height,
			(a + w) / W,
			(b + ROW) / c.height,
			w / ROW
		]]));
		const gl = this.gl;
		gl.bindTexture(gl.TEXTURE_2D, this.tex);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	}
	faceAtlas() {
		if (this.faceTex) return;
		const { document } = this.d, c = document.createElement("canvas");
		c.width = 384;
		c.height = 128;
		const x = c.getContext("2d");
		const E = (cx, cy, rx, ry, col, r = 0) => {
			x.beginPath();
			x.ellipse(cx, cy, rx, ry, r, 0, Math.PI * 2);
			x.fillStyle = col;
			x.fill();
		}, L = (pts, col, w) => {
			x.beginPath();
			pts.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p));
			x.strokeStyle = col;
			x.lineWidth = w;
			x.lineCap = "round";
			x.stroke();
		}, P = (pts, col) => {
			x.beginPath();
			pts.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p));
			x.closePath();
			x.fillStyle = col;
			x.fill();
		};
		const ink = "#221810", iv = "#efe3c6";
		for (const f of [
			0,
			1,
			2
		]) {
			const o = f * 128;
			x.save();
			x.translate(o, 0);
			x.fillStyle = "#9b5a3f";
			x.fillRect(0, 0, 128, 128);
			for (let i = 0; i < 9; i++) {
				x.fillStyle = i % 2 ? "rgba(60,30,15,.16)" : "rgba(240,200,150,.10)";
				x.fillRect(6 + i * 14, 0, 3, 128);
			}
			if (!f) {
				L([
					[10, 30],
					[34, 18],
					[56, 32]
				], ink, 9);
				L([
					[72, 32],
					[96, 18],
					[118, 30]
				], ink, 9);
				E(36, 48, 15, 13, iv);
				E(92, 48, 15, 13, iv);
				E(38, 50, 7, 9, ink);
				E(90, 50, 7, 9, ink);
				P([
					[56, 52],
					[72, 52],
					[80, 84],
					[48, 84]
				], "#c99567");
				L([
					[50, 84],
					[64, 90],
					[78, 84]
				], "#5a3a22", 3);
				P([
					[20, 94],
					[108, 94],
					[100, 116],
					[28, 116]
				], ink);
				P([
					[30, 95],
					[40, 95],
					[35, 110]
				], iv);
				P([
					[88, 95],
					[98, 95],
					[93, 110]
				], iv);
				for (let i = 0; i < 4; i++) x.fillStyle = iv, x.fillRect(48 + i * 9, 96, 6, 7);
				L([
					[14, 60],
					[8, 100],
					[16, 124]
				], ink, 4);
				L([
					[114, 60],
					[120, 100],
					[112, 124]
				], ink, 4);
			} else if (f === 2) {} else {
				L([
					[16, 32],
					[36, 24],
					[54, 32]
				], ink, 5);
				L([
					[74, 32],
					[92, 24],
					[112, 32]
				], ink, 5);
				E(36, 50, 13, 14, ink);
				E(92, 50, 13, 14, ink);
				E(36, 50, 8, 9, iv);
				E(92, 50, 8, 9, iv);
				E(37, 52, 4, 6, ink);
				E(91, 52, 4, 6, ink);
				E(22, 82, 12, 9, "#c8382c");
				E(106, 82, 12, 9, "#c8382c");
				P([
					[58, 56],
					[70, 56],
					[74, 78],
					[54, 78]
				], "#c48f63");
				E(64, 100, 14, 7, "#7a2018");
				E(64, 99, 9, 3, "#c8382c");
			}
			x.restore();
		}
		const gl = this.gl;
		this.faceTex = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, this.faceTex);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	}
	clearM(zoom) {
		const z = Math.min(PILLAR_PX[1][0], Math.floor(zoom * 2) / 2), f = Math.max(0, Math.min(1, (z - PILLAR_PX[0][0]) / (PILLAR_PX[1][0] - PILLAR_PX[0][0]))), side = PILLAR_PX[0][1] + (PILLAR_PX[1][1] - PILLAR_PX[0][1]) * f;
		return Math.round((side / 2 * Math.SQRT2 * SEOUL_M_PER_PX / 2 ** z + .5) * 10) / 10;
	}
	exitRows(exits, selected) {
		const { stations, maplibregl } = this.d, old = this.flat;
		if (old && old.exits === exits && old.stations === stations && old.size === stations.length && old.selected === selected) return old;
		const byId = /* @__PURE__ */ new Map();
		for (const station of stations) if (!byId.has(String(station.id))) byId.set(String(station.id), station);
		const ids = new Set(selected === "all" ? Object.keys(exits) : stations.filter((s) => s.lines.some((x) => x.name === selected)).map((s) => String(s.id))), rows = [], groups = /* @__PURE__ */ new Map();
		for (const id of ids) for (const row of exits[id] || []) {
			const raw = maplibregl.MercatorCoordinate.fromLngLat([row[0], row[1]]), at = Math.floor(raw.x / GROUP_UNIT) + "," + Math.floor(raw.y / GROUP_UNIT);
			let group = groups.get(at);
			if (!group) groups.set(at, group = {
				x0: raw.x,
				y0: raw.y,
				x1: raw.x,
				y1: raw.y,
				off: false
			});
			group.x0 = Math.min(group.x0, raw.x);
			group.y0 = Math.min(group.y0, raw.y);
			group.x1 = Math.max(group.x1, raw.x);
			group.y1 = Math.max(group.y1, raw.y);
			rows.push({
				id,
				row,
				raw,
				station: byId.get(id),
				place: row[0] + "," + row[1],
				group,
				stamp: null,
				moved: null
			});
		}
		return this.flat = {
			exits,
			stations,
			size: stations.length,
			selected,
			rows,
			groups: [...groups.values()]
		};
	}
	render(gl, M, W, H, dpr, solid = false, spot = null, stamp = null) {
		const { map, maplibregl, stations, exitCol, colors, hexRGB3, EXIT_MINZOOM, document } = this.d, exits = this.d.getExits(), selected = this.d.getSelected();
		const z = map.getZoom();
		if (z < EXIT_MINZOOM || !Object.keys(exits).length) return;
		if (this.p && this.look !== shaderLook()) {
			gl.deleteProgram(this.p);
			gl.deleteTexture(this.tex);
			gl.deleteBuffer(this.b);
			this.init(gl);
		}
		if (!this.p) this.init(gl);
		this.atlas();
		const jang = this.d.getLook?.() === "jangseung";
		if (jang) this.faceAtlas();
		const night = document.documentElement.dataset.theme === "dark";
		const unit = 1 / (512 * 2 ** z), f = Math.max(0, Math.min(1, (z - PILLAR_PX[0][0]) / (PILLAR_PX[1][0] - PILLAR_PX[0][0]))), lerp = (i) => PILLAR_PX[0][i] + (PILLAR_PX[1][i] - PILLAR_PX[0][i]) * f;
		const grow = jang ? 2 ** Math.max(0, z - PILLAR_PX[1][0]) : 1;
		const sPx = lerp(1) * grow, half = sPx / 2 * unit, hgt = lerp(2) * grow * unit, St = PILLAR_STYLE, grey = St.grey[document.documentElement.dataset.theme === "dark" ? "dark" : "light"], onTop = map.getPitch() < 30;
		const proj = (x, y, zz) => {
			const X = M[0] * x + M[4] * y + M[8] * zz + M[12], Y = M[1] * x + M[5] * y + M[9] * zz + M[13], Z = M[2] * x + M[6] * y + M[10] * zz + M[14], Wc = M[3] * x + M[7] * y + M[11] * zz + M[15];
			return Wc <= 0 ? null : [
				(X / Wc + 1) / 2 * W,
				(1 - Y / Wc) / 2 * H,
				Z / Wc
			];
		};
		let verts = this.verts, used = 0;
		const NO = [
			0,
			0,
			0,
			0
		];
		const vert = (p, l, col, ink, g, guv, mode) => {
			if (used + 20 > verts.length) {
				const more = new Float32Array(verts.length * 2);
				more.set(verts);
				this.verts = verts = more;
			}
			verts[used] = p[0];
			verts[used + 1] = p[1];
			verts[used + 2] = p[2] ?? 0;
			verts[used + 3] = l[0];
			verts[used + 4] = l[1];
			verts[used + 5] = col[0];
			verts[used + 6] = col[1];
			verts[used + 7] = col[2];
			verts[used + 8] = ink[0];
			verts[used + 9] = ink[1];
			verts[used + 10] = ink[2];
			verts[used + 11] = g[0];
			verts[used + 12] = g[1];
			verts[used + 13] = g[2];
			verts[used + 14] = g[3];
			verts[used + 15] = guv[0];
			verts[used + 16] = guv[1];
			verts[used + 17] = guv[2];
			verts[used + 18] = guv[3];
			verts[used + 19] = mode;
			used += 20;
		};
		const quad = (P, Lc, col, ink, g, guv, mode) => {
			for (const i of [
				0,
				1,
				2,
				0,
				2,
				3
			]) vert(P[i], Lc[i], col, ink, g, guv, mode);
		};
		const LOC = [
			[0, 0],
			[1, 0],
			[1, 1],
			[0, 1]
		], mul = (c, k) => c.map((v) => v * k);
		const glyph = (uv, w, h, fill = .8) => {
			let gh = h * fill, gw = gh * uv[4];
			if (gw > w * .92) {
				gh *= w * .92 / gw;
				gw = w * .92;
			}
			return [
				.5 - gw / w / 2,
				.5 - gh / h / 2,
				.5 + gw / w / 2,
				.5 + gh / h / 2
			];
		};
		const items = [];
		const R = SPOT_MOVE_M * maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()).meterInMercatorCoordinateUnits();
		const offScreen = (x, y) => {
			let left = true, right = true, above = true, below = true;
			for (const [dx, dy] of NEAR_SQUARE) {
				const px = x + dx * R, py = y + dy * R, depth = M[3] * px + M[7] * py + M[15];
				if (depth <= 0) return false;
				const sx = ((M[0] * px + M[4] * py + M[12]) / depth + 1) / 2 * W, sy = (1 - (M[1] * px + M[5] * py + M[13]) / depth) / 2 * H;
				left &&= sx < -40;
				right &&= sx > W + 40;
				above &&= sy < -60;
				below &&= sy > H + 40;
				if (!left && !right && !above && !below) return false;
			}
			return true;
		};
		const near = (x, y) => {
			const depth = M[3] * x + M[7] * y + M[15];
			if (depth <= 0) return false;
			const sx = ((M[0] * x + M[4] * y + M[12]) / depth + 1) / 2 * W, sy = (1 - (M[1] * x + M[5] * y + M[13]) / depth) / 2 * H;
			return !(sx < -40 || sx > W + 40 || sy < -60 || sy > H + 40);
		};
		const { rows, groups } = this.exitRows(exits, selected), pad = spot ? R : 0;
		const groupOff = (x0, y0, x1, y1) => {
			let left = true, right = true, above = true, below = true;
			for (let i = 0; i < 4; i++) {
				const px = i & 1 ? x1 : x0, py = i & 2 ? y1 : y0, depth = M[3] * px + M[7] * py + M[15];
				if (depth <= 0) return false;
				const sx = ((M[0] * px + M[4] * py + M[12]) / depth + 1) / 2 * W, sy = (1 - (M[1] * px + M[5] * py + M[13]) / depth) / 2 * H;
				left &&= sx < -41;
				right &&= sx > W + 41;
				above &&= sy < -61;
				below &&= sy > H + 41;
				if (!left && !right && !above && !below) return false;
			}
			return true;
		};
		for (const group of groups) group.off = groupOff(group.x0 - pad, group.y0 - pad, group.x1 + pad, group.y1 + pad);
		for (const exit of rows) {
			if (exit.group.off) continue;
			const { id, row, raw, station } = exit;
			if (spot ? offScreen(raw.x, raw.y) : !near(raw.x, raw.y)) continue;
			const [lon, lat, ref] = row;
			let m = raw;
			if (spot) {
				if (!stamp || exit.stamp !== stamp) {
					exit.moved = spot(id, lon, lat);
					exit.stamp = stamp;
				}
				m = exit.moved || raw;
			}
			if (m !== raw && !near(m.x, m.y)) continue;
			const b = proj(m.x, m.y, 0);
			if (!b || b[0] < -40 || b[0] > W + 40 || b[1] < -60 || b[1] > H + 40) continue;
			items.push([
				m,
				b,
				String(ref),
				exitCol.get(exit.place) || hexRGB3(colors[station?.lines[0]?.name] || "#52646a")
			]);
		}
		items.sort((a, b) => a[1][1] - b[1][1]);
		const Ld = [-.6, .8];
		if (jang) for (const [m, b, ref, lc] of items) this.jangseung(m, b, ref, lc, {
			proj,
			quad,
			LOC,
			glyph,
			unit,
			sPx,
			half,
			hgt,
			onTop,
			Ld,
			night,
			NO
		});
		if (!jang) for (const [m, b, ref, lc] of items) {
			const uv = this.uv.get(ref) || [
				0,
				0,
				0,
				0,
				1
			], guv = uv.slice(0, 4), x = m.x, y = m.y, ink = .299 * lc[0] + .587 * lc[1] + .114 * lc[2] > .62 ? St.inkOnLight : St.ink;
			const ex = proj(x + half, y, 0), ey = proj(x, y + half, 0), sh = Math.min(sPx, ex && ey ? 2 * Math.max(Math.hypot(ex[0] - b[0], ex[1] - b[1]), Math.hypot(ey[0] - b[0], ey[1] - b[1])) : 0);
			if (sh > .5) quad([
				[
					b[0] - sh * 1.1,
					b[1] - sh * .55,
					b[2]
				],
				[
					b[0] + sh * 1.3,
					b[1] - sh * .55,
					b[2]
				],
				[
					b[0] + sh * 1.3,
					b[1] + sh * .65,
					b[2]
				],
				[
					b[0] - sh * 1.1,
					b[1] + sh * .65,
					b[2]
				]
			], [
				[-1, -1],
				[1, -1],
				[1, 1],
				[-1, 1]
			], NO.slice(0, 3), NO.slice(0, 3), NO, NO, 0);
			const C = [
				[
					x - half,
					y - half,
					0,
					-1
				],
				[
					x + half,
					y - half,
					1,
					0
				],
				[
					x + half,
					y + half,
					0,
					1
				],
				[
					x - half,
					y + half,
					-1,
					0
				]
			];
			for (let i = 0; i < 4; i++) {
				const [ax, ay, nx, ny] = C[i], [bx, by] = C[(i + 1) % 4], A0 = proj(ax, ay, 0), B0 = proj(bx, by, 0), A1 = proj(ax, ay, hgt);
				if (!A0 || !B0 || !A1) continue;
				if ((B0[0] - A0[0]) * (A1[1] - A0[1]) - (B0[1] - A0[1]) * (A1[0] - A0[0]) <= 0) continue;
				const k = .9 + .1 * (nx * Ld[0] + ny * Ld[1]), fw = Math.hypot(B0[0] - A0[0], B0[1] - A0[1]);
				for (const [t0, t1, tone, num] of St.segs) {
					const P = [
						proj(bx, by, hgt * t0),
						proj(ax, ay, hgt * t0),
						proj(ax, ay, hgt * t1),
						proj(bx, by, hgt * t1)
					];
					if (P.some((p) => !p)) continue;
					const fh = Math.hypot(P[3][0] - P[0][0], P[3][1] - P[0][1]), col = mul(tone === 1 ? lc : tone === "grey" ? grey : tone, k), text = num && !onTop && fw > sPx * .55;
					quad(P, LOC, col, ink, text ? glyph(uv, fw, fh) : NO, guv, text ? 2 : 1);
				}
			}
			const T = C.map(([cx, cy]) => proj(cx, cy, hgt));
			if (T.some((p) => !p)) continue;
			const xs = T.map((p) => p[0]), ys = T.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
			quad(T, T.map((p) => [(p[0] - x0) / Math.max(.001, x1 - x0), (y1 - p[1]) / Math.max(.001, y1 - y0)]), St.cap === 1 ? lc : St.cap, ink, onTop ? glyph(uv, x1 - x0, y1 - y0, .78) : NO, guv, onTop ? 2 : 1);
		}
		if (!used) return;
		gl.useProgram(this.p);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.b);
		gl.bufferData(gl.ARRAY_BUFFER, verts.subarray(0, used), gl.DYNAMIC_DRAW);
		const st = 80, ptr = (n, size, off) => {
			gl.enableVertexAttribArray(this.attr[n]);
			gl.vertexAttribPointer(this.attr[n], size, gl.FLOAT, false, st, off * 4);
		};
		ptr("a_pos", 3, 0);
		ptr("a_local", 2, 3);
		ptr("a_col", 3, 5);
		ptr("a_ink", 3, 8);
		ptr("a_glyph", 4, 11);
		ptr("a_guv", 4, 15);
		ptr("a_mode", 1, 19);
		gl.uniform2f(this.uView, W, H);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.tex);
		gl.uniform1i(this.uTex, 0);
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, this.faceTex || this.tex);
		gl.uniform1i(this.uFace, 1);
		gl.activeTexture(gl.TEXTURE0);
		gl.uniform1f(this.uTime, performance.now() % 1e6 / 1e3);
		if (solid) {
			gl.enable(gl.DEPTH_TEST);
			gl.depthFunc(gl.LEQUAL);
			gl.depthMask(false);
		} else gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.CULL_FACE);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.drawArrays(gl.TRIANGLES, 0, used / 20);
		for (const n of Object.keys(this.attr)) gl.disableVertexAttribArray(this.attr[n]);
	}
	jangseung(m, b, ref, lc, { proj, quad, LOC, glyph, unit, sPx, half, hgt, onTop, Ld, night, NO }) {
		const uv = this.uv.get(ref) || [
			0,
			0,
			0,
			0,
			1
		], guv = uv.slice(0, 4), x = m.x, y = m.y, Ht = hgt * 1.25, male = (parseInt(ref, 10) || 1) % 2 === 1, FU = male ? [
			0,
			0,
			1 / 3,
			1
		] : [
			1 / 3,
			0,
			2 / 3,
			1
		], EAR = [[
			2 / 3,
			0,
			1,
			1
		], [
			1,
			0,
			2 / 3,
			1
		]];
		const ink = [
			.13,
			.09,
			.06
		], woodL = [
			.86,
			.77,
			.62
		], wood = [
			.55,
			.39,
			.25
		], hatC = male ? [
			.27,
			.19,
			.15
		] : [
			.34,
			.18,
			.16
		];
		const ex = proj(x + half, y, 0), ey = proj(x, y + half, 0), sh = Math.min(sPx, ex && ey ? 2 * Math.max(Math.hypot(ex[0] - b[0], ex[1] - b[1]), Math.hypot(ey[0] - b[0], ey[1] - b[1])) : 0);
		if (sh > .5) quad([
			[
				b[0] - sh * 1.1,
				b[1] - sh * .55,
				b[2]
			],
			[
				b[0] + sh * 1.3,
				b[1] - sh * .55,
				b[2]
			],
			[
				b[0] + sh * 1.3,
				b[1] + sh * .65,
				b[2]
			],
			[
				b[0] - sh * 1.1,
				b[1] + sh * .65,
				b[2]
			]
		], [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1]
		], [
			0,
			0,
			0
		], [
			0,
			0,
			0
		], NO, NO, 0);
		const torch = (dx, phase) => {
			const tx = x + dx, top = Ht * .78, B0 = proj(tx, y, 0), T0 = proj(tx, y, top);
			if (!B0 || !T0) return;
			const pw = Math.max(1.2, sPx * .11), fl = sPx * .85;
			quad([
				[
					B0[0] - pw / 2,
					B0[1],
					B0[2]
				],
				[
					B0[0] + pw / 2,
					B0[1],
					B0[2]
				],
				[
					T0[0] + pw / 2,
					T0[1],
					T0[2]
				],
				[
					T0[0] - pw / 2,
					T0[1],
					T0[2]
				]
			], LOC, [
				.32,
				.22,
				.14
			], [
				0,
				0,
				0
			], NO, NO, 1);
			quad([
				[
					T0[0] - pw * 1.6,
					T0[1],
					T0[2]
				],
				[
					T0[0] + pw * 1.6,
					T0[1],
					T0[2]
				],
				[
					T0[0] + pw * 1.9,
					T0[1] - pw * 1.4,
					T0[2]
				],
				[
					T0[0] - pw * 1.9,
					T0[1] - pw * 1.4,
					T0[2]
				]
			], LOC, [
				.18,
				.15,
				.13
			], [
				0,
				0,
				0
			], NO, NO, 1);
			if (night) {
				const g = fl * 1.9, cy = T0[1] - pw * 1.4 - fl * .35;
				quad([
					[
						T0[0] - g,
						cy + g,
						T0[2]
					],
					[
						T0[0] + g,
						cy + g,
						T0[2]
					],
					[
						T0[0] + g,
						cy - g,
						T0[2]
					],
					[
						T0[0] - g,
						cy - g,
						T0[2]
					]
				], [
					[-1, -1],
					[1, -1],
					[1, 1],
					[-1, 1]
				], [
					1,
					1,
					1
				], [
					phase,
					0,
					0
				], NO, NO, 5);
			}
			const fy = T0[1] - pw * 1.4;
			quad([
				[
					T0[0] - fl * .32,
					fy,
					T0[2]
				],
				[
					T0[0] + fl * .32,
					fy,
					T0[2]
				],
				[
					T0[0] + fl * .32,
					fy - fl,
					T0[2]
				],
				[
					T0[0] - fl * .32,
					fy - fl,
					T0[2]
				]
			], [
				[-1, 0],
				[1, 0],
				[1, 1],
				[-1, 1]
			], [
				1,
				1,
				1
			], [
				phase,
				0,
				0
			], NO, NO, 4);
		};
		const tsep = half * 2.6, phase = (x * 7919e3 + y * 104729e3) % 6.283;
		const order = [[-tsep, phase], [tsep, phase + 2.1]].sort((a, c) => {
			const pa = proj(x + a[0], y, 0), pc = proj(x + c[0], y, 0);
			return (pa ? pa[1] : 0) - (pc ? pc[1] : 0);
		});
		torch(...order[0]);
		const box = (t0, t1, r0, r1, fill) => {
			const C = [
				[
					-1,
					-1,
					0,
					-1
				],
				[
					1,
					-1,
					1,
					0
				],
				[
					1,
					1,
					0,
					1
				],
				[
					-1,
					1,
					-1,
					0
				]
			];
			for (let i = 0; i < 4; i++) {
				const [ax, ay, nx, ny] = C[i], [bx, by] = C[(i + 1) % 4], A0 = proj(x + ax * half * r0, y + ay * half * r0, Ht * t0), B0 = proj(x + bx * half * r0, y + by * half * r0, Ht * t0), A1 = proj(x + ax * half * r1, y + ay * half * r1, Ht * t1), B1 = proj(x + bx * half * r1, y + by * half * r1, Ht * t1);
				if (!A0 || !B0 || !A1 || !B1) continue;
				if ((B0[0] - A0[0]) * (A1[1] - A0[1]) - (B0[1] - A0[1]) * (A1[0] - A0[0]) <= 0) continue;
				const k = .88 + .12 * (nx * Ld[0] + ny * Ld[1]);
				fill([
					B0,
					A0,
					A1,
					B1
				], Math.hypot(B0[0] - A0[0], B0[1] - A0[1]), Math.hypot(B1[0] - B0[0], B1[1] - B0[1]), k, i);
			}
			return [
				[-1, -1],
				[1, -1],
				[1, 1],
				[-1, 1]
			].map(([cx, cy]) => proj(x + cx * half * r1, y + cy * half * r1, Ht * t1));
		};
		const wr = (t) => .86 + .2 * t;
		box(0, .06, wr(0), wr(.06), (P, w, h, k) => quad(P, LOC, wood.map((v) => v * k * .8), [
			0,
			0,
			0
		], NO, NO, 1));
		box(.06, .46, wr(.06), wr(.46), (P, w, h, k) => {
			const text = !onTop && w > sPx * .5;
			quad(P, LOC, woodL.map((v) => v * k), ink, text ? glyph(uv, w, h, .86) : NO, guv, text ? 2 : 1);
		});
		const paint = [
			.57,
			.32,
			.22
		], block = (s) => {
			const x0 = x + Math.min(s * half * .9, s * half * 1.5), x1 = x + Math.max(s * half * .9, s * half * 1.5), y0 = y - half * .32, y1 = y + half * .32, t0 = Ht * .53, t1 = Ht * .77;
			const C = [
				[
					x0,
					y0,
					x1,
					y0,
					0,
					-1
				],
				[
					x1,
					y0,
					x1,
					y1,
					1,
					0
				],
				[
					x1,
					y1,
					x0,
					y1,
					0,
					1
				],
				[
					x0,
					y1,
					x0,
					y0,
					-1,
					0
				]
			];
			for (const [ax, ay, bx, by, nx, ny] of C) {
				const A0 = proj(ax, ay, t0), B0 = proj(bx, by, t0), A1 = proj(ax, ay, t1), B1 = proj(bx, by, t1);
				if (!A0 || !B0 || !A1 || !B1) continue;
				if ((B0[0] - A0[0]) * (A1[1] - A0[1]) - (B0[1] - A0[1]) * (A1[0] - A0[0]) <= 0) continue;
				const k = .88 + .12 * (nx * Ld[0] + ny * Ld[1]), P = [
					B0,
					A0,
					A1,
					B1
				];
				quad(P, LOC, paint.map((v) => v * k), [
					0,
					0,
					0
				], NO, NO, 1);
				if (nx === s) {
					const at = (u, v) => {
						const a = P[0].map((c, n) => c + (P[1][n] - c) * u), b = P[3].map((c, n) => c + (P[2][n] - c) * u);
						return a.map((c, n) => c + (b[n] - c) * v);
					};
					quad([
						at(.32, .28),
						at(.68, .28),
						at(.68, .72),
						at(.32, .72)
					], LOC, [
						.27,
						.14,
						.09
					], [
						0,
						0,
						0
					], NO, NO, 1);
				}
			}
			const T = [
				[x0, y0],
				[x1, y0],
				[x1, y1],
				[x0, y1]
			].map(([a, b]) => proj(a, b, t1));
			if (T.every((p) => p)) quad(T, LOC, paint.map((v) => v * 1.04), [
				0,
				0,
				0
			], NO, NO, 1);
		};
		const ears = [-1, 1].sort((a, c) => (proj(x + c * half * 1.1, y, Ht * .66)?.[2] ?? 0) - (proj(x + a * half * 1.1, y, Ht * .66)?.[2] ?? 0));
		block(ears[0]);
		box(.46, .82, wr(.46), wr(.82), (P, w, h, k, i) => quad(P, LOC, [
			k,
			k,
			k
		], [
			0,
			0,
			0
		], NO, i % 2 ? EAR[i >> 1] : FU, 3));
		block(ears[1]);
		const brim = box(.82, .86, 1.28, 1.28, (P, w, h, k) => quad(P, LOC, hatC.map((v) => v * k * .85), [
			0,
			0,
			0
		], NO, NO, 1));
		if (brim.every((p) => p)) quad(brim, LOC, hatC.map((v) => v * .95), [
			0,
			0,
			0
		], NO, NO, 1);
		box(.86, .89, .92, .92, (P, w, h, k) => quad(P, LOC, hatC.map((v) => v * k), [
			0,
			0,
			0
		], NO, NO, 1));
		box(.89, .95, .92, .92, (P, w, h, k) => quad(P, LOC, lc.map((v) => v * k), [
			0,
			0,
			0
		], NO, NO, 1));
		const T = box(.95, 1, .92, male ? .92 : .7, (P, w, h, k) => quad(P, LOC, hatC.map((v) => v * k), [
			0,
			0,
			0
		], NO, NO, 1));
		if (T.every((p) => p)) {
			const xs = T.map((p) => p[0]), ys = T.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
			quad(T, T.map((p) => [(p[0] - x0) / Math.max(.001, x1 - x0), (y1 - p[1]) / Math.max(.001, y1 - y0)]), onTop ? lc : hatC.map((v) => v * 1.1), [
				1,
				1,
				1
			], onTop ? glyph(uv, x1 - x0, y1 - y0, .78) : NO, guv, onTop ? 2 : 1);
		}
		torch(...order[1]);
	}
};
export { ExitPillars, StationNameLayer };
