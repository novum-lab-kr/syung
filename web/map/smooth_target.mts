// 매끈한 그림판(2026-12-25): 휴대폰은 캔버스의 가장자리 처리(antialias)를 끄지만, 롤코 1인칭은 레일 선이 끊기고 먼 침목이 물결쳐 타는 동안만 켜 둔 것과 같게 그린다.
//  캔버스를 만든 뒤에는 antialias 를 못 바꾼다 → 그동안 화면(기본 버퍼) 대신 4배 표본 그림판에 그리고, 한 장 끝에 화면으로 풀어 옮긴다. 내리면 그림판을 지운다.
//  그리는 쪽 코드는 그대로다: 켠 동안 이 gl 의 bindFramebuffer(null) 이 그림판을 가리킨다. 화면을 베끼는 copyTexSubImage2D(밤 빛 번짐)는 여러 표본에서 바로 못 읽어 화면으로 푼 뒤 읽는다.
//  그림판을 못 만들면(메모리 · 기기) 화면에 바로 그린다 — 계단은 보이지만 그림은 나온다.
const SAMPLES = 4;

export function createSmoothTarget(gl:WebGL2RenderingContext) {
  let wanted = false, failed = false, fbo:WebGLFramebuffer | null = null, color:WebGLRenderbuffer | null = null, depth:WebGLRenderbuffer | null = null, width = 0, height = 0;
  const bind = gl.bindFramebuffer.bind(gl), copy = gl.copyTexSubImage2D.bind(gl);
  // 그림판 → 화면. 끝나면 다시 그림판에 묶어 둔다(그리는 쪽이 기억하는 「화면」이 곧 그림판)
  const resolve = () => {
    const scissor = gl.isEnabled(gl.SCISSOR_TEST); if (scissor) gl.disable(gl.SCISSOR_TEST);
    bind(gl.READ_FRAMEBUFFER, fbo); bind(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    bind(gl.FRAMEBUFFER, fbo); if (scissor) gl.enable(gl.SCISSOR_TEST);
  };
  const free = () => {
    if (!fbo) return;
    // 가로챈 함수를 걷어 원래(prototype) 것으로
    Reflect.deleteProperty(gl, 'bindFramebuffer'); Reflect.deleteProperty(gl, 'copyTexSubImage2D');
    const current = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    if (current === fbo) bind(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo); gl.deleteRenderbuffer(color); gl.deleteRenderbuffer(depth); fbo = color = depth = null; width = height = 0;
  };
  const make = () => {
    const own = gl.createFramebuffer(), oldBuffer = gl.getParameter(gl.RENDERBUFFER_BINDING) as WebGLRenderbuffer | null, oldFrame = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    if (!own) return;
    width = gl.drawingBufferWidth; height = gl.drawingBufferHeight; color = gl.createRenderbuffer(); depth = gl.createRenderbuffer();
    bind(gl.FRAMEBUFFER, own);
    gl.bindRenderbuffer(gl.RENDERBUFFER, color); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, SAMPLES, gl.RGBA8, width, height); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, SAMPLES, gl.DEPTH24_STENCIL8, width, height); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.bindRenderbuffer(gl.RENDERBUFFER, oldBuffer);
    fbo = own;
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { failed = true; free(); bind(gl.FRAMEBUFFER, oldFrame); console.warn('smooth-target: off — 그림판을 못 만들어 화면에 바로 그린다'); return }
    bind(gl.FRAMEBUFFER, oldFrame ?? fbo);
    gl.bindFramebuffer = (target, buffer) => bind(target, buffer ?? fbo);
    gl.copyTexSubImage2D = (...args) => {
      if (!fbo || gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) !== fbo) { copy(...args); return }
      const draw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
      resolve(); bind(gl.READ_FRAMEBUFFER, null); copy(...args); bind(gl.READ_FRAMEBUFFER, fbo); bind(gl.DRAW_FRAMEBUFFER, draw);
    };
  };
  // 켜고 끄기 · 캔버스 크기 맞추기 — 한 장을 그리기 전에(바뀐 것이 없으면 아무 일도 안 한다)
  const use = (on:boolean) => {
    wanted = on;
    if (!on) { failed = false; free(); return }
    if (gl.isContextLost()) return;
    if (fbo && (width !== gl.drawingBufferWidth || height !== gl.drawingBufferHeight)) free();
    if (!fbo && !failed) make();
  };
  // context 를 잃으면 그림판도 사라진다 — 되살아난 뒤 다음 use 가 새로 만든다
  gl.canvas.addEventListener('webglcontextlost', () => { Reflect.deleteProperty(gl, 'bindFramebuffer'); Reflect.deleteProperty(gl, 'copyTexSubImage2D'); fbo = color = depth = null; width = height = 0 });
  return {
    use,
    // 한 장을 다 그린 뒤: 화면으로 옮긴다(꺼져 있으면 그대로)
    show() { if (fbo && !gl.isContextLost()) resolve() },
    // 캔버스 크기가 바뀐 뒤(지도 resize)
    fit() { if (wanted) use(true) },
    get on() { return !!fbo },
  };
}
