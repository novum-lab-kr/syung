import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// 첫 화면에 바로 보이는 칸은 index.html 정적 HTML 이고, 스토리는 같은 모양의 컴포넌트를 쓴다.
// .tsx 는 Node 가 못 읽으니 글자로 비교한다: 한쪽만 고치면 여기서 걸린다.
const read=file=>readFileSync(new URL(`../web/${file}`,import.meta.url),'utf8');
const html=read('index.html');
// 컴포넌트의 번역 감싸기(tr — web/i18n)를 벗겨 원문으로: aria-label={tr('…')} → aria-label="…" · {tr('…')} → …
const plain=src=>src.replace(/=\{tr\('([^'\\]*)'\)\}/g,'="$1"').replace(/\{tr\('([^'\\]*)'\)\}/g,'$1');
const element=(from,to)=>{const start=html.indexOf(from);assert.ok(start>=0,`index.html 에 ${from} 없음`);return html.slice(start,html.indexOf(to,start)+to.length)};

test('길찾기 단추는 index.html 과 컴포넌트가 같다',()=>{
  assert.ok(plain(read('components/route_button.tsx')).includes(element('<button id="routeButton"','</button>')));
});
test('메뉴 단추는 index.html 과 컴포넌트가 같다',()=>{
  const bar=plain(read('components/top_bar.tsx'));
  assert.ok(bar.includes(element('<button id="settingsButton"','</button>')));
  // 머리줄의 줌 표시 · 새로고침 단추는 뺐다(2026-11-26)
  for(const id of ['zoomBadge','refreshButton'])assert.ok(!html.includes(`id="${id}"`)&&!bar.includes(`id="${id}"`),id);
});
test('위쪽 역 검색창은 없고 입구는 「어디로 갈까요?」 하나다',()=>{
  const html=read('index.html');
  assert.ok(!html.includes('map-search')&&!html.includes('id="search"'));
  assert.ok(html.includes('id="routeButton"'));
  assert.ok(read('components/place_search.tsx').includes("'장소 검색'"));
});
test('장소 검색 패널 높이는 글자가 있든 없든 같다',()=>{
  const css=read('syung.css');
  assert.ok(css.includes('.sheet:has(.ps){height:min(45dvh,calc(100% - var(--kb,0px) - 8px))}'));
  assert.ok(css.includes('.sheet.tall:not(.kb):has(.ps){height:var(--tall-h,80%)}'));   // 손잡이로 늘리면 내용 높이(최대 80%)를 붙잡아 둔다(두 단계 — 손으로 끈 높이에 머물지 않는다)
  assert.ok(!css.includes('.ps.typing')&&!read('components/place_search.tsx').includes('typing'));
});
