// web/bus/regions.mts
var BUS_REGIONS = [{
	id: "gyeonggi",
	prefix: "g",
	base: "/data/bus/gyeonggi",
	staleMs: 24e4,
	stopMs: 51e3,
	meterMs: 67
}];
var busRegionOf = (routeId) => BUS_REGIONS.find((region) => routeId.startsWith(region.prefix)) ?? null;
var REGION_SHORT_M = 20;
var regionLimit = (mark, next) => Math.max(mark, (next ?? mark) - REGION_SHORT_M);
function regionLead({ stopMs, meterMs }, mark, next, since, at) {
	const length = Math.max(0, (next ?? mark) - mark);
	return Math.min(regionLimit(mark, next), mark + length * Math.max(0, at - since) / (stopMs + length * meterMs));
}
function readRegionIndex(raw) {
	const index = raw;
	if (index?.schemaVersion !== 1 || !Array.isArray(index.routes) || !Array.isArray(index.cell) || !index.cells) throw new Error("Unsupported bus region index");
	return {
		routes: index.routes,
		cell: index.cell,
		cells: index.cells
	};
}
function readRegionRoute(raw) {
	const file = raw;
	if (file?.schemaVersion !== 1 || typeof file.id !== "string" || !Array.isArray(file.path) || file.path.length < 4 || !Array.isArray(file.stops)) throw new Error("Unsupported bus region route");
	const path = [];
	let lng = 0, lat = 0;
	for (let at = 0; at + 1 < file.path.length; at += 2) {
		lng += file.path[at];
		lat += file.path[at + 1];
		path.push([lng / 1e5, lat / 1e5]);
	}
	const stops = file.stops.map(([point, id, name]) => {
		const at = path[point];
		if (!at) throw new Error("Unsupported bus region route");
		return {
			id,
			name,
			lng: at[0],
			lat: at[1]
		};
	});
	return {
		id: file.id,
		name: file.name,
		type: file.type === "maeul" ? "village" : file.type,
		start: file.start,
		end: file.end,
		path,
		stops,
		points: file.stops.map((stop) => stop[0]),
		passing: file.stops.map((stop) => stop[3] === 1)
	};
}
function regionCandidates(index, box, centre) {
	const [tall, wide] = index.cell, centreX = centre[0] / wide - .5, centreY = centre[1] / tall - .5;
	const cells = [];
	for (let row = Math.floor(box[1] / tall); row <= Math.floor(box[3] / tall); row++) for (let column = Math.floor(box[0] / wide); column <= Math.floor(box[2] / wide); column++) cells.push({
		key: `${row}_${column}`,
		distance: Math.hypot(column - centreX, row - centreY)
	});
	cells.sort((first, second) => first.distance - second.distance);
	return [...new Set(cells.flatMap((cell) => index.cells[cell.key] ?? []))].flatMap((at) => index.routes[at]?.id ?? []);
}
function regionRouteRank(route, measure) {
	let best = null;
	route.stops.forEach((stop, at) => {
		const distance = route.passing[at] ? null : measure([stop.lng, stop.lat]);
		if (distance != null && (best == null || distance < best)) best = distance;
	});
	return best;
}
var PICK = 8;
var FILES_MAX = 40;
async function pickRegionRoutes(ids, measure, load) {
	const look = ids.slice(0, FILES_MAX), found = [];
	for (let at = 0; at < look.length && found.length < PICK; at += PICK) for (const route of await Promise.all(look.slice(at, at + PICK).map(load))) {
		const rank = route && regionRouteRank(route, measure);
		if (route && rank != null) found.push({
			route,
			rank
		});
	}
	return found.sort((first, second) => first.rank - second.rank || first.route.id.localeCompare(second.route.id)).slice(0, PICK).map((item) => item.route);
}
var FILES_KEEP = 400;
var BusRegionFeed = class {
	region;
	index = null;
	indexLoading = false;
	files = /* @__PURE__ */ new Map();
	picked = null;
	picking = null;
	requested = [];
	key = null;
	mode = "unavailable";
	states = {};
	pollMs = 3e4;
	rtt = 500;
	nearbyAt = -Infinity;
	controller = null;
	timer = 0;
	retry = 0;
	constructor(region) {
		this.region = region;
	}
	halt() {
		clearTimeout(this.timer);
		this.timer = 0;
		this.controller?.abort();
		this.controller = null;
		this.key = null;
	}
	stop() {
		this.halt();
		clearTimeout(this.retry);
		this.retry = 0;
		this.picking = null;
	}
	remember(route) {
		this.files.delete(route.id);
		this.files.set(route.id, route);
		if (this.files.size > FILES_KEEP) this.files.delete(this.files.keys().next().value);
	}
};
export { BUS_REGIONS, BusRegionFeed, busRegionOf, pickRegionRoutes, readRegionIndex, readRegionRoute, regionCandidates, regionLead, regionLimit, regionRouteRank };
