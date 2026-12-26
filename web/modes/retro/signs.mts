// 레트로 역 이름표: 크림색 게임 말풍선에 도트 글씨. 이름마다 작은 그림을 한 번만 만들어 두고 도트 그대로 키워 붙인다.
// 새 글꼴은 받지 않는다: 기기 글꼴을 16칸 높이로 찍어 문턱으로 자르면 도트 글씨가 된다.
// 자리와 크기는 기본 이름표(web/lib/station_signs.mts SIGN)의 상자에 맞춘다 — 누르기 · 캐릭터 비키기가 그 상자(signBounds)를 쓴다.
import { registerSignLook, stationLabelName, SIGN, SIGN_FONT } from '../../lib/station_signs.mts';
import type { DrawSignOptions, StationSign } from '../../lib/station_signs.mts';

const EM = 16, BOX_H = 23, PAD_X = 6, PIP = 7, PIP_STEP = 9, TAIL = 4;   // 칸 수(글자 높이 16칸 — 12 · 14칸은 받침 있는 글자의 획이 붙는다)
const INK_CUT = 150;   // 글자 가장자리 투명도가 이보다 진한 칸만 남긴다
const CACHE_MAX = 300;
type Look = { fill:string; edge:string; lip:string; ink:string };
const LOOKS:Record<'light' | 'dark', Look> = {
  light: { fill: '#FFF3D6', edge: '#3E2731', lip: '#E4A672', ink: '#3E2731' },
  dark: { fill: '#EAD4AA', edge: '#181425', lip: '#C28569', ink: '#3E2731' },
};
interface Sprite { image:HTMLCanvasElement; width:number; top:number }   // top: 상자 윗변이 그림 위에서 몇 칸 아래인지

export function canvas2d(width:number, height:number) {
  const image = document.createElement('canvas'); image.width = width; image.height = height;
  return { image, ctx: image.getContext('2d', { willReadFrequently: true })! };
}

// 글자마다 놓을 칸(정수)과 전체 칸 수
function spread(probe:CanvasRenderingContext2D, name:string, font:string) {
  probe.font = font; let width = 0;
  const letters = [...name].map(letter => { const at = width; width += Math.max(1, Math.round(probe.measureText(letter).width)); return { letter, at }; });
  return { letters, width };
}
export const pixelTextWidth = (probe:CanvasRenderingContext2D, name:string, em:number, weight:number) => spread(probe, name, `${weight} ${em}px ${SIGN_FONT}`).width;

// 글자를 도트로: 반투명 칸을 없애고, 글자가 있는 줄(top ~ bottom)만 돌려준다
export function pixelText(name:string, ink:string, em = EM, weight = 700, stencil = ink) {   // em · weight: 장소 이름(place_names.mts)은 더 작고 가늘게. stencil: 모양을 뜰 때 쓰는 색 — 글자색이 어두우면 브라우저가 가장자리를 옅게 그려 작은 글자의 획이 빠진다
  const font = `${weight} ${em}px ${SIGN_FONT}`, { letters, width } = spread(canvas2d(1, 1).ctx, name, font), height = em * 2;
  const { image, ctx } = canvas2d(Math.max(1, width), height);
  ctx.font = font; ctx.fillStyle = stencil; ctx.textBaseline = 'alphabetic'; for (const { letter, at } of letters) ctx.fillText(letter, at, em + 4);   // 글자마다 칸에 맞춰 찍어야 같은 획이 같은 굵기로 나온다
  const bits = ctx.getImageData(0, 0, image.width, height); let top = height, bottom = 0;
  for (let at = 3; at < bits.data.length; at += 4) {
    const on = bits.data[at]! > INK_CUT; bits.data[at] = on ? 255 : 0;
    if (on) { const row = Math.floor(at / 4 / image.width); top = Math.min(top, row); bottom = Math.max(bottom, row + 1); }
  }
  ctx.putImageData(bits, 0, 0);
  if (stencil !== ink) { ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = ink; ctx.fillRect(0, 0, image.width, height); }   // 뜬 모양에 제 색을 입힌다
  return { image, width: image.width, top: Math.min(top, bottom), height: Math.max(0, bottom - top) };
}

function makeSprite(dark:boolean, name:string, colors:readonly string[]):Sprite {
  const look = LOOKS[dark ? 'dark' : 'light'], text = pixelText(name, look.ink);
  const pips = colors.length ? colors.length * PIP_STEP - (PIP_STEP - PIP) : 0, top = PIP + 1;
  const boxW = Math.max(BOX_H, text.width + PAD_X * 2), width = Math.max(boxW, pips), left = Math.floor((width - boxW) / 2);
  const { image, ctx } = canvas2d(width, top + BOX_H + TAIL);
  const rect = (color:string, x:number, y:number, w:number, h:number) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
  // 상자: 모서리를 계단으로 깎은 테 → 속 → 아래쪽 두 칸은 한 단계 짙게
  rect(look.edge, left + 2, top, boxW - 4, BOX_H); rect(look.edge, left, top + 2, boxW, BOX_H - 4);
  rect(look.edge, left + 1, top + 1, boxW - 2, BOX_H - 2);
  rect(look.fill, left + 2, top + 2, boxW - 4, BOX_H - 4);
  // 꼬리: 상자 아래 가운데
  const mid = Math.floor(width / 2);
  for (let row = 0; row < TAIL; row++) { const half = TAIL - row; rect(look.edge, mid - half, top + BOX_H - 1 + row, half * 2, 1); if (half > 2) rect(look.fill, mid - half + 2, top + BOX_H - 2 + row, half * 2 - 4, 1); }
  rect(look.lip, left + 2, top + BOX_H - 4, boxW - 4, 2);
  colors.forEach((color, i) => {   // 노선색 보석: 상자 위에 한 줄
    const x = Math.floor((width - pips) / 2) + i * PIP_STEP;
    rect(look.edge, x + 1, 0, PIP - 2, PIP); rect(look.edge, x, 1, PIP, PIP - 2); rect(color, x + 1, 1, PIP - 2, PIP - 2); rect('#FFFFFF', x + 1, 1, 1, 1);
  });
  const textTop = top + 2 + Math.floor((BOX_H - 6 - text.height) / 2);
  if (text.height) ctx.drawImage(text.image, 0, text.top, text.width, text.height, left + Math.floor((boxW - text.width) / 2), textTop, text.width, text.height);
  return { image, width, top };
}

// retro/index.mts 가 한 번 부른다. 그리기는 레트로 화면(.pixel-art)에서만 — 다른 모드는 기본 이름표 그대로
export function useRetroSigns() {
  const sprites = new Map<string, Sprite>();
  const spriteOf = (sign:StationSign, dark:boolean) => {
    const name = stationLabelName(sign.rows.name), colors = sign.rows.dots.map(dot => dot.color), key = `${dark}|${name}|${colors.join()}`;
    let sprite = sprites.get(key);
    if (!sprite) { if (sprites.size >= CACHE_MAX) sprites.clear(); sprite = makeSprite(dark, name, colors); sprites.set(key, sprite); }
    return sprite;
  };
  registerSignLook((ctx:CanvasRenderingContext2D, signs:Iterable<StationSign>, { dpr = 1, dark = false, alpha = 1, now = 0, still = false }:DrawSignOptions) => {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false;   // 기기 화소로 그린다: 도트 한 칸 = 화소 정수 개
    for (const sign of signs) {
      const { x, y, scale, size, phase = 0 } = sign, sprite = spriteOf(sign, dark), cell = Math.max(1, Math.round(size * scale * dpr / EM + .25));
      const lift = still ? 0 : Math.round(Math.sin(now / SIGN.bobPeriod * Math.PI * 2 + phase) * SIGN.bob * scale * dpr / cell) * cell;   // 둥둥도 한 칸씩
      const px = Math.round(x * dpr), py = Math.round(y * dpr), left = px - Math.round(sprite.width / 2) * cell;
      const top = py - Math.round(SIGN.gap * scale * dpr) - lift - (BOX_H + sprite.top) * cell;
      ctx.globalAlpha = alpha * (dark ? .45 : .28); ctx.fillStyle = '#181425';
      ctx.fillRect(px - 7 * cell, py - cell, 14 * cell, 2 * cell); ctx.fillRect(px - 5 * cell, py - 2 * cell, 10 * cell, cell); ctx.fillRect(px - 5 * cell, py + cell, 10 * cell, cell);
      ctx.globalAlpha = alpha; ctx.drawImage(sprite.image, left, top, sprite.image.width * cell, sprite.image.height * cell);
    }
    ctx.restore();
  });
}
