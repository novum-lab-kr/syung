import { SIGN, SIGN_FONT, registerSignLook, stationLabelName } from "../../lib/station_signs.mjs";
// web/modes/retro/signs.mts
var EM = 16;
var BOX_H = 23;
var PAD_X = 6;
var PIP = 7;
var PIP_STEP = 9;
var TAIL = 4;
var INK_CUT = 150;
var CACHE_MAX = 300;
var LOOKS = {
	light: {
		fill: "#FFF3D6",
		edge: "#3E2731",
		lip: "#E4A672",
		ink: "#3E2731"
	},
	dark: {
		fill: "#EAD4AA",
		edge: "#181425",
		lip: "#C28569",
		ink: "#3E2731"
	}
};
function canvas2d(width, height) {
	const image = document.createElement("canvas");
	image.width = width;
	image.height = height;
	return {
		image,
		ctx: image.getContext("2d", { willReadFrequently: true })
	};
}
function spread(probe, name, font) {
	probe.font = font;
	let width = 0;
	return {
		letters: [...name].map((letter) => {
			const at = width;
			width += Math.max(1, Math.round(probe.measureText(letter).width));
			return {
				letter,
				at
			};
		}),
		width
	};
}
var pixelTextWidth = (probe, name, em, weight) => spread(probe, name, `${weight} ${em}px ${SIGN_FONT}`).width;
function pixelText(name, ink, em = EM, weight = 700, stencil = ink) {
	const font = `${weight} ${em}px ${SIGN_FONT}`, { letters, width } = spread(canvas2d(1, 1).ctx, name, font), height = em * 2;
	const { image, ctx } = canvas2d(Math.max(1, width), height);
	ctx.font = font;
	ctx.fillStyle = stencil;
	ctx.textBaseline = "alphabetic";
	for (const { letter, at } of letters) ctx.fillText(letter, at, em + 4);
	const bits = ctx.getImageData(0, 0, image.width, height);
	let top = height, bottom = 0;
	for (let at = 3; at < bits.data.length; at += 4) {
		const on = bits.data[at] > INK_CUT;
		bits.data[at] = on ? 255 : 0;
		if (on) {
			const row = Math.floor(at / 4 / image.width);
			top = Math.min(top, row);
			bottom = Math.max(bottom, row + 1);
		}
	}
	ctx.putImageData(bits, 0, 0);
	if (stencil !== ink) {
		ctx.globalCompositeOperation = "source-in";
		ctx.fillStyle = ink;
		ctx.fillRect(0, 0, image.width, height);
	}
	return {
		image,
		width: image.width,
		top: Math.min(top, bottom),
		height: Math.max(0, bottom - top)
	};
}
function makeSprite(dark, name, colors) {
	const look = LOOKS[dark ? "dark" : "light"], text = pixelText(name, look.ink);
	const pips = colors.length ? colors.length * PIP_STEP - (PIP_STEP - PIP) : 0, top = PIP + 1;
	const boxW = Math.max(BOX_H, text.width + PAD_X * 2), width = Math.max(boxW, pips), left = Math.floor((width - boxW) / 2);
	const { image, ctx } = canvas2d(width, top + BOX_H + TAIL);
	const rect = (color, x, y, w, h) => {
		ctx.fillStyle = color;
		ctx.fillRect(x, y, w, h);
	};
	rect(look.edge, left + 2, top, boxW - 4, BOX_H);
	rect(look.edge, left, top + 2, boxW, BOX_H - 4);
	rect(look.edge, left + 1, top + 1, boxW - 2, BOX_H - 2);
	rect(look.fill, left + 2, top + 2, boxW - 4, BOX_H - 4);
	const mid = Math.floor(width / 2);
	for (let row = 0; row < TAIL; row++) {
		const half = TAIL - row;
		rect(look.edge, mid - half, top + BOX_H - 1 + row, half * 2, 1);
		if (half > 2) rect(look.fill, mid - half + 2, top + BOX_H - 2 + row, half * 2 - 4, 1);
	}
	rect(look.lip, left + 2, top + BOX_H - 4, boxW - 4, 2);
	colors.forEach((color, i) => {
		const x = Math.floor((width - pips) / 2) + i * PIP_STEP;
		rect(look.edge, x + 1, 0, PIP - 2, PIP);
		rect(look.edge, x, 1, PIP, PIP - 2);
		rect(color, x + 1, 1, PIP - 2, PIP - 2);
		rect("#FFFFFF", x + 1, 1, 1, 1);
	});
	const textTop = top + 2 + Math.floor((BOX_H - 6 - text.height) / 2);
	if (text.height) ctx.drawImage(text.image, 0, text.top, text.width, text.height, left + Math.floor((boxW - text.width) / 2), textTop, text.width, text.height);
	return {
		image,
		width,
		top
	};
}
function useRetroSigns() {
	const sprites = /* @__PURE__ */ new Map();
	const spriteOf = (sign, dark) => {
		const name = stationLabelName(sign.rows.name), colors = sign.rows.dots.map((dot) => dot.color), key = `${dark}|${name}|${colors.join()}`;
		let sprite = sprites.get(key);
		if (!sprite) {
			if (sprites.size >= CACHE_MAX) sprites.clear();
			sprite = makeSprite(dark, name, colors);
			sprites.set(key, sprite);
		}
		return sprite;
	};
	registerSignLook((ctx, signs, { dpr = 1, dark = false, alpha = 1, now = 0, still = false }) => {
		ctx.save();
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.imageSmoothingEnabled = false;
		for (const sign of signs) {
			const { x, y, scale, size, phase = 0 } = sign, sprite = spriteOf(sign, dark), cell = Math.max(1, Math.round(size * scale * dpr / EM + .25));
			const lift = still ? 0 : Math.round(Math.sin(now / SIGN.bobPeriod * Math.PI * 2 + phase) * SIGN.bob * scale * dpr / cell) * cell;
			const px = Math.round(x * dpr), py = Math.round(y * dpr), left = px - Math.round(sprite.width / 2) * cell;
			const top = py - Math.round(SIGN.gap * scale * dpr) - lift - (BOX_H + sprite.top) * cell;
			ctx.globalAlpha = alpha * (dark ? .45 : .28);
			ctx.fillStyle = "#181425";
			ctx.fillRect(px - 7 * cell, py - cell, 14 * cell, 2 * cell);
			ctx.fillRect(px - 5 * cell, py - 2 * cell, 10 * cell, cell);
			ctx.fillRect(px - 5 * cell, py + cell, 10 * cell, cell);
			ctx.globalAlpha = alpha;
			ctx.drawImage(sprite.image, left, top, sprite.image.width * cell, sprite.image.height * cell);
		}
		ctx.restore();
	});
}
export { canvas2d, pixelText, pixelTextWidth, useRetroSigns };
