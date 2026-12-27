import { noise } from "../../lib/paper_grain.mjs";
import { compileProgram } from "../../city/traffic.mjs";
// web/modes/sketch/pen_marks.mts
var INK = "#141414";
var WHITE = "#ffffff";
var RATIO = 3;
var PREFIX = "pen-mark-";
var STREAK = {
	light: "#f3b800",
	dark: "#cba43a"
};
var YELLOW = {
	light: "#ffd400",
	dark: "#e3c54f"
};
var WALK = {
	light: INK,
	dark: "#f1efe6"
};
var EDGE = {
	light: INK,
	dark: "#f4f1e8"
};
var rgb = (hex) => [
	1,
	3,
	5
].map((at) => parseInt(hex.slice(at, at + 2), 16));
function scribbleLine(hex, streaks = true) {
	const width = 512, height = 32, color = rgb(hex), data = new Uint8Array(width * height * 4);
	for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
		const u = x / width, v = (y + .5) / height, side = v < .5 ? 1 : 2, edge = Math.min(v, 1 - v), ragged = noise(u, side * .37, 9, side) * .6 + noise(u, side * .61, 31, side + 4) * .4;
		const lane = v * 4 + (noise(u, 0, 5, 11) - .5) * .9, away = Math.abs(lane - Math.round(lane)), gap = streaks ? Math.max(0, 1 - away / .13) * Math.max(0, Math.min(1, (noise(u, Math.round(lane) / 7, 11, 12) - .42) * 5)) : 0;
		const alpha = Math.max(0, Math.min(1, (edge - .055 * ragged) * height)), shade = streaks ? .9 + .1 * noise(u, v, 24, 13) : 1;
		data.set([...color.map((value) => Math.round(value * shade + (252 - value * shade) * gap * .6)), Math.round(alpha * 255)], (y * width + x) * 4);
	}
	return {
		width,
		height,
		data
	};
}
function walkDots(hex) {
	const step = 49, height = 32, width = 392, color = rgb(hex), data = new Uint8Array(width * height * 4);
	for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
		const dot = Math.floor(x / step), dx = x + .5 - (dot + .5) * step, dy = y + .5 - height / 2, turn = Math.atan2(dy, dx) / (2 * Math.PI) + .5;
		const alpha = Math.max(0, Math.min(1, 16.2 - 2 * noise(turn, dot * .37, 5, 30 + dot) - Math.hypot(dx, dy)));
		data.set([...color, Math.round(alpha * 255)], (y * width + x) * 4);
	}
	return {
		width,
		height,
		data
	};
}
function sheet(width, height, draw) {
	const canvas = document.createElement("canvas"), pen = canvas.getContext("2d");
	if (!pen) return null;
	canvas.width = width * RATIO;
	canvas.height = height * RATIO;
	pen.scale(RATIO, RATIO);
	pen.lineCap = pen.lineJoin = "round";
	draw(pen);
	const data = new Uint8Array(pen.getImageData(0, 0, canvas.width, canvas.height).data);
	return {
		width: canvas.width,
		height: canvas.height,
		data
	};
}
function round(pen, center, radius, shake, seed) {
	pen.beginPath();
	for (let i = 0; i <= 48; i++) {
		const u = i / 48, turn = u * Math.PI * 2, reach = radius + shake * 2 * (noise(u, 0, 5, seed) * .7 + noise(u, 0, 13, seed + 1) * .3 - .5);
		pen.lineTo(center + Math.cos(turn) * reach, center + Math.sin(turn) * reach);
	}
	pen.closePath();
}
function hatch(pen, width, height, gap, wide, color, seed) {
	pen.strokeStyle = color;
	pen.lineWidth = wide;
	for (let way = -height, i = 0; way < width; way += gap, i++) {
		const sway = (noise(i / 97, 0, 97, seed) - .5) * gap * .7;
		pen.beginPath();
		pen.moveTo(way + sway, height);
		pen.lineTo(way + height - sway, 0);
		pen.stroke();
	}
}
function disc({ radius, fill, rim, wide, lines, halo = 0 }) {
	const center = Math.ceil(Math.max(radius + wide, halo) + 1.5), size = center * 2, shake = Math.min(.8, .09 * radius);
	return sheet(size, size, (pen) => {
		if (halo) {
			round(pen, center, halo - .6, .9, 5);
			pen.fillStyle = WHITE;
			pen.globalAlpha = .92;
			pen.fill();
			pen.globalAlpha = 1;
		}
		round(pen, center, radius + wide / 2, shake, 7);
		pen.fillStyle = fill;
		pen.fill();
		if (lines) {
			pen.save();
			pen.clip();
			hatch(pen, size, size, 3.4, 1, lines, 3);
			pen.restore();
		}
		pen.strokeStyle = rim;
		for (const [seed, off] of [[7, 0], [15, .25]]) {
			round(pen, center, radius + wide / 2 - off, shake, seed);
			pen.lineWidth = wide * .78;
			pen.stroke();
		}
	});
}
var PLATE_W = 140;
var MID = PLATE_W / 2;
var PLATE_FIT = {
	pixelRatio: RATIO,
	stretchX: [[15, (MID - 4) * RATIO], [(MID + 4) * RATIO, PLATE_W * RATIO - 15]],
	stretchY: [[15, 48]],
	content: [
		12,
		9,
		PLATE_W * RATIO - 12,
		57
	]
};
function plate(soon, theme) {
	const edge = soon ? EDGE[theme] : INK, corners = [
		[2, 2],
		[PLATE_W - 2, 2],
		[PLATE_W - 2, 20],
		[2, 20]
	];
	const outline = (pen, seed) => {
		pen.beginPath();
		corners.forEach(([x, y], side) => {
			const [toX, toY] = corners[(side + 1) % 4], steps = side % 2 ? 4 : 26;
			for (let i = 0; i < steps; i++) {
				const u = i / steps, off = (noise(u, side / 5, side % 2 ? 3 : 9, seed + side) - .5) * 1.5;
				pen.lineTo(x + (toX - x) * u + (side % 2 ? off : 0), y + (toY - y) * u + (side % 2 ? 0 : off));
			}
		});
		pen.closePath();
	};
	return sheet(PLATE_W, 28, (pen) => {
		pen.strokeStyle = edge;
		pen.lineWidth = 2;
		pen.beginPath();
		pen.moveTo(MID + .3, 20);
		pen.lineTo(MID - .3, 27);
		pen.stroke();
		outline(pen, 40);
		pen.fillStyle = WHITE;
		pen.fill();
		if (soon) {
			pen.save();
			pen.clip();
			pen.fillStyle = "#34343a";
			pen.fillRect(0, 0, PLATE_W, 28);
			hatch(pen, PLATE_W, 28, 2.5, 1.9, INK, 21);
			pen.restore();
		}
		pen.strokeStyle = edge;
		for (const seed of [40, 52]) {
			outline(pen, seed);
			pen.lineWidth = .95;
			pen.stroke();
		}
	});
}
var HEX = /#[0-9a-f]{6}$/i;
function paint(name) {
	const theme = name.includes("-dark") ? "dark" : "light", color = HEX.exec(name)?.[0] ?? "#6b6b70", yellow = YELLOW[theme];
	if (name.startsWith("casing")) return scribbleLine(WHITE, false);
	if (name.startsWith("ride")) return scribbleLine(color);
	if (name.startsWith("walk")) return walkDots(WALK[theme]);
	if (name.startsWith("stop")) return disc({
		radius: 6,
		fill: WHITE,
		rim: color,
		wide: 3
	});
	if (name.startsWith("start")) return disc({
		radius: 8,
		fill: yellow,
		rim: INK,
		wide: 3,
		lines: STREAK[theme]
	});
	if (name.startsWith("end")) return disc({
		radius: 8,
		fill: "#34343a",
		rim: yellow,
		wide: 3,
		lines: INK
	});
	if (name.startsWith("soon")) return disc({
		radius: 5,
		fill: "#ffd400",
		rim: INK,
		wide: 2,
		lines: STREAK[theme]
	});
	if (name.startsWith("event")) return disc({
		radius: 3.6,
		fill: INK,
		rim: WHITE,
		wide: 1.5
	});
	return null;
}
var need = (map, id) => {
	if (map.hasImage(id)) return;
	const image = paint(id.slice(PREFIX.length));
	if (image) map.addImage(id, image, { pixelRatio: id.startsWith(`${PREFIX}ride`) || id.startsWith(`${PREFIX}walk`) || id.startsWith(`${PREFIX}casing`) ? 2 : RATIO });
};
var CLEAR = "rgba(0,0,0,0)";
var SOON = [
	"<",
	["get", "rank"],
	2
];
var LINES = {
	"journey-casing": () => `${PREFIX}casing`,
	"journey-ride": () => [
		"concat",
		`${PREFIX}ride`,
		["get", "color"]
	],
	"journey-walk": (theme) => `${PREFIX}walk-${theme}`,
	"journey-walked": (theme) => `${PREFIX}walk-${theme}`,
	"journey-inside": (theme) => `${PREFIX}walk-${theme}`
};
var SMALL = {
	"circle-radius": 0,
	"circle-stroke-width": 0
};
var DOTS = {
	"me-ring": {
		icon: () => "",
		hide: { "circle-radius": 0 }
	},
	"me-dot": {
		icon: () => "",
		hide: SMALL
	},
	"journey-stop": {
		icon: () => [
			"concat",
			`${PREFIX}stop`,
			["get", "color"]
		],
		hide: SMALL
	},
	"journey-ends": {
		icon: (theme) => [
			"match",
			["get", "kind"],
			"start",
			`${PREFIX}start-${theme}`,
			`${PREFIX}end-${theme}`
		],
		hide: SMALL
	},
	"day-events-dot": {
		icon: () => [
			"case",
			SOON,
			`${PREFIX}soon`,
			`${PREFIX}event`
		],
		hide: {
			"circle-color": CLEAR,
			"circle-stroke-color": CLEAR
		}
	}
};
var PLATES = ["soon", "long"].flatMap((name) => ["light", "dark"].map((theme) => ({
	id: `day-event-plate-${name}-${theme}`,
	soon: name === "soon",
	theme
})));
var same = (left, right) => left === right || JSON.stringify(left) === JSON.stringify(right);
var penOf = (id) => `${id}-pen`;
var on = false;
var theme = "light";
var watching = false;
var here = () => null;
var circles = /* @__PURE__ */ new Map();
var plates = /* @__PURE__ */ new Map();
var WIDE = {
	"journey-casing": 1.1,
	"journey-ride": 1.2,
	"journey-walk": 1.25,
	"journey-walked": 1.25,
	"journey-inside": 1.25
};
var wides = /* @__PURE__ */ new Map();
function widen(map, id) {
	if (wides.has(id)) return;
	const wide = map.getPaintProperty(id, "line-width");
	wides.set(id, wide);
	map.setPaintProperty(id, "line-width", wide.map((part, at) => at > 3 && at % 2 === 0 ? [
		"*",
		WIDE[id],
		part
	] : part));
}
function follow(map, id, dot) {
	const circle = map.getLayer(id);
	if (!circle) return;
	if (!circles.has(id)) circles.set(id, Object.fromEntries(Object.keys(dot.hide).map((name) => [name, map.getPaintProperty(id, name)])));
	for (const [name, value] of Object.entries(dot.hide)) if (!same(map.getPaintProperty(id, name), value)) map.setPaintProperty(id, name, value);
	const icon = dot.icon(theme), pen = penOf(id);
	if (!icon) return;
	const filter = map.getFilter(id), visibility = map.getLayoutProperty(id, "visibility") ?? "visible", opacity = map.getPaintProperty(id, "circle-opacity") ?? 1;
	const order = map.getLayersOrder(), above = order[order.indexOf(id) + 1];
	if (!map.getLayer(pen)) {
		const sort = map.getLayoutProperty(id, "circle-sort-key");
		const layer = {
			id: pen,
			type: "symbol",
			source: circle.source,
			minzoom: circle.minzoom ?? 0,
			maxzoom: circle.maxzoom ?? 24,
			...filter ? { filter } : {},
			layout: {
				visibility,
				"icon-image": icon,
				"icon-allow-overlap": true,
				"icon-ignore-placement": true,
				"icon-pitch-alignment": "viewport",
				"icon-rotation-alignment": "viewport",
				...sort ? { "symbol-sort-key": sort } : {}
			},
			paint: {
				"icon-opacity": opacity,
				"icon-opacity-transition": { duration: 0 }
			}
		};
		map.addLayer(layer, above);
		return;
	}
	if (above !== pen) map.moveLayer(pen, above);
	if (!same(map.getLayoutProperty(pen, "icon-image"), icon)) map.setLayoutProperty(pen, "icon-image", icon);
	if (map.getLayoutProperty(pen, "visibility") !== visibility) map.setLayoutProperty(pen, "visibility", visibility);
	if (!same(map.getFilter(pen), filter)) map.setFilter(pen, filter);
	if (!same(map.getPaintProperty(pen, "icon-opacity"), opacity)) map.setPaintProperty(pen, "icon-opacity", opacity);
}
var ME = "me-dot";
var ME_PEN = penOf(ME);
var ME_VS = `#version 300 es
layout(location=0) in vec2 a_at; uniform mat4 u_matrix; uniform float u_reach; out vec2 v_at;
void main(){v_at=a_at*.5+.5;gl_Position=u_matrix*vec4(a_at*u_reach,0.0,1.0);}`;
var ME_FS = `#version 300 es
precision mediump float; uniform sampler2D u_mark; in vec2 v_at; out vec4 o;
void main(){o=texture(u_mark,v_at);}`;
function buildMe(gl) {
	const program = compileProgram(gl, ME_VS, ME_FS), quad = gl.createBuffer(), vao = gl.createVertexArray();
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
	return {
		program,
		quad,
		vao,
		texture: gl.createTexture(),
		matrix: gl.getUniformLocation(program, "u_matrix"),
		reach: gl.getUniformLocation(program, "u_reach"),
		size: 0,
		theme: null
	};
}
function inkMe(gl, built) {
	const mark = disc({
		radius: 9,
		fill: YELLOW[theme],
		rim: INK,
		wide: 2.5,
		lines: STREAK[theme],
		halo: 14
	});
	if (!mark) return;
	gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
	gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
	gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, mark.width, mark.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, mark.data);
	gl.generateMipmap(gl.TEXTURE_2D);
	gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	built.size = mark.width / RATIO;
	built.theme = theme;
}
function meLayer(map) {
	let built = null;
	return {
		id: ME_PEN,
		type: "custom",
		renderingMode: "2d",
		onRemove(_map, context) {
			const gl = context;
			if (built) {
				gl.deleteProgram(built.program);
				gl.deleteTexture(built.texture);
				gl.deleteBuffer(built.quad);
				gl.deleteVertexArray(built.vao);
			}
			built = null;
		},
		render(context, options) {
			const place = here(), circle = map.getLayer(ME), zoom = map.getZoom();
			if (!place || !circle || zoom >= (circle.maxzoom ?? 24) || map.getLayoutProperty(ME, "visibility") === "none") return;
			const gl = context;
			built ??= buildMe(gl);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, built.texture);
			if (built.theme !== theme) inkMe(gl, built);
			const main = options.defaultProjectionData.mainMatrix, rad = place[1] * Math.PI / 180, x = place[0] / 360 + .5, y = .5 - Math.log(Math.tan(Math.PI / 4 + rad / 2)) / (2 * Math.PI);
			const matrix = Float32Array.from(main);
			for (let row = 0; row < 4; row++) matrix[12 + row] = main[row] * x + main[4 + row] * y + main[12 + row];
			gl.useProgram(built.program);
			gl.bindVertexArray(built.vao);
			gl.uniformMatrix4fv(built.matrix, false, matrix);
			gl.uniform1f(built.reach, built.size / 2 / (512 * 2 ** zoom));
			gl.disable(gl.DEPTH_TEST);
			gl.disable(gl.STENCIL_TEST);
			gl.disable(gl.CULL_FACE);
			gl.enable(gl.BLEND);
			gl.blendEquation(gl.FUNC_ADD);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			gl.bindVertexArray(null);
		}
	};
}
function followMe(map) {
	if (!map.getLayer(ME)) return;
	const order = map.getLayersOrder(), above = order[order.indexOf(ME) + 1];
	if (!map.getLayer(ME_PEN)) map.addLayer(meLayer(map), above);
	else if (above !== ME_PEN) map.moveLayer(ME_PEN, above);
}
function sync(map) {
	for (const [id, pattern] of Object.entries(LINES)) if (map.getLayer(id) && !same(map.getPaintProperty(id, "line-pattern"), pattern(theme))) map.setPaintProperty(id, "line-pattern", pattern(theme));
	for (const id of Object.keys(LINES)) if (map.getLayer(id)) widen(map, id);
	for (const [id, dot] of Object.entries(DOTS)) follow(map, id, dot);
	followMe(map);
	for (const { id, soon, theme: tone } of PLATES) if (!plates.has(id) && map.hasImage(id)) {
		const { data: { width, height, data }, pixelRatio, stretchX, stretchY, content } = map.getImage(id), drawn = plate(soon, tone);
		if (!drawn) continue;
		plates.set(id, {
			image: {
				width,
				height,
				data: Uint8Array.from(data)
			},
			fit: {
				pixelRatio,
				stretchX,
				stretchY,
				content
			}
		});
		map.removeImage(id);
		map.addImage(id, drawn, PLATE_FIT);
	}
}
function restore(map) {
	for (const id of Object.keys(LINES)) if (map.getLayer(id)) map.setPaintProperty(id, "line-pattern", void 0);
	for (const [id, values] of circles) {
		if (map.getLayer(penOf(id))) map.removeLayer(penOf(id));
		if (map.getLayer(id)) for (const [name, value] of Object.entries(values)) map.setPaintProperty(id, name, value);
	}
	for (const [id, { image, fit }] of plates) {
		map.removeImage(id);
		map.addImage(id, image, fit);
	}
	for (const [id, wide] of wides) if (map.getLayer(id)) map.setPaintProperty(id, "line-width", wide);
	circles.clear();
	plates.clear();
	wides.clear();
}
function applyPenMarks(map, next) {
	if (!next.on) {
		if (on) {
			on = false;
			restore(map);
		}
		return;
	}
	on = true;
	theme = next.theme;
	here = next.here ?? here;
	if (!watching) {
		watching = true;
		map.setMissingStyleImageResolver(async (id) => {
			if (id.startsWith(PREFIX)) need(map, id);
		});
		map.on("styledata", () => {
			if (on) sync(map);
		});
	}
	sync(map);
}
export { applyPenMarks, scribbleLine, walkDots };
