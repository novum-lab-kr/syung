import { CROWD_COLORS } from "../../map/crowd.mjs";
import { hatchPattern, strokePattern } from "./ground.mjs";
import { SIGN, SIGN_FONT, borderSegments, nameSize, registerPlaceLook, registerSignLook, routeTextColor, signDimensions, stationLabelName } from "../../lib/station_signs.mjs";
// web/modes/sketch/labels.mts
var FAMILY = "Gaegu";
var SCREEN = "watercolor-map";
var HAND = `"${FAMILY}",${SIGN_FONT}`;
var fontUrl = () => new URL(new URL("../../assets/gaegu-Bold-FJeiWnoj.woff2", import.meta.url).href, "" + import.meta.url).href;
var TONE = {
	light: {
		paper: "#fffdf6",
		ink: "#3b3836",
		halo: "rgba(255,253,246,.92)",
		shadow: "rgba(70,64,58,.3)"
	},
	dark: {
		paper: "#f6f1e4",
		ink: "#e9e6dc",
		halo: "rgba(38,42,50,.9)",
		shadow: "rgba(0,0,0,.45)"
	}
};
var stroke = "paint";
var theme = "light";
var shake = (seed, at) => {
	const value = Math.sin(seed * 12.9898 + at * 78.233) * 43758.5453;
	return (value - Math.floor(value)) * 2 - 1;
};
var seedOf = (text) => {
	let seed = 7;
	for (const letter of text) seed = (seed * 31 + letter.codePointAt(0)) % 9973;
	return seed;
};
function handPill(ctx, x, top, width, height, wobble, seed) {
	const radius = height / 2, left = x - width / 2 + radius, right = x + width / 2 - radius, middle = top + radius, points = [];
	const flat = Math.max(1, Math.round((right - left) / height));
	for (let i = 0; i < flat; i++) points.push([left + (right - left) * i / flat, top]);
	for (let i = 0; i < 4; i++) {
		const turn = -Math.PI / 2 + Math.PI * i / 4;
		points.push([right + Math.cos(turn) * radius, middle + Math.sin(turn) * radius]);
	}
	for (let i = 0; i < flat; i++) points.push([right - (right - left) * i / flat, top + height]);
	for (let i = 0; i < 4; i++) {
		const turn = Math.PI / 2 + Math.PI * i / 4;
		points.push([left + Math.cos(turn) * radius, middle + Math.sin(turn) * radius]);
	}
	const at = (index) => {
		const spot = index % points.length, [px, py] = points[spot];
		return [px + shake(seed, spot) * wobble, py + shake(seed + 5, spot) * wobble];
	};
	ctx.beginPath();
	for (let i = 0; i <= points.length; i++) {
		const [px, py] = at(i), [nx, ny] = at(i + 1);
		if (i) ctx.quadraticCurveTo(px, py, (px + nx) / 2, (py + ny) / 2);
		else ctx.moveTo((px + nx) / 2, (py + ny) / 2);
	}
	ctx.closePath();
}
var HAND_FONT = `700 14px ${HAND}`;
var handSizes = /* @__PURE__ */ new Map();
function handSize(ctx, name) {
	let found = handSizes.get(name);
	if (!found) {
		ctx.font = HAND_FONT;
		const metrics = ctx.measureText(name);
		found = {
			width: metrics.width / 14,
			ascent: metrics.actualBoundingBoxAscent / 14,
			descent: metrics.actualBoundingBoxDescent / 14
		};
		handSizes.set(name, found);
	}
	return found;
}
function drawSigns(ctx, signs, { dpr = 1, dark = false, alpha = 1, now = 0, still = false }) {
	const tone = TONE[dark ? "dark" : "light"], pen = stroke !== "paint";
	ctx.save();
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	ctx.textAlign = "center";
	ctx.textBaseline = "alphabetic";
	ctx.lineJoin = ctx.lineCap = "round";
	for (const { x, y, scale, size, rows, phase = 0 } of signs) {
		const letter = size * scale, name = stationLabelName(rows.name), seed = seedOf(name), dots = rows.dots;
		const box = signDimensions(nameSize(ctx, name).width * letter, size, dots.length, scale), lift = still ? 0 : Math.sin(now / SIGN.bobPeriod * Math.PI * 2 + phase) * SIGN.bob * scale;
		const top = y - SIGN.gap * scale - box.height - lift, small = 1 - lift / (SIGN.gap * scale) * .25;
		ctx.globalAlpha = alpha * small;
		const reach = Math.min(box.width * .32, 18 * scale) * small;
		if (pen) {
			ctx.strokeStyle = tone.shadow;
			ctx.lineWidth = scale;
			ctx.beginPath();
			for (let i = -2; i <= 2; i++) {
				const at = x + reach * i / 2.6;
				ctx.moveTo(at - 2 * scale, y + 2.2 * scale);
				ctx.lineTo(at + 2 * scale, y - 2.2 * scale);
			}
			ctx.stroke();
		} else {
			ctx.fillStyle = tone.shadow;
			ctx.beginPath();
			ctx.ellipse(x, y, reach, 3.2 * scale * small, 0, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.globalAlpha = alpha;
		const wobble = .75 * scale, outline = (extra) => handPill(ctx, x, top, box.width, box.height, wobble, seed + extra);
		ctx.fillStyle = tone.paper;
		outline(0);
		ctx.fill();
		const segments = borderSegments(x, box.width, dots.length || 1, SIGN.rim * scale, dpr), room = 4 * scale;
		segments.forEach(({ left, right }, index) => {
			const color = dots[index]?.color ?? tone.ink;
			ctx.save();
			if (segments.length > 1) {
				const first = index === 0 ? room : 0, last = index === segments.length - 1 ? room : 0;
				ctx.beginPath();
				ctx.rect(left - first, top - room, right - left + first + last, box.height + 2 * room);
				ctx.clip();
			}
			ctx.strokeStyle = color;
			if (!pen) {
				ctx.save();
				outline(0);
				ctx.clip();
				ctx.globalAlpha = alpha * .2;
				ctx.lineWidth = box.height * .55;
				outline(3);
				ctx.stroke();
				ctx.restore();
			}
			ctx.globalAlpha = alpha * (pen ? 1 : .95);
			ctx.lineWidth = (pen ? 1.5 : 2.1) * scale;
			outline(0);
			ctx.stroke();
			ctx.globalAlpha = alpha * (pen ? .7 : .4);
			ctx.lineWidth = (pen ? .8 : 3.2) * scale;
			outline(11);
			ctx.stroke();
			ctx.restore();
		});
		ctx.globalAlpha = alpha;
		const hand = handSize(ctx, name), wanted = letter * 1.24, tall = Math.min(wanted, (box.width - .5 * letter) / hand.width), grow = tall / 14;
		ctx.fillStyle = routeTextColor(dots.length === 1 ? dots[0].color : "#141414");
		ctx.save();
		ctx.translate(x, top + box.height / 2 + (hand.ascent - hand.descent) * tall / 2);
		ctx.scale(grow, grow);
		ctx.font = HAND_FONT;
		ctx.fillText(name, 0, 0);
		ctx.restore();
		const dotY = top - (SIGN.rim / 2 + SIGN.dotRise) * scale - (SIGN.dot + SIGN.dotRim) * scale / 2, side = SIGN.dot * scale;
		dots.forEach((dot, index) => {
			handPill(ctx, x + box.dots.centers[index], dotY - side / 2, side, side, .5 * scale, seed + 23 + index);
			ctx.fillStyle = dot.color;
			ctx.strokeStyle = pen ? tone.ink : tone.paper;
			ctx.lineWidth = (pen ? .8 : SIGN.dotRim) * scale;
			if (pen) {
				ctx.fill();
				ctx.stroke();
			} else {
				ctx.stroke();
				ctx.fill();
			}
		});
	}
	ctx.restore();
}
var GROW = 1.22;
var widths = /* @__PURE__ */ new Map();
var probe = null;
var placeLook = {
	smooth: true,
	measure(text, size, maxEm, _dpr, wrap) {
		const key = `${size}|${maxEm}|${text}`;
		let found = widths.get(key);
		if (!found) {
			if (widths.size > 3e3) widths.clear();
			const pen = probe ??= document.createElement("canvas").getContext("2d");
			pen.font = `700 ${size * GROW}px ${HAND}`;
			const lines = wrap(text, maxEm * size * GROW, (part) => pen.measureText(part).width);
			found = {
				lines,
				width: Math.max(...lines.map((line) => pen.measureText(line).width))
			};
			widths.set(key, found);
		}
		return found;
	},
	lineHeight: (size) => size * GROW * 1.05,
	draw(ctx, lines, x, top, size) {
		const tone = TONE[theme];
		ctx.font = `700 ${size * GROW}px ${HAND}`;
		ctx.lineWidth = 3;
		ctx.strokeStyle = tone.halo;
		ctx.fillStyle = tone.ink;
		lines.forEach((line, index) => {
			const at = top + index * size * GROW * 1.05;
			ctx.strokeText(line, x, at);
			ctx.fillText(line, x, at);
		});
	},
	icon: (image) => image,
	keepOnly() {},
	clear() {
		widths.clear();
	},
	stats: () => ({
		count: 0,
		bytes: 0
	})
};
function sketchIcon(source, side, stroke) {
	const look = stroke === "paint" ? "paint" : "pen";
	const out = new Uint8Array(side * side * 4), center = side / 2, plate = (Math.floor(side / 2) * side + Math.max(2, Math.round(side * .11))) * 4, disc = [
		0,
		1,
		2
	].map((channel) => source[plate + channel]);
	for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
		const at = (y * side + x) * 4, turn = Math.atan2(y + .5 - center, x + .5 - center), away = Math.hypot(x + .5 - center, y + .5 - center);
		const edge = center - 1.6 + .8 * Math.sin(turn * 3 + disc[0]) + .5 * Math.sin(turn * 7 + disc[1]) - away, cover = Math.max(0, Math.min(1, edge + .5));
		const white = away < center * .74 ? Math.min(...[
			0,
			1,
			2
		].map((channel) => {
			const span = 255 - disc[channel];
			return span < 20 ? 1 : Math.max(0, Math.min(1, (source[at + channel] - disc[channel]) / span));
		})) : 0;
		const bloom = .5 + .5 * Math.sin(x * .33 + disc[2]) * Math.cos(y * .29 + disc[0]), rim = Math.max(0, 1 - Math.abs(edge - 1) / (look === "pen" ? 1.1 : 1.8));
		for (let channel = 0; channel < 3; channel++) {
			let color = disc[channel] + (252 - disc[channel]) * (look === "pen" ? .12 : .02 + .22 * bloom);
			color = look === "pen" ? color + (58 - color) * rim * .85 : color * (1 - .28 * rim);
			out[at + channel] = Math.round((color + (255 - color) * white) * cover);
		}
		out[at + 3] = Math.round(cover * 255);
	}
	return out;
}
var loaded = false;
var asked = false;
var shown = "";
var watching = false;
var inked = "";
var fonts = /* @__PURE__ */ new Map();
var icons = /* @__PURE__ */ new Map();
var painted = /* @__PURE__ */ new Map();
function letterLayers(map) {
	for (const id of map.getLayersOrder()) {
		if (fonts.has(id) || map.getLayer(id)?.type !== "symbol" || !map.getLayoutProperty(id, "text-field")) continue;
		fonts.set(id, map.getLayoutProperty(id, "text-font"));
		map.setLayoutProperty(id, "text-font", [FAMILY]);
	}
}
var NIGHT_TEXT = {
	"bm-label-road": "#cfd2cc",
	"bm-label-water": "#a9cde2",
	"bm-label-park": "#b9d4ab"
};
function nightLetters(map) {
	for (const [name, color] of Object.entries(NIGHT_TEXT)) for (const id of [name, `${name}-latin`]) if (map.getLayer(id)) {
		map.setPaintProperty(id, "text-color", color);
		map.setPaintProperty(id, "text-halo-color", TONE.dark.halo);
	}
}
function sketchIcons(map) {
	if (inked && inked !== stroke) {
		for (const [id, { width, height, data }] of icons) if (map.hasImage(id)) map.updateImage(id, {
			width,
			height,
			data: sketchIcon(data, width, stroke)
		});
		registerPlaceLook({ ...placeLook }, `.${SCREEN}`);
	}
	inked = stroke;
	for (const id of map.listImages()) if (id.startsWith("poi-") && !icons.has(id)) {
		const { width, height, data } = map.getImage(id).data;
		if (width !== height) continue;
		icons.set(id, {
			width,
			height,
			data: Uint8Array.from(data)
		});
		map.updateImage(id, {
			width,
			height,
			data: sketchIcon(data, width, stroke)
		});
	}
}
var CROWD = "crowd-fill";
var CROWD_PEN = .8;
var crowdOpacity;
function hatchCrowd(map, on) {
	if (!map.getLayer(CROWD)) return;
	const opacity = map.getPaintProperty(CROWD, "fill-opacity");
	if (!on) {
		if (map.getPaintProperty(CROWD, "fill-pattern") !== void 0) map.setPaintProperty(CROWD, "fill-pattern", void 0);
		if (opacity === CROWD_PEN) map.setPaintProperty(CROWD, "fill-opacity", crowdOpacity);
		return;
	}
	if (opacity !== CROWD_PEN) {
		crowdOpacity = opacity;
		map.setPaintProperty(CROWD, "fill-opacity", CROWD_PEN);
	}
	const ids = CROWD_COLORS[theme].map((hex) => {
		const id = `watercolor-crowd-${hex}`;
		if (!map.hasImage(id)) map.addImage(id, hatchPattern(hex), { pixelRatio: 2 });
		return id;
	});
	map.setPaintProperty(CROWD, "fill-pattern", [
		"match",
		["get", "level"],
		0,
		ids[0],
		1,
		ids[1],
		2,
		ids[2],
		ids[3]
	]);
}
function restore(map) {
	hatchCrowd(map, false);
	for (const [id, font] of fonts) if (map.getLayer(id)) map.setLayoutProperty(id, "text-font", font);
	for (const [id, image] of icons) map.updateImage(id, image);
	for (const [property, value] of painted) map.setPaintProperty("routes", property, value);
	fonts.clear();
	icons.clear();
	painted.clear();
	inked = "";
}
function applyWatercolorLabels(map, options) {
	const key = options.stroke ? `${options.stroke}-${options.theme}` : "";
	if (options.stroke) {
		stroke = options.stroke;
		theme = options.theme;
	}
	if (options.stroke && !asked) {
		asked = true;
		registerSignLook(drawSigns, `.${SCREEN}`);
		registerPlaceLook(placeLook, `.${SCREEN}`);
		map.setFontFaces({ [FAMILY]: fontUrl() });
		const face = new FontFace(FAMILY, `url(${fontUrl()})`, { weight: "700" });
		face.load().then(() => {
			document.fonts.add(face);
			loaded = true;
			options.onFont();
		}, () => {
			asked = false;
		});
	}
	map.getContainer().classList.toggle(SCREEN, !!key && loaded);
	if (!key) {
		if (shown) {
			shown = "";
			restore(map);
		}
		return;
	}
	if (key !== shown) {
		shown = key;
		if (!painted.size && map.getLayer("routes")) painted.set("line-pattern", map.getPaintProperty("routes", "line-pattern"));
		const ink = options.theme === "dark" ? "#d5d6d2" : "#4b4744", id = (hex) => `watercolor-route-${options.stroke}-${options.theme}-${hex}`;
		for (const hex of new Set(options.colors)) if (!map.hasImage(id(hex))) map.addImage(id(hex), strokePattern(hex, options.stroke === "paint" ? "stain" : "pen", ink), { pixelRatio: 2 });
		if (map.getLayer("routes")) map.setPaintProperty("routes", "line-pattern", [
			"concat",
			id(""),
			["get", "color"]
		]);
	}
	letterLayers(map);
	sketchIcons(map);
	hatchCrowd(map, stroke === "ink");
	if (options.theme === "dark") nightLetters(map);
	if (!watching) {
		watching = true;
		let count = 0;
		map.on("styledata", () => {
			const now = map.getLayersOrder().length;
			if (shown && now !== count) {
				count = now;
				letterLayers(map);
				sketchIcons(map);
				hatchCrowd(map, stroke === "ink");
			}
		});
	}
	return loaded ? `"${FAMILY}"` : void 0;
}
export { applyWatercolorLabels, hatchCrowd, sketchIcon };
