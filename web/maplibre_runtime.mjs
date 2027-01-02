import { lang, localizeDom, publicWordsReady, stationName, tr, withLang } from "./i18n/index.mjs";
import { NEW_NAMES, createRouter, key, normStatus } from "./lib/routing.mjs";
import { seoulSun, sunPosition as sunPosition$1 } from "./lib/sun.mjs";
import "./lib/romanize.mjs";
import "./lib/katakana.mjs";
import "./lib/course.mjs";
import "./lib/place-search.mjs";
import { learnPlaces } from "./lib/place-name.mjs";
import { APP_SERVER_ORIGIN, appMapMode, serverUrl } from "./lib/server_url.mjs";
import { __vitePreload } from "./_virtual/_vite/preload-helper.mjs";
import "./lib/place-book.mjs";
import "./lib/time-wheel.mjs";
import "./lib/walk_turns.mjs";
import "./lib/ride-along.mjs";
import { createCrowdLayer } from "./map/crowd.mjs";
import { createMapPress, createPinFollow } from "./ui/map_press.mjs";
import { forgetDraftHere, initJourney } from "./lib/journey-ui.mjs";
import { createElement as k, render as K } from "./npm/preact/dist/preact.mjs";
import "./lib/where_motion.mjs";
import "./npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import "./components/icons.mjs";
import { createEventLayer, eventModalView, eventRowView, eventRows, eventTapInfo, wordsOf } from "./map/events.mjs";
import { drawCrowdTip } from "./components/crowd_line.mjs";
import "./components/place_search.mjs";
import "./components/journey_summary.mjs";
import "./components/time_field.mjs";
import "./components/journey_when.mjs";
import "./components/chip.mjs";
import "./components/turn_line.mjs";
import "./components/step_list.mjs";
import "./components/route_card.mjs";
import "./npm/preact/hooks/dist/hooks.mjs";
import "./components/ticket_picks.mjs";
import "./components/segmented.mjs";
import "./components/station_sheet.mjs";
import { clearJourney, drawJourney } from "./ui/journey_sheet.mjs";
import "./modes/basic/park.mjs";
import "./modes/coaster/metrics.mjs";
import { SEOUL_CITY_STYLE } from "./modes/basic/city.mjs";
import { createCoasterTrack } from "./modes/coaster/track.mjs";
import { createCoasterGeometry } from "./modes/coaster/geometry.mjs";
import { createCoasterEnter } from "./modes/coaster/enter.mjs";
import { createCoasterMotion } from "./modes/coaster/motion.mjs";
import { COCKPIT_NEAR_M, nearMatrix, seatLabel, seatPickerHTML } from "./modes/coaster/first_person.mjs";
import { createCoasterRide } from "./modes/coaster/ride.mjs";
import "./components/sheet_frame.mjs";
import "./ui/sheet_grab.mjs";
import { createBottomSheet } from "./ui/sheet.mjs";
import "./ui/station_sheet.mjs";
import "./components/train_sheet.mjs";
import "./ui/train_sheet.mjs";
import "./components/live_notice.mjs";
import { createPopups } from "./ui/popups.mjs";
import { clearBusSheet, drawBusSheet } from "./bus/sheet_view.mjs";
import { createPlaceHistory } from "./lib/place-history.mjs";
import "./components/drawer.mjs";
import "./components/login_button.mjs";
import "./user/bug_report.mjs";
import "./components/settings.mjs";
import { settingsMenu } from "./ui/settings_menu.mjs";
import { createLiveFeed } from "./trains/live_feed.mjs";
import { createJourneyMap } from "./ui/journey.mjs";
import { COMPASS_POINTS, headingYaw, isFaint, steadyCompassPoint, turnDeg } from "./lib/heading.mjs";
import { createCompass } from "./ui/compass.mjs";
import { createHeadingUp } from "./ui/heading_up.mjs";
import { browserLocationConsent, markLocationPress } from "./user/location_consent.mjs";
import { createRideAlong } from "./ui/ride_along.mjs";
import { forgetRideHere, loadRide, saveRide } from "./lib/ride_resume.mjs";
import { rideAlertSink } from "./ui/ride_alerts.mjs";
import { warmArrival } from "./components/ride_arrival.mjs";
import "./components/layer_sheet.mjs";
import "./lib/ride-share-send.mjs";
import "./components/ride_share.mjs";
import { drawRideCard } from "./components/ride_card.mjs";
import { LINE_COLORS } from "./lib/line_colors.mjs";
import { createRideShareSend } from "./ui/ride_share_send.mjs";
import { installAppDiag } from "./lib/app_diag.mjs";
import { startAnalytics } from "./lib/analytics.mjs";
import { appNoticeLift, createAppBridge } from "./ui/app_bridge.mjs";
import { createEmbedMove, fromIntroSite, inIntroSite } from "./ui/embed_move.mjs";
import { createHeadingClock, delayText, gapText, platformName, refreshHz } from "./lib/measure.mjs";
import { useFirstVertex } from "./map/first_vertex.mjs";
import { createTrainOverlay } from "./map/overlay.mjs";
import { StaticLayer } from "./map/static_layer.mjs";
import { createSmoothTarget } from "./map/smooth_target.mjs";
import { monumentBuildingFilter } from "./city/monuments_data.mjs";
import "./lib/label-lines.mjs";
import { buildingHeightM, nearBox as nearBox$1, squeezeHeight } from "./map/building_props.mjs";
import "./map/tile_stamp.mjs";
import { BUILDING_NAME_LAYER, setBuildingKind } from "./map/buildings.mjs";
import "./city/road_width.mjs";
import "./map/real_roads.mjs";
import "./map/building_merge.mjs";
import "./map/tile_jobs.mjs";
import "./map/tilejson.mjs";
import "./map/building_use.mjs";
import "./map/shop_floors.mjs";
import "./map/shop_kinds.mjs";
import "./map/tile_refilter.mjs";
import { shopName } from "./map/shops.mjs";
import "./map/sidewalks.mjs";
import { addBasemap as addBasemap$1, dropCreditLater, placeNameKeys, poiKind, registerExitLayers, registerLocationLayers, registerTransitLayers } from "./map/layers.mjs";
import { capTileCache } from "./map/tile_cache.mjs";
import { LABEL_GRAPHEMES_URL } from "./map/label_graphemes.mjs";
import { ownGpsWatch } from "./map/gps_watch.mjs";
import { createMapTheme } from "./map/theme.mjs";
import "./modes/merge.mjs";
import { createModeRegistry } from "./modes/index.mjs";
import { createUserPrefs, prebuildStart, saverStart } from "./user/prefs.mjs";
import { CITY_FAMILY, NATIONS, STARCRAFT, createModeController, createModeGate } from "./modes/transition.mjs";
import { zoomOutSettings } from "./modes/zoom_out.mjs";
import "./modes/basic/palette.mjs";
import basic_default from "./modes/basic/index.mjs";
import simcity_default from "./modes/simcity/index.mjs";
import "./modes/joseon/style.mjs";
import joseon_default from "./modes/joseon/index.mjs";
import coaster_default from "./modes/coaster/index.mjs";
import "./modes/starcraft/style.mjs";
import starcraft_default from "./modes/starcraft/index.mjs";
import "./modes/sketch/style.mjs";
import sketch_default from "./modes/sketch/index.mjs";
import "./lib/pen_lines.mjs";
import "./lib/paper_grain.mjs";
import { applyWatercolorGround } from "./modes/sketch/ground.mjs";
import { strokeLook } from "./modes/sketch/strokes.mjs";
import { dodgeSign, drawStationSigns, perspectiveRatio, signBounds, signCollisionLayout, signRows, signTextSize } from "./lib/station_signs.mjs";
import { applyWatercolorLabels } from "./modes/sketch/labels.mjs";
import { applyPenMarks } from "./modes/sketch/pen_marks.mjs";
import { setShaderLook } from "./lib/shader_look.mjs";
import "./modes/watercolor/style.mjs";
import watercolor_default from "./modes/watercolor/index.mjs";
import "./modes/colorpen/style.mjs";
import colorpen_default from "./modes/colorpen/index.mjs";
import "./city/watercolor_trees.mjs";
import "./modes/retro/style.mjs";
import "./modes/retro/village.mjs";
import "./modes/retro/signs.mjs";
import "./modes/retro/place_names.mjs";
import retro_default from "./modes/retro/index.mjs";
import flat_default from "./modes/flat/index.mjs";
import "./modes/nations/greece.mjs";
import "./modes/nations/netherlands.mjs";
import "./modes/nations/paris.mjs";
import "./modes/nations/egypt.mjs";
import nations_default from "./modes/nations/index.mjs";
import { UNIT_SHAPES } from "./modes/starcraft/unit_shapes.mjs";
import { buildBusDotMesh, registerBusLook } from "./bus/mesh.mjs";
import { unitBusLook } from "./modes/starcraft/units.mjs";
import { SunShadowLayer, hull } from "./map/sun.mjs";
import { createStationLabels } from "./map/labels.mjs";
import { ExitPillars, StationNameLayer } from "./map/platform.mjs";
import { createTrainPlanner } from "./trains/plan.mjs";
import { buildingDepthClass, trainLayerClass } from "./trains/draw.mjs";
import { clearEventModal, drawEventModal } from "./components/event_modal.mjs";
import { createFunPlaceLayer, funPlaceRouteName, funPlaceRowView, funPlaceRows, funPlaceTapInfo, funPlaceView } from "./map/fun_places.mjs";
import { drawEventList } from "./components/event_list.mjs";
import { createEventSheet } from "./ui/event_sheet.mjs";
import "./components/shop_glyph.mjs";
import { KindBar } from "./components/kind_bar.mjs";
import { clearFunPlaceModal, drawFunPlaceModal } from "./components/fun_place_modal.mjs";
import { createBuildingShops } from "./ui/building_shops.mjs";
import { clearBuildingShops, drawBuildingShops } from "./ui/building_shops_sheet.mjs";
import "./bus/regions.mjs";
import { journeyCasingPaint, journeyRidePaint, journeyStopPaint } from "./lib/journey_map_style.mjs";
import { busStopClearM, createBusLayer } from "./bus/layer.mjs";
import { AvatarRenderer, avatarScale, createMyMotion, registerAvatar } from "./map/avatar.mjs";
import { sprout_exports } from "./map/avatars/sprout.mjs";
import { builder_exports } from "./map/avatars/builder.mjs";
import { seonbi_exports } from "./map/avatars/seonbi.mjs";
import { visitor_exports } from "./map/avatars/visitor.mjs";
import { scv_exports } from "./map/avatars/scv.mjs";
import { drone_exports } from "./map/avatars/drone.mjs";
import { probe_exports } from "./map/avatars/probe.mjs";
import { buildChorongGlowMesh, buildChorongPostMesh, buildPalanquinMesh } from "./modes/joseon/palanquin.mjs";
import { COASTER_TRACK_FS, buildCoasterTrackMesh, coasterTrackVertexShader, packCoasterTrack, quadIndex } from "./modes/coaster/track_mesh.mjs";
import { NightLayer } from "./modes/coaster/night.mjs";
import { addCityLayers, applyCityStyle, applyGroundTexture, cityPalette } from "./city/style.mjs";
import "./city/zoom_gate.mjs";
import { CityLife } from "./city/life.mjs";
import { platformStroke } from "./lib/platform_stroke.mjs";
import { catchup, catchupAt } from "./lib/train_catchup.mjs";
import { closestPlatformPoint, extendStart, offsetCoords, trackStart } from "./lib/platform_route.mjs";
import { stops as stops$1 } from "./city/viaduct_snap.mjs";
import { CityViaduct } from "./city/viaduct.mjs";
import * as maplibregl from "./vendor/maplibre-gl.mjs";
// web/maplibre_runtime.mts
localizeDom(document);
var fakeGpsPage = new URLSearchParams(location.search).get("fakegps") === "1";
var fakeGps = fakeGpsPage ? await __vitePreload(() => import("./dev/fake_gps.mjs").then((mod) => mod.installFakeGps()), [], import.meta.url).catch(() => null) : null;
var fakeGpsSending = () => fakeGps?.faking() ?? false;
var modes = createModeRegistry([
	basic_default,
	simcity_default,
	joseon_default,
	coaster_default,
	...starcraft_default,
	retro_default,
	sketch_default,
	watercolor_default,
	colorpen_default,
	...nations_default,
	flat_default
]);
registerAvatar("sprout", sprout_exports);
registerAvatar("builder", builder_exports);
registerAvatar("seonbi", seonbi_exports);
registerAvatar("visitor", visitor_exports);
registerAvatar("scv", scv_exports);
registerAvatar("drone", drone_exports);
registerAvatar("probe", probe_exports);
for (const k of [
	"siegeTank",
	"ultralisk",
	"reaver"
]) registerBusLook(k, unitBusLook(k));
registerBusLook("palanquin", {
	build: buildPalanquinMesh,
	carriers: true,
	headlights: false,
	stop: buildChorongPostMesh,
	stopGlow: buildChorongGlowMesh,
	stopGrowFrom: 18
});
registerBusLook("dot", {
	build: buildBusDotMesh,
	effects: false
});
var JOSEON_STYLE = modes.settings("joseon").city.pack;
var json = (id) => JSON.parse(document.getElementById(id).textContent);
var stations = json("stationData").map((s) => NEW_NAMES[s.name] ? {
	...s,
	name: NEW_NAMES[s.name]
} : s);
json("lineCounts");
var paths = json("linePaths");
var colors = LINE_COLORS;
var HOME = {
	center: [126.98, 37.53],
	zoom: 10
};
var LINE_GAP = 5;
var edgeKey = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;
var { byId, stationByLine, route, learnDirections } = createRouter({
	stations,
	paths
});
var sunPosition = (date = window.__sunTime || /* @__PURE__ */ new Date()) => sunPosition$1(date);
var merc = (s) => s.m ??= maplibregl.MercatorCoordinate.fromLngLat([s.lon, s.lat]);
var edgeLines = /* @__PURE__ */ new Map();
Object.entries(paths).forEach(([line, chunks]) => chunks.forEach((ids) => ids.slice(1).forEach((b, i) => {
	const k = edgeKey(ids[i], b);
	if (!edgeLines.has(k)) edgeLines.set(k, /* @__PURE__ */ new Set());
	edgeLines.get(k).add(line);
})));
var edgeOffsets = /* @__PURE__ */ new Map();
function edgeOffset(line, a, b) {
	const pair = Math.min(a, b) * 1e6 + Math.max(a, b);
	let known = edgeOffsets.get(line);
	if (!known) edgeOffsets.set(line, known = /* @__PURE__ */ new Map());
	let offset = known.get(pair);
	if (offset !== void 0) return offset;
	const shared = [...edgeLines.get(edgeKey(a, b)) || [line]].sort((x, y) => x.localeCompare(y, "ko"));
	offset = (shared.indexOf(line) - (shared.length - 1) / 2) * LINE_GAP;
	known.set(pair, offset);
	return offset;
}
var shapes = {};
var stops = {};
var stopDirs = {};
var stopHalf = {};
var platformHalf = {};
var stopWidth = {};
var stopReach = {};
var stopPos = (line, s) => {
	const k = `${line}:${s.id}`, m = stops$1[k];
	return m ? [m[0], m[1]] : stops[k] || [s.lon, s.lat];
};
var stopMerc = /* @__PURE__ */ new Map();
var mercStop = (line, s) => {
	let known = stopMerc.get(line);
	if (!known) stopMerc.set(line, known = /* @__PURE__ */ new Map());
	let m = known.get(s.id);
	if (!m) {
		m = maplibregl.MercatorCoordinate.fromLngLat(stopPos(line, s));
		known.set(s.id, m);
	}
	return m;
};
function chaikin(pts, rounds = 3) {
	for (let r = 0; r < rounds && pts.length > 2; r++) {
		const out = [pts[0]];
		for (let i = 0; i < pts.length - 1; i++) {
			const a = pts[i], b = pts[i + 1];
			if (i > 0) out.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25]);
			if (i < pts.length - 2) out.push([a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]);
		}
		out.push(pts[pts.length - 1]);
		pts = out;
	}
	return pts;
}
var smoothCache = /* @__PURE__ */ new Map();
var edgeCoords = (line, lo, hi) => {
	const k = `${line}:${lo}:${hi}`;
	if (!shapes[k]) return [stopPos(line, byId.get(lo)), stopPos(line, byId.get(hi))];
	let c = smoothCache.get(k);
	if (!c) {
		c = chaikin(shapes[k]);
		smoothCache.set(k, c);
	}
	return c;
};
var basicRouteCache = /* @__PURE__ */ new Map();
var terminalStops = /* @__PURE__ */ new Set();
var stopLinks = /* @__PURE__ */ new Map();
for (const [line, chunks] of Object.entries(paths)) for (const ids of chunks) for (let i = 1; i < ids.length; i++) for (const [a, b] of [[ids[i - 1], ids[i]], [ids[i], ids[i - 1]]]) {
	const k = `${line}:${a}`;
	if (!stopLinks.has(k)) stopLinks.set(k, /* @__PURE__ */ new Set());
	stopLinks.get(k).add(b);
}
for (const [key, set] of stopLinks) if (set.size === 1) terminalStops.add(key);
var SLOT_EASE_M = 80;
function stopSlot(line, id, lo, hi) {
	let best = null;
	for (const n of stopLinks.get(`${line}:${id}`) || []) {
		const a = Math.min(id, n), b = Math.max(id, n), size = edgeLines.get(edgeKey(a, b))?.size || 1, o = a === lo && b === hi ? edgeOffset(line, a, b) : edgeOffset(line, a, b) * (id === hi === (id === a) ? 1 : -1);
		if (!best || size > best.size || size === best.size && Math.abs(o) < Math.abs(best.o)) best = {
			size,
			o
		};
	}
	return best ? best.o : edgeOffset(line, lo, hi);
}
var trackSlots = /* @__PURE__ */ new Map();
function slotsOf(line, lo, hi) {
	const pair = lo * 1e6 + hi;
	let known = trackSlots.get(line);
	if (!known) trackSlots.set(line, known = /* @__PURE__ */ new Map());
	let slots = known.get(pair);
	if (slots) return slots;
	const mid = edgeOffset(line, lo, hi), sLo = stopSlot(line, lo, lo, hi), sHi = stopSlot(line, hi, lo, hi);
	slots = {
		key: `${line}:${lo}:${hi}`,
		mid,
		sLo,
		sHi,
		shifted: Boolean(mid || sLo || sHi)
	};
	known.set(pair, slots);
	return slots;
}
function basicTrack(line, lo, hi) {
	const { key, mid, sLo, sHi, shifted } = slotsOf(line, lo, hi), zoom = shifted ? map.getZoom() : 0;
	let cached = basicRouteCache.get(key);
	if (cached?.zoom === zoom) return cached;
	const hLo = (platformHalf[`${line}:${lo}`] || PLATFORM_HALF) + 5, hHi = (platformHalf[`${line}:${hi}`] || PLATFORM_HALF) + 5, ease = (t) => {
		t = Math.max(0, Math.min(1, t));
		return t * t * (3 - 2 * t);
	};
	const slot = (d, total) => {
		const a = 1 - ease((d - hLo) / SLOT_EASE_M), b = 1 - ease((total - d - hHi) / SLOT_EASE_M);
		return (sLo * a + sHi * b + mid * Math.max(0, 1 - a - b)) / Math.max(1, a + b);
	};
	const train = offsetCoords(cityCoords(line, lo, hi), sLo === mid && sHi === mid ? mid : slot, map.getZoom()), coords = [...train];
	const terminal = (id) => terminalStops.has(`${line}:${id}`);
	if (terminal(lo)) coords.unshift(extendStart(train, platformHalf[`${line}:${lo}`] || PLATFORM_HALF));
	if (terminal(hi)) coords.push(extendStart([...train].reverse(), platformHalf[`${line}:${hi}`] || PLATFORM_HALF));
	cached = {
		zoom,
		train,
		coords,
		shifted
	};
	basicRouteCache.set(key, cached);
	return cached;
}
function buildLineFeatures() {
	const features = [], drawn = /* @__PURE__ */ new Set(), kind = modeCtl.settings().track.kind;
	Object.entries(paths).forEach(([line, chunks]) => chunks.forEach((ids) => ids.slice(1).forEach((b, i) => {
		const lo = Math.min(ids[i], b), hi = Math.max(ids[i], b), id = `${line}:${lo}:${hi}`;
		if (drawn.has(id) || !byId.has(lo) || !byId.has(hi)) return;
		drawn.add(id);
		const coords = kind === "coaster" ? coasterPath(line, lo, hi).pts.map((q) => new maplibregl.MercatorCoordinate(q.x, q.y).toLngLat().toArray()) : kind === "viaduct" ? cityCoords(line, lo, hi) : basicTrack(line, lo, hi).coords;
		features.push({
			type: "Feature",
			properties: {
				line,
				color: colors[line],
				offset: kind === "ground" ? 0 : edgeOffset(line, lo, hi)
			},
			geometry: {
				type: "LineString",
				coordinates: coords
			}
		});
	})));
	return features;
}
var edgeGeom = /* @__PURE__ */ new Map();
function geom(line, a, b) {
	return modeCtl.settings().track.kind === "coaster" ? coasterPath(line, a, b) : cityGeom(line, a, b);
}
var cityCoords = (line, lo, hi) => cityViaduct.snapped(line, lo, hi) || edgeCoords(line, lo, hi);
function cityGeom(line, a, b) {
	const pair = Math.min(a, b) * STATION_IDS + Math.max(a, b);
	let known = cityGeoms.get(line);
	if (!known) cityGeoms.set(line, known = /* @__PURE__ */ new Map());
	let g = known.get(pair);
	if (g) return g;
	if (known.size >= CITY_GEOMS_MAX) known.clear();
	g = snappedGeom(line, a, b);
	known.set(pair, g);
	return g;
}
var STATION_IDS = 32768;
var CITY_GEOMS_MAX = 1e3;
var cityGeoms = /* @__PURE__ */ new Map();
function snappedGeom(line, a, b) {
	const lo = Math.min(a, b), hi = Math.max(a, b), sn = cityViaduct.snapped(line, lo, hi);
	if (!sn) return realGeom(line, a, b);
	const id = `s:${line}:${lo}:${hi}`;
	let g = edgeGeom.get(id);
	if (g) return g;
	g = withCum(sn.map((c) => maplibregl.MercatorCoordinate.fromLngLat(c)));
	edgeGeom.set(id, g);
	return g;
}
function basicDrawGeom(line, a, b) {
	const lo = Math.min(a, b), hi = Math.max(a, b), track = basicTrack(line, lo, hi);
	if (!track.shifted) return cityGeom(line, a, b);
	const key = `b:${line}:${lo}:${hi}`;
	let g = edgeGeom.get(key);
	if (g?.track === track) return g;
	g = withCum(track.train.map((c) => maplibregl.MercatorCoordinate.fromLngLat(c)));
	g.track = track;
	edgeGeom.set(key, g);
	return g;
}
var withCum = (pts) => {
	const cum = [0];
	for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
	return {
		pts,
		cum,
		total: cum[cum.length - 1]
	};
};
function realGeom(line, a, b) {
	const lo = Math.min(a, b), hi = Math.max(a, b), id = `${line}:${lo}:${hi}`;
	let g = edgeGeom.get(id);
	if (g) return g;
	g = withCum(edgeCoords(line, lo, hi).map((c) => maplibregl.MercatorCoordinate.fromLngLat(c)));
	edgeGeom.set(id, g);
	return g;
}
function along(line, from, to, k) {
	if (from === to) {
		const m = mercStop(line, from);
		return {
			x: m.x,
			y: m.y,
			f: [0, -1]
		};
	}
	const g = modeCtl.settings().track.kind === "ground" ? basicDrawGeom(line, from.id, to.id) : geom(line, from.id, to.id), rev = from.id > to.id, d = (rev ? 1 - k : k) * g.total;
	let i = 1;
	while (i < g.pts.length - 1 && g.cum[i] < d) i++;
	const A = g.pts[i - 1], B = g.pts[i], seg = g.cum[i] - g.cum[i - 1] || 1, u = Math.max(0, Math.min(1, (d - g.cum[i - 1]) / seg));
	const len = Math.hypot(B.x - A.x, B.y - A.y) || 1, sign = rev ? -1 : 1;
	return {
		x: A.x + (B.x - A.x) * u,
		y: A.y + (B.y - A.y) * u,
		f: [sign * (B.x - A.x) / len, sign * (B.y - A.y) / len]
	};
}
var PLATFORM_HALF = 90;
var rectsV = 0;
function metresBetween(a, b) {
	return Math.hypot((b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), b[1] - a[1]) * 111320;
}
function trackFrom(line, s, n, dist) {
	const c = cityCoords(line, Math.min(s.id, n.id), Math.max(s.id, n.id)), pts = s.id < n.id ? c : [...c].reverse(), out = [pts[0]];
	let left = dist;
	for (let i = 1; i < pts.length && left > 0; i++) {
		const d = metresBetween(pts[i - 1], pts[i]);
		if (d >= left) {
			const u = left / d;
			out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u]);
			left = 0;
		} else {
			out.push(pts[i]);
			left -= d;
		}
	}
	return out;
}
function neighbours(line, s) {
	for (const ids of paths[line] || []) {
		const i = ids.indexOf(s.id);
		if (i >= 0) return {
			prev: byId.get(ids[i - 1]),
			next: byId.get(ids[i + 1])
		};
	}
	return {};
}
function platformNeighbours(line, s) {
	const result = neighbours(line, s);
	for (const ids of paths[line] || []) {
		const i = ids.indexOf(s.id);
		if (i < 0) continue;
		const p = byId.get(ids[i - 1]), n = byId.get(ids[i + 1]);
		if (!result.prev && p && p !== result.next) result.prev = p;
		if (!result.next && n && n !== result.prev) result.next = n;
	}
	return result;
}
function stationTrack(line, s, reach) {
	const { prev, next } = platformNeighbours(line, s), here = stopPos(line, s);
	const back = prev ? trackFrom(line, s, prev, reach).reverse() : [here], ahead = next ? trackFrom(line, s, next, reach) : [here];
	return [...back, ...ahead.slice(1)];
}
var STATION_WIDTH_STOPS = [
	[8, 6],
	[12, 11],
	[14, 16],
	[16, 24],
	[18, 28]
];
var stationWidthPx = (z) => {
	const S = STATION_WIDTH_STOPS;
	if (z <= S[0][0]) return S[0][1];
	for (let i = 1; i < S.length; i++) if (z <= S[i][0]) {
		const [z0, w0] = S[i - 1], [z1, w1] = S[i];
		return w0 + (w1 - w0) * (z - z0) / (z1 - z0);
	}
	return S[S.length - 1][1];
};
var stationRects = /* @__PURE__ */ new Map();
var PLATFORM_SCALE = .3;
var platformPx = (r, base) => {
	if (!r.widthM) return base;
	const lat = r.coords[0][1] * Math.PI / 180, mpp = 40075016.686 * Math.cos(lat) / (512 * 2 ** map.getZoom());
	return Math.max(base, Math.min(base * 2, r.widthM / mpp));
};
function buildStationFeatures() {
	rectsV++;
	const { platform, kind } = modeCtl.settings().track, ribbon = platform === "ribbon", ground = kind === "ground";
	return stations.flatMap((s) => s.lines.map((x) => {
		const line = x.name, { prev, next } = neighbours(line, s);
		prev ? trackFrom(line, s, prev, PLATFORM_HALF).reverse() : stopPos(line, s);
		next ? trackFrom(line, s, next, PLATFORM_HALF) : stopPos(line, s);
		if (ribbon) {
			const { prev, next } = platformNeighbours(line, s);
			const half = platformHalf[`${line}:${s.id}`] || PLATFORM_HALF;
			const from = (n) => {
				const lo = Math.min(s.id, n.id), hi = Math.max(s.id, n.id), t = ground ? basicTrack(line, lo, hi).train : cityCoords(line, lo, hi);
				return s.id < n.id ? t : [...t].reverse();
			};
			const incoming = prev ? from(prev) : null, outgoing = next ? from(next) : null;
			const bk = incoming ? trackStart(incoming, half).reverse() : outgoing ? [extendStart(outgoing, half), outgoing[0]] : [stopPos(line, s)];
			const ah = outgoing ? trackStart(outgoing, half) : incoming ? [incoming[0], extendStart(incoming, half)] : [stopPos(line, s)];
			const coords = [...bk, ...metresBetween(bk.at(-1), ah[0]) < .01 ? ah.slice(1) : ah], center = (outgoing || incoming)?.[0] || stopPos(line, s);
			const ref = next ? [s, next] : prev ? [prev, s] : null, offset = ground || !ref ? 0 : edgeOffset(line, ref[0].id, ref[1].id) * (ref[0].id < ref[1].id ? 1 : -1);
			stationRects.set(`${line}:${s.id}`, (ground ? freshRect : keepRect)(`${line}:${s.id}`, {
				coords,
				center,
				offset,
				widthM: stopWidth[`${line}:${s.id}`] || 0,
				plat: 1,
				half,
				reach: stopReach[`${line}:${s.id}`] || null
			}));
			return {
				type: "Feature",
				properties: {
					id: s.id,
					name: s.name,
					line,
					lines: s.lines.map((y) => y.name).join("|"),
					color: colors[line],
					transfer: s.lines.length > 1 ? 1 : 0,
					offset
				},
				geometry: {
					type: "LineString",
					coordinates: coords
				}
			};
		}
		const c = stopPos(line, s), kx = Math.cos(c[1] * Math.PI / 180), M = 111320;
		const fit = (half) => {
			const bk = prev ? trackFrom(line, s, prev, half).reverse() : [c], ah = next ? trackFrom(line, s, next, half) : [c], raw = [...bk, ...ah.slice(1)], pts = [];
			for (let i = 0; i < raw.length; i++) {
				pts.push(raw[i]);
				if (i < raw.length - 1) {
					const a = raw[i], b = raw[i + 1], n = Math.ceil(metresBetween(a, b) / 5);
					for (let k = 1; k < n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
				}
			}
			const xy = pts.map((p) => [(p[0] - c[0]) * kx * M, (p[1] - c[1]) * M]), mx = xy.reduce((t, p) => t + p[0], 0) / xy.length, my = xy.reduce((t, p) => t + p[1], 0) / xy.length;
			let sxx = 0, syy = 0, sxy = 0;
			for (const [x, y] of xy) {
				sxx += (x - mx) ** 2;
				syy += (y - my) ** 2;
				sxy += (x - mx) * (y - my);
			}
			const th = .5 * Math.atan2(2 * sxy, sxx - syy);
			let dx = Math.cos(th), dy = Math.sin(th);
			if (xy.length < 2 || !isFinite(th)) {
				dx = 1;
				dy = 0;
			}
			const e0 = xy[0], e1 = xy[xy.length - 1];
			if ((e1[0] - e0[0]) * dx + (e1[1] - e0[1]) * dy < 0) {
				dx = -dx;
				dy = -dy;
			}
			const dev = Math.max(0, ...xy.map(([x, y]) => Math.abs(-(x - mx) * dy + (y - my) * dx)));
			const t0 = -mx * dx - my * dy;
			return {
				dx,
				dy,
				cx: mx + dx * t0,
				cy: my + dy * t0,
				dev
			};
		};
		let h = stopHalf[`${line}:${s.id}`] || PLATFORM_HALF, f;
		const sm = stops$1[`${line}:${s.id}`], sd = sm?.length > 3 ? [sm[2], sm[3]] : stopDirs[`${line}:${s.id}`];
		if (sd) {
			let [ex, ey] = sd;
			const t = next || prev;
			if (t) {
				const tx = (t.lon - c[0]) * kx * M, ty = (t.lat - c[1]) * M, sg = next ? 1 : -1;
				if ((ex * tx + ey * ty) * sg < 0) {
					ex = -ex;
					ey = -ey;
				}
			}
			f = {
				dx: ex,
				dy: ey,
				cx: 0,
				cy: 0
			};
		} else {
			f = fit(h);
			while (f.dev > 6 && h > 30) {
				h -= 10;
				f = fit(h);
			}
		}
		const { dx, dy, cx: cxm, cy: cym } = f;
		const toLL = (x, y) => [c[0] + x / (kx * M), c[1] + y / M], coords = [toLL(cxm - dx * h, cym - dy * h), toLL(cxm + dx * h, cym + dy * h)];
		const ref = next ? [s, next] : prev ? [prev, s] : null, offset = ref ? edgeOffset(line, ref[0].id, ref[1].id) * (ref[0].id < ref[1].id ? 1 : -1) : 0;
		const ph = platformHalf[`${line}:${s.id}`];
		stationRects.set(`${line}:${s.id}`, (ground ? freshRect : keepRect)(`${line}:${s.id}`, {
			coords,
			offset,
			widthM: stopWidth[`${line}:${s.id}`] || 0,
			plat: ph ? Math.min(1, ph / h) : 1
		}));
		return {
			type: "Feature",
			properties: {
				id: s.id,
				name: s.name,
				line,
				lines: s.lines.map((y) => y.name).join("|"),
				color: colors[line],
				transfer: s.lines.length > 1 ? 1 : 0,
				offset
			},
			geometry: {
				type: "LineString",
				coordinates: coords
			}
		};
	}));
}
var cityRects = /* @__PURE__ */ new Map();
var sameSpots = (a, b) => a.length === b.length && a.every((c, i) => c[0] === b[i][0] && c[1] === b[i][1]);
var spots = (p) => p ? [p] : [];
function freshRect(_key, rect) {
	return rect;
}
function keepRect(key, rect) {
	const old = cityRects.get(key);
	if (old && old.offset === rect.offset && old.widthM === rect.widthM && old.plat === rect.plat && old.half === rect.half && sameSpots(spots(old.center), spots(rect.center)) && sameSpots(spots(old.reach), spots(rect.reach)) && sameSpots(old.coords, rect.coords)) return old;
	cityRects.set(key, rect);
	return rect;
}
var shapesReady = fetch(serverUrl("./track_shapes.json"), { cache: "no-cache" }).then((r) => r.ok ? r.json() : {}).then((d) => {
	d = d || {};
	shapes = d.edges || (d.stops ? {} : d);
	stops = d.stops || {};
	stopDirs = d.stopDirs || {};
	stopHalf = d.stopHalf || {};
	platformHalf = d.platformHalf || {};
	stopWidth = d.stopWidth || {};
	stopReach = d.stopReach || {};
	smoothCache.clear();
	basicRouteCache.clear();
	stationRects.clear();
	rectsV++;
	edgeGeom.clear();
	cityGeoms.clear();
	coasterMotion.clear();
	coasterGeo.reset();
	stopMerc.clear();
	if (Object.keys(shapes).length) document.querySelector(".provenance")?.insertAdjacentHTML("beforeend", " " + tr("선로 형태는 © OpenStreetMap contributors 자료를 사용했습니다."));
	planner.rebuild();
}).catch(() => {});
var PHONE = matchMedia("(max-width:720px),(pointer:coarse)").matches;
var RIDE_PX = ((m) => m ? +m[1] : PHONE ? 1.5 : 0)(location.hash.match(/ridepx=([\d.]+)/));
var ANDROID = /Android/.test(navigator.userAgent);
var COAST = ANDROID && !location.hash.includes("nocoast");
var TURN_PX = ((m) => m ? +m[1] : 1.5)(location.hash.match(/turnpx=([\d.]+)/));
var REDUCED = matchMedia("(prefers-reduced-motion: reduce)");
var TRAIN_FPS = 30;
var FOLLOW_FPS = 30;
var SAVER_FPS = 15;
var animFrame = [];
var trainTimer = 0;
var trainAt = 0;
var drawTrains = () => {};
var myLocation = null;
var meHidden = false;
var rideInfoOn = false;
var drawerCover = () => null;
var cameraFrame = [];
var saverOn = false;
var frameMs = () => 1e3 / (saverOn ? SAVER_FPS : TRAIN_FPS);
var frameStats = {
	trains: 0,
	signs: 0,
	signQueries: 0,
	mapRenders: 0
};
function hideMe(on) {
	if (on === meHidden) return;
	meHidden = on;
	for (const id of ["me-ring", "me-dot"]) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "none" : "visible");
	trainFrameSoon(0);
}
var arrivalEnds = null;
function arrivalHideMe(on) {
	hideMe(on);
	if (!map.getLayer("journey-ends")) return;
	if (on) {
		arrivalEnds ??= map.getFilter("journey-ends");
		map.setFilter("journey-ends", [
			"==",
			["get", "kind"],
			"start"
		]);
	} else if (arrivalEnds !== null) {
		map.setFilter("journey-ends", arrivalEnds || null);
		arrivalEnds = null;
	}
}
function trainFrameSoon(ms) {
	if (document.hidden || rideInfoOn) return;
	if (saverOn && ms > 0 && ms < 1e3 / SAVER_FPS) ms = 1e3 / SAVER_FPS;
	const at = performance.now() + ms;
	if (trainTimer && trainAt <= at) return;
	clearTimeout(trainTimer);
	trainAt = at;
	trainTimer = setTimeout(() => {
		trainTimer = 0;
		trainFrameRaf();
	}, ms);
}
var trainRaf = 0;
function trainFrameRaf() {
	if (!trainRaf) trainRaf = requestAnimationFrame((time) => {
		trainRaf = 0;
		for (const run of cameraFrame.splice(0)) run(time);
		if (!map.isMoving()) drawTrains();
	});
}
function trainFrameNow() {
	if (document.hidden || rideInfoOn) return;
	trainFrameRaf();
}
document.addEventListener("visibilitychange", () => {
	if (!document.hidden) trainFrameSoon(0);
});
var map = new maplibregl.Map({
	container: "map",
	pixelRatio: Math.min(devicePixelRatio || 1, PHONE ? 2 : 3),
	localIdeographFontFamily: {
		ko: "",
		en: "",
		ja: "\"Hiragino Sans\",\"Hiragino Kaku Gothic ProN\",\"Noto Sans JP\",\"Yu Gothic\",",
		"zh-Hans": "\"PingFang SC\",\"Noto Sans SC\",\"Microsoft YaHei\",",
		"zh-Hant": "\"PingFang TC\",\"Noto Sans TC\",\"Microsoft JhengHei\","
	}[lang()] + "\"Noto Sans KR\",\"Apple SD Gothic Neo\",\"Malgun Gothic\",sans-serif",
	...HOME,
	pitch: 45,
	bearing: 0,
	maxZoom: 20,
	minZoom: 7,
	zoomLevelsToOverscale: void 0,
	style: {
		version: 8,
		sources: {},
		layers: [{
			id: "background",
			type: "background",
			paint: { "background-color": "#edf2f1" }
		}]
	},
	attributionControl: false,
	canvasContextAttributes: { antialias: !PHONE && !ANDROID && !location.hash.includes("noaa") },
	locale: {
		"GeolocateControl.FindMyLocation": tr("내 위치 찾기"),
		"GeolocateControl.LocationNotAvailable": tr("내 위치를 쓸 수 없어요")
	}
});
maplibregl.importScriptInWorkers(LABEL_GRAPHEMES_URL).catch(() => {});
if (PHONE) capTileCache(map, {
	roads: 8,
	bld: 8
});
useFirstVertex(map.getCanvas().getContext("webgl2"));
var rideSmooth = PHONE && !ANDROID && !location.hash.includes("noaa") ? createSmoothTarget(map.getCanvas().getContext("webgl2")) : null;
if (rideSmooth) {
	map.on("render", () => rideSmooth.show());
	map.on("resize", () => rideSmooth.fit());
}
var BASE_PR = map.getPixelRatio();
var BASE_FOV = map.getVerticalFieldOfView();
var BASE_MAX_PITCH = map.getMaxPitch();
var crowdLayer = null;
var crowdTip = document.createElement("div");
crowdTip.className = "crowd-tip";
crowdTip.hidden = true;
var crowdTipOn = null;
var mapPress = null;
var showCrowdTip = (on) => {
	crowdTipOn = on;
	drawCrowdTip(crowdTip, on?.view ?? null, on ? map.project(on.lngLat) : void 0);
};
var eventLayer = null;
var funLayer = null;
var busLayer = null;
var me = createMyMotion();
var GPS = {
	enableHighAccuracy: true,
	maximumAge: 2e3
};
var LOCATE_ZOOM = 16.5;
var geolocate = new maplibregl.GeolocateControl({
	positionOptions: GPS,
	trackUserLocation: true,
	showAccuracyCircle: false,
	fitBoundsOptions: { maxZoom: LOCATE_ZOOM }
});
map.addControl(geolocate, "top-right");
var autoLocating = false;
var lastFix = null;
var gpsWatch = ownGpsWatch(geolocate, () => navigator.geolocation, GPS, {
	enableHighAccuracy: false,
	maximumAge: 3e4
});
var locationConsent = browserLocationConsent(appMapMode(), () => document.getElementById("locConsentSheet"));
var locationRefusedListeners = /* @__PURE__ */ new Set();
var locationRefused = () => locationRefusedListeners.forEach((listener) => listener());
var ridingOn = false;
{
	const trigger = geolocate.trigger.bind(geolocate);
	geolocate.trigger = () => {
		if (locationConsent.agreed()) {
			compass?.ask();
			return trigger();
		}
		(ridingOn ? locationConsent.ensureQuietly() : locationConsent.ensure()).then((ok) => {
			if (ok) {
				compass?.ask();
				trigger();
			} else locationRefused();
		});
		return false;
	};
}
var labelFade = map._fadeDuration;
var rideQuiet = false;
var headingQuiet = false;
var followQuiet = () => false;
Object.defineProperty(map, "_fadeDuration", {
	configurable: true,
	get: () => rideQuiet || headingQuiet && !turningNow() || followQuiet() ? 0 : labelFade
});
function turningNow() {
	return ANDROID && headingUp.turning;
}
function quietLabels(on) {
	rideQuiet = on;
}
function rideInfoScreen(on) {
	if (on === rideInfoOn) return;
	rideInfoOn = on;
	syncHeading();
	if (on) {
		map.triggerRepaint = () => map;
		return;
	}
	Reflect.deleteProperty(map, "triggerRepaint");
	map.triggerRepaint();
	trainFrameSoon(0);
}
function gpsLowPower(on) {
	gpsWatch.lowPower(on);
}
var geolocateButton = map.getContainer().querySelector(".maplibregl-ctrl-geolocate");
geolocateButton?.addEventListener("click", (ev) => {
	markLocationPress();
	if (locationConsent.agreed()) compass?.ask();
	const cls = geolocateButton.classList;
	if (!cls.contains("maplibregl-ctrl-geolocate-active") || cls.contains("maplibregl-ctrl-geolocate-active-error")) return;
	ev.stopImmediatePropagation();
	if (cls.contains("maplibregl-ctrl-geolocate-waiting") || !lastFix) return;
	map.fitBounds(maplibregl.LngLatBounds.fromLngLat(new maplibregl.LngLat(lastFix.longitude, lastFix.latitude), lastFix.accuracy), {
		maxZoom: LOCATE_ZOOM,
		bearing: map.getBearing()
	}, { geolocateSource: true });
}, true);
function unlockLocation() {
	const control = geolocate;
	if (control._watchState !== "ACTIVE_LOCK") return;
	followFresh = true;
	control._watchState = "BACKGROUND";
	geolocateButton?.classList.add("maplibregl-ctrl-geolocate-background");
	geolocateButton?.classList.remove("maplibregl-ctrl-geolocate-active");
}
var viewRestored = false;
var locating = () => !!lastFix && geolocate._watchState !== "OFF";
var wantsHeading = () => locating() && !document.hidden && !rideInfoOn && !meHidden && !rider.ride && !rideAlong.riding;
var followFresh = true;
var followSpot = () => {
	if (followFresh || document.hidden || rideInfoOn || geolocate._watchState !== "ACTIVE_LOCK") return null;
	const at = me.shown();
	return at ? {
		at: [at[0], at[1]],
		walking: me.walking
	} : null;
};
var meSpot = () => {
	if (!lastFix) return null;
	const at = me.shown();
	return at ? [at[0], at[1]] : [lastFix.longitude, lastFix.latitude];
};
var headingUp = createHeadingUp({
	map,
	here: meSpot,
	paused: () => !wantsHeading() || followQuiet(),
	follow: followSpot,
	pace: ANDROID,
	coast: COAST,
	frame: (run, fast) => {
		cameraFrame.push((time) => {
			run(time);
			turnPixels();
			turnLabels();
		});
		if (fast) trainFrameNow();
		else trainFrameSoon(frameMs() - 1e3 / 120);
	},
	changed: (on) => {
		headingQuiet = on;
		appBridge?.headingUp(on);
		drawHeadingButton();
		trainFrameSoon(0);
		turnPixels();
		turnLabels();
	}
});
var TURN_PX_REST = 600;
var turnFrom = 0;
var turnRest = 0;
function drawPixels(px) {
	const inner = map;
	inner._overridePixelRatio = px;
	inner._resizeInternal();
	map.redraw();
}
function turnPixels() {
	if (ANDROID && TURN_PX && headingUp.turning && !pixelSize && !rider.ride) {
		if (turnRest) {
			clearTimeout(turnRest);
			turnRest = 0;
		}
		if (!turnFrom && map.getPixelRatio() > TURN_PX) {
			turnFrom = map.getPixelRatio();
			drawPixels(TURN_PX);
		}
	} else if (turnFrom && !turnRest) turnRest = setTimeout(function rest() {
		if (rider.ride) {
			turnRest = setTimeout(rest, TURN_PX_REST);
			return;
		}
		turnRest = 0;
		const from = turnFrom;
		turnFrom = 0;
		if (map.getPixelRatio() === TURN_PX && !pixelSize) drawPixels(from);
	}, TURN_PX_REST);
}
var PLACE_LABEL_LAYERS = [
	"bm-label-shop-kr",
	"bm-label-shop",
	"bm-label-poi"
];
var TURN_LABEL_REST = 300;
var HIDE_ZOOM = 24;
var placeHidden = /* @__PURE__ */ new Map();
var lineUndo = [];
var placesAway = false;
var linesAway = false;
var labelRest = 0;
var ridingNow = false;
function lowerLabel(id) {
	const layer = map.getLayer(id);
	if (!layer) return null;
	const serialize = Object.getPrototypeOf(layer).serialize;
	let real = layer.minzoom, saving = false;
	Object.defineProperty(layer, "minzoom", {
		configurable: true,
		enumerable: true,
		get: () => saving ? real : HIDE_ZOOM,
		set: (value) => {
			real = value;
		}
	});
	layer.serialize = () => {
		saving = true;
		try {
			return serialize.call(layer);
		} finally {
			saving = false;
		}
	};
	return () => {
		delete layer.minzoom;
		layer.minzoom = real;
		delete layer.serialize;
	};
}
var lineLabelLayers = () => map.getLayersOrder().filter((id) => !PLACE_LABEL_LAYERS.includes(id) && map.getLayer(id)?.type === "symbol" && map.getLayoutProperty(id, "symbol-placement") === "line");
function hideLineLabels(on) {
	if (on === linesAway) return;
	linesAway = on;
	if (on) for (const id of lineLabelLayers()) {
		const undo = lowerLabel(id);
		if (undo) lineUndo.push(undo);
	}
	else for (const undo of lineUndo.splice(0)) undo();
	map.triggerRepaint();
}
function syncPlaceLabels() {
	let changed = false;
	for (const id of PLACE_LABEL_LAYERS) {
		const layer = map.getLayer(id), held = placeHidden.get(id);
		if (held && (!placesAway || held.layer !== layer)) {
			if (held.layer === layer) held.undo();
			placeHidden.delete(id);
			changed = true;
		}
		if (placesAway && layer && !placeHidden.has(id)) {
			const undo = lowerLabel(id);
			if (undo) {
				placeHidden.set(id, {
					layer,
					undo
				});
				changed = true;
			}
		}
	}
	if (changed) {
		map.triggerRepaint();
		trainFrameSoon(0);
	}
}
map.on("styledata", () => {
	if (placesAway) syncPlaceLabels();
});
function turnLabels() {
	const away = headingUp.on || ridingNow || namesMoving;
	if (away !== placesAway) {
		placesAway = away;
		syncPlaceLabels();
		shopList?.hold(placesAway);
	}
	if (ANDROID && headingUp.turning) {
		if (labelRest) {
			clearTimeout(labelRest);
			labelRest = 0;
		}
		hideLineLabels(true);
	} else if (linesAway && !labelRest) labelRest = setTimeout(() => {
		labelRest = 0;
		if (!headingUp.turning) hideLineLabels(false);
	}, TURN_LABEL_REST);
}
var NAME_REST = 150;
var namesMoving = false;
var nameRest = 0;
var shopTiles;
function namesRest(on) {
	if (nameRest) {
		clearTimeout(nameRest);
		nameRest = 0;
	}
	if (on === namesMoving) return;
	namesMoving = on;
	if (on) {
		shopTiles = map.style.tileManagers.shops;
		shopTiles?.pause();
	} else {
		shopTiles?.resume();
		shopTiles = void 0;
	}
	turnLabels();
}
map.on("movestart", (event) => {
	if (saverOn && event.originalEvent) namesRest(true);
});
map.on("moveend", () => {
	if (!namesMoving) return;
	if (nameRest) clearTimeout(nameRest);
	nameRest = setTimeout(() => namesRest(false), NAME_REST);
});
{
	const control = geolocate, fit = control._updateCamera;
	control._updateCamera = (position) => {
		if (followFresh || !me.has()) {
			followFresh = false;
			fit(position);
		} else headingUp.wake();
	};
	geolocate.on("trackuserlocationstart", () => {
		followFresh = true;
	});
	map.on("movestart", (event) => {
		if (!event.geolocateSource && !map.isZooming()) followFresh = true;
	});
}
var headingKnown = false;
var lastHeading = null;
var lastFaint = false;
var FACE_DEG = 3;
function phoneHeading(reading) {
	const now = reading && wantsHeading() ? reading : null;
	headingKnown = !!now;
	if (!now && !locating()) headingUp.set(false, { north: true });
	headingUp.push(now && now.heading, now?.pitch ?? null);
	const faint = !!now && isFaint(now.accuracy);
	if (now && lastHeading !== null && !headingUp.turning && faint === lastFaint && Math.abs(turnDeg(lastHeading, now.heading)) < FACE_DEG) return;
	lastHeading = now && now.heading;
	lastFaint = faint;
	me.face(now && headingYaw(now.heading), faint);
	drawHeadingButton();
	trainFrameSoon(0);
}
var headingClock = createHeadingClock();
var measuring = false;
var nativeMeasure = {
	sensor: null,
	hz: null
};
var compass = appMapMode() ? null : createCompass({
	wanted: wantsHeading,
	on: (reading) => {
		if (measuring) headingClock.arrived(null);
		phoneHeading(reading);
	}
});
var appHeading = null;
function syncHeading() {
	if (compass) compass.sync();
	else phoneHeading(appHeading);
}
document.addEventListener("visibilitychange", syncHeading);
var compassLabel = (point) => [
	tr("북"),
	tr("북동"),
	tr("동"),
	tr("남동"),
	tr("남"),
	tr("남서"),
	tr("서"),
	tr("북서")
][COMPASS_POINTS.indexOf(point)];
var shownPoint = null;
var headingButton = appMapMode() ? null : document.createElement("button");
if (headingButton) {
	const group = document.createElement("div");
	group.className = "maplibregl-ctrl maplibregl-ctrl-group heading-ctrl";
	group.hidden = true;
	headingButton.type = "button";
	headingButton.className = "heading-up";
	headingButton.title = tr("폰 방향으로 지도 돌리기");
	headingButton.setAttribute("aria-label", headingButton.title);
	headingButton.innerHTML = "<svg viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" aria-hidden=\"true\"><path d=\"M12 3 18.5 20 12 16.5 5.5 20z\" fill=\"currentColor\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linejoin=\"round\"/></svg><span class=\"heading-point\"></span>";
	headingButton.addEventListener("click", () => headingUp.set(!headingUp.on, { north: true }));
	group.append(headingButton);
	map.addControl({
		onAdd: () => group,
		onRemove: () => group.remove()
	}, "top-right");
}
var devZoom = document.createElement("div");
devZoom.className = "maplibregl-ctrl maplibregl-ctrl-group dev-zoom";
var devZoomControl = {
	onAdd: () => devZoom,
	onRemove: () => devZoom.remove()
};
function drawDevZoom() {
	const text = map.getZoom().toFixed(1);
	if (devZoom.textContent !== text) devZoom.textContent = text;
}
function showDevZoom(on) {
	if (on === map.hasControl(devZoomControl)) return;
	if (on) {
		drawDevZoom();
		map.addControl(devZoomControl, "top-right");
		map.on("zoom", drawDevZoom);
	} else {
		map.off("zoom", drawDevZoom);
		map.removeControl(devZoomControl);
	}
}
function drawHeadingButton() {
	if (!headingButton) return;
	headingButton.parentElement.hidden = !headingKnown && !headingUp.on;
	headingButton.setAttribute("aria-pressed", String(headingUp.on));
	shownPoint = lastHeading === null ? null : steadyCompassPoint(lastHeading, shownPoint);
	const text = shownPoint ? compassLabel(shownPoint) : "", label = headingButton.querySelector(".heading-point");
	if (label.textContent !== text) label.textContent = text;
}
function locateDotOnly() {
	const control = geolocate;
	if (control._watchState === "WAITING_ACTIVE") control._watchState = "ACTIVE_LOCK";
	unlockLocation();
}
function locateOnce() {
	if (myLocation) return Promise.resolve(true);
	return locationConsent.ensure().then((ok) => !ok ? false : new Promise((done) => {
		const finish = (got) => {
			clearTimeout(timer);
			geolocate.off("geolocate", got1);
			geolocate.off("error", fail);
			done(got);
		};
		const got1 = () => finish(true), fail = (e) => {
			if (e.code === 1 || !myLocation) finish(false);
		}, timer = setTimeout(() => finish(!!myLocation), 15e3);
		geolocate.on("geolocate", got1);
		geolocate.on("error", fail);
		markLocationPress();
		if (geolocate._watchState === "OFF") geolocate.trigger();
	}));
}
async function quietLocation() {
	if (myLocation) return {
		lat: myLocation[1],
		lng: myLocation[0]
	};
	if (!navigator.geolocation || !locationConsent.agreed()) return null;
	if (!await navigator.permissions?.query({ name: "geolocation" }).then((status) => status.state === "granted", () => false)) return null;
	return new Promise((done) => navigator.geolocation.getCurrentPosition((pos) => done(!locationConsent.agreed() || pos.coords.accuracy > 100 ? null : {
		lat: pos.coords.latitude,
		lng: pos.coords.longitude
	}), () => done(null), {
		enableHighAccuracy: false,
		timeout: 5e3,
		maximumAge: 6e4
	}));
}
function placeHistoryStore() {
	try {
		return localStorage;
	} catch {
		return null;
	}
}
function unfreezeLocate() {
	if (!geolocateButton) return;
	const label = map._getUIString("GeolocateControl.FindMyLocation");
	geolocateButton.disabled = false;
	geolocateButton.title = label;
	geolocateButton.setAttribute("aria-label", label);
}
geolocate.on("error", (e) => {
	if (e.code === 1) {
		unfreezeLocate();
		locationRefused();
	}
	if (autoLocating) {
		autoLocating = false;
		return;
	}
	if (myLocation && e.code !== 1) return;
	updateLiveNotice(appMapMode() ? tr("위치를 받지 못했어요. 내 위치 단추를 다시 누르면 다시 물어봐요.") : tr("위치를 가져오지 못했어요. 브라우저의 위치 권한을 확인해 주세요."));
});
var METRO_AREA = [
	126.3,
	36.8,
	127.9,
	38.3
];
map.once("load", () => {
	if (!navigator.geolocation) return;
	locationConsent.ensureQuietly().then((ok) => {
		if (!ok) return;
		navigator.geolocation.getCurrentPosition((pos) => {
			const { longitude: x, latitude: y } = pos.coords, [w, s, e, n] = METRO_AREA;
			if (x < w || x > e || y < s || y > n) return;
			if (geolocate._watchState !== "OFF") return;
			autoLocating = true;
			geolocate.trigger();
			if (viewRestored) locateDotOnly();
		}, () => {}, {
			enableHighAccuracy: false,
			timeout: 8e3,
			maximumAge: 3e5
		});
	});
});
geolocate.on("geolocate", (e) => {
	autoLocating = false;
	lastFix = e.coords;
	me.fix(e);
	syncHeading();
	headingUp.wake();
});
var selected = "all";
var trainsEnabled = true;
var ready = false;
var pendingLine = null;
var $ = (id) => document.getElementById(id);
var liveState = document.querySelector("#liveState span");
var planner = createTrainPlanner({
	stations,
	stationByLine,
	key,
	normStatus,
	route,
	merc,
	realGeom,
	geom,
	trainPose,
	mercStop,
	catchup,
	catchupAt,
	predictStops: () => modeCtl.settings().trains.predictStops,
	isRide: () => rider.ride,
	getTrains: () => feed.trains,
	rawPose,
	near: (plan, dist) => trainNear(plan, dist)
});
var { age, clock } = planner;
var exits = {};
var exitCol = /* @__PURE__ */ new Map();
var EXIT_MINZOOM = 16;
var EXIT_MAX_M = 350;
var EXIT_PASSAGES = false;
var exitsReady = fetch(serverUrl("./exits.json"), { cache: "no-cache" }).then((r) => r.ok ? r.json() : {}).then((d) => {
	exits = d || {};
}).catch(() => {});
function exitFeatures() {
	return Object.entries(exits).flatMap(([id, list]) => list.map(([lon, lat, ref, wc]) => ({
		type: "Feature",
		properties: {
			ref,
			wc: wc ?? -1,
			station: +id
		},
		geometry: {
			type: "Point",
			coordinates: [lon, lat]
		}
	})));
}
var smooth = (x) => x * x * (3 - 2 * x);
startAnalytics();
var appBridge = appMapMode() ? createAppBridge({
	facts: {
		hasStation: (id) => byId.has(id),
		hasLine: (line) => line in paths,
		hasMode: (id) => modes.has(id)
	},
	targets: {
		window,
		document,
		embed: (event) => fromIntroSite(event, window)
	}
}) : null;
var appDiag = appBridge ? installAppDiag({
	origin: APP_SERVER_ORIGIN,
	beat: (at) => appBridge.diagBeat(at),
	event: (found) => appBridge.diagEvent(found)
}) : null;
var appPad = 0;
var appSheetLift = 0;
var appRouteLift = 0;
function liftAppNotice() {
	document.documentElement.style.setProperty("--app-notice-lift", `${appNoticeLift(appSheetLift, appRouteLift)}px`);
}
function appStatus() {
	if (appBridge) appBridge.status({
		zoom: map.getZoom(),
		live: {
			state: liveState.parentElement.dataset.state ?? "idle",
			text: liveState.textContent ?? ""
		}
	});
}
function appFollow() {
	appBridge?.followChanged(sheetUI.following ?? sheetUI.followBus ?? null);
}
var zoomedOut = false;
var modeCtl = createModeController({
	registry: modes,
	clock: () => clock(),
	view: (S) => zoomedOut ? zoomOutSettings(S, modes.settings("basic")) : S,
	prepare: (id) => prepareMode(id),
	onRequest: (want, now) => {
		showModeButtons(want);
		modeBusy.request(want, now);
	},
	onFail: (now) => {
		showModeButtons(now);
		modeBusy.end();
		appBridge?.modeChanged(now);
	},
	commit: (prev, next, o) => {
		commitMode(prev, next, o);
		modeBusy.committed(next);
		appBridge?.modeChanged(next);
		if (prev !== next) dispatchEvent(new CustomEvent("syung:mode", { detail: next }));
		if (location.hash.includes("debug")) console.info("[mode]", prev, "→", next, modes.explain(next));
	}
});
var modeOn = modeCtl.flags;
var cityPack = () => modeCtl.settings().city.pack;
var CityBuildings;
var CityLandmarks;
var TurtleShips;
var UnitConvoy;
var LifeUnits;
var SkyUnits;
var CoasterTrain;
var RideTrack;
var SLEEPER_M;
var RideLayer;
var CoasterRidePlacement;
var sampleRideTracks;
var FestoonLayer;
var NightBloom;
var RoofLabels = null;
var PixelPalette;
var kitReady = false;
var kitLoad = null;
var kitAgain = 0;
var cityBuildings = null;
var cityLandmarks = null;
var cityOn = () => modeCtl.settings().city.enabled;
var MODE_KIT_DEPS = [
	"city/mesh",
	"modes/nations/models",
	"city/sign_text",
	"city/parts",
	"city/geom",
	"city/mvt",
	"city/through_buildings",
	"city/landmarks_data",
	"city/monuments_keep_data",
	"modes/coaster/badges",
	"modes/coaster/ride_sites",
	"modes/starcraft/building_models",
	"city/village_skin",
	"city/watercolor_skin",
	"city/roof_label_gl"
];
function loadModeKit() {
	if (!kitLoad && !kitAgain) for (const n of MODE_KIT_DEPS) __vitePreload(() => import(`./${n}.mjs`), [], import.meta.url).catch(() => {});
	return kitLoad ??= (kitAgain ? __vitePreload(() => import(`./mode_kit_again.mjs#${kitAgain}`).then((m) => m.kit), [], import.meta.url) : Promise.all([
		__vitePreload(() => import("./city/buildings.mjs"), [], import.meta.url),
		__vitePreload(() => import("./city/landmarks.mjs"), [], import.meta.url),
		__vitePreload(() => import("./modes/joseon/turtle_ship.mjs"), [], import.meta.url),
		__vitePreload(() => import("./modes/coaster/train.mjs"), [], import.meta.url),
		__vitePreload(() => import("./modes/coaster/ride_track.mjs"), [], import.meta.url),
		__vitePreload(() => import("./modes/coaster/rides.mjs"), [], import.meta.url),
		__vitePreload(() => import("./modes/coaster/ride_placement.mjs"), [], import.meta.url),
		__vitePreload(() => import("./modes/joseon/hanok.mjs"), [], import.meta.url),
		__vitePreload(() => import("./modes/coaster/festoon.mjs"), [], import.meta.url),
		__vitePreload(() => import("./city/bloom.mjs"), [], import.meta.url),
		__vitePreload(() => import("./modes/starcraft/convoy.mjs"), [], import.meta.url),
		__vitePreload(() => import("./modes/starcraft/race_buildings.mjs"), [], import.meta.url),
		__vitePreload(() => import("./city/pixel_palette.mjs"), [], import.meta.url),
		__vitePreload(() => import("./modes/nations/parts.mjs"), [], import.meta.url),
		__vitePreload(() => import("./modes/starcraft/life_units.mjs"), [], import.meta.url),
		__vitePreload(() => import("./modes/starcraft/sky_units.mjs"), [], import.meta.url),
		__vitePreload(() => import("./city/roof_labels.mjs"), [], import.meta.url)
	])).then(([b, l, t, c, r, p, q, , f, nb, sc, , pp, , lu, sk, rl]) => {
		({RoofLabels} = rl);
		({UnitConvoy} = sc);
		({PixelPalette} = pp);
		({LifeUnits} = lu);
		({SkyUnits} = sk);
		({FestoonLayer} = f);
		({NightBloom} = nb);
		({CityBuildings} = b);
		({CityLandmarks} = l);
		({TurtleShips} = t);
		({CoasterTrain} = c);
		({RideTrack, SLEEPER_M} = r);
		({RideLayer} = p);
		({CoasterRidePlacement, sampleRideTracks} = q);
		cityBuildings = new CityBuildings({ phone: PHONE });
		cityLandmarks = new CityLandmarks();
		kitReady = true;
		map.triggerRepaint();
	}).catch((e) => {
		kitLoad = null;
		kitAgain++;
		console.warn("mode kit: failed to load", e);
		throw e;
	});
}
var xrayPlat = null;
function cityXrayTargets() {
	const X = cityBuildings.P.xray;
	if (!X || !X.on) return null;
	const b = map.getBounds(), A = maplibregl.MercatorCoordinate.fromLngLat(b.getSouthWest()), B = maplibregl.MercatorCoordinate.fromLngLat(b.getNorthEast()), m = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()).meterInMercatorCoordinateUnits();
	const zoom = map.getZoom(), unit = 1 / (512 * 2 ** zoom), pad = (B.x - A.x) * .3, inV = (x, y) => x > A.x - pad && x < B.x + pad && y > B.y - pad && y < A.y + pad;
	cityViaduct.levelsOf();
	const key = [
		A.x,
		A.y,
		B.x,
		B.y,
		zoom,
		m,
		X,
		rectsV,
		stationRects.size,
		cityViaduct.levelsVersion,
		cityViaduct.V
	];
	if (!xrayPlat || xrayPlat.key.some((v, i) => v !== key[i])) xrayPlat = {
		key,
		out: xrayPlatforms(X, inV, m, unit).concat(xrayThrough(X, inV, m, unit, zoom))
	};
	const out = [...xrayPlat.out];
	if (X.trains && trainsEnabled) xrayTrains(X, out, inV, m, unit, zoom);
	return out;
}
function xrayPlatforms(X, inV, m, unit) {
	const out = [];
	for (const [k, r] of stationRects) {
		const c = r.coords, i = k.lastIndexOf(":"), line = k.slice(0, i), id = +k.slice(i + 1);
		const [P, Q] = r.ends ??= [maplibregl.MercatorCoordinate.fromLngLat(c[0]), maplibregl.MercatorCoordinate.fromLngLat(c[c.length - 1])], cx = (P.x + Q.x) / 2, cy = (P.y + Q.y) / 2;
		if (!inV(cx, cy)) continue;
		const h = cityViaduct.stationH(line, id) * m, box = {
			z0: h - X.platformBelowM * m,
			z1: h + X.platformAboveM * m,
			w: (Math.max(r.widthM || 0, 10) / 2 + X.platformMarginM) * m + Math.abs(r.offset || 0) * unit,
			m
		};
		if (r.center && c.length > 2) {
			let ribbon = r.ribbon;
			if (!ribbon) {
				const M = c.map((q) => maplibregl.MercatorCoordinate.fromLngLat(q)), cum = [0];
				for (let j = 1; j < M.length; j++) cum.push(cum[j - 1] + Math.hypot(M[j].x - M[j - 1].x, M[j].y - M[j - 1].y));
				ribbon = r.ribbon = {
					M,
					cum
				};
			}
			const { M, cum } = ribbon;
			const total = cum.at(-1), n = Math.max(1, Math.ceil(total / ((X.pieceM || 30) * m * .98)));
			let j = 1;
			const at = (s) => {
				while (j < M.length - 1 && cum[j] < s) j++;
				const A = M[j - 1], B = M[j], u = Math.max(0, Math.min(1, (s - cum[j - 1]) / (cum[j] - cum[j - 1] || 1)));
				return [A.x + (B.x - A.x) * u, A.y + (B.y - A.y) * u];
			};
			let a = at(0);
			for (let i = 1; i <= n; i++) {
				const b = at(total * i / n);
				out.push({
					id: "s" + k + ":" + i,
					ax: a[0],
					ay: a[1],
					bx: b[0],
					by: b[1],
					...box
				});
				a = b;
			}
			continue;
		}
		const dx = Q.x - P.x, dy = Q.y - P.y, d = Math.hypot(dx, dy) || 1e-12, L = Math.max(20 * m, d * Math.max(.1, Math.min(1, r.plat || 1))) / 2;
		out.push({
			id: "s" + k,
			ax: cx - dx / d * L,
			ay: cy - dy / d * L,
			bx: cx + dx / d * L,
			by: cy + dy / d * L,
			...box
		});
	}
	return out;
}
var xrayPaths = /* @__PURE__ */ new WeakMap();
function xrayThrough(X, inV, m, unit, zoom) {
	const out = [], T = cityBuildings.through, seen = /* @__PURE__ */ new Set();
	if (!T) return out;
	const bodyPx = trainBodyPx(zoom), lane = cityViaduct.train(zoom, bodyPx).lanePx, w = X.platformMarginM * m + (lane + bodyPx) * unit;
	let n = 0;
	for (const list of [...T.byId.values(), ...T.byRing.values()]) for (const e of list) {
		if (seen.has(e) || !e.path) continue;
		seen.add(e);
		n++;
		let P = xrayPaths.get(e.path);
		if (!P) xrayPaths.set(e.path, P = e.path.map((q) => maplibregl.MercatorCoordinate.fromLngLat(q)));
		if (!P.some((q) => inV(q.x, q.y))) continue;
		for (let i = 1; i < P.length; i++) {
			const A = P[i - 1], B = P[i];
			out.push({
				id: "h" + n + ":" + i,
				ax: A.x,
				ay: A.y,
				bx: B.x,
				by: B.y,
				z0: (e.railM - X.trainBelowM) * m,
				z1: (e.railM + X.trainAboveM) * m,
				w,
				m
			});
		}
	}
	return out;
}
function xrayTrains(X, out, inV, m, unit, zoom) {
	const bodyPx = trainBodyPx(zoom), lane = cityViaduct.train(zoom, bodyPx).lanePx;
	for (const plan of planner.plans) {
		const pose = trainPose(plan);
		if (!nearBox(plan, pose.dist, spacedBox) || !routeTrainShown(plan, pose.dist)) continue;
		const q = trainMid(plan, pose.dist);
		if (!inV(q.x, q.y)) continue;
		const half = (trainIcon() ? bodyPx * TRAIN_ICON_RATIO * unit : Math.max(plan.cars * plan.carMetres * m, TRAIN_MIN_PX * unit)) / 2, a = trackPoint(plan, pose.dist - half), e = trackPoint(plan, pose.dist + half);
		out.push({
			id: "t" + plan.id,
			ax: a.x,
			ay: a.y,
			bx: e.x,
			by: e.y,
			z0: q.h - X.trainBelowM * m,
			z1: q.h + X.trainAboveM * m,
			w: X.trainHalfWidthM * m + (Math.abs(q.off || 0) + lane + bodyPx) * unit,
			m
		});
	}
}
var devTools = false;
var prebuildOn = null;
var prebuildWant = () => prebuildOn ??= prebuildStart({
	developer: devTools,
	saved: prefs.get("prebuild"),
	hash: location.hash,
	phone: PHONE
});
function prebuildCity() {
	if (prebuildWant() && cityBuildings && !cityOn() && modeCtl.settings().map.buildings3d && !document.hidden && cityBuildings.basePack === modes.settings("simcity").city.pack) cityBuildings.prebuild(map);
}
var heritageFilterOn;
function syncCity() {
	if (ready) setBuildingKind(map, modeCtl.settings().map.buildings);
	if (!ready || !cityBuildings) return;
	if (cityOn() && !map.getLayer("city-buildings")) map.addLayer(cityBuildings, map.getLayer("station-names") ? "station-names" : void 0);
	placeShopLabels();
	syncRoofLabels();
	const heritage = !!(cityOn() ? modeCtl.settings() : modes.settings("simcity")).city.heritage;
	const lowRise = modeCtl.settings().map.buildings === "kr" ? modeCtl.settings().city.lowRise : null;
	cityBuildings.set({
		on: cityOn(),
		tone: modeCtl.settings().city.tone,
		theme: effectiveTheme(),
		pack: cityPack(),
		heritage,
		night: { lights: nightNow().lights },
		lowRise,
		passageLift: true,
		xray: modeCtl.settings().city.xray
	});
	const filterOn = !!modeCtl.settings().city.heritage;
	if (filterOn !== heritageFilterOn) {
		heritageFilterOn = filterOn;
		for (const id of ["bm-bld", "bm-bld3d"]) if (map.getLayer(id)) map.setFilter(id, filterOn ? monumentBuildingFilter() : null);
	}
	syncNightBloom();
}
function placeShopLabels() {
	if (!map.getLayer("bm-label-shop") || !map.getLayer("bm-label-poi")) return;
	const order = map.getLayersOrder(), city = cityOn() && order.includes("city-buildings");
	if (city ? order.indexOf("bm-label-poi") < order.indexOf("city-buildings") : order.indexOf("bm-label-shop") > order.indexOf("bm-bld3d")) return;
	const before = city ? "city-buildings" : order[order.indexOf("bm-bld3d") + 1];
	for (const id of [
		BUILDING_NAME_LAYER,
		"bm-label-shop-kr",
		"bm-label-shop",
		"bm-label-poi"
	]) if (map.getLayer(id)) map.moveLayer(id, before);
}
var roofLabels = null;
var trainCanvas = null;
var roofPoiText = (props) => {
	const code = lang();
	if (code !== "ko") return typeof props.label === "string" ? props.label : null;
	if (typeof props.kind === "string") return shopName(props);
	for (const key of [...placeNameKeys(code), "name"]) {
		const value = props[key];
		if (typeof value === "string" && value) return value;
	}
	return null;
};
function syncRoofLabels() {
	const want = cityOn() && modeCtl.settings().map.buildings === "kr" && map.getLayersOrder().includes("city-buildings");
	if (want && !roofLabels && RoofLabels && trainCanvas) roofLabels = new RoofLabels({
		map,
		phone: PHONE,
		before: trainCanvas,
		poiText: roofPoiText,
		poiKind,
		heights: () => {
			const pack = cityPack(), C = pack?.classification;
			return {
				minH: C?.minimumHeightM ?? 3,
				missingH: C?.missingHeightM ?? 9,
				squeeze: pack?.village?.squeeze
			};
		},
		lowRise: () => modeCtl.settings().city.lowRise,
		turning: turningNow,
		away: () => placesAway
	});
	roofLabels?.set(want);
}
var nightLook = {
	lights: true,
	bloom: true,
	ground: true,
	bloomTune: null
};
function nightNow() {
	const N = cityPack()?.night, on = !!N && cityOn() && effectiveTheme() === "dark";
	return {
		lights: on && nightLook.lights && !!N.lights,
		ground: on && nightLook.ground && !!N.ground,
		bloom: on && nightLook.bloom && !!N.bloom && (!PHONE || N.bloom.phone === true),
		N
	};
}
var mapBloom = {
	id: "city-night-bloom",
	type: "custom",
	renderingMode: "2d",
	fx: null,
	onAdd(m, gl) {
		this.gl = gl;
	},
	onRemove(m, gl) {
		this.fx?.dispose(gl);
		this.fx = null;
	},
	render(gl) {
		const n = nightNow();
		if (!n.bloom || !NightBloom) return;
		if (!this.fx) {
			this.fx = new NightBloom();
			this.fx.init(gl);
		}
		const B = {
			...n.N.bloom,
			...nightLook.bloomTune
		};
		this.fx.render(gl, {
			strength: B.strength,
			threshold: B.threshold,
			knee: B.knee,
			levels: B.levels,
			tint: hexRgb01(B.tint || "#FFFFFF")
		});
	}
};
var hexRgb01 = (h) => [
	1,
	3,
	5
].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
function syncNightBloom() {
	if (!ready) return;
	const on = nightNow().bloom && !!map.getLayer("city-buildings");
	if (on && !map.getLayer("city-night-bloom")) map.addLayer(mapBloom, map.getLayer("station-names") ? "station-names" : void 0);
	else if (!on && map.getLayer("city-night-bloom")) map.removeLayer("city-night-bloom");
}
function setNightLook(o) {
	Object.assign(nightLook, o || {});
	applyTheme();
	map.triggerRepaint();
	return { ...nightLook };
}
var cityViaduct = new CityViaduct({
	pack: SEOUL_CITY_STYLE,
	net: {
		paths,
		colors,
		geom,
		offset: edgeOffset,
		bodyPx: (z) => trainBodyPx(z),
		get byId() {
			return byId;
		},
		get rects() {
			return stationRects;
		},
		get exits() {
			return exits;
		}
	}
});
var coasterGeo = createCoasterGeometry({
	maplibregl,
	paths,
	byId,
	cityViaduct,
	edgeGeom,
	geom,
	cityGeom,
	withCum,
	metresBetween,
	smooth,
	onFresh: () => {
		coasterMotion.clear();
		coasterTrack.stale = true;
	}
});
var { coasterPath, rolled, CORK_HEART, coasterProfile, coasterAt, coasterGaps, coasterRises, inversion, loopD, corkOf, loadCoasterBuildings } = coasterGeo;
var warpNow = () => modeCtl.warpNow();
var coasterMotion = createCoasterMotion({
	geom,
	coasterAt,
	isCoaster: () => modeCtl.settings().track.kind === "coaster"
});
var { ridePace, toRide, fromRide } = coasterMotion;
var TRAIN_GAP_M = 20;
var SPACE_NEAR_M = 1e3;
var spaced = /* @__PURE__ */ new Map();
var spacedAt = -1e9;
var spacedFor = null;
function trainPose(p) {
	const now = clock(), plans = planner.plans;
	if ((now === planner.frameClock ? now !== spacedAt : now - spacedAt > 10) || spacedFor !== plans) {
		spaceTrains();
		spacedAt = now;
		spacedFor = plans;
	}
	return spaced.get(p) || rawPose(p);
}
var midAt = /* @__PURE__ */ new Map();
function trainMid(p, dist) {
	const c = midAt.get(p);
	if (c && c.d === dist) return c.q;
	const q = trackPoint(p, dist);
	midAt.set(p, {
		d: dist,
		q
	});
	return q;
}
function nearBox(p, dist, box) {
	const { seq, cum } = p;
	let i = 0;
	while (i < seq.length - 2 && cum[i + 1] < dist) i++;
	const a = mercStop(p.t.line, seq[i]), b = seq.length > 1 ? mercStop(p.t.line, seq[i + 1]) : a;
	return !(Math.max(a.x, b.x) < box[0] || Math.min(a.x, b.x) > box[2] || Math.max(a.y, b.y) < box[1] || Math.min(a.y, b.y) > box[3]);
}
var spacedBox = [
	-Infinity,
	-Infinity,
	Infinity,
	Infinity
];
var trainNear = (p, dist) => nearBox(p, dist, spacedBox);
function spaceBox() {
	const b = map.getBounds(), A = maplibregl.MercatorCoordinate.fromLngLat(b.getSouthWest()), B = maplibregl.MercatorCoordinate.fromLngLat(b.getNorthEast()), pad = Math.max(B.x - A.x, A.y - B.y, SPACE_NEAR_M * A.meterInMercatorCoordinateUnits());
	return [
		A.x - pad,
		B.y - pad,
		B.x + pad,
		A.y + pad
	];
}
function spaceTrains() {
	spaced.clear();
	midAt.clear();
	const groups = /* @__PURE__ */ new Map(), at = (e) => {
		const q = trainMid(e.p, e.pose.dist);
		e.x = q.x;
		e.y = q.y;
		e.f = q.f;
	}, box = spacedBox = spaceBox(), now = planner.now();
	for (const p of planner.plans) {
		const pose = rawPose(p, now);
		spaced.set(p, pose);
		if (p.seq.length < 2 || !nearBox(p, pose.dist, box)) continue;
		const m = mercStop(p.t.line, p.seq[0]).meterInMercatorCoordinateUnits(), k = `${p.t.line}|${p.t.direction}|${p.t.express ? 1 : 0}`, e = {
			p,
			pose,
			half: p.cars * p.carMetres * m / 2,
			m
		};
		at(e);
		if (!groups.has(k)) groups.set(k, []);
		groups.get(k).push(e);
	}
	for (const g of groups.values()) if (g.length > 1) for (let pass = 0; pass < 2; pass++) for (const a of g) for (const b of g) {
		if (a === b) continue;
		const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), need = a.half + b.half + TRAIN_GAP_M * a.m;
		if (d >= need) continue;
		const ahead = dx * (a.f[0] + b.f[0]) + dy * (a.f[1] + b.f[1]);
		if (ahead < 0 || ahead === 0 && a.p.id < b.p.id) continue;
		a.pose = {
			...a.pose,
			dist: Math.max(0, a.pose.dist - (need - d))
		};
		at(a);
		spaced.set(a.p, a.pose);
	}
}
function trainLeaves(p, id) {
	let at = -(age(p.t.receivedAt) + p.lead);
	for (const x of p.phases) {
		if (x.from.id === id && x.to !== x.from) return Date.now() + at * 1e3;
		if (!Number.isFinite(x.dur)) return null;
		at += x.dur;
	}
	return null;
}
function rawPose(p, now) {
	const S = modeCtl.settings();
	let el = age(p.t.receivedAt, now) + p.lead + (S.trains.timeWarp ? warpNow() : 0), ph = p.phases[p.phases.length - 1];
	for (const x of p.phases) {
		if (el < x.dur) {
			ph = x;
			break;
		}
		el -= x.dur;
	}
	const u = ph.dur === Infinity ? 1 : Math.min(1, el / ph.dur), e = ph.ease === "both" || ph.ease === true ? smooth(u) : ph.ease === "in" ? u * u : ph.ease === "out" ? 1 - (1 - u) * (1 - u) : u, k = S.track.kind === "coaster" && ph.from !== ph.to ? ridePace(p.t.line, ph.from.id, ph.to.id, ph.k0, ph.k1, e) : ph.k0 + (ph.k1 - ph.k0) * e;
	const i = Math.max(0, p.seq.indexOf(ph.from)), len = (p.cum[i + 1] ?? p.cum[i]) - p.cum[i];
	const dist = p.cum[i] + len * (ph.from === ph.to ? 0 : k), moving = ph.k0 !== ph.k1;
	if (p.hold != null) {
		let at = p.hold, creeping = false;
		if (p.creep) {
			const w = (clock() - p.creep.at) / p.creep.ms;
			if (w < 1) {
				at = p.creep.from + (p.hold - p.creep.from) * (p.creep.linear ? w : 1 - (1 - w) * (1 - w));
				creeping = true;
			} else p.creep = null;
		}
		if (dist < p.hold) return dist > at ? {
			dist,
			moving
		} : {
			dist: at,
			moving: creeping
		};
		if (creeping && at < dist && !p.creep.linear) p.glide = {
			c: catchup((dist - at) / mercStop(p.t.line, p.seq[0]).meterInMercatorCoordinateUnits()),
			at: clock()
		};
		p.hold = null;
		p.creep = null;
	}
	if (p.glide) {
		const g = catchupAt(p.glide.c, (clock() - p.glide.at) / 1e3);
		if (!g.done) return {
			dist: Math.max(0, dist - g.left * mercStop(p.t.line, p.seq[0]).meterInMercatorCoordinateUnits()),
			moving: true
		};
		p.glide = null;
	}
	return {
		dist,
		moving,
		stand: !moving && ph.dur !== Infinity ? {
			t: el,
			dur: ph.dur,
			st: ph.k0 === 0 ? ph.from : ph.to
		} : null
	};
}
function trackPoint(p, dist) {
	const { seq, cum } = p, line = p.t.line, kind = modeCtl.settings().track.kind;
	if (seq.length < 2 && kind === "ground") {
		const s = seq[0], { prev, next } = platformNeighbours(line, s), n = next || prev;
		if (n) {
			const q = next ? along(line, s, n, 0) : along(line, n, s, 1);
			return {
				...q,
				r: [-q.f[1], q.f[0]],
				off: 0,
				h: 0,
				roll: 0
			};
		}
	}
	if (seq.length < 2) {
		const m = mercStop(line, seq[0]);
		return {
			x: m.x,
			y: m.y,
			f: [0, -1],
			r: [1, 0],
			off: 0,
			h: kind === "ground" || kind === "coaster" && !coasterRaised() ? 0 : cityViaduct.stationH(line, seq[0].id) * m.meterInMercatorCoordinateUnits()
		};
	}
	const end = cum[cum.length - 1], d = Math.max(0, Math.min(end, dist)), over = dist - d;
	let i = 0;
	while (i < seq.length - 2 && cum[i + 1] < d) i++;
	const a = seq[i], b = seq[i + 1], len = cum[i + 1] - cum[i] || 1;
	let k = (d - cum[i]) / len, h = 0, ox = 0, oy = 0, roll = 0;
	const fw = a.id < b.id ? 1 : -1;
	if (kind === "coaster") {
		const lo = Math.min(a.id, b.id), hi = Math.max(a.id, b.id), g = geom(line, lo, hi), [sg, hh, , ro, , sx, sy] = coasterAt(line, lo, hi, (fw > 0 ? k : 1 - k) * g.total), q = g.total ? sg / g.total : 0;
		if (coasterRaised()) {
			h = hh;
			ox = sx;
			oy = sy;
			roll = ro * fw;
		}
		k = fw > 0 ? q : 1 - q;
	}
	const pt = along(line, a, b, k), f = pt.f, r = [-f[1], f[0]], x = pt.x + f[0] * over + ox, y = pt.y + f[1] * over + oy;
	const o = (j) => edgeOffset(line, seq[j].id, seq[j + 1].id) * (seq[j].id < seq[j + 1].id ? 1 : -1), B = 60 * (p.m ??= mercStop(line, seq[0]).meterInMercatorCoordinateUnits());
	let off = o(i);
	if (i > 0 && d - cum[i] < B) off += (o(i - 1) - off) * .5 * (1 - (d - cum[i]) / B);
	else if (i < seq.length - 2 && cum[i + 1] - d < B) off += (o(i + 1) - off) * .5 * (1 - (cum[i + 1] - d) / B);
	if (kind === "ground") off = 0;
	if (kind === "viaduct") h = cityViaduct.heightAt(line, a.id, b.id, k) * p.m;
	return {
		x,
		y,
		f,
		r,
		off,
		h,
		roll
	};
}
function coasterRaised() {
	return map.getZoom() >= cityViaduct.deckFrom() || !!rider.ride;
}
var lastPose = /* @__PURE__ */ new Map();
var BLEND_MS = 1200;
var TRAIN_CLOSE_M = 4.6;
var TRAIN_CLOSE_ZOOM = [16, 17];
var pxPerMetre = (z) => 512 * 2 ** z / (40075016.686 * Math.cos(37.5 * Math.PI / 180));
var farBodyPx = (z) => 15 + 13 * smooth(Math.max(0, Math.min(1, (z - 13) / 4)));
var bodyWidthPx = (z) => {
	const far = farBodyPx(z), k = smooth(Math.max(0, Math.min(1, (z - TRAIN_CLOSE_ZOOM[0]) / (TRAIN_CLOSE_ZOOM[1] - TRAIN_CLOSE_ZOOM[0]))));
	return k <= 0 ? far : far * (TRAIN_CLOSE_M * pxPerMetre(z) / far) ** k;
};
var TRAIN_MIN_PX = 36;
var TRAIN_ICON_RATIO = 2.7;
var trainIcon = () => {
	const S = modeCtl.settings();
	return S.track.kind === "ground" && S.trains.look === "commuter";
};
var laneOffsetPx = (z, body = bodyWidthPx(z)) => (1.5 + 2.5 * Math.max(0, Math.min(1, (z - 8) / 7))) / 2 + 3.5 + body / 2;
var coasterBodyPx = (z) => Math.min(bodyWidthPx(z), Math.max(7, 20 * pxPerMetre(z) / 1.6));
var commuterBodyPx = (z) => 15 * 2 ** ((z - 13) / 4);
var trainBodyPx = (z) => {
	const s = modeCtl.settings();
	if (s.trains.body === "slim") return coasterBodyPx(z);
	return s.trains.look === "commuter" && s.track.kind === "ground" ? commuterBodyPx(z) : bodyWidthPx(z);
};
var canRide = () => {
	const S = modeCtl.settings();
	return S.park.enabled && S.track.kind === "coaster";
};
function coasterCarFrame(P, tail, car, j, n, unit, bodyPx, lanePx, gap) {
	const A = P(tail + j * car + (j ? gap / 2 : 0)), B = P(tail + (j + 1) * car - (j < n - 1 ? gap / 2 : 0));
	const oa = (A.off + lanePx) * unit, ob = (B.off + lanePx) * unit;
	A.x += A.r[0] * oa;
	A.y += A.r[1] * oa;
	B.x += B.r[0] * ob;
	B.y += B.r[1] * ob;
	const dx = B.x - A.x, dy = B.y - A.y, dz = B.h - A.h, len = Math.hypot(dx, dy, dz);
	if (len < unit * .1) return null;
	const F = [
		dx / len,
		dy / len,
		dz / len
	], [R, U] = rolled(A.r, F, P(tail + (j + .5) * car).roll || 0);
	const [, U0] = rolled(A.r, F, 0), hc = CORK_HEART * bodyPx * unit;
	return {
		fr: [
			A.x + (U0[0] - U[0]) * hc,
			A.y + (U0[1] - U[1]) * hc,
			A.h + (U0[2] - U[2]) * hc,
			F[0],
			F[1],
			F[2],
			R[0],
			R[1],
			R[2],
			U[0],
			U[1],
			U[2]
		],
		L: len / unit
	};
}
function coasterRailFrames(P, d0, d1, step, unit, bodyPx, lanePx, front = d0, m = 1) {
	const on = (d) => {
		const q = P(d), o = (q.off + lanePx) * unit;
		q.x += q.r[0] * o;
		q.y += q.r[1] * o;
		return q;
	}, hc = CORK_HEART * bodyPx * unit, out = [];
	let A = on(d0);
	for (let d = d0; d <= d1 + 1e-12; d += step) {
		const B = on(d + step), dx = B.x - A.x, dy = B.y - A.y, dz = B.h - A.h, len = Math.hypot(dx, dy, dz);
		if (len > unit * .01) {
			const F = [
				dx / len,
				dy / len,
				dz / len
			], [R, U] = rolled(A.r, F, A.roll || 0), [, U0] = rolled(A.r, F, 0);
			out.push({
				p: [
					A.x + (U0[0] - U[0]) * hc,
					A.y + (U0[1] - U[1]) * hc,
					A.h + (U0[2] - U[2]) * hc
				],
				F,
				R,
				U,
				d: (d - front) / m
			});
		}
		A = B;
	}
	if (out.length) out[out.length - 1].end = true;
	return out;
}
function blendShift(plan, mid) {
	if (!plan.blend) return null;
	const w = (clock() - plan.blend.at) / BLEND_MS;
	if (w >= 1) {
		plan.blend = null;
		return null;
	}
	const e = 1 - smooth(w);
	return [(plan.blend.x - mid.x) * e, (plan.blend.y - mid.y) * e];
}
var destLabel = (t) => {
	const d = String(t.destination || "");
	return !d ? "" : /순환$/.test(d) ? tr("{station} 방면(순환)", { station: stationName(d.replace(/순환$/, "")) }) : tr("{station}행", { station: stationName(d) });
};
var hexRGB = (v) => [
	parseInt(v.slice(1, 3), 16) / 255,
	parseInt(v.slice(3, 5), 16) / 255,
	parseInt(v.slice(5, 7), 16) / 255
];
var sheetUI = createBottomSheet({
	map,
	maplibregl,
	planner,
	trackPoint,
	trainPose,
	laneOffsetPx,
	animFrame,
	FOLLOW_FPS,
	trainFrameSoon,
	fitRoute: (bottom) => fitRoute(bottom),
	live: {
		get frameMs() {
			return frameMs();
		},
		get journey() {
			return journey;
		},
		get routeBounds() {
			return journeyMap.routeBounds;
		},
		get busLayer() {
			return busLayer;
		},
		get rider() {
			return rider;
		},
		get rideFollow() {
			return rideAlong.followingTrain;
		},
		get stopRide() {
			return stopRide;
		},
		get appMode() {
			return !!appBridge;
		},
		get appPad() {
			return appBridge ? appPad : null;
		}
	}
});
var { sheet, sheetBody, followBtn, openSheetView, closeSheet, sheetBusy, sheetPad, trainLngLat, follow, followBusStart, followSoon } = sheetUI;
followQuiet = () => !!(sheetUI.following || sheetUI.followBus);
var journeyMap = createJourneyMap({
	map,
	maplibregl,
	colors,
	byId,
	cityCoords,
	stopPos,
	stationTrack,
	cityViaduct,
	sheetPad,
	journeyCasingPaint,
	journeyRidePaint,
	journeyStopPaint,
	unlockLocation: () => {
		headingUp.set(false);
		unlockLocation();
	},
	rowEnd: () => (map.getContainer().querySelector(".maplibregl-ctrl-top-right")?.offsetTop ?? 0) + 2,
	live: {
		get busLayer() {
			return busLayer;
		},
		get eventLayer() {
			return eventLayer;
		},
		get funLayer() {
			return funLayer;
		},
		get crowdLayer() {
			return crowdLayer;
		},
		get settings() {
			return modeCtl.settings();
		},
		get stationAlpha() {
			return stationAlpha;
		},
		set stationAlpha(v) {
			stationAlpha = v;
		}
	}
});
var { rideCoords, showRoute, fitRoute, clearRoute, setSubwayOff, setRouteOpacity, focusRoute } = journeyMap;
var ticketRouteGone = null;
var placeMarker = null;
var centerPin = false;
var ticketDesk = null;
var accountDesk = null;
var journey = initJourney({
	stations,
	showStation: (station) => showStationPopup(station),
	setPlaceMarker: (spot) => {
		placeMarker = spot;
		trainFrameSoon(0);
	},
	pickOnMap: true,
	ticketDesk: async () => ticketDesk?.(),
	openSheetView,
	drawJourney,
	clearJourney,
	closeSheet: () => closeSheet(),
	map,
	colors,
	myLocation: () => myLocation,
	locate: locateOnce,
	button: document.getElementById("routeButton"),
	findButton: document.getElementById("findButton"),
	showRoute: (...a) => {
		ticketRouteGone?.();
		showRoute(...a);
		refreshLive();
	},
	clearRoute: () => {
		ticketRouteGone?.();
		clearRoute();
		refreshLive();
	},
	rideStart: (plan, toName, fromName) => rideAlong.start(plan, toName, fromName),
	shownPlan: () => {
		const shown = journeyMap.displayedRoute;
		return shown && !shown.busSelection ? shown.plan : null;
	},
	history: createPlaceHistory(placeHistoryStore()),
	events: {
		list: () => eventLayer?.body?.events ?? null,
		load: () => eventLayer?.load() ?? Promise.resolve(),
		open: (hit) => openSearchedEvent(hit)
	},
	crowd: {
		nowAt: (lat, lng) => crowdLayer?.nowAt(lat, lng) ?? null,
		arriveAt: (lat, lng, at) => crowdLayer?.arriveAt(lat, lng, at) ?? null
	}
});
addEventListener("storage", (event) => {
	if (event.key === null || event.key === "subway-place-history") journey.placesChanged();
});
for (const id of ["findButton", "routeButton"]) document.getElementById(id).addEventListener("click", () => ticketRouteGone?.());
var ticketRoute = {
	show(plan, pad) {
		journey.drop();
		closeSheet();
		showRoute(plan, false, false);
		fitRoute(pad?.bottom ?? 110, pad?.right);
		refreshLive();
	},
	clear(plan) {
		if (journeyMap.displayedRoute?.plan === plan) {
			clearRoute();
			refreshLive();
		}
	},
	onGone(fn) {
		ticketRouteGone = fn;
	}
};
var rider = createCoasterRide({
	map,
	maplibregl,
	RIDE_PX,
	planner,
	colors,
	cityViaduct,
	sheetBody,
	closeSheet,
	showTrainPopup: (plan) => showTrainPopup(plan),
	applyTheme,
	effectiveTheme,
	coasterBodyPx,
	TRAIN_MIN_PX,
	mercStop,
	trainPose,
	trackPoint,
	blendShift,
	toRide,
	fromRide,
	coasterCarFrame,
	coasterRailFrames,
	riderState: (plan) => riderState(plan),
	trainLngLat,
	stopFollowing: () => {
		sheetUI.easing = false;
		sheetUI.following = null;
	},
	isCoaster: canRide,
	getSheetTrain: () => sheetUI.sheetTrain,
	getSleeperM: () => SLEEPER_M,
	onRide: (state) => {
		rideSmooth?.use(state.riding);
		if (state.riding !== ridingNow) {
			ridingNow = state.riding;
			turnLabels();
		}
		appBridge?.rideChanged(state);
	}
});
var { riding, rideRows, startRide, stopRide, rideFrame, rideBar } = rider;
animFrame.push(rideFrame);
var fpsBox = null;
var fpsTimer = 0;
var fpsWrapped = false;
var fpsLast = 0;
var iv = [];
var js = [];
var cam = [];
var raf = [];
function showFps(on) {
	measuring = on;
	if (!on) {
		if (fpsBox) fpsBox.hidden = true;
		clearInterval(fpsTimer);
		fpsTimer = 0;
		return;
	}
	if (fpsTimer) return;
	const appMap = document.documentElement.dataset.app === "map";
	if (!fpsBox) {
		const o = fpsBox = document.createElement("pre");
		o.style.cssText = "position:fixed;z-index:99;left:4px;bottom:4px;margin:0;padding:6px 8px;font:11px/1.35 ui-monospace,monospace;background:rgba(0,0,0,.78);color:#fff;border-radius:8px;pointer-events:none;white-space:pre";
		if (appMap) o.style.cssText += ";bottom:auto;top:68px;left:calc(4px + var(--safe-left));max-width:calc(100% - 66px - var(--safe-left) - var(--safe-right));box-sizing:border-box;white-space:pre-wrap";
		document.body.append(o);
	}
	fpsBox.hidden = false;
	fpsBox.textContent = "재는 중…";
	headingClock.reset();
	iv.length = js.length = cam.length = raf.length = 0;
	fpsLast = 0;
	if (!fpsWrapped) {
		fpsWrapped = true;
		const r = map._render.bind(map);
		map._render = (...a) => {
			if (!fpsTimer) return r(...a);
			const t = performance.now();
			if (fpsLast) iv.push(t - fpsLast);
			fpsLast = t;
			const x = r(...a);
			js.push(performance.now() - t);
			return x;
		};
		animFrame[animFrame.indexOf(rideFrame)] = () => {
			const t = performance.now();
			rideFrame();
			if (fpsTimer && rider.ride) cam.push(performance.now() - t);
		};
	}
	const o = fpsBox;
	let shown = performance.now(), rafLast = 0;
	const tick = (t) => {
		if (fpsTimer !== run) return;
		if (rafLast) raf.push(t - rafLast);
		rafLast = t;
		requestAnimationFrame(tick);
	};
	const ms = (a) => a.length ? Math.max(...a).toFixed(0) : "-", avg = (a) => a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : "-";
	let f0 = { ...frameStats };
	fpsTimer = window.setInterval(() => {
		const now = performance.now(), s = now - shown;
		shown = now;
		const f1 = { ...frameStats }, per = (k) => ((f1[k] - f0[k]) * 1e3 / s).toFixed(0);
		f0 = f1;
		const { gaps, delays } = headingClock.take(), { sensor, hz } = nativeMeasure, fromJs = sensor?.from === "js" ? "(JS부터)" : "", webHz = refreshHz(raf);
		o.textContent = `${rider.ride ? "탑승 중" : "지도"} ${(iv.length * 1e3 / s).toFixed(0)} fps · 늦은 프레임 ${iv.filter((x) => x > 20).length} / ${iv.filter((x) => x > 33).length} · 가장 긴 간격 ${ms(iv)} ms\n지도 JS 평균 ${avg(js)} · 최장 ${ms(js)} ms · 카메라 ${avg(cam)} / ${ms(cam)} ms\n${devicePixelRatio}x(그림 ${map.getPixelRatio()}x) ${innerWidth}×${innerHeight}\n줌 ${map.getZoom().toFixed(2)}\n방향 도착 간격 ${gapText(gaps)} · 평균/p90/최대\n센서 간격${fromJs} ${gapText(sensor && sensor.n ? sensor : null)}\n센서→웹${fromJs} p50/p90 ${delayText(delays)}\n주사율 기기 ${hz ? hz.toFixed(0) : "-"} · 웹 rAF ${webHz ? webHz.toFixed(0) : "-"} Hz · ${platformName(navigator.userAgent)}${cityBuildings ? ((i) => `\n건물 지음 ${i.built}개 · 짓기 ${(i.buildMs / 1e3).toFixed(1)} s · 들고 있는 것 ${i.ready}타일 ${(i.bytes / 1e6).toFixed(0)} MB · 미리 짓기 ${prebuildWant() ? "켬" : "끔"}`)(cityBuildings.info()) : ""}\n열차 층 ${per("trains")} · 이름표 ${per("signs")} · 이름표 조회 ${per("signQueries")} 번/초 · 절전 ${saverOn ? "켬" : "끔"}`;
		if (!appMap) o.style.bottom = `${4 + (map.getPadding().bottom || 0)}px`;
		iv.length = js.length = cam.length = raf.length = 0;
	}, 1e3);
	const run = fpsTimer;
	requestAnimationFrame(tick);
}
if (location.hash.includes("fps")) showFps(true);
map.on("movestart", (e) => {
	if (rider.ride && e.originalEvent) stopRide(false);
});
var { trainState, riderState, trainNow, showTrainPopup, pickTrain, liveNotice, updateLiveNotice, arrivalText, arrivalRank, showStationPopup } = createPopups({
	map,
	maplibregl,
	planner,
	colors,
	age,
	destLabel,
	trainPose,
	trackPoint,
	mercStop,
	TRAIN_MIN_PX,
	TRAIN_ICON_RATIO,
	trainIcon,
	trainBodyPx,
	canRide,
	laneOffsetPx,
	cityViaduct,
	seatPickerHTML,
	seatLabel,
	rideRows,
	rider,
	openSheetView,
	follow,
	sheetUI,
	sheetBody,
	followBtn,
	live: {
		trainShown: (p, d) => routeTrainShown(p, d),
		get settings() {
			return modeCtl.settings();
		},
		get trainsEnabled() {
			return trainsEnabled;
		},
		get subwayOff() {
			return journeyMap.subwayOff;
		},
		get exits() {
			return exits;
		},
		get feed() {
			return feed;
		},
		get crowd() {
			return crowdLayer;
		}
	}
});
var devRideLog = null;
var rideDeveloper = false;
var rideDeveloperKnown = false;
var appRideLogAnswered = null;
var appRideLogAsked = false;
function appRideLogDeveloper(on) {
	rideDeveloper = on;
	rideDeveloperKnown = true;
	devRideLog?.setDeveloper(on);
	rideAlong.logReady();
	const bridge = appBridge;
	if (!on || appRideLogAsked || !bridge) return;
	appRideLogAsked = true;
	__vitePreload(() => import("./user/dev_ride_log.mjs").then((m) => {
		const sender = m.bridgeSender((id, events) => bridge.rideLogSend(id, events));
		const log = m.browserRideLog(() => {
			if (devRideLog === log) {
				devRideLog = null;
				appRideLogAnswered = null;
				appRideLogAsked = false;
			}
		}, sender.send, fakeGpsSending);
		log.setDeveloper(rideDeveloper);
		appRideLogAnswered = sender.answered;
		devRideLog = log;
		rideAlong.logReady();
	}), [], import.meta.url).catch(() => {
		appRideLogAsked = false;
	});
}
function forgetRideLog() {
	if (devRideLog) devRideLog.forgetHere();
	else __vitePreload(() => import("./user/dev_ride_log.mjs").then((m) => devRideLog ? devRideLog.forgetHere() : m.forgetRideLogHere(rideStore)), [], import.meta.url).catch(() => {});
}
var appRideActs = null;
var appSkyKey = "";
var appSkyTurn = 0;
var appSkyStop = () => {};
function appRideCard(view, actions) {
	appRideActs = view ? actions : null;
	appBusStops(appStopsLegs);
	appBridge?.rideCard(view);
	const spot = view?.info?.sky, key = spot ? spot.at.join() : "";
	if (key === appSkyKey) return;
	appSkyKey = key;
	appSkyStop();
	appSkyStop = () => {};
	const turn = ++appSkyTurn;
	if (!spot) return;
	const at = spot.at;
	__vitePreload(() => import("./lib/ride_info_motion.mjs").then((motion) => {
		if (appSkyTurn === turn) appSkyStop = motion.watchSky(at, (talk) => appBridge?.rideSky(at, talk));
	}), [], import.meta.url).catch(() => {
		if (appSkyTurn === turn) appBridge?.rideSky(at, null);
	});
}
var appStopsLegs = null;
var appStopsDone = false;
var appStopsAt = 0;
var isBusLeg = (leg) => !!leg && leg.type === "bus";
function appBusStops(legs) {
	if (!appBridge) return;
	const fresh = legs !== appStopsLegs;
	if (fresh) {
		appStopsLegs = legs;
		appStopsDone = false;
		appBridge.rideBusStops(null);
	}
	if (!legs || appStopsDone || !fresh && Date.now() - appStopsAt < 5e3) return;
	appStopsAt = Date.now();
	const stops = legs.map((leg) => isBusLeg(leg) ? busLayer?.journeyStops(leg) ?? null : null);
	appStopsDone = legs.every((leg, at) => !isBusLeg(leg) || !!stops[at]);
	appBridge.rideBusStops(stops);
}
var rideStore = (() => {
	try {
		return localStorage;
	} catch {
		return null;
	}
})();
var rideShare = appBridge ? null : createRideShareSend({
	fetch: (input, init) => fetch(input, withLang(init)),
	store: rideStore,
	askLogin: (message) => {
		accountDesk?.().then((desk) => desk?.askLogin(message));
	},
	share: typeof navigator.share === "function" ? (data) => navigator.share(data) : void 0,
	copy: navigator.clipboard ? (text) => navigator.clipboard.writeText(text) : void 0,
	busStops: (leg) => busLayer?.journeyStops(leg) ?? null
});
addEventListener("syung:login", () => rideShare?.back());
var rideAlong = createRideAlong({
	trainRenamed: (id) => feed.renamed(id),
	feedFreshAt: () => feed.freshAt,
	map,
	geolocate,
	planner,
	trainPose,
	trainLngLat,
	arrivalRank,
	byId,
	animFrame,
	drawRideCard: (host, view, actions) => {
		if (view && !view.arrival) warmArrival();
		if (appBridge) {
			appRideCard(view, actions);
			drawRideCard(host, view?.arrival ? view : null, actions, map, arrivalHideMe);
			return;
		}
		drawRideCard(host, view, actions, map, arrivalHideMe, rideShare ?? void 0);
	},
	cardPad: () => appBridge ? appPad : null,
	legState: (now) => {
		appBridge?.rideLeg(now);
		rideShare?.leg(now);
	},
	locationRefused: (listener) => {
		locationRefusedListeners.add(listener);
	},
	otherFollow: {
		active: () => !!sheetUI.following || !!sheetUI.followBus,
		stop: () => sheetUI.stopFollow()
	},
	look: () => modeCtl.settings().me?.look,
	walked: (leg, cut) => journeyMap.markWalked(leg, cut && {
		done: cut.done.map(([x, y]) => [x, y]),
		rest: cut.rest.map(([x, y]) => [x, y])
	}),
	ended: (arrived) => {
		rideShare?.ended(arrived);
		journey.rideEnded();
	},
	detour: () => {
		rideShare?.ended(false);
		journey.fromHere();
	},
	reroute: (spot, plan, index) => journey.reroute(spot, plan, index),
	exitsOf: (id) => (exits[id] || []).map(([lon, lat]) => [lon, lat]),
	busStopAt: (leg, spot, share) => busLayer?.journeyStopAt(leg, [spot[0], spot[1]], share) ?? null,
	busStops: (leg) => busLayer?.journeyStops(leg) ?? null,
	lineColor: (line) => colors[line],
	bus: {
		board: (leg) => busLayer?.journeyBoard(leg) ?? null,
		arrivals: async (arsId, routeId, routeName) => busLayer ? await busLayer.journeyArrivals(arsId, routeId, routeName) : null,
		approach: (routeId, stopId, skip) => busLayer?.journeyApproach(routeId, stopId, skip) ?? null,
		atStop: (vehicleId, stopId) => busLayer?.journeyAtStop(vehicleId, stopId) ?? null,
		ride: (vehicleId, spot, riding) => {
			busLayer?.rideWith(vehicleId, spot && [spot[0], spot[1]]);
			hideMe(riding);
		},
		watch: (routeId) => busLayer?.watchRoute(routeId),
		routeOnly: (on) => busLayer?.setRouteOnly(on)
	},
	devLog: () => devRideLog,
	alerts: rideAlertSink(appBridge ? (list) => appBridge.rideAlerts(list) : null),
	trainLeaves: (p, id) => trainLeaves(p, id),
	gpsLowPower,
	quietLabels,
	infoScreen: rideInfoScreen,
	remember: (progress) => {
		appBusStops(progress?.plan.legs ?? null);
		rideShare?.ride(progress && {
			...progress,
			fromName: journey.rideFrom()
		});
		saveRide(rideStore, progress && {
			...progress,
			journey: appBridge ? null : journey.rideSnapshot()
		});
	}
});
fakeGps?.mount({
	map,
	ride: () => rideAlong.devPlay(),
	trainAt: (id) => {
		const plan = planner.plans.find((p) => p.id === id);
		if (!plan) return null;
		const at = trainLngLat(plan);
		return [at.lng, at.lat];
	},
	stationAt: (id) => {
		const station = byId.get(id);
		return station ? [station.lon, station.lat] : null;
	},
	locate: () => {
		if (geolocate._watchState === "OFF") geolocate.trigger();
	}
});
function resumeRide() {
	const saved = loadRide(rideStore, Date.now());
	if (!saved) return null;
	const fromJourney = appBridge ? null : journey.rideResume(saved.journey);
	const plan = fromJourney && JSON.stringify(fromJourney.legs) === JSON.stringify(saved.plan.legs) ? fromJourney : null;
	if (!plan) {
		if (fromJourney) journey.drop();
		ticketRouteGone?.();
		showRoute(saved.plan, false, false);
		refreshLive();
	}
	return plan ? {
		...saved,
		plan
	} : saved;
}
var openTrain = (plan) => {
	if (rideAlong.tapTrain(plan)) return;
	if (appBridge) appBridge.trainTap(plan);
	else showTrainPopup(plan);
};
(() => {
	const c = document.createElement("canvas").getContext("2d"), cache = /* @__PURE__ */ new Map();
	return (t, px) => {
		const k = px.toFixed(1) + t;
		let w = cache.get(k);
		if (w == null) {
			c.font = `700 ${px}px "Noto Sans KR",sans-serif`;
			w = c.measureText(t).width;
			cache.set(k, w);
		}
		return w;
	};
})();
var hexRGB3 = (v) => [
	parseInt(v.slice(1, 3), 16) / 255,
	parseInt(v.slice(3, 5), 16) / 255,
	parseInt(v.slice(5, 7), 16) / 255
];
function routeBrowsing() {
	const shown = journeyMap.displayedRoute;
	return !!shown && !shown.busSelection && !rideAlong.active;
}
function routeTrainShown(plan, dist) {
	return !routeBrowsing() && journeyMap.trainShown(plan, dist);
}
var trainLive = {
	trainShown: (p, d) => rideAlong.rideTrain(p) || routeTrainShown(p, d),
	get coveredFrom() {
		return drawerCover();
	},
	get kitReady() {
		return kitReady;
	},
	get RideTrack() {
		return RideTrack;
	},
	get CoasterTrain() {
		return CoasterTrain;
	},
	get TurtleShips() {
		return TurtleShips;
	},
	get UnitConvoy() {
		return UnitConvoy;
	},
	get SkyUnits() {
		return SkyUnits;
	},
	unitLength: (k) => UNIT_SHAPES[k]?.len ?? 1,
	get myLocation() {
		return meHidden ? null : me.shown() || myLocation;
	},
	get trainsEnabled() {
		return trainsEnabled;
	},
	get subwayOff() {
		return journeyMap.subwayOff;
	},
	get settings() {
		return modeCtl.settings();
	},
	get sunTrainShadow() {
		return sunTrainShadow;
	},
	get following() {
		return sheetUI.following;
	},
	get easing() {
		return sheetUI.easing;
	},
	get rider() {
		return rider;
	},
	get rideFollow() {
		return rideAlong.followingTrain;
	},
	get ridingAlong() {
		return rideAlong.active;
	},
	get riding() {
		return riding;
	}
};
var TrainLayer = trainLayerClass({
	map,
	JOSEON_STYLE,
	planner,
	trainBodyPx,
	TRAIN_MIN_PX,
	TRAIN_ICON_RATIO,
	cityViaduct,
	laneOffsetPx,
	maplibregl,
	trainPose,
	trackPoint,
	trainMid,
	trainNear,
	mercStop,
	blendShift,
	lastPose,
	toRide,
	hexRGB,
	colors,
	fromRide,
	coasterCarFrame,
	smooth,
	sunPosition,
	followSoon,
	trainFrameSoon,
	TRAIN_FPS,
	live: trainLive
});
var roofCut = null;
var roofCutAsked = false;
var triangulate = () => {
	if (!roofCutAsked) {
		roofCutAsked = true;
		__vitePreload(() => import("./city/geom.mjs").then((mod) => {
			roofCut = mod.triangulate;
			trainFrameSoon(0);
		}), [], import.meta.url).catch(() => {});
	}
	return roofCut;
};
var BuildingDepth = buildingDepthClass({
	cityOn,
	map,
	PHONE,
	maplibregl,
	live: trainLive,
	triangulate
});
var exitPillars = new ExitPillars({
	map,
	maplibregl,
	stations,
	exitCol,
	colors,
	hexRGB3,
	EXIT_MINZOOM,
	document,
	getExits: () => exits,
	getSelected: () => selected,
	getLook: () => modeCtl.settings().map.exitLook
});
var coasterTrack = createCoasterTrack({
	buildCoasterTrackMesh,
	packCoasterTrack,
	quadIndex,
	coasterTrackVertexShader,
	COASTER_TRACK_FS,
	map,
	maplibregl,
	HOME,
	paths,
	byId,
	colors,
	geom,
	coasterProfile,
	coasterAt,
	coasterRises,
	loopD,
	corkOf,
	rolled,
	CORK_HEART,
	edgeOffset,
	hexRGB,
	coasterBodyPx,
	cityViaduct,
	PHONE,
	trainFrameSoon,
	isCoaster: () => modeCtl.settings().track.kind === "coaster",
	isRaised: coasterRaised,
	getSelected: () => selected,
	getJourney: () => journeyMap.journeyRides()
});
var stationAlpha = 1;
var stationNames = new StationNameLayer({
	map,
	maplibregl,
	stationRects,
	exitCol,
	cityViaduct,
	colors,
	hexRGB3,
	stationWidthPx,
	platformPx,
	PLATFORM_SCALE,
	closestPlatformPoint,
	platformStroke,
	EXIT_MINZOOM,
	EXIT_MAX_M,
	EXIT_PASSAGES,
	document,
	matchMedia: (q) => matchMedia(q),
	getLabels: () => stationLabels.list,
	getSelected: () => selected,
	getExits: () => exits,
	getStationAlpha: () => stationAlpha,
	getTrack: () => modeCtl.settings().track,
	getBright: () => rideAlong.stationIds,
	getRectsVersion: () => rectsV
});
var stationLabels = createStationLabels({
	map,
	stations,
	stationRects,
	colors,
	getSelected: () => selected
});
var scheduleLabels = stationLabels.schedule;
function rebuildLabels() {
	stationLabels.rebuild();
}
publicWordsReady().then(() => {
	if (map.getSource("station-labels")) rebuildLabels();
});
function filterLine(line) {
	if (!ready) {
		pendingLine = line;
		return;
	}
	selected = line;
	map.setFilter("routes", line === "all" ? null : [
		"==",
		["get", "line"],
		line
	]);
	for (const id of ["stations", "stations-casing"]) map.setFilter(id, line === "all" ? null : [
		"==",
		["get", "line"],
		line
	]);
	rebuildLabels();
	const visible = stations.filter((s) => line === "all" || s.lines.some((x) => x.name === line));
	$("mapTitle").textContent = line === "all" ? tr("{n}개 역 노드 전체 보기", { n: stations.length }) : tr("{line} · {n}개 역", {
		line,
		n: visible.length
	});
	$("status").textContent = tr("{line} · {n}개 역 위치와 역명을 표시합니다.", {
		line: line === "all" ? tr("전체 노선") : line,
		n: visible.length
	});
	feed.reset();
	planner.clear();
	lastPose.clear();
	map.triggerRepaint();
	if (line === "all") map.jumpTo(HOME);
	else {
		const b = new maplibregl.LngLatBounds();
		visible.forEach((s) => b.extend([s.lon, s.lat]));
		map.fitBounds(b, {
			padding: 60,
			maxZoom: 13
		});
	}
	refreshLive(true);
}
var feed = createLiveFeed({
	journeyLines: () => journeyMap.rideLines(),
	map,
	stations,
	destinationLeg: planner.destinationLeg,
	liveState,
	getSelected: () => selected,
	getSheetTrain: () => sheetUI.sheetTrain,
	hasPlans: () => planner.plans.length > 0,
	age,
	updateLiveNotice,
	onTrains: (trains) => {
		learnDirections(trains);
		planner.replacePlans(trains.map(planner.planTrain).filter(Boolean));
		lastPose.clear();
		return planner.plans.length;
	},
	onClear: () => {
		planner.clear();
		lastPose.clear();
		map.triggerRepaint();
	},
	onState: appStatus
});
function refreshLive(force = false) {
	return feed.refresh(force);
}
map.on("load", () => {
	registerTransitLayers({
		map,
		shapesReady,
		buildLineFeatures,
		buildStationFeatures,
		basicRouteCache,
		rebuildLabels,
		stationNames,
		STATION_WIDTH_STOPS,
		PHONE,
		signCollisionLayout,
		live: { get track() {
			return modeCtl.settings().track;
		} }
	});
	const overlay = createTrainOverlay({
		map,
		maplibregl,
		signTextSize,
		rider,
		perspectiveRatio,
		signRows,
		drawStationSigns,
		signBounds,
		dodgeSign,
		effectiveTheme,
		REDUCED,
		TRAIN_FPS,
		TrainLayer,
		BuildingDepth,
		cityOn,
		cityXrayTargets,
		mapPalette,
		coasterGeo,
		coasterTrack,
		geom,
		edgeOffset,
		coasterBodyPx,
		trainBodyPx,
		cityViaduct,
		StaticLayer,
		createSmoothTarget,
		CORK_HEART,
		PHONE,
		trainFrameSoon,
		CityLife,
		CITY_STYLE: SEOUL_CITY_STYLE,
		cityPack,
		$,
		sunPosition,
		NightLayer,
		journeyMap,
		exitPillars,
		RIDE_ZOOM: 18,
		nearMatrix,
		COCKPIT_NEAR_M,
		AvatarRenderer,
		avatarScale,
		AVATAR_MINZOOM: 15,
		busStopClearM,
		live: {
			get roofLabels() {
				return roofLabels;
			},
			get coveredFrom() {
				return drawerCover();
			},
			get placeMarker() {
				return placeMarker;
			},
			get centerPin() {
				return centerPin;
			},
			get me() {
				return me;
			},
			get meHidden() {
				return meHidden;
			},
			get headingUp() {
				return headingUp.on;
			},
			get frameStats() {
				return frameStats;
			},
			get frameMs() {
				return frameMs();
			},
			get saver() {
				return saverOn;
			},
			get trainFrameDue() {
				return trainTimer ? trainAt : Infinity;
			},
			get LifeUnits() {
				return LifeUnits;
			},
			get night() {
				return nightNow();
			},
			get bloomTune() {
				return nightLook.bloomTune;
			},
			get NightBloom() {
				return NightBloom;
			},
			get PixelPalette() {
				return PixelPalette;
			},
			get CoasterRidePlacement() {
				return CoasterRidePlacement;
			},
			get FestoonLayer() {
				return FestoonLayer;
			},
			get RideLayer() {
				return RideLayer;
			},
			get busLayer() {
				return busLayer;
			},
			get cityBuildings() {
				return cityBuildings;
			},
			get cityLandmarks() {
				return cityLandmarks;
			},
			get settings() {
				return modeCtl.settings();
			},
			get kitReady() {
				return kitReady;
			},
			get sampleRideTracks() {
				return sampleRideTracks;
			},
			get selected() {
				return selected;
			},
			get stationAlpha() {
				return stationAlpha;
			},
			get brightStations() {
				return rideAlong.stationIds;
			},
			get drawTrains() {
				return drawTrains;
			},
			set drawTrains(v) {
				drawTrains = v;
			},
			get wallsNow() {
				return wallsNow;
			},
			set wallsNow(v) {
				wallsNow = v;
			}
		}
	});
	trainCanvas = overlay.trainCanvas;
	syncRoofLabels();
	registerLocationLayers({
		map,
		geolocate,
		dotMaxzoom: 15,
		live: {
			get myLocation() {
				return myLocation;
			},
			set myLocation(v) {
				myLocation = v;
			}
		}
	});
	const signStation = (point) => {
		if (rideAlong.active) return null;
		const id = overlay.stationSignAt(point);
		return id == null ? null : byId.get(+id) ?? null;
	};
	const tapStation = (st, lngLat) => {
		if (appBridge) {
			if (st) appBridge.stationTap(st);
		} else showStationPopup(st, lngLat);
	};
	const buildingShops = shopList = createBuildingShops({
		map,
		open: (view, closed) => {
			openSheetView((body) => {
				sheet.classList.add("shops");
				drawBuildingShops(body, view);
				return () => {
					sheet.classList.remove("shops");
					clearBuildingShops(body);
					closed();
				};
			}, "place");
		},
		sheet,
		sheetPad,
		solid: () => modeCtl.settings().map.buildings3d,
		dark: () => effectiveTheme() === "dark",
		off: () => eventsOn || funOn,
		onShown: (shown) => appBridge?.shopsShown(shown)
	});
	map.on("click", (e) => {
		showCrowdTip(null);
		if (rider.ride) return;
		if (map.queryRenderedFeatures(e.point, { layers: ["stations", "stations-casing"] }).length) return;
		const sign = signStation(e.point);
		if (sign) {
			tapStation(sign, e.lngLat);
			return;
		}
		const pl = pickTrain(e.point);
		if (pl) openTrain(pl);
		else if (openEvent(e.point)) {} else if (busLayer?.selectAt(e.point, { stops: !rideAlong.active })) {
			if (busLayer.selection?.kind === "bus") followBusStart(busLayer.selection.id);
		} else if (!centerPin && !rideAlong.active && !sheetBusy() && buildingShops.tap(e.point, e.lngLat)) {} else {
			const view = crowdLayer?.tapAt(e.point), sheetUp = sheet.classList.contains("open");
			if (!sheetBusy()) closeSheet();
			if (!sheetUp) {
				if (appBridge) appBridge.mapTap();
				else eventSheet?.fold();
			}
			if (view) showCrowdTip({
				view,
				lngLat: e.lngLat
			});
		}
	});
	map.on("click", "stations", (e) => {
		if (rider.ride) return;
		const sign = signStation(e.point);
		if (sign) {
			tapStation(sign, e.lngLat);
			return;
		}
		const pl = pickTrain(e.point);
		if (pl) {
			openTrain(pl);
			return;
		}
		if (rideAlong.active) return;
		const p = e.features[0].properties;
		tapStation(byId.get(+p.id), e.lngLat);
	});
	map.on("mouseenter", "stations", () => map.getCanvas().style.cursor = "pointer");
	map.on("mouseleave", "stations", () => map.getCanvas().style.cursor = "");
	ready = true;
	map.once("idle", () => {
		const go = () => loadModeKit().then(prebuildCity).catch(() => {});
		"requestIdleCallback" in window ? requestIdleCallback(go, { timeout: 4e3 }) : setTimeout(go, 1500);
	});
	map.on("idle", () => {
		if (kitReady) "requestIdleCallback" in window ? requestIdleCallback(prebuildCity, { timeout: 3e3 }) : setTimeout(prebuildCity, 500);
	});
	const credit = new maplibregl.AttributionControl({ compact: false });
	map.addControl(credit, "bottom-left");
	let sunTimer = 0;
	const sunSoon = () => {
		clearTimeout(sunTimer);
		sunTimer = setTimeout(() => {
			if (!map.isMoving()) updateSun();
		}, 400);
	};
	map.on("moveend", sunSoon);
	map.on("sourcedata", (e) => {
		if (e.sourceId === "bld" && e.isSourceLoaded && e.tile) sunSoon();
	});
	addBasemap();
	crowdLayer = createCrowdLayer({
		map,
		fetcher: (input, init) => fetch(typeof input === "string" ? serverUrl(input) : input, withLang(init)),
		theme: effectiveTheme(),
		enabled: crowdOn
	});
	map.getContainer().append(crowdTip);
	map.on("move", () => {
		if (crowdTipOn) showCrowdTip(crowdTipOn);
	});
	map.on("dragstart", () => showCrowdTip(null));
	mapPress = createMapPress({
		blockers: {
			busy: () => !!rider.ride || rideAlong.active || centerPin,
			hitAt: (point) => map.queryRenderedFeatures(point, { layers: ["stations", "stations-casing"] }).length > 0 || !!signStation(point) || !!pickTrain(point) || !!eventLayer?.pickAt(point) || !!funLayer?.pickAt(point) || !!busLayer?.hasAt(point)
		},
		app: appBridge,
		choose: (at) => journey.pickPoint(at.lat, at.lng)
	});
	map.on("contextmenu", (e) => {
		showCrowdTip(null);
		mapPress?.press(e.point, e.lngLat);
	});
	{
		const pinFollow = createPinFollow({
			shown: () => journey.pointShown(),
			project: (at) => map.project([at.lng, at.lat]),
			unproject: (point) => {
				const at = map.unproject(point);
				return {
					lat: at.lat,
					lng: at.lng
				};
			},
			mark: (at) => {
				placeMarker = [at.lng, at.lat];
			},
			settle: (at) => journey.movePoint(at.lat, at.lng),
			hold: (on) => journey.holdPoint(on)
		});
		let wheelAt = -Infinity;
		map.getCanvasContainer().addEventListener("wheel", () => {
			wheelAt = performance.now();
		}, {
			passive: true,
			capture: true
		});
		map.on("movestart", (e) => pinFollow.start(!!e.originalEvent || performance.now() - wheelAt < 250));
		map.on("move", () => pinFollow.move());
		map.on("moveend", () => pinFollow.end());
	}
	eventLayer = createEventLayer({
		map,
		fetcher: (input, init) => fetch(typeof input === "string" ? serverUrl(input) : input, withLang(init)),
		theme: effectiveTheme(),
		beforeId: "station-labels",
		onLoad: () => {
			if (eventLayer?.body?.events.length) learnPlaces("events", eventLayer.body.events);
			drawEvents();
		}
	});
	eventLayer.setEnabled(eventsOn);
	funLayer = createFunPlaceLayer({
		map,
		fetcher: (input, init) => fetch(typeof input === "string" ? serverUrl(input) : input, withLang(init)),
		theme: effectiveTheme(),
		beforeId: "station-labels",
		onLoad: () => {
			if (funLayer?.body?.places.length) learnPlaces("sights", funLayer.body.places);
			if (funOn) {
				drawKindBar();
				if (listTab === "sights") drawEvents();
			}
		}
	});
	funLayer.setEnabled(funOn);
	map.on("zoomend", () => {
		if (funOn) drawKindBar();
	});
	drawKindBar();
	busLayer = createBusLayer({
		map,
		phone: PHONE,
		fetcher: (input, init) => fetch(typeof input === "string" ? serverUrl(input) : input, withLang(init)),
		frameMs,
		requestRender: () => trainFrameSoon(0),
		vehiclesOff: routeBrowsing,
		getExitCoordinates: () => Object.values(exits).flat(),
		standAt: overlay.standAt,
		standKey: overlay.standKey,
		standFree: overlay.standFree,
		onSelect: (view) => {
			if (appBridge) {
				sheetUI.following = null;
				sheetUI.followBus = null;
				return appBus(view);
			}
			sheetUI.following = null;
			sheetUI.followBus = null;
			sheetUI.sheetTrain = null;
			followBtn.hidden = true;
			const token = openSheetView((body) => {
				drawBusSheet(body, view);
				return () => clearBusSheet(body);
			}, "bus");
			return (next) => {
				if (sheetUI.sheetToken !== token) return;
				const focused = sheetBody.contains(document.activeElement);
				drawBusSheet(sheetBody, next);
				if (focused) sheetBody.querySelector("h3")?.focus({ preventScroll: true });
			};
		},
		onRouteSelect: (leg, { fit } = {}) => {
			setSubwayOff(!!leg);
			if (leg) {
				ticketRouteGone?.();
				showRoute({ legs: [leg] }, true, fit ?? busLayer?.selection?.kind !== "bus");
			} else if (journeyMap.busRouteFocus) {
				journeyMap.displayedRoute = null;
				journeyMap.busRouteFocus = false;
				journeyMap.routeBounds = null;
				journeyMap.emptyRoute();
				focusRoute(false);
			}
		},
		onFollow: (id) => {
			if (id) followBusStart(id, { zoom: 17 });
			else sheetUI.followBus = null;
		},
		followedBus: () => sheetUI.followBus,
		sheetPad,
		onFollowView: (on) => {
			sheetUI.tuck(on);
			document.body.classList.toggle("bus-following", on);
		},
		onClear: () => {
			if (sheetBody.querySelector(".bus-detail")) closeSheet();
		},
		onRelease: () => appBridge?.busClosed()
	});
	window.__subwayWebGL.busLayer = busLayer;
	registerExitLayers({
		map,
		exitsReady,
		exitFeatures,
		EXIT_MINZOOM
	});
	applyTheme();
	map.getContainer().append(liveNotice);
	map.getContainer().parentElement.append(sheet, rideBar);
	if (eventSheet) {
		sheet.before(eventPanel);
		if (eventsOn) eventSheet.show("head");
	}
	if (pendingLine) filterLine(pendingLine);
	else {
		rebuildLabels();
		refreshLive(true);
	}
	const resumed = resumeRide();
	dropCreditLater({
		map,
		credit,
		cover: appBridge ? 800 : 0
	});
	appBridge?.ready({
		showRoute: (plan, pad) => {
			ticketRoute.show(plan, {
				bottom: pad.bottom ?? 110,
				right: pad.right ?? 40
			});
			appRouteLift = pad.bottom ?? 110;
			liftAppNotice();
		},
		clearRoute: () => {
			clearRoute();
			refreshLive();
			appRouteLift = 0;
			liftAppNotice();
		},
		focusStation: (id, zoom) => {
			const st = byId.get(id);
			map.flyTo({
				center: [st.lon, st.lat],
				zoom: zoom ?? Math.max(map.getZoom(), 15)
			});
		},
		setMode: (id) => {
			appMode(id);
		},
		...appActions()
	}, {
		mode: modeCtl.current,
		modes: modes.list().map((mode) => mode.id),
		colors,
		theme: theme.themeState(),
		prefs: prefsState(),
		ride: resumed && {
			to: resumed.toName,
			plan: resumed.plan
		}
	});
	if (resumed) try {
		ridingOn = true;
		rideAlong.resume(resumed);
	} catch (error) {
		console.warn("타고 가기를 이어 가지 못했어요", error);
		rideAlong.stop();
		saveRide(rideStore, null);
	} finally {
		ridingOn = false;
	}
	appDiag?.startBeat();
	if (appBridge) {
		const bridge = appBridge;
		map.on("moveend", () => bridge.viewMoved(appCamera));
		animFrame.push(appFollow);
		map.on("dragstart", appFollow);
		setInterval(() => {
			if (busLayer?.selection) busLayer.refreshDetail();
		}, 1e3);
	}
});
function appBus(view) {
	const sel = busLayer?.selection;
	if (!view || !sel) {
		appBridge.busClosed();
		return null;
	}
	appBridge.busTap(view, {
		kind: sel.kind,
		id: sel.id
	});
	return (next) => {
		const now = busLayer?.selection;
		if (next && now) appBridge.busUpdate(next, {
			kind: now.kind,
			id: now.id
		});
	};
}
var watchTimer;
var watchMiss = 0;
function watchTick() {
	const id = sheetUI.sheetTrain;
	if (!id) {
		clearInterval(watchTimer);
		return;
	}
	const plan = planner.plans.find((p) => p.id === id), now = performance.now();
	if (!plan) {
		if (!watchMiss) watchMiss = now;
		else if (now - watchMiss > 5e3) {
			clearInterval(watchTimer);
			sheetUI.sheetTrain = null;
			if (sheetUI.following === id) sheetUI.following = null;
			appFollow();
			appBridge.trainGone(id);
		}
		return;
	}
	watchMiss = 0;
	appBridge.trainUpdate({
		id,
		...trainNow(plan),
		ride: canRide() ? {
			cars: plan.cars,
			rows: rideRows(plan),
			seat: { ...rider.seat }
		} : null
	});
}
var hasTrain = (id) => planner.plans.some((p) => p.id === id);
function needBus() {
	if (!busLayer) throw Error("버스 층이 아직 없다");
	return busLayer;
}
var modeGate = createModeGate({
	request: (id) => modeCtl.request(id),
	wanted: () => modeCtl.desired
});
var appMode = (id) => modeGate.ask(id);
var appCamera = () => {
	if (rider.ride) return null;
	const center = map.getCenter();
	return {
		lat: center.lat,
		lng: center.lng,
		zoom: map.getZoom(),
		pitch: map.getPitch(),
		bearing: map.getBearing()
	};
};
var cameraHeld = () => !!rider.ride || !!sheetUI.following || !!sheetUI.followBus || rideAlong.active || !!journeyMap.displayedRoute;
function restoreView(view, mode) {
	viewRestored = true;
	const held = cameraHeld;
	const put = () => map.jumpTo({
		center: [view.lng, view.lat],
		zoom: view.zoom,
		pitch: view.pitch,
		bearing: view.bearing,
		padding: {
			top: 0,
			bottom: appPad,
			left: 0,
			right: 0
		}
	});
	const placed = !held();
	if (placed) {
		locateDotOnly();
		put();
	}
	const spot = map.getCenter(), zoom = map.getZoom(), pitch = map.getPitch(), bearing = map.getBearing();
	Promise.resolve(appMode(mode)).then((done) => {
		const now = map.getCenter();
		if (done && placed && !held() && now.lng === spot.lng && now.lat === spot.lat && map.getZoom() === zoom && map.getPitch() === pitch && map.getBearing() === bearing) {
			coasterEnter.cancel();
			put();
		}
	});
}
var embedMove = createEmbedMove({
	map,
	lngLat: (lng, lat) => new maplibregl.LngLat(lng, lat),
	held: cameraHeld,
	begin: () => {
		viewRestored = true;
		locateDotOnly();
	},
	padding: () => ({
		top: 0,
		bottom: appPad,
		left: 0,
		right: 0
	}),
	wanted: () => modeCtl.desired,
	mode: (id) => Promise.resolve(appMode(id)).then((done) => {
		coasterEnter.cancel();
		return done;
	}),
	modeId: modeGate.shown,
	still: () => REDUCED.matches
});
function appActions() {
	return {
		restoreView,
		embedMove,
		setTheme: (choice) => theme.choose(choice),
		setPadding: (bottom) => {
			appPad = bottom;
			appSheetLift = bottom;
			liftAppNotice();
			if (!rider.ride && !sheetUI.following && !sheetUI.followBus && !sheet.classList.contains("open") && !rideAlong.repad()) map.easeTo({
				padding: {
					top: 0,
					bottom,
					left: 0,
					right: 0
				},
				duration: 300
			});
		},
		setInsets: (insets) => {
			const root = document.documentElement.style;
			for (const [side, px] of Object.entries(insets)) root.setProperty(`--app-inset-${side}`, `${px}px`);
		},
		watchTrain: (id) => {
			clearInterval(watchTimer);
			sheetUI.sheetTrain = id;
			watchMiss = 0;
			watchTimer = setInterval(watchTick, 1e3);
			watchTick();
			map.triggerRepaint();
		},
		unwatchTrain: () => {
			clearInterval(watchTimer);
			sheetUI.sheetTrain = null;
			sheetUI.following = null;
			appFollow();
			map.triggerRepaint();
		},
		followTrain: (id) => {
			if (!hasTrain(id)) throw Error("지금 지도에 없는 열차");
			sheetUI.sheetTrain = id;
			follow(id);
			appFollow();
		},
		stopFollow: () => {
			sheetUI.easing = false;
			sheetUI.following = null;
			sheetUI.followBus = null;
			busLayer?.followChanged();
			appFollow();
		},
		startRide: (id, seat) => {
			if (!canRide()) throw Error("롤코 모드에서만 탈 수 있다");
			if (rider.ride) throw Error("이미 타는 중");
			if (!hasTrain(id)) throw Error("지금 지도에 없는 열차");
			rider.seat = seat;
			startRide(id);
		},
		stopRide: () => stopRide(false),
		setPref: (key, value) => {
			if (key === "prebuild" || key === "saver") {
				if (devTools) (key === "saver" ? setSaver : setPrebuild)(!!value);
			} else if (key === "events") setEvents(!!value);
			else if (key === "funPlaces") setFunPlaces(!!value);
			else if (key === "crowd") setCrowd(!!value);
			else if (key === "shadows") setShadows(!!value);
			else {
				if (modeCtl.current !== "coaster") throw Error("롤코 모드에서만 속도를 바꾼다");
				setCoaster(true, value);
			}
		},
		skyOpen: (open) => {
			if (open) theme.openSky(false);
			else theme.closeSky();
		},
		closeBus: () => needBus().clearSelection(),
		closeShops: () => {
			if (sheet.classList.contains("open")) closeSheet();
		},
		followBus: (id) => {
			followBusStart(id);
			appFollow();
		},
		busRoute: (routeId) => needBus().pressRoute(routeId),
		busRefresh: () => needBus().refreshArrivals(),
		busStopView: (what) => needBus().stopViewAction(what),
		setEventKind: (kind) => {
			if (!eventLayer) throw Error("행사 층이 아직 없다");
			eventLayer.setKind(kind);
		},
		setSightGroup: (group) => {
			if (!funLayer) throw Error("명소 층이 아직 없다");
			funLayer.setGroup(group);
		},
		setShopKind: (kind) => setShopKind(kind),
		focusPoint: (lat, lng, zoom) => {
			map.flyTo({
				center: [lng, lat],
				zoom
			});
		},
		placeMarker: (at) => {
			placeMarker = at;
			trainFrameSoon(0);
		},
		heading: (reading, at) => {
			if (measuring) headingClock.arrived(at);
			appHeading = reading;
			phoneHeading(reading);
		},
		measure: (on, native) => {
			nativeMeasure = native;
			showFps(on);
		},
		headingUp: (on) => {
			headingUp.set(on, { north: true });
			if (headingUp.on !== on) appBridge?.headingUp(headingUp.on);
		},
		centerPin: (on) => {
			centerPin = on;
			trainFrameSoon(0);
		},
		rideBegin: (to, from) => {
			const shown = journeyMap.displayedRoute;
			if (!shown || shown.busSelection) throw Error("보여 준 경로가 없다(showRoute 먼저)");
			rideAlong.startChecked(shown.plan, to, from);
		},
		rideActions: () => appRideActs,
		rideArrived: () => {
			rideAlong.arrive();
		},
		forgetHere: () => {
			forgetSavedHere();
			if (![
				"WAITING_ACTIVE",
				"ACTIVE_LOCK",
				"BACKGROUND"
			].includes(geolocate._watchState)) stopHere();
		},
		rideLogDeveloper: (on) => {
			appRideLogDeveloper(on);
			devToolsFor(on);
		},
		rideLogSent: (id, status) => {
			appRideLogAnswered?.(id, status);
		},
		view: () => {
			const center = map.getCenter();
			return {
				lat: center.lat,
				lng: center.lng,
				zoom: map.getZoom()
			};
		}
	};
}
var svg = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
var ICONS = {
	auto: svg("<path d=\"M12 3a9 9 0 0 1 0 18z\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"12\" cy=\"12\" r=\"9\"/>"),
	zoom: svg("<circle cx=\"10.5\" cy=\"10.5\" r=\"6\"/><path d=\"m15 15 5 5\"/>"),
	coaster: svg("<path d=\"M2 18c3 0 4-11 7.5-11S12 14 15 14s3.5-6 7-6\"/><path d=\"M5 21v-5M9.5 21V9M15 21v-5M20 21v-10\"/>"),
	speed: svg("<path d=\"M4 17a8 8 0 1 1 16 0\"/><path d=\"m12 17 4-5\"/>")
};
document.head.insertAdjacentHTML("beforeend", `<style>
/* map / trains / theme sit in their own MapLibre control group under +/−, same size and look */
.maplibregl-ctrl-group .map-toggle,.maplibregl-ctrl-group .train-toggle{position:static!important;min-width:0!important;width:29px!important;height:29px!important;padding:0!important;margin:0;border:0!important;border-radius:0!important;box-shadow:none!important;background:transparent!important;color:#33434a!important;display:grid!important;place-items:center}
.maplibregl-ctrl-group .map-toggle svg,.maplibregl-ctrl-group .train-toggle svg{width:17px;height:17px}
.maplibregl-ctrl-group .map-toggle+.map-toggle,.maplibregl-ctrl-group .map-toggle+.train-toggle,.maplibregl-ctrl-group .train-toggle+.map-toggle{border-top:1px solid #ddd!important}
html[data-theme=dark] .maplibregl-ctrl-group .map-toggle+.map-toggle,html[data-theme=dark] .maplibregl-ctrl-group .map-toggle+.train-toggle,html[data-theme=dark] .maplibregl-ctrl-group .train-toggle+.map-toggle{border-top-color:#2b3a40!important}
.maplibregl-ctrl-group .map-toggle[aria-pressed=false],.maplibregl-ctrl-group .train-toggle[aria-pressed=false]{color:#a3b0b4!important}
html[data-theme=dark] .maplibregl-ctrl-group .map-toggle,html[data-theme=dark] .maplibregl-ctrl-group .train-toggle{color:#dbe5e8!important}
html[data-theme=dark] .maplibregl-ctrl-group .map-toggle[aria-pressed=false],html[data-theme=dark] .maplibregl-ctrl-group .train-toggle[aria-pressed=false]{color:#61737a!important}
.webgl-zoom{display:flex;align-items:center;gap:3px;padding:4px 7px!important;font-variant-numeric:tabular-nums}
.webgl-zoom svg{width:14px;height:14px}
.legend{display:none}   /* legend removed; data sources stay in the side panel */
</style>`);
var wallsNow = () => {};
var prefs = createUserPrefs();
var shadowsOn = prefs.get("shadows") === "on";
saverOn = saverStart({
	developer: devTools,
	saved: prefs.get("saver"),
	hash: location.hash
});
var theme = createMapTheme({
	map,
	$,
	menu: settingsMenu,
	seoulSun,
	cityPalette,
	applyCityStyle: (m, o) => applyCityStyle(m, {
		...o,
		groundLight: nightNow().ground
	}),
	applyGroundTexture,
	syncCity,
	updateSun,
	focusRoute,
	journeyMap,
	rider,
	prefs,
	followSky: inIntroSite(window),
	onTheme: (state) => appBridge?.themeChanged(state),
	onSky: (sky) => appBridge?.sky(sky),
	afterApply: () => syncWatercolor(),
	live: {
		get settings() {
			return modeCtl.settings();
		},
		get busLayer() {
			return busLayer;
		},
		get eventLayer() {
			return eventLayer;
		},
		get funLayer() {
			return funLayer;
		},
		get crowdLayer() {
			return crowdLayer;
		},
		get ready() {
			return ready;
		},
		get myLocation() {
			return myLocation;
		}
	}
});
function effectiveTheme() {
	return theme.effectiveTheme();
}
function mapPalette(t) {
	return t === void 0 ? theme.mapPalette() : theme.mapPalette(t);
}
var shopList = null;
function applyTheme() {
	syncPixels();
	syncShops();
	return theme.applyTheme();
}
function syncWatercolor() {
	if (!ready) return;
	const pack = modeCtl.settings().city.pack, spec = cityOn() ? pack.watercolor : null;
	const pen = spec?.lines ? "ink" : "pen", stroke = spec ? spec.road === "pen" ? pen : "paint" : null, font = applyWatercolorLabels(map, {
		stroke,
		theme: effectiveTheme(),
		colors: Object.values(colors),
		onFont: applyTheme
	});
	setShaderLook(stroke ? strokeLook(stroke, font) : null);
	applyPenMarks(map, {
		on: stroke === "ink",
		theme: effectiveTheme(),
		here: () => myLocation
	});
	applyWatercolorGround(map, {
		on: !!pack.watercolor && cityOn(),
		theme: effectiveTheme(),
		pack
	});
}
var pixelSize = null;
var fovNow = null;
function syncPixels() {
	const M = modeCtl.settings().map, X = M.pixel, size = X.enabled ? X.size : 0;
	if (size !== pixelSize) {
		pixelSize = size;
		const d = globalThis.devicePixelRatio || 1;
		map.setPixelRatio(size ? d / Math.max(1, Math.round(size * d)) : BASE_PR);
		map.getContainer().classList.toggle("pixel-art", !!size);
	}
	const solid = M.buildings3d && !cityOn() ? "visible" : "none";
	if (map.getLayer("bm-bld3d") && map.getLayoutProperty("bm-bld3d", "visibility") !== solid) map.setLayoutProperty("bm-bld3d", "visibility", solid);
	const fov = M.fov ?? null;
	if (fov !== fovNow) {
		const was = fovNow;
		fovNow = fov;
		map.setVerticalFieldOfView(fov ?? BASE_FOV);
		if (fov != null && was == null && ready) map.easeTo({
			bearing: 45,
			pitch: 55,
			duration: 700
		});
	}
	if (!ready) return;
	if (!!size && X.palette !== "none") {
		if (!map.getLayer("retro-pixels")) map.addLayer(mapPixels);
		else map.moveLayer("retro-pixels");
	} else if (map.getLayer("retro-pixels")) map.removeLayer("retro-pixels");
}
var mapPixels = {
	id: "retro-pixels",
	type: "custom",
	renderingMode: "2d",
	fx: null,
	onAdd() {},
	onRemove(m, gl) {
		this.fx?.dispose(gl);
		this.fx = null;
	},
	render(gl) {
		const X = modeCtl.settings().map.pixel;
		if (!X.enabled || X.palette === "none" || !PixelPalette) return;
		if (!this.fx) {
			this.fx = new PixelPalette();
			this.fx.init(gl);
		}
		this.fx.render(gl, {
			palette: X.palette,
			outline: X.outline,
			soft: PHONE && !ANDROID
		});
	}
};
var sunTrainShadow = [1.1, 1.5];
var sunShadows = new SunShadowLayer();
var sunLightKey = "";
function updateSun() {
	if (!ready) return;
	const { elevation: el, azimuth: az } = sunPosition(), up = el > 1, dark = effectiveTheme() === "dark", S = modeCtl.settings();
	const K = S.sun.light === "park" && S.map.park[dark ? "dark" : "light"];
	const light = {
		anchor: "map",
		position: [
			1.4,
			up ? Math.round(az) : 0,
			up ? Math.round(Math.max(10, 90 - el)) : 20
		],
		intensity: K ? K.lightK : up ? .55 : .3,
		color: K ? K.light : dark ? "#9fb4c8" : "#ffffff"
	}, lightKey = JSON.stringify(light);
	if (lightKey !== sunLightKey) {
		sunLightKey = lightKey;
		try {
			map.setLight(light);
		} catch {}
	}
	const sh = up ? Math.min(7, 1.6 / Math.tan(el * Math.PI / 180)) : 1.2, away = (az + 180) * Math.PI / 180;
	sunTrainShadow = up ? [Math.sin(away) * sh, -Math.cos(away) * sh] : [.8, 1.1];
	if (!shadowsOn || !up || map.getZoom() < (PHONE && !cityOn() ? 16 : 15.5) || !map.getLayer("bm-bld3d") || !modeCtl.settings().map.buildings3d) {
		sunShadows.set(null, 0);
		map.triggerRepaint();
		return;
	}
	const k = 1 / Math.tan(el * Math.PI / 180), ux = Math.sin(away), uy = Math.cos(away), seen = /* @__PURE__ */ new Set(), tris = [];
	const O = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()), bb = map.getBounds(), near = nearBox$1({
		west: bb.getWest(),
		east: bb.getEast(),
		south: bb.getSouth(),
		north: bb.getNorth()
	}, 400);
	for (const f of map.querySourceFeatures("bld", { sourceLayer: "building" })) {
		const h0 = buildingHeightM(f.properties) || 10, h = squeezeHeight(S.sun.lowHouseM != null && h0 < S.city.pack.hanok.tall.towerMinH ? S.sun.lowHouseM : h0, S.city.pack?.village?.squeeze), g = f.geometry;
		if (!h || !g) continue;
		const rings = g.type === "Polygon" ? [g.coordinates[0]] : g.type === "MultiPolygon" ? g.coordinates.map((p) => p[0]) : [];
		for (const ring of rings) {
			if (!ring || ring.length < 3 || !near(ring)) continue;
			const key = ring[0][0].toFixed(6) + ring[0][1].toFixed(6) + h;
			if (seen.has(key)) continue;
			seen.add(key);
			const len = Math.min(S.city.enabled ? +(S.city.pack.lighting?.shadow?.maxLengthM ?? 80) : 250, h * Math.min(k, 3.5)), kx = Math.cos(ring[0][1] * Math.PI / 180), dx = ux * len / (111320 * kx), dy = uy * len / 111320;
			const pts = [];
			for (const [x, y] of ring) {
				pts.push([x, y]);
				pts.push([x + dx, y + dy]);
			}
			const hp = hull(pts).map((q) => {
				const m = maplibregl.MercatorCoordinate.fromLngLat(q);
				return [m.x - O.x, m.y - O.y];
			});
			for (let i = 1; i < hp.length - 1; i++) tris.push(...hp[0], ...hp[i], ...hp[i + 1]);
		}
	}
	const fade = Math.max(0, Math.min(1, (el - 2) / 13));
	const phone = matchMedia("(max-width:720px),(pointer:coarse)").matches ? .35 : 1;
	const cityA = cityOn() ? +(cityPack().modes?.[S.city.tone]?.shadowOpacity?.[dark ? "dark" : "light"] ?? .14) : null;
	const penned = cityA != null && !!cityPack().watercolor?.lines;
	sunShadows.soft = cityA != null && cityPack().watercolor ? penned ? 2 : 5 : 1;
	sunShadows.hatch = penned ? .4 * fade * (dark ? .7 : 1) : 0;
	sunShadows.color = cityA != null ? hexRGB3(cityPack().lighting?.shadow?.color || "#394D4B") : null;
	sunShadows.set({
		data: new Float32Array(tris),
		ox: O.x,
		oy: O.y
	}, (cityA != null ? cityA * fade * phone : Math.min(S.map.paletteKind === "park-city" ? mapPalette().shadow : .34, .14 + el / 150) * fade * (dark ? .55 : 1) * phone) * .45);
	map.triggerRepaint();
}
applyTheme();
function addBasemap() {
	addBasemap$1({
		map,
		maplibre: maplibregl,
		buildingKind: modeCtl.settings().map.buildings,
		sunShadows,
		PHONE,
		CITY_STYLE: SEOUL_CITY_STYLE,
		addCityLayers,
		applyTheme
	});
}
var coasterEnter = createCoasterEnter({
	map,
	urls: [...["./coaster_buildings.bin", "./coaster_towers.json"].map((url) => serverUrl(url)), "./coaster_over.json"],
	loaded: () => !!coasterGeo.bld,
	trackReady: () => !coasterTrack.stale && (coasterRaised() ? [...coasterTrack.cache?.values() ?? []].some((piece) => piece.b) : !coasterTrack.prep && !!coasterTrack.list),
	blocked: () => !!rider.ride
});
function prepareMode(id) {
	if (id === "basic" || id === "flat") return true;
	if (id === "coaster") {
		const load = coasterGeo.bld && kitReady ? true : Promise.all([coasterEnter.ready(loadCoasterBuildings), loadModeKit()]);
		return modeCtl.current === "coaster" ? load : coasterEnter.shown(load);
	}
	return kitReady ? true : loadModeKit();
}
var modeBusy = (() => {
	let el = null, bar = null, text = null, timer = 0, t0 = 0, want = null, phase = "";
	const label = (id) => modes.list().find((d) => d.id === id)?.label ?? id;
	const ro = (w) => {
		const c = w.charCodeAt(w.length - 1) - 44032;
		return c >= 0 && c < 11172 && c % 28 && c % 28 !== 8 ? "으로" : "로";
	};
	function show(sub, frac) {
		if (!el) {
			el = document.createElement("div");
			el.className = "mode-busy";
			el.setAttribute("role", "status");
			el.innerHTML = "<b></b><span></span><i><em></em></i>";
			document.body.append(el);
			text = el.querySelector("span");
			bar = el.querySelector("em");
		}
		el.querySelector("b").textContent = tr("{mode}{_ro} 바꾸는 중", {
			mode: label(want),
			_ro: ro(label(want))
		});
		text.textContent = sub;
		el.classList.toggle("mode-busy--wait", frac == null);
		bar.style.width = frac == null ? "" : `${Math.round(Math.max(.06, frac) * 100)}%`;
		el.hidden = false;
	}
	function end() {
		clearInterval(timer);
		timer = 0;
		phase = "";
		if (el) el.hidden = true;
	}
	function tick() {
		if (phase === "prepare") {
			if (modeCtl.desired !== want) end();
			return;
		}
		const B = cityBuildings;
		if (!cityOn() || !B?.shown() || performance.now() - t0 > 2e4) return end();
		const { ready, total } = B.progress();
		if (total && ready >= total) return end();
		show(total ? tr("건물 짓는 중 {ready}/{total}", {
			ready,
			total
		}) : tr("건물 짓는 중"), total ? ready / total : null);
	}
	return {
		request(id, now) {
			want = id;
			if (id === now) {
				end();
				return;
			}
			phase = "prepare";
			t0 = performance.now();
			show(id === "coaster" && !coasterGeo.bld ? tr("롤코 자료 받는 중") : tr("모드 자료 받는 중"), null);
			clearInterval(timer);
			timer = setInterval(tick, 200);
		},
		committed(id) {
			if (id !== want) return;
			phase = "build";
			t0 = performance.now();
			if (!timer) timer = setInterval(tick, 200);
			tick();
		},
		end
	};
})();
function showModeButtons(want) {
	settingsMenu.press("toggleSimcity", want === "simcity");
	settingsMenu.press("toggleJoseon", want === "joseon");
	settingsMenu.press("toggleRetro", want === "retro");
	settingsMenu.press("toggleWatercolor", want === "watercolor");
	settingsMenu.press("toggleColorpen", want === "colorpen");
	settingsMenu.press("toggleSketch", want === "sketch");
	settingsMenu.press("toggleFlat", want === "flat");
	showNation(want);
	settingsMenu.press("toggleCoaster", want === "coaster");
	showRace(want);
}
var lastRace = "terran";
function showRace(want) {
	const on = STARCRAFT.includes(want);
	if (on) lastRace = want;
	settingsMenu.press("toggleStarcraft", on);
	settingsMenu.hide("starcraftRace", !on);
	settingsMenu.race(want);
}
var flatView = false;
function syncView(id) {
	const flat = modes.settings(id).map.view === "flat";
	if (flat === flatView) return;
	flatView = flat;
	if (flat) {
		map.stop();
		map.once("moveend", () => {
			if (flatView) map.setMaxPitch(0);
		});
		map.easeTo({
			pitch: 0,
			bearing: 0,
			duration: REDUCED.matches ? 0 : 600
		});
	} else {
		map.setMaxPitch(BASE_MAX_PITCH);
		if (map.getPitch() < 1) map.easeTo({
			pitch: 45,
			duration: REDUCED.matches ? 0 : 600
		});
	}
}
function commitMode(prev, next, { speed } = {}) {
	syncView(next);
	if (next === "coaster") {
		applyCoaster(true, speed ?? (prev === "coaster" ? modeCtl.speed : 1));
		return;
	}
	if (prev === "coaster") applyCoaster(false);
	if (next === "basic" || next === "flat") {
		if (CITY_FAMILY.includes(prev)) applySimcity(false);
		if (modeCtl.current !== next) {
			modeCtl.enter(next);
			applyTheme();
			updateSun();
			map.triggerRepaint();
		}
		return;
	}
	applySimcity(true, next);
}
function speedNote() {
	return modeCtl.speed > 1 ? tr("실제보다 앞서 달려요") : tr("실시간");
}
function applyCoaster(on, speed) {
	if (!on) {
		stopRide(false);
		coasterEnter.cancel();
	}
	const kept = on === (modeCtl.current === "coaster") ? void 0 : planner.keep();
	if (on && modeCtl.current !== "basic" && modeCtl.current !== "coaster") {
		modeCtl.enter("basic");
		settingsMenu.press("toggleSimcity", false);
		settingsMenu.press("toggleJoseon", false);
		showRace("coaster");
	}
	const was = modeCtl.current === "coaster";
	modeCtl.enter(on ? "coaster" : "basic");
	modeCtl.setSpeed(on ? speed : 1);
	settingsMenu.press("toggleCoaster", on);
	settingsMenu.hide("coasterSpeed", !on);
	settingsMenu.speed(modeCtl.speed, speedNote());
	appBridge?.prefsChanged(prefsState());
	if (was !== on) {
		stopMerc.clear();
		cityViaduct.setGaps(on ? coasterGaps : null);
		setRouteOpacity();
		map.getSource("routes")?.setData({
			type: "FeatureCollection",
			features: buildLineFeatures()
		});
		if (map.getSource("stations")) {
			map.getSource("stations").setData({
				type: "FeatureCollection",
				features: buildStationFeatures()
			});
			rebuildLabels();
		}
		planner.rebuild(kept);
		lastPose.clear();
		if (journeyMap.displayedRoute) showRoute(journeyMap.displayedRoute.plan, journeyMap.displayedRoute.busSelection, false);
		applyTheme();
		updateSun();
		wallsNow();
		if (on) coasterEnter.tilt();
	}
	map.triggerRepaint();
}
function applySimcity(on, id = "simcity") {
	const was = modeCtl.settings(), next = on ? id : "basic", same = modeCtl.current === next, kept = same ? void 0 : planner.keep();
	modeCtl.enter(next);
	const now = modeCtl.settings();
	if (now.track === was.track) {
		if (now.trains.predictStops !== was.trains.predictStops) {
			planner.rebuild(kept);
			lastPose.clear();
		}
		if (!same) {
			applyTheme();
			updateSun();
			map.triggerRepaint();
		}
		return;
	}
	setRouteOpacity();
	planner.rebuild(kept);
	lastPose.clear();
	map.getSource("routes")?.setData({
		type: "FeatureCollection",
		features: buildLineFeatures()
	});
	if (map.getSource("stations")) {
		map.getSource("stations").setData({
			type: "FeatureCollection",
			features: buildStationFeatures()
		});
		rebuildLabels();
	}
	applyTheme();
	updateSun();
	wallsNow();
	map.triggerRepaint();
}
function syncZoomOut() {
	const want = map.getZoom() < cityViaduct.deckFrom();
	if (want === zoomedOut) return;
	const was = modeCtl.settings().track;
	zoomedOut = want;
	if (modeCtl.settings().track === was) return;
	setRouteOpacity();
	planner.rebuild();
	lastPose.clear();
	map.getSource("routes")?.setData({
		type: "FeatureCollection",
		features: buildLineFeatures()
	});
	if (map.getSource("stations")) {
		map.getSource("stations").setData({
			type: "FeatureCollection",
			features: buildStationFeatures()
		});
		rebuildLabels();
	}
	map.triggerRepaint();
}
function offFamily(ids) {
	if (ids.includes(modeCtl.current)) return modeCtl.request("basic");
	if (ids.includes(modeCtl.desired)) modeCtl.cancel();
}
function setCoaster(on, speed) {
	return on ? modeCtl.request("coaster", { speed }) : offFamily(["coaster"]);
}
function setSimcity(on, asJoseon = false) {
	return on ? modeCtl.request(asJoseon ? "joseon" : "simcity") : offFamily(["simcity", "joseon"]);
}
function setStarcraft(on, race) {
	return on ? modeCtl.request(race ?? lastRace) : offFamily(STARCRAFT);
}
function setRetro(on) {
	return on ? modeCtl.request("retro") : offFamily(["retro"]);
}
function setSketch(on) {
	return on ? modeCtl.request("sketch") : offFamily(["sketch"]);
}
function setWatercolor(on) {
	return on ? modeCtl.request("watercolor") : offFamily(["watercolor"]);
}
function setColorpen(on) {
	return on ? modeCtl.request("colorpen") : offFamily(["colorpen"]);
}
function setFlat(on) {
	return on ? modeCtl.request("flat") : offFamily(["flat"]);
}
var lastNation = NATIONS[0];
function showNation(want) {
	const on = NATIONS.includes(want);
	if (on) lastNation = want;
	settingsMenu.press("toggleNation", on);
	settingsMenu.hide("nationRow", !on);
	settingsMenu.nation(want);
}
function setNation(on, id) {
	return on ? modeCtl.request(id ?? lastNation) : offFamily(NATIONS);
}
settingsMenu.on({
	switches: {
		toggleSimcity: () => setSimcity(modeCtl.desired !== "simcity"),
		toggleJoseon: () => setSimcity(modeCtl.desired !== "joseon", true),
		toggleStarcraft: () => setStarcraft(!STARCRAFT.includes(modeCtl.desired)),
		toggleRetro: () => setRetro(modeCtl.desired !== "retro"),
		toggleWatercolor: () => setWatercolor(modeCtl.desired !== "watercolor"),
		toggleColorpen: () => setColorpen(modeCtl.desired !== "colorpen"),
		toggleSketch: () => setSketch(modeCtl.desired !== "sketch"),
		toggleFlat: () => setFlat(modeCtl.desired !== "flat"),
		toggleNation: () => setNation(!NATIONS.includes(modeCtl.desired)),
		toggleCoaster: () => setCoaster(modeCtl.desired !== "coaster")
	},
	nation: (id) => setNation(true, id),
	race: (race) => setStarcraft(true, race),
	speed: (speed) => setCoaster(true, speed)
});
var setJoseon = (on) => setSimcity(on, true);
function setPrebuild(on) {
	prebuildOn = on;
	prefs.set("prebuild", on ? "on" : "off");
	settingsMenu.press("togglePrebuild", on);
	if (on) prebuildCity();
	appBridge?.prefsChanged(prefsState());
}
function setSaver(on) {
	saverOn = on;
	prefs.set("saver", on ? "on" : "off");
	settingsMenu.press("toggleSaver", on);
	if (!on) namesRest(false);
	trainFrameSoon(0);
	appBridge?.prefsChanged(prefsState());
}
var eventsOn = false;
var crowdOn = prefs.get("crowd") !== "off";
function setEvents(on) {
	eventsOn = on;
	eventsFailed = false;
	if (on) {
		pickShopKind(null);
		closeShops();
	} else {
		eventLayer?.setKind("all");
		funLayer?.setGroup("all");
		listTab = "events";
	}
	funOn = on;
	funLayer?.setEnabled(on);
	if (!on) closeFunPlace();
	eventLayer?.setEnabled(on);
	if (eventSheet) {
		if (on) {
			if (!sheetBody.querySelector(".journey")) closeSheet();
			eventSheet.show("head");
		} else eventSheet.hide();
	}
	drawKindBar();
	drawEvents();
	appBridge?.prefsChanged(prefsState());
}
var funOn = false;
function dropFunPlaces() {
	if (!funOn) return;
	funOn = false;
	funLayer?.setEnabled(false);
	closeFunPlace();
}
function setFunPlaces(on) {
	if (!on) dropFunPlaces();
	else {
		pickShopKind(null);
		closeShops();
		if (eventsOn) setEvents(false);
		funOn = true;
		funLayer?.setEnabled(true);
	}
	drawKindBar();
	appBridge?.prefsChanged(prefsState());
}
var shopKind = null;
function pickShopKind(kind) {
	if (kind === shopKind) return;
	shopKind = kind;
	shopList?.setKind(kind);
	closeShops();
}
function syncShops() {
	const quiet = !modeCtl.settings().map.shops;
	if (quiet) closeShops();
	shopList?.setQuiet(quiet);
}
function closeShops() {
	if (sheet.classList.contains("shops")) closeSheet();
}
function setShopKind(kind) {
	pickShopKind(kind);
	if (kind && eventsOn) setEvents(false);
	else if (kind && funOn) setFunPlaces(false);
	else drawKindBar();
}
var kindBarBox = document.createElement("div");
kindBarBox.className = "event-kind-float";
function drawKindBar() {
	if (appBridge) return;
	if (!kindBarBox.isConnected) document.getElementById("map")?.append(kindBarBox);
	K(k(KindBar, {
		events: eventsOn,
		far: funOn && map.getZoom() < 15,
		failed: funOn && !!funLayer?.failed,
		onRetry: () => {
			funLayer?.load();
			drawKindBar();
		},
		onNear: () => map.easeTo({ zoom: 15.3 }),
		kind: shopKind,
		onEvents: () => setEvents(!eventsOn),
		onKind: (kind) => setShopKind(kind === shopKind ? null : kind)
	}), kindBarBox);
}
function setCrowd(on) {
	crowdOn = on;
	prefs.set("crowd", on ? "on" : "off");
	settingsMenu.press("toggleCrowd", on);
	if (!on) showCrowdTip(null);
	crowdLayer?.setEnabled(on);
	appBridge?.prefsChanged(prefsState());
}
function setShadows(on) {
	shadowsOn = on;
	prefs.set("shadows", on ? "on" : "off");
	settingsMenu.press("toggleShadows", on);
	updateSun();
	appBridge?.prefsChanged(prefsState());
}
var listTab = "events";
var eventsFailed = false;
var eventSheet = null;
var eventPanel = document.createElement("section");
eventPanel.className = "sheet event-sheet";
eventPanel.hidden = true;
eventPanel.setAttribute("aria-label", tr("문화 · 명소"));
function drawEvents() {
	if (appMapMode()) return;
	const layer = eventLayer, body = layer?.body ?? null, kind = layer?.kind ?? "all", at = map.getCenter();
	const from = myLocation ? {
		lng: myLocation[0],
		lat: myLocation[1]
	} : at;
	let state = { kind: eventsFailed ? "failed" : "loading" };
	const group = funLayer?.group ?? "all";
	if (listTab === "sights") {
		const places = funLayer?.body;
		state = places?.places.length ? {
			kind: "rows",
			rows: funPlaceRows(places, from, group).map((row) => ({
				i: row.i,
				...funPlaceRowView(row)
			})),
			filtered: group !== "all"
		} : { kind: funLayer?.failed ? "failed" : "loading" };
	} else if (body) state = {
		kind: "rows",
		rows: eventRows(body, from, kind).map((row) => ({
			i: row.i,
			place: eventRowView(row)
		})),
		filtered: kind !== "all"
	};
	drawEventList(eventPanel, {
		tab: listTab,
		onTab: setListTab,
		state,
		kind,
		onKind: setEventKind,
		group,
		onGroup: setSightGroup,
		onPick: listTab === "sights" ? openListedPlace : openListedEvent
	});
	eventSheet?.fit();
	if (!body && eventsOn && layer && !eventsFailed) layer.load().then(() => {
		if (!layer.body) {
			eventsFailed = true;
			drawEvents();
		}
	});
}
drawEvents();
eventSheet = appMapMode() ? null : createEventSheet(eventPanel);
function setEventKind(kind) {
	eventLayer?.setKind(kind);
	eventsFailed = false;
	drawEvents();
	eventPanel.querySelector(".event-rows")?.scrollTo(0, 0);
}
function setSightGroup(group) {
	funLayer?.setGroup(group);
	drawEvents();
	eventPanel.querySelector(".event-rows")?.scrollTo(0, 0);
}
function setListTab(tab) {
	listTab = tab;
	eventsFailed = false;
	if (tab === "sights" && funLayer?.failed) funLayer.load();
	drawEvents();
	eventPanel.querySelector(".event-rows")?.scrollTo(0, 0);
	if (eventSheet?.place === "head") eventSheet.show(0);
}
function routeToEvent(event) {
	journey.openWith("to", {
		name: event.name.trim(),
		lat: event.lat,
		lng: event.lng
	});
}
function openListedEvent(i) {
	const event = eventLayer?.body?.events[i];
	if (!event) return;
	eventLayer?.choose(event);
	flyToListed(event);
	showEventModal(event);
}
function openListedPlace(i) {
	const place = funLayer?.body?.places[i];
	if (!place) return;
	flyToListed(place);
	showFunPlace(place, []);
}
function flyToListed(spot) {
	const pad = map.getPadding(), tall = map.getContainer().clientHeight, middle = (tall + (pad.top ?? 0) - (pad.bottom ?? 0)) / 2;
	map.flyTo({
		center: [spot.lng, spot.lat],
		zoom: Math.max(map.getZoom(), 15.3),
		offset: [0, tall * .27 - middle]
	});
}
function openSearchedEvent(hit) {
	const event = hit.event && eventLayer?.body?.events[hit.event.i];
	if (event && wordsOf(event).name === hit.name) showEventModal(event);
}
function openEvent(point) {
	const event = eventLayer?.pickAt(point) ?? null;
	eventLayer?.choose(event);
	if (!event) return openFunPlace(point);
	if (appBridge) {
		appBridge.eventTap(eventTapInfo(event));
		return true;
	}
	showEventModal(event);
	return true;
}
var eventModalBox = document.createElement("div");
document.body.append(eventModalBox);
function closeEventModal() {
	clearEventModal(eventModalBox);
}
function showEventModal(event) {
	if (appBridge) return;
	clearEventModal(eventModalBox);
	drawEventModal(eventModalBox, {
		view: eventModalView(event),
		onRoute: () => {
			closeEventModal();
			routeToEvent(event);
		},
		onClose: closeEventModal
	});
}
var funShown = null;
function openFunPlace(point) {
	const [place, ...others] = funLayer?.pickAt(point) ?? [];
	if (!place) return false;
	if (appBridge) appBridge.funPlaceTap(funPlaceTapInfo(place), others.map(funPlaceTapInfo));
	else showFunPlace(place, others);
	return true;
}
function closeFunPlace() {
	funShown = null;
	clearFunPlaceModal(eventModalBox);
}
function showFunPlace(place, others) {
	clearFunPlaceModal(eventModalBox);
	funShown = place;
	const draw = (detail) => drawFunPlaceModal(eventModalBox, {
		view: funPlaceView(place, detail, funLayer?.attribution ?? []),
		others: others.map((other) => ({
			id: other.id,
			kind: other.kind,
			name: funPlaceView(other, null, []).name
		})),
		onOther: (id) => {
			const next = others.find((other) => other.id === id);
			if (next) showFunPlace(next, [place, ...others.filter((other) => other !== next)]);
		},
		onRoute: () => {
			closeFunPlace();
			routeToEvent({
				name: funPlaceRouteName(place),
				lat: place.lat,
				lng: place.lng
			});
		},
		onClose: closeFunPlace
	});
	draw(null);
	funLayer?.detail(place.id).then((detail) => {
		if (funShown === place) draw(detail);
	});
}
function prefsState() {
	return {
		devTools,
		prebuild: prebuildWant(),
		saver: saverOn,
		speed: modeCtl.speed,
		speedNote: speedNote(),
		events: eventsOn,
		funPlaces: funOn,
		crowd: crowdOn,
		shadows: shadowsOn
	};
}
settingsMenu.press("togglePrebuild", prebuildWant());
settingsMenu.press("toggleSaver", saverOn);
settingsMenu.press("toggleCrowd", crowdOn);
settingsMenu.press("toggleShadows", shadowsOn);
function withdrawLocation() {
	locationConsent.withdraw();
	stopHere();
	forgetSavedHere();
}
if (!appMapMode()) {
	settingsMenu.press("toggleLocation", locationConsent.agreed());
	locationConsent.subscribe((on) => settingsMenu.press("toggleLocation", on));
	settingsMenu.on({ switches: { toggleLocation: () => {
		if (locationConsent.agreed()) withdrawLocation();
		else locationConsent.ensure().then(() => document.getElementById("toggleLocation")?.focus({ preventScroll: true }));
	} } });
}
function stopHere() {
	const control = geolocate;
	if (control._watchState !== "OFF") {
		control._clearWatch();
		control._watchState = "OFF";
		geolocateButton?.classList.remove("maplibregl-ctrl-geolocate-active", "maplibregl-ctrl-geolocate-active-error", "maplibregl-ctrl-geolocate-background", "maplibregl-ctrl-geolocate-background-error", "maplibregl-ctrl-geolocate-waiting");
	}
	myLocation = null;
	lastFix = null;
	compass?.sync();
	phoneHeading(null);
	me.clear();
	trainFrameSoon(0);
	map.getSource("me")?.setData({
		type: "FeatureCollection",
		features: []
	});
}
function forgetSavedHere() {
	journey.forgetHere();
	forgetRideHere(rideStore);
	forgetDraftHere();
	forgetRideLog();
}
var DEV_MODE_STORE = "syung.dev-mode";
var devModeStored = () => {
	try {
		return localStorage.getItem(DEV_MODE_STORE) === "on";
	} catch {
		return false;
	}
};
var reopenFakeGps = (on) => {
	const url = new URL(location.href);
	if (on) url.searchParams.set("fakegps", "1");
	else url.searchParams.delete("fakegps");
	location.assign(url.href);
};
var devModeAllowed = (developer) => {
	devToolsFor(developer);
	if (developer && devModeStored() && !fakeGpsPage) reopenFakeGps(true);
};
settingsMenu.press("toggleDevMode", fakeGpsPage);
settingsMenu.on({ switches: { toggleDevMode: () => {
	try {
		localStorage.setItem(DEV_MODE_STORE, fakeGpsPage ? "off" : "on");
	} catch {}
	reopenFakeGps(!fakeGpsPage);
} } });
function devToolsFor(on) {
	if (on === devTools) return;
	devTools = on;
	prebuildOn = null;
	saverOn = saverStart({
		developer: on,
		saved: prefs.get("saver"),
		hash: location.hash
	});
	settingsMenu.press("togglePrebuild", prebuildWant());
	settingsMenu.press("toggleSaver", saverOn);
	if (!saverOn) namesRest(false);
	trainFrameSoon(0);
	prebuildCity();
	if (!appMapMode()) {
		showFps(location.hash.includes("fps") || on && prefs.get("fps") === "on");
		settingsMenu.press("toggleFps", measuring);
	}
	settingsMenu.developer(on);
	modeGate.developer(on);
	if (!on) leavePage("menuDevTools");
	appBridge?.prefsChanged(prefsState());
}
function setFps(on) {
	prefs.set("fps", on ? "on" : "off");
	showFps(on);
	settingsMenu.press("toggleFps", on);
}
settingsMenu.on({ switches: {
	toggleFps: () => setFps(!measuring),
	togglePrebuild: () => setPrebuild(!prebuildWant()),
	toggleSaver: () => setSaver(!saverOn),
	toggleCrowd: () => setCrowd(!crowdOn),
	toggleShadows: () => setShadows(!shadowsOn)
} });
settingsMenu.language(prefs.get("lang") ?? "auto");
settingsMenu.on({ language: (choice) => {
	if (choice === (prefs.get("lang") ?? "auto")) return;
	prefs.set("lang", choice);
	const url = new URL(location.href);
	url.searchParams.delete("lang");
	location.assign(url.href);
} });
var leavePage = (_id) => {};
{
	map.on("zoom", syncZoomOut);
	syncZoomOut();
	map.on("zoom", appStatus);
	appStatus();
	const btn = $("settingsButton"), panel = $("settingsPanel");
	settingsMenu.icons(ICONS.coaster, ICONS.speed);
	const isOpen = () => !panel.hidden && panel.classList.contains("open");
	const root = $("menuRoot"), back = $("menuBack"), title = $("settingsTitle"), pages = [...panel.querySelectorAll(".menu-page")];
	let pageFrom = null;
	const slide = (el, cls) => {
		el.classList.remove("menu-in", "menu-out");
		if (!slideMs) return;
		el.offsetWidth;
		el.classList.add(cls);
	};
	const showPage = (id, animate = true) => {
		const page = id ? $(id) : null;
		for (const p of pages) p.hidden = p !== page;
		root.hidden = !!page;
		back.hidden = !page;
		title.textContent = page ? page.getAttribute("aria-label") || page.querySelector("h3")?.textContent || "" : tr("메뉴");
		if (!animate) return;
		if (page) {
			slide(page, "menu-in");
			back.focus({ preventScroll: true });
		} else {
			slide(root, "menu-out");
			pageFrom?.focus({ preventScroll: true });
		}
		panel.querySelector(".menu-body").scrollTop = 0;
	};
	for (const item of root.querySelectorAll("[data-menu-page]")) item.onclick = () => {
		pageFrom = item;
		showPage(item.dataset.menuPage);
		if (item.dataset.menuPage === "menuModes") coasterEnter.warm();
	};
	back.onclick = () => showPage(null);
	leavePage = (id) => {
		if ($(id).hidden) return;
		showPage(null, false);
		if (isOpen()) $("settingsClose").focus({ preventScroll: true });
	};
	const slideMs = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 260;
	let closeTimer = 0;
	const setOpen = (o) => {
		clearTimeout(closeTimer);
		btn.setAttribute("aria-expanded", String(o));
		if (o) {
			showPage(null, false);
			panel.classList.remove("open");
			panel.hidden = false;
			measureCover();
			panel.classList.add("open");
			theme.openSky();
			$("settingsClose").focus({ preventScroll: true });
			return;
		}
		theme.closeSky();
		trainFrameSoon(0);
		panel.classList.remove("open");
		closeTimer = setTimeout(() => {
			if (!panel.classList.contains("open")) panel.hidden = true;
		}, slideMs);
	};
	const close = () => {
		if (!isOpen()) return;
		setOpen(false);
		btn.focus({ preventScroll: true });
	};
	let coverLeft = null;
	const sheetPhone = matchMedia("(max-width:780px)");
	const measureCover = () => {
		const next = panel.hidden || panel.classList.contains("with-map") && sheetPhone.matches ? null : map.getContainer().clientWidth - panel.offsetWidth;
		if (next !== coverLeft) {
			coverLeft = next;
			trainFrameSoon(0);
		}
	};
	drawerCover = () => isOpen() ? coverLeft : null;
	new MutationObserver(measureCover).observe(panel, {
		attributes: true,
		attributeFilter: ["class", "hidden"]
	});
	addEventListener("resize", () => {
		if (isOpen()) measureCover();
	});
	btn.onclick = (e) => {
		e.stopPropagation();
		setOpen(!isOpen());
	};
	$("settingsClose").onclick = close;
	const MODE_SWITCHES = [
		"toggleSimcity",
		"toggleJoseon",
		"toggleStarcraft",
		"toggleRetro",
		"toggleWatercolor",
		"toggleColorpen",
		"toggleSketch",
		"toggleFlat",
		"toggleNation",
		"toggleCoaster"
	], OPENS_ROW = ["toggleStarcraft", "toggleNation"];
	$("menuModes").addEventListener("click", (e) => {
		const pick = e.target.closest("button");
		if (!pick || pick.disabled) return;
		const turningOn = pick.getAttribute("aria-pressed") !== "true";
		if (MODE_SWITCHES.includes(pick.id) ? !(turningOn && OPENS_ROW.includes(pick.id)) : pick.dataset.race != null || pick.dataset.nation != null) close();
	}, true);
	let pressKeeps = false;
	document.addEventListener("pointerdown", (e) => {
		const at = e.target;
		pressKeeps = panel.classList.contains("with-map") && !!at && (panel.contains(at) || map.getCanvasContainer().contains(at) || !!at.closest?.(".maplibregl-ctrl,.sheet"));
	}, true);
	document.addEventListener("pointerup", () => setTimeout(() => {
		pressKeeps = false;
	}), true);
	document.addEventListener("click", (e) => {
		if (pressKeeps) {
			pressKeeps = false;
			return;
		}
		const path = e.composedPath();
		if (isOpen() && !path.includes(panel) && !path.includes($("locConsentSheet"))) setOpen(false);
	});
	document.addEventListener("keydown", (e) => {
		if (!isOpen()) return;
		if (e.key === "Escape") {
			close();
			return;
		}
		if (e.key !== "Tab") return;
		const items = [...panel.querySelectorAll("button:not([disabled]),a[href],input")].filter((el) => el.offsetParent);
		if (!items.length) return;
		const first = items[0], last = items[items.length - 1];
		if (e.shiftKey && document.activeElement === first) {
			e.preventDefault();
			last.focus();
		} else if (!e.shiftKey && document.activeElement === last) {
			e.preventDefault();
			first.focus();
		}
	});
}
if (!appBridge) {
	const mapLoaded = new Promise((done) => map.once("load", () => done()));
	let desk = null;
	const go = () => desk ??= __vitePreload(() => import("./user/account.mjs").then((m) => m.initAccount({
		colors,
		routeMap: ticketRoute,
		myLocation: () => myLocation,
		journeyReturn: (search) => journey.ticketReturn(search),
		mapLoaded,
		ensureLocation: () => locationConsent.ensure(),
		memberKnown: (id) => journey.placeMember(id),
		savedTickets: (picks) => journey.savedTickets(picks),
		quietLocation,
		stations,
		signedOut: () => {
			rideShare?.ended(false);
			rideAlong.stop();
			saveRide(rideStore, null);
			journey.reset();
		},
		devRides: (on) => {
			devModeAllowed(on);
			showDevZoom(on);
			rideDeveloper = on;
			rideDeveloperKnown = true;
			devRideLog?.setDeveloper(on);
			rideAlong.logReady();
		}
	})), [], import.meta.url).catch(() => void 0);
	ticketDesk = go;
	accountDesk = go;
	let rideLogAsked = false;
	const startRideLog = () => {
		if (rideLogAsked) return;
		rideLogAsked = true;
		__vitePreload(() => import("./user/dev_ride_log.mjs").then((m) => {
			const log = m.browserRideLog(() => {
				if (devRideLog === log) devRideLog = null;
			}, void 0, fakeGpsSending);
			if (rideDeveloperKnown) log.setDeveloper(rideDeveloper);
			devRideLog = log;
			rideAlong.logReady();
		}), [], import.meta.url).catch(() => {
			rideLogAsked = false;
		});
	};
	const goAll = () => {
		startRideLog();
		return go();
	};
	if (location.hash.includes("login=")) goAll();
	else {
		map.once("idle", () => "requestIdleCallback" in window ? requestIdleCallback(goAll, { timeout: 4e3 }) : setTimeout(goAll, 1500));
		for (const type of ["pointerdown", "click"]) document.getElementById("settingsButton")?.addEventListener(type, goAll, { once: true });
	}
}
map.on("move", scheduleLabels);
map.on("resize", scheduleLabels);
feed.start();
window.__subwayWebGL = {
	map,
	me,
	get roofLabels() {
		return roofLabels;
	},
	setNightLook,
	get nightLook() {
		return { ...nightLook };
	},
	get nightDebug() {
		return {
			night: nightNow(),
			mapLayer: !!map.getLayer("city-night-bloom"),
			mapFx: !!mapBloom.fx,
			mapErr: mapBloom.fx ? map.painter.context.gl.getError() : null,
			order: map.getStyle().layers.map((l) => l.id).slice(-12)
		};
	},
	modeSettings: (name) => modes.settings(name),
	explainMode: (name) => modes.explain(name),
	get cityBuildings() {
		return cityBuildings;
	},
	loadModeKit,
	cityViaduct,
	setSimcity,
	setJoseon,
	setStarcraft,
	setCoaster,
	setRetro,
	get retro() {
		return modeCtl.current === "retro";
	},
	setSketch,
	get sketch() {
		return modeCtl.current === "sketch";
	},
	setWatercolor,
	get watercolor() {
		return modeCtl.current === "watercolor";
	},
	setColorpen,
	get colorpen() {
		return modeCtl.current === "colorpen";
	},
	setFlat,
	get flat() {
		return modeCtl.current === "flat";
	},
	setNation,
	get nation() {
		return NATIONS.includes(modeCtl.current) ? modeCtl.current : null;
	},
	get simcity() {
		return modeOn.simcity;
	},
	get joseon() {
		return modeOn.joseon;
	},
	get starcraft() {
		return modeOn.starcraft ? modeCtl.current : null;
	},
	get coaster() {
		return modeOn.coaster;
	},
	refreshLive,
	updateSun,
	applyTheme,
	sunPosition,
	trackPoint,
	edgeCoords,
	coasterRises,
	coasterProfile,
	inversion,
	loopD,
	get paths() {
		return paths;
	},
	get byId() {
		return byId;
	},
	get plans() {
		return planner.plans;
	},
	get renderer() {
		return map.getCanvas().getContext("webgl2") ? "webgl2" : "none";
	},
	showTrainPopup,
	startRide,
	stopRide,
	get ride() {
		return rider.ride;
	},
	get c88() {
		return CoasterTrain.last;
	},
	get ships() {
		return TurtleShips.last;
	},
	get convoy() {
		return UnitConvoy?.last ?? null;
	},
	get frames() {
		return { ...frameStats };
	},
	get sky() {
		return SkyUnits?.last ?? null;
	},
	rideFrame,
	set rideSeat(v) {
		rider.seat = v;
	}
};
