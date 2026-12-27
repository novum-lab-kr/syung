// 시트 본문 끌기(2026-12-17 사용자 — 나루 앱 지도 시트처럼): 본문을 위로 밀면 시트가 먼저 커지고 다 커지면 손을 떼지 않아도 이어서 목록이 스크롤,
// 아래로 당기면 목록이 맨 위까지 온 뒤 이어서 시트가 작아진다. 놓았을 때 판정은 부르는 시트가 손잡이와 같은 규칙(web/ui/sheet_grab.mts)으로 한다.
// 끌기(Pan)와 네이티브 스크롤을 같이 인식시키고, 시트 차례일 때는 목록을 제자리에 붙잡는다 — 둘 다 UI 스레드에서 해야 손가락을 놓치지 않는다.
import { useEffect } from 'react';
import { GestureStateManager, useNativeGesture, usePanGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import { measure, scrollTo, useAnimatedRef, useAnimatedScrollHandler, useSharedValue, type SharedValue } from 'react-native-reanimated';
import type Animated from 'react-native-reanimated';
import type { FlatList } from 'react-native';
import { scheduleOnRN } from 'react-native-worklets';
import { bodyMove, holdsList } from './bodyMove';

const TURN_PX = 8;   // 이만큼 먼저 움직인 쪽으로 정한다: 세로면 시트 끌기 · 가로면 놓아준다(가로로 미는 줄 · 줄 누르기가 살게)

export interface BodyDrop { from: number; height: number; pull: number; velocity: number; moved: boolean }   // velocity = 아래 + px/ms · moved = 시트 높이를 움직였다(목록만 스크롤했으면 false)
interface Options {
  enabled: boolean;                          // 키보드가 떠 있을 때처럼 스크롤만 해야 하면 false
  low: number; high: number;                 // 끌어서 오갈 수 있는 두 높이(px) — 늘릴 것이 없으면 같은 값
  height: () => number;                      // 지금 보이는 높이(worklet)
  resize: (px: number) => void;              // 그 높이로 그린다(worklet)
  pulled?: SharedValue<number>;              // 낮은 높이에서 밀려 내려간 만큼 — 닫을 수 있는 시트만
  onDrop: (drop: BodyDrop) => void;          // 놓았다(JS)
}

export function useBodyDrag<List extends Animated.ScrollView | FlatList = Animated.ScrollView>({ enabled, low, high, height, resize, pulled, onDrop }: Options) {
  const list = useAnimatedRef<List>();
  const scrollY = useSharedValue(0);
  const range = useSharedValue({ low, high });
  useEffect(() => { range.set({ low, high }); }, [high, low, range]);
  const touching = useSharedValue(false);    // 손가락이 본문에 닿아 있다
  const dragging = useSharedValue(false);    // 세로 끌기로 정해졌다
  const keeping = useSharedValue(false);     // 시트 차례에 놓았다 — 뒤따르는 목록 관성도 막는다
  const coasting = useSharedValue(false);
  const moved = useSharedValue(false);
  const from = useSharedValue(0);
  const lastY = useSharedValue(0);
  const canPull = useSharedValue(false);
  const innerList = useAnimatedRef<Animated.ScrollView>();   // 본문 안에서 따로 미는 목록(장소 고르기)
  const innerFull = useSharedValue(false);                   // 그 목록이 넘친다

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      const y = event.contentOffset.y, before = scrollY.get();
      const held = (touching.get() && holdsList({ pull: pulled?.get() ?? 0, height: height() }, range.get().high)) || (keeping.get() && coasting.get());
      if (held && y > before) { scrollTo(list, 0, before, false); return; }
      scrollY.set(y);
    },
    onMomentumBegin: () => { coasting.set(true); },
    onMomentumEnd: () => { coasting.set(false); keeping.set(false); },
  });

  const pan = usePanGesture({
    enabled,
    activeOffsetY: [-TURN_PX, TURN_PX],
    failOffsetX: [-TURN_PX, TURN_PX],
    // 넘치는 안쪽 목록 위에서 시작한 손가락은 그 목록 것(웹 sheet_grab.mts ownsTouch). 끌기가 정해진 뒤에 무시하면 목록 스크롤이 이미 끊겨 있어 닿을 때 실패시킨다
    onTouchesDown: (event) => {
      if (dragging.get() || !innerFull.get()) return;
      const box = measure(innerList), finger = event.changedTouches[0];
      if (!box || !finger) return;
      const inX = finger.absoluteX >= box.pageX && finger.absoluteX <= box.pageX + box.width;
      const inY = finger.absoluteY >= box.pageY && finger.absoluteY <= box.pageY + box.height;
      if (inX && inY) GestureStateManager.fail(event.handlerTag);
    },
    onBegin: () => { touching.set(true); keeping.set(false); coasting.set(false); },
    onActivate: (event) => {
      const at = height();
      from.set(at); lastY.set(event.translationY);   // 여기서부터 센다(문턱만큼 튀지 않게)
      canPull.set(pulled !== undefined && at <= range.get().low + 1);
      moved.set(false); dragging.set(true);
    },
    onUpdate: (event) => {
      if (!dragging.get()) return;
      const dy = event.translationY - lastY.get();
      lastY.set(event.translationY);
      const before = { pull: pulled?.get() ?? 0, height: height() };
      const next = bodyMove(before, dy, scrollY.get(), { ...range.get(), canPull: canPull.get() });
      if (next.height !== before.height) { moved.set(true); resize(next.height); }
      if (pulled && next.pull !== before.pull) pulled.set(next.pull);
    },
    onDeactivate: (event) => {
      const pull = pulled?.get() ?? 0, at = height();
      dragging.set(false);
      keeping.set(holdsList({ pull, height: at }, range.get().high));
      scheduleOnRN(onDrop, { from: from.get(), height: at, pull, velocity: event.canceled ? 0 : event.velocityY / 1000, moved: moved.get() });
    },
    onFinalize: () => { touching.set(false); },
  });
  // 기본값이면 안드로이드에서 손가락이 목록 밖(머리 · 지도 위)으로 나가는 순간 스크롤이 취소돼 미끄러지지 않고 뚝 멈춘다
  const native = useNativeGesture({ shouldCancelWhenOutside: false });
  const gesture = useSimultaneousGestures(pan, native);
  return { gesture, list, onScroll, scrollY, innerList, innerFull };
}
