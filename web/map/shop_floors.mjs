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
function sortShops(shops) {
	const found = /* @__PURE__ */ new Map();
	for (const shop of shops) {
		const key = `${shop.name}|${shop.branch}`;
		if (!found.has(key)) found.set(key, {
			name: shop.name,
			branch: shop.branch,
			icon: shop.icon
		});
	}
	return [...found.values()].sort((one, two) => one.name.localeCompare(two.name, "ko") || one.branch.localeCompare(two.branch, "ko"));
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
function keptOsmShops(shops, cellM) {
	const cells = /* @__PURE__ */ new Map();
	const wins = (shop, kept) => !kept || shop.rank < kept.rank || shop.rank === kept.rank && (shop.name < kept.name || shop.name === kept.name && String(shop.id) < String(kept.id));
	for (const shop of shops) {
		if (!osmFirst(shop)) continue;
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
export { GROUND_FLOORS, OSM_FIRST_CLASSES, OSM_REDUCED_CLASSES, OSM_SERVICE_SUBCLASSES, hiddenShopKeys, insideRing, isGroundFloor, keptOsmShops, readFloor, shopCellM, sortShops };
