// 일본어 지도 이름표의 줄바꿈: MapLibre 는 가나 · 한자를 아무 글자에서나 끊어 작은 글자(ャ ョ ッ)나 장음(ー)이 줄 첫머리에 온다(チ / ョゲマッチプ).
//  글에 넣은 줄바꿈은 그대로 지키므로(maplibre-gl determineLineBreaks) 끊을 자리를 여기서 정해 lines 칸에 넣고, 그 층의 최대 폭은 넉넉히 둔다. 다른 언어는 손대지 않는다
import { lang } from '../i18n/index.mts';

const NO_START = /^[ァィゥェォャュョヮッヵヶぁぃぅぇぉゃゅょゎっーゝゞヽヾ々・、。，．.,:;!?！？)\]}）」』】〕〉》…-]/;   // 줄 첫머리에 두지 않는 글자
const NO_END = /[(\[{（「『【〔〈《]$/;
const PIECES = /[!-~\u00a0-\u024f]+|\s+|[^]/gu;   // 로마자 · 숫자 낱말은 한 덩이
const SLACK = 2;   // 최대 폭을 이만큼(글자) 넘는 이름은 끊지 않고 한 줄로 둔다
const widthOf = (text:string):number => { let width = 0; for (const char of text) width += /\s/.test(char) ? .3 : /[!-~\u00a0-\u024f]/.test(char) ? .58 : 1; return width; };
// 끊는 값: 띄어쓰기 · 가운뎃점 뒤가 먼저, 낱말 가운데는 나중, ン 앞은 되도록 피한다
const breakCost = (before:string, after:string):number => /\s$/.test(before) || /[・.,/)）]$/.test(before) || /^[(（「]/.test(after) ? 0 : after.startsWith('ン') ? 14 : 8;

export function breakJapanese(text:string, maxEm:number):string {
  const total = widthOf(text);
  if (total <= maxEm + SLACK) return text;
  const units:string[] = [];
  for (const piece of text.match(PIECES) ?? []) {
    const last = units.at(-1);
    if (last !== undefined && (/^\s/.test(piece) || NO_START.test(piece) || NO_END.test(last))) units[units.length - 1] = last + piece;
    else units.push(piece);
  }
  const target = total / Math.ceil(total / maxEm);
  // best[end]: 앞에서 end 덩이까지 나눈 가장 싼 길(이름은 수십 자라 모든 자리를 본다)
  const best:{ cost:number; from:number }[] = [{ cost: 0, from: 0 }];
  for (let end = 1; end <= units.length; end++) {
    let found = { cost: Infinity, from: 0 };
    for (let from = end - 1; from >= 0; from--) {
      const width = widthOf(units.slice(from, end).join('').trim()), over = Math.max(0, width - maxEm);
      const cost = (best[from]?.cost ?? 0) + (width - target) ** 2 + over ** 2 * 20 + (from ? breakCost(units[from - 1] ?? '', units[from] ?? '') : 0);
      if (cost < found.cost) found = { cost, from };
      if (over > maxEm) break;
    }
    best.push(found);
  }
  const lines:string[] = [];
  for (let end = units.length; end > 0; end = best[end]?.from ?? 0) lines.unshift(units.slice(best[end]?.from ?? 0, end).join('').trim());
  return lines.join('\n');
}

// 이름표 점들에 끊은 글(lines)을 더한다 — 일본어 화면에서 끊을 것이 있을 때만(원래 칸은 그대로라 누르기 · 지붕 이름표는 전과 같다)
const known = new Map<string, string>();
export function withLines<Item extends { properties:Record<string, unknown> }>(features:Item[], field:string, maxEm:number):Item[] {
  if (lang() !== 'ja') return features;
  return features.map(feature => {
    const text = feature.properties[field];
    if (typeof text !== 'string') return feature;
    const key = `${maxEm}|${text}`;
    let lines = known.get(key);
    if (lines === undefined) { lines = breakJapanese(text, maxEm); known.set(key, lines); }
    return lines === text ? feature : { ...feature, properties: { ...feature.properties, lines } };
  });
}
// 이름표 층의 글 · 최대 폭(일본어는 위에서 끊어 둔 글이라 폭으로 다시 끊지 않게 넓게)
export const linesText = (field:string):['get', string] | ['coalesce', ['get', string], ['get', string]] => lang() === 'ja' ? ['coalesce', ['get', 'lines'], ['get', field]] : ['get', field];
export const linesWidth = (maxEm:number):number => lang() === 'ja' ? 100 : maxEm;
