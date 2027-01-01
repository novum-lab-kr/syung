// 웹뷰가 죽어 지도가 처음부터 다시 뜨면 보던 자리 · 모드로 되돌린다(다리 viewChanged → restoreView).
// 자리는 이 메모리에만 있다 — 파일 · 저장소 · 로그 · 서버로 보내지 않고, 앱을 새로 켜면 비어 있다.
import type { AppCommand, MapCamera } from './bridge';
import { isHiddenMode } from './hiddenModes';

// 되살린 지 이 안에 또 죽으면 그 자리 · 모드가 다시 죽게 하는 것으로 보고 처음 화면으로 둔다(죽고 되살리기가 되풀이되지 않게).
// 지도와 도시 건물이 다 뜨는 데 걸리는 시간(6~12초)보다 넉넉히 길게 — 다 뜨며 메모리가 차서 죽는 것까지 「직후」로 친다
export const SOON_MS = 60_000;
// 웹은 멈춘 자리를 2초(웹 app_bridge VIEW_GAP_MS)까지 늦게 보낸다 — 철회 앞의 자리가 철회 뒤에 와도 받지 않는다
export const LATE_VIEW_MS = 3_000;

export function createMapSpot(now: () => number = Date.now) {
  let view: MapCamera | null = null;
  let mode = 'basic';
  let died = false;   // 웹뷰가 죽어 다시 뜨는 중 — 다음 ready 때 되살린다
  let restoredAt = -Infinity;
  let deafUntil = -Infinity;
  return {
    moved(next: MapCamera) { if (now() >= deafUntil) view = next; },
    // developer: 개발자 회원인가(모르면 null). 모르는 동안 웹은 숨긴 모드 대신 기본 지도를 열고 basic 을 알린다 — 그것으로 들고 있던 숨긴 모드를 덮지 않는다
    modeChanged(next: string, developer: boolean | null) { if (!(developer === null && next === 'basic' && isHiddenMode(mode))) mode = next; },
    // 웹뷰 프로세스가 죽었다. 되살린 직후면 그 자리를 버린다(뜨는 도중에 또 죽어도 되살아나지 않게)
    died() { died = now() - restoredAt >= SOON_MS; if (!died) view = null; },
    // 죽은 것이 아닌 다시 열기(불러오기 실패 · [다시 열기] · 가짜 GPS) — 처음 화면으로 둔다
    reopened() { died = false; },
    // 지도가 떴다: 들고 있던 것을 먼저 빼고(새 지도의 첫 자리 · 모드가 덮기 전에) 되살릴 것이 있으면 보낼 글을 준다
    // 숨긴 모드는 개발자가 아니면 기본 지도로. 아직 모르면 그대로 보낸다 — 웹이 기억했다가 개발자로 알려지면 켠다
    ready(nextMode: string, developer: boolean | null): AppCommand | null {
      const wanted = developer === false && isHiddenMode(mode) ? 'basic' : mode;
      const back: AppCommand | null = died && view ? { ...view, type: 'restoreView', mode: wanted } : null;
      view = null; died = false;
      if (!(back && developer === null && isHiddenMode(mode))) mode = nextMode;
      if (back) restoredAt = now();
      return back;
    },
    // 위치 동의 철회: 내 위치를 보던 자리일 수 있다
    forget() { view = null; deafUntil = now() + LATE_VIEW_MS; },
  };
}
