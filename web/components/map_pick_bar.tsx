// 「지도에서 고르기」 아래 확인 막대: 안내 한 줄 · 취소 · 「이 자리로」(가운데 슝 마커는 지도 캔버스가 그린다 — 본체 centerPin). 상태는 ui/map_press.mts createMapPick
import { render } from 'preact';
import { tr } from '../i18n/index.mts';
import type { MapPickView } from '../ui/map_press.mts';

export function drawPickBar(box:HTMLElement, view:MapPickView | null):void {
  box.hidden = !view;
  render(view ? <div class="pick-card">
    <p class="pick-hint">{tr('지도를 움직여 핀을 맞춰 주세요')}</p>
    <div class="pick-ends" role="group" aria-busy={view.waiting}>
      <button type="button" disabled={view.waiting} onClick={view.cancel}>{tr('취소')}</button>
      <button type="button" class="to" disabled={view.waiting} onClick={view.ok}>{tr('이 자리로')}</button>
    </div>
  </div> : null, box);
}
