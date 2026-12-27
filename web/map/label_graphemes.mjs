// web/map/label_graphemes.mts
var PLAIN = /^[\n -~가-힣]*$/;
function plainFirst(segment) {
	const byGrapheme = /* @__PURE__ */ new WeakMap();
	return function(text) {
		let grapheme = byGrapheme.get(this);
		if (grapheme === void 0) byGrapheme.set(this, grapheme = this.resolvedOptions().granularity === "grapheme");
		if (!grapheme || !PLAIN.test(text)) return segment.call(this, text);
		return Array.from(text, (letter, index) => ({
			segment: letter,
			index,
			input: text
		}));
	};
}
if ("WorkerGlobalScope" in globalThis && "Segmenter" in Intl) Intl.Segmenter.prototype.segment = plainFirst(Intl.Segmenter.prototype.segment);
var LABEL_GRAPHEMES_URL = import.meta.url;
export { LABEL_GRAPHEMES_URL, plainFirst };
