// 레트로 장소 이름(학교 · 병원 · 공원 같은 큰 곳): 이름마다 도트 그림을 한 번 만들어 두고 도트 그대로 키워 붙인다.
// 레트로에서 이 이름은 지도 층이 아니라 지붕 이름표 캔버스(web/city/roof_labels.mts)가 그린다 — 자리 · 가림 · 겹침은 그쪽 셈 그대로 쓰고 글자 그림만 바꾼다.
// 자리: retro/index.mts 가 등록하면 roof_labels 가 도트 화면(.pixel-art)에서만 부른다(lib/station_signs.mts placeLookFor).
import { registerPlaceLook } from '../../lib/station_signs.mts';
import type { PlaceLook } from '../../lib/station_signs.mts';
import { canvas2d, pixelText, pixelTextWidth } from './signs.mts';

const EM = 12, WEIGHT = 500, STENCIL = '#EAD4AA', LINE = EM + 1;   // 글자 높이 · 굵기 · 줄 간격(칸). 11 px 이름표에 화소 배율 2 면 한 칸 = 화소 2개
const TEXT_TOP = 4, TEXT_ROWS = EM + 3;   // pixelText 그림에서 글자가 놓인 줄(기준선 EM + 4 — 글자 꼬리까지)
const CACHE_MAX = 200, ICON = 16;   // ICON: 종류 아이콘 한 변(칸 — 16 px 로 그리니 화소 배율 2 에서 글자와 같은 화소 2개짜리 칸)
const LOOKS = {
  light: { ink: '#3E2731', edge: '#FFF3D6' },
  dark: { ink: '#EAD4AA', edge: '#181425' },
};
export interface NameSprite { image:HTMLCanvasElement; width:number; height:number }   // 칸 수(둘레 테 한 칸 포함)

function makeName(lines:readonly string[], dark:boolean):NameSprite {
  const { ink, edge } = LOOKS[dark ? 'dark' : 'light'];
  const write = (color:string) => lines.map(line => pixelText(line, color, EM, WEIGHT, STENCIL));
  const inked = write(ink), edged = write(edge), width = Math.max(...inked.map(text => text.width)) + 2, height = (lines.length - 1) * LINE + TEXT_ROWS + 2;
  const { image, ctx } = canvas2d(width, height);
  const put = (texts:typeof inked, dx:number, dy:number) => texts.forEach((text, row) =>
    ctx.drawImage(text.image, 0, TEXT_TOP, text.width, TEXT_ROWS, Math.floor((width - text.width) / 2) + dx, 1 + row * LINE + dy, text.width, TEXT_ROWS));
  for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] as const) put(edged, dx, dy);   // 여덟 방향으로 한 칸 테
  put(inked, 0, 0);
  return { image, width, height };
}

// 아이콘 화소(RGBA)를 세 색으로: 가장 진한 화소들의 평균 = 원판 색, 그보다 흰색에 가까우면 흰색, 투명과 맞닿은 둘레는 먹선
export function iconDots(data:Uint8ClampedArray, side:number):void {
  const solid = (col:number, row:number) => col >= 0 && row >= 0 && col < side && row < side && data[(row * side + col) * 4 + 3]! >= 128;
  const whiteness = (at:number) => Math.min(data[at]!, data[at + 1]!, data[at + 2]!);   // 흰 그림은 셋 다 높고 색 원판은 하나가 낮다
  const inside:number[] = [], edge:number[] = [];
  for (let row = 0; row < side; row++) for (let col = 0; col < side; col++) {
    const at = (row * side + col) * 4;
    if (!solid(col, row)) { edge.push(-at - 1); continue }
    (solid(col - 1, row) && solid(col + 1, row) && solid(col, row - 1) && solid(col, row + 1) ? inside : edge).push(at);
  }
  if (!inside.length) return;
  const low = Math.min(...inside.map(whiteness)), cut = (low + 255) / 2, plate = inside.filter(at => whiteness(at) <= low + 12);
  const disc = [0, 1, 2].map(channel => plate.reduce((sum, at) => sum + data[at + channel]!, 0) / plate.length);
  const white = inside.filter(at => whiteness(at) > cut);
  for (const at of inside) data.set([...disc, 255], at);
  for (const at of white) data.set([255, 255, 255, 255], at);
  for (const at of edge) if (at < 0) data.set([0, 0, 0, 0], -at - 1); else data.set([0x3E, 0x27, 0x31, 255], at);
}

export function createPlaceNames() {
  const sprites = new Map<string, NameSprite>(), widths = new Map<string, number>(), probe = canvas2d(1, 1).ctx;
  const isDark = () => document.documentElement.dataset.theme === 'dark';
  const keyOf = (lines:readonly string[], dark:boolean) => `${dark}|${lines.join('\n')}`;
  const cellOf = (size:number, dpr:number) => Math.max(1, Math.round(size * dpr / EM));   // 도트 한 칸 = 기기 화소 정수 개(그래야 또렷하다)
  const drop = (key:string) => { const sprite = sprites.get(key); if (sprite) sprite.image.width = sprite.image.height = 0; sprites.delete(key); };   // 크기를 0 으로: 버린 캔버스의 메모리를 바로 놓게
  // 글 한 줄의 칸 수(pixelText 와 같은 셈)
  const widthOf = (text:string) => {
    let width = widths.get(text);
    if (width === undefined) {
      if (widths.size > 3000) widths.clear();
      width = pixelTextWidth(probe, text, EM, WEIGHT); widths.set(text, width);
    }
    return width;
  };
  const spriteOf = (lines:readonly string[]) => {
    const dark = isDark(), key = keyOf(lines, dark), found = sprites.get(key);
    if (found) { sprites.delete(key); sprites.set(key, found); return found; }   // 방금 쓴 것을 맨 뒤로 — 넘치면 오래 안 쓴 것부터 지운다
    const made = makeName(lines, dark); sprites.set(key, made);
    if (sprites.size > CACHE_MAX) drop(sprites.keys().next().value!);
    return made;
  };
  const look:Omit<PlaceLook, 'stats'> = {
    measure(text, size, maxEm, dpr, wrap) {
      const lines = wrap(text, maxEm * EM, widthOf);
      return { lines, width: (Math.max(...lines.map(widthOf)) + 2) * cellOf(size, dpr) / dpr };
    },
    lineHeight: (size, dpr) => LINE * cellOf(size, dpr) / dpr,
    draw(ctx, lines, x, top, size, dpr) {
      const { image, width, height } = spriteOf(lines), cell = cellOf(size, dpr);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false;   // 기기 화소로 그린다
      ctx.drawImage(image, Math.round(x * dpr - width * cell / 2), Math.round(top * dpr) - cell, width * cell, height * cell);
      ctx.restore();
    },
    // 16칸으로 줄이고 원판 색 · 흰색 · 먹선 셋으로만 자른다(줄이며 생긴 중간색이 남으면 흐리다). 부르는 쪽이 도트 그대로 키워 그린다
    icon(source) {
      const small = canvas2d(ICON, ICON);
      small.ctx.imageSmoothingQuality = 'high'; small.ctx.drawImage(source, 0, 0, ICON, ICON);
      const dots = small.ctx.getImageData(0, 0, ICON, ICON); iconDots(dots.data, ICON); small.ctx.putImageData(dots, 0, 0);
      return small.image;
    },
    keepOnly(shown) {
      const dark = isDark(), live = new Set([...shown].map(lines => keyOf(lines, dark)));
      for (const key of [...sprites.keys()]) if (!live.has(key)) drop(key);
    },
    clear() { for (const key of [...sprites.keys()]) drop(key); widths.clear(); },
  };
  // 그림 장 수와 바이트(화소마다 4바이트)
  const stats = () => { let bytes = 0; for (const { image } of sprites.values()) bytes += image.width * image.height * 4; return { count: sprites.size, bytes }; };
  return { ...look, stats };
}
// retro/index.mts 가 한 번 부른다. 만들기는 처음 쓸 때(Node 시험은 document 없이 이 파일을 읽는다)
export function usePlaceNames() {
  let made:ReturnType<typeof createPlaceNames> | null = null;
  const names = () => made ??= createPlaceNames();
  registerPlaceLook({
    measure: (...args) => names().measure(...args), lineHeight: (...args) => names().lineHeight(...args), draw: (...args) => names().draw(...args), icon: image => names().icon(image),
    keepOnly: shown => names().keepOnly(shown), clear: () => made?.clear(), stats: () => names().stats(),
  });
}
