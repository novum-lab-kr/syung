// web/lib/paper_grain.mts
var SIZE = 512;
var UNIT = 12;
var PAPER = {
	light: {
		tooth: .3,
		fibre: .07,
		up: .4
	},
	dark: {
		tooth: .65,
		fibre: .2,
		up: 1
	}
};
var INK_SKIP = {
	light: .34,
	dark: .3
};
var hash = (x, y, seed) => {
	let mix = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2246822519);
	mix = Math.imul(mix ^ mix >>> 13, 1274126177);
	return ((mix ^ mix >>> 16) >>> 0) / 4294967296;
};
function noise(u, v, cells, seed) {
	const x = u * cells, y = v * cells, col = Math.floor(x), row = Math.floor(y), fx = x - col, fy = y - row, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
	const at = (i, j) => hash((i % cells + cells) % cells, (j % cells + cells) % cells, seed);
	return (at(col, row) * (1 - sx) + at(col + 1, row) * sx) * (1 - sy) + (at(col, row + 1) * (1 - sx) + at(col + 1, row + 1) * sx) * sy;
}
function noiseGrid(cells, seed) {
	const table = new Float64Array(cells * cells), wrap = (at) => at >= 0 && at < cells ? at : (at % cells + cells) % cells;
	for (let row = 0; row < cells; row++) for (let col = 0; col < cells; col++) table[row * cells + col] = hash(col, row, seed);
	return (u, v) => {
		const x = u * cells, y = v * cells, col = Math.floor(x) | 0, row = Math.floor(y) | 0, fx = x - col, fy = y - row, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
		const left = wrap(col), right = wrap(col + 1), top = wrap(row) * cells, below = wrap(row + 1) * cells;
		return (table[top + left] * (1 - sx) + table[top + right] * sx) * (1 - sy) + (table[below + left] * (1 - sx) + table[below + right] * sx) * sy;
	};
}
function paperTexture(size = SIZE) {
	const data = new Uint8Array(size * size * 4), height = new Float32Array(size * size), fibre = new Float32Array(size * size), wrap = (value) => (value % size + size) % size;
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
		const u = x / size, v = y / size, bendU = u + .012 * (noise(u, v, 32, 31) - .5), bendV = v + .012 * (noise(u, v, 32, 32) - .5);
		height[y * size + x] = .5 * noise(bendU, bendV, 128, 33) + .5 * noise(bendU, bendV, 210, 34);
	}
	for (let hair = 0; hair < 110; hair++) {
		let x = hash(hair, 1, 41) * size, y = hash(hair, 2, 41) * size, angle = hash(hair, 3, 41) * Math.PI * 2;
		const length = 22 + 46 * hash(hair, 4, 41), curl = (hash(hair, 5, 41) - .5) * .07, strength = .45 + .55 * hash(hair, 6, 41);
		for (let along = 0; along < length; along += .5) {
			x += Math.cos(angle) * .5;
			y += Math.sin(angle) * .5;
			angle += curl * .5;
			const tip = Math.min(1, along / 5, (length - along) / 5) * strength, col = Math.floor(x), row = Math.floor(y);
			for (let j = -1; j <= 2; j++) for (let i = -1; i <= 2; i++) {
				const at = wrap(row + j) * size + wrap(col + i);
				fibre[at] = Math.max(fibre[at], tip * Math.max(0, 1 - Math.hypot(col + i - x, row + j - y) / 1.35));
			}
		}
	}
	bumpMean = hairMean = 0;
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
		const at = y * size + x, slope = height[wrap(y + 1) * size + wrap(x + 1)] - height[at], bump = height[at] - .5;
		data[at * 4] = Math.round(Math.max(0, Math.min(1, .5 + slope * .7 + bump * .3)) * 255);
		data[at * 4 + 1] = Math.round(fibre[at] * 255);
		data[at * 4 + 3] = 255;
		bumpMean += Math.abs(data[at * 4] / 255 - .5) / 2 / (size * size);
		hairMean += fibre[at] / (size * size);
	}
	return data;
}
var pixels = null;
var bumpMean = 0;
var hairMean = 0;
var paperLift = (grain, theme) => grain.tooth * (1 - grain.up) * bumpMean - (theme === "dark" ? 1 : -1) * grain.fibre * hairMean;
var four = (theme) => {
	const { tooth, fibre, up } = PAPER[theme];
	return `vec4(${[
		tooth,
		theme === "dark" ? fibre : -fibre,
		up,
		INK_SKIP[theme]
	].map((value) => value.toFixed(3)).join(",")})`;
};
var PAPER_GLSL = `
uniform highp sampler2D u_paper;uniform vec3 u_paperFit;   // 한 장의 폭(화소) · 요철 평균 · 섬유 평균
vec3 paperOver(vec3 c,vec3 white,vec2 p,bool night){
  float span=max(max(length(dFdx(p)),length(dFdy(p))),1e-7)*u_paperFit.x,level=log2(span),base=floor(level),t=level-base,lod=log2(512.0/u_paperFit.x)+t;
  vec2 at=p/exp2(base),near=textureLod(u_paper,at,lod).rg-vec2(0.5,0.0),wide=textureLod(u_paper,at*0.5,lod-1.0).rg-vec2(0.5,0.0);
  float bump=mix(near.r,wide.r,t)/sqrt(t*t+(1.0-t)*(1.0-t)),hair=mix(near.g,wide.g,t);
  vec4 k=night?${four("dark")}:${four("light")};
  c=mix(c,white,k.w*smoothstep(0.0,0.12,-bump));   // 파인 자리는 잉크가 덜 묻는다(빈 종이는 그대로)
  return c*(1.0+bump*(bump>0.0?k.z:1.0)*k.x+hair*k.y+k.x*(1.0-k.z)*u_paperFit.y-k.y*u_paperFit.z);
}
`;
var sheets = /* @__PURE__ */ new WeakMap();
function paperSheet(gl) {
	let sheet = sheets.get(gl);
	if (sheet && gl.isTexture(sheet)) return sheet;
	sheet = gl.createTexture();
	sheets.set(gl, sheet);
	const active = gl.getParameter(gl.ACTIVE_TEXTURE);
	gl.activeTexture(gl.TEXTURE0 + UNIT);
	gl.bindTexture(gl.TEXTURE_2D, sheet);
	gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
	gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
	gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SIZE, SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels ??= paperTexture());
	gl.generateMipmap(gl.TEXTURE_2D);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
	gl.activeTexture(active);
	return sheet;
}
function wirePaper(gl, program) {
	const at = gl.getUniformLocation(program, "u_paper");
	if (!at) return;
	paperSheet(gl);
	const canvas = gl.canvas, ratio = canvas.clientWidth ? canvas.width / canvas.clientWidth : globalThis.devicePixelRatio || 1, before = gl.getParameter(gl.CURRENT_PROGRAM);
	gl.useProgram(program);
	gl.uniform1i(at, UNIT);
	gl.uniform3f(gl.getUniformLocation(program, "u_paperFit"), 350 * ratio, bumpMean, hairMean);
	gl.useProgram(before);
}
export { PAPER, PAPER_GLSL, noise, noiseGrid, paperLift, paperSheet, paperTexture, wirePaper };
