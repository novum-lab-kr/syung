import { PEN_LINES_GLSL, groundFromScreen, penPhase } from "../lib/pen_lines.mjs";
// web/map/sun.mts
function hull(pts) {
	pts = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
	for (const p of pts) {
		while (lo.length > 1 && c(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
		lo.push(p);
	}
	for (const p of pts.reverse()) {
		while (up.length > 1 && c(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop();
		up.push(p);
	}
	return lo.slice(0, -1).concat(up.slice(0, -1));
}
var SunShadowLayer = class {
	constructor() {
		this.id = "sun-shadows";
		this.type = "custom";
		this.renderingMode = "2d";
		this.geo = null;
		this.alpha = 0;
	}
	set(geo, alpha) {
		this.geo = geo;
		this.alpha = alpha;
		this.dirty = true;
	}
	onAdd(map, gl) {
		this.map = map;
		const sh = (t, src) => {
			const x = gl.createShader(t);
			gl.shaderSource(x, src);
			gl.compileShader(x);
			if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x));
			return x;
		};
		const prog = (v, f) => {
			const p = gl.createProgram();
			gl.attachShader(p, sh(gl.VERTEX_SHADER, v));
			gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f));
			gl.linkProgram(p);
			return p;
		};
		this.pMask = prog(`#version 300 es
in vec2 a;uniform mat4 m;void main(){gl_Position=m*vec4(a,0.,1.);}`, `#version 300 es
precision mediump float;out vec4 o;void main(){o=vec4(1.);}`);
		this.pComp = prog(`#version 300 es
in vec2 a;out vec2 uv;void main(){uv=a*.5+.5;gl_Position=vec4(a,0.,1.);}`, `#version 300 es
precision mediump float;in vec2 uv;uniform sampler2D t;uniform vec4 c;out vec4 o;void main(){o=c*texture(t,uv).a;}`);
		this.buf = gl.createBuffer();
		this.quad = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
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
		]), gl.STATIC_DRAW);
		this.tex = gl.createTexture();
		this.fbo = gl.createFramebuffer();
		this.w = 0;
		this.h = 0;
		this.loc = {
			m: gl.getUniformLocation(this.pMask, "m"),
			t: gl.getUniformLocation(this.pComp, "t"),
			c: gl.getUniformLocation(this.pComp, "c"),
			aMask: gl.getAttribLocation(this.pMask, "a"),
			aComp: gl.getAttribLocation(this.pComp, "a")
		};
	}
	softProgram(gl) {
		if (this.pSoft && this.locSoft) return this.locSoft;
		const sh = (t, src) => {
			const x = gl.createShader(t);
			gl.shaderSource(x, src);
			gl.compileShader(x);
			if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x));
			return x;
		};
		const p = gl.createProgram();
		gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
in vec2 a;out vec2 uv;void main(){uv=a*.5+.5;gl_Position=vec4(a,0.,1.);}`));
		gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
precision mediump float;in vec2 uv;uniform sampler2D t;uniform vec4 c;uniform vec2 d;out vec4 o;
void main(){float m=(texture(t,uv+d*vec2(.8,.8)).a+texture(t,uv+d*vec2(-.8,.8)).a+texture(t,uv+d*vec2(.8,-.8)).a+texture(t,uv+d*vec2(-.8,-.8)).a)*.25;
  o=c*smoothstep(0.,1.,m)*(1.-.28*smoothstep(.7,1.,m));}`));
		gl.linkProgram(p);
		this.pSoft = p;
		return this.locSoft = {
			t: gl.getUniformLocation(p, "t"),
			c: gl.getUniformLocation(p, "c"),
			d: gl.getUniformLocation(p, "d"),
			a: gl.getAttribLocation(p, "a")
		};
	}
	hatchProgram(gl) {
		if (this.pHatch && this.locHatch) return this.locHatch;
		const sh = (t, src) => {
			const x = gl.createShader(t);
			gl.shaderSource(x, src);
			gl.compileShader(x);
			if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x));
			return x;
		};
		const p = gl.createProgram();
		gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
in vec2 a;uniform mat3 g;out vec2 uv;out highp vec3 at;void main(){uv=a*.5+.5;at=g*vec3(a,1.);gl_Position=vec4(a,0.,1.);}`));
		gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;in vec2 uv;in highp vec3 at;uniform sampler2D t;uniform vec4 c;uniform vec2 d,o;out vec4 k;${PEN_LINES_GLSL}
void main(){float m=(texture(t,uv+d*vec2(.6,.6)).a+texture(t,uv+d*vec2(-.6,.6)).a+texture(t,uv+d*vec2(.6,-.6)).a+texture(t,uv+d*vec2(-.6,-.6)).a)*.25;
  vec2 q=at.xy/at.z;float way=q.x*.78+q.y*.62,slope=length(vec2(dFdx(way),dFdy(way)));way+=o.x*.78+o.y*.62;
  k=c*smoothstep(.25,.75,m)*(penLines(way,slope,8.,.95)*.9+.1);}`));
		gl.bindAttribLocation(p, this.loc.aComp, "a");
		gl.linkProgram(p);
		this.pHatch = p;
		return this.locHatch = {
			t: gl.getUniformLocation(p, "t"),
			c: gl.getUniformLocation(p, "c"),
			d: gl.getUniformLocation(p, "d"),
			g: gl.getUniformLocation(p, "g"),
			o: gl.getUniformLocation(p, "o")
		};
	}
	render(gl, options) {
		if (!this.geo || !this.geo.data.length || this.alpha <= 0) return;
		const part = this.soft && this.soft > 1 ? this.soft : 1, FW = gl.drawingBufferWidth, FH = gl.drawingBufferHeight, W = Math.max(1, Math.round(FW / part)), H = Math.max(1, Math.round(FH / part)), L = this.loc;
		if (W !== this.w || H !== this.h) {
			gl.bindTexture(gl.TEXTURE_2D, this.tex);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
			this.w = W;
			this.h = H;
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
		gl.viewport(0, 0, W, H);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.disable(gl.DEPTH_TEST);
		gl.disable(gl.STENCIL_TEST);
		gl.disable(gl.BLEND);
		gl.disable(gl.CULL_FACE);
		gl.disable(gl.SCISSOR_TEST);
		gl.colorMask(true, true, true, true);
		gl.bindVertexArray(null);
		const M = options.defaultProjectionData.mainMatrix, MT = Array.from(M), { ox, oy } = this.geo;
		for (let r = 0; r < 4; r++) MT[12 + r] = M[r] * ox + M[4 + r] * oy + M[12 + r];
		gl.useProgram(this.pMask);
		gl.uniformMatrix4fv(L.m, false, new Float32Array(MT));
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
		if (this.dirty) {
			gl.bufferData(gl.ARRAY_BUFFER, this.geo.data, gl.DYNAMIC_DRAW);
			this.dirty = false;
		}
		gl.enableVertexAttribArray(L.aMask);
		gl.vertexAttribPointer(L.aMask, 2, gl.FLOAT, false, 0, 0);
		gl.drawArrays(gl.TRIANGLES, 0, this.geo.data.length / 2);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, FW, FH);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		const a = this.alpha, C = this.color || [
			.11,
			.17,
			.2
		];
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.tex);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
		if (this.hatch) {
			const S = this.hatchProgram(gl), centre = this.map.getCenter(), lat = centre.lat * Math.PI / 180, x = centre.lng / 360 + .5, y = .5 - Math.log(Math.tan(Math.PI / 4 + lat / 2)) / (2 * Math.PI), k = this.hatch;
			gl.useProgram(this.pHatch);
			gl.uniform1i(S.t, 0);
			gl.uniform4f(S.c, C[0] * k, C[1] * k, C[2] * k, k);
			gl.uniform2f(S.d, 1 / W, 1 / H);
			gl.uniformMatrix3fv(S.g, false, groundFromScreen(M, x, y));
			gl.uniform2f(S.o, ...penPhase(x, y));
			gl.enableVertexAttribArray(L.aComp);
			gl.vertexAttribPointer(L.aComp, 2, gl.FLOAT, false, 0, 0);
		} else if (part > 1) {
			const S = this.softProgram(gl);
			gl.useProgram(this.pSoft);
			gl.uniform1i(S.t, 0);
			gl.uniform4f(S.c, C[0] * a, C[1] * a, C[2] * a, a);
			gl.uniform2f(S.d, 1 / W, 1 / H);
			gl.enableVertexAttribArray(S.a);
			gl.vertexAttribPointer(S.a, 2, gl.FLOAT, false, 0, 0);
		} else {
			gl.useProgram(this.pComp);
			gl.uniform1i(L.t, 0);
			gl.uniform4f(L.c, C[0] * a, C[1] * a, C[2] * a, a);
			gl.enableVertexAttribArray(L.aComp);
			gl.vertexAttribPointer(L.aComp, 2, gl.FLOAT, false, 0, 0);
		}
		gl.drawArrays(gl.TRIANGLES, 0, 6);
	}
};
export { SunShadowLayer, hull };
