// 아래 시트 손잡이 공용 규칙(2026-12-03 — 웹 · 앱이 같은 값을 쓴다. 계획서 "공통 스펙"): 낮은 높이 ~ 높은 높이 사이.
// 높은 높이 = min(내용 다 보이는 높이, 화면의 80%)(2026-12-03 사용자 「컨텐츠가 작으면 거기까지만 · 더 길면 한 80%까진」 — 72% 에서 올림). 누르면 낮은 높이 ↔ 높은 높이(늘릴 것이 없으면 아무것도 안 한다 — 누름은 닫지 않는다),
// 끌면 손을 따라 움직이고 놓은 그 높이에 머문다(2026-12-04 사용자 「내가 드레그한만큼 늘어나게 · 최대 최소는 그대로」 — 빠르게 튕기면 끈 쪽 끝으로). 낮은 높이에서 아래로 끌면 닫는다(닫을 수 있는 시트만).
// 쓰는 곳: 아래 시트(ui/sheet.mts — 역 · 열차 · 버스 · 문화행사 · 길찾기 · 장소 검색) · 승차권 경로 선택 시트(user/account.mts) · 앱 시트(app/src/components/Sheet.tsx).
// 고르기 · 셈은 아래 순수 함수(tests/sheet_grab.test.mjs), DOM 은 bindSheetGrab · bindBodyDrag 만 만진다.
// 본문(목록 · 내용)을 손가락으로 밀어도 손잡이처럼 높이가 따라온다(2026-12-17 사용자 — 나루 앱 지도 시트처럼): 위로 밀면 시트가 먼저 커지고 다 커지면 이어서 목록이 스크롤, 아래로 당기면 목록이 맨 위까지 온 뒤 이어서 시트가 작아진다. 마우스 휠은 목록 스크롤만.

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

// ---- 본문 끌기 ----
// pull: 낮은 높이에서 더 내려 민 만큼(닫기) · height: 시트 높이 · scroll: 목록이 내려간 만큼
export interface BodyAt { pull:number; height:number; scroll:number }
// scrollMax: 높은 높이일 때 남는 스크롤 · canPull: 낮은 높이에서 시작한, 닫을 수 있는 시트의 끌기만
export interface BodyRange { low:number; high:number; scrollMax:number; canPull:boolean }
// 손가락이 dy(아래 +)만큼 움직였다. 위로: 민 것 되돌리기 → 시트 키우기 → 목록 스크롤 · 아래로: 목록 맨 위까지 → 시트 줄이기 → 밀어 내리기
export function bodyStep({pull, height, scroll}:BodyAt, dy:number, {low, high, scrollMax, canPull}:BodyRange):BodyAt {
  let left = Math.abs(dy);
  const take = (room:number) => { const used = Math.min(left, Math.max(0, room)); left -= used; return used; };
  if (dy < 0) { pull -= take(pull); height += take(high - height); scroll += take(scrollMax - scroll); }
  else { scroll -= take(scroll); height -= take(height - low); if (canPull) pull += left; }
  return {pull, height, scroll};
}
// 놓을 때 빠르기(아래 +, px/ms): 마지막 FLICK_MS 동안. 멈췄다 놓으면 0
export interface TouchSpot { y:number; t:number }
const FLICK_MS = 100, HOLD_MS = 80;
export function flickSpeed(spots:readonly TouchSpot[], now:number):number {
  const last = spots.at(-1);
  if (!last || now - last.t > HOLD_MS) return 0;
  const first = spots.find(spot => last.t - spot.t <= FLICK_MS)!;
  return last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0;
}
// 시트를 끈 쪽(dy)과 놓는 순간의 쪽이 같을 때만 튕긴 것이다(올렸다가 되돌리며 놓으면 놓은 자리)
export const speedAlong = (dy:number, velocity:number):number => dy * velocity > 0 ? Math.abs(velocity) : 0;

export interface BodyDragOptions {
  panel:HTMLElement;
  scroller():HTMLElement|null;                       // 안에서 스크롤하는 칸(그 밖 — 머리 · 단추 — 을 밀면 시트만 움직인다)
  begin():Omit<BodyRange, 'scrollMax'>&{height:number}|null;   // 세로로 밀기 시작했다(null = 브라우저에 맡긴다)
  apply(at:BodyAt):void;                             // 높이 · 밀린 만큼을 그린다(스크롤은 여기서 한다)
  end(at:BodyAt, velocity:number):void;              // 놓았다(velocity 아래 + px/ms)
}
export interface BodyDrag { stop():void }            // 끌던 것 · 목록 관성을 그만둔다(새 내용을 열 때)
const FRICTION = .998, FLING_STOP = .02;             // 관성: 1ms 마다 빠르기에 곱한다(iOS 스크롤과 같은 값) · 이보다 느리면 멈춤
// 브라우저에 맡길 자리: 안쪽에서 따로 세로로 스크롤하는 칸(시각 고르기 등) · 제 손동작이 있는 칸(손잡이)
function ownsTouch(target:Element, panel:HTMLElement, scroller:HTMLElement|null):boolean {
  if (target.closest('textarea,select,input[type=range]')) return true;
  for (let el:Element|null = target; el && el !== panel; el = el.parentElement) {
    if (el === scroller) continue;
    const style = getComputedStyle(el);
    if (style.touchAction === 'none' || /auto|scroll/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1) return true;
  }
  return false;
}
// 터치만 듣는다(마우스 끌기 · 휠은 지금처럼 브라우저). 한 손동작 안에서 시트와 목록이 이어져야 해서 잡은 뒤에는 목록 스크롤 · 관성도 여기서 한다
export function bindBodyDrag({panel, scroller, begin, apply, end}:BodyDragOptions):BodyDrag {
  let cancel:(() => void)|null = null, fling = 0;
  const stopFling = () => { const was = fling !== 0; cancelAnimationFrame(fling); fling = 0; return was; };
  const coast = (list:HTMLElement, first:number) => {
    let velocity = first, at = list.scrollTop, before = performance.now();
    const step = (now:number) => {
      fling = 0;
      if (Math.abs(list.scrollTop - at) > 2) return;   // 다른 곳에서 목록을 옮겼다(새 내용은 맨 위부터 등)
      const ms = Math.max(0, now - before); before = now;
      at = Math.min(list.scrollHeight - list.clientHeight, Math.max(0, at - velocity * ms)); velocity *= FRICTION ** ms;
      list.scrollTop = at;
      if (Math.abs(velocity) > FLING_STOP && at > 0 && at < list.scrollHeight - list.clientHeight) fling = requestAnimationFrame(step);
    };
    fling = requestAnimationFrame(step);
  };
  panel.addEventListener('wheel', stopFling, {passive: true});
  // iOS 는 touchstart 안에서 건 touchmove 만으로는 막지(preventDefault) 못한다 — 막을 수 있는 듣기를 미리 하나 걸어 둔다
  panel.addEventListener('touchmove', () => {}, {passive: false});
  panel.addEventListener('touchstart', e => {
    const caught = stopFling();   // 굴러가던 목록을 손가락으로 세웠다 — 그 누름은 줄을 누른 것이 아니다
    if (cancel) { cancel(); return; }   // 두 번째 손가락
    const touch = e.touches[0]!, target = e.target as Element, list = scroller();
    if (e.touches.length > 1 || ownsTouch(target, panel, list)) return;
    const {identifier, clientX: startX, clientY: startY} = touch, inList = !!list?.contains(target);
    let range:ReturnType<BodyDragOptions['begin']> = null, at:BodyAt = {pull: 0, height: 0, scroll: 0}, lastY = startY, spots:TouchSpot[] = [];
    const scrollMax = () => list && inList ? Math.max(0, list.scrollHeight - list.clientHeight - (range!.high - at.height)) : 0;
    const move = (event:TouchEvent) => {
      const now = [...event.touches].find(item => item.identifier === identifier);
      if (!now) return;
      if (!range) {
        const dx = now.clientX - startX, dy = now.clientY - startY;
        if (Math.hypot(dx, dy) <= MOVE_PX) return;
        // 가로로 밀었다(종류 줄 등) · 브라우저가 이미 스크롤을 시작했다 · 지금은 맡길 때(키보드)
        if (Math.abs(dx) > Math.abs(dy) || !event.cancelable || !(range = begin())) { off(); return; }
        at = {pull: 0, height: range.height, scroll: inList ? list!.scrollTop : 0};
        lastY = now.clientY; spots = [{y: lastY, t: event.timeStamp}];   // 여기서부터 센다(문턱만큼 튀지 않게)
        event.preventDefault(); return;
      }
      event.preventDefault();
      const next = bodyStep(at, now.clientY - lastY, {...range, scrollMax: scrollMax()});
      lastY = now.clientY; spots.push({y: lastY, t: event.timeStamp}); if (spots.length > 30) spots.shift();
      if (next.height !== at.height || next.pull !== at.pull) apply(next);
      if (inList && next.scroll !== at.scroll) list!.scrollTop = next.scroll;
      at = next;
    };
    const done = (event:TouchEvent) => {
      if ([...event.touches].some(item => item.identifier === identifier)) return;
      const held = range; off();
      if (!held) { if (caught && event.type === 'touchend' && event.cancelable) event.preventDefault(); return; }
      const velocity = event.type === 'touchend' ? flickSpeed(spots, event.timeStamp) : 0;
      if (event.type === 'touchend' && event.cancelable) event.preventDefault();
      end(at, velocity);
      if (inList && velocity && (velocity < 0 ? at.height >= held.high - SNAP_PX : at.scroll > 0)) coast(list!, velocity);
    };
    const off = () => {
      cancel = null;
      target.removeEventListener('touchmove', move as EventListener); target.removeEventListener('touchend', done as EventListener); target.removeEventListener('touchcancel', done as EventListener);
    };
    cancel = () => { const held = range; off(); if (held) end(at, 0); };
    // 손가락이 닿은 그 칸에 건다: 끄는 동안 새 자료로 목록을 다시 그려 그 칸이 빠져도 손동작은 거기로 온다
    target.addEventListener('touchmove', move as EventListener, {passive: false}); target.addEventListener('touchend', done as EventListener, {passive: false}); target.addEventListener('touchcancel', done as EventListener);
  }, {passive: true});
  return {stop() { stopFling(); cancel?.(); }};
}

export interface SheetGrabOptions {
  grab:HTMLElement; panel:HTMLElement;   // 손잡이 · 높이가 바뀌는 시트(.tall · .mid · .resizing 을 붙인다)
  steps():SheetSteps|null;               // 낮은 높이일 때 두 높이(px) — 지금은 늘릴 수 없으면 null
  sizeTo(px:number|null):void;           // 높이를 px 로 붙잡는다(null = CSS 에 맡긴다 — 낮은 높이 · 높은 높이, 중간(.mid)이면 지금 높이를 남겨 CSS 가 쓴다)
  drop?:{ move(dy:number):void; close():void };   // 낮은 높이에서 내려 끌어 닫는 시트만: 끄는 동안 아래로 밀기 · 닫기
  body:{ scroller():HTMLElement|null; enabled():boolean };   // 본문 끌기: 스크롤하는 칸 · 지금 시트가 받나(아니면 브라우저 스크롤 그대로)
  changed?(tall:boolean):void;           // 머무는 높이가 바뀌고 다 움직인 뒤(지도 여백 맞추기)
}
export interface SheetGrab { reset():void }

const SETTLE_MS = 260;   // 머물 높이로 움직이는 시간(CSS .resizing 전환과 맞춘다)

// .tall = 낮은 높이보다 높게 머문다 · .mid = 그중 높은 높이보다 낮은 곳(놓은 높이를 붙잡아 둔다)
export function bindSheetGrab({grab, panel, steps, sizeTo, drop, body, changed}:SheetGrabOptions):SheetGrab {
  let held:SheetSteps|null = null;   // 늘려 둔 동안의 두 높이(내려올 자리 · 끌 수 있는 범위)
  let startY = 0, startAt = 0, raw = 0, startHeight = 0, dragging = false, moved = false, now:SheetSteps|null = null;
  let settleTimer:ReturnType<typeof setTimeout>|undefined;
  const isTall = () => panel.classList.contains('tall');
  const height = () => panel.getBoundingClientRect().height;
  const mark = (tall:boolean, mid:boolean) => { panel.classList.toggle('tall', tall); panel.classList.toggle('mid', mid); grab.setAttribute('aria-expanded', String(tall)); };
  // 머물 높이로 움직여 놓는다: 붙잡은 높이에서 목표 높이로 전환한 뒤 CSS 에 맡긴다(중간이면 그 높이를 남긴다)
  // from: 움직이기 전 높이(본문 끌기는 끌기 시작한 높이 — 놓은 자리에 머물러도 높이가 바뀌었다고 알린다)
  const settle = (px:number, pair:SheetSteps, from = height()) => {
    const tall = px > pair.low, mid = tall && px < pair.high;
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
  // 본문 끌기: 손잡이와 같은 두 높이 · 같은 놓기 규칙
  let pair:SheetSteps = {low: 0, high: 0}, from = 0;
  const bodyDrag = bindBodyDrag({
    panel, scroller: body.scroller,
    begin() {
      if (dragging || !body.enabled()) return null;
      if (panel.classList.contains('resizing')) { clearTimeout(settleTimer); panel.classList.remove('resizing'); sizeTo(null); }   // 움직이는 중에 다시 끌면 머물 높이에서 시작
      const tall = isTall(), list = body.scroller();
      from = height();
      // 늘려 둔 동안 내용이 짧아졌으면 그 내용이 다 보이는 데까지만(빈칸이 생기지 않게)
      const rest = list ? list.scrollHeight - list.clientHeight : 0, steady = tall ? held : steps();
      pair = steady ? {low: Math.min(steady.low, from), high: Math.max(from, Math.min(steady.high, from + rest))} : {low: from, high: from};
      panel.style.transition = 'none';
      return {...pair, height: from, canPull: !tall && !!drop};
    },
    apply(at) { if (pair.high > pair.low) sizeTo(at.height); if (!isTall()) drop?.move(at.pull); },
    end(at, velocity) {
      panel.style.transition = '';
      const dy = from - at.height, px = restHeight(at.height, pair.low, pair.high, dy, speedAlong(dy, velocity));
      if (Math.abs(dy) > 0 || px !== from) settle(px, pair, from); else if (pair.high > pair.low) sizeTo(null);
      if (drop && at.pull > 0 && shouldClose(at.pull, at.height, Math.max(0, velocity))) drop.close();
      else drop?.move(0);
    },
  });
  return {
    // 새 내용을 열거나 그 화면을 나갈 때: 낮은 높이로(움직임 없이)
    reset() { bodyDrag.stop(); clearTimeout(settleTimer); panel.classList.remove('resizing'); held = null; if (isTall()) mark(false, false); sizeTo(null); },
  };
}

// ---- 행사 시트(웹 ui/event_sheet · 앱 eventList): 머리(손잡이 + 제목 + 종류 줄)만 남는 높이까지 내려간다 — 다른 시트는 위 규칙 그대로(2026-12-17 사용자 「ㅇㅇ」).
// 닫기는 없다(끄기는 웹 「문화 · 명소」 · 앱 「행사」 칸). head: 머리만 남는 높이 · low: 화면의 44% · high: 내용이 다 보이는 높이(최대 SHEET_HIGH)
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
