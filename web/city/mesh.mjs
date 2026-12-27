import { buildingBaseM, buildingHeightM, isLargeUnknownHeight, squeezeHeight } from "../map/building_props.mjs";
import { PUBLIC_MARK_PX, SCHOOL_TRACKING, nbhdUse, publicKind, publicSignName, schoolSignName, useGroup, villaName } from "../map/building_use.mjs";
import { cityPart } from "./parts.mjs";
import { LANDMARKS, landmarkMerc } from "./landmarks_data.mjs";
import { VILLAGE_EAVE_M, VILLAGE_TOP, villageRise } from "./village_skin.mjs";
import { area, bbox, classifyRings, clipRing, deepestPoint, edgeDistance, insetRing, interiorPoint, orientedBox, pointInPolygon, pointInRing, ringInBox, signedArea2, simplifyRing, triangulate } from "./geom.mjs";
// web/city/mesh.mts
var HANOK_KIND = {
	ROOF: 8,
	WALL: 9,
	DAM: 10,
	THATCH: 11,
	STONE: 12
};
var POSTS = 12;
var EARTH = 40075016.68557849;
var RAD = Math.PI / 180;
var PASSAGE_CLEAR_M = 6;
var PASSAGE_HITS = 3;
var CITY_LNG = 126.98;
var CITY_LAT = 37.53;
var G = [CITY_LNG / 360 + .5, .5 - Math.log(Math.tan(Math.PI / 4 + CITY_LAT * RAD / 2)) / (2 * Math.PI)];
var S = EARTH * Math.cos(CITY_LAT * RAD);
var TYPES = [
	"house",
	"apartment",
	"shop",
	"office",
	"industrial",
	"civic"
];
var PATTERNS = {
	punched: 0,
	"vertical-balconies": 1,
	"horizontal-bands": 2,
	"curtain-wall": 3,
	clerestory: 4,
	"regular-grid": 5
};
var KIND = {
	WALL: 0,
	ROOF: 1,
	PARAPET: 2,
	EQUIP: 3,
	PITCHED: 4,
	AWNING: 5,
	HALL: 6,
	SIGN: 7,
	GIWA: HANOK_KIND.ROOF,
	HANOK: HANOK_KIND.WALL,
	DAM: HANOK_KIND.DAM
};
var RAIL_Q = {
	base: 10,
	step: .25
};
var FLAG = {
	ABS_U: 1,
	MERGED: 2,
	STOREFRONT: 4,
	NO_AO: 8
};
var OVERLAP = {
	touchShare: .1,
	nestedShare: .6,
	redundantShare: .9,
	insetM: .05,
	lowerM: .08
};
function storeyRows(H, floorM, groundM, floors) {
	if (floors > 0) {
		if (floors === 1) return {
			gEff: H,
			nUp: 0,
			fM: floorM
		};
		const gEff = Math.min(groundM, H / floors * 1.5, H), up = H - gEff, nUp = floors - 1;
		return {
			gEff,
			nUp,
			fM: up / nUp
		};
	}
	const gEff = Math.min(groundM, H), up = H - gEff, nUp = up < floorM * .6 ? 0 : Math.max(1, Math.round(up / floorM));
	return {
		gEff,
		nUp,
		fM: nUp ? up / nUp : floorM
	};
}
function boxRing(box, like) {
	const at = (u, v) => [box.cx + box.ux * u - box.uy * v, box.cy + box.uy * u + box.ux * v], [w, h] = [box.hw, box.hh];
	const corners = [
		at(-w, -h),
		at(w, -h),
		at(w, h),
		at(-w, h)
	];
	return (signedArea2(like) < 0 ? corners.reverse() : corners).flat();
}
var windowRows = (floors, perRow) => perRow > 1 && floors > 1 ? Math.max(2, Math.round(floors / perRow)) : floors;
var LANDUSE_ALIASES = {
	library: "civic",
	kindergarten: "school",
	government: "civic",
	townhall: "civic"
};
var SCHOOL_FRONT_MIN_M = 15;
var SCHOOL_FRONT_NEAR_M = 10;
var SCHOOL_FRONT_MIN_AREA_M2 = 200;
var SCHOOL_LAND = /* @__PURE__ */ new Set([
	"school",
	"college",
	"university"
]);
var FIELD_LAND = /* @__PURE__ */ new Set(["pitch", "track"]);
var mix32 = (a, b, c = 0, d = 0) => {
	let x = Math.imul(a ^ 2654435769, 2246822507) ^ Math.imul(b + 1799596469, 3266489909) ^ Math.imul(c + 668265263, 374761393) ^ Math.imul(d + 461845907, 3432918353);
	x ^= x >>> 15;
	x = Math.imul(x, 739982445);
	x ^= x >>> 12;
	x = Math.imul(x, 695872825);
	x ^= x >>> 15;
	return x >>> 0;
};
var unit = (h, k) => (mix32(h, k * 40503 + 17) >>> 8) / 16777216;
var pick = (weights, r) => {
	let acc = 0;
	for (let i = 0; i < weights.length; i++) {
		acc += weights[i];
		if (r < acc) return i;
	}
	return weights.length - 1;
};
var hexRGB = (h) => {
	h = String(h || "#888888");
	return [
		parseInt(h.slice(1, 3), 16) / 255,
		parseInt(h.slice(3, 5), 16) / 255,
		parseInt(h.slice(5, 7), 16) / 255
	];
};
var num = (v, d) => Number.isFinite(+v) ? +v : d;
var COS_CORNER = Math.cos(20 * RAD);
function segX(ax, ay, bx, by, cx, cy, dx, dy) {
	const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy, den = rx * sy - ry * sx;
	if (Math.abs(den) < 1e-12) return -1;
	const qx = cx - ax, qy = cy - ay, t = (qx * sy - qy * sx) / den, s = (qx * ry - qy * rx) / den;
	return t >= 0 && t <= 1 && s >= 0 && s <= 1 ? t : -1;
}
function pathNear(px, py, G) {
	let d = Infinity, ux = 1, uy = 0;
	for (let s = 0; s < G.length; s += 4) {
		const ax = G[s], ay = G[s + 1], vx = G[s + 2] - ax, vy = G[s + 3] - ay, l2 = vx * vx + vy * vy, t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2)) : 0, dd = Math.hypot(px - ax - vx * t, py - ay - vy * t);
		if (dd < d) {
			d = dd;
			const l = Math.sqrt(l2) || 1;
			ux = vx / l;
			uy = vy / l;
		}
	}
	return {
		d,
		ux,
		uy
	};
}
function realCorners(ring) {
	const n = ring.length / 2, out = new Array(n);
	for (let i = 0; i < n; i++) {
		const k = (i + n - 1) % n, j = (i + 1) % n, x = ring[i * 2], y = ring[i * 2 + 1], dx1 = x - ring[k * 2], dy1 = y - ring[k * 2 + 1], dx2 = ring[j * 2] - x, dy2 = ring[j * 2 + 1] - y, l1 = Math.hypot(dx1, dy1), l2 = Math.hypot(dx2, dy2);
		out[i] = l1 > 0 && l2 > 0 && (dx1 * dx2 + dy1 * dy2) / (l1 * l2) < COS_CORNER;
	}
	return out;
}
function resolvePack(pack) {
	const B = pack.buildings || {}, D = pack.buildingDefaults || {}, C = pack.classification || {}, L = pack.lighting || {}, M = pack.modes || {}, LOD = pack.lod || {};
	const TB = pack.throughBuildings || {}, FF = pack.facadeFaces || {}, FT = FF.byType || {}, mScale = num(FT.office?.masonry?.windowScale, 1);
	const types = TYPES.map((t) => {
		const b = B[t] || {}, gf = b.groundFloor || {}, n = b.night || {}, roof = b.roof || {};
		return {
			key: t,
			floorM: num(b.floorM, 3.2),
			bayM: num(b.bayM, 3),
			winW: num(b.windowRatio?.[0], .5) * num(FF.windowScale?.[t], 1),
			winH: num(b.windowRatio?.[1], .5),
			pattern: PATTERNS[b.pattern] ?? 5,
			minPier: num(FF.minPierM?.[t], 0),
			facePolicy: FT[t] || null,
			groundM: num(gf.heightM, 3.5),
			groundGlass: num(gf.glassRatio, .5),
			groundColor: gf.colors || null,
			storefront: gf.storefrontLanduse || null,
			litRatio: num(n.litRatio, .3),
			groundLit: num(n.groundFloorLitRatio, n.litRatio ?? .3),
			tempW: n.temperatureWeights || [
				.5,
				.4,
				.1
			],
			litByLanduse: n.landuseLitRatio || null,
			wall: b.wall || {
				light: ["#bbbbbb"],
				dark: ["#555555"]
			},
			roof: roof.flat || {
				light: "#888888",
				dark: "#333333"
			},
			parapetM: num(roof.parapetM, .5),
			pitched: roof.pitched || null,
			panel: roof.panel || null,
			glass: b.glass || null,
			mullionM: num(b.mullionM, .12),
			beltEvery: num(b.beltEveryFloors, 0),
			beltM: num(b.beltHeightM, .35),
			balconyEvery: num(b.balconyEveryBays, 0),
			balconyBright: num(b.balconyBrightness, 1.07),
			spandrelM: num(b.spandrelM, 0),
			ribM: num(b.ribSpacingM, 0),
			baysPerGroup: b.baysPerGroup || null,
			awning: b.awning || null,
			setback: b.setback || null,
			mix: b.materialMix || null,
			roofVariants: roof.variants || null,
			roofVariantW: roof.variantWeights || null,
			nightEmission: num(n.emission, NaN),
			nightGroundEmission: num(n.groundFloorEmission, NaN),
			nightFloorMul: n.floorProbabilityMultiplier || null,
			nightWin: n.windowRatio || null,
			tiers: n.brightnessTiers || null,
			maxContig: num(n.maxContiguousLitBays, 0),
			articulation: b.articulation || null,
			dayReflection: b.dayReflection || null
		};
	});
	const eq = D.equipment || {}, lit = D.litWindows || {}, wp = D.waterproofRoof || {};
	const fams = pack.materialFamilies || null, A = pack.materialAssignment || {}, materials = [], famIndex = {};
	const at = (arr, v) => arr && arr.length ? arr[v % arr.length] : null;
	if (fams) for (const [key, f] of Object.entries(fams)) {
		const n = Math.max(1, f.wall?.light?.length || 1), fac = f.facade || {};
		famIndex[key] = {
			base: materials.length,
			n,
			weights: f.variantWeights || [
				.5,
				.3,
				.2
			],
			hasRoof: !!f.roof
		};
		for (let v = 0; v < n; v++) materials.push({
			family: key,
			kind: f.kind || "",
			wall: {
				light: at(f.wall.light, v),
				dark: at(f.wall.dark || f.wall.light, v)
			},
			glass: f.glass ? {
				light: at(f.glass.light, v),
				dark: at(f.glass.dark || f.glass.light, v)
			} : null,
			roof: f.roof ? {
				light: at(f.roof.light, v),
				dark: at(f.roof.dark || f.roof.light, v)
			} : null,
			pattern: fac.pattern && fac.pattern !== "type-default" ? PATTERNS[fac.pattern] ?? -1 : -1,
			winW: num(fac.windowRatio?.[0], 0) * (f.kind === "glass" ? 1 : mScale),
			winH: num(fac.windowRatio?.[1], 0),
			refl: num(fac.reflectionScale, .1),
			bayM: num(fac.bayM, 0),
			glassKind: f.kind === "glass"
		});
	}
	const wallWeights = D.wallWeights || [
		.4,
		.3,
		.2,
		.1
	];
	for (const T of types) {
		T.mats = [];
		if (fams && T.mix) for (const m of T.mix) {
			const F = famIndex[m.family];
			if (!F) continue;
			for (let v = 0; v < F.n; v++) T.mats.push([F.base + v, num(m.weight, 0) * num(F.weights[v], 0)]);
		}
		if (!T.mats.length) {
			const base = materials.length, cols = T.wall.light || ["#999999"], dcols = T.wall.dark || cols;
			for (let v = 0; v < 4; v++) materials.push({
				family: "type-" + T.key,
				kind: "",
				wall: {
					light: cols[Math.min(v, cols.length - 1)],
					dark: dcols[Math.min(v, dcols.length - 1)]
				},
				glass: null,
				roof: null,
				pattern: -1,
				winW: 0,
				winH: 0,
				refl: T.key === "office" ? .85 : .1,
				bayM: 0,
				glassKind: T.key === "office" && T.pattern === 3
			});
			T.mats = wallWeights.map((w, v) => [base + v, w]);
		}
		const sum = T.mats.reduce((a, m) => a + m[1], 0) || 1;
		for (const m of T.mats) m[1] /= sum;
		T.famFacade = String(A.facadePolicyByType?.[T.key] || "").startsWith("use-family");
	}
	const pierBay = (bay, pattern, winW, pier) => pattern === 3 || pattern < 0 ? bay : Math.max(bay, pier / Math.max(.05, 1 - winW));
	for (const T of types) T.bayEff = pierBay(T.bayM, T.pattern, T.winW, T.minPier);
	const officeT = types.find((T) => T.key === "office") || types[0];
	for (const m of materials) m.bayEff = pierBay(m.bayM || officeT.bayM, m.pattern, m.winW || officeT.winW, officeT.minPier);
	const roofs = materials.map((m) => m.roof);
	for (const T of types) {
		T.roofVarBase = roofs.length;
		const rv = T.roofVariants;
		for (let v = 0; v < 4; v++) roofs.push(rv ? {
			light: at(rv.light, v),
			dark: at(rv.dark || rv.light, v)
		} : null);
	}
	const waterSlot = roofs.length;
	roofs.push(wp.colors || {
		light: "#7D9282",
		dark: "#3A5047"
	});
	for (const T of types) {
		T.legacyRoofSlot = roofs.length;
		roofs.push(T.roof);
	}
	const litLand = types.flatMap((T) => Object.values(T.litByLanduse || {})).map((v) => Math.round(v * 255)).find((v) => v > 0) ?? 0;
	return {
		materials,
		famIndex,
		roofs,
		waterSlot,
		useLook: pack.useLook === true,
		doors: pack.groundDoors === true,
		litLand,
		variantSalt: num(A.variantSeedSalt, 173),
		roofSalt: num(A.roofSeedSalt, 431),
		roofPriority: A.roofPriority || [
			"waterproof-subset",
			"type-roof-variants",
			"family-roof",
			"legacy-flat"
		],
		roofPriorityByType: A.roofPriorityByType || {},
		floorsPerRow: num(D.floorsPerWindowRow, 1),
		lodPx: [num(D.windowBandMinPx, .65), num(D.windowCellMinPx, 1.25)],
		pack,
		types,
		byKey: Object.fromEntries(types.map((t, i) => [t.key, i])),
		rules: C.rules || [],
		minH: num(C.minimumHeightM, 3),
		missingH: num(C.missingHeightM, 9),
		merged: C.mergedLowrise || {
			maxHeightM: 15,
			areaGreaterThanM2: 1200
		},
		equalAreaPriority: C.equalAreaPriority || [],
		landuseAliases: {
			...LANDUSE_ALIASES,
			...C.landuseAliases || {}
		},
		wallWeights,
		parapetT: num(D.parapetThicknessM, .18),
		edgeClear: num(D.roofEquipmentEdgeClearanceM, .6),
		glass: D.glass || {
			light: "#52696C",
			dark: "#1B2B33"
		},
		lit: {
			colors: (lit.colors || [
				"#FFD59A",
				"#FFE7BD",
				"#DDEAF0"
			]).map(hexRGB),
			emission: num(lit.emission, .7),
			groundEmission: num(lit.groundFloorEmission, .9),
			floorMul: lit.floorProbabilityMultiplier || [.65, 1.2]
		},
		equip: {
			minZoom: num(eq.minZoom, 16),
			minH: num(eq.minHeightM, 12),
			minA: num(eq.minAreaM2, 120),
			penthouseArea: eq.penthouseAreaRatio || [.04, .07],
			penthouseH: num(eq.penthouseHeightM, 1.8),
			hvacCount: eq.hvacCount || [1, 3],
			hvacSize: eq.hvacSizeM || [
				1.6,
				1,
				.9
			],
			colors: eq.colors || {
				light: "#A7ADA5",
				dark: "#4D5C59"
			}
		},
		signs: pack.signs || null,
		hanok: pack.hanok || null,
		race: pack.race || null,
		nation: pack.nation || null,
		waterproof: {
			maxH: num(wp.maxHeightM, 15),
			p: num(wp.probability, .35),
			colors: wp.colors || {
				light: "#7D9282",
				dark: "#3A5047"
			}
		},
		light: L.light || {
			ambient: .64,
			directional: .36,
			color: "#FFF1D8",
			maxSideDarken: .2,
			maxRoofBrighten: .08
		},
		dark: L.dark || {
			ambient: .72,
			directional: .28,
			color: "#BCD0D6"
		},
		ao: L.ao || {
			opacity: .1,
			widthM: .5
		},
		refSun: L.referenceSun || {
			azimuthDeg: 225,
			elevationDeg: 42
		},
		modes: M,
		lod: {
			equipment: LOD.roofEquipment || [16, 16.5],
			windows: LOD.windows || [15, 16]
		},
		faces: {
			gap: num(FF.neighbourGapM, 3),
			open: num(FF.openDistanceM, 8),
			minFace: num(FF.minFaceWidthM, 6),
			slab: num(FF.slabAspect, 1.5),
			primaryOnlyMaxA: num(FF.primaryOnlyMaxAreaM2, 600)
		},
		xray: (() => {
			const X = pack.xray || {};
			return {
				alpha: num(X.alpha, .3),
				edgeAlpha: num(X.edgeAlpha, .75),
				edgePx: num(X.edgePx, 1.5),
				featherPx: num(X.featherPx, 24),
				fadeMs: num(X.fadeMs, 200),
				maxTargets: Math.max(1, num(X.maxTargets, 48)),
				pieceM: Math.max(5, num(X.pieceM, 30)),
				platformMarginM: num(X.platformMarginM, 4),
				platformBelowM: num(X.platformBelowM, 2.5),
				platformAboveM: num(X.platformAboveM, 6),
				trainHalfWidthM: num(X.trainHalfWidthM, 3),
				trainBelowM: num(X.trainBelowM, 1),
				trainAboveM: num(X.trainAboveM, 4.5),
				trains: X.trains !== false,
				on: pack.xray !== null
			};
		})(),
		through: {
			railM: num(TB.railHeightM, num(pack.viaduct?.railHeightM, 11)),
			below: num(TB.bandBelowM, 2),
			above: num(TB.bandAboveM, 4.6),
			glass: TB.glass || {},
			frame: TB.frame || {},
			inside: TB.insideLight || {},
			mullEvery: Math.max(.3, num(TB.mullionEveryM, 1.5)),
			mull: num(TB.mullionM, .08),
			portalHalf: Math.max(1, num(TB.portalHalfM, 12)),
			near: Math.max(0, num(TB.alongsideM, 8)),
			skyMix: num(TB.skyMix, .4),
			insideMix: num(TB.insideMix, .3),
			nightEmission: num(TB.nightEmission, 1.7),
			depthOpen: TB.depthOpen !== false
		}
	};
}
function classifyBuilding(info, P) {
	const H = info.heightM, A = info.areaM2, L = info.landuse || "unknown";
	let type = "shop";
	for (const r of P.rules) {
		if (r.landuse && !r.landuse.includes(L)) continue;
		if (r.excludedLanduse && r.excludedLanduse.includes(L)) continue;
		if (r.minHeightM != null && H < r.minHeightM) continue;
		if (r.maxHeightM != null && H > r.maxHeightM) continue;
		if (r.minAreaM2 != null && A < r.minAreaM2) continue;
		if (r.maxAreaM2 != null && A > r.maxAreaM2) continue;
		type = r.type;
		break;
	}
	const m = P.merged, mergedLowrise = H <= num(m.maxHeightM, 15) && A > num(m.areaGreaterThanM2, 1200);
	return {
		type,
		mergedLowrise
	};
}
var DEPTH_CLASS = {
	PLAIN: 0,
	EQUIP: 1,
	AWNING: 2,
	SIGN: 3,
	LETTERS: 4,
	HALL: 5
};
var DEPTH_H_MAX = 8191;
function depthMesh(bytes, idx, chunks) {
	const W = 8, D = 5, U = new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4), n = U.length / W;
	let out = new Uint32Array(n * D);
	const local = new Uint32Array(idx.length), base = [];
	let used = 0, wide = false;
	let bits = 4;
	while (1 << bits < n * 2) bits++;
	const table = new Int32Array(1 << bits), mask = table.length - 1, slots = [], map = new Int32Array(n).fill(-1), touched = [];
	for (const c of chunks) {
		const first = used;
		base.push(first);
		for (let i = c.i0; i < c.i1; i++) {
			const v = idx[i];
			let to = map[v];
			if (to < 0) {
				const o = v * W, b = v * 32, kind = bytes[b + 15], top = bytes[b + 31], H = Math.min(DEPTH_H_MAX, bytes[b + 30] + top % (top >= 128 ? 64 : 128) * 256);
				let cls = DEPTH_CLASS.PLAIN, cell = 0;
				if (kind === KIND.EQUIP || kind === KIND.AWNING) {
					cls = kind === KIND.EQUIP ? DEPTH_CLASS.EQUIP : DEPTH_CLASS.AWNING;
					cell = U[o + 4];
				} else if (kind === KIND.SIGN) {
					cls = bytes[b + 20] >= 5 ? DEPTH_CLASS.LETTERS : DEPTH_CLASS.SIGN;
					cell = bytes[b + 29];
				} else if (kind === KIND.HALL) {
					cls = DEPTH_CLASS.HALL;
					cell = bytes[b + 26] | bytes[b + 27] << 8;
				}
				const x = U[o], y = U[o + 1], z = U[o + 2], pack = (bytes[b + 24] | bytes[b + 25] << 8 | H << 16 | cls << 29) >>> 0;
				let h = Math.imul(x, 2654435761) ^ Math.imul(y, 2246822519) ^ Math.imul(z, 3266489917) ^ Math.imul(cell, 668265263) ^ Math.imul(pack, 374761393);
				h = Math.imul(h ^ h >>> 15, 739982445);
				h = (h ^ h >>> 13) & mask;
				for (;; h = h + 1 & mask) {
					const at = table[h] - 1;
					if (at < 0) {
						if ((used + 1) * D > out.length) {
							const more = new Uint32Array(out.length * 2 + D);
							more.set(out);
							out = more;
						}
						to = used++;
						table[h] = to + 1;
						slots.push(h);
						const q = to * D;
						out[q] = x;
						out[q + 1] = y;
						out[q + 2] = z;
						out[q + 3] = cell;
						out[q + 4] = pack;
						break;
					}
					const q = at * D;
					if (out[q] === x && out[q + 1] === y && out[q + 2] === z && out[q + 3] === cell && out[q + 4] === pack) {
						to = at;
						break;
					}
				}
				map[v] = to;
				touched.push(v);
			}
			local[i] = to - first;
		}
		if (used - first > 65535) wide = true;
		for (const h of slots) table[h] = 0;
		slots.length = 0;
		for (const v of touched) map[v] = -1;
		touched.length = 0;
	}
	return {
		verts: out.slice(0, used * D),
		idx: wide ? local : Uint16Array.from(local),
		base
	};
}
var INST_STRIDES = {
	skirt: 32,
	roof: 64,
	box: 40
};
var MODEL_REACH = 1.5;
function packModels(recs, side, mpu, top) {
	if (!recs || !recs.length) return null;
	const slot = (v) => Math.max(0, Math.min(15, Math.floor(v / side * 16))), cellAt = new Map(recs.map((r) => [r, slot(r[1]) + 16 * slot(r[2])]));
	recs.sort((a, b) => a[0] - b[0] || cellAt.get(a) - cellAt.get(b));
	const buf = /* @__PURE__ */ new ArrayBuffer(recs.length * 40), f = new Float32Array(buf), u8 = new Uint8Array(buf), groups = [], cells = [], ids = /* @__PURE__ */ new Map(), parts = [];
	recs.forEach((r, i) => {
		const o = i * 40;
		for (let k = 0; k < 8; k++) f[o / 4 + k] = r[1 + k];
		for (let k = 0; k < 8; k++) u8[o + 32 + k] = r[9 + k];
		if (!groups.length || groups[groups.length - 1][0] !== r[0]) {
			groups.push([
				r[0],
				i,
				0
			]);
			parts.push([]);
		}
		groups[groups.length - 1][2]++;
		const key = cellAt.get(r);
		let id = ids.get(key);
		if (id === void 0) {
			ids.set(key, id = cells.length);
			cells.push({
				a: 0,
				b: 0,
				x0: Infinity,
				y0: Infinity,
				x1: -Infinity,
				y1: -Infinity,
				zmax: 0
			});
		}
		const reach = (Math.hypot(r[6], r[7]) * MODEL_REACH + CELL_PAD_M) * mpu;
		growCell(cells[id], r[1] - reach, r[2] - reach, r[1] + reach, r[2] + reach, r[3] + top(r[0]) * r[8] + CELL_PAD_M);
		const part = parts[parts.length - 1];
		if (part.length && part[part.length - 3] === id) part[part.length - 1]++;
		else part.push(id, i, 1);
	});
	return {
		data: u8,
		groups,
		cells,
		parts
	};
}
var CELL_MIN = 300;
var CELL_PAD_M = 2;
function cellOrder(n, min, base, step, box, xy) {
	const side = n < min ? 1 : 4, kx = side / (box[2] - box[0] || 1), ky = side / (box[3] - box[1] || 1), top = side - 1;
	const slots = new Uint8Array(n), counts = new Uint32Array(side * side);
	if (side > 1) for (let i = 0; i < n; i++) {
		const x = Math.floor((xy[i * 2] - box[0]) * kx), y = Math.floor((xy[i * 2 + 1] - box[1]) * ky);
		counts[slots[i] = (x < 0 ? 0 : x > top ? top : x) + side * (y < 0 ? 0 : y > top ? top : y)]++;
	}
	else counts[0] = n;
	const starts = new Uint32Array(side * side), cells = [], bySlot = [];
	let q = 0;
	for (let k = 0; k < counts.length; k++) {
		const count = counts[k];
		starts[k] = q;
		if (!count) continue;
		const c = {
			a: base + q * step,
			b: base + (q += count) * step,
			x0: Infinity,
			y0: Infinity,
			x1: -Infinity,
			y1: -Infinity,
			zmax: 0
		};
		cells.push(c);
		bySlot[k] = c;
	}
	return {
		slots,
		starts,
		cells,
		bySlot
	};
}
function padCells(cells, pad) {
	for (const c of cells) {
		c.x0 -= pad;
		c.y0 -= pad;
		c.x1 += pad;
		c.y1 += pad;
		c.zmax += CELL_PAD_M;
	}
	return cells;
}
function growCell(c, x0, y0, x1, y1, z) {
	if (x0 < c.x0) c.x0 = x0;
	if (x1 > c.x1) c.x1 = x1;
	if (y0 < c.y0) c.y0 = y0;
	if (y1 > c.y1) c.y1 = y1;
	if (z > c.zmax) c.zmax = z;
}
var Writer = class {
	constructor() {
		this.cap = 32768;
		this.buf = /* @__PURE__ */ new ArrayBuffer(this.cap * 32);
		this.view();
		this.n = 0;
		this.kind = 0;
		this.nx = 0;
		this.ny = 0;
		this.nz = 1;
		this.w = [
			0,
			0,
			0,
			0
		];
		this.b = [
			0,
			0,
			0,
			0
		];
		this.m = [
			0,
			0,
			0,
			0
		];
		this.keepLow = 0;
	}
	view() {
		this.f = new Float32Array(this.buf);
		this.u8 = new Uint8Array(this.buf);
		this.i8 = new Int8Array(this.buf);
	}
	grow() {
		const nb = /* @__PURE__ */ new ArrayBuffer(this.cap * 2 * 32);
		new Uint8Array(nb).set(this.u8);
		this.buf = nb;
		this.cap *= 2;
		this.view();
	}
	normal(nx, ny, nz) {
		this.nx = nx;
		this.ny = ny;
		this.nz = nz;
	}
	v(x, y, z, u) {
		if (this.n >= this.cap) this.grow();
		const i = this.n++, f = i * 8, o = i * 32;
		this.f[f] = x;
		this.f[f + 1] = y;
		this.f[f + 2] = z;
		this.f[f + 4] = u;
		this.i8[o + 12] = Math.round(this.nx * 127);
		this.i8[o + 13] = Math.round(this.ny * 127);
		this.i8[o + 14] = Math.round(this.nz * 127);
		this.i8[o + 15] = this.kind;
		const u8 = this.u8;
		u8[o + 20] = this.w[0];
		u8[o + 21] = this.w[1];
		u8[o + 22] = this.w[2];
		u8[o + 23] = this.w[3];
		u8[o + 24] = this.b[0];
		u8[o + 25] = this.b[1];
		u8[o + 26] = this.b[2];
		u8[o + 27] = this.b[3];
		u8[o + 28] = this.m[0];
		u8[o + 29] = this.m[1];
		u8[o + 30] = this.m[2];
		u8[o + 31] = this.m[3] | this.keepLow;
		return i;
	}
	bytes() {
		return this.u8.subarray(0, this.n * 32);
	}
};
var insideRings = (x, y, rings) => rings.reduce((inside, ring) => inside !== pointInRing(x, y, ring), false);
function insideArea(px, py, area) {
	let inside = false;
	for (let i = 0, j = area.length - 2; i < area.length; j = i, i += 2) {
		const xi = area[i], yi = area[i + 1], xj = area[j], yj = area[j + 1];
		if (yi > py !== yj > py && px < (xj - xi) * (py - yi) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}
var TileBuilder = class {
	constructor(src, P, opts) {
		this.src = src;
		this.P = P;
		this.opts = opts;
		this.E = src.extent || 4096;
		this.through = opts.through || null;
		const n = 2 ** src.z, lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * src.y / n))) + Math.atan(Math.sinh(Math.PI * (1 - 2 * (src.y + 1) / n)))) / 2;
		this.unit = 1 / n / this.E;
		this.mpu = 1 / (EARTH * Math.cos(lat));
		this.mPerUnit = this.unit / this.mpu;
		this.ox = src.x / n;
		this.oy = src.y / n;
		this.wox = (this.ox - G[0]) * S;
		this.woy = (this.oy - G[1]) * S;
		this.W = new Writer();
		this.chunks = [];
		for (let i = 0; i < 16; i++) this.chunks.push({
			lo: [],
			walls: [],
			hi: [],
			inst: {
				skirt: [],
				roof: [],
				box: []
			},
			instFar: {
				skirt: [],
				roof: [],
				box: []
			},
			reach: {
				skirt: [],
				roof: [],
				box: []
			},
			reachFar: {
				skirt: [],
				roof: [],
				box: []
			},
			x0: Infinity,
			y0: Infinity,
			x1: -Infinity,
			y1: -Infinity,
			zmax: 0,
			n: 0
		});
		this.zmax = 0;
		this.count = 0;
		this.fi = 0;
		this.polys = null;
		this.pi = 0;
		this.landuse = null;
		this.done = false;
		this.seen = /* @__PURE__ */ new Set();
		this.hasUse = false;
		this.names = [];
		this.schools = /* @__PURE__ */ new Map();
		this.schoolRings = /* @__PURE__ */ new Map();
		this.fronts = /* @__PURE__ */ new Map();
		this.items = [];
		this.blockers = [];
		this.ei = 0;
		this.grid = null;
		this.modelTops = null;
		this.models = null;
		this.marks = [...LANDMARKS, ...(P.pack?.landmarkHide || []).map((h) => ({
			lngLat: h.lngLat,
			hide: h
		}))].map((L) => {
			const [mx, my] = landmarkMerc(L);
			return {
				x: (mx - this.ox) / this.unit,
				y: (my - this.oy) / this.unit,
				r: L.hide.radiusM / this.mPerUnit,
				minH: L.hide.minH,
				area: L.hide.area?.flatMap(([lng, lat]) => {
					const [ax, ay] = landmarkMerc({ lngLat: [lng, lat] });
					return [(ax - this.ox) / this.unit, (ay - this.oy) / this.unit];
				}),
				keep: "keep" in L.hide ? L.hide.keep?.map(([lng, lat]) => {
					const [kx, ky] = landmarkMerc({ lngLat: [lng, lat] });
					return [(kx - this.ox) / this.unit, (ky - this.oy) / this.unit];
				}) : void 0
			};
		}).filter((m) => m.x > -m.r - this.E && m.x < 2 * this.E + m.r && m.y > -m.r - this.E && m.y < 2 * this.E + m.r);
	}
	landmarkPart(flat, H) {
		let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
		for (const a of flat) for (let i = 0; i < a.length; i += 2) {
			if (a[i] < x0) x0 = a[i];
			if (a[i] > x1) x1 = a[i];
			if (a[i + 1] < y0) y0 = a[i + 1];
			if (a[i + 1] > y1) y1 = a[i + 1];
		}
		const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
		return this.marks.some((m) => H >= m.minH && (m.area ? insideArea(cx, cy, m.area) && !m.keep?.some(([kx, ky]) => kx >= x0 && kx <= x1 && ky >= y0 && ky <= y1 && insideRings(kx, ky, flat)) : Math.hypot(cx - m.x, cy - m.y) < m.r && Math.max(x1 - x0, y1 - y0) < 2.5 * m.r));
	}
	overPassage(outer) {
		const pts = this.src.passages;
		if (!pts) return false;
		const [x0, y0, x1, y1] = bbox(outer);
		let hits = 0;
		for (let i = 0; i < pts.length; i += 2) {
			const x = pts[i], y = pts[i + 1];
			if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && pointInRing(x, y, outer) && ++hits >= PASSAGE_HITS) return true;
		}
		return false;
	}
	step(budget) {
		const t0 = performance.now(), bl = this.src.buildings;
		if (!this.landuse) this.landuse = this.readLanduse();
		if (!bl) {
			this.done = true;
			return true;
		}
		while (this.fi < bl.length) {
			if (!this.polys) {
				const f = bl.feature(this.fi), p = f.properties || {};
				if (p.hide_3d === true || p.hide_3d === "true") {
					this.fi++;
					continue;
				}
				let rings;
				try {
					rings = f.loadGeometry();
				} catch {
					this.fi++;
					continue;
				}
				const flat = rings.map((r) => {
					const a = new Array(r.length * 2);
					for (let i = 0; i < r.length; i++) {
						a[i * 2] = r[i].x;
						a[i * 2 + 1] = r[i].y;
					}
					return a;
				});
				if (this.marks.length && this.landmarkPart(flat, buildingHeightM(p) || 0)) {
					this.fi++;
					continue;
				}
				this.polys = classifyRings(flat);
				this.pi = 0;
				if (this.P.useLook && p.use != null && p.use !== "") this.hasUse = true;
				const id = f.id ?? 0;
				this.cur = {
					idLo: id >>> 0,
					idHi: Math.floor(id / 4294967296) >>> 0,
					H: buildingHeightM(p),
					minH: buildingBaseM(p),
					use: this.P.useLook ? useGroup(p.use, p.floors) : null,
					floors: Math.min(255, Math.max(0, Math.round(Number(p.floors) || 0))),
					name: this.P.useLook && typeof p.name === "string" && p.name ? p.name : null,
					nbhd: this.P.useLook && nbhdUse(p.use)
				};
			}
			while (this.pi < this.polys.length) {
				const poly = this.polys[this.pi++];
				if (this.marks.length && this.landmarkPart([poly.outer, ...poly.holes], num(this.cur.H, 0))) continue;
				try {
					this.prepare(poly);
				} catch (e) {
					this.warn(e);
				}
				if (performance.now() - t0 > budget) return false;
			}
			this.polys = null;
			this.fi++;
			if (performance.now() - t0 > budget) return false;
		}
		if (!this.grid) {
			this.resolveOverlaps();
			this.indexEdges();
			if (performance.now() - t0 > budget) return false;
		}
		while (this.ei < this.items.length) {
			const it = this.items[this.ei++];
			if (it.drop) continue;
			try {
				this.building(it);
			} catch (e) {
				this.warn(e);
			}
			if (performance.now() - t0 > budget) return this.ei >= this.items.length ? this.done = true : false;
		}
		this.done = true;
		return true;
	}
	warn(e) {
		if (!this.warned) {
			this.warned = true;
			console.warn("city-build: building failed", e);
		}
	}
	readLanduse() {
		const out = [], lu = this.src.landuse;
		if (!lu) return out;
		const A = this.P.landuseAliases;
		for (let i = 0; i < lu.length; i++) {
			const f = lu.feature(i), cls = A[f.properties?.class] || f.properties?.class;
			if (!cls) continue;
			let rings;
			try {
				rings = f.loadGeometry();
			} catch {
				continue;
			}
			for (const poly of classifyRings(rings.map((r) => {
				const a = [];
				for (const p of r) a.push(p.x, p.y);
				return a;
			}))) out.push({
				cls,
				outer: poly.outer,
				holes: poly.holes,
				bbox: bbox(poly.outer),
				area: poly.area2 / 2
			});
		}
		return out;
	}
	landuseAt(x, y) {
		let best = null;
		for (const l of this.landuse) {
			const b = l.bbox;
			if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
			if (!pointInPolygon(x, y, l.outer, l.holes)) continue;
			if (!best || l.area < best.area - 1e-6 || Math.abs(l.area - best.area) <= 1e-6 && this.priority(l.cls) < this.priority(best.cls)) best = l;
		}
		return best ? best.cls : "unknown";
	}
	priority(cls) {
		const i = this.P.equalAreaPriority.indexOf(cls);
		return i < 0 ? 99 : i;
	}
	seedOf(ring, clipped) {
		const E = this.E, bx = this.src.x * E, by = this.src.y * E;
		let kx = Infinity, ky = Infinity;
		for (let i = 0; i < ring.length; i += 2) {
			const x = ring[i], y = ring[i + 1];
			if (clipped && !(x <= 0 || x >= E || y <= 0 || y >= E)) continue;
			if (x < kx || x === kx && y < ky) {
				kx = x;
				ky = y;
			}
		}
		if (kx === Infinity) {
			kx = ring[0];
			ky = ring[1];
		}
		return mix32(this.cur.idLo, this.cur.idHi, Math.round((bx + kx) * 4), Math.round((by + ky) * 4));
	}
	prepare(poly) {
		const E = this.E, P = this.P, cur = this.cur;
		let outer = poly.outer, holes = poly.holes, clipped = false;
		const raw = poly.outer;
		const bb = bbox(outer);
		const school = schoolSignName(cur.name);
		if (school && raw.length >= 6) this.pickSchool(school, raw, this.canSign(raw, cur.H));
		if (bb[2] <= 0 || bb[0] >= E || bb[3] <= 0 || bb[1] >= E) {
			if (raw.length >= 6) this.blockers.push({
				ring: raw,
				item: -1
			});
			return;
		}
		if (!ringInBox(outer, 0, 0, E, E)) {
			outer = clipRing(outer, 0, 0, E, E);
			clipped = true;
			if (outer.length < 6) return;
			holes = holes.filter((h) => ringInBox(h, 0, 0, E, E));
		} else outer = simplifyRing(outer, .05);
		if (outer.length < 6) return;
		if (signedArea2(outer) < 0) return;
		holes = holes.map((h) => simplifyRing(h, .05)).filter((h) => h.length >= 6);
		const m2 = this.mPerUnit * this.mPerUnit, A = (Math.abs(signedArea2(outer)) / 2 - holes.reduce((s, h) => s + area(h), 0)) * m2;
		if (A < 4) return;
		const squeeze = P.pack?.village?.squeeze, H = squeezeHeight(Math.max(P.minH, Number.isFinite(cur.H) ? cur.H : P.missingH), squeeze);
		let minH = Math.min(squeezeHeight(cur.minH, squeeze), H - .5);
		if (P.pack?.passageLift && H >= PASSAGE_CLEAR_M + 3 && this.overPassage(outer)) minH = Math.max(minH, PASSAGE_CLEAR_M);
		const [ix, iy] = interiorPoint(outer, holes), landuse = this.landuseAt(ix, iy);
		const seed = this.seedOf(outer, clipped);
		const key = seed + ":" + H;
		if (this.seen.has(key)) return;
		this.seen.add(key);
		const item = this.items.length;
		this.items.push({
			item,
			outer,
			holes,
			clipped,
			A,
			H,
			minH,
			landuse,
			seed,
			ix,
			iy,
			idLo: cur.idLo,
			idHi: cur.idHi,
			use: cur.use,
			floors: cur.floors,
			name: cur.name,
			nbhd: cur.nbhd,
			unknownH: isLargeUnknownHeight(cur.H, area(raw) * m2),
			raw,
			rawHoles: poly.holes,
			fi: this.fi,
			ri: poly.idx
		});
		this.blockers.push({
			ring: raw,
			item
		});
	}
	schoolKey(raw) {
		const b = bbox(raw);
		return {
			area: Math.round(Math.abs(signedArea2(raw))),
			key: [b[0] + b[2], b[1] + b[3]]
		};
	}
	canSign(raw, h) {
		const S = this.P.signs, H = Math.max(this.P.minH, Number.isFinite(h) ? h : this.P.missingH);
		if (!S || H < num(S.minHeightM, 4) || H > num(S.maxHeightM, 32)) return false;
		return Math.abs(signedArea2(raw)) / 2 * this.mPerUnit * this.mPerUnit >= SCHOOL_FRONT_MIN_AREA_M2;
	}
	pickSchool(name, raw, sign) {
		const rings = this.schoolRings.get(name), one = {
			r: raw,
			sign
		};
		if (rings) rings.push(one);
		else this.schoolRings.set(name, [one]);
		const mine = this.schoolKey(raw), best = this.schools.get(name);
		if (!best || mine.area > best.area || mine.area === best.area && (mine.key[0] < best.key[0] || mine.key[0] === best.key[0] && mine.key[1] < best.key[1])) this.schools.set(name, mine);
	}
	resolveOverlaps() {
		const items = this.items, n = items.length, O = OVERLAP, mpu = this.mPerUnit;
		if (n < 2) return;
		const bb = items.map((it) => bbox(it.outer)), order = items.map((_, i) => i).sort((a, b) => bb[a][0] - bb[b][0]);
		const share = (s, g) => {
			const r = s.outer, m = r.length / 2, k = Math.max(1, Math.ceil(m / 16));
			let inn = 0, tot = 1;
			if (pointInPolygon(s.ix, s.iy, g.outer, g.holes)) inn++;
			for (let i = 0; i < m; i += k) {
				tot++;
				if (pointInPolygon(s.ix + (r[i * 2] - s.ix) * .8, s.iy + (r[i * 2 + 1] - s.iy) * .8, g.outer, g.holes)) inn++;
			}
			return inn / tot;
		};
		for (let oi = 0; oi < n; oi++) {
			const i = order[oi], A = bb[i];
			for (let oj = oi + 1; oj < n; oj++) {
				const j = order[oj], B = bb[j];
				if (B[0] >= A[2]) break;
				if (B[1] >= A[3] || B[3] <= A[1]) continue;
				const a = items[i], b = items[j];
				if (a.drop || b.drop) continue;
				const sa = a.A <= b.A, s = sa ? a : b, g = sa ? b : a, S = sa ? A : B, G = sa ? B : A;
				if ((Math.min(S[2], G[2]) - Math.max(S[0], G[0])) * (Math.min(S[3], G[3]) - Math.max(S[1], G[1])) < .1 * (S[2] - S[0]) * (S[3] - S[1])) continue;
				const sh2 = share(s, g);
				if (sh2 < O.touchShare) continue;
				const sameH = Math.abs(s.H - g.H) < .05 && Math.abs(s.minH - g.minH) < .05;
				if (sameH && sh2 >= O.redundantShare) {
					s.drop = true;
					continue;
				}
				if (sh2 >= O.nestedShare) {
					(s.containers ||= /* @__PURE__ */ new Set()).add(g.item);
					s.depth = (s.depth || 0) + 1;
				}
				if (sameH) s.lower = (s.lower || 0) + 1;
			}
		}
		for (const it of items) {
			if (it.drop || !(it.depth || it.lower)) continue;
			if (it.depth && !it.clipped) {
				const r = insetRing(it.outer, O.insetM * it.depth / mpu);
				if (r && r.length >= 6 && signedArea2(r) > 0) it.outer = r;
			}
			if (it.lower) {
				it.H = Math.max(this.P.minH * .5, it.H - O.lowerM * it.lower);
				it.minH = Math.min(it.minH, it.H - .5);
			}
		}
	}
	indexEdges() {
		const cell = this.cell = 8 / this.mPerUnit, g = this.grid = /* @__PURE__ */ new Map(), off = this.goff = this.E;
		for (const { ring, item } of this.blockers) {
			const n = ring.length / 2;
			for (let i = 0; i < n; i++) {
				const j = (i + 1) % n, ax = ring[i * 2], ay = ring[i * 2 + 1], bx = ring[j * 2], by = ring[j * 2 + 1];
				if (ax === bx && ay === by) continue;
				const x0 = Math.floor((Math.min(ax, bx) + off) / cell), x1 = Math.floor((Math.max(ax, bx) + off) / cell), y0 = Math.floor((Math.min(ay, by) + off) / cell), y1 = Math.floor((Math.max(ay, by) + off) / cell);
				for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
					const k = cx * 65536 + cy;
					let a = g.get(k);
					if (!a) g.set(k, a = []);
					a.push(item, ax, ay, bx, by);
				}
			}
		}
		this.blockers = null;
	}
	faceOpen(item, ax, ay, bx, by, nx, ny, ignore = null) {
		const F = this.P.faces, mpu = this.mPerUnit, D = F.open / mpu, gap = F.gap / mpu, len = Math.hypot(bx - ax, by - ay), k = Math.max(1, Math.min(6, Math.ceil(len * mpu / 4)));
		const g = this.grid, cell = this.cell, off = this.goff, eps = .02 / mpu;
		let abut = 0, near = 0;
		const ds = [];
		for (let s = 0; s < k; s++) {
			const t = (s + .5) / k, px = ax + (bx - ax) * t + nx * eps, py = ay + (by - ay) * t + ny * eps, qx = px + nx * D, qy = py + ny * D;
			let best = Infinity;
			const x0 = Math.floor((Math.min(px, qx) + off) / cell), x1 = Math.floor((Math.max(px, qx) + off) / cell), y0 = Math.floor((Math.min(py, qy) + off) / cell), y1 = Math.floor((Math.max(py, qy) + off) / cell);
			for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
				const a = g.get(cx * 65536 + cy);
				if (!a) continue;
				for (let i = 0; i < a.length; i += 5) {
					if (a[i] === item || ignore && ignore.has(a[i])) continue;
					const ex = a[i + 3] - a[i + 1], ey = a[i + 4] - a[i + 2], den = nx * ey - ny * ex;
					if (Math.abs(den) < 1e-9) continue;
					const wx = a[i + 1] - px, wy = a[i + 2] - py, tt = (wx * ey - wy * ex) / den, ss = (wx * ny - wy * nx) / den;
					if (tt > 0 && tt < best && ss >= 0 && ss <= 1) best = tt;
				}
			}
			if (best <= gap) abut++;
			if (best <= D) near++;
			ds.push(best);
		}
		ds.sort((p, q) => p - q);
		return {
			abut: abut / k,
			near: near / k,
			dist: ds[ds.length >> 1] * mpu
		};
	}
	faceDensity(ctx, f, primary) {
		const F = this.P.faces;
		let pol = ctx.T.facePolicy;
		if (!pol) return "full";
		if (pol.glass !== void 0 || pol.masonry) {
			if (this.P.materials[ctx.mat].glassKind) return pol.glass || "full";
			pol = pol.masonry || pol;
		}
		if (f.abut >= .5) return pol.abutting || "blank";
		if (f.short && pol.shortFaces && pol.shortFaces !== "same") return pol.shortFaces;
		if (f.near >= .5) return pol.near || "full";
		if (pol.primaryOnly && ctx.A <= F.primaryOnlyMaxA && !primary) return "sparse";
		return pol.open || "full";
	}
	building(it) {
		if (this.P.hanok) return cityPart("hanok").building(this, it, unit);
		const E = this.E, P = this.P, { outer, holes, clipped, A, H, minH, landuse, seed, ix, iy } = it;
		const info = {
			heightM: H,
			areaM2: A,
			landuse,
			id: it.idLo + it.idHi * 4294967296,
			props: null
		};
		let est = classifyBuilding(info, P);
		if (this.opts.classify) {
			const t = this.opts.classify(info, est);
			if (t && P.byKey[t] != null) est = {
				...est,
				type: t
			};
		}
		const ti = P.byKey[est.type] ?? 2, T = P.types[ti];
		const mat = T.mats[pick(T.mats.map((m) => m[1]), unit(seed, P.variantSalt))][0];
		const W = this.W, storefront = T.storefront ? T.storefront.includes(landuse) : false;
		const litOverride = T.litByLanduse && T.litByLanduse[landuse] != null ? Math.round(T.litByLanduse[landuse] * 255) : 0;
		const litBit = litOverride && litOverride === P.litLand, storeys = litOverride && !litBit ? 0 : windowRows(it.floors, P.floorsPerRow);
		const Hq = Math.min(16383, Math.round(H * 10));
		const chunk = this.chunks[Math.min(3, Math.floor(ix / E * 4)) + 4 * Math.min(3, Math.floor(iy / E * 4))];
		const ctx = {
			outer,
			holes,
			A,
			H,
			minH,
			T,
			ti,
			seed,
			chunk,
			clipped,
			landuse,
			storefront,
			merged: est.mergedLowrise,
			mat,
			item: it.item,
			ignore: it.containers || null,
			floors: storeys,
			use: it.use,
			name: it.name,
			nbhd: it.nbhd,
			raw: it.raw
		};
		const obb = outer.length <= 400 ? orientedBox(outer) : null;
		ctx.slab = obb && obb.hh > 0 && obb.hw / obb.hh >= P.faces.slab ? {
			ux: obb.ux,
			uy: obb.uy
		} : null;
		ctx.roofSlot = this.roofSlotOf(ctx);
		const art = T.articulation;
		let crown = 0, crownInsets = null;
		if (art && !clipped && !holes.length && H >= num(art.minHeightM, 60)) {
			const r = unit(seed, 6), w = art.crownWeights || {
				flatBand: .5,
				insetCap: .3,
				steppedCap: .2
			};
			crown = r < num(w.flatBand, .5) ? 1 : r < num(w.flatBand, .5) + num(w.insetCap, .3) ? 2 : 3;
			const d = Math.min(1.2, num(art.maxInsetM, 1.2)) / this.mPerUnit;
			if (crown === 2) {
				const i1 = insetRing(outer, d) || insetRing(outer, d * .6);
				if (i1) crownInsets = [i1];
				else crown = 1;
			} else if (crown === 3) {
				const i1 = insetRing(outer, d * .5), i2 = i1 && insetRing(i1, d * .5);
				if (i2) crownInsets = [i1, i2];
				else crown = 1;
			}
		}
		let cwQ = 15;
		if (art && H >= num(art.minHeightM, 60)) {
			const corner = realCorners(outer), n = outer.length / 2;
			let per = 0, nc = 0;
			for (let i = 0; i < n; i++) {
				const j = (i + 1) % n;
				per += Math.hypot(outer[j * 2] - outer[i * 2], outer[j * 2 + 1] - outer[i * 2 + 1]);
				if (corner[i]) nc++;
			}
			per *= this.mPerUnit;
			const arr = (v, d) => {
				const a = (Array.isArray(v) ? v : [v]).map((x) => num(x, NaN)).filter(Number.isFinite);
				return a.length ? a : [d];
			};
			const beLo = Math.min(...arr(art.beltEveryFloors, 6)), bhHi = Math.max(...arr(art.beltHeightM, .55)), cwHi = Math.max(...arr(art.cornerWidthM, .65));
			const budget = num(art.maxAccentFacadeAreaRatio, 1) - bhHi / (Math.max(1, beLo) * T.floorM), use = nc * cwHi / Math.max(per, 1);
			cwQ = Math.round(Math.max(0, Math.min(1, budget / Math.max(use, 1e-6))) * 15);
		}
		const th = this.throughLevel(it);
		ctx.th = th && th.segs ? {
			segs: th.segs,
			half: P.through.portalHalf,
			near: P.through.near / this.mPerUnit,
			rq: Math.max(0, Math.min(63, Math.round((th.railM - RAIL_Q.base) / RAIL_Q.step)))
		} : null;
		W.b = [
			seed & 255,
			seed >>> 8 & 255,
			ti | crown << 3 | (T.famFacade ? 32 : 0),
			(est.mergedLowrise ? FLAG.MERGED : 0) | (storefront ? FLAG.STOREFRONT : 0) | cwQ << 4
		];
		W.m = storeys ? [
			mat,
			storeys,
			Hq & 255,
			Hq >>> 8 | 128 | (litBit ? 64 : 0)
		] : [
			mat,
			litOverride,
			Hq & 255,
			Hq >>> 8
		];
		W.keepLow = it.unknownH ? 64 : 0;
		this.count++;
		chunk.n++;
		if (P.race && cityPart("race").building(this, ctx, unit)) return;
		if (P.nation && cityPart("nation").building(this, ctx, unit)) return;
		if (this.gable(ctx)) return;
		if (P.pack.village) {
			this.villageHip(ctx);
			return;
		}
		if (crownInsets) {
			const tz = art.topZoneHeightRatio || [.06, .1], r0 = num(tz[0], .06), r1 = num(tz[1], .1);
			this.crown(ctx, crownInsets, Math.min(H * (r0 + (r1 - r0) * ((seed & 65535) % 5) / 4), num(art.maxTopZoneHeightM, 4.5)));
			return;
		}
		if (!art && this.setback(ctx)) return;
		this.wallsOf(ctx, outer, minH, H, true);
		for (const h of holes) this.wallsOf(ctx, h, minH, H, false);
		this.flatRoof(ctx, outer, holes, H, true);
		this.cutWalls(ctx);
		this.plant(ctx);
		this.awning(ctx);
		this.signs(ctx);
	}
	throughLevel(it) {
		const TH = this.through;
		if (!TH) return 0;
		const hit = (list) => {
			if (!list.length) return 0;
			let segs = null;
			for (const e of list) {
				const s = this.pathSegs(e);
				if (s) segs = segs ? segs.concat(s) : s;
			}
			return {
				railM: num(list[0].railM, this.P.through.railM),
				segs
			};
		};
		const byRing = TH.byRing || null, byId = TH.byId || TH;
		if (!it.idLo && !it.idHi) {
			const ring = it.raw || it.outer, holes = it.raw ? it.rawHoles : it.holes;
			return hit((this.throughHere ??= this.throughInTile(byId, byRing)).filter((h) => pointInPolygon(h.x, h.y, ring, holes)).map((h) => h.entry));
		}
		if (byRing && byRing.size) {
			const a = byRing.get(`${this.src.z}/${this.src.x}/${this.src.y}/${it.fi}/${it.ri}`);
			if (a) return hit(Array.isArray(a) ? a : [a]);
		}
		const list = byId && byId.size ? byId.get(it.idLo + it.idHi * 4294967296) : null;
		if (!list) return 0;
		const n = 2 ** this.src.z, E = this.E, ring = it.raw || it.outer, inside = [], near = [];
		for (const e of list) {
			const x = ((e.lng / 360 + .5) * n - this.src.x) * E, y = ((.5 - Math.log(Math.tan(Math.PI / 4 + e.lat * RAD / 2)) / (2 * Math.PI)) * n - this.src.y) * E;
			if (pointInPolygon(x, y, ring, [])) inside.push(e);
			else {
				const b = bbox(ring), m = 2 / this.mPerUnit;
				if (x >= b[0] - m && x <= b[2] + m && y >= b[1] - m && y <= b[3] + m) near.push(e);
			}
		}
		return hit(inside.length ? inside : near);
	}
	throughInTile(byId, byRing) {
		const n = 2 ** this.src.z, E = this.E, seen = /* @__PURE__ */ new Set(), out = [];
		const add = (entry) => {
			if (seen.has(entry)) return;
			seen.add(entry);
			const x = ((entry.lng / 360 + .5) * n - this.src.x) * E, y = ((.5 - Math.log(Math.tan(Math.PI / 4 + entry.lat * RAD / 2)) / (2 * Math.PI)) * n - this.src.y) * E;
			if (x > -E * .1 && x < E * 1.1 && y > -E * .1 && y < E * 1.1) out.push({
				x,
				y,
				entry
			});
		};
		for (const list of byId?.values() ?? []) for (const entry of list) add(entry);
		for (const value of byRing?.values() ?? []) for (const entry of Array.isArray(value) ? value : [value]) add(entry);
		return out;
	}
	pathSegs(e) {
		const p = e.path;
		if (!Array.isArray(p) || p.length < 2) return null;
		const n = 2 ** this.src.z, E = this.E, out = [];
		let px = 0, py = 0;
		for (let i = 0; i < p.length; i++) {
			const x = ((+p[i][0] / 360 + .5) * n - this.src.x) * E, y = ((.5 - Math.log(Math.tan(Math.PI / 4 + +p[i][1] * RAD / 2)) / (2 * Math.PI)) * n - this.src.y) * E;
			if (i) out.push(px, py, x, y);
			px = x;
			py = y;
		}
		return out.length ? out : null;
	}
	cutEdge(ax, ay, bx, by) {
		const E = this.E;
		return ax === bx && (ax <= 0 || ax >= E) || ay === by && (ay <= 0 || ay >= E);
	}
	wallsOf(ctx, ring, z0, z1, isOuter, solid = false) {
		const W = this.W, E = this.E, u = this.unit, mpu = this.mPerUnit, T = ctx.T, ch = ctx.chunk, n = ring.length / 2, corner = realCorners(ring), F = this.P.faces;
		const mat = this.P.materials[ctx.mat], bayM = T.famFacade && mat.bayEff ? mat.bayEff : T.bayEff;
		const faces = new Array(n);
		let prim = -1, primScore = -1;
		if (!solid) for (let i = 0; i < n; i++) {
			const j = (i + 1) % n, ax = ring[i * 2], ay = ring[i * 2 + 1], bx = ring[j * 2], by = ring[j * 2 + 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
			if (l < 1e-6 || this.cutEdge(ax, ay, bx, by)) continue;
			const f = this.faceOpen(ctx.item, ax, ay, bx, by, dy / l, -dx / l, ctx.ignore);
			f.short = ctx.slab ? Math.abs((dx * ctx.slab.ux + dy * ctx.slab.uy) / l) < .7071 : false;
			faces[i] = f;
			const score = (f.abut >= .5 ? 0 : f.near >= .5 ? 1 : 2) * 1e4 + l * mpu;
			if (score > primScore) {
				primScore = score;
				prim = i;
			}
		}
		W.kind = KIND.WALL;
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n, ax = ring[i * 2], ay = ring[i * 2 + 1], bx = ring[j * 2], by = ring[j * 2 + 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
			if (l < 1e-6) continue;
			const len = l * mpu, nx = dy / l, ny = -dx / l;
			const aEdge = ax <= 0 || ax >= E || ay <= 0 || ay >= E, bEdge = bx <= 0 || bx >= E || by <= 0 || by >= E;
			if (aEdge && bEdge && this.cutEdge(ax, ay, bx, by)) {
				if (!solid) (ctx.cuts ||= []).push(ax, ay, bx, by, z0);
				continue;
			}
			const absU0 = aEdge || bEdge;
			let bays = solid ? 0 : Math.max(1, Math.round(len / bayM));
			if (len < bayM * .55) bays = 0;
			const dens = faces[i] ? this.faceDensity(ctx, faces[i], i === prim) : "full";
			let cls = 0;
			if (dens === "blank") bays = 0;
			else if (bays > 0 && len < F.minFace) {
				bays = (dens !== "sparse" || i === prim) && len >= bayM * .8 ? 1 : 0;
				cls = 2;
			} else if (dens === "sparse") cls = 1;
			else if (dens === "single") cls = 2;
			let pieces = null;
			if (ctx.th) {
				const G = ctx.th.segs, hw = ctx.th.half / len;
				let lo = 2, hi = -1;
				for (let s = 0; s < G.length; s += 4) {
					const t = segX(ax, ay, bx, by, G[s], G[s + 1], G[s + 2], G[s + 3]);
					if (t >= 0) {
						lo = Math.min(lo, t - hw);
						hi = Math.max(hi, t + hw);
					}
				}
				if (ctx.th.near > 0) {
					const k = Math.max(2, Math.min(24, Math.ceil(len / 2))), ex = dx / l, ey = dy / l;
					for (let q = 0; q <= k; q++) {
						const t = q / k, r = pathNear(ax + dx * t, ay + dy * t, G);
						if (r.d <= ctx.th.near && Math.abs(r.ux * ex + r.uy * ey) >= .7) {
							lo = Math.min(lo, t - .5 / k);
							hi = Math.max(hi, t + .5 / k);
						}
					}
				}
				if (hi > lo) {
					const t0 = Math.max(0, lo), t1 = Math.min(1, hi);
					if (t0 <= .02 && t1 >= .98) pieces = [[
						0,
						1,
						true
					]];
					else {
						pieces = [];
						if (t0 > .02) pieces.push([
							0,
							t0,
							false
						]);
						pieces.push([
							t0,
							t1,
							true
						]);
						if (t1 < .98) pieces.push([
							t1,
							1,
							false
						]);
					}
				}
			}
			const split = !!pieces && pieces.length > 1, absU = absU0 || !!pieces;
			const flags = W.b[3], bz = W.b[2];
			W.b[3] = flags & ~(FLAG.ABS_U | FLAG.NO_AO) | (absU ? FLAG.ABS_U | FLAG.NO_AO : 0);
			let U0 = 0;
			if (absU) {
				const ex = dx / l, ey = dy / l, wx = this.wox + ax * u * S, wy = this.woy + ay * u * S;
				U0 = wx * ex + wy * ey;
			}
			W.normal(nx, ny, 0);
			const cornerBits = (corner[i] ? 64 : 0) | (corner[j] ? 128 : 0), eseed = mix32(ctx.seed, i, 3) & 15;
			for (const [t0, t1, hall] of pieces || [[
				0,
				1,
				false
			]]) {
				const pl = len * (t1 - t0);
				if (pl < .02) continue;
				const pb = split ? bays > 0 ? Math.max(1, Math.round(pl / bayM)) : 0 : bays, lq = Math.min(65535, Math.round(pl * 20));
				W.kind = hall ? KIND.HALL : KIND.WALL;
				if (pieces) {
					const rq = hall ? ctx.th.rq : 0;
					W.b[2] = bz & 63 | rq >> 4 << 6;
					W.b[3] = W.b[3] & 15 | (rq & 15) << 4;
				}
				W.w = [
					Math.min(255, pb),
					lq & 255,
					lq >>> 8,
					eseed | cls << 4 | (t0 <= 0 ? cornerBits & 64 : 0) | (t1 >= 1 ? cornerBits & 128 : 0)
				];
				const u0 = absU ? U0 + len * t0 : 0, u1 = absU ? U0 + len * t1 : pl;
				const X0 = (ax + dx * t0) * u, Y0 = (ay + dy * t0) * u, X1 = (ax + dx * t1) * u, Y1 = (ay + dy * t1) * u;
				const a0 = W.v(X0, Y0, z0, u0), b0 = W.v(X1, Y1, z0, u1), b1 = W.v(X1, Y1, z1, u1), a1 = W.v(X0, Y0, z1, u0);
				ch.walls.push(a0, b0, b1, a0, b1, a1);
				this.extend(ch, X0, Y0, X1, Y1, z1);
			}
			W.kind = KIND.WALL;
			W.b[3] = flags;
			W.b[2] = bz;
		}
	}
	cutWalls(ctx) {
		const c = ctx.cuts;
		if (!c) return;
		const W = this.W, u = this.unit, ch = ctx.chunk, top = ctx.roofZ ?? ctx.H;
		W.kind = KIND.WALL;
		W.w = [
			0,
			0,
			0,
			0
		];
		const flags = W.b[3];
		W.b[3] = flags | FLAG.NO_AO;
		for (let i = 0; i < c.length; i += 5) {
			const ax = c[i], ay = c[i + 1], bx = c[i + 2], by = c[i + 3], z0 = c[i + 4], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
			if (l < 1e-6) continue;
			W.normal(dy / l, -dx / l, 0);
			const a0 = W.v(ax * u, ay * u, z0, 0), b0 = W.v(bx * u, by * u, z0, 0), b1 = W.v(bx * u, by * u, top, 0), a1 = W.v(ax * u, ay * u, top, 0);
			ch.walls.push(a0, b0, b1, a0, b1, a1);
		}
		W.b[3] = flags;
		ctx.cuts = null;
	}
	addInst(ch, kind, rec, far, x0, y0, x1, y1, z) {
		(far ? ch.instFar : ch.inst)[kind].push(rec);
		(far ? ch.reachFar : ch.reach)[kind].push(x0, y0, x1, y1, z);
		this.extend(ch, x0, y0, x1, y1, z);
	}
	extend(ch, x0, y0, x1, y1, z) {
		if (x0 < ch.x0) ch.x0 = x0;
		if (x0 > ch.x1) ch.x1 = x0;
		if (x1 < ch.x0) ch.x0 = x1;
		if (x1 > ch.x1) ch.x1 = x1;
		if (y0 < ch.y0) ch.y0 = y0;
		if (y0 > ch.y1) ch.y1 = y0;
		if (y1 < ch.y0) ch.y0 = y1;
		if (y1 > ch.y1) ch.y1 = y1;
		if (z > ch.zmax) ch.zmax = z;
		if (z > this.zmax) this.zmax = z;
	}
	cap(list, outer, holes, z, kind, colourPick, axisAngle) {
		const tris = triangulate(outer, holes);
		if (tris.length) this.capWith(list, outer, holes, tris, z, kind, colourPick, axisAngle);
	}
	capWith(list, outer, holes, tris, z, kind, colourPick, axisAngle) {
		const W = this.W, u = this.unit, data = holes.length ? outer.concat(...holes) : outer, base = W.n;
		W.kind = kind;
		W.normal(0, 0, 1);
		W.w = [
			0,
			0,
			0,
			0
		];
		const m0 = W.m[0];
		W.m[0] = colourPick;
		for (let i = 0; i < data.length; i += 2) W.v(data[i] * u, data[i + 1] * u, z, axisAngle);
		W.m[0] = m0;
		for (let t = 0; t < tris.length; t += 3) {
			const a = tris[t], b = tris[t + 1], c = tris[t + 2];
			if ((data[b * 2] - data[a * 2]) * (data[c * 2 + 1] - data[a * 2 + 1]) - (data[b * 2 + 1] - data[a * 2 + 1]) * (data[c * 2] - data[a * 2]) > 0) list.push(base + a, base + b, base + c);
			else list.push(base + a, base + c, base + b);
		}
	}
	strip(list, a, b, z, kind, skip) {
		const W = this.W, u = this.unit, n = a.length / 2;
		if (b.length !== a.length) return;
		W.kind = kind;
		W.normal(0, 0, 1);
		W.w = [
			0,
			0,
			0,
			0
		];
		const base = W.n;
		for (let i = 0; i < n; i++) {
			W.v(a[i * 2] * u, a[i * 2 + 1] * u, z, 0);
			W.v(b[i * 2] * u, b[i * 2 + 1] * u, z, 0);
		}
		for (let i = 0; i < n; i++) {
			if (skip && skip[i]) continue;
			const j = (i + 1) % n, o0 = base + i * 2, o1 = base + j * 2, i0 = o0 + 1, i1 = o1 + 1;
			if ((a[j * 2] - a[i * 2]) * (b[j * 2 + 1] - a[i * 2 + 1]) - (a[j * 2 + 1] - a[i * 2 + 1]) * (b[j * 2] - a[i * 2]) > 0) list.push(o0, o1, i1, o0, i1, i0);
			else list.push(o0, i1, o1, o0, i0, i1);
		}
	}
	roofSlotOf(ctx) {
		const P = this.P, T = ctx.T, m = P.materials[ctx.mat];
		for (const step of P.roofPriorityByType[T.key] || P.roofPriority) if (step === "waterproof-subset") {
			if (ctx.H <= P.waterproof.maxH && unit(ctx.seed, 5) < P.waterproof.p) return P.waterSlot;
		} else if (step === "type-roof-variants") {
			if (T.roofVariants) return T.roofVarBase + pick(T.roofVariantW || [
				.25,
				.25,
				.25,
				.25
			], unit(ctx.seed, P.roofSalt));
		} else if (step === "family-roof") {
			if (m.roof) {
				const F = P.famIndex[m.family];
				return F.base + pick(F.weights, unit(ctx.seed, P.roofSalt));
			}
		} else if (step === "legacy-flat") return T.legacyRoofSlot;
		return T.legacyRoofSlot;
	}
	flatRoof(ctx, outer, holes, H, withParapet) {
		const P = this.P, T = ctx.T, ch = ctx.chunk, pick = ctx.roofSlot;
		const obb = outer.length <= 400 ? orientedBox(outer) : null, ang = obb ? obb.ang : 0;
		const bbx = bbox(outer);
		this.extend(ch, bbx[0] * this.unit, bbx[1] * this.unit, bbx[2] * this.unit, bbx[3] * this.unit, H);
		const tris = triangulate(outer, holes);
		if (!tris.length) {
			ctx.roofZ = H;
			return;
		}
		const lo0 = ch.lo.length;
		this.capWith(ch.lo, outer, holes, tris, H, KIND.ROOF, pick, ang);
		const p = T.parapetM, d = P.parapetT / this.mPerUnit, inset = withParapet && !this.opts.phone && p > 0 ? insetRing(outer, d) : null;
		if (!inset) {
			for (let i = lo0; i < ch.lo.length; i++) ch.hi.push(ch.lo[i]);
			ctx.roofZ = H;
			return;
		}
		const n = outer.length / 2, E = this.E, cut = new Array(n);
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n;
			cut[i] = this.cutEdge(outer[i * 2], outer[i * 2 + 1], outer[j * 2], outer[j * 2 + 1]);
		}
		for (let i = 0; i < n; i++) if (cut[i] || cut[(i + n - 1) % n]) {
			const x = outer[i * 2], y = outer[i * 2 + 1];
			if (x <= 0 || x >= E) inset[i * 2] = x;
			if (y <= 0 || y >= E) inset[i * 2 + 1] = y;
		}
		const innerHoles = holes.map((h) => insetRing(h, d, -1) || h);
		this.capWith(ch.hi, inset, innerHoles, tris, H - p, KIND.ROOF, pick, ang);
		ctx.roofZ = H - p;
		ctx.roofRing = inset;
		ctx.roofHoles = innerHoles;
		const W = this.W, u = this.unit;
		W.kind = KIND.PARAPET;
		W.w = [
			0,
			0,
			0,
			0
		];
		const flags = W.b[3];
		W.b[3] = flags | FLAG.NO_AO;
		const faces = (ring, skip) => {
			const n = ring.length / 2;
			for (let i = 0; i < n; i++) {
				if (skip && skip[i]) continue;
				const j = (i + 1) % n, ax = ring[i * 2], ay = ring[i * 2 + 1], bx = ring[j * 2], by = ring[j * 2 + 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
				if (l < 1e-6) continue;
				W.normal(-dy / l, dx / l, 0);
				const a0 = W.v(ax * u, ay * u, H - p, 0), b0 = W.v(bx * u, by * u, H - p, 0), b1 = W.v(bx * u, by * u, H, 0), a1 = W.v(ax * u, ay * u, H, 0);
				ch.hi.push(a0, b1, b0, a0, a1, b1);
			}
		};
		faces(inset, cut);
		for (const h of innerHoles) faces(h);
		this.strip(ch.hi, outer, inset, H, KIND.PARAPET, cut);
		holes.forEach((h, i) => {
			if (innerHoles[i] !== h) this.strip(ch.hi, h, innerHoles[i], H, KIND.PARAPET);
		});
		W.b[3] = flags;
	}
	gable(ctx) {
		const g = ctx.T.pitched;
		if (!g || ctx.clipped || ctx.merged || ctx.holes.length) return false;
		const [a0, a1] = g.areaM2 || [45, 180];
		if (ctx.H > num(g.maxHeightM, 9) || ctx.A < a0 || ctx.A > a1) return false;
		if (unit(ctx.seed, 2) >= num(g.probability, .2)) return false;
		let r = simplifyRing(ctx.outer, .35 / this.mPerUnit);
		if (r.length !== 8 && !g.boxFit) return false;
		const obb = orientedBox(r);
		if (!obb || obb.area * this.mPerUnit * this.mPerUnit > ctx.A * (g.boxFit || 1.15)) return false;
		if (r.length !== 8) r = boxRing(obb, r);
		const len = (i) => Math.hypot(r[(i + 1) % 4 * 2] - r[i * 2], r[(i + 1) % 4 * 2 + 1] - r[i * 2 + 1]);
		const longFirst = len(0) + len(2) >= len(1) + len(3), L = longFirst ? [0, 2] : [1, 3], Sh = longFirst ? [1, 3] : [0, 2];
		const H = ctx.H, village = !!this.P.pack.village, rise = village ? villageRise(H) : Math.min(num(g.riseMaxM, 2.2), H * num(g.riseHeightRatio, .2)), eave = H - rise, u = this.unit, W = this.W, ch = ctx.chunk;
		if (village && eave < ctx.minH + .5) return false;
		const pt = (i) => [r[i % 4 * 2], r[i % 4 * 2 + 1]];
		const mid = (i) => {
			const a = pt(i), b = pt(i + 1);
			return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
		};
		const R0 = mid(Sh[0]), R1 = mid(Sh[1]);
		this.wallsOf(ctx, r, ctx.minH, eave, true);
		W.kind = KIND.WALL;
		W.w = [
			0,
			0,
			0,
			0
		];
		const flags = W.b[3];
		W.b[3] = flags | FLAG.NO_AO;
		for (const si of Sh) {
			const a = pt(si), b = pt(si + 1), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ridge = mid(si);
			W.normal(dy / l, -dx / l, 0);
			const i0 = W.v(a[0] * u, a[1] * u, eave, 0), i1 = W.v(b[0] * u, b[1] * u, eave, 0), i2 = W.v(ridge[0] * u, ridge[1] * u, H, 0);
			ch.walls.push(i0, i1, i2);
		}
		W.b[3] = flags;
		if (village) {
			const half = Math.min(len(Sh[0]), len(Sh[1])) / 2, out = Math.min(VILLAGE_EAVE_M / this.mPerUnit, half * .4), wide = insetRing(r, out, -1);
			this.villageSlopes(ctx, wide || r, null, L, eave - (wide ? rise * out / half : 0), wide ? rise * out / half : 0);
			if (H > 24 && unit(ctx.seed, 9) < .6) this.villageFlag(ctx, (R0[0] + R1[0]) / 2, (R0[1] + R1[1]) / 2, H - .5);
			return true;
		}
		W.kind = KIND.PITCHED;
		W.m[0] = pick(g.weights || [
			.55,
			.3,
			.15
		], unit(ctx.seed, 6));
		for (const li of L) {
			const a = pt(li), b = pt(li + 1);
			const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
			const ra = d(a, R0) < d(a, R1) ? R0 : R1, rb = ra === R0 ? R1 : R0;
			const ex = b[0] - a[0], ey = b[1] - a[1], el = Math.hypot(ex, ey) || 1, inx = -ey / el, iny = ex / el;
			const run = Math.abs((ra[0] - a[0]) * inx + (ra[1] - a[1]) * iny) * this.mPerUnit || 1;
			let nx = -inx * rise, ny = -iny * rise, nz = run;
			const nl = Math.hypot(nx, ny, nz);
			nx /= nl;
			ny /= nl;
			nz /= nl;
			W.normal(nx, ny, nz);
			const i0 = W.v(a[0] * u, a[1] * u, eave, 0), i1 = W.v(b[0] * u, b[1] * u, eave, 0), i2 = W.v(rb[0] * u, rb[1] * u, H, 0), i3 = W.v(ra[0] * u, ra[1] * u, H, 0);
			ch.walls.push(i0, i1, i2, i0, i2, i3);
		}
		W.m[0] = ctx.mat;
		const bbx = bbox(r);
		this.extend(ch, bbx[0] * u, bbx[1] * u, bbx[2] * u, bbx[3] * u, H);
		return true;
	}
	villageSlopes(ctx, low, high, edges, foot, drop) {
		const W = this.W, u = this.unit, mpu = this.mPerUnit, ch = ctx.chunk, n = low.length / 2, H = ctx.H, near = (at) => [(low[at * 2] + low[(at + 1) % n * 2]) / 2, (low[at * 2 + 1] + low[(at + 1) % n * 2 + 1]) / 2];
		W.kind = KIND.PITCHED;
		W.m[0] = pick(ctx.T.pitched?.weights || [
			.55,
			.3,
			.15
		], unit(ctx.seed, 6));
		W.w = [
			Math.min(255, Math.round(drop * 20)),
			0,
			0,
			0
		];
		for (const i of edges) {
			const j = (i + 1) % n, ax = low[i * 2], ay = low[i * 2 + 1], bx = low[j * 2], by = low[j * 2 + 1], ex = bx - ax, ey = by - ay, l = Math.hypot(ex, ey);
			if (l < 1e-6) continue;
			const ta = high ? [high[i * 2], high[i * 2 + 1]] : near((i + n - 1) % n), tb = high ? [high[j * 2], high[j * 2 + 1]] : near(j);
			const inx = -ey / l, iny = ex / l, run = Math.max(.05, Math.abs((ta[0] - ax) * inx + (ta[1] - ay) * iny) * mpu), rise = H - foot, nl = Math.hypot(run, rise);
			W.normal(-inx * rise / nl, -iny * rise / nl, run / nl);
			const along = (p) => ((p[0] - ax) * ex + (p[1] - ay) * ey) / l * mpu;
			const i0 = W.v(ax * u, ay * u, foot, 0), i1 = W.v(bx * u, by * u, foot, l * mpu), i2 = W.v(tb[0] * u, tb[1] * u, H, along(tb)), i3 = W.v(ta[0] * u, ta[1] * u, H, along(ta));
			ch.walls.push(i0, i1, i2, i0, i2, i3);
		}
		W.m[0] = ctx.mat;
		const box = bbox(low);
		this.extend(ch, box[0] * u, box[1] * u, box[2] * u, box[3] * u, H);
	}
	villageHip(ctx) {
		const { outer, holes, H, minH } = ctx;
		ctx.chunk;
		const E = this.E, mpu = this.mPerUnit, rise = villageRise(H), eave = Math.max(minH + .5, H - rise), n = outer.length / 2;
		this.wallsOf(ctx, outer, minH, eave, true);
		for (const hole of holes) this.wallsOf(ctx, hole, minH, H, false);
		let high = null, runM = 0;
		for (const share of holes.length ? [.25] : [
			1,
			.6,
			.3,
			.12
		]) {
			runM = Math.max(.6, rise * share);
			high = insetRing(outer, runM / mpu);
			if (high) break;
		}
		if (!high) {
			this.wallsOf(ctx, outer, eave, H, true, true);
			this.flatRoof(ctx, outer, holes, H, false);
			this.cutWalls(ctx);
			return;
		}
		const out = Math.min(VILLAGE_EAVE_M, runM * .5), wide = insetRing(outer, out / mpu, -1), low = wide || outer.slice(), drop = wide ? (H - eave) * out / runM : 0, edges = [];
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n;
			if (!this.cutEdge(outer[i * 2], outer[i * 2 + 1], outer[j * 2], outer[j * 2 + 1])) edges.push(i);
			const x = outer[i * 2], y = outer[i * 2 + 1];
			for (const ring of [low, high]) {
				if (x <= 0 || x >= E) ring[i * 2] = x;
				if (y <= 0 || y >= E) ring[i * 2 + 1] = y;
			}
		}
		this.villageSlopes(ctx, low, high, edges, eave - drop, drop);
		this.flatRoof(ctx, high, holes, H, false);
		ctx.roofZ = eave;
		this.cutWalls(ctx);
		if (ctx.clipped || holes.length || H < 18) return;
		const { x, y, d } = deepestPoint(high, holes), roomM = d * mpu, chance = unit(ctx.seed, 9);
		if (roomM > 4 && chance < .55) this.villageTank(ctx, x, y, Math.min(3.6, roomM * .5));
		else if (chance < .8) this.villageFlag(ctx, x, y, H);
	}
	villageTank(ctx, x, y, halfM) {
		const ch = ctx.chunk, H = ctx.H, half = halfM / this.mPerUnit;
		this.box(ch, x, y, 1, 0, half * .7, half * .7, H, H + 2, KIND.EQUIP, VILLAGE_TOP.stone, ch.hi);
		this.box(ch, x, y, 1, 0, half, half, H + 2, H + 7, KIND.EQUIP, VILLAGE_TOP.wood, ch.hi);
		this.box(ch, x, y, 1, 0, half * 1.15, half * 1.15, H + 7, H + 8.6, KIND.EQUIP, VILLAGE_TOP.band, ch.hi);
	}
	villageFlag(ctx, x, y, z) {
		const ch = ctx.chunk, m = 1 / this.mPerUnit;
		this.box(ch, x, y, 1, 0, .7 * m, .7 * m, z, z + 11, KIND.EQUIP, VILLAGE_TOP.band, ch.hi);
		this.box(ch, x + 3.7 * m, y, 1, 0, 3 * m, .5 * m, z + 6, z + 11, KIND.EQUIP, unit(ctx.seed, 11) < .5 ? VILLAGE_TOP.flagRed : VILLAGE_TOP.flagBlue, ch.hi);
	}
	setback(ctx) {
		const s = ctx.T.setback;
		if (!s || ctx.clipped || ctx.holes.length) return false;
		if (ctx.H < num(s.minHeightM, 80) || ctx.A < num(s.minAreaM2, 600) || unit(ctx.seed, 4) >= num(s.probability, .35)) return false;
		const inset = insetRing(ctx.outer, num(s.maxInsetM, 1.5) / this.mPerUnit) || insetRing(ctx.outer, 1 / this.mPerUnit);
		if (!inset) return false;
		const H = ctx.H, zs = H * (1 - num(s.topHeightRatio, .15)), ch = ctx.chunk;
		this.wallsOf(ctx, ctx.outer, ctx.minH, zs, true);
		this.cap(ch.lo, ctx.outer, [inset], zs, KIND.ROOF, ctx.roofSlot, 0);
		this.cap(ch.hi, ctx.outer, [inset], zs, KIND.ROOF, ctx.roofSlot, 0);
		this.wallsOf(ctx, inset, zs, H, true);
		this.flatRoof(ctx, inset, [], H, true);
		this.plant({
			...ctx,
			outer: inset,
			A: area(inset) * this.mPerUnit * this.mPerUnit
		});
		return true;
	}
	crown(ctx, insets, topH) {
		const H = ctx.H, ch = ctx.chunk, zs = H - topH, steps = insets.length, rs = ctx.roofSlot;
		let ring = ctx.outer, z = ctx.minH;
		for (let i = 0; i < steps; i++) {
			const zt = zs + topH * i / steps, inner = insets[i];
			this.wallsOf(ctx, ring, z, zt, true);
			this.cap(ch.lo, ring, [inner], zt, KIND.ROOF, rs, 0);
			this.cap(ch.hi, ring, [inner], zt, KIND.ROOF, rs, 0);
			ring = inner;
			z = zt;
		}
		this.wallsOf(ctx, ring, z, H, true);
		this.flatRoof(ctx, ring, [], H, true);
		this.plant({
			...ctx,
			outer: ring,
			A: area(ring) * this.mPerUnit * this.mPerUnit
		});
	}
	box(ch, cx, cy, ux, uy, hx, hy, z0, z1, kind, colourPick, list) {
		const W = this.W, u = this.unit, vx = -uy, vy = ux;
		W.kind = kind;
		W.w = [
			0,
			0,
			0,
			0
		];
		const m0 = W.m[0];
		W.m[0] = colourPick;
		const flags = W.b[3];
		W.b[3] = flags | FLAG.NO_AO;
		const c = (i, j) => [(cx + ux * hx * i + vx * hy * j) * u, (cy + uy * hx * i + vy * hy * j) * u];
		const side = (p, q, nx, ny) => {
			W.normal(nx, ny, 0);
			const a0 = W.v(p[0], p[1], z0, z0), b0 = W.v(q[0], q[1], z0, z0), b1 = W.v(q[0], q[1], z1, z0), a1 = W.v(p[0], p[1], z1, z0);
			list.push(a0, b0, b1, a0, b1, a1);
		};
		const p00 = c(-1, -1), p10 = c(1, -1), p11 = c(1, 1), p01 = c(-1, 1);
		side(p00, p10, -vx, -vy);
		side(p10, p11, ux, uy);
		side(p11, p01, vx, vy);
		side(p01, p00, -ux, -uy);
		W.normal(0, 0, 1);
		const t0 = W.v(p00[0], p00[1], z1, z0), t1 = W.v(p10[0], p10[1], z1, z0), t2 = W.v(p11[0], p11[1], z1, z0), t3 = W.v(p01[0], p01[1], z1, z0);
		if ((p10[0] - p00[0]) * (p11[1] - p00[1]) - (p10[1] - p00[1]) * (p11[0] - p00[0]) > 0) list.push(t0, t1, t2, t0, t2, t3);
		else list.push(t0, t2, t1, t0, t3, t2);
		W.m[0] = m0;
		W.b[3] = flags;
		for (const p of [
			p00,
			p10,
			p11,
			p01
		]) this.extend(ch, p[0], p[1], p[0], p[1], z1);
	}
	plant(ctx) {
		const P = this.P, eq = P.equip, ch = ctx.chunk, z = ctx.roofZ ?? ctx.H, mpu = this.mPerUnit;
		this.unit;
		const outer = ctx.roofRing || ctx.outer, holes = ctx.roofHoles || ctx.holes;
		if (ctx.merged) {
			if (ctx.A < 400) return;
			const bb = bbox(outer), step = 16 / mpu, want = Math.min(10, Math.floor(ctx.A / 350));
			let placed = 0;
			const sx = unit(ctx.seed, 7) * step, sy = unit(ctx.seed, 8) * step, cands = [];
			for (let x = bb[0] + sx; x < bb[2]; x += step) for (let y = bb[1] + sy; y < bb[3]; y += step) if (pointInPolygon(x, y, outer, holes) && edgeDistance(x, y, [outer, ...holes]) * mpu > 1.6) cands.push([x, y]);
			for (let i = 0; i < cands.length && placed < want; i++) {
				if (unit(ctx.seed, 20 + i) > .6) continue;
				const [x, y] = cands[i], a = unit(ctx.seed, 40 + i) * Math.PI;
				this.box(ch, x, y, Math.cos(a), Math.sin(a), .8 / mpu, .5 / mpu, z, z + .9, KIND.EQUIP, 0, ch.hi);
				placed++;
			}
			return;
		}
		if (ctx.H < eq.minH || ctx.A < eq.minA) return;
		const deep = deepestPoint(outer, holes, 8);
		if (!(deep.d > 0)) return;
		const clear = deep.d * mpu - P.edgeClear;
		if (clear < 1.2) return;
		const obb = outer.length <= 400 ? orientedBox(outer) : null, ux = obb ? obb.ux : 1, uy = obb ? obb.uy : 0;
		const pa = ctx.A * (eq.penthouseArea[0] + (eq.penthouseArea[1] - eq.penthouseArea[0]) * unit(ctx.seed, 9));
		let hx = Math.sqrt(pa * 1.3) / 2, hy = hx / 1.3;
		const halfDiag = Math.hypot(hx, hy);
		if (halfDiag > clear) {
			const k = clear / halfDiag;
			hx *= k;
			hy *= k;
		}
		if (hx < 1) return;
		this.box(ch, deep.x, deep.y, ux, uy, hx / mpu, hy / mpu, z, z + eq.penthouseH, KIND.EQUIP, 0, ch.hi);
		if (this.opts.phone) return;
		const n = eq.hvacCount[0] + Math.floor(unit(ctx.seed, 10) * (eq.hvacCount[1] - eq.hvacCount[0] + 1)), [sx, sy, sz] = eq.hvacSize;
		for (let i = 0, placed = 0; i < 6 && placed < n; i++) {
			const ang = unit(ctx.seed, 11 + i) * Math.PI * 2, dist = (hx + sx) * .5 + 1.2 + unit(ctx.seed, 30 + i) * 2.5;
			const px = deep.x + (Math.cos(ang) * ux - Math.sin(ang) * uy) * dist / mpu, py = deep.y + (Math.cos(ang) * uy + Math.sin(ang) * ux) * dist / mpu;
			if (!pointInPolygon(px, py, outer, holes) || edgeDistance(px, py, [outer, ...holes]) * mpu < P.edgeClear + Math.hypot(sx, sy) / 2) continue;
			const lx = ((px - deep.x) * ux + (py - deep.y) * uy) * mpu, ly = (-(px - deep.x) * uy + (py - deep.y) * ux) * mpu;
			if (Math.abs(lx) < hx + sx / 2 + .3 && Math.abs(ly) < hy + sy / 2 + .3) continue;
			this.box(ch, px, py, ux, uy, sx / 2 / mpu, sy / 2 / mpu, z, z + sz, KIND.EQUIP, 0, ch.hi);
			placed++;
		}
	}
	awning(ctx) {
		const a = ctx.T.awning;
		if (!a || this.opts.phone || !ctx.storefront || ctx.H < num(a.baseM, 3.1) + 1) return;
		if (!(a.landuse || []).includes(ctx.landuse) || unit(ctx.seed, 12) >= num(a.probability, .35)) return;
		const r = ctx.outer, n = r.length / 2, E = this.E, mpu = this.mPerUnit;
		let best = -1, bl = 0;
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], bx = r[j * 2], by = r[j * 2 + 1];
			if (ax <= 0 || ax >= E || ay <= 0 || ay >= E || bx <= 0 || bx >= E || by <= 0 || by >= E) continue;
			const l = Math.hypot(bx - ax, by - ay);
			if (l > bl) {
				bl = l;
				best = i;
			}
		}
		if (best < 0 || bl * mpu < 4) return;
		const j = (best + 1) % n, ax = r[best * 2], ay = r[best * 2 + 1], bx = r[j * 2], by = r[j * 2 + 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy), ex = dx / l, ey = dy / l, nx = ey, ny = -ex;
		const [f0, f1] = a.frontageRatio || [.5, .7], span = l * (f0 + (f1 - f0) * unit(ctx.seed, 13)), s0 = (l - span) / 2, depth = num(a.depthM, .8) / mpu, z0 = num(a.baseM, 3.1), z1 = z0 + num(a.heightM, .25);
		const cx = ax + ex * (s0 + span / 2) + nx * depth / 2, cy = ay + ey * (s0 + span / 2) + ny * depth / 2;
		this.box(ctx.chunk, cx, cy, ex, ey, span / 2, depth / 2, z0, z1, KIND.AWNING, pick(a.weights || [
			.45,
			.35,
			.2
		], unit(ctx.seed, 14)), ctx.chunk.hi);
	}
	signBox(ch, cx, cy, ux, uy, hx, hy, z0, z1, slot, axis, list) {
		const W = this.W, u = this.unit, mpu = this.mPerUnit, vx = -uy, vy = ux, m0 = W.m[0], m1 = W.m[1], flags = W.b[3];
		W.kind = KIND.SIGN;
		W.m[0] = slot;
		W.m[1] = Math.min(255, Math.round(z0 / .2));
		W.b[3] = flags | FLAG.NO_AO;
		const c = (i, j) => [(cx + ux * hx * i + vx * hy * j) * u, (cy + uy * hx * i + vy * hy * j) * u], hq = Math.min(255, Math.round((z1 - z0) / .05));
		const side = (p, q, nx, ny, len, text, ax = axis) => {
			const lq = Math.min(65535, Math.round(len / .05));
			W.w = [
				text ? ax : edge,
				lq & 255,
				lq >> 8,
				hq
			];
			W.normal(nx, ny, 0);
			const a0 = W.v(p[0], p[1], z0, 0), b0 = W.v(q[0], q[1], z0, len), b1 = W.v(q[0], q[1], z1, len), a1 = W.v(p[0], p[1], z1, 0);
			list.push(a0, b0, b1, a0, b1, a1);
		};
		const edge = axis === 3 ? 4 : 0;
		const L = 2 * hx * mpu, D = 2 * hy * mpu, p00 = c(-1, -1), p10 = c(1, -1), p11 = c(1, 1), p01 = c(-1, 1);
		const lite = !!this.opts.phone;
		if (axis === 5) {
			for (let s = 0; s <= 8; s++) {
				const j = -1 + 2 * s / 8, a = c(-1, j), b = c(1, j);
				side(a, b, -vx, -vy, L, true, s === 0 ? 5 : 6);
				side(b, a, vx, vy, L, true, s === 8 ? 5 : 6);
			}
			W.m[0] = m0;
			W.m[1] = m1;
			W.b[3] = flags;
			W.w = [
				0,
				0,
				0,
				0
			];
			for (const p of [
				p00,
				p10,
				p11,
				p01
			]) this.extend(ch, p[0], p[1], p[0], p[1], z1);
			return;
		}
		side(p00, p10, -vx, -vy, L, true);
		if (!lite) side(p10, p11, ux, uy, D, false);
		if (axis === 2) side(p11, p01, vx, vy, L, true);
		if (axis !== 2 && !lite) side(p01, p00, -ux, -uy, D, false);
		W.w = [
			edge,
			0,
			0,
			hq
		];
		const cz = (p10[0] - p00[0]) * (p11[1] - p00[1]) - (p10[1] - p00[1]) * (p11[0] - p00[0]);
		for (const [z, nz] of lite ? [] : [[z1, 1], [z0, -1]]) {
			W.normal(0, 0, nz);
			const t0 = W.v(p00[0], p00[1], z, 0), t1 = W.v(p10[0], p10[1], z, 0), t2 = W.v(p11[0], p11[1], z, 0), t3 = W.v(p01[0], p01[1], z, 0);
			if (cz > 0 === nz > 0) list.push(t0, t1, t2, t0, t2, t3);
			else list.push(t0, t2, t1, t0, t3, t2);
		}
		W.m[0] = m0;
		W.m[1] = m1;
		W.b[3] = flags;
		W.w = [
			0,
			0,
			0,
			0
		];
		for (const p of [
			p00,
			p10,
			p11,
			p01
		]) this.extend(ch, p[0], p[1], p[0], p[1], z1);
	}
	signs(ctx) {
		const S = this.P.signs, T = ctx.T;
		if (!S || ctx.H < num(S.minHeightM, 4) || ctx.H > num(S.maxHeightM, 32)) return;
		const school = schoolSignName(ctx.name);
		if (school) {
			this.roofSign(ctx, school);
			return;
		}
		const own = publicSignName(ctx.name);
		if (own) {
			this.nameSign(ctx, own);
			return;
		}
		if (!ctx.storefront && !(S.types || []).includes(T.key)) return;
		if (ctx.nbhd && villaName(ctx.name)) return;
		if (this.hasUse && ctx.use !== "shop") return;
		if (unit(ctx.seed, 20) >= num(S.probability, .8)) return;
		const r = ctx.outer, n = r.length / 2, E = this.E, mpu = this.mPerUnit, edges = [];
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], bx = r[j * 2], by = r[j * 2 + 1];
			if (ax <= 0 || ax >= E || ay <= 0 || ay >= E || bx <= 0 || bx >= E || by <= 0 || by >= E) continue;
			const l = Math.hypot(bx - ax, by - ay);
			if (l * mpu >= num(S.minWallM, 4)) edges.push([i, l]);
		}
		if (!edges.length) return;
		edges.sort((a, b) => b[1] - a[1]);
		const F = S.fascia || {}, U = S.upper || {}, B = S.blade || {}, wts = S.weights || [1], H = ctx.H;
		const { gEff, nUp, fM } = storeyRows(H, T.floorM, T.groundM, ctx.floors);
		let k = 0;
		const rnd = () => unit(ctx.seed, 21 + k++), col = () => pick(wts, rnd()), list = ctx.chunk.hi, ch = ctx.chunk;
		for (const [w, [i, l]] of edges.slice(0, num(S.maxWalls, 2)).entries()) {
			const j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], ex = (r[j * 2] - ax) / l, ey = (r[j * 2 + 1] - ay) / l, nx = ey, ny = -ex, lm = l * mpu;
			const at = (a, out) => [ax + ex * a + nx * out, ay + ey * a + ny * out];
			let z1 = nUp ? gEff - num(F.belowM, .1) + num(F.heightM, .9) : H - .25, z0 = z1 - num(F.heightM, .9);
			if (z0 > 2.2) {
				const shops = Math.max(1, Math.min(num(F.maxShops, 3), Math.round(lm / num(F.shopM, 7)))), gap = num(F.gapM, .35) / mpu, seg = (l - gap * (shops + 1)) / shops, d = num(F.depthM, .22) / mpu;
				if (seg * mpu > 1.5) for (let s = 0; s < shops; s++) {
					const [cx, cy] = at(gap + seg / 2 + s * (seg + gap), d / 2);
					this.signBox(ch, cx, cy, ex, ey, seg / 2, d / 2, z0, z1, col(), 1, list);
				}
			}
			for (let f = 1; f <= (this.opts.phone || w ? 0 : Math.min(nUp, num(U.maxFloors, 3))); f++) {
				if (rnd() >= num(U.probability, .55)) continue;
				z0 = gEff + (f - 1) * fM + num(U.offsetM, .15);
				z1 = z0 + num(U.heightM, .8);
				if (z1 > H - .3) break;
				const [f0, f1] = U.frontage || [.45, .85], span = l * (f0 + (f1 - f0) * rnd()), a = (l - span) * rnd() + span / 2, d = num(U.depthM, .1) / mpu, [cx, cy] = at(a, d / 2);
				this.signBox(ch, cx, cy, ex, ey, span / 2, d / 2, z0, z1, col(), 1, list);
			}
			if (H >= num(B.minHeightM, 8) && rnd() < num(B.probability, .6)) {
				const [h0, h1] = B.heightM || [3, 9];
				z0 = gEff + num(B.baseAboveM, .6);
				z1 = Math.min(H - .4, z0 + h0 + (h1 - h0) * rnd());
				if (z1 - z0 >= 2) {
					const a = rnd() < .5 ? num(B.insetM, .5) / mpu : l - num(B.insetM, .5) / mpu, out = num(B.outM, 1) / mpu, [cx, cy] = at(a, out / 2 + .05 / mpu);
					this.signBox(ch, cx, cy, nx, ny, out / 2, num(B.widthM, .3) / 2 / mpu, z0, z1, col(), 2, list);
				}
			}
		}
	}
	ownWall(ctx) {
		const S = this.P.signs, r = ctx.clipped ? ctx.raw : ctx.outer, n = r.length / 2, E = this.E, mpu = this.mPerUnit, C = E * 5 / 256 - .5;
		let best = -1, bl = 0, bk = [];
		const onFrame = (p, q) => p <= -C && q <= -C || p >= E + C && q >= E + C;
		const before = (key, than) => {
			for (let m = 0; m < key.length; m++) if (key[m] !== than[m]) return key[m] < than[m];
			return false;
		};
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], bx = r[j * 2], by = r[j * 2 + 1];
			if (onFrame(ax, bx) || onFrame(ay, by)) continue;
			const l = Math.hypot(bx - ax, by - ay);
			if (l * mpu < num(S.minWallM, 4) || l < bl) continue;
			const key = [
				ax + bx,
				ay + by,
				Math.min(ax, bx),
				Math.min(ay, by)
			];
			if (l > bl || before(key, bk)) {
				best = i;
				bl = l;
				bk = key;
			}
		}
		if (best < 0) return null;
		const mx = (r[best * 2] + r[(best + 1) % n * 2]) / 2, my = (r[best * 2 + 1] + r[(best + 1) % n * 2 + 1]) / 2;
		if (mx < 0 || mx >= E || my < 0 || my >= E) return null;
		return {
			r,
			n,
			i: best,
			l: bl
		};
	}
	nameSign(ctx, name) {
		const S = this.P.signs, mpu = this.mPerUnit, wall = this.ownWall(ctx);
		if (!wall) return;
		const { r, n } = wall;
		let k = this.names.indexOf(name);
		if (k < 0) {
			if (this.names.length >= 31) return;
			k = this.names.push(name) - 1;
		}
		const F = S.fascia || {}, H = ctx.H, { gEff, nUp } = storeyRows(H, ctx.T.floorM, ctx.T.groundM, ctx.floors);
		const z1 = nUp ? gEff - num(F.belowM, .1) + num(F.heightM, .9) : H - .25, z0 = z1 - num(F.heightM, .9);
		if (z0 <= 2.2) return;
		const { i, l } = wall, j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], ex = (r[j * 2] - ax) / l, ey = (r[j * 2 + 1] - ay) / l, nx = ey, ny = -ex;
		const mark = PUBLIC_MARK_PX[publicKind(name)] / 32;
		const span = Math.min(l - 2 * num(F.gapM, .35) / mpu, (1.2 + .75 * ([...name].length + mark)) / mpu), d = num(F.depthM, .22) / mpu, a = l / 2;
		this.signBox(ctx.chunk, ax + ex * a + nx * d / 2, ay + ey * a + ny * d / 2, ex, ey, span / 2, d / 2, z0, z1, 7 | k << 3, 3, ctx.chunk.hi);
	}
	schoolFront(name) {
		if (this.fronts.has(name)) return this.fronts.get(name);
		const found = this.findFront(name);
		this.fronts.set(name, found);
		return found;
	}
	findFront(name) {
		const lands = this.landuse, rings = this.schoolRings.get(name), E = this.E, big = this.schools.get(name);
		if (!lands || !lands.length || !rings || !big) return null;
		const inTile = (r) => {
			for (let i = 0; i < r.length; i++) if (r[i] < 0 || r[i] > E) return false;
			return true;
		};
		if (!rings.every((one) => inTile(one.r))) return null;
		const main = rings.map((one) => one.r).find((r) => {
			const k = this.schoolKey(r);
			return k.area === big.area && k.key[0] === big.key[0] && k.key[1] === big.key[1];
		});
		if (!main) return null;
		const [bx, by] = interiorPoint(main, []);
		let campus = null, field = null;
		for (const l of lands) if (SCHOOL_LAND.has(l.cls) && (!campus || l.area < campus.area) && pointInPolygon(bx, by, l.outer, l.holes)) campus = l;
		if (!campus) return null;
		for (const l of lands) {
			if (!FIELD_LAND.has(l.cls) || field && l.area <= field.area) continue;
			const [fx, fy] = interiorPoint(l.outer, l.holes);
			if (pointInPolygon(fx, fy, campus.outer, campus.holes)) field = l;
		}
		if (!field) return null;
		const [px, py] = interiorPoint(field.outer, field.holes), minL = SCHOOL_FRONT_MIN_M / this.mPerUnit;
		const walls = [];
		for (const { r, sign } of rings) if (sign) for (let i = 0, n = r.length / 2; i < n; i++) {
			const j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], ex = r[j * 2], ey = r[j * 2 + 1], l = Math.hypot(ex - ax, ey - ay);
			if (l < minL) continue;
			const mx = (ax + ex) / 2, my = (ay + ey) / 2, tx = px - mx, ty = py - my, td = Math.hypot(tx, ty);
			if (!td || ((ey - ay) * tx - (ex - ax) * ty) / (l * td) < .5) continue;
			walls.push({
				r,
				i,
				l,
				d: pointInPolygon(mx, my, field.outer, field.holes) ? 0 : edgeDistance(mx, my, [field.outer]),
				key: [mx, my]
			});
		}
		if (!walls.length) return null;
		const near = Math.min(...walls.map((w) => w.d)) + SCHOOL_FRONT_NEAR_M / this.mPerUnit;
		let best = null, bl = 0, bk = [];
		for (const w of walls) {
			if (w.d > near) continue;
			const l = Math.round(w.l * 100) / 100;
			if (l > bl || l === bl && (w.key[0] < bk[0] || w.key[0] === bk[0] && w.key[1] < bk[1])) {
				bl = l;
				bk = w.key;
				best = {
					...this.schoolKey(w.r),
					i: w.i,
					l: w.l
				};
			}
		}
		return best;
	}
	roofSign(ctx, name) {
		const mine = this.schoolKey(ctx.raw), front = this.schoolFront(name), best = front || this.schools.get(name);
		if (!best || best.area !== mine.area || best.key[0] !== mine.key[0] || best.key[1] !== mine.key[1]) return;
		const wall = front ? {
			r: ctx.raw,
			n: ctx.raw.length / 2,
			i: front.i,
			l: front.l
		} : this.ownWall(ctx);
		if (!wall) return;
		let k = this.names.indexOf(name);
		if (k < 0) {
			if (this.names.length >= 31) return;
			k = this.names.push(name) - 1;
		}
		const { r, n, i, l } = wall, mpu = this.mPerUnit, j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], ex = (r[j * 2] - ax) / l, ey = (r[j * 2 + 1] - ay) / l, nx = ey, ny = -ex;
		const chars = [...name].length * (1 + SCHOOL_TRACKING), wallM = l * mpu, hM = Math.min(4.5, Math.max(2.4, wallM * .95 / chars)), spanM = Math.min(wallM * .96, chars * hM + .4);
		const depthM = Math.min(.6, Math.max(.3, hM * .14));
		const inset = (.6 + depthM / 2) / mpu, cx = ax + ex * l / 2 - nx * inset, cy = ay + ey * l / 2 - ny * inset, z0 = ctx.H + .6, z1 = z0 + hM, ch = ctx.chunk;
		this.signBox(ch, cx, cy, ex, ey, spanM / 2 / mpu, depthM / 2 / mpu, z0, z1, 7 | k << 3, 5, ch.hi);
		const posts = Math.max(2, Math.round(spanM / 3));
		for (let p = 0; p < posts; p++) {
			const a = (-.5 + (p + .5) / posts) * spanM / mpu;
			this.box(ch, cx + ex * a, cy + ey * a, ex, ey, .05 / mpu, .05 / mpu, ctx.H - .1, z0 + .2, KIND.EQUIP, 0, ch.hi);
		}
	}
	result(depth = true) {
		const chunks = [], idx = new Uint32Array(this.chunks.reduce((n, c) => n + (c.n ? c.lo.length + c.walls.length + c.hi.length : 0), 0)), inst = {}, at = {};
		let off = 0;
		for (const [kind, stride] of Object.entries(INST_STRIDES)) {
			let n = 0;
			for (const c of this.chunks) n += c.instFar[kind].length + c.inst[kind].length;
			inst[kind] = new Uint8Array(n * stride);
			at[kind] = 0;
		}
		for (const c of this.chunks) {
			if (!c.n) continue;
			const i0 = off;
			const cells = [], pad = CELL_PAD_M * this.mpu, box = [
				c.x0,
				c.y0,
				c.x1,
				c.y1
			], F = this.W.f;
			const order = (list) => {
				const n = list.length / 3, xy = new Float64Array(n * 2);
				for (let i = 0; i < n; i++) {
					const f = list[i * 3] * 8;
					xy[i * 2] = F[f];
					xy[i * 2 + 1] = F[f + 1];
				}
				const { slots, starts, cells: found, bySlot } = cellOrder(n, CELL_MIN, off, 3, box, xy);
				for (let i = 0; i < n; i++) {
					const slot = slots[i], cell = bySlot[slot];
					let o = off + starts[slot]++ * 3;
					for (let e = 0; e < 3; e++) {
						const v = list[i * 3 + e], f = v * 8, x = F[f], y = F[f + 1];
						idx[o++] = v;
						growCell(cell, x, y, x, y, F[f + 2]);
					}
				}
				off += list.length;
				cells.push(...padCells(found, pad));
			};
			order(c.lo);
			const iLo = off;
			order(c.walls);
			const iW = off;
			order(c.hi);
			const k = {}, kc = {};
			for (const [kind, stride] of Object.entries(INST_STRIDES)) {
				const buf = inst[kind], k0 = at[kind];
				let q = k0;
				const pack = (list, reach) => {
					const n = list.length, xy = new Float64Array(n * 2);
					for (let i = 0; i < n; i++) {
						xy[i * 2] = (reach[i * 5] + reach[i * 5 + 2]) / 2;
						xy[i * 2 + 1] = (reach[i * 5 + 1] + reach[i * 5 + 3]) / 2;
					}
					const { slots, starts, cells: found, bySlot } = cellOrder(n, CELL_MIN / 10, q, 1, box, xy);
					for (let i = 0; i < n; i++) {
						const r = list[i], slot = slots[i], o = i * 5;
						growCell(bySlot[slot], reach[o], reach[o + 1], reach[o + 2], reach[o + 3], reach[o + 4]);
						buf.set(new Uint8Array(r.buffer, r.byteOffset, stride), (q + starts[slot]++) * stride);
					}
					q += n;
					(kc[kind] ||= []).push(...padCells(found, pad));
				};
				pack(c.instFar[kind], c.reachFar[kind]);
				const kF = q;
				pack(c.inst[kind], c.reach[kind]);
				at[kind] = q;
				k[kind] = [
					k0,
					kF,
					q
				];
			}
			chunks.push({
				i0,
				iLo,
				iW,
				i1: off,
				k,
				cells,
				kc,
				x0: c.x0,
				y0: c.y0,
				x1: c.x1,
				y1: c.y1,
				zmax: c.zmax
			});
		}
		const verts = this.W.bytes().slice();
		return {
			verts,
			idx,
			vBytes: verts.byteLength,
			depth: depth ? depthMesh(verts, idx, chunks) : null,
			inst,
			chunks,
			models: packModels(this.models, this.E * this.unit, this.mpu, (t) => this.modelTops?.[t] ?? 1),
			names: this.names,
			count: this.count,
			zmax: this.zmax,
			ox: this.ox,
			oy: this.oy,
			mpu: this.mpu,
			wox: this.wox,
			woy: this.woy,
			z: this.src.z,
			x: this.src.x,
			y: this.src.y
		};
	}
};
export { DEPTH_CLASS, EARTH, G, HANOK_KIND, INST_STRIDES, KIND, OVERLAP, POSTS, RAD, RAIL_Q, S, TileBuilder, classifyBuilding, depthMesh, hexRGB, num, resolvePack, storeyRows, windowRows };
