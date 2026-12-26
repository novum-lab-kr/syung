import { registerPlaceLook } from "../../lib/station_signs.mjs";
import { canvas2d, pixelText, pixelTextWidth } from "./signs.mjs";
// web/modes/retro/place_names.mts
var EM = 12;
var WEIGHT = 500;
var STENCIL = "#EAD4AA";
var LINE = EM + 1;
var TEXT_TOP = 4;
var TEXT_ROWS = EM + 3;
var CACHE_MAX = 200;
var ICON = 16;
var LOOKS = {
	light: {
		ink: "#3E2731",
		edge: "#FFF3D6"
	},
	dark: {
		ink: "#EAD4AA",
		edge: "#181425"
	}
};
function makeName(lines, dark) {
	const { ink, edge } = LOOKS[dark ? "dark" : "light"];
	const write = (color) => lines.map((line) => pixelText(line, color, EM, WEIGHT, STENCIL));
	const inked = write(ink), edged = write(edge), width = Math.max(...inked.map((text) => text.width)) + 2, height = (lines.length - 1) * LINE + TEXT_ROWS + 2;
	const { image, ctx } = canvas2d(width, height);
	const put = (texts, dx, dy) => texts.forEach((text, row) => ctx.drawImage(text.image, 0, TEXT_TOP, text.width, TEXT_ROWS, Math.floor((width - text.width) / 2) + dx, 1 + row * LINE + dy, text.width, TEXT_ROWS));
	for (const [dx, dy] of [
		[-1, -1],
		[0, -1],
		[1, -1],
		[-1, 0],
		[1, 0],
		[-1, 1],
		[0, 1],
		[1, 1]
	]) put(edged, dx, dy);
	put(inked, 0, 0);
	return {
		image,
		width,
		height
	};
}
function iconDots(data, side) {
	const solid = (col, row) => col >= 0 && row >= 0 && col < side && row < side && data[(row * side + col) * 4 + 3] >= 128;
	const whiteness = (at) => Math.min(data[at], data[at + 1], data[at + 2]);
	const inside = [], edge = [];
	for (let row = 0; row < side; row++) for (let col = 0; col < side; col++) {
		const at = (row * side + col) * 4;
		if (!solid(col, row)) {
			edge.push(-at - 1);
			continue;
		}
		(solid(col - 1, row) && solid(col + 1, row) && solid(col, row - 1) && solid(col, row + 1) ? inside : edge).push(at);
	}
	if (!inside.length) return;
	const low = Math.min(...inside.map(whiteness)), cut = (low + 255) / 2, plate = inside.filter((at) => whiteness(at) <= low + 12);
	const disc = [
		0,
		1,
		2
	].map((channel) => plate.reduce((sum, at) => sum + data[at + channel], 0) / plate.length);
	const white = inside.filter((at) => whiteness(at) > cut);
	for (const at of inside) data.set([...disc, 255], at);
	for (const at of white) data.set([
		255,
		255,
		255,
		255
	], at);
	for (const at of edge) if (at < 0) data.set([
		0,
		0,
		0,
		0
	], -at - 1);
	else data.set([
		62,
		39,
		49,
		255
	], at);
}
function createPlaceNames() {
	const sprites = /* @__PURE__ */ new Map(), widths = /* @__PURE__ */ new Map(), probe = canvas2d(1, 1).ctx;
	const isDark = () => document.documentElement.dataset.theme === "dark";
	const keyOf = (lines, dark) => `${dark}|${lines.join("\n")}`;
	const cellOf = (size, dpr) => Math.max(1, Math.round(size * dpr / EM));
	const drop = (key) => {
		const sprite = sprites.get(key);
		if (sprite) sprite.image.width = sprite.image.height = 0;
		sprites.delete(key);
	};
	const widthOf = (text) => {
		let width = widths.get(text);
		if (width === void 0) {
			if (widths.size > 3e3) widths.clear();
			width = pixelTextWidth(probe, text, EM, WEIGHT);
			widths.set(text, width);
		}
		return width;
	};
	const spriteOf = (lines) => {
		const dark = isDark(), key = keyOf(lines, dark), found = sprites.get(key);
		if (found) {
			sprites.delete(key);
			sprites.set(key, found);
			return found;
		}
		const made = makeName(lines, dark);
		sprites.set(key, made);
		if (sprites.size > CACHE_MAX) drop(sprites.keys().next().value);
		return made;
	};
	const look = {
		measure(text, size, maxEm, dpr, wrap) {
			const lines = wrap(text, maxEm * EM, widthOf);
			return {
				lines,
				width: (Math.max(...lines.map(widthOf)) + 2) * cellOf(size, dpr) / dpr
			};
		},
		lineHeight: (size, dpr) => LINE * cellOf(size, dpr) / dpr,
		draw(ctx, lines, x, top, size, dpr) {
			const { image, width, height } = spriteOf(lines), cell = cellOf(size, dpr);
			ctx.save();
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.imageSmoothingEnabled = false;
			ctx.drawImage(image, Math.round(x * dpr - width * cell / 2), Math.round(top * dpr) - cell, width * cell, height * cell);
			ctx.restore();
		},
		icon(source) {
			const small = canvas2d(ICON, ICON);
			small.ctx.imageSmoothingQuality = "high";
			small.ctx.drawImage(source, 0, 0, ICON, ICON);
			const dots = small.ctx.getImageData(0, 0, ICON, ICON);
			iconDots(dots.data, ICON);
			small.ctx.putImageData(dots, 0, 0);
			return small.image;
		},
		keepOnly(shown) {
			const dark = isDark(), live = new Set([...shown].map((lines) => keyOf(lines, dark)));
			for (const key of [...sprites.keys()]) if (!live.has(key)) drop(key);
		},
		clear() {
			for (const key of [...sprites.keys()]) drop(key);
			widths.clear();
		}
	};
	const stats = () => {
		let bytes = 0;
		for (const { image } of sprites.values()) bytes += image.width * image.height * 4;
		return {
			count: sprites.size,
			bytes
		};
	};
	return {
		...look,
		stats
	};
}
function usePlaceNames() {
	let made = null;
	const names = () => made ??= createPlaceNames();
	registerPlaceLook({
		measure: (...args) => names().measure(...args),
		lineHeight: (...args) => names().lineHeight(...args),
		draw: (...args) => names().draw(...args),
		icon: (image) => names().icon(image),
		keepOnly: (shown) => names().keepOnly(shown),
		clear: () => made?.clear(),
		stats: () => names().stats()
	});
}
export { createPlaceNames, iconDots, usePlaceNames };
