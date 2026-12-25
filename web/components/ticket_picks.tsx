// 장소 검색(「어디로 갈까요?」) 입력칸의 펼침 목록(콤보박스): 저장한 승차권 이름, 그 아래 전에 고른 장소(이력). 검색 결과 목록은 원래 자리에 따로 있다.
// 글자가 없고 입력칸에 포커스가 있을 때만 열린다. 차례(오늘 · 가까운 시각 먼저)는 부르는 쪽이 정하고, 화면에는 아이콘과 이름만 둔다
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { tr } from '../i18n/index.mts';
import type { SavedTicket } from '../lib/journey-ui.mts';
import { spotLabel, spotWords } from '../lib/place-name.mts';
import type { PlaceHit } from '../lib/place-search.mts';
import { PAST_CLOCK, TICKET_PAIR } from './icons.tsx';
import { KoName, PlaceSearchField } from './place_search.tsx';

const LIST_ID = 'placeSaved', EDGE = 10, LEAST = 92;   // 시트 아래 끝과의 틈 · 자리가 아무리 좁아도 두 줄

export interface SearchComboProps {
  tickets:readonly SavedTicket[]; history:readonly PlaceHit[]; value:string;
  onInput:(text:string)=>void; onClear:()=>void; onEnter:()=>void; onTicket:(index:number)=>void; onPlace:(hit:PlaceHit)=>void;
}
export function SearchCombo({ tickets, history, value, onInput, onClear, onEnter, onTicket, onPlace }:SearchComboProps) {
  const [wanted, setWanted] = useState(false), [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null), list = useRef<HTMLUListElement>(null);
  const count = tickets.length + history.length, ready = count > 0 && !value.trim();
  const open = ready && wanted;
  const show = (on:boolean) => { setWanted(on); setActive(-1); };

  // 바깥을 누르면 닫는다(지도 · 시트 빈 곳은 눌러도 포커스가 남을 수 있다). 누른 것은 그대로 눌린다
  useEffect(() => {
    if (!open) return;
    const outside = (event:PointerEvent) => { if (!box.current?.contains(event.target as Node)) show(false); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);
  // 높이: 입력칸 아래부터 시트 아래 끝까지. 키보드가 오르내리면 시트 크기가 바뀌니 그때마다 다시 잰다
  useLayoutEffect(() => {
    const menu = list.current, sheet = menu?.closest<HTMLElement>('.sheet');
    if (!menu || !sheet) return;
    const fit = () => { menu.style.maxHeight = `${Math.max(LEAST, Math.floor(sheet.getBoundingClientRect().bottom - menu.getBoundingClientRect().top - EDGE))}px`; };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(sheet);
    return () => watch.disconnect();
  }, [open]);
  useEffect(() => { if (active >= 0) list.current?.children[active]?.scrollIntoView({block: 'nearest'}); }, [active]);

  function pick(index:number) {
    show(false);
    (document.activeElement as HTMLElement | null)?.blur?.();   // 고르는 일은 끝났다: 키보드도 내린다
    const place = history[index - tickets.length];
    if (place) onPlace(place); else onTicket(index);
  }
  function onKey(event:KeyboardEvent) {
    if (event.isComposing || !ready) return false;
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step) {
      event.preventDefault();
      if (!open) setWanted(true);
      setActive(at => at < 0 ? (step > 0 ? 0 : count - 1) : (at + step + count) % count);
      return true;
    }
    if (!open) return false;
    if (event.key === 'Escape') { event.stopPropagation(); show(false); return true; }   // 시트는 닫지 않는다(한 번 더 누르면 닫힌다)
    if (event.key === 'Enter' && active >= 0) { event.preventDefault(); pick(active); return true; }
    return false;
  }
  const row = (index:number, label:string) => ({
    id: `${LIST_ID}${index}`, role: 'option' as const, 'aria-selected': index === active, 'aria-label': label,
    onClick: () => pick(index),
  });
  return <div class="psc" ref={box}
    onFocusIn={() => show(true)}
    onFocusOut={() => { if (document.activeElement?.id !== 'placeInput') show(false); }}   // 다른 창으로 간 것(activeElement 그대로)은 닫지 않는다
    onClick={event => { if ((event.target as HTMLElement).id === 'placeInput' && !open) show(true); }}>
    <PlaceSearchField value={value} onInput={text => { show(true); onInput(text); }} onClear={onClear} onEnter={onEnter} onKey={onKey}
      combo={count ? { role: 'combobox', 'aria-expanded': open, 'aria-controls': LIST_ID, 'aria-autocomplete': 'none', ...(active >= 0 ? {'aria-activedescendant': `${LIST_ID}${active}`} : {}) } : {}} />
    {/* 줄을 누르는 순간 입력칸 포커스가 먼저 빠져 목록이 사라지지 않게 mousedown 을 막는다 */}
    {open && <ul class="psc-list" id={LIST_ID} ref={list} role="listbox" aria-label={tr('승차권과 지난 장소')} onMouseDown={event => event.preventDefault()}>
      {tickets.map((ticket, index) => <li {...row(index, `${ticket.name}, ${spotLabel(ticket.from.name, ticket.from)} → ${spotLabel(ticket.to.name, ticket.to)}`)}>{TICKET_PAIR}<span>{ticket.name}</span></li>)}
      {history.map((hit, at) => { const { main, ko } = spotWords(hit.name, hit, !!hit.lines); return <li {...row(tickets.length + at, `${tr('지난 장소')}, ${main}`)}>{PAST_CLOCK}<span>{main}<KoName ko={ko} /></span></li>; })}
    </ul>}
  </div>;
}

// 저장한 경로를 지금 못 찾을 때 경로 목록 위에 한 줄(까닭은 서버 답만으로 알 수 없어 적지 않는다)
export const SavedRouteGone = () => <p class="tkp-gone" role="status">{tr('지금은 저장한 경로를 찾지 못했어요')}</p>;
