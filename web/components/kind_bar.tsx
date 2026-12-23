// 지도 상단 한 줄(2026-12-17 사용자 결정): 맨 앞 「문화 · 명소」(행사 + 즐길 곳을 같이 켠다 · 2026-12-23) · 이어 가게 종류 열넷 — 그림 + 이름만(개수 없음). 폭보다 길면 옆으로 민다.
// 한 번에 하나만 켜진다(본체 setEvents · setShopKind 가 지킨다). 즐길 곳은 줌 15 부터 보여서 그보다 멀면(far) 줄 아래에 확대 단추를 둔다(목록을 못 받았으면 그 자리에 다시 받는 단추). 아무것도 안 고르면 가게는 전부 보인다 · 고른 칸을 다시 누르면 풀린다.
// 앱은 같은 줄을 네이티브로 그린다(app components/TopBar.tsx) — 앱 지도 모드에서는 본체가 이 줄을 그리지 않는다
import { useLayoutEffect, useRef } from 'preact/hooks';
import { tr } from '../i18n/index.mts';
import { SHOP_COLOR, SHOP_KINDS, type ShopKind } from '../map/shop_kinds.mts';
import { Segmented } from './segmented.tsx';
import { ShopGlyph } from './shop_glyph.tsx';

// 별이 든 포스터
const POSTER = <svg class="event-kind-poster" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><path d="M4 2.5h16v19H4z"/><path d="M12 7l1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" fill="currentColor" stroke="none"/></svg>;
export interface KindBarProps { events:boolean; far:boolean; failed:boolean; onRetry:()=>void; onNear:()=>void; kind:ShopKind | null; onEvents:()=>void; onKind:(kind:ShopKind)=>void }

export function KindBar({ events, far, failed, onRetry, kind, onEvents, onNear, onKind }:KindBarProps) {
  const box = useRef<HTMLDivElement>(null);
  const pressed = events ? 'events' : kind;
  useLayoutEffect(() => {
    const row = box.current?.querySelector<HTMLElement>('.event-kinds');
    if (!row || !box.current) return;
    const wrap = box.current;
    // 넘친 쪽 끝을 흐리게(data-more — 밀 수 있다는 표시)
    const edges = () => {
      const sides = [row.scrollLeft > 2 && 'left', row.scrollLeft + row.clientWidth < row.scrollWidth - 2 && 'right'].filter(Boolean);
      wrap.dataset['more'] = sides.length === 2 ? 'both' : String(sides[0] || '');
    };
    // 고른 칸을 보이게(문서 · 지도는 안 움직이게 줄 안에서만)
    const chip = row.querySelector<HTMLElement>('button[aria-pressed=true]');
    if (chip) {
      const start = chip.offsetLeft - 32, end = chip.offsetLeft + chip.offsetWidth + 32;   // 끝 흐림(28px) 밖으로
      if (start < row.scrollLeft) row.scrollLeft = start;
      else if (end > row.scrollLeft + row.clientWidth) row.scrollLeft = end - row.clientWidth;
    }
    edges();
    row.addEventListener('scroll', edges, { passive: true });
    addEventListener('resize', edges);
    return () => { row.removeEventListener('scroll', edges); removeEventListener('resize', edges); };
  }, [pressed]);
  const items = [
    { id: 'events' as const, name: <>{POSTER}{tr('문화 · 명소')}</>, pressed: events },
    ...SHOP_KINDS.map(({ id, name }) => ({ id, name: <><i class="event-kind-mark shop-kind-mark" style={{ background: SHOP_COLOR[id] }} aria-hidden="true"><svg viewBox="-8 -8 16 16"><ShopGlyph kind={id} ink="#fff" /></svg></i>{name}</>, pressed: !events && id === kind })),
  ];
  return <><div class="event-kinds-wrap" ref={box}>
    <Segmented<'events' | ShopKind> label={tr('가게 종류')} class="jkinds event-kinds" attr="kind" items={items} onPick={id => { if (id === 'events') onEvents(); else onKind(id); }} />
  </div>
  <div role="status">{failed && <button type="button" class="fun-near fun-failed" onClick={onRetry}>{tr('명소를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.')}</button>}</div>
  {far && !failed && <button type="button" class="fun-near" onClick={onNear}>{tr('확대해서 명소 보기')}</button>}</>;
}
