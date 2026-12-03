// 아래 시트 손잡이 공용 규칙(2026-12-03 — 웹 · 앱이 같은 값을 쓴다. 계획서 "공통 스펙"): 낮은 높이 ↔ 높은 높이 두 단계.
// 높은 높이 = min(내용 다 보이는 높이, 화면의 80%)(2026-12-03 사용자 「컨텐츠가 작으면 거기까지만 · 더 길면 한 80%까진」 — 72% 에서 올림). 누르면 단계를 바꾸고(늘릴 것이 없으면 아무것도 안 한다 — 누름은 닫지 않는다),
// 끌면 손을 따라 움직이다 놓을 때 두 높이 중 하나로 간다. 낮은 높이에서 아래로 끌면 닫는다(닫을 수 있는 시트만).
// 쓰는 곳: 아래 시트(ui/sheet.mts — 역 · 열차 · 버스 · 문화행사 · 길찾기 · 장소 검색) · 승차권 경로 선택 시트(user/account.mts).
// 고르기 · 셈은 아래 순수 함수(tests/sheet_grab.test.mjs), DOM 은 bindSheetGrab 만 만진다.

export const SHEET_HIGH = .8;         // 높은 높이 한도: 화면(시트가 놓인 칸)의 80% — 웹 아래 시트 칸은 머리줄 아래라 머리줄을 덮지 않는다
export const SWITCH_PART = .3;        // 두 높이 차의 30% 넘게 끌면 단계를 바꾼다
export const QUICK_SPEED = .6;        // px/ms — 이보다 빠르게
export const QUICK_PX = 24;           // 이만큼 넘게 끌었으면(빠를 때) 단계를 바꾸거나 닫는다 · 늘릴 수 있는 최소 차이
export const MOVE_PX = 4;             // 이만큼 넘게 움직였으면 누름이 아니라 끌기
export const CLOSE_PX = 120, CLOSE_PART = .3;   // 낮은 높이에서 내려 끌어 닫기: min(120px, 시트 높이의 30%) 넘게

export interface SheetSteps { low:number; high:number }

// 낮은 높이(지금 높이) · 높은 한도 · 내용이 넘치는 만큼(null = 내용과 상관없이 높은 한도 그대로)
// 늘릴 것이 QUICK_PX 이하면 null(손잡이를 눌러도 아무것도 안 한다)
export function growSteps(low:number, cap:number, overflow:number|null):SheetSteps|null {
  const high = overflow == null ? cap : Math.min(cap, low + Math.max(0, overflow));
  return high - low > QUICK_PX ? {low, high} : null;
}

// 놓을 때 단계를 바꾸나: toward = 다른 단계 쪽으로 끈 거리(px) · span = 두 높이 차 · speed = 끈 빠르기(px/ms)
export function shouldSwitch(toward:number, span:number, speed:number):boolean {
  return toward > span * SWITCH_PART || speed > QUICK_SPEED && toward > QUICK_PX;
}

// 낮은 높이에서 내려 끈 것을 놓을 때 닫나: dy = 내려 끈 거리 · height = 시트 높이
export function shouldClose(dy:number, height:number, speed:number):boolean {
  return dy > Math.min(CLOSE_PX, height * CLOSE_PART) || speed > QUICK_SPEED && dy > QUICK_PX;
}

export interface SheetGrabOptions {
  grab:HTMLElement; panel:HTMLElement;   // 손잡이 · 높이가 바뀌는 시트(.tall · .resizing 을 붙인다)
  steps():SheetSteps|null;               // 낮은 단계일 때 두 높이(px) — 지금은 늘릴 수 없으면 null
  sizeTo(px:number|null):void;           // 높이를 px 로 붙잡는다(null = CSS 에 맡긴다)
  drop?:{ move(dy:number):void; close():void };   // 낮은 단계에서 내려 끌어 닫는 시트만: 끄는 동안 아래로 밀기 · 닫기
  changed?(tall:boolean):void;           // 단계가 바뀌고 높이가 다 움직인 뒤(지도 여백 맞추기)
}
export interface SheetGrab { reset():void }

const SETTLE_MS = 260;   // 두 높이 사이를 움직이는 시간(CSS .resizing 전환과 맞춘다)

export function bindSheetGrab({grab, panel, steps, sizeTo, drop, changed}:SheetGrabOptions):SheetGrab {
  let held:SheetSteps|null = null;   // 높은 단계로 갈 때의 두 높이(내려올 자리)
  let startY = 0, startAt = 0, raw = 0, startHeight = 0, dragging = false, moved = false, now:SheetSteps|null = null;
  let settleTimer:ReturnType<typeof setTimeout>|undefined;
  const isTall = () => panel.classList.contains('tall');
  const height = () => panel.getBoundingClientRect().height;
  const mark = (tall:boolean) => { panel.classList.toggle('tall', tall); grab.setAttribute('aria-expanded', String(tall)); };
  // 두 높이 중 하나로 움직여 놓는다: 붙잡은 높이에서 목표 높이로 전환한 뒤 CSS 에 맡긴다
  const settle = (tall:boolean, pair:SheetSteps) => {
    const was = isTall();
    panel.classList.add('resizing'); clearTimeout(settleTimer);
    sizeTo(tall ? pair.high : pair.low); mark(tall); held = tall ? pair : null;
    settleTimer = setTimeout(() => { panel.classList.remove('resizing'); sizeTo(null); if (was !== tall) changed?.(tall); }, SETTLE_MS);
  };
  grab.setAttribute('aria-expanded', 'false');
  grab.addEventListener('pointerdown', e => {
    if (e.button) return;
    now = isTall() ? held : steps();
    dragging = true; moved = false; startY = e.clientY; startAt = performance.now(); raw = 0; startHeight = height();
    grab.setPointerCapture(e.pointerId); panel.style.transition = 'none';
  });
  grab.addEventListener('pointermove', e => {
    if (!dragging) return;
    raw = e.clientY - startY;
    if (Math.abs(raw) > MOVE_PX) moved = true;
    if (now) sizeTo(Math.min(now.high, Math.max(now.low, startHeight - raw)));
    if (!isTall()) drop?.move(Math.max(0, raw));   // 낮은 단계: 아래로 끄는 만큼 밀려 내려간다(위로 끌면 높이만)
  });
  const end = () => {
    if (!dragging) return;
    dragging = false; panel.style.transition = '';
    const speed = Math.abs(raw) / Math.max(1, performance.now() - startAt), tall = isTall();
    if (!moved) { if (now) sizeTo(null); drop?.move(0); return; }
    if (now) {
      const at = height(), toward = tall ? now.high - at : at - now.low;
      const flip = shouldSwitch(toward, now.high - now.low, speed);
      settle(flip ? !tall : tall, now);
      if (tall || flip) { drop?.move(0); return; }   // 높은 단계에서 내린 것 · 늘린 것은 닫기로 가지 않는다
    }
    const dy = Math.max(0, raw);
    if (drop && shouldClose(dy, height(), dy / Math.max(1, performance.now() - startAt))) drop.close();
    else drop?.move(0);
  };
  grab.addEventListener('pointerup', end); grab.addEventListener('pointercancel', end);
  grab.addEventListener('click', e => {
    if (moved) { e.preventDefault(); moved = false; return; }
    const pair = isTall() ? held : steps();
    if (!pair) return;   // 늘릴 것이 없다: 누름은 아무것도 안 한다(닫기는 ✕ · 바깥 · 내려 끌기)
    sizeTo(height()); void panel.offsetHeight;   // 지금 높이를 붙잡고(자동 높이에서는 전환이 안 된다) 거기서 움직인다
    settle(!isTall(), pair);
  });
  return {
    // 새 내용을 열거나 그 화면을 나갈 때: 낮은 단계로(움직임 없이)
    reset() { clearTimeout(settleTimer); panel.classList.remove('resizing'); held = null; if (isTall()) mark(false); sizeTo(null); },
  };
}
