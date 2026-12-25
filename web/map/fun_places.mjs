import { lang, tr } from "../i18n/index.mjs";
import { safeLink } from "../lib/course.mjs";
import { metresBetween } from "../lib/place-search.mjs";
import { addressLabel, placeLabel, trustedShown } from "../lib/place-name.mjs";
import { distanceText, eventLabel } from "./events.mjs";
import { linesText, linesWidth, withLines } from "../lib/label-lines.mjs";
// web/map/fun_places.mts
var FUN_PLACES_URL = "/api/fun-places";
var SOURCE = "fun-places";
var FUN_PLACE_LAYERS = ["fun-places-pin", "fun-places-name"];
var REFRESH_MS = 216e5;
var SIGHT = "#2563c9";
var GREEN = "#2f8f46";
var OLD = "#96561c";
var SHOW = "#7048e8";
var FUN_PLACE_LOOK = {
	landmark: {
		name: tr("랜드마크"),
		color: SIGHT,
		icon: [{ d: "M12 2v6M10 12l-2 9.5M14 12l2 9.5M9 21.5h6" }, {
			d: "M7 8h10l-1.5 4h-7z",
			fill: true
		}]
	},
	park: {
		name: tr("공원"),
		color: GREEN,
		icon: [{ d: "M12 13v8.5" }, {
			d: "M12 2.5a5 5 0 0 1 4.8 6.2A4 4 0 0 1 16 16H8a4 4 0 0 1-.8-7.3A5 5 0 0 1 12 2.5z",
			fill: true
		}]
	},
	nature: {
		name: tr("자연"),
		color: GREEN,
		icon: [{
			d: "M2 19.5L9 6l4.5 8L16 10.5l6 9z",
			fill: true
		}]
	},
	heritage_site: {
		name: tr("역사 유적"),
		color: OLD,
		icon: [{
			d: "M2.5 11c3.5-.6 7-2.6 9.5-6 2.5 3.4 6 5.4 9.5 6z",
			fill: true
		}, { d: "M5.5 11v9M18.5 11v9M3 20.5h18M10 20v-5h4v5" }]
	},
	modern_heritage: {
		name: tr("근대건축"),
		color: SIGHT,
		icon: [{
			d: "M3 9l9-6 9 6z",
			fill: true
		}, { d: "M6 10v8M12 10v8M18 10v8M3 20.5h18" }]
	},
	temple: {
		name: tr("사찰"),
		color: OLD,
		icon: [{
			d: "M7 5.5L12 2l5 3.5zM5 11.5l7-4 7 4zM3 17.5l9-4 9 4z",
			fill: true
		}, { d: "M12 17v4.5" }]
	},
	temple_stay: {
		name: tr("템플스테이"),
		color: OLD,
		icon: [{
			d: "M12 5c3 3 3.5 8 0 13-3.5-5-3-10 0-13z",
			fill: true
		}, { d: "M3 11c.5 5 4 8 9 8s8.5-3 9-8c-2.5 0-4.5 1-6 2.5M3 11c2.5 0 4.5 1 6 2.5" }]
	},
	traditional_experience: {
		name: tr("전통문화 체험"),
		color: OLD,
		icon: [{ d: "M12 21L3 9.5a13 13 0 0 1 18 0z" }, { d: "M12 21L8 7M12 21l4-14" }]
	},
	heritage_center: {
		name: tr("문화 전수 시설"),
		color: OLD,
		icon: [{ d: "M5 5.5l14 13M19 5.5l-14 13" }, {
			d: "M2.5 5h4v14h-4zM17.5 5h4v14h-4z",
			fill: true
		}]
	},
	museum: {
		name: tr("박물관"),
		color: SHOW,
		icon: [{ d: "M9 3h6M10 3v3.5C6 8 5 11 5 13.5c0 4 3 7.5 7 7.5s7-3.5 7-7.5c0-2.5-1-5.5-5-7V3" }, {
			d: "M6 12.5h12v3H6z",
			fill: true
		}]
	},
	art_museum: {
		name: tr("미술관"),
		color: SHOW,
		icon: [{ d: "M4 5h16v14H4z" }, {
			d: "M4 18l5.5-6 4 4 2.5-2.5 4 4.5z",
			fill: true
		}]
	},
	market: {
		name: tr("시장"),
		color: "#d9560b",
		icon: [{
			d: "M4 4h16l1.5 6h-19z",
			fill: true
		}, { d: "M5 11v9.5h14V11" }]
	},
	etc: {
		name: tr("즐길 곳"),
		color: SIGHT,
		icon: [{
			d: "m12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z",
			fill: true
		}]
	}
};
var funPlaceLook = (kind) => FUN_PLACE_LOOK[lookId(kind)];
var lookId = (kind) => Object.hasOwn(FUN_PLACE_LOOK, kind) ? kind : "etc";
var SIGHT_GROUPS = [
	{
		id: "all",
		look: "etc",
		kinds: []
	},
	{
		id: "landmark",
		look: "landmark",
		kinds: ["landmark", "modern_heritage"]
	},
	{
		id: "park",
		look: "park",
		kinds: ["park", "nature"]
	},
	{
		id: "history",
		look: "heritage_site",
		kinds: [
			"heritage_site",
			"temple",
			"temple_stay",
			"traditional_experience",
			"heritage_center"
		]
	},
	{
		id: "art",
		look: "museum",
		kinds: ["museum", "art_museum"]
	},
	{
		id: "market",
		look: "market",
		kinds: ["market"]
	}
];
var kindsOf = (group) => SIGHT_GROUPS.find(({ id }) => id === group)?.kinds ?? [];
var inGroup = (kind, group) => group === "all" || kindsOf(group).includes(kind);
var unsaid = (key, korean) => {
	if (key === "name") return placeLabel(korean);
	return key === "address" ? addressLabel(korean) : korean;
};
var wordOf = (place, key) => {
	const said = place.i18n?.[lang()]?.[key], korean = (place[key] ?? "").trim();
	if (typeof said !== "string") return unsaid(key, korean);
	return (key === "name" ? trustedShown(korean, said) : said.trim()) || unsaid(key, korean);
};
var LATIN_CHARS = 28;
var NAME_EM = 9;
function funPlaceLabel(name) {
	if (/[^\u0000-\u024f\u2010-\u2027]/.test(name)) return eventLabel(name);
	return name.length <= LATIN_CHARS ? name : `${name.slice(0, LATIN_CHARS).trimEnd()}…`;
}
function funPlacePoints(body) {
	const features = (body?.ok ? body.places : []).flatMap((place, i) => {
		const name = wordOf(place, "name");
		if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng) || !name) return [];
		return [{
			type: "Feature",
			geometry: {
				type: "Point",
				coordinates: [place.lng, place.lat]
			},
			properties: {
				i,
				name: funPlaceLabel(name),
				kind: lookId(place.kind),
				lat: place.lat
			}
		}];
	});
	return {
		type: "FeatureCollection",
		features: withLines(features, "name", NAME_EM)
	};
}
function funPlaceRows(body, from, group = "all") {
	return (body?.ok ? body.places : []).flatMap((place, i) => inGroup(place.kind, group) && Number.isFinite(place.lat) && Number.isFinite(place.lng) && wordOf(place, "name") ? [{
		i,
		place,
		metres: metresBetween(from, place)
	}] : []).sort((left, right) => left.metres - right.metres);
}
function funPlaceRowView({ place, metres }) {
	const { name, color } = funPlaceLook(place.kind);
	return {
		place: {
			name: wordOf(place, "name"),
			kind: name,
			walk: distanceText(metres),
			event: "",
			link: "",
			image: safeLink(place.thumbnail)
		},
		color
	};
}
var sourceName = (name) => name === "한국관광공사 TourAPI" ? tr("한국관광공사 TourAPI") : name;
function funPlaceView(place, detail, attribution) {
	const base = {
		kind: place.kind,
		source: attribution.map(sourceName).join(" · ")
	};
	if (!detail || detail === "failed") return {
		...base,
		name: wordOf(place, "name"),
		address: "",
		overview: "",
		homepage: "",
		image: safeLink(place.thumbnail),
		state: detail ? "failed" : "loading"
	};
	return {
		...base,
		name: wordOf(detail, "name"),
		address: wordOf(detail, "address"),
		overview: wordOf(detail, "overview"),
		homepage: safeLink(wordOf(detail, "homepage")),
		image: safeLink(detail.image) || safeLink(place.thumbnail),
		state: "ready"
	};
}
var funPlaceTapInfo = (place) => ({
	id: place.id,
	kind: place.kind,
	name: place.name.trim(),
	thumbnail: safeLink(place.thumbnail),
	lat: place.lat,
	lng: place.lng
});
var funPlaceRouteName = (place) => trustedShown(place.name, place.i18n?.[lang()]?.name ?? "") || place.name.trim();
var LABEL = {
	light: {
		color: "#6b675c",
		halo: "#ffffff"
	},
	dark: {
		color: "#c9c4b6",
		halo: "#141414"
	}
};
function createFunPlaceLayer({ map, fetcher, theme, beforeId, onLoad }) {
	let body = null, fetchedAt = 0, loading = null, enabled = false, added = false, failed = false, look = theme, alpha = 1, group = "all";
	const [PIN, NAME] = FUN_PLACE_LAYERS;
	const visibility = () => enabled ? "visible" : "none";
	const filterOf = () => group === "all" ? null : [
		"in",
		["get", "kind"],
		["literal", kindsOf(group)]
	];
	function addLayers() {
		if (added) return;
		added = true;
		map.addSource(SOURCE, {
			type: "geojson",
			data: funPlacePoints(body)
		});
		const before = beforeId && map.getLayer(beforeId) ? beforeId : void 0;
		map.addLayer({
			id: PIN,
			type: "circle",
			source: SOURCE,
			minzoom: 15,
			layout: { visibility: visibility() },
			paint: {
				"circle-radius": 3,
				"circle-color": "#8a8676",
				"circle-stroke-width": 1.5,
				"circle-stroke-color": "#ffffff",
				"circle-opacity": alpha,
				"circle-stroke-opacity": alpha
			}
		}, before);
		map.addLayer({
			id: NAME,
			type: "symbol",
			source: SOURCE,
			minzoom: 15,
			layout: {
				visibility: visibility(),
				"text-field": linesText("name"),
				"text-font": ["Noto Sans Regular"],
				"text-size": 11,
				"text-anchor": "top",
				"text-offset": [0, .4],
				"text-max-width": linesWidth(NAME_EM),
				"symbol-sort-key": ["get", "lat"]
			},
			paint: {
				"text-color": LABEL[look].color,
				"text-halo-color": LABEL[look].halo,
				"text-halo-width": 1.4,
				"text-opacity": alpha
			}
		}, before);
		if (group !== "all") applyFilter();
	}
	const applyFilter = () => {
		for (const id of FUN_PLACE_LAYERS) if (map.getLayer(id)) map.setFilter(id, filterOf());
	};
	function refresh() {
		if (body?.places.length && Date.now() - fetchedAt <= REFRESH_MS) return Promise.resolve();
		failed = false;
		loading ??= fetcher(FUN_PLACES_URL).then((res) => res.ok ? res.json() : null).then((next) => {
			if (!next?.ok || !Array.isArray(next.places)) return;
			body = next;
			fetchedAt = Date.now();
			map.getSource(SOURCE)?.setData(funPlacePoints(body));
		}).catch(() => {}).finally(() => {
			loading = null;
			failed = !body?.places.length;
			onLoad?.();
		});
		return loading;
	}
	return {
		get enabled() {
			return enabled;
		},
		get failed() {
			return failed;
		},
		get body() {
			return body;
		},
		get attribution() {
			return body?.attribution ?? [];
		},
		load: refresh,
		get group() {
			return group;
		},
		setGroup(next) {
			if (next === group) return;
			group = next;
			applyFilter();
		},
		setEnabled(on) {
			enabled = on;
			if (on) {
				addLayers();
				refresh();
			}
			for (const id of FUN_PLACE_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visibility());
		},
		setFade(next) {
			alpha = next;
			if (map.getLayer(PIN)) {
				map.setPaintProperty(PIN, "circle-opacity", alpha);
				map.setPaintProperty(PIN, "circle-stroke-opacity", alpha);
				map.setPaintProperty(NAME, "text-opacity", alpha);
			}
		},
		setTheme(next) {
			look = next;
			if (map.getLayer(NAME)) {
				map.setPaintProperty(NAME, "text-color", LABEL[look].color);
				map.setPaintProperty(NAME, "text-halo-color", LABEL[look].halo);
			}
		},
		pickAt(point) {
			if (!enabled || !body || !map.getLayer(PIN)) return [];
			const { places } = body;
			const box = [[point.x - 10, point.y - 10], [point.x + 10, point.y + 10]];
			const found = map.queryRenderedFeatures(box, { layers: [...FUN_PLACE_LAYERS] }).map((hit) => Number(hit.properties?.["i"]));
			return [...new Set(found)].flatMap((index) => places[index] ?? []);
		},
		detail(id) {
			return fetcher(`${FUN_PLACES_URL}/detail?id=${encodeURIComponent(id)}`).then((res) => res.ok ? res.json() : null).then((answer) => answer?.place ?? "failed").catch(() => "failed");
		}
	};
}
export { FUN_PLACES_URL, FUN_PLACE_LAYERS, FUN_PLACE_LOOK, SIGHT_GROUPS, createFunPlaceLayer, funPlaceLabel, funPlaceLook, funPlacePoints, funPlaceRouteName, funPlaceRowView, funPlaceRows, funPlaceTapInfo, funPlaceView };
