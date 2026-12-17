import { tr } from "../i18n/index.mjs";
import "./building_use.mjs";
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
var LICENSED = ["hospital", "pharmacy"];
function sameShopKind(shops) {
	const licensed = /* @__PURE__ */ new Map();
	for (const shop of shops) {
		const key = `${shop.name}|${shop.branch}`;
		if (LICENSED.includes(shop.icon) && !licensed.has(key)) licensed.set(key, shop);
	}
	return shops.map((shop) => {
		const sure = licensed.get(`${shop.name}|${shop.branch}`);
		return sure ? {
			...shop,
			icon: sure.icon,
			cat: sure.cat
		} : shop;
	});
}
function sortShops(shops, buildingFloors = 0) {
	const found = /* @__PURE__ */ new Map();
	for (const shop of shops) {
		const key = `${shop.name}|${shop.branch}`;
		let entry = found.get(key);
		if (!entry) {
			entry = {
				shop: {
					name: shop.name,
					branch: shop.branch,
					icon: shop.icon,
					floors: [],
					level: null
				},
				levels: /* @__PURE__ */ new Map()
			};
			found.set(key, entry);
		}
		const floor = readFloor(shop.floor);
		if (floor.kind === "under" || floor.kind === "ground" || floor.kind === "upper" && buildingFloors > 0 && floor.level <= buildingFloors) entry.levels.set(floor.label, floor.level);
	}
	return [...found.values()].map(({ shop, levels }) => {
		const sorted = [...levels].sort((one, two) => one[1] - two[1]);
		return {
			...shop,
			floors: sorted.map(([label]) => label),
			level: sorted[0]?.[1] ?? null
		};
	}).sort((one, two) => one.name.localeCompare(two.name, "ko") || one.branch.localeCompare(two.branch, "ko"));
}
function groupByFloor(shops) {
	const groups = /* @__PURE__ */ new Map(), unknown = [];
	for (const shop of shops) {
		const label = shop.floors[0];
		if (label === void 0 || shop.level === null) {
			unknown.push(shop);
			continue;
		}
		const group = groups.get(label);
		if (group) group.shops.push(shop);
		else groups.set(label, {
			level: shop.level,
			shops: [shop]
		});
	}
	const known = [...groups].sort(([one, first], [two, second]) => first.level - second.level || (one < two ? -1 : 1)).map(([label, group]) => ({
		label,
		shops: group.shops
	}));
	return unknown.length ? [...known, {
		label: known.length ? tr("층 정보 없음") : "",
		shops: unknown
	}] : known;
}
function headLines(name, use, floors, shops) {
	const unique = uniqueShops(shops), count = tr("가게 {n}곳", { n: unique.length });
	const title = (typeof name === "string" && !/^[\d\s]*$/.test(name) ? name.trim() : "") || buildingWord(use, floors, unique);
	if (title) return {
		title,
		sub: floors > 0 ? tr("가게 {n}곳 · 지상 {floors}층", {
			n: unique.length,
			floors
		}) : count
	};
	return {
		title: count,
		sub: floors > 0 ? tr("지상 {floors}층", { floors }) : ""
	};
}
var uniqueShops = (shops) => [...new Map(shops.map((shop) => [`${shop.name}|${shop.branch}`, shop])).values()];
function buildingWord(use, floors, shops) {
	const prefix = typeof use === "string" && use.length >= 2 ? use.slice(0, 2) : null;
	if (prefix === null || SHOP_USES.includes(prefix)) return sureKindWord(shops) ?? useWord(prefix, floors);
	return useWord(prefix, floors);
}
var aptWord = (floors) => floors >= 6 ? tr("아파트") : tr("빌라");
var SHOP_USES = [
	"03",
	"04",
	"07"
];
function useWord(prefix, floors) {
	if (prefix === "02") return floors > 0 ? aptWord(floors) : null;
	const words = {
		"01": tr("주택"),
		"03": tr("상가 건물"),
		"04": tr("상가 건물"),
		"07": tr("상가 건물"),
		"10": tr("교육 건물"),
		"14": tr("업무 건물"),
		"15": tr("숙박 건물"),
		"17": tr("공장 건물"),
		"18": tr("창고 건물"),
		"20": tr("자동차 시설")
	};
	return prefix === null ? null : words[prefix] ?? null;
}
var KIND_ORDER = [
	"cafe",
	"I2",
	"G2",
	"Q1",
	"I1",
	"S2",
	"P1",
	"R1",
	"M1",
	"N1",
	"L1"
];
function sureKindWord(shops) {
	const counts = /* @__PURE__ */ new Map();
	for (const shop of shops) {
		const kind = shop.icon === "cafe" ? "cafe" : String(shop.cat ?? "");
		counts.set(kind, (counts.get(kind) ?? 0) + 1);
	}
	const rank = (kind) => {
		const at = KIND_ORDER.indexOf(kind);
		return at < 0 ? KIND_ORDER.length : at;
	};
	const [top] = [...counts].sort((one, two) => two[1] - one[1] || rank(one[0]) - rank(two[0]));
	if (!top || top[1] < 2 || top[1] * 2 < shops.length) return null;
	return {
		cafe: tr("카페 건물"),
		I2: tr("음식점 건물"),
		G2: tr("상점 건물"),
		Q1: tr("병원 건물"),
		I1: tr("숙박 건물"),
		S2: tr("생활 서비스 건물"),
		P1: tr("학원 건물"),
		R1: tr("운동 · 여가 건물"),
		M1: tr("사무실 건물"),
		N1: tr("시설관리 · 임대 건물"),
		L1: tr("부동산 건물")
	}[top[0]] ?? null;
}
var M_PER_DEG = 111320;
var LNG_M_PER_DEG = M_PER_DEG * Math.cos(37.5 * Math.PI / 180);
var cellOf = ([lng, lat], cellM) => `${Math.floor(lng * LNG_M_PER_DEG / cellM)}/${Math.floor(lat * M_PER_DEG / cellM)}`;
function hiddenShopKeys(shops, cellM = 0) {
	const hidden = /* @__PURE__ */ new Set(), loose = [], best = /* @__PURE__ */ new Map();
	const wins = (shop, kept) => !kept || shop.rank < kept.rank || shop.rank === kept.rank && shop.name < kept.name;
	for (const shop of shops) {
		if (shop.mall) {
			hidden.add(shop.key);
			continue;
		}
		if (!isGroundFloor(shop.floor)) continue;
		if (shop.ring < 0) {
			loose.push(shop);
			continue;
		}
		const kept = best.get(shop.ring);
		if (wins(shop, kept)) {
			if (kept) hidden.add(kept.key);
			best.set(shop.ring, shop);
		} else hidden.add(shop.key);
	}
	let shown = [...best.values(), ...loose];
	const cellDropped = /* @__PURE__ */ new Set();
	if (cellM > 0) {
		const cells = /* @__PURE__ */ new Map();
		for (const shop of shown) {
			if (shop.rank > 0) {
				cellDropped.add(shop.key);
				continue;
			}
			const cell = cellOf(shop.at, cellM), kept = cells.get(cell);
			if (wins(shop, kept)) {
				if (kept) cellDropped.add(kept.key);
				cells.set(cell, shop);
			} else cellDropped.add(shop.key);
		}
		shown = [...cells.values()];
	}
	const shownKeys = new Set(shown.map((shop) => shop.key));
	return [.../* @__PURE__ */ new Set([...[...hidden].filter((key) => !shownKeys.has(key)), ...cellDropped])].sort();
}
var OSM_FIRST_CLASSES = [
	"cafe",
	"bakery",
	"ice_cream",
	"restaurant",
	"fast_food",
	"bar",
	"beer",
	"shop",
	"grocery",
	"clothing_store",
	"convenience",
	"butcher",
	"alcohol_shop",
	"jewelry",
	"furniture",
	"florist",
	"hardware",
	"mobile_phone",
	"music",
	"optician",
	"shoe",
	"toys",
	"books",
	"gift",
	"electronics",
	"sports",
	"cosmetics"
];
var OSM_SERVICE_SUBCLASSES = [
	"beauty",
	"massage",
	"hairdresser",
	"tailor",
	"locksmith",
	"copyshop",
	"laundry",
	"dry_cleaning",
	"travel_agency",
	"tattoo"
];
var OSM_REDUCED_CLASSES = [...OSM_FIRST_CLASSES, "hairdresser"];
var osmFirst = (shop) => OSM_FIRST_CLASSES.includes(shop.cls) && !OSM_SERVICE_SUBCLASSES.includes(shop.sub);
function keptOsmShops(shops, cellM, firstOnly = true) {
	const cells = /* @__PURE__ */ new Map();
	const wins = (shop, kept) => !kept || shop.rank < kept.rank || shop.rank === kept.rank && (shop.name < kept.name || shop.name === kept.name && String(shop.id) < String(kept.id));
	for (const shop of shops) {
		if (firstOnly && !osmFirst(shop)) continue;
		const cell = cellOf(shop.at, cellM);
		if (wins(shop, cells.get(cell))) cells.set(cell, shop);
	}
	return [...new Set([...cells.values()].map((shop) => shop.id))].sort((one, two) => String(one).localeCompare(String(two)));
}
function shopCellM(zoom) {
	if (zoom >= 18) return 0;
	return zoom >= 17 ? 40 : 70;
}
function insideRing(point, ring) {
	let inside = false;
	for (let index = 0, prev = ring.length - 1; index < ring.length; prev = index++) {
		const [ax, ay] = ring[index], [bx, by] = ring[prev];
		if (ay > point[1] !== by > point[1] && point[0] < (bx - ax) * (point[1] - ay) / (by - ay) + ax) inside = !inside;
	}
	return inside;
}
function heightOnSight(eye, eyeM, ground, ring, base, top) {
	if (!(eyeM > 0) || top < base) return null;
	const at = (meters) => [ground[0] + (eye[0] - ground[0]) * meters / eyeM, ground[1] + (eye[1] - ground[1]) * meters / eyeM];
	const high = Math.min(top, eyeM), from = at(high), to = at(base);
	if (insideRing(from, ring)) return high;
	const runX = to[0] - from[0], runY = to[1] - from[1];
	let first = Infinity;
	for (let index = 0; index < ring.length; index++) {
		const one = ring[index], two = ring[(index + 1) % ring.length], sideX = two[0] - one[0], sideY = two[1] - one[1], cross = runX * sideY - runY * sideX;
		if (!cross) continue;
		const gapX = one[0] - from[0], gapY = one[1] - from[1], along = (gapX * sideY - gapY * sideX) / cross, side = (gapX * runY - gapY * runX) / cross;
		if (along >= 0 && along <= 1 && side >= 0 && side <= 1 && along < first) first = along;
	}
	return first === Infinity ? null : high - (high - base) * first;
}
var MITER_MAX = 3;
function grownRing(ring, meters) {
	const closed = ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1];
	const points = (closed ? ring.slice(0, -1) : ring).map(([lng, lat]) => [lng, lat]).filter((point, index, all) => {
		const next = all[(index + 1) % all.length];
		return all.length === 1 || point[0] !== next[0] || point[1] !== next[1];
	});
	const count = points.length;
	if (count < 3) return ring.map(([lng, lat]) => [lng, lat]);
	const lngM = M_PER_DEG * Math.cos(points[0][1] * Math.PI / 180);
	const local = points.map(([lng, lat]) => [lng * lngM, lat * M_PER_DEG]);
	let area = 0;
	for (let index = 0; index < count; index++) {
		const [ax, ay] = local[index], [bx, by] = local[(index + 1) % count];
		area += ax * by - bx * ay;
	}
	const side = area > 0 ? 1 : -1;
	const normal = (from, to) => {
		const dx = to[0] - from[0], dy = to[1] - from[1], length = Math.hypot(dx, dy) || 1;
		return [side * dy / length, -side * dx / length];
	};
	const grown = local.map((point, index) => {
		const before = normal(local[(index - 1 + count) % count], point), after = normal(point, local[(index + 1) % count]);
		const sumX = before[0] + after[0], sumY = before[1] + after[1], sumLength = Math.hypot(sumX, sumY);
		if (sumLength < 1e-9) return [point[0] + before[0] * meters, point[1] + before[1] * meters];
		const cos = (sumX * before[0] + sumY * before[1]) / sumLength, reach = Math.min(meters / Math.max(cos, 1e-9), meters * MITER_MAX);
		return [point[0] + sumX / sumLength * reach, point[1] + sumY / sumLength * reach];
	});
	if (selfTouches(grown)) return ring.map(([lng, lat]) => [lng, lat]);
	const lngLat = grown.map(([x, y]) => [x / lngM, y / M_PER_DEG]);
	return closed ? [...lngLat, lngLat[0]] : lngLat;
}
var TOUCH_M = 1e-6;
function selfTouches(points) {
	const count = points.length;
	const turn = (from, to, at) => {
		const value = (to[0] - from[0]) * (at[1] - from[1]) - (to[1] - from[1]) * (at[0] - from[0]);
		return Math.abs(value) < TOUCH_M ? 0 : Math.sign(value);
	};
	const within = (from, to, at) => Math.min(from[0], to[0]) - TOUCH_M <= at[0] && at[0] <= Math.max(from[0], to[0]) + TOUCH_M && Math.min(from[1], to[1]) - TOUCH_M <= at[1] && at[1] <= Math.max(from[1], to[1]) + TOUCH_M;
	const meet = (start1, end1, start2, end2) => {
		const turn1 = turn(start1, end1, start2), turn2 = turn(start1, end1, end2), turn3 = turn(start2, end2, start1), turn4 = turn(start2, end2, end1);
		if (turn1 * turn2 < 0 && turn3 * turn4 < 0) return true;
		return turn1 === 0 && within(start1, end1, start2) || turn2 === 0 && within(start1, end1, end2) || turn3 === 0 && within(start2, end2, start1) || turn4 === 0 && within(start2, end2, end1);
	};
	for (let first = 0; first < count; first++) for (let second = first + 2; second < count; second++) {
		if (first === 0 && second === count - 1) continue;
		if (meet(points[first], points[(first + 1) % count], points[second], points[(second + 1) % count])) return true;
	}
	return false;
}
export { GROUND_FLOORS, OSM_FIRST_CLASSES, OSM_REDUCED_CLASSES, OSM_SERVICE_SUBCLASSES, buildingWord, groupByFloor, grownRing, headLines, heightOnSight, hiddenShopKeys, insideRing, isGroundFloor, keptOsmShops, readFloor, sameShopKind, shopCellM, sortShops };
