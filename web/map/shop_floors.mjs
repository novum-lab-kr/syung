import { tr } from "../i18n/index.mjs";
// web/map/shop_floors.mts
var MAX_FLOOR = 130;
var MAX_BASEMENT = 9;
function readFloor(floor) {
	const text = typeof floor === "string" ? floor.trim() : typeof floor === "number" ? String(floor) : "";
	if (!text) return {
		kind: "unknown",
		level: 0,
		label: ""
	};
	const basement = /^B0*(\d{1,2})$/i.exec(text);
	if (basement) {
		const depth = Number(basement[1]);
		if (depth >= 1 && depth <= MAX_BASEMENT) return {
			kind: "under",
			level: -depth,
			label: `B${depth}`
		};
	}
	if (text === "지" || text === "지하") return {
		kind: "under",
		level: -1,
		label: tr("지하")
	};
	if (text === "반지층" || text === "반지하") return {
		kind: "under",
		level: -.5,
		label: tr("반지하")
	};
	const above = /^0*(\d{1,3})$/.exec(text);
	if (above) {
		const level = Number(above[1]);
		if (level === 1) return {
			kind: "ground",
			level: 1,
			label: tr("{n}층", { n: 1 })
		};
		if (level >= 2 && level <= MAX_FLOOR) return {
			kind: "upper",
			level,
			label: tr("{n}층", { n: level })
		};
	}
	return {
		kind: "unknown",
		level: 0,
		label: ""
	};
}
var GROUND_FLOORS = [
	"",
	"1",
	"01"
];
var isGroundFloor = (floor) => GROUND_FLOORS.includes(typeof floor === "string" ? floor.trim() : "");
function groupByFloor(shops) {
	const groups = /* @__PURE__ */ new Map(), seen = /* @__PURE__ */ new Set();
	for (const shop of shops) {
		const floor = readFloor(shop.floor), key = floor.kind === "unknown" ? "unknown" : floor.label;
		const seenKey = `${key}|${shop.name}`;
		if (seen.has(seenKey)) continue;
		seen.add(seenKey);
		let group = groups.get(key);
		if (!group) {
			group = {
				label: floor.kind === "unknown" ? tr("층 모름") : floor.label,
				kind: floor.kind,
				level: floor.kind === "unknown" ? Infinity : floor.level,
				shops: []
			};
			groups.set(key, group);
		}
		group.shops.push({
			name: shop.name,
			icon: shop.icon
		});
	}
	return [...groups.values()].sort((one, two) => one.level - two.level).map(({ label, kind, shops: list }) => ({
		label,
		kind,
		shops: list.sort((one, two) => one.name.localeCompare(two.name, "ko"))
	}));
}
function hiddenShopKeys(shops) {
	const hidden = /* @__PURE__ */ new Set(), shown = /* @__PURE__ */ new Set(), best = /* @__PURE__ */ new Map();
	for (const shop of shops) {
		if (shop.mall) {
			hidden.add(shop.key);
			continue;
		}
		if (!isGroundFloor(shop.floor)) continue;
		if (shop.ring < 0) {
			shown.add(shop.key);
			continue;
		}
		const kept = best.get(shop.ring);
		if (!kept || shop.rank < kept.rank || shop.rank === kept.rank && shop.name < kept.name) {
			if (kept) hidden.add(kept.key);
			best.set(shop.ring, shop);
		} else hidden.add(shop.key);
	}
	for (const shop of best.values()) shown.add(shop.key);
	return [...hidden].filter((key) => !shown.has(key)).sort();
}
function insideRing(point, ring) {
	let inside = false;
	for (let index = 0, prev = ring.length - 1; index < ring.length; prev = index++) {
		const [ax, ay] = ring[index], [bx, by] = ring[prev];
		if (ay > point[1] !== by > point[1] && point[0] < (bx - ax) * (point[1] - ay) / (by - ay) + ax) inside = !inside;
	}
	return inside;
}
export { GROUND_FLOORS, groupByFloor, hiddenShopKeys, insideRing, isGroundFloor, readFloor };
