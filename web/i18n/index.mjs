// web/i18n/index.mts
var LANGS = [
	"ko",
	"en",
	"ja",
	"zh-Hans",
	"zh-Hant"
];
[...LANGS];
function given() {
	const raw = globalThis.__syungI18n;
	if (!raw || typeof raw !== "object") return null;
	const { lang: code, words: dict } = raw;
	const known = LANGS.find((item) => item === code);
	if (!known || !dict || typeof dict !== "object") return null;
	return {
		lang: known,
		words: dict
	};
}
var loaded = given();
var current = loaded?.lang ?? "ko";
var words = current === "ko" ? {} : loaded?.words ?? {};
if (typeof document !== "undefined" && document.documentElement) document.documentElement.lang = current;
function lang() {
	return current;
}
function legalHref(path) {
	return `${path}?lang=${current}`;
}
function withLang(init = {}) {
	const { headers } = init;
	if (headers instanceof Headers) {
		const copy = new Headers(headers);
		if (!copy.has("Accept-Language")) copy.set("Accept-Language", current);
		return {
			...init,
			headers: copy
		};
	}
	if (Array.isArray(headers)) return {
		...init,
		headers: headers.some(([name]) => name.toLowerCase() === "accept-language") ? headers : [...headers, ["Accept-Language", current]]
	};
	const record = headers ?? {};
	const has = Object.keys(record).some((name) => name.toLowerCase() === "accept-language");
	return {
		...init,
		headers: has ? record : {
			...record,
			"Accept-Language": current
		}
	};
}
function tr(ko, vars) {
	const text = words[ko] ?? ko;
	if (!vars) return text;
	return text.replace(/\{(\w+)\}/g, (whole, name) => Object.hasOwn(vars, name) ? String(vars[name]) : whole);
}
function trPieces(ko, vars, pieces) {
	const text = words[ko] ?? ko;
	const out = [];
	let glue = "", last = 0;
	for (const match of text.matchAll(/\{(\w+)\}/g)) {
		const name = match[1] ?? "";
		glue += text.slice(last, match.index);
		last = match.index + match[0].length;
		if (Object.hasOwn(pieces, name)) {
			if (glue) out.push(glue);
			out.push(pieces[name]);
			glue = "";
		} else glue += Object.hasOwn(vars, name) ? String(vars[name]) : match[0];
	}
	glue += text.slice(last);
	if (glue) out.push(glue);
	return out;
}
var names = {};
var live = {};
var looseNames = null;
var livePatterns = [];
function setPublicWords(nextNames, nextLive) {
	names = nextNames && typeof nextNames === "object" ? nextNames : {};
	live = nextLive && typeof nextLive === "object" ? nextLive : {};
	livePatterns = [];
	looseNames = null;
	for (const pattern of Array.isArray(live.patterns) ? live.patterns : []) try {
		livePatterns.push({
			re: new RegExp(pattern.re, "u"),
			slots: pattern.slots,
			text: pattern.text
		});
	} catch {}
}
function publicWordsReady() {
	const pending = globalThis.__syungPublic;
	if (current === "ko" || !pending || typeof pending.then !== "function") return Promise.resolve();
	return pending.then(([nextNames, nextLive]) => setPublicWords(nextNames, nextLive), () => {});
}
var looseKey = (ko) => ko.replace(/\s*\([^)]*\)$/, "").replace(/[\s.·]/g, "");
function looseName(ko) {
	if (!looseNames) {
		looseNames = /* @__PURE__ */ new Map();
		for (const [key, name] of Object.entries(names.stations ?? {})) if (!looseNames.has(looseKey(key))) looseNames.set(looseKey(key), name);
	}
	return looseNames.get(looseKey(ko));
}
function stationName(ko) {
	if (current === "ko" || !ko) return ko;
	const known = knownStation(ko);
	if (known) return known;
	const [, place = "", tail = ""] = /^(.+?)(종착|지선|순환)$/.exec(ko.trim()) ?? [];
	const base = place && knownStation(place);
	if (!base) return ko;
	return tail === "종착" ? base : `${base} (${tail === "지선" ? tr("지선") : tr("순환")})`;
}
function knownStation(ko) {
	const table = names.stations ?? {};
	const plain = ko.trim();
	const alias = live.stationAliases?.[plain];
	const noParen = plain.replace(/\s*\([^)]*\)$/, "");
	const noStation = noParen.endsWith("역") && noParen.length > 1 ? noParen.slice(0, -1) : noParen;
	for (const key of [
		plain,
		alias,
		noParen,
		noStation
	]) {
		const hit = key ? table[key] : void 0;
		if (hit) return hit;
	}
	return looseName(plain);
}
function lineName(ko) {
	if (current === "ko" || !ko) return ko;
	return names.lines?.[ko] ?? ko;
}
function towardText(via) {
	const place = /^(.+?)방면(?:\s*\(급행\))?$/.exec(via)?.[1];
	return current === "ko" || !place ? via : tr("{place} 방면", { place: stationName(place) });
}
function liveText(ko) {
	if (current === "ko" || !ko) return ko;
	const plain = ko.trim();
	const word = live.words?.[plain];
	if (word) return word;
	const stationSlots = live.stationSlots ?? [];
	for (const pattern of livePatterns) {
		const found = pattern.re.exec(plain);
		if (!found) continue;
		return pattern.text.replace(/\{(\w+)\}/g, (whole, name) => {
			const index = pattern.slots.indexOf(name);
			const value = index < 0 ? void 0 : found[index + 1];
			if (value === void 0) return whole;
			return stationSlots.includes(name) ? stationName(value) : value;
		});
	}
	return ko;
}
function locale() {
	return {
		ko: "ko-KR",
		en: "en-US",
		ja: "ja-JP",
		"zh-Hans": "zh-CN",
		"zh-Hant": "zh-TW"
	}[current];
}
var ATTRS = [
	"aria-label",
	"title",
	"placeholder",
	"alt"
];
function localizeDom(root) {
	if (current === "ko") return;
	const skipCode = (node) => /^(SCRIPT|STYLE)$/.test(node.parentNode?.nodeName ?? "") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: skipCode });
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const raw = node.nodeValue ?? "";
		const key = raw.trim();
		const hit = key && words[key];
		if (hit) node.nodeValue = raw.replace(key, hit);
	}
	for (const element of root.querySelectorAll(ATTRS.map((name) => `[${name}]`).join(","))) for (const name of ATTRS) {
		const value = element.getAttribute(name);
		const hit = value && words[value];
		if (hit) element.setAttribute(name, hit);
	}
}
export { LANGS, lang, legalHref, lineName, liveText, locale, localizeDom, publicWordsReady, setPublicWords, stationName, towardText, tr, trPieces, withLang };
