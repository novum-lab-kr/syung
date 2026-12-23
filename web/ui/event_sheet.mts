// 행사 시트(오늘 문화행사 목록)의 높이와 손잡이: 다른 아래 시트(ui/sheet.mts)와 칸을 나눠 쓴다 — 행사가 켜져 있는 동안 늘 떠 있고,
// 다른 시트가 열리면 그 뒤로 물러났다가(CSS · 본체 sync) 닫히면 마지막 높이로 돌아온다. 닫기는 없다(끄기는 상단 줄 「문화 · 명소」 칸 · 설정 스위치).
// 높이 셋(ui/sheet_grab.mts foldRest): 머리(손잡이 + 제목 + 종류 줄)만 · 낮은 높이(44%) · 내용이 다 보이는 높이(최대 80%). 앱 sheets/eventSheetPlace.ts 와 같은 셈 · 같은 값
// 목록 그리기는 본체가 넘긴다(components/event_list.tsx) — 이 파일은 Node 시험이 읽는다
import { EVENT_LOW, MOVE_PX, SHEET_HIGH, bindBodyDrag, foldRest, foldTap, speedAlong } from './sheet_grab.mts';
import type { FoldSteps } from './sheet_grab.mts';

// 머무는 자리: 머리만('head') 또는 낮은 높이(0) ~ 높은 높이(1) 사이 몫 — 화면 크기가 달라져도 맞게 px 로 적지 않는다
export type EventPlace = 'head' | number;
export const heightOf = (place:EventPlace, { head, low, high }:FoldSteps):number => place === 'head' ? head : low + place * (high - low);
// 놓은 높이 → 자리. 늘릴 것이 없으면(high = low) 낮은 높이
export function placeOf(height:number, { head, low, high }:FoldSteps):EventPlace {
  if (height < low - 1) return height <= (head + low) / 2 ? 'head' : 0;
  return high > low ? Math.min(1, Math.max(0, (height - low) / (high - low))) : 0;
}

// panel: 시트 칸 — 안에 .sheet-grab · .event-head · .event-rows 가 그려져 있다. 자리는 열려 있는 동안만 기억한다(켤 때마다 낮은 높이에서)
export function createEventSheet(panel:HTMLElement) {
  let place:EventPlace = 0, open = false;
  const part = (name:string) => panel.querySelector<HTMLElement>(name)!;
  // 머리 높이 = 시트 위 여백 + 손잡이 + 제목 · 종류 줄 + 홈바 자리(그린 것을 잰다 — 글자 크기 · 홈바 있는 폰에서도 맞게)
  function steps():FoldSteps {
    const area = panel.parentElement?.clientHeight ?? 0, rows = part('.event-rows'), list = part('.event-rows-in');
    const top = rows.offsetTop, head = top + part('.event-safe').offsetHeight, low = Math.max(head, Math.round(area * EVENT_LOW));
    return { head, low, high: Math.max(low, Math.min(Math.round(area * SHEET_HIGH), top + list.offsetHeight)) };
  }
  // 지금 자리대로 높이를 맞춘다. 머리만 남았을 때 지도 출처가 그 위에 설 자리(--event-head)도 같이 적는다
  function fit(moving = false):void {
    if (!open) return;
    const now = steps();
    panel.classList.toggle('resizing', moving);
    panel.classList.toggle('folded', place === 'head');
    panel.style.height = `${heightOf(place, now)}px`;
    part('.event-rows').inert = place === 'head';   // 가려진 목록에 글쇠 초점이 가지 않게
    panel.parentElement?.style.setProperty('--event-head', `${now.head}px`);
  }
  function rest(next:EventPlace):void { place = next; fit(true) }

  const grab = part('.sheet-grab');
  let drag:{ id:number; startY:number; from:number; at:number; moved:boolean; steps:FoldSteps; lastY:number; lastT:number; speed:number } | null = null;
  let skipClick = false;
  grab.addEventListener('pointerdown', event => {
    if (event.button) return;
    const now = steps(), from = heightOf(place, now);
    drag = { id: event.pointerId, startY: event.clientY, from, at: from, moved: false, steps: now, lastY: event.clientY, lastT: event.timeStamp, speed: 0 };
    skipClick = false;
    grab.setPointerCapture(event.pointerId);
  });
  grab.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(dy) <= MOVE_PX) return;
    drag.moved = true;
    if (event.timeStamp > drag.lastT) drag.speed = (event.clientY - drag.lastY) / (event.timeStamp - drag.lastT);
    drag.lastY = event.clientY; drag.lastT = event.timeStamp;
    drag.at = Math.min(drag.steps.high, Math.max(drag.steps.head, drag.from - dy));
    panel.classList.remove('resizing', 'folded');
    panel.style.height = `${drag.at}px`;
  });
  const drop = (event:PointerEvent, cancelled:boolean) => {
    if (!drag || event.pointerId !== drag.id) return;
    const done = drag;
    drag = null;
    if (!done.moved) return;   // 누름은 click 이 맡는다(글쇠 Enter · 스페이스도 같은 길)
    skipClick = true;
    if (cancelled) { fit(true); return }
    const quick = event.timeStamp - done.lastT > 80 ? 0 : Math.abs(done.speed);   // 멈췄다 놓으면 빠르게 끈 것이 아니다
    rest(placeOf(foldRest(done.from, done.at, done.steps, event.clientY - done.startY, quick), done.steps));
  };
  grab.addEventListener('pointerup', event => drop(event, false));
  grab.addEventListener('pointercancel', event => drop(event, true));
  grab.addEventListener('click', () => {
    if (skipClick) { skipClick = false; return }
    const now = steps();
    rest(placeOf(foldTap(heightOf(place, now), now), now));
  });
  // 본문(머리 · 목록)을 밀어도 손잡이처럼: 머리만 ~ 높은 높이 사이, 놓는 자리도 같은 규칙. 닫기는 없다
  let body:{ from:number; steps:FoldSteps } | null = null;
  bindBodyDrag({
    panel, scroller: () => part('.event-rows'),
    begin() {
      if (drag || !open) return null;
      const now = steps(), from = heightOf(place, now);
      body = { from, steps: now };
      panel.classList.remove('resizing');
      return { low: now.head, high: now.high, height: from, canPull: false };
    },
    apply(at) { panel.classList.remove('folded'); panel.style.height = `${at.height}px` },
    end(at, velocity) {
      const done = body!, dy = done.from - at.height;
      body = null;
      if (dy) rest(placeOf(foldRest(done.from, at.height, done.steps, dy, speedAlong(dy, velocity)), done.steps));
    },
  });
  // 화면 크기가 바뀌면 같은 자리로 다시 맞춘다
  addEventListener('resize', () => { if (!drag && !body) fit() });

  return {
    get open() { return open },
    get place() { return place },
    // 띄우기: at 을 주면 그 자리로(행사를 막 켰을 때 낮은 높이 0), 없으면 마지막 자리
    show(at?:EventPlace):void {
      if (at !== undefined) place = at;
      if (!open) { open = true; panel.hidden = false }
      fit();
      requestAnimationFrame(() => { if (open) panel.classList.add('open') });
    },
    hide():void { open = false; panel.classList.remove('open'); setTimeout(() => { if (!open) panel.hidden = true }, 340) },   // .32s 내려간 뒤
    // 지도 빈 곳을 눌렀다: 머리만 남긴다
    fold():void { if (open && place !== 'head') rest('head') },
    // 목록을 다시 그렸다(줄 수가 달라지면 높은 높이가 바뀐다)
    fit: () => { if (!drag && !body) fit() },
  };
}
export type EventSheet = ReturnType<typeof createEventSheet>;
