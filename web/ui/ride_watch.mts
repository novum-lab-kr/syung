// 위치 공유 받는 화면(링크 /s/<번호> → share.html → 지도 /#share=<번호>).
// 지도는 보여 주지 않는다(2026-12-04 23:55 사용자) — 타고 가기 정보 화면(풍경 + 역 목록 + 새싹이 말풍선 · components/ride_card drawRideCard)만 보기 전용으로 그린다.
// 서버 답(GET /api/ride/share/<번호> · 20초마다)을 lib/ride-share shareCard 로 카드(RideCardView)로 바꾼다. 좌표는 서버가 주지 않는다(D1).
// 본체(maplibre_runtime)가 주소에 #share= 가 있을 때만 지연 로드한다(첫 화면 코드가 아니다) · 지도 load 를 기다리지 않는다
import { serverUrl } from '../lib/server_url.mts';
import { characterOf, type RideCardView } from '../lib/ride-along.mts';
import { readShareReply, shareCard, shareDevice, shareEndedView, shareSettled, shareStoreLinks, SHARE_POLL_MS, type ShareReply } from '../lib/ride-share.mts';

// 카드 단추(components/ride_card RideCardActions 의 쓰는 칸 — 끝내기 · 바꾸기 · 따라가기는 보기 전용이라 할 일이 없다)
export interface RideWatchActions { close():void; detour():void; follow():void }
export interface RideWatchDeps {
  id:string;
  drawRideCard:(host:HTMLElement, view:RideCardView | null, actions:RideWatchActions) => void;
  look:() => string | null | undefined; lineColor:(line:string) => string | undefined;
  // 정보 화면이 지도를 덮었다(본체가 그동안 지도 다시 그리기를 멈춘다 — 타고 가기와 같다). 받는 화면은 늘 덮는다
  infoScreen:(on:boolean) => void;
}

export function createRideWatch({ id, drawRideCard, look, lineColor, infoScreen }:RideWatchDeps):void {
  const host = document.createElement('div');
  host.className = 'rg-host';
  document.body.append(host);
  let reply:ShareReply | null = null, failed = false, painted = '';
  let pollTimer:ReturnType<typeof setTimeout> | 0 = 0, asking = false;
  const actions:RideWatchActions = { close: () => {}, detour: () => {}, follow: () => {} };
  const stores = shareStoreLinks(shareDevice(navigator.userAgent, navigator.maxTouchPoints));   // 끝난 화면의 「슝 앱 받기」(주소가 빈 쪽은 없음)

  // 끝남이면 타고 가기 틀을 지우고 끝난 화면 하나만(components/share_ended — 그때만 지연 로드 · 끝남은 다시 안 바뀐다)
  function drawEnded(image:string, flip:boolean) {
    drawRideCard(host, null, actions);
    const view = shareEndedView({ image, flip, stores });
    void import('../components/share_ended.tsx').then(module => module.drawShareEnded(host, view))
      .catch(error => console.warn('끝난 화면을 띄우지 못했어요', error));
  }

  function draw() {
    const character = characterOf(look());
    if (reply?.status === 'ended') {
      if (painted !== 'ended') { painted = 'ended'; drawEnded(character.file, character.flip); }
      return;
    }
    const next = shareCard(reply, { image: character.file, flip: character.flip, colorOf: lineColor }, failed);
    const text = JSON.stringify(next);
    if (text === painted) return;
    painted = text;
    drawRideCard(host, next, actions);
  }

  // ---- 서버 답 받기: 20초마다 · 화면이 숨은 동안은 쉬고 돌아오면 바로 · 도착 · 끝이면 그만
  async function poll() {
    pollTimer = 0;
    if (asking || document.hidden) return;
    asking = true;
    try {
      const response = await fetch(serverUrl(`./api/ride/share/${encodeURIComponent(id)}`), { cache: 'no-store' });
      const answer = response.ok ? readShareReply(await response.json()) : null;
      failed = !answer;
      if (answer) reply = answer;
    } catch {
      failed = true;   // 받기 실패(망 · 429 · 503) — 지난 답을 두고 「잠시 위치를 못 받았어요」 한 줄 · 다음 차례에 다시
    } finally {
      asking = false;
    }
    draw();
    if (reply && shareSettled(reply)) return;
    pollTimer = setTimeout(() => void poll(), SHARE_POLL_MS);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || asking || (reply && shareSettled(reply))) return;
    if (pollTimer) clearTimeout(pollTimer);
    void poll();
  });
  infoScreen(true);
  document.body.classList.add('riding-along');
  draw();
  void poll();
}
