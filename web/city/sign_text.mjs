import { PUBLIC_KIND, PUBLIC_MARK_PX } from "../map/building_use.mjs";
// web/city/sign_text.mts
var SIGN_WORDS = {
	fascia: [
		"치킨",
		"편의점",
		"약국",
		"부동산",
		"미용실",
		"노래방",
		"PC방",
		"김밥",
		"분식",
		"세탁소",
		"안경원",
		"카페",
		"커피",
		"떡볶이",
		"국밥",
		"순대국",
		"삼겹살",
		"갈비",
		"횟집",
		"반점",
		"정육점",
		"마트",
		"슈퍼마켓",
		"꽃집",
		"빵집",
		"베이커리",
		"휴대폰",
		"철물점",
		"감자탕",
		"호프",
		"당구장",
		"사진관",
		"문구",
		"서점",
		"헤어",
		"네일",
		"족발 · 보쌈",
		"냉면",
		"칼국수",
		"부대찌개"
	],
	upper: [
		"수학학원",
		"영어학원",
		"태권도",
		"피아노",
		"치과",
		"내과",
		"소아과",
		"한의원",
		"정형외과",
		"피부과",
		"이비인후과",
		"공인중개사",
		"세무회계",
		"법무사",
		"필라테스",
		"헬스",
		"스터디카페",
		"독서실",
		"미술학원",
		"교회",
		"노래연습장",
		"당구클럽",
		"보습학원",
		"안과"
	],
	blade: [
		"치킨",
		"약국",
		"노래방",
		"호프",
		"당구장",
		"PC방",
		"미용실",
		"한의원",
		"치과",
		"내과",
		"학원",
		"태권도",
		"사우나",
		"감자탕",
		"국밥",
		"카페",
		"노래연습장",
		"부동산",
		"피아노",
		"헬스",
		"교회",
		"안경",
		"세탁",
		"분식"
	]
};
var SIGN_ATLAS = {
	size: 1024,
	hW: 256,
	hH: 40,
	hCols: 4,
	vW: 40,
	vH: 256,
	vY: 656
};
var FONT = "\"Noto Sans KR\",\"Apple SD Gothic Neo\",\"Malgun Gothic\",\"Nanum Gothic\",sans-serif";
function buildSignAtlas() {
	const A = SIGN_ATLAS, doc = globalThis.document;
	if (!doc?.createElement) return null;
	const c = doc.createElement("canvas");
	c.width = c.height = A.size;
	const g = c.getContext("2d", { willReadFrequently: true });
	if (!g) return null;
	g.fillStyle = "#000";
	g.fillRect(0, 0, A.size, A.size);
	g.fillStyle = "#fff";
	g.textBaseline = "middle";
	g.textAlign = "left";
	const hWidth = /* @__PURE__ */ new Float32Array(64), vLen = /* @__PURE__ */ new Float32Array(24);
	[...SIGN_WORDS.fascia, ...SIGN_WORDS.upper].forEach((w, i) => {
		const x0 = i % A.hCols * A.hW, y0 = Math.floor(i / A.hCols) * A.hH, fs = Math.round(A.hH * .8);
		g.font = `900 ${fs}px ${FONT}`;
		const m = g.measureText(w).width, k = Math.min(1, (A.hW - 8) / m);
		g.save();
		g.translate(x0 + 4, y0 + A.hH / 2 + 1);
		g.scale(k, 1);
		g.fillText(w, 0, 0);
		g.restore();
		hWidth[i] = (Math.min(m, A.hW - 8) + 8) / A.hW;
	});
	SIGN_WORDS.blade.forEach((w, i) => {
		const chars = w.match(/[A-Za-z0-9]+|./g), x0 = i * A.vW, fs = Math.round(A.vW * .8), step = Math.min(fs * 1.08, (A.vH - 8) / chars.length);
		g.font = `900 ${fs}px ${FONT}`;
		g.textAlign = "center";
		chars.forEach((ch, j) => {
			const m = g.measureText(ch).width, k = Math.min(1, (A.vW - 4) / m);
			g.save();
			g.translate(x0 + A.vW / 2, A.vY + 4 + step * (j + .5));
			g.scale(k, Math.min(1, step / fs));
			g.fillText(ch, 0, 0);
			g.restore();
		});
		g.textAlign = "left";
		vLen[i] = (step * chars.length + 8) / A.vH;
	});
	const px = g.getImageData(0, 0, A.size, A.size).data, data = new Uint8Array(A.size * A.size);
	for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
	return {
		data,
		hWidth,
		vLen
	};
}
var NAME_ATLAS = {
	size: 1024,
	height: 2048,
	W: 512,
	H: 40,
	cols: 2,
	slots: 102
};
var PUBLIC_LOOK = [
	{
		body: "#0054A6",
		ink: "#F7F5EE",
		panel: "#0054A6",
		mark: "#FFCB05"
	},
	{
		body: "#EE2722",
		ink: "#F7F5EE",
		panel: "#F7F5EE",
		mark: "#EE2722"
	},
	{
		body: "#F7F5EE",
		ink: "#3E3A39",
		panel: "#F7F5EE",
		mark: "#C8372D"
	}
];
var nameCanvas;
function drawMark(g, kind, x0, w, H) {
	const cx = x0 + w / 2, cy = H / 2;
	g.save();
	g.fillStyle = "#fff";
	g.strokeStyle = "#fff";
	g.lineJoin = "round";
	if (kind === PUBLIC_KIND.police) {
		g.beginPath();
		g.moveTo(cx - 13, cy - 15);
		g.lineTo(cx + 13, cy - 15);
		g.lineTo(cx + 13, cy - 2);
		g.quadraticCurveTo(cx + 12, cy + 11, cx, cy + 17);
		g.quadraticCurveTo(cx - 12, cy + 11, cx - 13, cy - 2);
		g.closePath();
		g.fill();
		g.fillStyle = "#000";
		g.beginPath();
		for (let point = 0; point < 10; point++) {
			const radius = point % 2 ? 3.6 : 8.5, angle = -Math.PI / 2 + point * Math.PI / 5;
			g.lineTo(cx + radius * Math.cos(angle), cy - 1 + radius * Math.sin(angle));
		}
		g.closePath();
		g.fill();
	} else if (kind === PUBLIC_KIND.post) {
		g.lineWidth = 3.4;
		g.strokeRect(cx - 17, cy - 11, 34, 22);
		g.beginPath();
		g.moveTo(cx - 16, cy - 10);
		g.lineTo(cx, cy + 3);
		g.lineTo(cx + 16, cy - 10);
		g.stroke();
	} else if (kind === PUBLIC_KIND.fire) {
		g.font = `900 ${Math.round(H * .8)}px ${FONT}`;
		g.textAlign = "center";
		g.textBaseline = "middle";
		const m = g.measureText("119").width, k = Math.min(1, (w - 6) / m);
		g.translate(cx, cy + 1);
		g.scale(k, 1);
		g.fillText("119", 0, 0);
	}
	g.restore();
}
function drawNameCell(name, kind = 0, tracking = 0) {
	const A = NAME_ATLAS;
	if (nameCanvas === void 0) {
		const doc = globalThis.document, c = doc?.createElement ? doc.createElement("canvas") : null;
		if (c) {
			c.width = A.W;
			c.height = A.H;
		}
		const g = c ? c.getContext("2d", { willReadFrequently: true }) : null;
		nameCanvas = g ? { g } : null;
	}
	if (!nameCanvas) return null;
	const g = nameCanvas.g, fs = Math.round(A.H * .8), mark = PUBLIC_MARK_PX[kind] ?? 0, x0 = mark ? mark + 6 : 4;
	g.fillStyle = "#000";
	g.fillRect(0, 0, A.W, A.H);
	if (mark) drawMark(g, kind, 0, mark, A.H);
	g.fillStyle = "#fff";
	g.textBaseline = "middle";
	g.textAlign = "left";
	g.font = `900 ${fs}px ${FONT}`;
	const chars = [...name], gap = tracking * fs, m = g.measureText(name).width + gap * Math.max(0, chars.length - 1), k = Math.min(1, (A.W - x0 - 4) / m);
	g.save();
	g.translate(x0, A.H / 2 + 1);
	g.scale(k, 1);
	if (gap) {
		let at = 0;
		for (const ch of chars) {
			g.fillText(ch, at, 0);
			at += g.measureText(ch).width + gap;
		}
	} else g.fillText(name, 0, 0);
	g.restore();
	const px = g.getImageData(0, 0, A.W, A.H).data, data = new Uint8Array(A.W * A.H);
	for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
	return {
		data,
		width: (Math.min(m, A.W - x0 - 4) + x0 + 4) / A.W
	};
}
var NameSlots = class {
	slot = /* @__PURE__ */ new Map();
	name;
	used;
	turn = 0;
	constructor(count) {
		this.name = new Array(count).fill(null);
		this.used = new Int32Array(count).fill(-1);
	}
	next() {
		this.turn++;
	}
	take(name) {
		const had = this.slot.get(name);
		if (had !== void 0) {
			this.used[had] = this.turn;
			return {
				slot: had,
				fresh: false
			};
		}
		let best = -1;
		for (let i = 0; i < this.used.length; i++) if (this.used[i] < this.turn && (best < 0 || this.used[i] < this.used[best])) best = i;
		if (best < 0) return {
			slot: -1,
			fresh: false
		};
		const old = this.name[best];
		if (old != null) this.slot.delete(old);
		this.name[best] = name;
		this.slot.set(name, best);
		this.used[best] = this.turn;
		return {
			slot: best,
			fresh: true
		};
	}
};
export { NAME_ATLAS, NameSlots, PUBLIC_LOOK, SIGN_ATLAS, SIGN_WORDS, buildSignAtlas, drawNameCell };
