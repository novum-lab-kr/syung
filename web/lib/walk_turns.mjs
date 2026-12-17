import { tr } from "../i18n/index.mjs";
import { roadWords } from "./place-name.mjs";
var DIRS = /* @__PURE__ */ new Set([
	"left",
	"right",
	"slight_left",
	"slight_right",
	"uturn"
]);
function turnWord(dir) {
	if (dir === "left") return tr("좌회전");
	if (dir === "right") return tr("우회전");
	if (dir === "slight_left") return tr("왼쪽 앞길로");
	if (dir === "slight_right") return tr("오른쪽 앞길로");
	return tr("되돌아가기");
}
function walkTurns(leg) {
	if (!Array.isArray(leg.turns)) return null;
	const known = (turn) => {
		if (typeof turn !== "object" || turn === null) return false;
		const { at, dir, metres, name } = turn;
		return Number.isInteger(at) && at >= 0 && DIRS.has(dir) && typeof metres === "number" && Number.isFinite(metres) && metres >= 0 && typeof name === "string";
	};
	return leg.turns.every(known) ? leg.turns : null;
}
function turnView(turn, left) {
	const { main: road, ko } = roadWords(turn.name), word = turnWord(turn.dir), metres = left ?? turn.metres, soon = left !== void 0 && left < 10;
	const far = metres < 10 ? Math.max(1, Math.round(metres)) : Math.round(metres / 10) * 10;
	if (soon) return {
		dir: turn.dir,
		text: road ? tr("곧 {road}에서 {turn}", {
			road,
			turn: word
		}) : tr("곧 {turn}", { turn: word }),
		ko
	};
	return {
		dir: turn.dir,
		text: road ? tr("{n}m 앞 {road}에서 {turn}", {
			n: far,
			road,
			turn: word
		}) : tr("{n}m 앞에서 {turn}", {
			n: far,
			turn: word
		}),
		ko
	};
}
var turnList = (leg) => (walkTurns(leg) ?? []).map((turn) => turnView(turn));
var M_PER_DEG = 111320;
var span = (from, to) => Math.hypot((to[0] - from[0]) * Math.cos((from[1] + to[1]) / 2 * Math.PI / 180), to[1] - from[1]) * M_PER_DEG;
function nextTurn(leg, along) {
	const turns = walkTurns(leg), path = leg.path ?? [];
	if (!turns?.length || path.length < 2) return null;
	let walked = 0, index = 0;
	for (const turn of turns) {
		if (turn.at >= path.length) return null;
		for (; index < turn.at; index++) walked += span(path[index], path[index + 1]);
		if (walked + 5 > along) return turnView(turn, Math.max(0, walked - along));
	}
	return null;
}
export { nextTurn, turnList, turnView, walkTurns };
