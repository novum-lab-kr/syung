// 지도 상단 한 줄(2026-12-17 사용자 결정): 맨 앞 「행사」 「즐길 곳」 · 이어 가게 종류 열넷 — 그림 + 이름만(개수 없음). 폭보다 길면 옆으로 민다.
// 한 번에 하나만 켜진다(본체 setEvents · setFunPlaces · setShopKind 가 지킨다). 즐길 곳은 줌 15 부터 보여서 그보다 멀면(far) 줄 아래에 확대 단추를 둔다(목록을 못 받았으면 그 자리에 다시 받는 단추). 아무것도 안 고르면 가게는 전부 보인다 · 고른 칸을 다시 누르면 풀린다.
// 앱은 같은 줄을 네이티브로 그린다(app components/TopBar.tsx) — 앱 지도 모드에서는 본체가 이 줄을 그리지 않는다
import { useLayoutEffect, useRef } from 'preact/hooks';
import { tr } from '../i18n/index.mts';
import { SHOP_COLOR, SHOP_KINDS, type ShopKind } from '../map/shop_kinds.mts';
import { funPlaceLook } from '../map/fun_places.mts';
import { FunPlaceGlyph } from './fun_place_modal.tsx';
import { EventPicture } from './event_list.tsx';
import { Segmented } from './segmented.tsx';
import { ShopGlyph } from './shop_glyph.tsx';

const EVENT_COLOR = '#e8467c';   // 「행사」 칸 — 지도 행사 핀의 분홍(map/events.mts 공연 · 기본 점 색)
export interface KindBarProps { events:boolean; funPlaces:boolean; far:boolean; failed:boolean; onRetry:()=>void; onFunPlaces:()=>void; onNear:()=>void; kind:ShopKind | null; onEvents:()=>void; onKind:(kind:ShopKind)=>void }

export function KindBar({ events, funPlaces, far, failed, onRetry, kind, onEvents, onFunPlaces, onNear, onKind }:KindBarProps) {
  const box = useRef<HTMLDivElement>(null);
  const layer = funPlaces ? 'funPlaces' : kind, pressed = events ? 'events' : layer;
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
    { id: 'events' as const, name: <><i class="event-kind-mark" style={{ background: EVENT_COLOR }} aria-hidden="true"><EventPicture kind="all" /></i>{tr('행사')}</>, pressed: events },
    { id: 'funPlaces' as const, name: <><i class="event-kind-mark" style={{ background: funPlaceLook('landmark').color }} aria-hidden="true"><FunPlaceGlyph kind="landmark" /></i>{tr('즐길 곳')}</>, pressed: funPlaces },
    ...SHOP_KINDS.map(({ id, name }) => ({ id, name: <><i class="event-kind-mark shop-kind-mark" style={{ background: SHOP_COLOR[id] }} aria-hidden="true"><svg viewBox="-8 -8 16 16"><ShopGlyph kind={id} ink="#fff" /></svg></i>{name}</>, pressed: !events && !funPlaces && id === kind })),
  ];
  return <><div class="event-kinds-wrap" ref={box}>
    <Segmented<'events' | 'funPlaces' | ShopKind> label={tr('가게 종류')} class="jkinds event-kinds" attr="kind" items={items} onPick={id => { if (id === 'events') onEvents(); else if (id === 'funPlaces') onFunPlaces(); else onKind(id); }} />
  </div>
  <div role="status">{failed && <button type="button" class="fun-near fun-failed" onClick={onRetry}>{tr('즐길 곳을 불러오지 못했어요. 잠시 후 다시 눌러 주세요.')}</button>}</div>
  {far && !failed && <button type="button" class="fun-near" onClick={onNear}>{tr('확대해서 즐길 곳 보기')}</button>}</>;
}
