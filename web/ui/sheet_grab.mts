// 아래 시트 손잡이 공용 규칙(2026-12-03 — 웹 · 앱이 같은 값을 쓴다. 계획서 "공통 스펙"): 낮은 높이 ~ 높은 높이 사이.
// 높은 높이 = min(내용 다 보이는 높이, 화면의 80%)(2026-12-03 사용자 「컨텐츠가 작으면 거기까지만 · 더 길면 한 80%까진」 — 72% 에서 올림). 누르면 낮은 높이 ↔ 높은 높이(늘릴 것이 없으면 아무것도 안 한다 — 누름은 닫지 않는다),
// 끌면 손을 따라 움직이고 놓은 그 높이에 머문다(2026-12-04 사용자 「내가 드레그한만큼 늘어나게 · 최대 최소는 그대로」 — 빠르게 튕기면 끈 쪽 끝으로). 낮은 높이에서 아래로 끌면 닫는다(닫을 수 있는 시트만).
// 쓰는 곳: 아래 시트(ui/sheet.mts — 역 · 열차 · 버스 · 문화행사 · 길찾기 · 장소 검색) · 승차권 경로 선택 시트(user/account.mts) · 앱 시트(app/src/components/Sheet.tsx).
// 고르기 · 셈은 아래 순수 함수(tests/sheet_grab.test.mjs), DOM 은 bindSheetGrab 만 만진다.

export const SHEET_HIGH = .8;         // 높은 높이 한도: 화면(시트가 놓인 칸)의 80% — 웹 아래 시트 칸은 머리줄 아래라 머리줄을 덮지 않는다
export const QUICK_SPEED = .6;        // px/ms — 이보다 빠르게
export const QUICK_PX = 24;           // 이만큼 넘게 끌었으면(빠를 때) 끈 쪽 끝으로 가거나 닫는다 · 늘릴 수 있는 최소 차이
export const MOVE_PX = 4;             // 이만큼 넘게 움직였으면 누름이 아니라 끌기
export const CLOSE_PX = 120, CLOSE_PART = .3;   // 낮은 높이에서 내려 끌어 닫기: min(120px, 시트 높이의 30%) 넘게
export const SNAP_PX = 1;             // 끝에서 이만큼 안이면 그 끝으로 붙인다(80% 가 소수 px 라 맨 위까지 끌어도 중간으로 남지 않게)

export interface SheetSteps { low:number; high:number }

// 낮은 높이(지금 높이) · 높은 한도 · 내용이 넘치는 만큼(null = 내용과 상관없이 높은 한도 그대로)
// 늘릴 것이 QUICK_PX 이하면 null(손잡이를 눌러도 아무것도 안 한다)
export function growSteps(low:number, cap:number, overflow:number|null):SheetSteps|null {
  const high = overflow == null ? cap : Math.min(cap, low + Math.max(0, overflow));
  return high - low > QUICK_PX ? {low, high} : null;
}

// 놓을 때 머물 높이: at = 놓은 순간 높이 · dy = 끈 거리(아래 +) · speed = 끈 빠르기(px/ms)
// 빠르게 튕겼으면 끈 쪽 끝(위 → 높은 높이 · 아래 → 낮은 높이), 아니면 놓은 그 높이(두 높이 사이로 자르고 · 끝에서 SNAP_PX 안이면 그 끝)
export function restHeight(at:number, low:number, high:number, dy:number, speed:number):number {
  if (speed > QUICK_SPEED && Math.abs(dy) > QUICK_PX) return dy < 0 ? high : low;
  if (at >= high - SNAP_PX) return high;
  if (at <= low + SNAP_PX) return low;
  return at;
}

// 낮은 높이에서 내려 끈 것을 놓을 때 닫나: dy = 내려 끈 거리 · height = 시트 높이
export function shouldClose(dy:number, height:number, speed:number):boolean {
  return dy > Math.min(CLOSE_PX, height * CLOSE_PART) || speed > QUICK_SPEED && dy > QUICK_PX;
}

export interface SheetGrabOptions {
  grab:HTMLElement; panel:HTMLElement;   // 손잡이 · 높이가 바뀌는 시트(.tall · .mid · .resizing 을 붙인다)
  steps():SheetSteps|null;               // 낮은 높이일 때 두 높이(px) — 지금은 늘릴 수 없으면 null
  sizeTo(px:number|null):void;           // 높이를 px 로 붙잡는다(null = CSS 에 맡긴다 — 낮은 높이 · 높은 높이, 중간(.mid)이면 지금 높이를 남겨 CSS 가 쓴다)
  drop?:{ move(dy:number):void; close():void };   // 낮은 높이에서 내려 끌어 닫는 시트만: 끄는 동안 아래로 밀기 · 닫기
  changed?(tall:boolean):void;           // 머무는 높이가 바뀌고 다 움직인 뒤(지도 여백 맞추기)
}
export interface SheetGrab { reset():void }

const SETTLE_MS = 260;   // 머물 높이로 움직이는 시간(CSS .resizing 전환과 맞춘다)

// .tall = 낮은 높이보다 높게 머문다 · .mid = 그중 높은 높이보다 낮은 곳(놓은 높이를 붙잡아 둔다)
export function bindSheetGrab({grab, panel, steps, sizeTo, drop, changed}:SheetGrabOptions):SheetGrab {
  let held:SheetSteps|null = null;   // 늘려 둔 동안의 두 높이(내려올 자리 · 끌 수 있는 범위)
  let startY = 0, startAt = 0, raw = 0, startHeight = 0, dragging = false, moved = false, now:SheetSteps|null = null;
  let settleTimer:ReturnType<typeof setTimeout>|undefined;
  const isTall = () => panel.classList.contains('tall');
  const height = () => panel.getBoundingClientRect().height;
  const mark = (tall:boolean, mid:boolean) => { panel.classList.toggle('tall', tall); panel.classList.toggle('mid', mid); grab.setAttribute('aria-expanded', String(tall)); };
  // 머물 높이로 움직여 놓는다: 붙잡은 높이에서 목표 높이로 전환한 뒤 CSS 에 맡긴다(중간이면 그 높이를 남긴다)
  const settle = (px:number, pair:SheetSteps) => {
    const from = height(), tall = px > pair.low, mid = tall && px < pair.high;
    panel.classList.add('resizing'); clearTimeout(settleTimer);
    sizeTo(px); mark(tall, mid); held = tall ? pair : null;
    settleTimer = setTimeout(() => { panel.classList.remove('resizing'); sizeTo(null); if (Math.abs(from - px) > 1) changed?.(tall); }, SETTLE_MS);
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
    if (!isTall()) drop?.move(Math.max(0, raw));   // 낮은 높이: 아래로 끄는 만큼 밀려 내려간다(위로 끌면 높이만)
  });
  const end = () => {
    if (!dragging) return;
    dragging = false; panel.style.transition = '';
    const speed = Math.abs(raw) / Math.max(1, performance.now() - startAt), tall = isTall();
    if (!moved) { if (now) sizeTo(null); drop?.move(0); return; }
    if (now) {
      const px = restHeight(height(), now.low, now.high, raw, speed);
      settle(px, now);
      if (tall || px > now.low) { drop?.move(0); return; }   // 늘려 둔 데서 내린 것 · 늘린 것은 닫기로 가지 않는다
    }
    const dy = Math.max(0, raw);
    if (drop && shouldClose(dy, height(), speed)) drop.close();
    else drop?.move(0);
  };
  grab.addEventListener('pointerup', end); grab.addEventListener('pointercancel', end);
  grab.addEventListener('click', e => {
    if (moved) { e.preventDefault(); moved = false; return; }
    const tall = isTall(), pair = tall ? held : steps();
    if (!pair) return;   // 늘릴 것이 없다: 누름은 아무것도 안 한다(닫기는 ✕ · 바깥 · 내려 끌기)
    sizeTo(height()); void panel.offsetHeight;   // 지금 높이를 붙잡고(자동 높이에서는 전환이 안 된다) 거기서 움직인다
    settle(tall && !panel.classList.contains('mid') ? pair.low : pair.high, pair);   // 높은 높이면 낮은 높이로, 아니면(낮은 · 중간) 높은 높이로
  });
  return {
    // 새 내용을 열거나 그 화면을 나갈 때: 낮은 높이로(움직임 없이)
    reset() { clearTimeout(settleTimer); panel.classList.remove('resizing'); held = null; if (isTall()) mark(false, false); sizeTo(null); },
  };
}

// ---- 행사 시트(웹 ui/event_sheet · 앱 eventList): 머리(손잡이 + 제목 + 종류 줄)만 남는 높이까지 내려간다 — 다른 시트는 위 규칙 그대로(2026-12-17 사용자 「ㅇㅇ」).
// 닫기는 없다(끄기는 「행사」 칸). head: 머리만 남는 높이 · low: 화면의 44% · high: 내용이 다 보이는 높이(최대 SHEET_HIGH)
export const EVENT_LOW = .44;
export interface FoldSteps { head:number; low:number; high:number }
// 놓았을 때 머물 높이. from: 끌기 시작한 높이 · at: 놓은 높이 · dy: 끈 거리(+ 아래) · speed: px/ms
export function foldRest(from:number, at:number, steps:FoldSteps, dy:number, speed:number):number {
  const stops = [steps.head, steps.low, steps.high];
  if (speed > QUICK_SPEED && Math.abs(dy) > QUICK_PX) {
    if (dy < 0) return stops.find(stop => stop > from + SNAP_PX) ?? steps.high;
    return stops.reverse().find(stop => stop < from - SNAP_PX) ?? steps.head;
  }
  if (at < steps.low) return at - steps.head < steps.low - at ? steps.head : steps.low;
  if (steps.high - at <= SNAP_PX) return steps.high;
  return at - steps.low <= SNAP_PX ? steps.low : at;
}
// 손잡이를 눌렀을 때: 머리 → 낮음 → 높음 → 낮음. 늘릴 것이 없으면(목록이 짧으면) 낮음 → 머리
export function foldTap(at:number, steps:FoldSteps):number {
  if (at < steps.low - SNAP_PX) return steps.low;
  if (at > steps.low + SNAP_PX) return steps.low;
  return steps.high > steps.low + SNAP_PX ? steps.high : steps.head;
}
