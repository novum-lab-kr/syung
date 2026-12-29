import { wirePaper } from "../lib/paper_grain.mjs";
import { shaderLook, styledShaders } from "../lib/shader_look.mjs";
// web/map/avatar.mts
var RAD = Math.PI / 180;
var AVATAR_SIZE = .7;
function avatarScale(zoom) {
	const d = Math.max(0, Math.min(3, zoom - 15));
	return AVATAR_SIZE * (40 + d * 6 + d * d * 1.2) * 1.5 ** Math.max(0, zoom - 18);
}
var LOOKS = /* @__PURE__ */ new Map();
function registerAvatar(id, look) {
	LOOKS.set(id, look);
}
var PARTS = {
	body: 0,
	legL: 1,
	legR: 2,
	armL: 3,
	armR: 4
};
var HEAD_PART = 6;
var NECK = .43;
var MARKER_LOOK = "sprout";
var NOD_RATE = .6;
var MARKER_LIGHT_YAW = Math.atan2(.65, -.5);
var nodAngle = (pitch) => (90 - pitch) * NOD_RATE * RAD;
var facingYaw = (bearing) => Math.atan2(Math.cos(bearing * RAD), -Math.sin(bearing * RAD));
var hex = (c) => [
	1,
	3,
	5
].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
function buildAvatarMesh({ build, rig, darkColors }, { dark = false } = {}) {
	const data = [];
	const put = (p, n, rgb, part, pivot) => data.push(...p, ...n, ...rgb, part, ...pivot);
	const quad = (a, b, c, d, n, color, part = "body", pivot = null) => {
		const P = [
			a,
			b,
			c,
			d
		], K = (Array.isArray(part) ? part : [
			part,
			part,
			part,
			part
		]).map((p) => PARTS[p] ?? 0), rgb = hex(dark && darkColors?.[color] || color);
		const px = pivot ? pivot[0] : (Math.min(a[0], b[0], c[0], d[0]) + Math.max(a[0], b[0], c[0], d[0])) / 2;
		const pv = (k) => [px, pivot && pivot[1] != null && k ? pivot[1] : k === 1 || k === 2 ? rig.hip : k ? rig.shoulder : 0];
		const head = K.every((k) => k === 0) && Math.min(a[2], b[2], c[2], d[2]) >= NECK;
		for (const i of [
			0,
			1,
			2,
			0,
			2,
			3
		]) put(P[i], n, rgb, head ? HEAD_PART : K[i], head ? [0, NECK] : pv(K[i]));
	};
	const box = (x0, y0, z0, x1, y1, z1, color, part = "body") => {
		const k = PARTS[part] ?? 0, pv = [(x0 + x1) / 2, k === 1 || k === 2 ? rig.hip : k ? rig.shoulder : 0];
		quad([
			x0,
			y0,
			z0
		], [
			x1,
			y0,
			z0
		], [
			x1,
			y0,
			z1
		], [
			x0,
			y0,
			z1
		], [
			0,
			-1,
			0
		], color, part, pv);
		quad([
			x1,
			y1,
			z0
		], [
			x0,
			y1,
			z0
		], [
			x0,
			y1,
			z1
		], [
			x1,
			y1,
			z1
		], [
			0,
			1,
			0
		], color, part, pv);
		quad([
			x1,
			y0,
			z0
		], [
			x1,
			y1,
			z0
		], [
			x1,
			y1,
			z1
		], [
			x1,
			y0,
			z1
		], [
			1,
			0,
			0
		], color, part, pv);
		quad([
			x0,
			y1,
			z0
		], [
			x0,
			y0,
			z0
		], [
			x0,
			y0,
			z1
		], [
			x0,
			y1,
			z1
		], [
			-1,
			0,
			0
		], color, part, pv);
		quad([
			x0,
			y1,
			z1
		], [
			x1,
			y1,
			z1
		], [
			x1,
			y0,
			z1
		], [
			x0,
			y0,
			z1
		], [
			0,
			0,
			1
		], color, part, pv);
		quad([
			x0,
			y0,
			z0
		], [
			x1,
			y0,
			z0
		], [
			x1,
			y1,
			z0
		], [
			x0,
			y1,
			z0
		], [
			0,
			0,
			-1
		], color, part, pv);
	};
	build({
		box,
		quad
	});
	const S = .42, sh = [
		[
			-.42,
			-.42,
			-1,
			-1
		],
		[
			S,
			-.42,
			1,
			-1
		],
		[
			S,
			S,
			1,
			1
		],
		[
			-.42,
			-.42,
			-1,
			-1
		],
		[
			S,
			S,
			1,
			1
		],
		[
			-.42,
			S,
			-1,
			1
		]
	];
	const shadow = [];
	for (const [x, y, u, v] of sh) shadow.push(x, y, .004, 0, 0, 1, 0, 0, 0, 5, u, v);
	return {
		body: new Float32Array(data),
		shadow: new Float32Array(shadow)
	};
}
var M_PER_DEG = 111320;
var metres = (a, b) => {
	const k = Math.cos((a[1] + b[1]) / 2 * RAD);
	return Math.hypot((b[0] - a[0]) * M_PER_DEG * k, (b[1] - a[1]) * M_PER_DEG);
};
function createMyMotion({ now = () => performance.now() } = {}) {
	let fixes = [], shown = null, target = null, yaw = null, walking = false, lastMove = -Infinity, walk = 0, phase = 0, at = null, gap = 1e3, riding = false, face = null;
	const WINDOW = 1e4, RECENT = 6e3, MIN_SPAN = 3e3;
	const hold = () => Math.min(6e3, Math.max(2e3, gap * 1.5));
	const facing = () => riding ? null : face;
	return {
		fix(pos, t = now()) {
			const c = pos.coords, p = [c.longitude, c.latitude], acc = Number.isFinite(c.accuracy) ? c.accuracy : 30;
			if (!shown || metres(shown, p) > 200) {
				shown = p.slice();
				fixes = [];
			}
			if (fixes.length) gap = t - fixes[fixes.length - 1].t;
			target = p;
			fixes.push({
				p,
				t,
				acc
			});
			while (fixes.length > 1 && t - fixes[0].t > WINDOW) fixes.shift();
			const recent = fixes.filter((f) => t - f.t <= RECENT), a = recent[0], d = metres(a.p, p), span = t - a.t, speed = span > 0 ? d / (span / 1e3) : 0;
			const meanAcc = recent.reduce((s, f) => s + f.acc, 0) / recent.length;
			const moved = span >= MIN_SPAN && d > Math.max(5, meanAcc * .5) && speed >= .5;
			if (span >= MIN_SPAN || fixes.length === 1) riding = moved && speed > 3;
			if (moved && speed <= 3) {
				walking = true;
				lastMove = t;
			} else if (moved) walking = false;
			else if (t - lastMove > hold()) walking = false;
			if ((moved || walking) && !facing()) for (let i = fixes.length - 2; i >= 0; i--) {
				const q = fixes[i].p;
				if (metres(q, p) <= 3) continue;
				yaw = Math.atan2(-(p[1] - q[1]), (p[0] - q[0]) * Math.cos(p[1] * RAD));
				break;
			}
		},
		face(next, faint = false) {
			face = next === null ? null : {
				yaw: next,
				faint
			};
		},
		clear() {
			fixes = [];
			shown = target = yaw = at = null;
			walking = riding = false;
			lastMove = -Infinity;
			walk = phase = 0;
			gap = 1e3;
		},
		has: () => !!shown,
		shown: () => shown && shown.slice(),
		at(t = now()) {
			if (!shown) return null;
			const dt = at == null ? 0 : Math.min(.25, Math.max(0, (t - at) / 1e3));
			at = t;
			if (t - lastMove > hold()) walking = false;
			const k = 1 - Math.exp(-dt / .25);
			shown[0] += (target[0] - shown[0]) * k;
			shown[1] += (target[1] - shown[1]) * k;
			walk += ((walking ? 1 : 0) - walk) * (1 - Math.exp(-dt / .15));
			phase = (phase + dt * 1.7 * Math.max(walk, .001)) % 1;
			const gliding = metres(shown, target) > .05, seen = facing();
			let turning = false;
			if (seen) {
				const left = yaw === null ? 0 : Math.atan2(Math.sin(seen.yaw - yaw), Math.cos(seen.yaw - yaw));
				turning = Math.abs(left) > .01;
				yaw = turning ? yaw + left * (1 - Math.exp(-dt / .1)) : seen.yaw;
			}
			return {
				lngLat: shown.slice(),
				yaw,
				walk,
				phase,
				animating: gliding || turning || walk > .01,
				beam: seen && { faint: seen.faint }
			};
		},
		get walking() {
			return walking;
		}
	};
}
var VS = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_normal; layout(location=2) in vec3 a_color;
layout(location=3) in float a_part; layout(location=4) in vec2 a_pivot;
uniform mat4 u_matrix; uniform vec4 u_pose; uniform float u_unit,u_walk,u_phase,u_nod,u_shade; uniform vec3 u_stand;
out vec3 v_normal; out vec3 v_color; out vec2 v_disc; flat out float v_part;
void main(){vec3 p=a_pos,n=a_normal;float ph=6.2832*u_phase,a=0.;
  // 다리: 엉덩이 축, 왼발 · 오른발 반대 박자. 팔: 어깨 축, 같은 쪽 다리와 반대
  if(a_part>.5&&a_part<2.5)a=u_walk*.5*sin(ph)*(a_part<1.5?1.:-1.);
  else if(a_part>2.5&&a_part<4.5)a=-u_walk*.4*sin(ph)*(a_part<3.5?1.:-1.);
  else if(a_part>5.5)a=u_nod;
  if(a!=0.){float ca=cos(a),sa=sin(a);vec2 d=vec2(p.x-a_pivot.x,p.z-a_pivot.y);p.x=a_pivot.x+ca*d.x-sa*d.y;p.z=a_pivot.y+sa*d.x+ca*d.y;
    n=vec3(ca*n.x-sa*n.z,n.y,sa*n.x+ca*n.z);}
  if(a_part<4.5||a_part>5.5)p.z+=u_walk*.03*abs(sin(ph));   // 걸음마다 살짝 들썩(그림자는 바닥에)
  float c=cos(u_pose.z),s=sin(u_pose.z);vec3 w=p*u_pose.w*u_unit;w.xy=vec2(c*w.x-s*w.y,s*w.x+c*w.y)+u_pose.xy;
  float cs=cos(u_shade),ss=sin(u_shade);gl_Position=u_matrix*vec4(w,1.);if(u_stand.z>.5)gl_Position.z=u_stand.x*gl_Position.y+u_stand.y*gl_Position.w;v_normal=vec3(cs*n.x-ss*n.y,ss*n.x+cs*n.y,n.z);v_color=a_color;v_part=a_part;v_disc=a_pivot;}`;
var FS = `#version 300 es
precision highp float;in vec3 v_normal;in vec3 v_color;in vec2 v_disc;flat in float v_part;uniform float u_fade,u_dark;out vec4 o;
void main(){vec3 col=v_color;float alpha=1.;
  if(v_part>4.5&&v_part<5.5){float d=length(v_disc),core=mix(.4,.52,u_dark)*(1.-smoothstep(.25,.7,d)),ring=mix(.5,.6,u_dark)*smoothstep(.72,.8,d)*(1.-smoothstep(.88,.96,d));
    alpha=max(core,ring);col=ring>core?mix(vec3(.05,.06,.06),vec3(.82,.88,.86),u_dark):vec3(.05,.06,.06);}   // 발밑 자국: 진한 그림자 + 작은 고리(다크는 밝은 고리) — 땅이 돌 때 땅에 붙어 보이게(2026-12-21 19단계 사용자 A)
  else col*=.74+.26*max(dot(normalize(v_normal),normalize(vec3(-.5,.65,1.))),0.);   // 버스와 같은 빛
  alpha*=u_fade;if(alpha<.005)discard;o=vec4(col*alpha,alpha);}`;
var BEAM_VS = `#version 300 es
uniform mat4 u_matrix; uniform vec4 u_pose; out vec2 v_at;
void main(){v_at=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;float c=cos(u_pose.z),s=sin(u_pose.z);vec2 w=v_at*u_pose.w;gl_Position=u_matrix*vec4(c*w.x-s*w.y+u_pose.x,s*w.x+c*w.y+u_pose.y,0.,1.);}`;
var BEAM_FS = `#version 300 es
precision highp float;in vec2 v_at;uniform vec4 u_tint;out vec4 o;
void main(){float far=length(v_at),side=abs(atan(v_at.y,v_at.x));float alpha=u_tint.a*(1.-smoothstep(.25,1.,far))*smoothstep(.12,.2,far)*(1.-smoothstep(.5,.62,side));if(alpha<.005)discard;o=vec4(u_tint.rgb*alpha,alpha);}`;
var BEAM_PX = 62;
var AvatarRenderer = class {
	constructor() {
		this.matrix = /* @__PURE__ */ new Float32Array(16);
	}
	init(gl) {
		if (this.gl === gl && this.p && this.look === shaderLook()) return;
		if (this.gl === gl && this.p) {
			gl.deleteProgram(this.p);
			if (this.beam) {
				gl.deleteProgram(this.beam.p);
				gl.deleteVertexArray(this.beam.vao);
			}
		} else this.meshes = /* @__PURE__ */ new Map();
		const { vs, fs } = styledShaders("avatar", VS, FS);
		this.look = shaderLook();
		this.gl = gl;
		this.p = buildProgram(gl, vs, fs);
		this.beam = null;
		wirePaper(gl, this.p);
		this.u = Object.fromEntries([
			"matrix",
			"pose",
			"unit",
			"walk",
			"phase",
			"fade",
			"dark",
			"nod",
			"shade",
			"stand"
		].map((k) => [k, gl.getUniformLocation(this.p, "u_" + k)]));
	}
	mesh(id, dark = false) {
		const look = LOOKS.get(id);
		if (!look) return null;
		const key = dark && look.darkColors ? `${id}:dark` : id;
		let m = this.meshes.get(key);
		if (m) return m;
		const gl = this.gl, built = buildAvatarMesh(look, { dark });
		const entries = Object.entries(built).map(([k, data]) => {
			const vao = gl.createVertexArray(), buf = gl.createBuffer();
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, buf);
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
			for (const [loc, n, off] of [
				[
					0,
					3,
					0
				],
				[
					1,
					3,
					3
				],
				[
					2,
					3,
					6
				],
				[
					3,
					1,
					9
				],
				[
					4,
					2,
					10
				]
			]) {
				gl.enableVertexAttribArray(loc);
				gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 48, off * 4);
			}
			return [k, {
				vao,
				buf,
				count: data.length / 12
			}];
		});
		const points = new Float32Array(built.body.length / 4);
		for (let at = 0, to = 0; at < built.body.length; at += 12, to += 3) points.set(built.body.subarray(at, at + 3), to);
		m = {
			...Object.fromEntries(entries),
			points
		};
		gl.bindVertexArray(null);
		this.meshes.set(key, m);
		return m;
	}
	render(gl, matrix, { look = null, world, origin, yaw, scale, unit, walk = 0, phase = 0, dark = false, nod = 0, lightYaw = yaw, behind = 0 }) {
		this.init(gl);
		const m = this.mesh(look, dark) || this.mesh(LOOKS.keys().next().value, dark);
		if (!m) return;
		this.matrix.set(matrix);
		for (let i = 0; i < 4; i++) this.matrix[12 + i] = matrix[i] * origin[0] + matrix[4 + i] * origin[1] + matrix[12 + i];
		gl.useProgram(this.p);
		gl.uniformMatrix4fv(this.u.matrix, false, this.matrix);
		gl.uniform4f(this.u.pose, world[0] - origin[0], world[1] - origin[1], yaw, scale);
		gl.uniform1f(this.u.unit, unit);
		gl.uniform1f(this.u.walk, walk);
		gl.uniform1f(this.u.phase, phase);
		gl.uniform1f(this.u.dark, dark ? 1 : 0);
		gl.uniform1f(this.u.nod, nod);
		gl.uniform1f(this.u.shade, lightYaw);
		gl.enable(gl.DEPTH_TEST);
		gl.disable(gl.CULL_FACE);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		const draw = (b, fade, func, write) => {
			gl.uniform1f(this.u.fade, fade);
			gl.depthFunc(func);
			gl.depthMask(write);
			gl.bindVertexArray(b.vao);
			gl.drawArrays(gl.TRIANGLES, 0, b.count);
		};
		draw(m.shadow, 1, gl.LEQUAL, false);
		if (behind > 0) {
			draw(m.shadow, behind, gl.GREATER, false);
			gl.uniform3fv(this.u.stand, this.standPlane(world[0] - origin[0], world[1] - origin[1], scale * unit));
			gl.colorMask(false, false, false, true);
			gl.blendFunc(gl.ONE, gl.ZERO);
			draw(m.body, behind, gl.GREATER, false);
			draw(m.body, 1, gl.LEQUAL, false);
			gl.uniform3f(this.u.stand, 0, 0, 0);
			gl.colorMask(true, true, true, true);
			gl.depthMask(true);
			gl.clear(gl.DEPTH_BUFFER_BIT);
			gl.blendFuncSeparate(gl.DST_ALPHA, gl.ZERO, gl.ZERO, gl.ONE);
			draw(m.body, 1, gl.LEQUAL, true);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		} else draw(m.body, 1, gl.LEQUAL, true);
		gl.bindVertexArray(null);
		gl.depthMask(false);
		gl.depthFunc(gl.LEQUAL);
	}
	standPlane(x, y, height) {
		const M = this.matrix, at = (z) => {
			const w = M[3] * x + M[7] * y + M[11] * z + M[15];
			return [(M[1] * x + M[5] * y + M[9] * z + M[13]) / w, (M[2] * x + M[6] * y + M[10] * z + M[14]) / w];
		};
		const [footY, footZ] = at(0), [headY, headZ] = at(height), rise = headY - footY;
		if (!(rise > .002)) return [
			0,
			footZ,
			1
		];
		const slope = (headZ - footZ) / rise;
		return [
			slope,
			footZ - slope * footY,
			1
		];
	}
	renderBeam(gl, matrix, { world, origin, yaw, zoom, faint, dark = false }) {
		this.init(gl);
		if (!this.beam) {
			const { vs, fs } = styledShaders("beam", BEAM_VS, BEAM_FS), p = buildProgram(gl, vs, fs);
			this.beam = {
				p,
				vao: gl.createVertexArray(),
				u: Object.fromEntries([
					"matrix",
					"pose",
					"tint"
				].map((name) => [name, gl.getUniformLocation(p, "u_" + name)]))
			};
		}
		this.matrix.set(matrix);
		for (let i = 0; i < 4; i++) this.matrix[12 + i] = matrix[i] * origin[0] + matrix[4 + i] * origin[1] + matrix[12 + i];
		gl.useProgram(this.beam.p);
		gl.uniformMatrix4fv(this.beam.u.matrix, false, this.matrix);
		gl.uniform4f(this.beam.u.pose, world[0] - origin[0], world[1] - origin[1], yaw, BEAM_PX * avatarScale(zoom) / avatarScale(15) / (512 * 2 ** zoom));
		const [red, green, blue] = dark ? [
			1,
			.83,
			0
		] : [
			.93,
			.55,
			0
		];
		gl.uniform4f(this.beam.u.tint, red, green, blue, faint ? .3 : .75);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.CULL_FACE);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.bindVertexArray(this.beam.vao);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		gl.bindVertexArray(null);
		gl.enable(gl.DEPTH_TEST);
	}
	renderMarker(gl, matrix, { world, origin, zoom, bearing, pitch, dark = false }) {
		gl.depthMask(true);
		gl.clear(gl.DEPTH_BUFFER_BIT);
		this.render(gl, matrix, {
			look: MARKER_LOOK,
			world,
			origin,
			yaw: facingYaw(bearing),
			scale: avatarScale(zoom) * 1,
			unit: 1 / (512 * 2 ** zoom),
			dark,
			nod: nodAngle(pitch),
			lightYaw: MARKER_LIGHT_YAW
		});
	}
	markerOutline(matrix, { world, zoom, bearing }, width, height) {
		return this.outline(matrix, {
			look: MARKER_LOOK,
			world,
			yaw: facingYaw(bearing),
			scale: avatarScale(zoom) * 1,
			unit: 1 / (512 * 2 ** zoom)
		}, width, height);
	}
	outline(matrix, { look = null, world, yaw, scale, unit, dark = false }, width, height) {
		if (!this.gl) return null;
		const m = this.mesh(look, dark) || this.mesh(LOOKS.keys().next().value, dark);
		if (!m) return null;
		const cos = Math.cos(yaw), sin = Math.sin(yaw), size = scale * unit, pts = [];
		for (let at = 0; at < m.points.length; at += 3) {
			const px = m.points[at] * size, py = m.points[at + 1] * size, pz = m.points[at + 2] * size;
			const wx = cos * px - sin * py + world[0], wy = sin * px + cos * py + world[1];
			const cx = matrix[0] * wx + matrix[4] * wy + matrix[8] * pz + matrix[12], cy = matrix[1] * wx + matrix[5] * wy + matrix[9] * pz + matrix[13], cw = matrix[3] * wx + matrix[7] * wy + matrix[11] * pz + matrix[15];
			if (!(cw > 0)) return null;
			pts.push([(cx / cw * .5 + .5) * width, (.5 - cy / cw * .5) * height]);
		}
		return convexHull(pts);
	}
	dispose() {
		if (!this.gl) return;
		const gl = this.gl;
		for (const m of this.meshes.values()) for (const b of Object.values(m)) {
			gl.deleteBuffer(b.buf);
			gl.deleteVertexArray(b.vao);
		}
		if (this.beam) {
			gl.deleteProgram(this.beam.p);
			gl.deleteVertexArray(this.beam.vao);
			this.beam = null;
		}
		gl.deleteProgram(this.p);
		this.p = null;
		this.gl = null;
	}
};
function buildProgram(gl, vertex, fragment) {
	const program = gl.createProgram();
	for (const [kind, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
		const shader = gl.createShader(kind);
		gl.shaderSource(shader, src);
		gl.compileShader(shader);
		if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
		gl.attachShader(program, shader);
		gl.deleteShader(shader);
	}
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
	return program;
}
function convexHull(points) {
	const sorted = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	if (sorted.length < 3) return sorted;
	const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
	const half = (list) => {
		const out = [];
		for (const pt of list) {
			while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], pt) <= 0) out.pop();
			out.push(pt);
		}
		out.pop();
		return out;
	};
	return [...half(sorted), ...half(sorted.slice().reverse())];
}
export { AvatarRenderer, avatarScale, buildAvatarMesh, createMyMotion, facingYaw, nodAngle, registerAvatar };
