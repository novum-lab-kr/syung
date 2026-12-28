// web/map/building_props.mts
var FLOOR_M = 3.2;
var positive = (value) => {
	const n = Number(value);
	return value != null && Number.isFinite(n) && n > 0 ? n : NaN;
};
function buildingHeightM(props) {
	const height = positive(props.height), floors = positive(props.floors);
	if (height > 0 && !(floors > 0 && height / floors > 10)) return height;
	if (floors > 0) return floors * FLOOR_M;
	const osm = Number(props.render_height);
	return props.render_height != null && Number.isFinite(osm) ? osm : NaN;
}
var isLargeUnknownHeight = (rawHeightM, footprintM2) => !Number.isFinite(rawHeightM) && footprintM2 >= 100;
function buildingBaseM(props) {
	const base = Number(props.render_min_height);
	return props.render_min_height != null && Number.isFinite(base) && base > 0 ? base : 0;
}
var squeezeHeight = (heightM, spec) => spec && heightM > spec.aboveM ? spec.aboveM + (heightM - spec.aboveM) * spec.ratio : heightM;
function buildingHeightExpr(missingM) {
	const height = [
		"to-number",
		["get", "height"],
		0
	], floors = [
		"to-number",
		["get", "floors"],
		0
	];
	return [
		"case",
		[
			"all",
			[
				">",
				height,
				0
			],
			["!", [
				"all",
				[
					">",
					floors,
					0
				],
				[
					">",
					[
						"/",
						height,
						[
							"max",
							floors,
							1
						]
					],
					10
				]
			]]
		],
		height,
		[
			">",
			floors,
			0
		],
		[
			"*",
			floors,
			FLOOR_M
		],
		[
			"to-number",
			[
				"coalesce",
				["get", "render_height"],
				missingM
			],
			missingM
		]
	];
}
var SYMBOLS_ONLY = /^[\p{N}\p{P}\p{S}\s]+$/u;
var UNIT_ONLY = /^제?(?:\d+|[A-Za-z]{1,2}|[가-힣]|에이|비|씨|디|이|에프)(?:-?\d+)?[동호]$/;
var USE_WORDS = [
	"근린생활시설",
	"근생",
	"다세대주택",
	"다가구주택",
	"단독주택",
	"공동주택",
	"연립주택",
	"주택",
	"다세대",
	"다가구",
	"연립",
	"일반음식점",
	"휴게음식점",
	"음식점",
	"사무소",
	"사무실",
	"업무시설",
	"창고시설",
	"창고",
	"공장",
	"상가",
	"점포",
	"주차장",
	"경비실",
	"관리동",
	"관리사무소",
	"부속건물",
	"부속동",
	"화장실",
	"기계실",
	"전기실",
	"노유자시설",
	"교육연구시설",
	"판매시설",
	"숙박시설",
	"위락시설",
	"종교시설",
	"의료시설",
	"운동시설",
	"축사",
	"차고",
	"오피스텔",
	"아파트",
	"빌라",
	"원룸",
	"도시형생활주택",
	"근생시설",
	"빌딩",
	"임대주택",
	"복합주택",
	"다중주택"
].flatMap((word) => word === "근린생활시설" ? [
	"제1종",
	"제2종",
	"1종",
	"2종",
	""
].map((kind) => kind + word) : [word]).sort((left, right) => right.length - left.length);
function useName(text) {
	if (!text) return false;
	const fits = new Array(text.length + 1).fill(false);
	fits[text.length] = true;
	for (let at = text.length - 1; at >= 0; at--) fits[at] = USE_WORDS.some((word) => {
		if (!text.startsWith(word, at)) return false;
		const end = at + word.length;
		return fits[end] || text[end] === "용" && fits[end + 1] === true;
	});
	return fits[0] === true;
}
function buildingLabel(name) {
	if (typeof name !== "string") return null;
	const text = name.trim().replace(/\s+/g, " ");
	if ([...text].length < 2 || SYMBOLS_ONLY.test(text)) return null;
	const bare = text.replace(/\s/g, "");
	if (UNIT_ONLY.test(bare)) return null;
	if ((bare.match(/\(/g)?.length ?? 0) !== (bare.match(/\)/g)?.length ?? 0)) return null;
	if (/(?:신축|증축|개축|재축|대수선|건축|조성|철거|보수|리모델링|온실|가설)공사$/.test(bare)) return null;
	let plain = text.replace(/^(?:[가-힣]{1,4}[시도]\s)?[가-힣]{1,4}[시구군]\s/, "").replace(/\s/g, "");
	while (/\([^()]*\)/.test(plain)) plain = plain.replace(/\([^()]*\)/g, "");
	plain = plain.replace(/(?:신축|증축)$/, "").replace(/^[가-힣]{2,5}(?:(?:동|로|길|가)산?\d+(?:-\d+)?|산?\d+-\d+)(?:번지)?/, "").replace(/^[가-힣]{1,4}동(?=.)/, "").replace(/^(?:[가-힣]{2,4}|[A-Za-z])씨(?=.)/, "");
	const parts = plain.split(/및|,|·|\/|&/).filter(Boolean);
	const useOnly = (part) => useName(part) || useName(part.replace(/(?:제?\d+|[A-Za-z]|[가-힣])[동호]$/, ""));
	if (!parts.length || parts.every(useOnly)) return null;
	return text;
}
function nearBox(box, padM) {
	const dLat = padM / 111320, dLng = padM / (111320 * Math.cos((box.south + box.north) / 2 * Math.PI / 180));
	const west = box.west - dLng, east = box.east + dLng, south = box.south - dLat, north = box.north + dLat;
	return (ring) => {
		let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
		for (const point of ring) {
			const lng = point[0], lat = point[1];
			if (lng < minLng) minLng = lng;
			if (lng > maxLng) maxLng = lng;
			if (lat < minLat) minLat = lat;
			if (lat > maxLat) maxLat = lat;
		}
		return maxLng >= west && minLng <= east && maxLat >= south && minLat <= north;
	};
}
function ringCentroid(ring) {
	let area = 0, cx = 0, cy = 0;
	const [lng0, lat0] = ring[0] ?? [0, 0], kx = Math.cos(lat0 * Math.PI / 180);
	for (let index = 0, prev = ring.length - 1; index < ring.length; prev = index++) {
		const ax = (ring[prev][0] - lng0) * kx, ay = ring[prev][1] - lat0, bx = (ring[index][0] - lng0) * kx, by = ring[index][1] - lat0, cross = ax * by - bx * ay;
		area += cross;
		cx += (ax + bx) * cross;
		cy += (ay + by) * cross;
	}
	if (!area) return null;
	const inside = insideAt(ring, lng0 + cx / (3 * area) / kx, lat0 + cy / (3 * area));
	return {
		lng: inside[0],
		lat: inside[1],
		area: Math.abs(area / 2) * 111320 * 111320
	};
}
function insideAt(ring, lng, lat) {
	if (pointInLngLat(ring, lng, lat)) return [lng, lat];
	let south = Infinity, north = -Infinity;
	for (const point of ring) {
		if (point[1] < south) south = point[1];
		if (point[1] > north) north = point[1];
	}
	for (const at of [lat, ...[
		.5,
		.35,
		.65,
		.2,
		.8
	].map((part) => south + (north - south) * part)]) {
		const cross = [];
		for (let index = 0, prev = ring.length - 1; index < ring.length; prev = index++) {
			const [ax, ay] = ring[prev], [bx, by] = ring[index];
			if (ay > at !== by > at) cross.push(ax + (bx - ax) * (at - ay) / (by - ay));
		}
		cross.sort((left, right) => left - right);
		let best = -1, width = 0;
		for (let index = 0; index + 1 < cross.length; index += 2) if (cross[index + 1] - cross[index] > width) {
			width = cross[index + 1] - cross[index];
			best = index;
		}
		if (best >= 0) return [(cross[best] + cross[best + 1]) / 2, at];
	}
	return [lng, lat];
}
function pointInLngLat(ring, lng, lat) {
	let inside = false;
	for (let index = 0, prev = ring.length - 1; index < ring.length; prev = index++) {
		const [ax, ay] = ring[prev], [bx, by] = ring[index];
		if (ay > lat !== by > lat && lng < (bx - ax) * (lat - ay) / (by - ay) + ax) inside = !inside;
	}
	return inside;
}
function buildingNameSpots(found) {
	const named = [];
	for (const feature of found) {
		const geometry = feature.geometry, name = buildingLabel(feature.properties?.name);
		if (!geometry || !name) continue;
		const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
		let pick = null;
		for (const polygon of polygons) {
			const centre = polygon[0] && polygon[0].length >= 3 ? ringCentroid(polygon[0]) : null;
			if (centre && (!pick || centre.area > pick.area)) pick = centre;
		}
		if (pick) named.push({
			name,
			spot: pick
		});
	}
	return named;
}
function mergeNameSpots(tiles, box, label, sameNameM = 80) {
	const candidates = /* @__PURE__ */ new Map();
	for (const tile of tiles) for (const { name, spot } of tile) {
		if (spot.lng < box.west || spot.lng > box.east || spot.lat < box.south || spot.lat > box.north) continue;
		const list = candidates.get(name);
		if (list) list.push(spot);
		else candidates.set(name, [spot]);
	}
	const best = /* @__PURE__ */ new Map();
	for (const [name, spots] of candidates) {
		spots.sort((left, right) => right.area - left.area || left.lng - right.lng || left.lat - right.lat);
		const kept = [];
		for (const spot of spots) {
			const kx = Math.cos(spot.lat * Math.PI / 180);
			if (kept.every((other) => Math.hypot((other.lng - spot.lng) * kx, other.lat - spot.lat) * 111320 >= sameNameM)) kept.push(spot);
		}
		best.set(name, kept);
	}
	const points = [];
	for (const [name, kept] of best) {
		const text = label(name);
		if (!text) continue;
		for (const spot of kept) points.push({
			type: "Feature",
			geometry: {
				type: "Point",
				coordinates: [spot.lng, spot.lat]
			},
			properties: {
				name,
				label: text,
				rank: -Math.round(spot.area)
			}
		});
	}
	return points;
}
function isBuildingTile(bytes) {
	try {
		return readTile(bytes);
	} catch {
		return false;
	}
}
var TileReader = class {
	constructor(bytes, at) {
		this.bytes = bytes;
		this.at = at;
	}
	varint(end) {
		let value = 0, scale = 1;
		for (let count = 0; count < 10; count++) {
			if (this.at >= end) throw new Error("varint 이 범위 밖");
			const byte = this.bytes[this.at++];
			value += (byte & 127) * scale;
			scale *= 128;
			if (byte < 128) return value;
		}
		throw new Error("varint 이 너무 길다");
	}
	span(end) {
		const size = this.varint(end), start = this.at;
		if (start + size > end) throw new Error("길이가 범위 밖");
		this.at = start + size;
		return [start, this.at];
	}
	key(end) {
		const key = this.varint(end), field = Math.floor(key / 8);
		if (!field) throw new Error("칸 번호 0");
		return [field, key % 8];
	}
	skip(wire, end) {
		if (wire === 0) this.varint(end);
		else if (wire === 2) this.span(end);
		else if (wire === 1 || wire === 5) {
			this.at += wire === 1 ? 8 : 4;
			if (this.at > end) throw new Error("고정 길이 칸이 범위 밖");
		} else throw new Error(`모르는 꼴 ${wire}`);
	}
};
var expectWire = (wire, want) => {
	if (wire !== want) throw new Error(`칸 꼴 ${wire} ≠ ${want}`);
};
function readTile(bytes) {
	const reader = new TileReader(bytes, 0);
	let buildings = 0;
	while (reader.at < bytes.length) {
		const [field, wire] = reader.key(bytes.length);
		if (field !== 3) {
			reader.skip(wire, bytes.length);
			continue;
		}
		expectWire(wire, 2);
		const [start, end] = reader.span(bytes.length), layer = readLayer(bytes, start, end);
		if (layer.name === "building") buildings += layer.features;
	}
	return buildings > 0;
}
function readLayer(bytes, start, end) {
	const reader = new TileReader(bytes, start), features = [];
	let name = null, keys = 0, values = 0;
	while (reader.at < end) {
		const [field, wire] = reader.key(end);
		if (field === 1) {
			expectWire(wire, 2);
			const [from, to] = reader.span(end);
			name = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(from, to));
		} else if (field === 2) {
			expectWire(wire, 2);
			features.push(reader.span(end));
		} else if (field === 3) {
			expectWire(wire, 2);
			reader.span(end);
			keys++;
		} else if (field === 4) {
			expectWire(wire, 2);
			const [from, to] = reader.span(end);
			readValue(bytes, from, to);
			values++;
		} else if (field === 5 || field === 15) {
			expectWire(wire, 0);
			reader.varint(end);
		} else reader.skip(wire, end);
	}
	if (!name) throw new Error("층 이름이 없다");
	for (const [from, to] of features) readFeature(bytes, from, to, keys, values);
	return {
		name,
		features: features.length
	};
}
function readValue(bytes, start, end) {
	const reader = new TileReader(bytes, start), wires = [
		-1,
		2,
		5,
		1,
		0,
		0,
		0,
		0
	];
	while (reader.at < end) {
		const [field, wire] = reader.key(end);
		if (field < wires.length) expectWire(wire, wires[field]);
		reader.skip(wire, end);
	}
}
function readFeature(bytes, start, end, keys, values) {
	const reader = new TileReader(bytes, start);
	while (reader.at < end) {
		const [field, wire] = reader.key(end);
		if (field === 1 || field === 3) {
			expectWire(wire, 0);
			reader.varint(end);
		} else if (field === 2) {
			expectWire(wire, 2);
			const [from, to] = reader.span(end);
			readTags(bytes, from, to, keys, values);
		} else if (field === 4) {
			expectWire(wire, 2);
			const [from, to] = reader.span(end);
			readGeometry(bytes, from, to);
		} else reader.skip(wire, end);
	}
}
function readTags(bytes, start, end, keys, values) {
	const reader = new TileReader(bytes, start);
	while (reader.at < end) {
		if (reader.varint(end) >= keys) throw new Error("태그 키 번호가 없는 키");
		if (reader.varint(end) >= values) throw new Error("태그 값 번호가 없는 값");
	}
}
function readGeometry(bytes, start, end) {
	const reader = new TileReader(bytes, start);
	while (reader.at < end) {
		const command = reader.varint(end), id = command & 7, count = Math.floor(command / 8);
		if (id === 1 || id === 2) for (let index = 0; index < count * 2; index++) reader.varint(end);
		else if (id !== 7) throw new Error(`모르는 도형 명령 ${id}`);
	}
}
export { FLOOR_M, buildingBaseM, buildingHeightExpr, buildingHeightM, buildingLabel, buildingNameSpots, isBuildingTile, isLargeUnknownHeight, mergeNameSpots, nearBox, squeezeHeight };
