import { useFirstVertex } from "./first_vertex.mjs";
// web/map/overlay.mts
var ME_BEHIND = .5;
var shapeBox = (shape) => {
	const xs = shape.map(([x]) => x), ys = shape.map(([, y]) => y);
	return {
		left: Math.min(...xs),
		right: Math.max(...xs),
		top: Math.min(...ys),
		bottom: Math.max(...ys)
	};
};
var LIFE_PHONE_FPS = 15;
function createTrainOverlay({ map, maplibregl, signTextSize, rider, perspectiveRatio, signRows, drawStationSigns, signBounds, dodgeSign, effectiveTheme, REDUCED, TRAIN_FPS, TrainLayer, BuildingDepth, cityOn, cityXrayTargets, mapPalette, coasterGeo, coasterTrack, geom, edgeOffset, coasterBodyPx, trainBodyPx, cityViaduct, StaticLayer, createSmoothTarget, CORK_HEART, PHONE, trainFrameSoon, CityLife, CITY_STYLE, cityPack, $, sunPosition, NightLayer, journeyMap, exitPillars, RIDE_ZOOM, nearMatrix, COCKPIT_NEAR_M, AvatarRenderer, avatarScale, AVATAR_MINZOOM, busStopClearM, live }) {
	const c = document.createElement("canvas");
	c.className = "train-overlay";
	map.getCanvas().after(c);
	c.style.cssText = "position:absolute;left:0;top:0;pointer-events:none";
	const gl = c.getContext("webgl2", {
		alpha: true,
		premultipliedAlpha: true,
		antialias: !PHONE
	});
	useFirstVertex(gl);
	const smooth = PHONE ? createSmoothTarget(gl) : null;
	const sc = document.createElement("canvas");
	sc.className = "station-signs";
	c.after(sc);
	sc.style.cssText = "position:absolute;left:0;top:0;pointer-events:none";
	const SIGN_PR = Math.min(globalThis.devicePixelRatio || 1, PHONE ? 2 : 3);
	const sctx = sc.getContext("2d");
	let signFeatures = [], signAt = 0, signMatrix = null, signTimer = 0, signShown = false, signQM = null, meShape = null, drawnSigns = [];
	const showSigns = (on) => {
		if (on !== signShown) {
			signShown = on;
			sc.style.visibility = on ? "" : "hidden";
		}
	};
	const drawSigns = (M) => {
		const m = map.getCanvas(), W = m.clientWidth, H = m.clientHeight;
		signMatrix = M;
		live.frameStats.signs++;
		const SW = Math.round(W * SIGN_PR), SH = Math.round(H * SIGN_PR);
		if (sc.width !== SW || sc.height !== SH) {
			sc.width = SW;
			sc.height = SH;
		}
		sc.style.width = m.style.width;
		sc.style.height = m.style.height;
		sctx.clearRect(0, 0, sc.width, sc.height);
		const now = performance.now();
		const moved = !signQM || signQM.length !== M.length || signQM.some((v, i) => v !== M[i]);
		if (now - signAt > (moved ? 150 : 1e3)) {
			signAt = now;
			signQM = Array.from(M);
			live.frameStats.signQueries++;
			signFeatures = map.getLayer("station-labels") ? map.queryRenderedFeatures({ layers: ["station-labels"] }) : [];
		}
		if (!signFeatures.length) {
			drawnSigns = [];
			showSigns(false);
			return;
		}
		const clip = (x, y) => [
			M[0] * x + M[4] * y + M[12],
			M[1] * x + M[5] * y + M[13],
			M[3] * x + M[7] * y + M[15]
		];
		const O = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()), cw = clip(O.x, O.y)[2], size = signTextSize(map.getZoom()), seen = /* @__PURE__ */ new Set(), items = [];
		const bright = live.stationAlpha < 1 ? live.brightStations : null, lit = /* @__PURE__ */ new Set();
		for (const f of signFeatures) {
			const [lng, lat] = f.geometry.coordinates, k = `${lng},${lat}`;
			if (seen.has(k)) continue;
			seen.add(k);
			const q = maplibregl.MercatorCoordinate.fromLngLat([lng, lat]), [x, y, w] = clip(q.x, q.y);
			if (!(w > 0)) continue;
			const sx = (x / w * .5 + .5) * W, sy = (.5 - y / w * .5) * H;
			if (rider.ride && !(sy >= 0 && sy <= H)) continue;
			items.push({
				x: sx,
				y: sy,
				scale: perspectiveRatio(cw, w),
				size,
				rows: signRows(f.properties),
				phase: (lng * 977 + lat * 613) % (Math.PI * 2),
				id: String(f.properties.id)
			});
			if (bright?.has(String(f.properties.id))) lit.add(items.at(-1));
		}
		items.sort((a, b) => a.y - b.y);
		if (meShape && meShape.length > 2) {
			const xs = meShape.map(([x]) => x), ys = meShape.map(([, y]) => y), avoid = {
				left: Math.min(...xs),
				right: Math.max(...xs),
				top: Math.min(...ys),
				bottom: Math.max(...ys)
			};
			for (let i = 0; i < items.length; i++) {
				const moved = dodgeSign(items[i], signBounds(sctx, items[i]), avoid);
				if (lit.delete(items[i])) lit.add(moved);
				items[i] = moved;
			}
		}
		drawnSigns = items;
		showSigns(items.length > 0);
		const still = REDUCED.matches || live.saver;
		const signOptions = {
			dpr: SW / Math.max(1, W),
			dark: effectiveTheme() === "dark",
			now,
			still
		};
		drawStationSigns(sctx, lit.size ? items.filter((item) => !lit.has(item)) : items, {
			...signOptions,
			alpha: live.stationAlpha
		});
		if (lit.size) drawStationSigns(sctx, items.filter((item) => lit.has(item)), {
			...signOptions,
			alpha: 1
		});
		if (meShape && meShape.length > 2) {
			const k = SW / Math.max(1, W);
			sctx.save();
			sctx.globalCompositeOperation = "destination-out";
			sctx.beginPath();
			for (const [x, y] of meShape) sctx.lineTo(x * k, y * k);
			sctx.closePath();
			sctx.fill();
			sctx.lineWidth = 2 * k;
			sctx.lineJoin = "round";
			sctx.stroke();
			sctx.restore();
		}
		const cover = live.coveredFrom;
		if ((cover === null || items.some((sign) => signBounds(sctx, sign).left < cover)) && !still && !signTimer && !document.hidden) signTimer = setTimeout(() => {
			signTimer = 0;
			if (!map.isMoving() && signMatrix && !(live.trainFrameDue - performance.now() < Math.max(40, live.frameMs))) drawSigns(signMatrix);
		}, live.frameMs);
	};
	map.on("idle", () => {
		signAt = 0;
		if (signMatrix) drawSigns(signMatrix);
	});
	const layer = new TrainLayer();
	layer.onAdd(map, gl);
	const walls = new BuildingDepth(gl);
	let lifeUnits = null;
	const bld3dOpacity = (S) => {
		const P = mapPalette();
		return S.map.buildings === "kr" ? P.krBld3dOpacity ?? P.bld3dOpacity : P.bld3dOpacity;
	};
	const lifeUnitsFor = (gl, S) => {
		if (S.city.life.units && live.LifeUnits) return lifeUnits ??= new live.LifeUnits();
		if (lifeUnits) {
			lifeUnits.dispose(gl);
			lifeUnits = null;
		}
		return null;
	};
	let avatar = null, rides = null, night = null, festoon = null, cityLife = null, ridePlacement = null, bloom = null, pixels = null;
	let statik = null, treeLayer = null, lastKey = null, mapFrame = false, treeWait = false, viaWait = false, stirred = 0;
	const STATIC_MAX_MS = 2e3;
	const STATIC_QUIET_MS = 500;
	const lifeNow = () => {
		if (!cityLife) {
			cityLife = new CityLife({
				pack: CITY_STYLE,
				exits: () => Object.values(exitPillars.d.getExits()).flat(),
				deck: (x, y, r) => cityViaduct.deckProbe(x, y, r)
			});
			cityLife.init(gl, maplibregl, map);
			window.__subwayWebGL.cityLife = cityLife;
		}
		return cityLife;
	};
	const lifeDraw = (S, M, part, holdFlat = false) => {
		const b = map.getBounds(), A = maplibregl.MercatorCoordinate.fromLngLat(b.getSouthWest()), B = maplibregl.MercatorCoordinate.fromLngLat(b.getNorthEast()), m = map.getCanvas();
		lifeNow().render(gl, M, {
			peopleDeck: S.city.heritage ? live.cityLandmarks?.mon?.deck ?? null : null,
			treeKeepOut: S.city.heritage ? live.cityLandmarks?.mon?.inPalace ?? null : null,
			look: cityPack(),
			night: live.night,
			now: performance.now(),
			zoom: map.getZoom(),
			bearing: map.getBearing(),
			dark: effectiveTheme() === "dark",
			tone: S.city.tone,
			lampPool: S.city.lampPool,
			cars: S.city.life.cars,
			crossings: S.city.life.crossings,
			people: true,
			units: S.city.life.units,
			lifeUnits: lifeUnitsFor(gl, S),
			phone: PHONE,
			reducedMotion: REDUCED.matches,
			pixelRatio: c.width / Math.max(1, m.clientWidth),
			bounds: [
				A.x,
				B.y,
				B.x,
				A.y
			],
			mapOn: true,
			moving: map.isMoving(),
			sun: sunPosition(),
			part,
			holdFlat,
			treesLater: !!cityPack()?.props.toy?.sketch
		});
	};
	const viaductDraw = (M, part) => {
		const b = map.getBounds(), A = maplibregl.MercatorCoordinate.fromLngLat(b.getSouthWest()), B = maplibregl.MercatorCoordinate.fromLngLat(b.getNorthEast()), zoom = map.getZoom();
		cityViaduct.setPack(cityPack());
		const pending = !!cityViaduct.render(gl, M, {
			now: performance.now(),
			zoom,
			dark: effectiveTheme() === "dark",
			phone: PHONE,
			bounds: [
				A.x,
				B.y,
				B.x,
				A.y
			],
			sun: sunPosition(),
			life: cityLife,
			selected: live.selected,
			moving: map.isMoving(),
			bodyPx: trainBodyPx(zoom),
			journey: journeyMap.journeyRides(),
			part
		});
		if (pending) trainFrameSoon(50);
		return pending;
	};
	const landmarksDraw = (S, M) => live.cityLandmarks?.render(gl, M, {
		zoom: map.getZoom(),
		dark: effectiveTheme() === "dark",
		look: S.city.landmarks,
		sun: sunPosition(),
		phone: PHONE
	});
	const monumentsDraw = (M) => {
		const b = map.getBounds(), A = maplibregl.MercatorCoordinate.fromLngLat(b.getSouthWest()), B = maplibregl.MercatorCoordinate.fromLngLat(b.getNorthEast());
		live.cityLandmarks.renderMonuments(gl, M, {
			zoom: map.getZoom(),
			dark: effectiveTheme() === "dark",
			sun: sunPosition(),
			bounds: [
				A.x,
				B.y,
				B.x,
				A.y
			],
			phone: PHONE,
			center: [map.getCenter().lng, map.getCenter().lat]
		});
	};
	const staticFrame = (S, park, M) => {
		if (!(S.city.enabled && !park && cityOn() && !!live.cityBuildings)) {
			if (statik) {
				statik.dispose();
				statik = null;
				delete window.__subwayWebGL.staticLayer;
			}
			treeLayer?.dispose();
			treeLayer = null;
			lastKey = null;
			return null;
		}
		const n = live.night, sun = sunPosition(), key = [
			...Array.from(M),
			c.width,
			c.height,
			S,
			effectiveTheme(),
			Math.round((sun?.azimuth ?? 0) * 2),
			Math.round((sun?.elevation ?? 0) * 2),
			cityPack(),
			n.lights,
			n.ground,
			n.bloom,
			n.N,
			live.selected,
			journeyMap.journeyRides(),
			S.city.heritage ? live.cityLandmarks?.mon?.inPalace ?? null : null,
			REDUCED.matches
		];
		const same = !!lastKey && lastKey.length === key.length && lastKey.every((v, i) => Object.is(v, key[i]));
		lastKey = key;
		if (mapFrame || !same || map.isMoving() || smooth?.on || cityLife?.flatTrees && treeLayer?.broken) {
			statik?.invalidate();
			stirred = performance.now();
			return null;
		}
		if (treeWait) {
			if (cityLife?._animS || viaWait) {
				statik?.invalidate();
				return null;
			}
			treeWait = false;
		}
		if (!statik) {
			statik = new StaticLayer(gl);
			window.__subwayWebGL.staticLayer = statik;
		}
		if (statik.broken) return null;
		if (statik.has(key, c.width, c.height) && performance.now() - statik.at < STATIC_MAX_MS) return "reuse";
		return performance.now() - stirred < STATIC_QUIET_MS ? null : "build";
	};
	live.drawTrains = () => {
		live.frameStats.trains++;
		const S = live.settings, K = S.track.kind, park = S.park.enabled;
		const m = map.getCanvas();
		if (c.width !== m.width || c.height !== m.height) {
			c.width = m.width;
			c.height = m.height;
		}
		c.style.width = m.style.width;
		c.style.height = m.style.height;
		smooth?.use(!!rider.ride);
		gl.viewport(0, 0, c.width, c.height);
		gl.clearColor(0, 0, 0, 0);
		gl.depthMask(true);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		const pd = map.painter.transform.getProjectionDataForCustomLayer(true);
		if (cityOn() && live.cityBuildings) live.cityBuildings.setXray(S.city.xray ? cityXrayTargets() : null);
		let cache = staticFrame(S, park, pd.mainMatrix);
		const monOk = S.city.heritage && !!live.cityLandmarks && !live.night.bloom && !(S.map.pixel.enabled && S.map.pixel.palette !== "none");
		let flat = false;
		if (cache === "build") {
			lifeDraw(S, pd.mainMatrix, "static", true);
			const pending = K !== "ground" && viaductDraw(pd.mainMatrix, "still");
			landmarksDraw(S, pd.mainMatrix);
			if (monOk) monumentsDraw(pd.mainMatrix);
			const kept = !pending && !cityLife._animS && statik.snapshot(lastKey, c.width, c.height, performance.now());
			if (!kept) statik.invalidate();
			if (cityLife.flatTrees) {
				const wipe = () => {
					gl.depthMask(true);
					gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
				}, keep = () => treeLayer.snapshot(lastKey, c.width, c.height, performance.now());
				if (kept) {
					treeLayer ??= new StaticLayer(gl);
					let deck = K === "ground";
					if (!deck) {
						wipe();
						live.cityBuildings.drawDepth(gl, pd.mainMatrix);
						viaductDraw(pd.mainMatrix, "still");
						deck = keep();
					}
					if (deck) {
						wipe();
						live.cityBuildings.drawDepth(gl, pd.mainMatrix);
						landmarksDraw(S, pd.mainMatrix);
						if (monOk) monumentsDraw(pd.mainMatrix);
						gl.colorMask(true, true, true, true);
						gl.clear(gl.COLOR_BUFFER_BIT);
						lifeDraw(S, pd.mainMatrix, "trees");
						if (K !== "ground") treeLayer.restore("erase");
						flat = keep();
						const X = live.cityBuildings.P.xray;
						if (flat && S.city.xray && X?.on && X.trains) {
							wipe();
							landmarksDraw(S, pd.mainMatrix);
							if (monOk) monumentsDraw(pd.mainMatrix);
							if (K !== "ground") {
								gl.depthRange(0, 0);
								viaductDraw(pd.mainMatrix, "still");
								gl.depthRange(0, 1);
							}
							gl.colorMask(true, true, true, true);
							gl.clear(gl.COLOR_BUFFER_BIT);
							lifeDraw(S, pd.mainMatrix, "trees");
							treeLayer.restore("fill");
							flat = keep();
						}
					}
				}
				wipe();
				if (flat) statik.restore();
				else {
					treeWait = !kept;
					statik.invalidate();
					cache = null;
				}
			} else if (treeLayer) {
				treeLayer.dispose();
				treeLayer = null;
			}
		} else if (cache === "reuse") {
			statik.restore();
			flat = !!treeLayer?.has(lastKey, c.width, c.height);
		}
		const monStatic = !!cache && monOk;
		const drawn = cityOn() && live.cityBuildings ? live.cityBuildings.drawDepth(gl, pd.mainMatrix, !!cache) : walls.draw(pd.mainMatrix), behind = drawn && !cityOn() ? 1 - bld3dOpacity(S) : 0;
		if (cityOn() && live.cityBuildings?.xr?.fading) trainFrameSoon(0);
		if (park && live.kitReady && coasterGeo.bld?.towers?.length) {
			if (!rides) {
				rides = new live.RideLayer(coasterGeo.bld.towers, {
					deferPlacement: true,
					landmarks: S.park.landmarkRides
				});
				rides.init(gl, maplibregl);
				if (window.__subwayWebGL) window.__subwayWebGL.rides = rides;
				if (ridePlacement) rides.setSites(ridePlacement.sites);
				else ridePlacement = new live.CoasterRidePlacement(rides.candidates.filter((c) => !c.lotte && c.height_m >= S.park.towerM), {
					map,
					minH: live.cityBuildings.P.minH,
					missingH: live.cityBuildings.P.missingH,
					getTracks: (bounds) => live.sampleRideTracks(coasterTrack, bounds, {
						geometry: (e) => geom(e.line, e.lo, e.hi),
						offset: (e) => edgeOffset(e.line, e.lo, e.hi),
						bodyPx: coasterBodyPx(14),
						lanePx: cityViaduct.train(14, coasterBodyPx(14)).lanePx,
						heart: CORK_HEART
					}),
					onChange: (sites) => {
						rides?.setSites(sites);
						map.triggerRepaint();
					}
				});
				window.__subwayWebGL.ridePlacement = ridePlacement;
			}
			const b = map.getBounds(), A = maplibregl.MercatorCoordinate.fromLngLat(b.getSouthWest()), B = maplibregl.MercatorCoordinate.fromLngLat(b.getNorthEast());
			if (coasterTrack.edges) ridePlacement.update([
				A.x,
				B.y,
				B.x,
				A.y
			]);
			rides.render(gl, pd.mainMatrix, {
				now: performance.now(),
				dark: effectiveTheme() === "dark",
				night: effectiveTheme() === "dark",
				pixelRatio: c.width / Math.max(1, m.clientWidth),
				zoom: map.getZoom(),
				phone: PHONE,
				reducedMotion: REDUCED.matches,
				bounds: [
					A.x,
					B.y,
					B.x,
					A.y
				]
			});
			if (rides.animating()) trainFrameSoon(1e3 / TRAIN_FPS);
		} else if (!park && rides) {
			rides.dispose(gl);
			rides = null;
			if (window.__subwayWebGL) delete window.__subwayWebGL.rides;
		}
		const early = !cache && S.city.enabled && !!cityPack()?.props.toy?.sketch, monEarly = early && S.city.heritage && !!live.cityLandmarks && !(S.map.pixel.enabled && S.map.pixel.palette !== "none");
		if (early) landmarksDraw(S, pd.mainMatrix);
		if (monEarly) monumentsDraw(pd.mainMatrix);
		if (S.city.enabled) {
			lifeDraw(S, pd.mainMatrix, cache ? "moving" : void 0);
			if (cityLife.animating()) trainFrameSoon(1e3 / (PHONE ? LIFE_PHONE_FPS : TRAIN_FPS));
		}
		if (live.busLayer) {
			live.busLayer.look = S.buses.look;
			live.busLayer.size = S.buses.size;
		}
		const brush = S.city.enabled && !!cityPack()?.props.toy?.sketch;
		live.busLayer?.render(gl, pd.mainMatrix, behind, brush);
		if (brush) {
			if (flat) treeLayer.restore("over");
			else cityLife?.paintLater(gl);
			live.busLayer?.paintStops();
		}
		viaWait = false;
		if (K !== "ground" && (!cache || cityViaduct.aqueduct)) {
			const pending = viaductDraw(pd.mainMatrix, cache ? "water" : void 0);
			viaWait = !cache && pending;
		}
		if (S.city.enabled && !cache && !early) landmarksDraw(S, pd.mainMatrix);
		coasterTrack.render(gl, pd.mainMatrix, behind);
		layer.render(gl, {
			defaultProjectionData: pd,
			walls: drawn || !!rides && park,
			occlude: behind
		});
		if (park && effectiveTheme() === "dark" && coasterTrack.edges) {
			if (!night) {
				night = new NightLayer();
				night.init(gl);
			}
			{
				const bp = coasterTrack.bulbs();
				if (night.trackSrc !== bp) {
					night.setTrackBulbs(bp, coasterTrack.bulbRgb);
					night.trackSrc = bp;
				}
			}
			const b = map.getBounds(), A = maplibregl.MercatorCoordinate.fromLngLat(b.getSouthWest()), B = maplibregl.MercatorCoordinate.fromLngLat(b.getNorthEast());
			night.render(gl, pd.mainMatrix, {
				now: performance.now(),
				zoom: map.getZoom(),
				phone: PHONE,
				reducedMotion: REDUCED.matches,
				bounds: [
					A.x,
					B.y,
					B.x,
					A.y
				],
				pixelRatio: c.width / Math.max(1, m.clientWidth),
				trackBulbs: coasterTrack.raised()
			});
			if (live.kitReady) {
				if (!festoon) {
					festoon = new live.FestoonLayer();
					festoon.init(gl);
					if (window.__subwayWebGL) window.__subwayWebGL.festoon = festoon;
				}
				festoon.update(map);
				festoon.pump(map, () => map.triggerRepaint());
				festoon.render(gl, pd.mainMatrix, {
					now: performance.now(),
					zoom: map.getZoom(),
					phone: PHONE,
					reducedMotion: REDUCED.matches,
					bounds: [
						A.x,
						B.y,
						B.x,
						A.y
					],
					pixelRatio: c.width / Math.max(1, m.clientWidth)
				});
			}
			if (night.animating() || festoon?.animating() && !REDUCED.matches) trainFrameSoon(1e3 / TRAIN_FPS);
		} else if (night || festoon) {
			night?.dispose(gl);
			night = null;
			festoon?.dispose(gl);
			festoon = null;
			if (window.__subwayWebGL) delete window.__subwayWebGL.festoon;
		}
		if (S.city.xray && live.cityBuildings) live.cityBuildings.drawGlass(gl, pd.mainMatrix);
		{
			const n = live.night;
			if (n.bloom && live.NightBloom) {
				if (!bloom) {
					bloom = new live.NightBloom();
					bloom.init(gl);
				}
				const B = {
					...n.N.bloom,
					...n.N.bloom.overlay,
					...live.bloomTune
				};
				bloom.render(gl, {
					strength: B.strength,
					threshold: B.threshold,
					knee: B.knee,
					levels: B.levels,
					tint: B.tint ? [
						1,
						3,
						5
					].map((i) => parseInt(B.tint.slice(i, i + 2), 16) / 255) : [
						1,
						1,
						1
					]
				});
			} else if (bloom) {
				bloom.dispose(gl);
				bloom = null;
			}
		}
		if (!journeyMap.subwayOff) {
			const fitM = fitStand() ? exitPillars.clearM(map.getZoom()) : 0;
			exitPillars.render(gl, pd.mainMatrix, m.clientWidth, m.clientHeight, c.width / Math.max(1, m.clientWidth), cityOn() && drawn, cityOn() && cityLife ? (id, lon, lat) => cityViaduct.hasStair(id, lon, lat) ? null : fitM ? cityLife.spotAt(lon, lat, fitM, true) : cityLife.exitSpot(lon, lat) : null, spotStamp(fitM));
		}
		if (rider.ride && park && layer.c88ride?.n) {
			const ppm = 512 * 2 ** RIDE_ZOOM * maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()).meterInMercatorCoordinateUnits();
			gl.depthMask(true);
			gl.clear(gl.DEPTH_BUFFER_BIT);
			layer.c88ride.draw(gl, nearMatrix(pd.mainMatrix, COCKPIT_NEAR_M * ppm), layer.ox, layer.oy, {
				...layer.c88o,
				part: "body",
				occlude: 0
			});
		}
		{
			const X = S.map.pixel;
			if (X.enabled && X.palette !== "none" && live.PixelPalette) {
				if (!pixels) {
					pixels = new live.PixelPalette();
					pixels.init(gl);
				}
				pixels.render(gl, {
					palette: X.palette,
					outline: X.outline,
					alpha: true,
					soft: PHONE
				});
			} else if (pixels) {
				pixels.dispose(gl);
				pixels = null;
			}
		}
		if (S.city.heritage && live.cityLandmarks) {
			if (!monStatic && !monEarly) monumentsDraw(pd.mainMatrix);
		} else if (live.cityLandmarks?.mon || live.cityLandmarks?.monp) live.cityLandmarks.releaseMonuments();
		meShape = null;
		const markAt = live.centerPin ? map.getCenter().toArray() : live.placeMarker;
		{
			const me = live.me.at(), zoom = map.getZoom();
			if (me?.beam && me.yaw !== null && live.headingUp && !rider.ride && !live.meHidden && !markAt) {
				const q = maplibregl.MercatorCoordinate.fromLngLat(me.lngLat), O = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
				if (!avatar) avatar = new AvatarRenderer();
				avatar.renderBeam(gl, pd.mainMatrix, {
					world: [q.x, q.y],
					origin: [O.x, O.y],
					yaw: me.yaw,
					zoom,
					faint: me.beam.faint,
					dark: effectiveTheme() === "dark"
				});
				if (zoom < AVATAR_MINZOOM && me.animating) trainFrameSoon(1e3 / TRAIN_FPS);
			}
			if (me && zoom >= AVATAR_MINZOOM && !rider.ride && !live.meHidden && !markAt) {
				const q = maplibregl.MercatorCoordinate.fromLngLat(me.lngLat), O = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()), b = map.getBearing() * Math.PI / 180;
				if (!avatar) avatar = new AvatarRenderer();
				const pose = {
					look: S.me.look,
					world: [q.x, q.y],
					origin: [O.x, O.y],
					yaw: me.yaw ?? Math.atan2(Math.cos(b), -Math.sin(b)),
					scale: avatarScale(zoom),
					unit: 1 / (512 * 2 ** zoom),
					dark: effectiveTheme() === "dark"
				};
				avatar.init(gl);
				const shape = avatar.outline(pd.mainMatrix, pose, m.clientWidth, m.clientHeight), body = shape && shape.length > 2 ? shapeBox(shape) : null;
				const pad = body ? (body.right - body.left) / 2 : 0, W = m.clientWidth, H = m.clientHeight, box = body ? [
					(body.left - pad) / W * 2 - 1,
					1 - (body.bottom + pad) / H * 2,
					(body.right + pad) / W * 2 - 1,
					1 - (body.top - pad) / H * 2
				] : null;
				const seen = box && box[0] < 1 && box[1] < 1 && box[2] > -1 && box[3] > -1 ? box : null;
				let hidden = false;
				gl.depthMask(true);
				gl.clear(gl.DEPTH_BUFFER_BIT);
				if (seen) {
					gl.enable(gl.SCISSOR_TEST);
					gl.scissor(Math.floor((seen[0] + 1) / 2 * c.width), Math.floor((seen[1] + 1) / 2 * c.height), Math.ceil((seen[2] - seen[0]) / 2 * c.width) + 1, Math.ceil((seen[3] - seen[1]) / 2 * c.height) + 1);
					hidden = cityOn() && live.cityBuildings ? live.cityBuildings.drawDepth(gl, pd.mainMatrix, false, seen) : walls.draw(pd.mainMatrix, [
						q.x,
						q.y,
						pose.scale * pose.unit
					]);
					gl.disable(gl.SCISSOR_TEST);
				}
				avatar.render(gl, pd.mainMatrix, {
					...pose,
					behind: hidden ? ME_BEHIND : 0,
					walk: REDUCED.matches ? 0 : me.walk,
					phase: me.phase
				});
				meShape = shape;
				if (me.animating) trainFrameSoon(1e3 / TRAIN_FPS);
			}
		}
		let markShape = null;
		if (markAt && !rider.ride) {
			const q = maplibregl.MercatorCoordinate.fromLngLat(markAt), O = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
			if (!avatar) avatar = new AvatarRenderer();
			avatar.renderMarker(gl, pd.mainMatrix, {
				world: [q.x, q.y],
				origin: [O.x, O.y],
				zoom: map.getZoom(),
				bearing: map.getBearing(),
				pitch: map.getPitch(),
				dark: effectiveTheme() === "dark"
			});
			if (live.roofLabels) markShape = avatar.markerOutline(pd.mainMatrix, {
				world: [q.x, q.y],
				zoom: map.getZoom(),
				bearing: map.getBearing()
			}, m.clientWidth, m.clientHeight);
		}
		live.roofLabels?.draw(pd.mainMatrix, () => [...drawnSigns.map((sign) => signBounds(sctx, sign)), ...[meShape, markShape].flatMap((shape) => shape && shape.length > 2 ? [shapeBox(shape)] : [])], gl);
		smooth?.show();
		drawSigns(pd.mainMatrix);
	};
	map.on("render", () => {
		live.frameStats.mapRenders++;
		mapFrame = true;
		try {
			live.drawTrains();
		} finally {
			mapFrame = false;
		}
	});
	let wallTimer = 0;
	const wallsSoon = () => {
		clearTimeout(wallTimer);
		wallTimer = setTimeout(() => {
			if (map.isMoving()) return;
			walls.rebuild();
			requestAnimationFrame(live.drawTrains);
		}, 250);
	};
	live.wallsNow = () => {
		walls.rebuild();
		requestAnimationFrame(live.drawTrains);
	};
	map.on("moveend", wallsSoon);
	map.on("sourcedata", (e) => {
		if (e.sourceId === "bld" && e.isSourceLoaded) wallsSoon();
	});
	const stationSignAt = (point) => {
		if (!signShown) return null;
		for (let i = drawnSigns.length - 1; i >= 0; i--) {
			const sign = drawnSigns[i], box = signBounds(sctx, sign);
			if (point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom) return sign.id;
		}
		return null;
	};
	const fitStand = () => cityOn() && live.settings.map.buildings === "kr";
	let exitIds = null;
	const exitId = (lon, lat) => {
		const E = exitPillars.d.getExits();
		if (exitIds?.of !== E) {
			const by = /* @__PURE__ */ new Map();
			for (const [id, list] of Object.entries(E)) for (const [x, y] of list) by.set(x + "," + y, id);
			exitIds = {
				of: E,
				by
			};
		}
		return exitIds.by.get(lon + "," + lat);
	};
	let stampOf = null;
	const spotStamp = (fitM) => {
		const spots = cityLife?.spotGen ?? -1, stairs = cityViaduct.stairGen;
		if (!stampOf || stampOf.life !== cityLife || stampOf.spots !== spots || stampOf.stairs !== stairs || stampOf.fitM !== fitM) stampOf = {
			life: cityLife,
			spots,
			stairs,
			fitM
		};
		return stampOf;
	};
	const standAt = (kind, lngLat, zoom, avoid = null) => {
		if (!cityLife || !fitStand()) return null;
		const lon = lngLat[0], lat = lngLat[1];
		if (kind === "exit") {
			const id = exitId(lon, lat);
			if (id != null && cityViaduct.hasStair(id, lon, lat)) return null;
		}
		const q = cityLife.spotAt(lon, lat, kind === "exit" ? exitPillars.clearM(zoom) : busStopClearM(zoom), true, avoid);
		return q ? [q.x, q.y] : null;
	};
	const standKey = () => fitStand() ? cityLife?.spotGen ?? -1 : -2;
	const freeAt = (world, wallM) => cityLife?.freeAt(world[0], world[1], wallM) !== false;
	const standFree = () => cityLife && fitStand() ? freeAt : null;
	return {
		stationSignAt,
		standAt,
		standKey,
		standFree,
		trainCanvas: c
	};
}
export { createTrainOverlay };
