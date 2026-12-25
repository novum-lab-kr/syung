// 위치 공유 받는 화면(링크 /share/<번호> · 옛 /s/<번호> → share.html 전용 페이지 share_page 가 부른다).
// 지도는 보여 주지 않는다(2026-12-04 23:55 사용자 · 지도 앱과 떼어 냄 2026-12-08 d1) — 타고 가기 정보 화면(풍경 + 역 목록 + 새싹이 말풍선 · components/ride_card drawRideCard)만 보기 전용으로 그린다.
// 서버 답(GET /api/ride/share/<번호> · 20초마다)을 lib/ride-share shareCard 로 카드(RideCardView)로 바꾼다. 좌표는 서버가 주지 않는다(D1).
import { publicWordsReady, withLang } from '../i18n/index.mts';
import { loadPlaceNames } from '../lib/place-book.mts';
import { serverUrl } from '../lib/server_url.mts';
import { characterOf, type RideCardView } from '../lib/ride-along.mts';
import { readShareReply, shareCard, shareDevice, shareEndedView, shareNames, shareSettled, shareStoreLinks, SHARE_POLL_MS, type ShareReply } from '../lib/ride-share.mts';

// 카드 단추(components/ride_card RideCardActions 의 쓰는 칸 — 끝내기 · 바꾸기 · 따라가기는 보기 전용이라 할 일이 없다)
export interface RideWatchActions { close():void; detour():void; follow():void }
export interface RideWatchDeps {
  // id: 공유 번호 · null = 주소 모양이 틀림(잘린 링크) — 서버에 묻지 않고 끝난 화면(2026-12-08 사용자 d2 A — 서버도 없는 번호를 「끝남」으로 답한다)
  id:string | null;
  drawRideCard:(host:HTMLElement, view:RideCardView | null, actions:RideWatchActions) => void;
  look:() => string | null | undefined; lineColor:(line:string) => string | undefined;
}

export function createRideWatch({ id, drawRideCard, look, lineColor }:RideWatchDeps):void {
  const host = document.createElement('div');
  host.className = 'rg-host';
  document.body.append(host);
  let reply:ShareReply | null = id ? null : { ok: true, status: 'ended' }, failed = false, painted = '';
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
    // 역 · 노선 이름은 그릴 때마다 화면 언어로(이름 JSON 이 늦게 오면 아래 publicWordsReady 뒤 다시 그린다)
    const next = shareCard(reply && shareNames(reply), { image: character.file, flip: character.flip, colorOf: lineColor }, failed);
    const text = JSON.stringify(next);
    if (text === painted) return;
    painted = text;
    drawRideCard(host, next, actions);
  }

  // ---- 서버 답 받기: 20초마다 · 화면이 숨은 동안은 쉬고 돌아오면 바로 · 도착 · 끝이면 그만
  async function poll() {
    pollTimer = 0;
    if (!id || asking || document.hidden) return;
    asking = true;
    try {
      const response = await fetch(serverUrl(`./api/ride/share/${encodeURIComponent(id)}`), withLang({ cache: 'no-store' }));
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
  document.body.classList.add('riding-along');
  draw();
  // 한국어가 아니면 첫 스크립트가 받기 시작한 역 · 노선 이름(i18n/names · live)을 기다렸다 다시 그린다(같은 글이면 draw 가 건너뛴다)
  void publicWordsReady().then(draw);
  void loadPlaceNames().then(draw);   // 행사 · 명소의 번역된 이름
  if (!reply || !shareSettled(reply)) void poll();
}
