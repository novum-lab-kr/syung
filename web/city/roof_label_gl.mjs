// web/city/roof_label_gl.mts
var SHEET_W = 1024;
var SHEET_H = 4096;
var SHEET_MAX = 8192;
var FLOATS = 8;
var BOARD_H = 256;
var AHEAD = 12;
var Shelves = class {
	constructor(width, height) {
		this.width = width;
		this.height = height;
		this.rows = [];
	}
	place(key, width, height, used = 0) {
		if (width > this.width) return null;
		const endOf = ({ slots }) => {
			const last = slots.at(-1);
			return last ? last.x + last.width : 0;
		};
		let row = this.rows.find((one) => fits(one, height) && endOf(one) + width <= this.width);
		if (!row) {
			const end = this.rows.at(-1), y = end ? end.y + end.height : 0;
			if (y + height > this.height) return null;
			this.rows.push(row = {
				y,
				height,
				slots: []
			});
		}
		const slot = {
			key,
			x: endOf(row),
			y: row.y,
			width,
			height,
			used
		};
		row.slots.push(slot);
		return slot;
	}
	replace(key, width, height, now, gone) {
		if (width > this.width) return null;
		for (const near of [true, false]) {
			let best = null;
			for (const row of this.rows) {
				if (near ? !fits(row, height) : row.height < height) continue;
				const { slots } = row;
				for (let from = 0; from <= slots.length; from++) {
					const before = slots[from - 1], x = before ? before.x + before.width : 0;
					for (let to = from, used = -1; to <= slots.length; to++) {
						if ((slots[to]?.x ?? this.width) - x >= width) {
							if (!best || used < best.used) best = {
								row,
								from,
								to,
								x,
								used
							};
							break;
						}
						const next = slots[to];
						if (!next || next.used >= now) break;
						used = Math.max(used, next.used);
					}
				}
			}
			if (!best) continue;
			const slot = {
				key,
				x: best.x,
				y: best.row.y,
				width,
				height,
				used: now
			};
			for (const old of best.row.slots.splice(best.from, best.to - best.from, slot)) gone(old.key);
			return slot;
		}
		return null;
	}
};
var fits = (row, height) => row.height >= height && row.height <= height * 1.25;
var VS = `#version 300 es
layout(location=0) in vec4 a_at; layout(location=1) in vec4 a_cell;   // 화면 자리 · 배율 · 진하기 / 텍스처 칸
uniform vec2 u_screen, u_sheet; out vec2 v_uv; out float v_alpha;
void main(){ vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * a_cell.zw; v_uv = (a_cell.xy + at) / u_sheet; v_alpha = a_at.w; vec2 p = (a_at.xy + at * a_at.z) / u_screen * 2. - 1.; gl_Position = vec4(p.x, -p.y, 0., 1.); }`;
var FS = `#version 300 es
precision mediump float; precision highp sampler2D;
uniform sampler2D u_tex; in highp vec2 v_uv; in float v_alpha; out vec4 o;
void main(){ o = texture(u_tex, v_uv) * v_alpha; }`;
var RoofLabelGL = class {
	constructor(gl) {
		this.gl = gl;
		this.broken = false;
		this.pen = null;
		this.waiting = [];
		this.data = /* @__PURE__ */ new Float32Array(0);
		this.style = "";
		this.last = [];
		this.now = 0;
		this.slots = /* @__PURE__ */ new Map();
		this.shelves = new Shelves(SHEET_W, SHEET_H);
		this.program = null;
		this.vao = null;
		this.buffer = null;
		this.texture = null;
		this.screenAt = null;
		this.sheetAt = null;
		gl.canvas.addEventListener("webglcontextlost", () => {
			this.program = null;
			this.vao = null;
			this.buffer = null;
			this.texture = null;
			this.slots.clear();
		});
	}
	draw(sprites, style) {
		if (style !== this.style) {
			this.style = style;
			this.reset();
		}
		this.last = sprites;
		this.redraw();
	}
	redraw() {
		const { gl, last } = this;
		if (!last.length || this.broken || gl.isContextLost() || !this.ready()) return;
		const program = gl.getParameter(gl.CURRENT_PROGRAM), vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING), unit = gl.getParameter(gl.ACTIVE_TEXTURE);
		const tests = [
			gl.BLEND,
			gl.DEPTH_TEST,
			gl.STENCIL_TEST,
			gl.SCISSOR_TEST,
			gl.CULL_FACE
		].map((test) => [test, gl.isEnabled(test)]);
		gl.activeTexture(gl.TEXTURE0);
		const texture = gl.getParameter(gl.TEXTURE_BINDING_2D);
		this.fill();
		const most = last.reduce((sum, { pieces }) => sum + pieces.length, 0) * FLOATS;
		if (this.data.length < most) this.data = new Float32Array(most * 1.5);
		const { data } = this;
		let at = 0;
		for (let index = last.length - 1; index >= 0; index--) {
			const { pieces, x, y, scale, alpha } = last[index], baseX = Math.round(x), baseY = Math.round(y);
			for (let turn = pieces.length - 1; turn >= 0; turn--) {
				const piece = pieces[turn], slot = this.slots.get(piece.image.key);
				if (!slot) continue;
				data[at++] = baseX + (piece.x + piece.image.left + 1) * scale;
				data[at++] = baseY + (piece.y + piece.image.top + 1) * scale;
				data[at++] = scale;
				data[at++] = alpha;
				data[at++] = slot.x + 1;
				data[at++] = slot.y + 1;
				data[at++] = slot.width - 2;
				data[at++] = slot.height - 2;
			}
		}
		gl.useProgram(this.program);
		gl.bindVertexArray(this.vao);
		gl.bindTexture(gl.TEXTURE_2D, this.texture);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
		gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW, 0, at);
		gl.uniform2f(this.screenAt, gl.canvas.width, gl.canvas.height);
		gl.uniform2f(this.sheetAt, SHEET_W, this.shelves.height);
		for (const [test] of tests) if (test === gl.BLEND) gl.enable(test);
		else gl.disable(test);
		gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, at / FLOATS);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		for (const [test, on] of tests) if (on) gl.enable(test);
		else gl.disable(test);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.activeTexture(unit);
		gl.bindVertexArray(vao);
		gl.useProgram(program);
	}
	fill() {
		this.now++;
		const fresh = [];
		let packed = false;
		for (const { pieces } of this.last) for (const { image } of pieces) {
			const slot = this.slots.get(image.key);
			if (slot) slot.used = this.now;
		}
		next: for (const { pieces } of this.last) for (const { image } of pieces) {
			if (image.width > SHEET_W || this.slots.has(image.key)) continue;
			while (!this.take(image)) {
				if (!this.repack(packed)) break next;
				packed = true;
			}
			fresh.push(image);
		}
		while (fresh.length < AHEAD && this.waiting.length) {
			const image = this.waiting.pop();
			if (this.slots.has(image.key)) continue;
			const slot = this.shelves.place(image.key, image.width, image.height, this.now - 1);
			if (!slot) {
				this.waiting = [];
				break;
			}
			this.slots.set(image.key, slot);
			fresh.push(image);
		}
		this.paint(fresh);
	}
	repack(packed) {
		const gl = this.gl, old = this.texture, { height } = this.shelves, max = Math.min(SHEET_MAX, gl.getParameter(gl.MAX_TEXTURE_SIZE));
		if (packed && height >= max) return false;
		const seen = [...this.slots.values()].filter(({ used }) => used >= this.now).sort((one, two) => two.height - one.height), area = seen.reduce((sum, slot) => sum + slot.width * slot.height, 0);
		const tall = height < max && (packed || area > SHEET_W * height / 2) ? height * 2 : height;
		const before = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), frame = gl.createFramebuffer();
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, frame);
		gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, old, 0);
		this.shelves = new Shelves(SHEET_W, tall);
		this.slots.clear();
		this.sheet(tall);
		for (const { key, x, y, width, height: high, used } of seen) {
			const slot = this.shelves.place(key, width, high, used);
			gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, slot.x, slot.y, x, y, width, high);
			this.slots.set(key, slot);
		}
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, before);
		gl.deleteFramebuffer(frame);
		gl.deleteTexture(old);
		return true;
	}
	take({ key, width, height }) {
		const slot = this.shelves.place(key, width, height, this.now) ?? this.shelves.replace(key, width, height, this.now, (old) => this.slots.delete(old));
		if (slot) this.slots.set(key, slot);
		return !!slot;
	}
	paint(fresh) {
		const gl = this.gl;
		if (!fresh.length) return;
		fresh.sort((one, two) => two.height - one.height);
		gl.bindTexture(gl.TEXTURE_2D, this.texture);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
		gl.pixelStorei(gl.UNPACK_ROW_LENGTH, SHEET_W);
		for (let from = 0; from < fresh.length;) from = this.paintBoard(fresh, from);
		for (const name of [
			gl.UNPACK_ROW_LENGTH,
			gl.UNPACK_SKIP_PIXELS,
			gl.UNPACK_SKIP_ROWS
		]) gl.pixelStorei(name, 0);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
	}
	paintBoard(fresh, from) {
		const gl = this.gl, pen = this.pen ??= this.board(), { canvas } = pen, spots = [];
		const tallest = Math.max(BOARD_H, fresh[from].height);
		let x = 0, y = 0, tall = 0, next = from;
		if (canvas.height < tallest) canvas.height = tallest;
		pen.setTransform(1, 0, 0, 1, 0, 0);
		pen.globalAlpha = 1;
		pen.clearRect(0, 0, SHEET_W, canvas.height);
		for (; next < fresh.length; next++) {
			const image = fresh[next];
			if (x + image.width > SHEET_W) {
				x = 0;
				y += tall;
				tall = 0;
			}
			if (y + image.height > canvas.height) break;
			pen.save();
			pen.setTransform(1, 0, 0, 1, x - image.left, y - image.top);
			image.paint(pen);
			pen.restore();
			spots.push([
				image,
				x,
				y
			]);
			x += image.width;
			tall = Math.max(tall, image.height);
		}
		const { data } = pen.getImageData(0, 0, SHEET_W, y + tall);
		for (const [{ key, width, height }, left, top] of spots) {
			const slot = this.slots.get(key);
			gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, left);
			gl.pixelStorei(gl.UNPACK_SKIP_ROWS, top);
			gl.texSubImage2D(gl.TEXTURE_2D, 0, slot.x, slot.y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
		}
		return next;
	}
	board() {
		const canvas = document.createElement("canvas");
		canvas.width = SHEET_W;
		canvas.height = BOARD_H;
		canvas.style.display = "none";
		this.gl.canvas.parentNode?.append(canvas);
		return canvas.getContext("2d", { willReadFrequently: true });
	}
	reset() {
		this.slots.clear();
		this.waiting = [];
		this.shelves = new Shelves(SHEET_W, this.shelves.height);
	}
	sheet(height) {
		const gl = this.gl;
		this.texture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, this.texture);
		gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, SHEET_W, height);
		for (const [name, value] of [
			[gl.TEXTURE_MIN_FILTER, gl.LINEAR],
			[gl.TEXTURE_MAG_FILTER, gl.LINEAR],
			[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
			[gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
		]) gl.texParameteri(gl.TEXTURE_2D, name, value);
	}
	ready() {
		if (this.program) {
			if (!this.texture) this.keepTexture(() => this.sheet(this.shelves.height));
			return true;
		}
		const gl = this.gl, program = gl.createProgram();
		for (const [type, source] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
			const shader = gl.createShader(type);
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			console.error("roof-labels: shader —", gl.getProgramInfoLog(program));
			this.broken = true;
			return false;
		}
		this.program = program;
		this.screenAt = gl.getUniformLocation(program, "u_screen");
		this.sheetAt = gl.getUniformLocation(program, "u_sheet");
		const before = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
		this.vao = gl.createVertexArray();
		this.buffer = gl.createBuffer();
		gl.bindVertexArray(this.vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
		for (const [index, size, offset] of [[
			0,
			4,
			0
		], [
			1,
			4,
			4
		]]) {
			gl.enableVertexAttribArray(index);
			gl.vertexAttribPointer(index, size, gl.FLOAT, false, 32, offset * 4);
			gl.vertexAttribDivisor(index, 1);
		}
		gl.bindVertexArray(before);
		this.reset();
		this.keepTexture(() => this.sheet(this.shelves.height));
		return true;
	}
	keepTexture(run) {
		const gl = this.gl, before = gl.getParameter(gl.TEXTURE_BINDING_2D);
		run();
		gl.bindTexture(gl.TEXTURE_2D, before);
	}
	clear() {
		this.last = [];
		this.reset();
		this.shelves.height = SHEET_H;
		if (this.texture) {
			this.gl.deleteTexture(this.texture);
			this.texture = null;
		}
	}
	stats() {
		return {
			count: this.slots.size,
			bytes: this.texture ? SHEET_W * this.shelves.height * 4 : 0
		};
	}
};
export { RoofLabelGL, Shelves };
