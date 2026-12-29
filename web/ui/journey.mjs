import "../trains/live_feed.mjs";
// web/ui/journey.mts
var INSIDE_REACH_M = 350;
var ROUTE_FADE = .35;
var FIT_ROOM = 120;
function insideWalk(track, platform, exit) {
	const straight = [platform, exit];
	if (track.length < 2) return straight;
	const kx = Math.cos(platform[1] * Math.PI / 180), M = 111320;
	const metres = (a, b) => Math.hypot((b[0] - a[0]) * kx, b[1] - a[1]) * M;
	const nearest = (p) => {
		let best = {
			index: 0,
			point: track[0],
			distance: Infinity
		};
		for (let i = 0; i + 1 < track.length; i++) {
			const a = track[i], b = track[i + 1], dx = (b[0] - a[0]) * kx, dy = b[1] - a[1], len2 = dx * dx + dy * dy;
			const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * kx * dx + (p[1] - a[1]) * dy) / len2)) : 0;
			const point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], distance = metres(p, point);
			if (distance < best.distance) best = {
				index: i,
				point,
				distance
			};
		}
		return best;
	};
	const from = nearest(platform), to = nearest(exit);
	const middle = [];
	if (to.index >= from.index) for (let i = from.index + 1; i <= to.index; i++) middle.push(track[i]);
	else for (let i = from.index; i > to.index; i--) middle.push(track[i]);
	const way = [
		platform,
		from.point,
		...middle,
		to.point,
		exit
	];
	let along = 0;
	for (let i = 1; i < way.length; i++) along += metres(way[i - 1], way[i]);
	const direct = metres(platform, exit);
	if (direct < 25 || to.distance >= direct * .8 || along > direct * 2 + 60) return straight;
	return way.filter((point, i) => i === 0 || metres(way[i - 1], point) > .5);
}
function createJourneyMap({ map, maplibregl, colors, byId, cityCoords, stopPos, stationTrack, cityViaduct, sheetPad, journeyCasingPaint, journeyRidePaint, journeyStopPaint, live, unlockLocation, rowEnd }) {
	function rideCoords(line, ids) {
		const out = [];
		for (let i = 1; i < ids.length; i++) {
			const a = ids[i - 1], b = ids[i];
			let c = cityCoords(line, Math.min(a, b), Math.max(a, b));
			if (a > b) c = c.slice().reverse();
			out.push(...out.length ? c.slice(1) : c);
		}
		return out;
	}
	function showRoute(plan, busSelection = false, refit = true) {
		displayedRoute = {
			plan,
			busSelection
		};
		busRouteFocus = busSelection;
		if (!busSelection) {
			setSubwayOff(false);
			live.busLayer?.setJourney(plan.legs);
		}
		const feats = [], pts = [];
		plan.legs.forEach((l, i) => {
			if (l.type === "walk") feats.push({
				type: "Feature",
				properties: {
					kind: "walk",
					leg: i
				},
				geometry: {
					type: "LineString",
					coordinates: l.path
				}
			});
			else if (l.type === "bus") {} else {
				const c = rideCoords(l.line, l.stations);
				feats.push({
					type: "Feature",
					properties: {
						kind: "ride",
						color: colors[l.line] || "#888"
					},
					geometry: {
						type: "LineString",
						coordinates: c
					}
				});
				const s0 = byId.get(l.stations[0]), s1 = byId.get(l.stations[l.stations.length - 1]);
				for (const s of [s0, s1]) if (s) pts.push({
					type: "Feature",
					properties: {
						kind: "stop",
						color: colors[l.line] || "#888"
					},
					geometry: {
						type: "Point",
						coordinates: stopPos(l.line, s)
					}
				});
				const prev = plan.legs[i - 1], next = plan.legs[i + 1];
				if (prev && prev.type === "walk" && prev.path && s0) feats.push({
					type: "Feature",
					properties: { kind: "inside" },
					geometry: {
						type: "LineString",
						coordinates: insideWalk(stationTrack(l.line, s0, INSIDE_REACH_M), stopPos(l.line, s0), prev.path[prev.path.length - 1]).reverse()
					}
				});
				const nextStart = next && next.type === "ride" ? byId.get(next.stations[0]) : null;
				if (next && next.type === "ride" && nextStart && s1 && nextStart.id === s1.id) feats.push({
					type: "Feature",
					properties: { kind: "inside" },
					geometry: {
						type: "LineString",
						coordinates: insideWalk(stationTrack(l.line, s1, INSIDE_REACH_M), stopPos(l.line, s1), stopPos(next.line, nextStart))
					}
				});
				if (next && next.type === "walk" && next.path && s1) feats.push({
					type: "Feature",
					properties: { kind: "inside" },
					geometry: {
						type: "LineString",
						coordinates: insideWalk(stationTrack(l.line, s1, INSIDE_REACH_M), stopPos(l.line, s1), next.path[0])
					}
				});
			}
		});
		const first = plan.legs[0], last = plan.legs[plan.legs.length - 1];
		if (first.path && !busSelection) pts.push({
			type: "Feature",
			properties: { kind: "start" },
			geometry: {
				type: "Point",
				coordinates: first.path[0]
			}
		});
		if (last.path && !busSelection) pts.push({
			type: "Feature",
			properties: { kind: "end" },
			geometry: {
				type: "Point",
				coordinates: last.path[last.path.length - 1]
			}
		});
		const data = {
			type: "FeatureCollection",
			features: feats
		}, dots = {
			type: "FeatureCollection",
			features: pts
		};
		routeData = data;
		if (!map.getSource("journey")) {
			map.addSource("journey-veil", {
				type: "geojson",
				data: {
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [[
							[-180, -85],
							[180, -85],
							[180, 85],
							[-180, 85],
							[-180, -85]
						]]
					}
				}
			});
			map.addLayer({
				id: "journey-veil",
				type: "fill",
				source: "journey-veil",
				paint: {
					"fill-color": veilColor(),
					"fill-opacity": .45,
					"fill-opacity-transition": { duration: 300 }
				}
			}, map.getLayer("bm-label-water") ? "bm-label-water" : void 0);
			map.addSource("journey", {
				type: "geojson",
				data
			});
			map.addSource("journey-dots", {
				type: "geojson",
				data: dots
			});
			map.addLayer({
				id: "journey-casing",
				type: "line",
				source: "journey",
				filter: [
					"==",
					["get", "kind"],
					"ride"
				],
				layout: {
					"line-cap": "round",
					"line-join": "round"
				},
				paint: journeyCasingPaint()
			});
			map.addLayer({
				id: "journey-ride",
				type: "line",
				source: "journey",
				filter: [
					"==",
					["get", "kind"],
					"ride"
				],
				layout: {
					"line-cap": "round",
					"line-join": "round"
				},
				paint: journeyRidePaint()
			});
			map.addLayer({
				id: "journey-walk",
				type: "line",
				source: "journey",
				filter: [
					"==",
					["get", "kind"],
					"walk"
				],
				layout: {
					"line-cap": "round",
					"line-join": "round"
				},
				paint: {
					"line-color": walkColor(),
					"line-width": [
						"interpolate",
						["linear"],
						["zoom"],
						10,
						3,
						16,
						6
					],
					"line-dasharray": [.1, 1.8]
				}
			});
			map.addLayer({
				id: "journey-walked",
				type: "line",
				source: "journey",
				filter: [
					"==",
					["get", "kind"],
					"walked"
				],
				layout: {
					"line-cap": "round",
					"line-join": "round"
				},
				paint: {
					"line-color": walkColor(),
					"line-opacity": .25,
					"line-width": [
						"interpolate",
						["linear"],
						["zoom"],
						10,
						3,
						16,
						6
					],
					"line-dasharray": [.1, 1.8]
				}
			});
			map.addLayer({
				id: "journey-inside",
				type: "line",
				source: "journey",
				filter: [
					"==",
					["get", "kind"],
					"inside"
				],
				layout: { "line-cap": "round" },
				paint: {
					"line-color": walkColor(),
					"line-opacity": .45,
					"line-width": [
						"interpolate",
						["linear"],
						["zoom"],
						10,
						2,
						16,
						4
					],
					"line-dasharray": [.1, 2.2]
				}
			});
			map.addLayer({
				id: "journey-stop",
				type: "circle",
				source: "journey-dots",
				filter: [
					"==",
					["get", "kind"],
					"stop"
				],
				paint: journeyStopPaint()
			});
			map.addLayer({
				id: "journey-ends",
				type: "circle",
				source: "journey-dots",
				filter: [
					"in",
					["get", "kind"],
					["literal", ["start", "end"]]
				],
				paint: {
					"circle-radius": 8,
					"circle-color": endFill(),
					"circle-stroke-color": endRim(),
					"circle-stroke-width": 3
				}
			});
		} else {
			map.getSource("journey").setData(data);
			map.getSource("journey-dots").setData(dots);
		}
		live.busLayer?.raiseRoute();
		focusRoute(true);
		const all = [...feats, ...pts].flatMap((f) => f.geometry.type === "Point" ? [f.geometry.coordinates] : f.geometry.coordinates);
		all.push(...plan.legs.filter((l) => l.type === "bus").flatMap((l) => l.path));
		routeBounds = all.length ? all.reduce((bb, c) => bb.extend(c), new maplibregl.LngLatBounds(all[0], all[0])) : null;
		if (refit) fitRoute(sheetPad() + 30);
	}
	let routeData = null;
	function markWalked(leg, cut) {
		const source = map.getSource("journey");
		if (!routeData || !source) return;
		const features = routeData.features.flatMap((feature) => {
			const at = feature.properties?.kind === "walk" ? Number(feature.properties.leg) : NaN;
			if (leg < 0 || Number.isNaN(at) || at > leg) return [feature];
			if (at < leg || !cut) return [{
				...feature,
				properties: {
					...feature.properties,
					kind: "walked"
				}
			}];
			return [{
				type: "Feature",
				properties: {
					kind: "walked",
					leg: at
				},
				geometry: {
					type: "LineString",
					coordinates: cut.done
				}
			}, {
				type: "Feature",
				properties: {
					kind: "walk",
					leg: at
				},
				geometry: {
					type: "LineString",
					coordinates: cut.rest
				}
			}];
		});
		source.setData({
			type: "FeatureCollection",
			features
		});
	}
	let displayedRoute = null;
	let routeBounds = null, busRouteFocus = false;
	function fitRoute(bottom, right = 40) {
		if (!routeBounds) return;
		unlockLocation?.();
		const p = map.getPadding?.() || {}, less = (v, k) => Math.max(0, v - (p[k] || 0));
		const top = rowEnd ? Math.max(90, Math.min(rowEnd() + 32, map.getContainer().clientHeight - bottom - FIT_ROOM)) : 90;
		map.fitBounds(routeBounds, {
			padding: {
				top: less(top, "top"),
				bottom: less(bottom, "bottom"),
				left: less(40, "left"),
				right: less(right, "right")
			},
			maxZoom: 16,
			pitch: 0,
			duration: 800
		});
	}
	function emptyRoute() {
		for (const id of ["journey", "journey-dots"]) map.getSource(id)?.setData({
			type: "FeatureCollection",
			features: []
		});
	}
	function clearRoute() {
		displayedRoute = null;
		routeData = null;
		live.busLayer?.clearSelection({ journey: true });
		routeBounds = null;
		emptyRoute();
		focusRoute(false);
	}
	const veilColor = () => document.documentElement.dataset.theme === "dark" ? "#0b0c0e" : "#fbfaf4";
	const walkColor = () => document.documentElement.dataset.theme === "dark" ? "#f1efe6" : "#141414";
	const endYellow = () => document.documentElement.dataset.theme === "dark" ? "#e3c54f" : "#ffd400";
	const endFill = () => [
		"match",
		["get", "kind"],
		"start",
		endYellow(),
		"#141414"
	];
	const endRim = () => [
		"match",
		["get", "kind"],
		"start",
		"#141414",
		endYellow()
	];
	let routeFocus = false;
	let subwayOff = false;
	function setSubwayOff(on) {
		if (subwayOff === on) return;
		subwayOff = on;
		for (const id of [
			"routes",
			"stations-casing",
			"stations",
			"station-names",
			"station-labels",
			"exit-refs"
		]) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "none" : "visible");
		live.stationAlpha = on ? 0 : routeFocus ? ROUTE_FADE : 1;
		map.triggerRepaint();
	}
	const setRouteOpacity = () => {
		if (map.getLayer("routes")) map.setPaintProperty("routes", "line-opacity", live.settings.track.kind !== "ground" ? cityViaduct.routeOpacity(routeFocus) : routeFocus ? .25 : .9);
		if (map.getLayer("bm-rail")) map.setPaintProperty("bm-rail", "line-opacity", live.settings.track.kind !== "ground" ? cityViaduct.railOpacity() : 1);
		if (map.getLayer("journey-ride")) {
			const o = live.settings.track.kind !== "ground" ? cityViaduct.deckFade() : 1;
			for (const id of ["journey-casing", "journey-ride"]) map.setPaintProperty(id, "line-opacity", o);
			for (const k of ["circle-opacity", "circle-stroke-opacity"]) map.setPaintProperty("journey-stop", k, o);
		}
	};
	let ridesOf = null, ridesList = null;
	const rides = () => {
		if (ridesOf !== displayedRoute) {
			ridesOf = displayedRoute;
			ridesList = displayedRoute && !displayedRoute.busSelection ? displayedRoute.plan.legs.filter((l) => l.type === "ride").map((l) => ({
				...l,
				pairs: ridePairs(l.stations || [])
			})) : null;
		}
		return ridesList;
	};
	const ridePairs = (ids) => {
		const m = /* @__PURE__ */ new Map();
		for (let k = 1; k < ids.length; k++) {
			const b = String(ids[k]);
			if (!m.has(b)) m.set(b, /* @__PURE__ */ new Set());
			m.get(b).add(String(ids[k - 1]));
		}
		return m;
	};
	const passes = (seq, pairs) => {
		const seen = /* @__PURE__ */ new Set();
		for (const s of seq) {
			const id = String(s.id), from = pairs.get(id);
			if (from) {
				for (const a of from) if (seen.has(a)) return true;
			}
			seen.add(id);
		}
		return false;
	};
	const ahead = (p, dist) => {
		let i = 0;
		while (i < p.seq.length - 1 && p.cum[i + 1] < dist) i++;
		return p.seq.slice(i);
	};
	const isJourneyTrain = (p, l) => !!l.trainNo && p.id === `${l.line}:${l.trainNo}`;
	let zoomOn = false;
	const zoomShows = () => {
		const z = map.getZoom();
		zoomOn = z >= 13 || zoomOn && z >= 12.5;
		return zoomOn;
	};
	function trainShown(p, dist) {
		const R = rides();
		return !R || zoomShows() && R.some((l) => l.line === p.t.line && (isJourneyTrain(p, l) || passes(ahead(p, dist), l.pairs)));
	}
	function journeyRides() {
		return rides();
	}
	function rideLines() {
		const L = [...new Set((rides() || []).map((l) => l.line))];
		return L.length ? L : null;
	}
	function focusRoute(on) {
		if (map.getLayer("journey-veil")) {
			map.setLayoutProperty("journey-veil", "visibility", on ? "visible" : "none");
			map.setPaintProperty("journey-veil", "fill-color", veilColor());
			map.setPaintProperty("journey-ends", "circle-color", endFill());
			map.setPaintProperty("journey-ends", "circle-stroke-color", endRim());
			map.setPaintProperty("journey-walk", "line-color", walkColor());
			if (map.getLayer("journey-walked")) map.setPaintProperty("journey-walked", "line-color", walkColor());
			if (map.getLayer("journey-inside")) map.setPaintProperty("journey-inside", "line-color", walkColor());
		}
		routeFocus = on;
		setRouteOpacity();
		live.stationAlpha = subwayOff ? 0 : on ? ROUTE_FADE : 1;
		map.triggerRepaint();
		live.funLayer?.setFade(on ? ROUTE_FADE : 1);
		live.eventLayer?.setFade(on ? ROUTE_FADE : 1);
		live.crowdLayer?.setFade(on ? ROUTE_FADE : 1);
		for (const id of [
			"bm-label-shop-kr",
			"bm-label-shop",
			"bm-label-poi",
			"bm-label-bld"
		]) if (map.getLayer(id)) {
			map.setPaintProperty(id, "text-opacity", on ? ROUTE_FADE : 1);
			map.setPaintProperty(id, "icon-opacity", on ? ROUTE_FADE : 1);
		}
		if (on) {
			for (const id of ["me-ring", "me-dot"]) if (map.getLayer(id)) map.moveLayer(id);
		}
	}
	return {
		rideCoords,
		showRoute,
		fitRoute,
		clearRoute,
		emptyRoute,
		markWalked,
		setSubwayOff,
		setRouteOpacity,
		focusRoute,
		trainShown,
		rideLines,
		journeyRides,
		get displayedRoute() {
			return displayedRoute;
		},
		set displayedRoute(v) {
			displayedRoute = v;
		},
		get routeBounds() {
			return routeBounds;
		},
		set routeBounds(v) {
			routeBounds = v;
		},
		get busRouteFocus() {
			return busRouteFocus;
		},
		set busRouteFocus(v) {
			busRouteFocus = v;
		},
		get routeFocus() {
			return routeFocus;
		},
		set routeFocus(v) {
			routeFocus = v;
		},
		get subwayOff() {
			return subwayOff;
		},
		set subwayOff(v) {
			subwayOff = v;
		}
	};
}
export { createJourneyMap, insideWalk };
