// 지도 이름표의 글자 나누기를 빠르게(지도 라이브러리 Worker 안에서만).
// maplibre 는 이름표를 놓을 때 글을 Intl.Segmenter 로 한 글자씩 나누는데, 완성형 한글이 모두 '묶일 수 있는 글자'로 걸려 한글 이름표마다 이 느린 길을 탄다
// (강남 16초 밀기에서 Worker 4407 ms 중 754 ms — 2026-12-27 맥 크롬).
// 완성형 한글 · ASCII 는 서로 묶이지 않아 한 글자씩 자른 것과 답이 같다 → 그런 글만 바로 자르고 나머지(자모 · 악센트 · 이모지 · \r …)는 원래대로 맡긴다.
// 라이브러리 파일(web/vendor)은 고치지 않는다: 본체가 공식 importScriptInWorkers 로 이 파일을 Worker 에 싣는다. 못 실으면 느릴 뿐 결과는 같다.

// 앞뒤 어떤 글자와도 묶이지 않는 글자만(\r 은 \n 과 묶이니 뺀다) — tests/label_graphemes.test.mjs 가 원래 답과 맞춰 본다
const PLAIN = /^[\n -~가-힣]*$/;

type Segment = Intl.Segmenter['segment'];

export function plainFirst(segment:Segment):Segment {
  const byGrapheme = new WeakMap<Intl.Segmenter, boolean>();   // 낱말 나누기(줄바꿈 자리)는 건드리지 않는다
  return function (this:Intl.Segmenter, text:string) {
    let grapheme = byGrapheme.get(this);
    if (grapheme === undefined) byGrapheme.set(this, grapheme = this.resolvedOptions().granularity === 'grapheme');
    if (!grapheme || !PLAIN.test(text)) return segment.call(this, text);
    // 라이브러리는 차례로 훑기만 한다(containing 은 부르지 않는다)
    return Array.from(text, (letter, index) => ({ segment: letter, index, input: text })) as unknown as Intl.Segments;
  };
}

if ('WorkerGlobalScope' in globalThis && 'Segmenter' in Intl) Intl.Segmenter.prototype.segment = plainFirst(Intl.Segmenter.prototype.segment);

export const LABEL_GRAPHEMES_URL = import.meta.url;   // 빌드 결과는 .mjs(라이브러리는 .mjs 주소만 모듈로 싣는다)
