import { lang } from "../i18n/index.mjs";
import { buildingHeightM, isLargeUnknownHeight, squeezeHeight } from "../map/building_props.mjs";
import { createTileReader, createTileStamp, joinStamps } from "../map/tile_stamp.mjs";
import { schoolSignName } from "../map/building_use.mjs";
import { pickTag, splitPicked } from "../map/shops.mjs";
import { placeLookFor } from "../lib/station_signs.mjs";
import { cityFarFade, cityGrow, smoothstep } from "./zoom_gate.mjs";
import { RoofLabelGL } from "./roof_label_gl.mjs";
// web/city/roof_labels.mts
var EARTH_M = 40075016.686;
var mercX = (lng) => (180 + lng) / 360;
var mercY = (lat) => (180 - 180 / Math.PI * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))) / 360;
var mercPerMeter = (lat) => 1 / (EARTH_M * Math.cos(lat * Math.PI / 180));
var packFootprints = (features) => {
	const found = [];
	for (const { geometry, properties } of features) {
		const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
		const raw = buildingHeightM(properties);
		for (const polygon of polygons) {
			const outer = polygon[0];
			if (!outer || outer.length < 3) continue;
			const ring = new Float64Array(outer.length * 2);
			let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
			outer.forEach((point, index) => {
				const x = mercX(point[0]), y = mercY(point[1]);
				ring[index * 2] = x;
				ring[index * 2 + 1] = y;
				if (x < x0) x0 = x;
				if (x > x1) x1 = x;
				if (y < y0) y0 = y;
				if (y > y1) y1 = y;
			});
			found.push({
				ring,
				x0,
				y0,
				x1,
				y1,
				raw
			});
		}
	}
	return found;
};
function ringArea(ring) {
	let twice = 0;
	const ox = ring[0], oy = ring[1];
	for (let index = 0, prev = ring.length - 2; index < ring.length; prev = index, index += 2) twice += (ring[prev] - ox) * (ring[index + 1] - oy) - (ring[index] - ox) * (ring[prev + 1] - oy);
	return Math.abs(twice) / 2;
}
function pointInRing(ring, x, y) {
	let inside = false;
	for (let index = 0, prev = ring.length - 2; index < ring.length; prev = index, index += 2) {
		const ax = ring[prev], ay = ring[prev + 1], bx = ring[index], by = ring[index + 1];
		if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
	}
	return inside;
}
function entryT(ring, x, y, dx, dy, tMin, tMax) {
	let best = Infinity;
	for (let index = 0, prev = ring.length - 2; index < ring.length; prev = index, index += 2) {
		const ax = ring[prev], ay = ring[prev + 1], ex = ring[index] - ax, ey = ring[index + 1] - ay, denom = dx * ey - dy * ex;
		if (denom === 0) continue;
		const qx = ax - x, qy = ay - y, t = (qx * ey - qy * ex) / denom, along = (qx * dy - qy * dx) / denom;
		if (along >= 0 && along <= 1 && t >= tMin && t <= tMax && t < best) best = t;
	}
	return best === Infinity ? null : best;
}
var BuildingGrid = class {
	constructor(cell) {
		this.cell = cell;
		this.cells = /* @__PURE__ */ new Map();
		this.maxH = 0;
		this.count = 0;
	}
	key(ix, iy) {
		return ix * 1048576 + iy;
	}
	add(footprint) {
		const C = this.cell;
		for (let ix = Math.floor(footprint.x0 / C); ix <= Math.floor(footprint.x1 / C); ix++) for (let iy = Math.floor(footprint.y0 / C); iy <= Math.floor(footprint.y1 / C); iy++) {
			const key = this.key(ix, iy), list = this.cells.get(key);
			if (list) list.push(footprint);
			else this.cells.set(key, [footprint]);
		}
		if (footprint.h > this.maxH) this.maxH = footprint.h;
		this.count++;
	}
	roofAt(x, y, scale) {
		let best = null, bestH = 0;
		for (const footprint of this.cells.get(this.key(Math.floor(x / this.cell), Math.floor(y / this.cell))) ?? []) {
			if (x < footprint.x0 || x > footprint.x1 || y < footprint.y0 || y > footprint.y1) continue;
			const h = footprint.h * scale(footprint);
			if (h > bestH && pointInRing(footprint.ring, x, y)) {
				best = footprint;
				bestH = h;
			}
		}
		return best;
	}
	blocked(x, y, zM, cx, cy, czM, mpu, scale) {
		const dx = cx - x, dy = cy - y, distM = Math.hypot(dx, dy) / mpu, rise = czM - zM;
		if (!(distM > 0) || rise <= 0 || zM >= this.maxH) return false;
		const tEnd = Math.min(1, (this.maxH - zM) / rise), tMin = .05 / distM;
		const C = this.cell, stepX = Math.sign(dx), stepY = Math.sign(dy), seen = /* @__PURE__ */ new Set();
		let ix = Math.floor(x / C), iy = Math.floor(y / C);
		const lastX = Math.floor((x + dx * tEnd) / C), lastY = Math.floor((y + dy * tEnd) / C);
		const deltaX = stepX ? C / Math.abs(dx) : Infinity, deltaY = stepY ? C / Math.abs(dy) : Infinity;
		let tx = stepX ? ((ix + (stepX > 0 ? 1 : 0)) * C - x) / dx : Infinity, ty = stepY ? ((iy + (stepY > 0 ? 1 : 0)) * C - y) / dy : Infinity;
		for (;;) {
			for (const footprint of this.cells.get(this.key(ix, iy)) ?? []) {
				if (seen.has(footprint)) continue;
				seen.add(footprint);
				const h = footprint.h * scale(footprint);
				if (h <= zM) continue;
				const t = entryT(footprint.ring, x, y, dx, dy, tMin, tEnd);
				if (t !== null && zM + rise * t < h) return true;
			}
			if (ix === lastX && iy === lastY) return false;
			if (tx < ty) {
				if (tx > tEnd) return false;
				ix += stepX;
				tx += deltaX;
			} else {
				if (ty > tEnd) return false;
				iy += stepY;
				ty += deltaY;
			}
		}
	}
};
function placeBoxes(boxes, avoid = [], cellPx = 64, skip) {
	const cells = /* @__PURE__ */ new Map(), placed = [];
	const span = (box, visit) => {
		for (let ix = Math.floor(box.left / cellPx); ix <= Math.floor(box.right / cellPx); ix++) for (let iy = Math.floor(box.top / cellPx); iy <= Math.floor(box.bottom / cellPx); iy++) if (visit(ix * 65536 + iy)) return true;
		return false;
	};
	const hits = (one, two) => one.left < two.right && two.left < one.right && one.top < two.bottom && two.top < one.bottom;
	const put = (box) => {
		span(box, (key) => {
			const list = cells.get(key);
			if (list) list.push(box);
			else cells.set(key, [box]);
		});
	};
	for (const box of avoid) put(box);
	boxes.forEach((box, index) => {
		if (span(box, (key) => cells.get(key)?.some((other) => hits(box, other)))) return;
		if (skip?.(index, placed)) return;
		put(box);
		placed.push(index);
	});
	return placed;
}
function wrapText(text, maxPx, measure) {
	const words = text.split(" ").filter(Boolean), lines = [];
	let line = "";
	for (const word of words) {
		const next = line ? `${line} ${word}` : word;
		if (line && measure(next) > maxPx) {
			lines.push(line);
			line = word;
		} else line = next;
	}
	if (line) lines.push(line);
	return lines;
}
var KIND_ORDER = {
	poi: 0,
	shop: 1,
	bld: 2
};
function labelOrder(shown) {
	return (one, two) => KIND_ORDER[one.kind] - KIND_ORDER[two.kind] || Number(shown.has(two.id)) - Number(shown.has(one.id)) || one.rank - two.rank || (one.id < two.id ? -1 : one.id > two.id ? 1 : 0);
}
function snapSchools(list, near) {
	const byText = /* @__PURE__ */ new Map(), drop = /* @__PURE__ */ new Set();
	list.forEach((spot, index) => {
		if (spot.kind !== "bld") return;
		const found = byText.get(spot.text);
		if (found) found.push(index);
		else byText.set(spot.text, [index]);
	});
	for (const spot of list) {
		if (spot.kind === "bld" || !spot.school) continue;
		const x = spot.x, y = spot.y, same = (byText.get(spot.text) ?? []).filter((index) => !drop.has(index) && Math.hypot(list[index].x - x, list[index].y - y) <= near);
		if (!same.length) continue;
		let best = same[0];
		for (const index of same) if (Math.hypot(list[index].x - x, list[index].y - y) < Math.hypot(list[best].x - x, list[best].y - y)) best = index;
		spot.x = list[best].x;
		spot.y = list[best].y;
		spot.signed = true;
		for (const index of same) drop.add(index);
	}
	const schoolBld = list.map((spot, index) => index).filter((index) => !drop.has(index) && list[index].kind === "bld" && schoolSignName(list[index].text)).sort((one, two) => (list[one].rank ?? 0) - (list[two].rank ?? 0) || one - two);
	for (const index of schoolBld) {
		if (drop.has(index)) continue;
		const spot = list[index];
		spot.signed = true;
		for (const other of byText.get(spot.text)) if (other !== index && !drop.has(other) && Math.hypot(list[other].x - spot.x, list[other].y - spot.y) <= near) drop.add(other);
	}
	return drop;
}
var LAYERS = {
	poi: "bm-label-poi",
	shop: "bm-label-shop",
	bld: "bm-label-bld"
};
var SOURCES = [
	["poi", "bm-label-poi"],
	["shop", "bm-label-shop"],
	["shop", "bm-label-shop-kr"],
	["bld", "bm-label-bld"]
];
var PAD = {
	poi: 2,
	shop: 2,
	bld: 4
};
var KEEP = "roof-keep-";
var SCHOOL = /* @__PURE__ */ new Set(["school", "college"]);
var SCHOOL_NEAR_M = 300;
var TWIN_M = 500;
var LIFT_M = .5;
var FADE_MS = 200;
var PLACE_MS = 120;
var TURN_PLACE_MS = 400;
var FONT = "\"Noto Sans KR\",\"Apple SD Gothic Neo\",\"Malgun Gothic\",sans-serif";
var APART = /^[\p{Script=Latin}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}가-힣ㄱ-ㆎ\p{N}\p{P}\p{Sc}\p{Sm}\p{Zs}]*$/u;
var PHASES = 2;
var SOON_READ = 12;
var COLLECT_WAIT_MS = 400;
function nearby(lists, { west, east, north, south, mpu }) {
	const candidates = [], seen = /* @__PURE__ */ new Set();
	for (const points of lists) for (const point of points) {
		if (point.x < west || point.x > east || point.y < north || point.y > south || seen.has(point.id)) continue;
		seen.add(point.id);
		candidates.push({ ...point });
	}
	const drop = snapSchools(candidates, SCHOOL_NEAR_M * mpu);
	return drop.size ? candidates.filter((_, index) => !drop.has(index)) : candidates;
}
var RoofLabels = class {
	constructor(deps) {
		this.deps = deps;
		this.on = false;
		this.grid = new BuildingGrid(1);
		this.candidates = [];
		this.dirty = false;
		this.timer = 0;
		this.lastM = null;
		this.placedAt = 0;
		this.placed = [];
		this.alpha = /* @__PURE__ */ new Map();
		this.fading = false;
		this.frameAt = 0;
		this.leaving = /* @__PURE__ */ new Map();
		this.measures = /* @__PURE__ */ new Map();
		this.icons = /* @__PURE__ */ new Map();
		this.shown = false;
		this.lookKey = "";
		this.pixel = null;
		this.pr = 1;
		this.sweep = false;
		this.glass = null;
		this.texts = /* @__PURE__ */ new Map();
		this.images = /* @__PURE__ */ new Map();
		this.soon = [];
		this.soonKey = "";
		this.soonOf = null;
		this.style = "";
		this.stampOf = createTileStamp(deps.map);
		this.readTiles = createTileReader(deps.map);
		this.gridDone = null;
		this.pointsDone = null;
		this.read = /* @__PURE__ */ new Map();
		this.stat = {
			on: false,
			candidates: 0,
			buildings: 0,
			onScreen: 0,
			hidden: 0,
			placed: 0,
			collectMs: 0,
			placeMs: 0
		};
		this.canvas = document.createElement("canvas");
		this.canvas.className = "roof-labels";
		this.canvas.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;visibility:hidden";
		deps.before.before(this.canvas);
		this.pen = this.canvas.getContext("2d");
		const soon = () => {
			if (this.on && !this.timer) this.timer = setTimeout(() => {
				this.timer = 0;
				this.collect();
			}, COLLECT_WAIT_MS);
		};
		deps.map.on("moveend", () => {
			if (!this.on) return;
			if (!deps.turning()) {
				this.dirty = true;
				deps.map.triggerRepaint();
			}
			soon();
		});
		deps.map.on("sourcedata", (event) => {
			if (event.isSourceLoaded && [
				"bld",
				"ofm",
				"bm-bld-name",
				"bm-poi-latin",
				"shops",
				"bm-shop-latin"
			].includes(event.sourceId)) soon();
		});
	}
	stats() {
		return {
			...this.stat,
			on: this.on,
			placed: this.placed.length,
			...this.pixel ? { sprites: this.pixel.stats() } : {}
		};
	}
	set(on) {
		if (on === this.on) {
			if (on) {
				this.hideLayers();
				this.dirty = true;
				this.deps.map.triggerRepaint();
			}
			return;
		}
		this.on = on;
		for (const [, id] of SOURCES) if (this.deps.map.getLayer(id)) this.deps.map.setLayoutProperty(id, "visibility", on ? "none" : "visible");
		if (on) this.collect();
		else {
			this.pixel?.clear();
			this.glass?.clear();
			this.dropKeep();
			this.candidates = [];
			this.placed = [];
			this.alpha.clear();
			this.leaving.clear();
			this.lastM = null;
			this.grid = new BuildingGrid(1);
			this.gridDone = null;
			this.pointsDone = null;
			this.read.clear();
			this.readTiles = createTileReader(this.deps.map);
			this.show(false);
		}
		this.deps.map.triggerRepaint();
	}
	hideLayers() {
		const map = this.deps.map;
		for (const [, id] of SOURCES) {
			const layer = map.getLayer(id);
			if (!layer) continue;
			if (map.getLayoutProperty(id, "visibility") !== "none") map.setLayoutProperty(id, "visibility", "none");
			const keep = KEEP + id, sourceLayer = layer.sourceLayer, filter = map.getFilter(id);
			if (!map.getLayer(keep)) map.addLayer({
				id: keep,
				type: "circle",
				source: layer.source,
				...sourceLayer ? { "source-layer": sourceLayer } : {},
				minzoom: layer.minzoom,
				...filter ? { filter } : {},
				paint: {
					"circle-opacity": 0,
					"circle-stroke-opacity": 0
				}
			});
		}
	}
	dropKeep() {
		for (const [, id] of SOURCES) if (this.deps.map.getLayer(KEEP + id)) this.deps.map.removeLayer(KEEP + id);
	}
	show(on) {
		if (on !== this.shown) {
			this.shown = on;
			this.canvas.style.visibility = on ? "" : "hidden";
		}
	}
	collect() {
		if (!this.on) return;
		if (this.deps.away()) {
			if (!this.timer) this.timer = setTimeout(() => {
				this.timer = 0;
				this.collect();
			}, COLLECT_WAIT_MS);
			return;
		}
		this.hideLayers();
		const t0 = performance.now(), map = this.deps.map, bounds = map.getBounds();
		const padLng = (bounds.getEast() - bounds.getWest()) / 2, padLat = (bounds.getNorth() - bounds.getSouth()) / 2;
		const area = {
			west: mercX(bounds.getWest() - padLng),
			east: mercX(bounds.getEast() + padLng),
			north: mercY(bounds.getNorth() + padLat),
			south: mercY(bounds.getSouth() - padLat),
			mpu: mercPerMeter(map.getCenter().lat)
		}, areaKey = Object.values(area).join();
		const { minH, missingH, squeeze } = this.deps.heights(), lowMax = this.deps.lowRise()?.maxHeightM ?? null;
		const gridKey = joinStamps(this.stampOf("bld"), areaKey, minH, missingH, lowMax ?? "none", squeeze ? `${squeeze.aboveM}x${squeeze.ratio}` : "flat");
		if (gridKey === null || gridKey !== this.gridDone) {
			this.grid = this.readGrid(area, minH, missingH, lowMax, squeeze);
			this.gridDone = gridKey;
		}
		const layers = this.readPoints(), pointsKey = joinStamps(areaKey, ...layers.map((layer) => layer.key));
		if (pointsKey === null || pointsKey !== this.pointsDone) {
			this.candidates = nearby(layers.map((layer) => layer.points), area);
			this.pointsDone = pointsKey;
		}
		this.dirty = true;
		this.sweep = true;
		this.stat.candidates = this.candidates.length;
		this.stat.buildings = this.grid.count;
		this.stat.collectMs = Math.round((performance.now() - t0) * 10) / 10;
		map.triggerRepaint();
	}
	readGrid({ west, east, north, south, mpu }, minH, missingH, lowMax, squeeze) {
		const grid = new BuildingGrid(24 * mpu);
		for (const part of this.readTiles("grid", "bld", { sourceLayer: "building" }, "", packFootprints)) for (const { ring, x0, y0, x1, y1, raw } of part) {
			if (x1 < west || x0 > east || y1 < north || y0 > south) continue;
			const h = squeezeHeight(Math.max(minH, Number.isFinite(raw) ? raw : missingH), squeeze);
			grid.add({
				ring,
				x0,
				y0,
				x1,
				y1,
				h,
				low: lowMax !== null && h < lowMax && !isLargeUnknownHeight(raw, ringArea(ring) / (mpu * mpu))
			});
		}
		return grid;
	}
	readPoints() {
		const map = this.deps.map, zoom = map.getZoom(), found = [];
		for (const [kind, layerId] of SOURCES) {
			const layer = map.getLayer(layerId);
			if (!layer || zoom < layer.minzoom) {
				this.read.delete(layerId);
				continue;
			}
			const filter = map.getFilter(layerId), sourceLayer = layer.sourceLayer;
			const key = joinStamps(layerId, layer.source, sourceLayer ?? "", this.stampOf(layer.source), lang(), JSON.stringify(filter ?? null)), before = this.read.get(layerId);
			if (key !== null && before?.key === key) {
				found.push(before);
				continue;
			}
			const { base, keeps } = splitPicked(filter);
			const points = this.readTiles(layerId, layer.source, {
				...sourceLayer ? { sourceLayer } : {},
				...base ? { filter: base } : {}
			}, lang(), (features) => {
				const list = [];
				for (const feature of features) {
					if (feature.geometry.type !== "Point") continue;
					const [lng, lat] = feature.geometry.coordinates;
					const props = feature.properties, text = kind === "bld" ? typeof props.label === "string" ? props.label : null : this.deps.poiText(props);
					if (!text) continue;
					const id = `${kind}|${text}|${lng.toFixed(5)},${lat.toFixed(5)}`;
					list.push({
						tag: kind === "shop" ? pickTag(props, feature.id) : null,
						point: {
							kind,
							id,
							x: mercX(lng),
							y: mercY(lat),
							text,
							rank: Number(props.rank) || 0,
							icon: kind === "shop" || kind === "poi" && props.class === "hospital" ? this.deps.poiKind(props) : null,
							school: kind !== "bld" && SCHOOL.has(String(props.class))
						}
					});
				}
				return list;
			}).flat().filter(({ tag }) => !keeps || !tag || keeps(tag)).map(({ point }) => point);
			if (key === null) this.read.delete(layerId);
			else this.read.set(layerId, {
				key,
				points
			});
			found.push({
				key,
				points
			});
		}
		return found;
	}
	scaleNow(zoom) {
		const map = this.deps.map, grow = cityGrow(this.deps.phone, zoom), low = this.deps.lowRise(), lowK = low ? smoothstep(low.zoom[0], low.zoom[1], zoom) : 1;
		const centre = map.getCenter(), cx = mercX(centre.lng), cy = mercY(centre.lat), mpu = mercPerMeter(centre.lat), phone = this.deps.phone;
		return (footprint) => grow * (footprint.low ? lowK : 1) * (phone ? cityFarFade(Math.hypot((footprint.x0 + footprint.x1) / 2 - cx, (footprint.y0 + footprint.y1) / 2 - cy) / mpu, zoom) : 1);
	}
	look(kind) {
		const map = this.deps.map, id = LAYERS[kind];
		const color = map.getPaintProperty(id, "text-color"), halo = map.getPaintProperty(id, "text-halo-color"), width = map.getPaintProperty(id, "text-halo-width"), opacity = map.getPaintProperty(id, "text-opacity");
		return {
			color: typeof color === "string" ? color : "#8a7f6d",
			halo: typeof halo === "string" ? halo : "rgba(255,255,255,.9)",
			haloWidth: typeof width === "number" ? width : 1.4,
			opacity: typeof opacity === "number" ? opacity : 1
		};
	}
	textSize(kind, zoom) {
		return kind === "bld" ? 9 + 1.5 * Math.max(0, Math.min(1, (zoom - 17) / 2)) : 11;
	}
	measure(text, size, kind) {
		if (this.pixel) return this.pixel.measure(text, size, kind === "shop" ? 8 : 7, this.pr, wrapText);
		const key = `${size}|${kind}|${text}`;
		let found = this.measures.get(key);
		if (!found) {
			if (this.measures.size > 3e3) this.measures.clear();
			this.pen.font = `${size}px ${FONT}`;
			const lines = wrapText(text, (kind === "shop" ? 8 : 7) * size, (part) => this.pen.measureText(part).width);
			found = {
				lines,
				width: Math.max(...lines.map((line) => this.pen.measureText(line).width))
			};
			this.measures.set(key, found);
		}
		return found;
	}
	lineH(size) {
		return this.pixel ? this.pixel.lineHeight(size, this.pr) : size * 1.2;
	}
	icon(kind) {
		if (this.icons.has(kind)) return this.icons.get(kind);
		const image = this.deps.map.getImage(`poi-${kind}`);
		let canvas = null;
		if (image) {
			const { width, height, data } = image.data;
			canvas = document.createElement("canvas");
			canvas.width = width;
			canvas.height = height;
			canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
		}
		if (canvas && this.pixel) canvas = this.pixel.icon(canvas);
		this.icons.set(kind, canvas);
		return canvas;
	}
	draw(M, avoid, gl = null) {
		if (!this.on) return;
		if (this.deps.away()) {
			this.show(false);
			this.lastM = null;
			return;
		}
		const pixel = placeLookFor(this.canvas);
		if (pixel !== this.pixel) {
			this.pixel?.clear();
			this.pixel = pixel;
			this.icons.clear();
			this.dirty = true;
		}
		const map = this.deps.map, view = map.getCanvas(), W = view.clientWidth, H = view.clientHeight, now = performance.now();
		const moved = !this.lastM || this.lastM.some((value, index) => value !== M[index]);
		const looks = new Map(Object.keys(LAYERS).map((kind) => [kind, this.look(kind)])), lookKey = JSON.stringify([...looks.values()]);
		const restyled = lookKey !== this.lookKey;
		this.lookKey = lookKey;
		const ratio = Math.min(globalThis.devicePixelRatio || 1, this.deps.phone ? 2 : 3), onGlass = !!gl && !pixel && Math.abs(gl.canvas.width - W * ratio) <= 1 && Math.abs(gl.canvas.height - H * ratio) <= 1 && !gl.isContextLost() && !this.glass?.broken;
		const swapped = onGlass === !this.glass?.last.length && this.placed.length > 0;
		if (!moved && !this.dirty && !this.fading && !restyled && !swapped) {
			if (onGlass && this.glass) this.glass.redraw();
			return;
		}
		const zoom = map.getZoom(), pr = ratio, CW = Math.round(W * pr), CH = Math.round(H * pr);
		this.pr = pr;
		const boardW = onGlass ? 1 : CW, boardH = onGlass ? 1 : CH;
		if (this.canvas.width !== boardW || this.canvas.height !== boardH) {
			this.canvas.width = boardW;
			this.canvas.height = boardH;
		}
		this.canvas.style.width = view.style.width;
		this.canvas.style.height = view.style.height;
		const scale = this.scaleNow(zoom), mpu = mercPerMeter(map.getCenter().lat);
		const project = (candidate) => {
			const roof = this.grid.roofAt(candidate.x, candidate.y, scale), zM = (roof ? roof.h * scale(roof) : 0) + LIFT_M, z = zM * mpu, { x, y } = candidate;
			const cx = M[0] * x + M[4] * y + M[8] * z + M[12], cy = M[1] * x + M[5] * y + M[9] * z + M[13], cw = M[3] * x + M[7] * y + M[11] * z + M[15];
			if (!(cw > 0)) return null;
			return {
				sx: (cx / cw * .5 + .5) * W,
				sy: (.5 - cy / cw * .5) * H,
				zM
			};
		};
		if (this.dirty || moved && now - this.placedAt > (this.deps.turning() ? TURN_PLACE_MS : PLACE_MS)) {
			const t0 = performance.now(), eye = map.painter.transform, camera = eye.getCameraLngLat(), camX = mercX(camera.lng), camY = mercY(camera.lat), camZ = eye.getCameraAltitude();
			const shownBefore = new Set(this.placed.map((item) => item.c.id)), order = [...this.candidates].sort(labelOrder(shownBefore)), items = [];
			let onScreen = 0, hidden = 0;
			for (const candidate of order) {
				const layer = map.getLayer(LAYERS[candidate.kind]);
				if (!layer || zoom < layer.minzoom) continue;
				if (candidate.signed && zoom >= 18) continue;
				const at = project(candidate);
				if (!at) continue;
				if (at.sx < -40 || at.sx > W + 40 || at.sy < -40 || at.sy > H + 40) continue;
				onScreen++;
				if (this.grid.blocked(candidate.x, candidate.y, at.zM, camX, camY, camZ, mpu, scale)) {
					hidden++;
					continue;
				}
				items.push(this.layout(candidate, at.sx, at.sy, zoom));
			}
			const twin = (index, placed) => placed.some((other) => {
				const one = items[index].c, two = items[other].c;
				return one.text === two.text && Math.hypot(one.x - two.x, one.y - two.y) < TWIN_M * mpu;
			});
			this.placed = placeBoxes(items.map((item) => item.box), avoid(), 64, pixel ? twin : void 0).map((index) => items[index]);
			this.placedAt = now;
			this.dirty = false;
			this.stat.onScreen = onScreen;
			this.stat.hidden = hidden;
			this.stat.placeMs = Math.round((performance.now() - t0) * 10) / 10;
		} else this.placed = this.placed.flatMap((item) => {
			const at = project(item.c);
			return at ? [this.layout(item.c, at.sx, at.sy, zoom)] : [];
		});
		this.lastM = Array.from(M);
		const step = (this.frameAt ? Math.min(100, now - this.frameAt) : FADE_MS) / FADE_MS, live = new Map(this.placed.map((item) => [item.c.id, item]));
		this.frameAt = now;
		this.fading = false;
		const drawn = [];
		for (const item of this.placed) if (!this.alpha.has(item.c.id)) this.alpha.set(item.c.id, 0);
		for (const [id, value] of this.alpha) {
			const target = live.has(id) ? 1 : 0, next = target ? Math.min(1, value + step) : Math.max(0, value - step);
			let item = live.get(id);
			if (!item) {
				const old = this.leaving.get(id), at = old && project(old.c);
				item = at ? this.layout(old.c, at.sx, at.sy, zoom) : void 0;
			}
			if (!item || next <= 0 && !target) {
				this.alpha.delete(id);
				this.leaving.delete(id);
				continue;
			}
			this.alpha.set(id, next);
			this.leaving.set(id, item);
			if (next !== target) this.fading = true;
			drawn.push([item, next]);
		}
		if (pixel && this.sweep && !this.fading) {
			this.sweep = false;
			pixel.keepOnly(drawn.map(([item]) => item.lines));
		}
		if (onGlass) {
			this.show(false);
			drawn.sort((one, two) => one[0].sy - two[0].sy);
			const style = JSON.stringify([pr, ...[...looks.values()].map(({ color, halo, haloWidth, opacity }) => [
				color,
				halo,
				haloWidth,
				opacity
			])]);
			if (style !== this.style) {
				this.style = style;
				this.texts.clear();
				this.images.clear();
			}
			const glass = this.glass ??= new RoofLabelGL(gl);
			glass.draw(drawn.map(([item, value]) => this.sprite(item, looks.get(item.c.kind), value, pr)), style);
			this.prepare(glass, looks, zoom, pr);
			if (this.fading) map.triggerRepaint();
			return;
		}
		if (this.glass) {
			if (pixel) {
				if (this.glass.texture) this.glass.clear();
			} else this.glass.last = [];
		}
		const pen = this.pen;
		pen.setTransform(1, 0, 0, 1, 0, 0);
		pen.clearRect(0, 0, CW, CH);
		this.show(drawn.length > 0);
		if (!drawn.length) return;
		pen.setTransform(pr, 0, 0, pr, 0, 0);
		pen.textAlign = "center";
		pen.textBaseline = "top";
		pen.lineJoin = "round";
		drawn.sort((one, two) => one[0].sy - two[0].sy);
		for (const [item, value] of drawn) {
			const look = looks.get(item.c.kind);
			pen.globalAlpha = value * look.opacity;
			if (item.c.icon) {
				const icon = this.icon(item.c.icon);
				if (icon) {
					const snap = (px) => pixel ? Math.round(px * pr) / pr : px;
					pen.imageSmoothingEnabled = !pixel || !!pixel.smooth;
					pen.drawImage(icon, snap(item.sx - 8), snap(item.sy - 8), 16, 16);
				}
			}
			if (pixel) {
				pixel.draw(pen, item.lines, item.sx, this.textTop(item.c.kind, item.sy, item.size, item.lines.length), item.size, pr);
				continue;
			}
			pen.font = `${item.size}px ${FONT}`;
			pen.lineWidth = look.haloWidth * 2;
			pen.strokeStyle = look.halo;
			pen.fillStyle = look.color;
			const lineH = item.size * 1.2, top = this.textTop(item.c.kind, item.sy, item.size, item.lines.length);
			item.lines.forEach((line, index) => {
				pen.strokeText(line, item.sx, top + index * lineH);
				pen.fillText(line, item.sx, top + index * lineH);
			});
		}
		pen.globalAlpha = 1;
		if (this.fading) map.triggerRepaint();
	}
	sprite({ c, lines, size, sx, sy }, look, value, pr) {
		const step = Math.round(size * 4) / 4;
		return {
			pieces: this.pieces(c, lines, step, look, pr),
			x: sx * pr,
			y: sy * pr,
			scale: size / step,
			alpha: value
		};
	}
	pieces({ kind, icon: iconKind }, lines, size, look, pr) {
		const key = `${kind}|${size}|${iconKind ?? ""}|${lines.join("\n")}`, known = this.texts.get(key);
		if (known) return known;
		if (this.texts.size > 3e3) {
			this.texts.clear();
			this.images.clear();
		}
		const icon = iconKind ? this.icon(iconKind) : null, first = this.textTop(kind, 0, size, lines.length), found = [];
		if (icon) {
			const edge = Math.ceil(8 * pr) + 1;
			found.push({
				x: 0,
				y: 0,
				image: {
					key: `${kind}|icon|${iconKind}`,
					left: -edge,
					top: -edge,
					width: edge * 2,
					height: edge * 2,
					paint: (pen) => {
						pen.scale(pr, pr);
						pen.globalAlpha = look.opacity;
						pen.imageSmoothingEnabled = true;
						pen.drawImage(icon, -8, -8, 16, 16);
					}
				}
			});
		}
		lines.forEach((line, index) => {
			const y = Math.round((first + index * size * 1.2) * pr), marks = this.marks(line, size, pr);
			for (const halo of [true, false]) for (const { text, width, x, phase } of marks) found.push({
				x,
				y,
				image: this.image(text, width, size, phase, halo, look, pr)
			});
		});
		this.texts.set(key, found);
		return found;
	}
	marks(line, size, pr) {
		const { pen } = this;
		pen.font = `${size}px ${FONT}`;
		const widthOf = (text) => pen.measureText(text).width, start = -widthOf(line) / 2;
		let before = "";
		return (APART.test(line) ? [...line] : [line]).flatMap((text) => {
			before += text;
			if (!text.trim()) return [];
			const width = widthOf(text), at = Math.round((start + widthOf(before) - width) * pr * PHASES), x = Math.floor(at / PHASES);
			return [{
				text,
				width,
				x,
				phase: at - x * PHASES
			}];
		});
	}
	image(text, width, size, phase, halo, look, pr) {
		const key = `${halo ? `halo|${look.halo}|${look.haloWidth}` : `text|${look.color}`}|${look.opacity}|${size}|${phase}|${text}`, known = this.images.get(key);
		if (known) return known;
		const edge = (halo ? look.haloWidth : 0) + 1.5, shift = phase / PHASES, left = -Math.ceil(edge * pr), top = left;
		const image = {
			key,
			left,
			top,
			width: Math.ceil(shift + (width + edge) * pr) - left,
			height: Math.ceil((size * 1.2 + edge) * pr) - top,
			paint: (pen) => {
				pen.translate(shift, 0);
				pen.scale(pr, pr);
				pen.globalAlpha = look.opacity;
				pen.textAlign = "left";
				pen.textBaseline = "top";
				pen.lineJoin = "round";
				pen.font = `${size}px ${FONT}`;
				if (halo) {
					pen.lineWidth = look.haloWidth * 2;
					pen.strokeStyle = look.halo;
					pen.strokeText(text, 0, 0);
				} else {
					pen.fillStyle = look.color;
					pen.fillText(text, 0, 0);
				}
			}
		};
		this.images.set(key, image);
		return image;
	}
	prepare(glass, looks, zoom, pr) {
		const step = (kind) => Math.round(this.textSize(kind, zoom) * 4) / 4, kinds = [...looks.keys()].filter((kind) => zoom >= (this.deps.map.getLayer(LAYERS[kind])?.minzoom ?? Infinity)), key = `${this.style}|${kinds.map((kind) => kind + step(kind)).join()}`;
		if (this.soonOf !== this.candidates || this.soonKey !== key) {
			this.soonOf = this.candidates;
			this.soonKey = key;
			this.soon = this.candidates.filter(({ kind }) => kinds.includes(kind));
			glass.waiting = [];
		}
		if (glass.waiting.length) return;
		for (const candidate of this.soon.splice(-SOON_READ)) {
			const size = step(candidate.kind);
			for (const { image } of this.pieces(candidate, this.measure(candidate.text, size, candidate.kind).lines, size, looks.get(candidate.kind), pr)) if (!glass.slots.has(image.key)) glass.waiting.push(image);
		}
	}
	textTop(kind, sy, size, lines) {
		if (kind === "bld") return sy - lines * this.lineH(size) / 2;
		return sy + (kind === "shop" ? .75 : .3) * size;
	}
	layout(candidate, sx, sy, zoom) {
		const size = this.textSize(candidate.kind, zoom), { lines, width } = this.measure(candidate.text, size, candidate.kind), pad = PAD[candidate.kind];
		const top = this.textTop(candidate.kind, sy, size, lines.length), bottom = top + lines.length * this.lineH(size);
		const box = {
			left: sx - width / 2 - pad,
			right: sx + width / 2 + pad,
			top: Math.min(top, candidate.icon ? sy - 8 : top) - pad,
			bottom: bottom + pad
		};
		if (candidate.icon) {
			box.left = Math.min(box.left, sx - 8 - pad);
			box.right = Math.max(box.right, sx + 8 + pad);
		}
		return {
			c: candidate,
			sx,
			sy,
			size,
			lines,
			width,
			box
		};
	}
};
export { BuildingGrid, KIND_ORDER, RoofLabels, entryT, labelOrder, mercPerMeter, mercX, mercY, nearby, placeBoxes, pointInRing, snapSchools, wrapText };
