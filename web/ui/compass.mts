// 폰 방향 센서(웹 전용 — 앱은 앱이 재어 다리 heading 으로 보낸다). 값 읽기 · 묶기는 lib/heading
import { createHeadingFeed, readOrientation, type Heading, type OrientationReading } from '../lib/heading.mts';

type AskOrientation = { requestPermission?:() => Promise<string> };
// wanted: 지금 방향이 필요한가(위치가 켜져 있고 · 화면이 보이고 · 탈것을 안 탔을 때만) — 아니면 센서를 끈다(배터리)
export function createCompass({ wanted, on }:{ wanted:() => boolean; on:(reading:Heading | null) => void }) {
  const feed = createHeadingFeed(on);
  // 안드로이드 크롬은 북쪽 기준 값을 따로 낸다 · iPhone 사파리는 deviceorientation 에 webkitCompassHeading
  const type = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  let listening = false;
  const hear = (event:Event) => {
    if (!wanted()) return sync();
    feed.push(readOrientation(event as unknown as OrientationReading, screen.orientation?.angle ?? 0));
  };
  function sync() {
    const want = wanted();
    if (want === listening) return;
    listening = want;
    if (want) window.addEventListener(type, hear);
    else { window.removeEventListener(type, hear); feed.clear(); }
  }
  // iPhone 사파리는 누른 순간에만 물을 수 있다 — 누름이 아니면 거절되고(창은 안 뜬다), 거절한 사람에게는 다시 안 뜬다
  function ask() {
    const orientation = (window as { DeviceOrientationEvent?:AskOrientation }).DeviceOrientationEvent;
    orientation?.requestPermission?.().then(answer => {
      if (answer !== 'granted' || !listening) return;
      window.removeEventListener(type, hear); window.addEventListener(type, hear);   // 허락 전에 건 듣기는 값이 안 온다
    }, () => {});
  }
  return { sync, ask };
}
