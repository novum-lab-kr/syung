// 수채화 모드의 글씨 · 이름표 · 아이콘 · 노선 줄: 손글씨 글꼴(Gaegu Bold — SIL OFL 1.1, 옆의 OFL.txt)과 흔들리는 테두리.
// 자리 · 크기 셈은 원래 것 그대로(겹침 · 누르기가 맞게) 그림만 바꾸고, 모드를 나가면 고친 것을 모두 되돌린다.
import type { Map as MapLibreMap } from 'maplibre-gl';
import { SIGN, SIGN_FONT, TEXT_PX, borderSegments, nameSize, registerPlaceLook, registerSignLook, routeTextColor, signDimensions, stationLabelName } from '../../lib/station_signs.mts';
import type { DrawSignOptions, NameSize, StationSign } from '../../lib/station_signs.mts';
import { hatchPattern, strokePattern } from './ground.mts';
import { CROWD_COLORS } from '../../map/crowd.mts';
import type { Stroke } from './strokes.mts';

type Theme = 'light' | 'dark';
type Ctx = CanvasRenderingContext2D;
const FAMILY = 'Gaegu', SCREEN = 'watercolor-map', HAND = `"${FAMILY}",${SIGN_FONT}`;   // Gaegu 에 없는 글자(가나 · 한자 …)는 뒤 글꼴로
const fontUrl = () => new URL('./gaegu-Bold.woff2', import.meta.url).href;
const TONE = {
  light: { paper: '#fffdf6', ink: '#3b3836', halo: 'rgba(255,253,246,.92)', shadow: 'rgba(70,64,58,.3)' },
  dark: { paper: '#f6f1e4', ink: '#e9e6dc', halo: 'rgba(38,42,50,.9)', shadow: 'rgba(0,0,0,.45)' },
};
let stroke:Stroke = 'paint', theme:Theme = 'light';

// ---- 역 이름표 ----
const shake = (seed:number, at:number) => { const value = Math.sin(seed * 12.9898 + at * 78.233) * 43758.5453; return (value - Math.floor(value)) * 2 - 1 };
const seedOf = (text:string) => { let seed = 7; for (const letter of text) seed = (seed * 31 + letter.codePointAt(0)!) % 9973; return seed };
// 손으로 두른 알약: 둘레 점을 조금씩 흔들어 잇는다. 흔들림은 이름마다 정해져 있어 프레임마다 떨리지 않는다
function handPill(ctx:Ctx, x:number, top:number, width:number, height:number, wobble:number, seed:number) {
  const radius = height / 2, left = x - width / 2 + radius, right = x + width / 2 - radius, middle = top + radius, points:[number, number][] = [];
  const flat = Math.max(1, Math.round((right - left) / height));
  for (let i = 0; i < flat; i++) points.push([left + (right - left) * i / flat, top]);
  for (let i = 0; i < 4; i++) { const turn = -Math.PI / 2 + Math.PI * i / 4; points.push([right + Math.cos(turn) * radius, middle + Math.sin(turn) * radius]) }
  for (let i = 0; i < flat; i++) points.push([right - (right - left) * i / flat, top + height]);
  for (let i = 0; i < 4; i++) { const turn = Math.PI / 2 + Math.PI * i / 4; points.push([left + Math.cos(turn) * radius, middle + Math.sin(turn) * radius]) }
  const at = (index:number):[number, number] => { const spot = index % points.length, [px, py] = points[spot]!; return [px + shake(seed, spot) * wobble, py + shake(seed + 5, spot) * wobble] };
  ctx.beginPath();
  for (let i = 0; i <= points.length; i++) { const [px, py] = at(i), [nx, ny] = at(i + 1); if (i) ctx.quadraticCurveTo(px, py, (px + nx) / 2, (py + ny) / 2); else ctx.moveTo((px + nx) / 2, (py + ny) / 2) }
  ctx.closePath();
}
// 손글씨 폭 · 높이(글자 크기 1px 당): lib/station_signs nameSize 처럼 고정 글꼴로 이름마다 한 번만 잰다.
// 이 모양은 글꼴이 실린 뒤(아래 loaded)에만 켜지는 화면 class 안에서만 쓰여, 뒤 글꼴로 잰 값이 남을 일이 없다
const HAND_FONT = `700 ${TEXT_PX}px ${HAND}`, handSizes = new Map<string, NameSize>();
function handSize(ctx:Ctx, name:string):NameSize {
  let found = handSizes.get(name);
  if (!found) {
    ctx.font = HAND_FONT; const metrics = ctx.measureText(name);
    found = { width: metrics.width / TEXT_PX, ascent: metrics.actualBoundingBoxAscent / TEXT_PX, descent: metrics.actualBoundingBoxDescent / TEXT_PX }; handSizes.set(name, found);
  }
  return found;
}
function drawSigns(ctx:Ctx, signs:Iterable<StationSign>, { dpr = 1, dark = false, alpha = 1, now = 0, still = false }:DrawSignOptions) {
  const tone = TONE[dark ? 'dark' : 'light'], pen = stroke !== 'paint';   // 색 펜(ink)의 이름표 · 아이콘 · 노선 줄은 스케치 펜 그대로
  ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = ctx.lineCap = 'round';
  for (const { x, y, scale, size, rows, phase = 0 } of signs) {
    const letter = size * scale, name = stationLabelName(rows.name), seed = seedOf(name), dots = rows.dots;
    // 상자는 원래 글꼴 폭으로(자리잡이 셈과 같다)
    const box = signDimensions(nameSize(ctx, name).width * letter, size, dots.length, scale), lift = still ? 0 : Math.sin(now / SIGN.bobPeriod * Math.PI * 2 + phase) * SIGN.bob * scale;
    const top = y - SIGN.gap * scale - box.height - lift, small = 1 - lift / (SIGN.gap * scale) * .25;
    ctx.globalAlpha = alpha * small;
    const reach = Math.min(box.width * .32, 18 * scale) * small;
    if (pen) { ctx.strokeStyle = tone.shadow; ctx.lineWidth = scale; ctx.beginPath(); for (let i = -2; i <= 2; i++) { const at = x + reach * i / 2.6; ctx.moveTo(at - 2 * scale, y + 2.2 * scale); ctx.lineTo(at + 2 * scale, y - 2.2 * scale) } ctx.stroke() }
    else { ctx.fillStyle = tone.shadow; ctx.beginPath(); ctx.ellipse(x, y, reach, 3.2 * scale * small, 0, 0, Math.PI * 2); ctx.fill() }
    ctx.globalAlpha = alpha;
    const wobble = .75 * scale, outline = (extra:number) => handPill(ctx, x, top, box.width, box.height, wobble, seed + extra);
    ctx.fillStyle = tone.paper; outline(0); ctx.fill();
    // 테두리: 환승역은 노선마다 한 구간씩. 물감은 넓고 옅은 번짐 위에 진한 붓, 펜은 어긋난 두 줄
    const segments = borderSegments(x, box.width, dots.length || 1, SIGN.rim * scale, dpr), room = 4 * scale;
    segments.forEach(({ left, right }, index) => {
      const color = dots[index]?.color ?? tone.ink;
      ctx.save();
      if (segments.length > 1) { const first = index === 0 ? room : 0, last = index === segments.length - 1 ? room : 0; ctx.beginPath(); ctx.rect(left - first, top - room, right - left + first + last, box.height + 2 * room); ctx.clip() }
      ctx.strokeStyle = color;
      if (!pen) { ctx.save(); outline(0); ctx.clip(); ctx.globalAlpha = alpha * .2; ctx.lineWidth = box.height * .55; outline(3); ctx.stroke(); ctx.restore() }
      ctx.globalAlpha = alpha * (pen ? 1 : .95); ctx.lineWidth = (pen ? 1.5 : 2.1) * scale; outline(0); ctx.stroke();
      ctx.globalAlpha = alpha * (pen ? .7 : .4); ctx.lineWidth = (pen ? .8 : 3.2) * scale; outline(11); ctx.stroke();
      ctx.restore();
    });
    ctx.globalAlpha = alpha;
    // 손글씨는 같은 크기에서 작아 보인다 — 상자 안에 드는 만큼만 키운다
    const hand = handSize(ctx, name), wanted = letter * 1.24, tall = Math.min(wanted, (box.width - .5 * letter) / hand.width), grow = tall / TEXT_PX;
    ctx.fillStyle = routeTextColor(dots.length === 1 ? dots[0]!.color : '#141414');
    ctx.save(); ctx.translate(x, top + box.height / 2 + (hand.ascent - hand.descent) * tall / 2); ctx.scale(grow, grow); ctx.font = HAND_FONT; ctx.fillText(name, 0, 0); ctx.restore();   // 크기는 변환으로(글꼴 크기가 매 장 다르면 글자를 새로 놓는다)
    const dotY = top - (SIGN.rim / 2 + SIGN.dotRise) * scale - (SIGN.dot + SIGN.dotRim) * scale / 2, side = SIGN.dot * scale;
    dots.forEach((dot, index) => {
      handPill(ctx, x + box.dots.centers[index]!, dotY - side / 2, side, side, .5 * scale, seed + 23 + index);
      ctx.fillStyle = dot.color; ctx.strokeStyle = pen ? tone.ink : tone.paper; ctx.lineWidth = (pen ? .8 : SIGN.dotRim) * scale;
      if (pen) { ctx.fill(); ctx.stroke() } else { ctx.stroke(); ctx.fill() }
    });
  }
  ctx.restore();
}

// ---- 지붕 위 장소 이름 ----
const GROW = 1.22;
const widths = new Map<string, { lines:string[]; width:number }>();
let probe:Ctx | null = null;
const placeLook = {
  smooth: true,
  measure(text:string, size:number, maxEm:number, _dpr:number, wrap:(text:string, max:number, measure:(part:string) => number) => string[]) {
    const key = `${size}|${maxEm}|${text}`;
    let found = widths.get(key);
    if (!found) {
      if (widths.size > 3000) widths.clear();
      const pen = probe ??= document.createElement('canvas').getContext('2d')!; pen.font = `700 ${size * GROW}px ${HAND}`;
      const lines = wrap(text, maxEm * size * GROW, part => pen.measureText(part).width);
      found = { lines, width: Math.max(...lines.map(line => pen.measureText(line).width)) }; widths.set(key, found);
    }
    return found;
  },
  lineHeight: (size:number) => size * GROW * 1.05,
  draw(ctx:Ctx, lines:readonly string[], x:number, top:number, size:number) {
    const tone = TONE[theme];
    ctx.font = `700 ${size * GROW}px ${HAND}`; ctx.lineWidth = 3; ctx.strokeStyle = tone.halo; ctx.fillStyle = tone.ink;
    lines.forEach((line, index) => { const at = top + index * size * GROW * 1.05; ctx.strokeText(line, x, at); ctx.fillText(line, x, at) });
  },
  icon: (image:HTMLCanvasElement) => image,   // 지도 그림(poi-*)이 이미 손그림 판이다
  keepOnly() {},
  clear() { widths.clear() },
  stats: () => ({ count: 0, bytes: 0 }),
};

// ---- 종류 아이콘 ----
// 색 원판을 물감 얼룩으로, 둘레를 울퉁불퉁하게. 흰 그림은 그대로 읽힌다
export function sketchIcon(source:ArrayLike<number>, side:number, stroke:Stroke):Uint8Array {
  const look = stroke === 'paint' ? 'paint' : 'pen';
  const out = new Uint8Array(side * side * 4), center = side / 2, plate = (Math.floor(side / 2) * side + Math.max(2, Math.round(side * .11))) * 4, disc = [0, 1, 2].map(channel => source[plate + channel]!);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const at = (y * side + x) * 4, turn = Math.atan2(y + .5 - center, x + .5 - center), away = Math.hypot(x + .5 - center, y + .5 - center);
    const edge = center - 1.6 + .8 * Math.sin(turn * 3 + disc[0]!) + .5 * Math.sin(turn * 7 + disc[1]!) - away, cover = Math.max(0, Math.min(1, edge + .5));
    const white = away < center * .74 ? Math.min(...[0, 1, 2].map(channel => { const span = 255 - disc[channel]!; return span < 20 ? 1 : Math.max(0, Math.min(1, (source[at + channel]! - disc[channel]!) / span)) })) : 0;
    const bloom = .5 + .5 * Math.sin(x * .33 + disc[2]!) * Math.cos(y * .29 + disc[0]!), rim = Math.max(0, 1 - Math.abs(edge - 1) / (look === 'pen' ? 1.1 : 1.8));
    for (let channel = 0; channel < 3; channel++) {
      let color = disc[channel]! + (252 - disc[channel]!) * (look === 'pen' ? .12 : .02 + .22 * bloom);
      color = look === 'pen' ? color + (58 - color) * rim * .85 : color * (1 - .28 * rim);
      out[at + channel] = Math.round((color + (255 - color) * white) * cover);   // 지도 그림은 알파를 곱해 둔 값
    }
    out[at + 3] = Math.round(cover * 255);
  }
  return out;
}

// ---- 켜고 끄기 ----
let loaded = false, asked = false, shown = '', watching = false, inked:Stroke | '' = '';   // inked: 장소 아이콘을 지금 어느 그림체로 바꿔 놨나
const fonts = new Map<string, unknown>(), icons = new Map<string, { width:number; height:number; data:Uint8Array }>(), painted = new Map<string, unknown>();
function letterLayers(map:MapLibreMap) {
  for (const id of map.getLayersOrder()) {
    if (fonts.has(id) || map.getLayer(id)?.type !== 'symbol' || !map.getLayoutProperty(id, 'text-field')) continue;
    fonts.set(id, map.getLayoutProperty(id, 'text-font')); map.setLayoutProperty(id, 'text-font', [FAMILY]);
  }
}
// 밤의 길 · 물 · 공원 이름은 원래 색이 어두워 손글씨로는 안 읽힌다 — 밝게. 테마가 바뀌거나 모드를 나가면 applyTheme 이 원래 색을 다시 칠한다
const NIGHT_TEXT = { 'bm-label-road': '#cfd2cc', 'bm-label-water': '#a9cde2', 'bm-label-park': '#b9d4ab' };
function nightLetters(map:MapLibreMap) {
  for (const [name, color] of Object.entries(NIGHT_TEXT)) for (const id of [name, `${name}-latin`]) if (map.getLayer(id)) { map.setPaintProperty(id, 'text-color', color); map.setPaintProperty(id, 'text-halo-color', TONE.dark.halo) }
}
function sketchIcons(map:MapLibreMap) {
  // 스케치 ↔ 수채화를 바로 오가면 이미 바꾼 아이콘이 앞 그림체로 남는다 — 원본에서 새 그림체로 다시 그린다
  if (inked && inked !== stroke) {
    for (const [id, { width, height, data }] of icons) if (map.hasImage(id)) map.updateImage(id, { width, height, data: sketchIcon(data, width, stroke) });
    registerPlaceLook({ ...placeLook }, `.${SCREEN}`);   // 지붕 이름표(city/roof_labels.mts)는 모양 객체가 바뀔 때만 아이콘 캐시를 비운다 — 꼭 지도 그림을 다시 그린 뒤에(거꾸로면 옛 그림이 다시 담긴다)
  }
  inked = stroke;
  for (const id of map.listImages()) if (id.startsWith('poi-') && !icons.has(id)) {
    const { width, height, data } = map.getImage(id)!.data;
    if (width !== height) continue;
    icons.set(id, { width, height, data: Uint8Array.from(data) }); map.updateImage(id, { width, height, data: sketchIcon(data, width, stroke) });
  }
}
// 혼잡도 구역: 색 펜에서는 면을 칠하지 않고 같은 단계 색의 빗금으로(누르기 · 테두리는 그대로). 테마가 바뀌면 혼잡도 층이 제 투명도를 다시 쓰므로 부를 때마다 맞춘다
const CROWD = 'crowd-fill', CROWD_PEN = .8;
let crowdOpacity:unknown;
export function hatchCrowd(map:MapLibreMap, on:boolean) {
  if (!map.getLayer(CROWD)) return;
  const opacity = map.getPaintProperty(CROWD, 'fill-opacity');
  if (!on) {   // 모드를 바꿀 때 혼잡도 층이 투명도를 먼저 되돌리기도 한다 — 빗금이 있는지로 가른다
    if (map.getPaintProperty(CROWD, 'fill-pattern') !== undefined) map.setPaintProperty(CROWD, 'fill-pattern', undefined);
    if (opacity === CROWD_PEN) map.setPaintProperty(CROWD, 'fill-opacity', crowdOpacity as number);
    return;
  }
  if (opacity !== CROWD_PEN) { crowdOpacity = opacity; map.setPaintProperty(CROWD, 'fill-opacity', CROWD_PEN) }
  const ids = CROWD_COLORS[theme].map(hex => { const id = `watercolor-crowd-${hex}`; if (!map.hasImage(id)) map.addImage(id, hatchPattern(hex), { pixelRatio: 2 }); return id });
  map.setPaintProperty(CROWD, 'fill-pattern', ['match', ['get', 'level'], 0, ids[0]!, 1, ids[1]!, 2, ids[2]!, ids[3]!]);
}
function restore(map:MapLibreMap) {
  hatchCrowd(map, false);
  for (const [id, font] of fonts) if (map.getLayer(id)) map.setLayoutProperty(id, 'text-font', font as string[]);
  for (const [id, image] of icons) map.updateImage(id, image);
  for (const [property, value] of painted) map.setPaintProperty('routes', property as 'line-pattern', value as string);
  fonts.clear(); icons.clear(); painted.clear(); inked = '';
}
// 돌려주는 값: 셰이더 글자판이 쓸 글꼴(아직 안 왔으면 undefined). 글꼴이 오면 onFont 로 다시 부르게 한다
export function applyWatercolorLabels(map:MapLibreMap, options:{ stroke:Stroke | null; theme:Theme; colors:readonly string[]; onFont:() => void }):string | undefined {
  const key = options.stroke ? `${options.stroke}-${options.theme}` : '';
  if (options.stroke) { stroke = options.stroke; theme = options.theme }
  if (options.stroke && !asked) {
    asked = true; registerSignLook(drawSigns, `.${SCREEN}`); registerPlaceLook(placeLook, `.${SCREEN}`);
    map.setFontFaces({ [FAMILY]: fontUrl() });   // 지도 글자는 MapLibre 가 스스로 받는다
    const face = new FontFace(FAMILY, `url(${fontUrl()})`, { weight: '700' });
    face.load().then(() => { document.fonts.add(face); loaded = true; options.onFont() }, () => { asked = false });   // 못 받으면 원래 글씨 그대로 — 다음에 켤 때 다시 받는다
  }
  map.getContainer().classList.toggle(SCREEN, !!key && loaded);
  if (!key) { if (shown) { shown = ''; restore(map) } return undefined }
  if (key !== shown) {
    shown = key;
    if (!painted.size && map.getLayer('routes')) painted.set('line-pattern', map.getPaintProperty('routes', 'line-pattern'));
    const ink = options.theme === 'dark' ? '#d5d6d2' : '#4b4744', id = (hex:string) => `watercolor-route-${options.stroke}-${options.theme}-${hex}`;
    for (const hex of new Set(options.colors)) if (!map.hasImage(id(hex))) map.addImage(id(hex), strokePattern(hex, options.stroke === 'paint' ? 'stain' : 'pen', ink), { pixelRatio: 2 });
    if (map.getLayer('routes')) map.setPaintProperty('routes', 'line-pattern', ['concat', id(''), ['get', 'color']]);
  }
  letterLayers(map); sketchIcons(map); hatchCrowd(map, stroke === 'ink'); if (options.theme === 'dark') nightLetters(map);
  if (!watching) { watching = true; let count = 0; map.on('styledata', () => { const now = map.getLayersOrder().length; if (shown && now !== count) { count = now; letterLayers(map); sketchIcons(map); hatchCrowd(map, stroke === 'ink') } }) }   // 늦게 붙는 층(버스 정류장 · 행사 …)
  return loaded ? `"${FAMILY}"` : undefined;
}
