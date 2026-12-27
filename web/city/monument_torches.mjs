import { wirePaper } from "../lib/paper_grain.mjs";
import { compileProgram } from "./traffic.mjs";
import { shaderLook, styledShaders } from "../lib/shader_look.mjs";
import { MU, toM } from "./life.mjs";
import { splitPoints } from "./monument_cells.mjs";
// web/city/monument_torches.mts
var TORCH_STRIDE = 7;
var POOL_RADIUS = 4.6;
function pushTri(data, a, b, c, kind, center) {
	const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
	let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
	const len = Math.hypot(nx, ny, nz);
	if (len < 1e-9) return;
	nx /= len;
	ny /= len;
	nz /= len;
	if (nx * (a[0] - center[0]) + ny * (a[1] - center[1]) + nz * (a[2] - center[2]) < 0) {
		nx = -nx;
		ny = -ny;
		nz = -nz;
	}
	for (const p of [
		a,
		b,
		c
	]) data.push(p[0], p[1], p[2], nx, ny, nz, kind);
}
function pushPost(data, z0, z1, half0, half1, kind) {
	const center = [
		0,
		0,
		(z0 + z1) / 2
	], lo = [
		[
			-half0,
			-half0,
			z0
		],
		[
			half0,
			-half0,
			z0
		],
		[
			half0,
			half0,
			z0
		],
		[
			-half0,
			half0,
			z0
		]
	], hi = [
		[
			-half1,
			-half1,
			z1
		],
		[
			half1,
			-half1,
			z1
		],
		[
			half1,
			half1,
			z1
		],
		[
			-half1,
			half1,
			z1
		]
	];
	for (let i = 0; i < 4; i++) {
		const j = (i + 1) % 4;
		pushTri(data, lo[i], lo[j], hi[j], kind, center);
		pushTri(data, lo[i], hi[j], hi[i], kind, center);
	}
	pushTri(data, hi[0], hi[1], hi[2], kind, center);
	pushTri(data, hi[0], hi[2], hi[3], kind, center);
}
function buildSolid() {
	const data = [];
	pushPost(data, 0, 1.75, .1, .08, 0);
	pushPost(data, 1.75, 2.05, .17, .3, 1);
	const tip = [
		0,
		0,
		2.72
	], base = [
		[
			.2,
			0,
			2
		],
		[
			0,
			.2,
			2
		],
		[
			-.2,
			0,
			2
		],
		[
			0,
			-.2,
			2
		]
	], mid = [
		[
			.16,
			.05,
			2.28
		],
		[
			-.05,
			.16,
			2.28
		],
		[
			-.16,
			-.05,
			2.28
		],
		[
			.05,
			-.16,
			2.28
		]
	];
	for (let i = 0; i < 4; i++) {
		const j = (i + 1) % 4;
		pushTri(data, base[i], base[j], mid[j], 2, [
			0,
			0,
			2.2
		]);
		pushTri(data, base[i], mid[j], mid[i], 2, [
			0,
			0,
			2.2
		]);
		pushTri(data, mid[i], mid[j], tip, 2, [
			0,
			0,
			2.2
		]);
	}
	return new Float32Array(data);
}
function buildPool() {
	const data = [], z = .14, r = POOL_RADIUS;
	for (const p of [
		[-r, -r],
		[r, -r],
		[r, r],
		[-r, -r],
		[r, r],
		[-r, r]
	]) data.push(p[0], p[1], z, 0, 0, 1, 3);
	return new Float32Array(data);
}
var VS = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in float a_kind;
layout(location=3) in vec2 a_inst;   // 동 · 북 자리(m)
uniform mat4 u_matrix; uniform float u_mu, u_grow; uniform vec2 u_at;
out vec3 v_n; out float v_k; out vec3 v_p; out float v_ph;
void main(){
  v_n = vec3(a_nrm.x, -a_nrm.y, a_nrm.z); v_k = a_kind; v_p = a_pos;
  v_ph = fract(sin(dot(a_inst, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;   // 횃불마다 다른 흔들림 박자
  gl_Position = u_matrix * vec4((u_at + vec2(a_pos.x + a_inst.x, -(a_pos.y + a_inst.y))) * u_mu, a_pos.z * u_mu * u_grow, 1.);
}`;
var FS = `#version 300 es
precision highp float; in vec3 v_n; in float v_k; in vec3 v_p; in float v_ph; uniform float u_time, u_grow; uniform vec3 u_col[3];
out vec4 o;
void main(){
  int k = int(v_k + .5);
  float flick = .86 + .1 * sin(u_time * 9. + v_ph) + .06 * sin(u_time * 23. + v_ph * 2.3);
  if (k == 3) {   // 땅에 번지는 따뜻한 빛: 가운데가 밝고 가장자리로 부드럽게
    float r = length(v_p.xy) / ${POOL_RADIUS.toFixed(1)}; float a = pow(max(1. - r, 0.), 2.2) * .55 * flick * u_grow;
    // 알파 = 가장 진한 채널. 알파 0 에 색만 두면 색 프로필을 바꾸는 화면(P3 맥 · 휴대폰)에서 브라우저가 색을 버려 빛이 뚝 잘리거나 사라진다.
    // 알파만큼 밑의 어두운 땅(약 .17)이 가려지는 몫을 색에 더해, 그냥 더한 것과 같은 밝기로 보인다
    o = vec4(vec3(1.2, .8, .46), 1.2) * a; return;
  }
  if (k == 2) { float t = clamp((v_p.z - 2.) / .72, 0., 1.); o = vec4(mix(vec3(1., .62, .18), vec3(1., .93, .6), t) * (.9 + .15 * flick), 1.); return; }
  vec3 n = normalize(v_n); float up = .3 + .7 * max(n.z, 0.), near = exp(-max(v_p.z - 1.7, 0.) * 2.2);
  o = vec4(u_col[k] * (.35 * up + vec3(1., .62, .3) * .9 * near), 1.);   // 기둥 · 불통: 달빛 아래 어둡고 불꽃 가까이만 따뜻하게
}`;
var TORCH_TOP = 4;
var PalaceTorches = class {
	parts = [];
	groves = [];
	init(gl) {
		this.gl = gl;
		this.program(gl);
		for (const data of [buildSolid(), buildPool()]) {
			const b = gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, b);
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
			this.parts.push({
				va: null,
				b,
				n: data.length / TORCH_STRIDE
			});
		}
	}
	program(gl) {
		const { vs, fs } = styledShaders("torch", VS, FS);
		this.look = shaderLook();
		this.p = compileProgram(gl, vs, fs);
		wirePaper(gl, this.p);
		this.u = Object.fromEntries([
			"u_matrix",
			"u_mu",
			"u_grow",
			"u_at",
			"u_time",
			"u_col"
		].map((name) => [name, gl.getUniformLocation(this.p, name)]));
	}
	addGrove(zone, lngLat, points) {
		if (this.groves.some((each) => each.zone === zone)) return;
		const gl = this.gl, at = toM(lngLat[0], lngLat[1]), cells = [];
		for (const cell of splitPoints(at, [points])) {
			const list = cell.items[0], count = list.length / 2, inst = new Float32Array(count * 2);
			for (let i = 0; i < inst.length; i++) inst[i] = list[i] / 10;
			const ib = gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, ib);
			gl.bufferData(gl.ARRAY_BUFFER, inst, gl.STATIC_DRAW);
			const vas = this.parts.map((part) => {
				const va = gl.createVertexArray();
				gl.bindVertexArray(va);
				gl.bindBuffer(gl.ARRAY_BUFFER, part.b);
				for (const [loc, size, off] of [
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
						1,
						6
					]
				]) {
					gl.enableVertexAttribArray(loc);
					gl.vertexAttribPointer(loc, size, gl.FLOAT, false, TORCH_STRIDE * 4, off * 4);
				}
				gl.bindBuffer(gl.ARRAY_BUFFER, ib);
				gl.enableVertexAttribArray(3);
				gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 8, 0);
				gl.vertexAttribDivisor(3, 1);
				gl.bindVertexArray(null);
				return va;
			});
			const pad = 2;
			cells.push({
				rect: [
					cell.rect[0] - pad,
					cell.rect[1] + pad,
					cell.rect[2] - pad,
					cell.rect[3] + pad
				],
				inst: ib,
				count,
				vas
			});
		}
		this.groves.push({
			zone,
			at,
			cells
		});
	}
	render(gl, MT, { dark, grow }) {
		if (!dark || !this.groves.length) return;
		if (this.look !== shaderLook()) {
			gl.deleteProgram(this.p);
			this.program(gl);
		}
		const u = this.u;
		gl.useProgram(this.p);
		gl.uniformMatrix4fv(u.u_matrix, false, MT);
		gl.uniform1f(u.u_mu, MU);
		gl.uniform1f(u.u_time, performance.now() / 1e3 % 1e3);
		gl.uniform3fv(u.u_col, new Float32Array([
			.36,
			.25,
			.17,
			.2,
			.19,
			.18,
			0,
			0,
			0
		]));
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(gl.LEQUAL);
		gl.disable(gl.CULL_FACE);
		for (const grove of this.groves) {
			gl.uniform2fv(u.u_at, grove.at);
			for (const cell of grove.cells) {
				const g = grow(grove.zone, cell.rect, TORCH_TOP);
				if (g <= 0 || !cell.count) continue;
				gl.uniform1f(u.u_grow, g);
				gl.disable(gl.BLEND);
				gl.depthMask(true);
				gl.bindVertexArray(cell.vas[0]);
				gl.drawArraysInstanced(gl.TRIANGLES, 0, this.parts[0].n, cell.count);
				gl.enable(gl.BLEND);
				gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
				gl.depthMask(false);
				gl.bindVertexArray(cell.vas[1]);
				gl.drawArraysInstanced(gl.TRIANGLES, 0, this.parts[1].n, cell.count);
			}
		}
		gl.depthMask(true);
		gl.disable(gl.BLEND);
		gl.bindVertexArray(null);
	}
	dispose() {
		const gl = this.gl;
		for (const grove of this.groves) for (const cell of grove.cells) {
			gl.deleteBuffer(cell.inst);
			for (const va of cell.vas) gl.deleteVertexArray(va);
		}
		for (const each of this.parts) gl.deleteBuffer(each.b);
		this.parts = [];
		this.groves = [];
		gl.deleteProgram(this.p);
	}
};
export { PalaceTorches };
