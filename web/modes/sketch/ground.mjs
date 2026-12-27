import { PEN_LINES_GLSL, groundFromScreen, penPhase } from "../../lib/pen_lines.mjs";
import { noise, noiseGrid, paperLift, paperSheet } from "../../lib/paper_grain.mjs";
// web/modes/sketch/ground.mts
var WASH = "watercolor-wash";
var MOSS = "watercolor-moss";
var SHORE = "watercolor-shore";
var TIDE = "watercolor-tide";
var TIDE_START = "watercolor-tide-start";
var UNDER = [
	"sun-shadows",
	"bm-rail",
	"routes"
];
var SIZE = 512;
var pixels = null;
var byte = (value) => Math.round(Math.max(0, Math.min(1, value)) * 255);
function washTexture(size = SIZE) {
	const data = new Uint8Array(size * size * 4), bendX = noiseGrid(6, 1), bendY = noiseGrid(6, 2), wide = noiseGrid(4, 3), middle = noiseGrid(9, 4), small = noiseGrid(21, 5), tiny = noiseGrid(47, 6);
	const poolWide = noiseGrid(5, 7), poolSmall = noiseGrid(17, 8), paperWide = noiseGrid(128, 9), paperFine = noiseGrid(256, 10), dabWide = noiseGrid(13, 11), dabFine = noiseGrid(83, 12);
	for (let y = 0, at = 0; y < size; y++) for (let x = 0; x < size; x++, at += 4) {
		const u = x / size, v = y / size, bendU = u + .05 * (bendX(u, v) - .5), bendV = v + .05 * (bendY(u, v) - .5);
		const pool = poolWide(bendU, bendV) * .7 + poolSmall(bendU, bendV) * .3;
		data[at] = byte(.5 * wide(bendU, bendV) + .27 * middle(bendU, bendV) + .15 * small(bendU, bendV) + .08 * tiny(u, v));
		data[at + 1] = byte(Math.max(0, 1 - Math.abs(pool - .52) / .035) * (pool > .52 ? .45 : 1));
		data[at + 2] = byte(.5 * paperWide(u, v) + .5 * paperFine(u, v));
		data[at + 3] = byte(dabWide(bendU, bendV) * .55 + dabFine(u, v) * .45);
	}
	return data;
}
var VS = `#version 300 es
in vec2 a_at;uniform mat4 u_matrix;uniform vec2 u_reach,u_phase;uniform float u_tile;out vec2 v_uv;out vec2 v_at;
void main(){v_at=a_at;vec2 d=a_at*u_reach;v_uv=u_phase+d*u_tile;gl_Position=u_matrix*vec4(d,0.0,1.0);}`;
var FS = `#version 300 es
precision highp float;in vec2 v_uv;in vec2 v_at;uniform sampler2D u_wash;uniform float u_mix,u_wet,u_grain,u_moss,u_glaze;out vec4 o;
vec3 paint(vec2 uv){vec4 t=texture(u_wash,uv),w=texture(u_wash,uv*0.37+vec2(0.31,0.73));
  if(u_moss>0.5){float dab=smoothstep(0.50,0.74,t.a)*smoothstep(0.40,0.62,w.r),shade=smoothstep(0.50,0.66,w.r)*0.5;return 1.0-(dab*0.5+shade)*vec3(0.24,0.17,0.24);}   // 이끼 얼룩: 물 아래 층에만
  float cloud=(t.r*0.55+w.r*0.45-0.5)*1.5;
  vec3 c=vec3(1.0+cloud);c*=mix(vec3(1.0),vec3(0.985,1.0,0.97),clamp(cloud*2.0,0.0,1.0));
  c-=0.07*t.g*vec3(1.0,0.85,0.9);
  if(u_glaze>0.0){vec4 s=texture(u_wash,vec2(uv.x*0.23+uv.y*0.09,uv.y*0.61-uv.x*0.05)+0.17);float lap=s.r*0.7+t.a*0.3,over=smoothstep(0.47,0.53,lap),wet=over*(1.0-smoothstep(0.53,0.64,lap));
    c*=1.0-u_glaze*(0.035*over+0.05*wet)*vec3(1.0,0.9,0.95);}   // 겹친 붓질: 마른 위에 한 번 더 칠한 겹 — 경계 안쪽에 물감이 고인다(경계를 칼같이 자르면 위장 무늬처럼 보여 조금 풀었다)
  return c;}
void main(){
  vec3 c=mix(paint(v_uv),paint(v_uv*2.0),u_mix);
  float grain=mix(texture(u_wash,v_uv*3.0).b,texture(u_wash,v_uv*6.0).b,u_mix)-0.5;
  float far=1.0-smoothstep(0.75,1.0,length(v_at));
  c=1.0+((c-1.0)*u_wet+grain*u_grain*0.22*(1.0-u_moss))*far;
  o=vec4(clamp(c*0.5,0.0,1.0),1.0);
}`;
var PAPER_FS = `#version 300 es
precision highp float;in vec2 v_uv;in vec2 v_at;uniform sampler2D u_wash;uniform float u_mix,u_tooth,u_fibre,u_up,u_lift;out vec4 o;
void main(){
  vec2 near=texture(u_wash,v_uv*2.0).rg-vec2(0.5,0.0),fine=texture(u_wash,v_uv*4.0).rg-vec2(0.5,0.0);
  float bump=mix(near.r,fine.r,u_mix)/sqrt(u_mix*u_mix+(1.0-u_mix)*(1.0-u_mix)),hair=mix(near.g,fine.g,u_mix);
  float far=1.0-smoothstep(0.75,1.0,length(v_at));
  float c=1.0+(bump*(bump>0.0?u_up:1.0)*u_tooth+hair*u_fibre+u_lift)*far;
  o=vec4(vec3(clamp(c*0.5,0.0,1.0)),1.0);
}`;
function build(gl, paper) {
	const program = gl.createProgram();
	for (const [type, source] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, paper ? PAPER_FS : FS]]) {
		const shader = gl.createShader(type);
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
		gl.deleteShader(shader);
	}
	gl.bindAttribLocation(program, 0, "a_at");
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("수채화 번짐 셰이더: " + gl.getProgramInfoLog(program));
	const texture = paper ? paperSheet(gl) : gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, texture);
	if (!paper) {
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SIZE, SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels ??= washTexture());
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
	}
	const vao = gl.createVertexArray(), quad = gl.createBuffer();
	gl.bindVertexArray(vao);
	gl.bindBuffer(gl.ARRAY_BUFFER, quad);
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
		-1,
		-1,
		1,
		-1,
		-1,
		1,
		1,
		1
	]), gl.STATIC_DRAW);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
	gl.bindVertexArray(null);
	const places = /* @__PURE__ */ new Map();
	return {
		program,
		texture,
		quad,
		vao,
		at: (name) => {
			if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
			return places.get(name);
		}
	};
}
function washLayer(map, spec, theme, moss = false) {
	let built = null;
	const paper = moss ? void 0 : spec.paper?.[theme];
	return {
		id: moss ? MOSS : WASH,
		type: "custom",
		renderingMode: "2d",
		onRemove(_map, context) {
			const gl = context;
			if (built) {
				gl.deleteProgram(built.program);
				if (!paper) gl.deleteTexture(built.texture);
				gl.deleteBuffer(built.quad);
				gl.deleteVertexArray(built.vao);
			}
			built = null;
		},
		render(context, options) {
			const gl = context;
			built ??= build(gl, !!paper);
			const main = options.defaultProjectionData.mainMatrix, centre = map.getCenter(), rad = centre.lat * Math.PI / 180, x = centre.lng / 360 + .5, y = .5 - Math.log(Math.tan(Math.PI / 4 + rad / 2)) / (2 * Math.PI);
			const matrix = Float32Array.from(main);
			for (let row = 0; row < 4; row++) matrix[12 + row] = main[row] * x + main[4 + row] * y + main[12 + row];
			const zoom = map.getZoom(), step = Math.floor(zoom), tiles = 2 ** step * 512 / 700, canvas = map.getCanvas(), reach = 6 * Math.max(canvas.clientWidth, canvas.clientHeight) / (512 * 2 ** zoom);
			const phase = (value) => {
				const turns = value * tiles;
				return turns - 100 * Math.floor(turns / 100);
			};
			gl.useProgram(built.program);
			gl.bindVertexArray(built.vao);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, built.texture);
			gl.uniformMatrix4fv(built.at("u_matrix"), false, matrix);
			gl.uniform2f(built.at("u_reach"), reach, reach);
			gl.uniform2f(built.at("u_phase"), phase(x), phase(y));
			gl.uniform1f(built.at("u_tile"), tiles);
			gl.uniform1i(built.at("u_wash"), 0);
			gl.uniform1f(built.at("u_mix"), zoom - step);
			gl.uniform1f(built.at("u_wet"), spec.wash * (theme === "dark" ? .8 : 1));
			gl.uniform1f(built.at("u_grain"), spec.grain);
			gl.uniform1f(built.at("u_moss"), moss ? 1 : 0);
			gl.uniform1f(built.at("u_glaze"), moss ? 0 : spec.glaze ?? 0);
			if (paper) {
				const fibre = theme === "dark" ? paper.fibre : -paper.fibre;
				gl.uniform1f(built.at("u_tooth"), paper.tooth);
				gl.uniform1f(built.at("u_fibre"), fibre);
				gl.uniform1f(built.at("u_up"), paper.up);
				gl.uniform1f(built.at("u_lift"), paperLift(paper, theme));
			}
			gl.disable(gl.DEPTH_TEST);
			gl.disable(gl.STENCIL_TEST);
			gl.disable(gl.CULL_FACE);
			gl.enable(gl.BLEND);
			gl.blendEquation(gl.FUNC_ADD);
			gl.blendFuncSeparate(gl.DST_COLOR, gl.SRC_COLOR, gl.ZERO, gl.ONE);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			gl.bindVertexArray(null);
		}
	};
}
var TIDE_VS = `#version 300 es
in vec2 a_at;uniform mat3 u_ground;out highp vec3 v_at;void main(){v_at=u_ground*vec3(a_at,1.);gl_Position=vec4(a_at,0.,1.);}`;
var TIDE_FS = `#version 300 es
precision highp float;in highp vec3 v_at;uniform vec2 u_phase;uniform vec4 u_ink;out vec4 o;${PEN_LINES_GLSL}
float hash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float cell(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
// 한 단계의 물결: 줄마다 어긋난 짧은 물결 획. size 줄 간격(땅 단위)
float waves(vec2 p,float size,float unit){
  vec2 q=p/size;float row=floor(q.y),shift=hash(vec2(row,7.))*9.,along=q.x*.5+shift,part=floor(along),t=fract(along);
  float keep=step(.26,hash(vec2(part,row))),half_w=.24+.20*hash(vec2(row,part+3.)),body=1.-smoothstep(half_w*.55,half_w,abs(t-.5));
  float bend=sin(q.x*4.2+shift*3.)*.13,d=abs(fract(q.y)-.5-bend-(hash(vec2(part,row+5.))-.5)*.3)*size/unit;
  return (1.-smoothstep(.1,1.15,d))*body*keep;}
void main(){
  if(v_at.z<=0.){o=vec4(0.);return;}
  vec2 q=v_at.xy/v_at.z;float unit=max(length(vec2(dFdx(q.y),dFdy(q.y))),1e-7),level=log2(unit*13.),base=floor(level),size=exp2(base);vec2 p=q+u_phase;
  float line=mix(waves(p,size,unit),waves(p,size*2.,unit),smoothstep(.0,1.,level-base));
  o=u_ink*line;}`;
function tideLayer(map, theme, start) {
	let program = null, quad = null, vao = null, at = {};
	return {
		id: start ? TIDE_START : TIDE,
		type: "custom",
		renderingMode: "2d",
		onRemove(_map, context) {
			const gl = context;
			gl.deleteProgram(program);
			gl.deleteBuffer(quad);
			gl.deleteVertexArray(vao);
			program = quad = vao = null;
		},
		render(context, options) {
			const gl = context;
			gl.disable(gl.SCISSOR_TEST);
			if (start) {
				gl.colorMask(false, false, false, true);
				gl.clearColor(0, 0, 0, 0);
				gl.clear(gl.COLOR_BUFFER_BIT);
				gl.colorMask(true, true, true, true);
				return;
			}
			if (!program) {
				program = gl.createProgram();
				for (const [type, source] of [[gl.VERTEX_SHADER, TIDE_VS], [gl.FRAGMENT_SHADER, TIDE_FS]]) {
					const shader = gl.createShader(type);
					gl.shaderSource(shader, source);
					gl.compileShader(shader);
					gl.attachShader(program, shader);
					gl.deleteShader(shader);
				}
				gl.bindAttribLocation(program, 0, "a_at");
				gl.linkProgram(program);
				if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("물결 셰이더: " + gl.getProgramInfoLog(program));
				at = Object.fromEntries([
					"u_ground",
					"u_phase",
					"u_ink"
				].map((name) => [name, gl.getUniformLocation(program, name)]));
				vao = gl.createVertexArray();
				quad = gl.createBuffer();
				gl.bindVertexArray(vao);
				gl.bindBuffer(gl.ARRAY_BUFFER, quad);
				gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
					-1,
					-1,
					1,
					-1,
					-1,
					1,
					1,
					1
				]), gl.STATIC_DRAW);
				gl.enableVertexAttribArray(0);
				gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
			}
			const centre = map.getCenter(), rad = centre.lat * Math.PI / 180, x = centre.lng / 360 + .5, y = .5 - Math.log(Math.tan(Math.PI / 4 + rad / 2)) / (2 * Math.PI), night = theme === "dark", ink = night ? [
				.22,
				.46,
				.72,
				.8
			] : [
				.88,
				.62,
				.2,
				1
			];
			gl.useProgram(program);
			gl.bindVertexArray(vao);
			gl.uniformMatrix3fv(at.u_ground, false, groundFromScreen(options.defaultProjectionData.mainMatrix, x, y));
			gl.uniform2f(at.u_phase, ...penPhase(x, y));
			gl.uniform4f(at.u_ink, ink[0] * ink[3], ink[1] * ink[3], ink[2] * ink[3], ink[3]);
			gl.disable(gl.DEPTH_TEST);
			gl.disable(gl.STENCIL_TEST);
			gl.disable(gl.CULL_FACE);
			gl.enable(gl.BLEND);
			gl.blendEquation(gl.FUNC_ADD);
			gl.blendEquationSeparate(night ? gl.FUNC_ADD : gl.FUNC_REVERSE_SUBTRACT, gl.FUNC_ADD);
			gl.blendFuncSeparate(gl.DST_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			gl.blendEquation(gl.FUNC_ADD);
			gl.bindVertexArray(null);
			gl.colorMask(false, false, false, true);
			gl.clearColor(0, 0, 0, 1);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.colorMask(true, true, true, true);
			gl.clearColor(0, 0, 0, 0);
		}
	};
}
function strokePattern(hex, look, ink, fine = false, lines = false, wide = false) {
	const ROAD_W = fine ? 768 : 256, ROAD_H = fine ? 96 : 32;
	const rgb = (color) => [
		1,
		3,
		5
	].map((at) => parseInt(color.slice(at, at + 2), 16)), fill = rgb(hex), line = rgb(ink), data = new Uint8Array(ROAD_W * ROAD_H * 4);
	const sides = (wide, fine, most, rest) => [1, 2].map((side) => {
		const wideAt = noiseGrid(wide, side), fineAt = noiseGrid(fine, side + 4);
		return Float64Array.from({ length: ROAD_W }, (_, x) => wideAt(x / ROAD_W, side * .37) * most + fineAt(x / ROAD_W, side * .61) * rest);
	});
	const raggedOf = sides(14, 52, .6, .4), swayOf = lines && fine ? sides(4, 13, .7, .3) : null;
	const bristleAt = noiseGrid(64, 9), flowAt = look === "stain" ? noiseGrid(5, 21) : null;
	for (let y = 0; y < ROAD_H; y++) for (let x = 0; x < ROAD_W; x++) {
		const u = x / ROAD_W, edge = Math.min(y + .5, ROAD_H - y - .5) / ROAD_H;
		const ragged = raggedOf[y < ROAD_H / 2 ? 0 : 1][x], bristle = bristleAt(u, y / ROAD_H);
		const sway = swayOf ? swayOf[y < ROAD_H / 2 ? 0 : 1][x] : ragged;
		let alpha = 1, color = fill;
		if (look === "pen") {
			const at = fine ? .03 + (lines ? .018 : .025) * sway : .07 + .03 * ragged, width = wide ? .0055 : fine ? .009 : .03;
			alpha = edge < at - width ? 0 : 1;
			if (Math.abs(edge - at) < width) color = line.map((value, i) => value + (fill[i] - value) * (.05 + .3 * bristle));
		} else if (look === "plain") alpha = edge < (fine ? .06 : .135) ? 0 : 1;
		else if (look === "stain") {
			const deep = edge < .17 + .07 * ragged, flow = flowAt(u, .5);
			alpha = Math.max(0, Math.min(1, (edge - .01 - .07 * ragged) / .09 + (bristle - .5) * .5)) * (.8 + .2 * flow);
			color = fill.map((value, i) => (value + ([
				251,
				248,
				238
			][i] - value) * .1) * (deep ? .8 : .95 + .08 * bristle));
		} else {
			const start = look === "soft" ? .02 : .015, reach = look === "soft" ? .3 : .12;
			alpha = Math.max(0, Math.min(1, (edge - start - reach * ragged) / (look === "soft" ? .2 : .05) + (bristle - .5) * .8)) * (look === "soft" ? .5 : .97);
		}
		const at = (y * ROAD_W + x) * 4;
		for (let i = 0; i < 3; i++) data[at + i] = Math.min(255, Math.round(color[i] * alpha));
		data[at + 3] = Math.round(alpha * 255);
	}
	return {
		width: ROAD_W,
		height: ROAD_H,
		data
	};
}
function hatchPattern(hex, size = 128, gap = 16) {
	const color = [
		1,
		3,
		5
	].map((at) => parseInt(hex.slice(at, at + 2), 16)), data = new Uint8Array(size * size * 4);
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
		const u = x / size, v = y / size, way = x + y + (noise(u, v, 4, 21) - .5) * 5, away = Math.abs(way / gap - Math.round(way / gap)) * gap / Math.SQRT2;
		const alpha = Math.max(0, Math.min(1, 1.5 - away)) * (.7 + .3 * noise(u, v, 16, 22));
		data.set([...color.map((value) => Math.round(value * alpha)), Math.round(alpha * 255)], (y * size + x) * 4);
	}
	return {
		width: size,
		height: size,
		data
	};
}
var shown = "";
var waterOpacity;
var tided = false;
function applyWatercolorGround(map, { on, theme, pack }) {
	const city = pack, spec = on ? city.watercolor : null;
	if (spec && map.getLayer("bm-bld")) {
		map.setPaintProperty("bm-bld", "fill-color", spec.plot[theme]);
		map.setPaintProperty("bm-bld", "fill-opacity", .5);
	}
	const key = spec ? `${theme}-${spec.road}${spec.lines ? "-lines" : ""}` : "";
	if (key === shown) return;
	shown = key;
	const roads = map.getStyle().layers.filter((layer) => layer.id.startsWith("city-real-road"));
	for (const id of [
		WASH,
		MOSS,
		SHORE,
		TIDE,
		TIDE_START
	]) if (map.getLayer(id)) map.removeLayer(id);
	const lines = !!spec?.lines;
	if (map.getLayer("bm-water") && lines !== tided) {
		if (lines) {
			waterOpacity = map.getPaintProperty("bm-water", "fill-opacity");
			map.setPaintProperty("bm-water", "fill-opacity", .999);
		} else map.setPaintProperty("bm-water", "fill-opacity", waterOpacity);
		tided = lines;
	}
	if (!spec) {
		for (const { id } of roads) map.setPaintProperty(id, "line-pattern", void 0);
		return;
	}
	const main = city.roads.classes.primary.colors[theme], small = city.roads.classes.minor.colors[theme], ink = lines ? theme === "dark" ? "#B9BEC4" : "#22222A" : theme === "dark" ? "#9AA0A6" : "#56524E";
	const need = (hex, look, fine = false, wide = false) => {
		const id = `watercolor-${look}-${theme}-${hex.slice(1)}${lines ? `-ink${wide ? "-wide" : ""}` : ""}${fine ? "-fine" : ""}`;
		if (!map.hasImage(id)) map.addImage(id, strokePattern(hex, look, ink, fine, lines, wide), { pixelRatio: fine ? 6 : 2 });
		return id;
	};
	for (const { id } of roads) {
		const edge = id.includes("-case"), color = /minor|service/.test(id) ? small : main;
		const look = spec.road === "pen" ? edge ? "pen" : lines ? "plain" : "brush" : edge ? "soft" : "brush";
		const big = [
			"motorway",
			"trunk",
			"primary",
			"secondary"
		], pick = (wide, rest) => [
			"match",
			["get", "class"],
			big,
			wide,
			rest
		];
		if (look === "pen" && lines) map.setPaintProperty(id, "line-pattern", [
			"step",
			["zoom"],
			need(color, look),
			17,
			pick(need(color, look, true, true), need(color, look, true))
		]);
		else map.setPaintProperty(id, "line-pattern", look === "pen" || look === "plain" ? [
			"step",
			["zoom"],
			need(color, look),
			17,
			need(color, look, true)
		] : need(color, look));
	}
	const water = map.getLayer("bm-water") && "bm-water", after = water ? map.getStyle().layers.findIndex((layer) => layer.id === water) + 1 : -1, next = map.getStyle().layers[after]?.id;
	if (water) map.addLayer({
		id: SHORE,
		type: "line",
		source: "ofm",
		"source-layer": "water",
		layout: { "line-join": "round" },
		paint: lines ? {
			"line-color": theme === "dark" ? "#7DB4EA" : "#1F5FC4",
			"line-width": 1.7,
			"line-opacity": .95
		} : spec.road === "pen" ? {
			"line-color": ink,
			"line-width": .8,
			"line-opacity": .75
		} : {
			"line-color": theme === "dark" ? "#1D2C44" : "#7E9ABF",
			"line-width": [
				"interpolate",
				["linear"],
				["zoom"],
				12,
				2,
				17,
				9
			],
			"line-blur": [
				"interpolate",
				["linear"],
				["zoom"],
				12,
				1.5,
				17,
				7
			],
			"line-opacity": .6
		}
	}, next);
	if (water && lines) {
		map.addLayer(tideLayer(map, theme, true), water);
		map.addLayer(tideLayer(map, theme, false), SHORE);
	} else if (water) map.addLayer(washLayer(map, spec, theme, true), water);
	map.addLayer(washLayer(map, spec, theme), UNDER.find((id) => map.getLayer(id)));
}
export { applyWatercolorGround, hatchPattern, strokePattern, washTexture };
