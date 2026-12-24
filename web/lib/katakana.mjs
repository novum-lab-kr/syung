import { hasHangul, spaceOut } from "./romanize.mjs";
// web/lib/katakana.mts
var row = (letters, yoon, glide) => {
	const [a = "", i = "", u = "", e = "", o = ""] = letters.split(" ");
	return {
		a,
		i,
		u,
		e,
		o,
		yoon,
		glide
	};
};
var ROWS = {
	"": row("ア イ ウ エ オ", "", "ウ"),
	k: row("カ キ ク ケ コ", "キ", "ク"),
	g: row("ガ ギ グ ゲ ゴ", "ギ", "グ"),
	n: row("ナ ニ ヌ ネ ノ", "ニ", "ヌ"),
	r: row("ラ リ ル レ ロ", "リ", "ル"),
	m: row("マ ミ ム メ モ", "ミ", "ム"),
	t: row("タ ティ トゥ テ ト", "テ", "ト"),
	d: row("ダ ディ ドゥ デ ド", "デ", "ド"),
	p: row("パ ピ プ ペ ポ", "ピ", "プ"),
	b: row("バ ビ ブ ベ ボ", "ビ", "ブ"),
	s: row("サ シ ス セ ソ", "シ", "ス"),
	h: row("ハ ヒ フ ヘ ホ", "ヒ", "フ"),
	ch: row("チャ チ チュ チェ チョ", "チ", "チュ"),
	j: row("ジャ ジ ジュ ジェ ジョ", "ジ", "ジュ")
};
var INITIAL = [
	"k",
	"k",
	"n",
	"t",
	"t",
	"r",
	"m",
	"p",
	"p",
	"s",
	"s",
	"",
	"ch",
	"ch",
	"ch",
	"k",
	"t",
	"p",
	"h"
];
var VOICED = {
	0: "g",
	3: "d",
	7: "b",
	12: "j"
};
var N = 2;
var D = 3;
var R = 5;
var M = 6;
var S = 9;
var IEUNG = 11;
var J = 12;
var H = 18;
var AE_VOWEL = 1;
var UI_VOWEL = 19;
var I_VOWEL = 20;
var FINAL = [
	"",
	"k",
	"k",
	"k",
	"n",
	"n",
	"n",
	"t",
	"l",
	"k",
	"m",
	"l",
	"l",
	"l",
	"p",
	"l",
	"m",
	"p",
	"p",
	"t",
	"t",
	"ng",
	"t",
	"t",
	"k",
	"t",
	"p",
	"t"
];
var TAIL_KANA = {
	"": "",
	k: "ク",
	n: "ン",
	t: "ッ",
	l: "ル",
	m: "ム",
	p: "プ",
	ng: "ン"
};
var CARRY = {
	1: ["", "g"],
	2: ["", "k"],
	3: ["k", "s"],
	4: ["", "n"],
	5: ["n", "j"],
	6: ["", "n"],
	7: ["", "d"],
	8: ["", "r"],
	9: ["l", "g"],
	10: ["l", "m"],
	11: ["l", "b"],
	12: ["l", "s"],
	13: ["l", "t"],
	14: ["l", "p"],
	15: ["", "r"],
	16: ["", "m"],
	17: ["", "b"],
	18: ["p", "s"],
	19: ["", "s"],
	20: ["", "s"],
	21: ["ng", ""],
	22: ["", "j"],
	23: ["", "ch"],
	24: ["", "k"],
	25: ["", "t"],
	26: ["", "p"],
	27: ["", ""]
};
var PALATAL = {
	7: ["", "j"],
	25: ["", "ch"],
	13: ["l", "ch"]
};
function join(final, initial, medial, wordStart) {
	const tail = FINAL[final] ?? "", plain = INITIAL[initial] ?? "", voiced = VOICED[initial] ?? plain;
	if (!final) return ["", wordStart ? plain : voiced];
	if (initial === IEUNG) return [...(medial === I_VOWEL ? PALATAL[final] : void 0) ?? CARRY[final] ?? [tail, ""]];
	if (initial === R) {
		if (tail === "m" || tail === "ng") return [tail, "n"];
		if (tail === "k") return ["ng", "n"];
		if (tail === "p") return ["m", "n"];
		return [tail, "r"];
	}
	if (initial === N || initial === M) {
		if (tail === "k") return ["ng", plain];
		if (tail === "p") return [initial === M ? "n" : "m", plain];
		if (tail === "t") return ["n", plain];
		return [tail, plain];
	}
	if (initial === H) {
		if (tail === "k") return ["", "k"];
		if (tail === "p") return ["", "p"];
		return [tail, "h"];
	}
	if (tail === "m" && plain === "p") return ["n", voiced];
	if (tail === "n" || tail === "m" || tail === "ng") return [tail, voiced];
	if (tail === "l") return [tail, initial === D && medial !== AE_VOWEL || initial === J ? plain : voiced];
	if (tail === "k" && (plain === "k" || plain === "p" || initial === S)) return ["t", plain];
	if (tail === "p" && plain === "k") return ["t", plain];
	return [tail, plain];
}
function syllable(sound, medial, wordStart) {
	const line = ROWS[sound], bare = sound === "", soft = sound === "ch" || sound === "j";
	const small = (plain, letter, full) => {
		if (bare) return full;
		return soft ? plain : line.yoon + letter;
	};
	const glide = (letter, full) => bare ? full : line.glide + letter;
	switch (medial) {
		case 0: return line.a;
		case 1:
		case 5: return line.e;
		case 2: return small(line.a, "ャ", "ヤ");
		case 3:
		case 7: return bare ? "イェ" : line.e;
		case 4:
		case 8: return line.o;
		case 6:
		case 12: return small(line.o, "ョ", "ヨ");
		case 9: return soft ? `${line.glide}ア` : glide("ァ", "ワ");
		case 10:
		case 11:
		case 15: return glide("ェ", "ウェ");
		case 13:
		case 18: return line.u;
		case 14: return glide("ォ", "ウォ");
		case 16: return glide("ィ", "ウィ");
		case 17: return small(line.u, "ュ", "ユ");
		case UI_VOWEL: return bare && wordStart ? "ウィ" : line.i;
		default: return line.i;
	}
}
var LOANS = {
	디지털: "デジタル",
	미디어: "メディア",
	시티: "シティ",
	터미널: "ターミナル",
	올림픽: "オリンピック",
	월드컵: "ワールドカップ",
	센트럴: "セントラル",
	테크노: "テクノ",
	파크: "パーク",
	캠퍼스: "キャンパス",
	벤처: "ベンチャー",
	에버랜드: "エバーランド"
};
var PIECES = new RegExp(`${Object.keys(LOANS).join("|")}|[^]`, "gu");
var FIRST = 44032;
var COUNT = 11172;
function katakanaKorean(text) {
	if (!hasHangul(text)) return text;
	const pieces = [];
	let final = 0, wordStart = true;
	for (const char of spaceOut(text).match(PIECES) ?? []) {
		const loan = LOANS[char];
		if (loan) {
			pieces.push(TAIL_KANA[FINAL[final] ?? ""], loan);
			final = 0;
			wordStart = false;
			continue;
		}
		const offset = (char.codePointAt(0) ?? 0) - FIRST;
		if (offset < 0 || offset >= COUNT) {
			if (final) pieces.push(TAIL_KANA[FINAL[final] ?? ""]);
			if (char !== "") pieces.push(char === "·" ? "・" : char);
			final = 0;
			wordStart = char !== "";
			continue;
		}
		const initial = Math.floor(offset / 588), medial = Math.floor(offset % 588 / 28);
		const [tail, sound] = join(final, initial, medial, wordStart);
		if (char === "스" && FINAL[final] === "k") pieces.push("ック");
		else pieces.push(TAIL_KANA[tail]);
		pieces.push(syllable(sound, medial, wordStart));
		final = offset % 28;
		wordStart = false;
	}
	if (final) pieces.push(TAIL_KANA[FINAL[final] ?? ""]);
	return pieces.join("");
}
var katakanaRoad = (name) => katakanaKorean(name.replace(/(\d)([가-힣]길)/g, `$1$2`));
export { katakanaKorean, katakanaRoad };
