// web/map/smooth_target.mts
var SAMPLES = 4;
function createSmoothTarget(gl) {
	let wanted = false, failed = false, fbo = null, color = null, depth = null, width = 0, height = 0;
	const bind = gl.bindFramebuffer.bind(gl), copy = gl.copyTexSubImage2D.bind(gl);
	const resolve = () => {
		const scissor = gl.isEnabled(gl.SCISSOR_TEST);
		if (scissor) gl.disable(gl.SCISSOR_TEST);
		bind(gl.READ_FRAMEBUFFER, fbo);
		bind(gl.DRAW_FRAMEBUFFER, null);
		gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
		bind(gl.FRAMEBUFFER, fbo);
		if (scissor) gl.enable(gl.SCISSOR_TEST);
	};
	const free = () => {
		if (!fbo) return;
		Reflect.deleteProperty(gl, "bindFramebuffer");
		Reflect.deleteProperty(gl, "copyTexSubImage2D");
		if (gl.getParameter(gl.FRAMEBUFFER_BINDING) === fbo) bind(gl.FRAMEBUFFER, null);
		gl.deleteFramebuffer(fbo);
		gl.deleteRenderbuffer(color);
		gl.deleteRenderbuffer(depth);
		fbo = color = depth = null;
		width = height = 0;
	};
	const make = () => {
		const own = gl.createFramebuffer(), oldBuffer = gl.getParameter(gl.RENDERBUFFER_BINDING), oldFrame = gl.getParameter(gl.FRAMEBUFFER_BINDING);
		if (!own) return;
		width = gl.drawingBufferWidth;
		height = gl.drawingBufferHeight;
		color = gl.createRenderbuffer();
		depth = gl.createRenderbuffer();
		bind(gl.FRAMEBUFFER, own);
		gl.bindRenderbuffer(gl.RENDERBUFFER, color);
		gl.renderbufferStorageMultisample(gl.RENDERBUFFER, SAMPLES, gl.RGBA8, width, height);
		gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
		gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
		gl.renderbufferStorageMultisample(gl.RENDERBUFFER, SAMPLES, gl.DEPTH24_STENCIL8, width, height);
		gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth);
		gl.bindRenderbuffer(gl.RENDERBUFFER, oldBuffer);
		fbo = own;
		if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
			failed = true;
			free();
			bind(gl.FRAMEBUFFER, oldFrame);
			console.warn("smooth-target: off — 그림판을 못 만들어 화면에 바로 그린다");
			return;
		}
		bind(gl.FRAMEBUFFER, oldFrame ?? fbo);
		gl.bindFramebuffer = (target, buffer) => bind(target, buffer ?? fbo);
		gl.copyTexSubImage2D = (...args) => {
			if (!fbo || gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) !== fbo) {
				copy(...args);
				return;
			}
			const draw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
			resolve();
			bind(gl.READ_FRAMEBUFFER, null);
			copy(...args);
			bind(gl.READ_FRAMEBUFFER, fbo);
			bind(gl.DRAW_FRAMEBUFFER, draw);
		};
	};
	const use = (on) => {
		wanted = on;
		if (!on) {
			failed = false;
			free();
			return;
		}
		if (gl.isContextLost()) return;
		if (fbo && (width !== gl.drawingBufferWidth || height !== gl.drawingBufferHeight)) free();
		if (!fbo && !failed) make();
	};
	gl.canvas.addEventListener("webglcontextlost", () => {
		Reflect.deleteProperty(gl, "bindFramebuffer");
		Reflect.deleteProperty(gl, "copyTexSubImage2D");
		fbo = color = depth = null;
		width = height = 0;
	});
	return {
		use,
		show() {
			if (fbo && !gl.isContextLost()) resolve();
		},
		fit() {
			if (wanted) use(true);
		},
		get on() {
			return !!fbo;
		}
	};
}
export { createSmoothTarget };
