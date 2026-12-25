import { tr } from "../../i18n/index.mjs";
// web/modes/coaster/index.mts
var coaster_default = {
	id: "coaster",
	from: "simcity",
	label: tr("롤러코스터"),
	settings: {
		map: {
			paletteKind: "park-city",
			verticalGradient: false
		},
		city: {
			xray: false,
			tone: "coaster",
			lampPool: null,
			zoomOutBasic: false
		},
		track: {
			kind: "coaster",
			platformHideZoom: [13.6, 15.4]
		},
		trains: {
			look: "coaster88",
			predictStops: 99,
			timeWarp: true,
			farCars: {
				cars: 2,
				zoom: 15.4,
				ease: .8
			},
			carFit: {
				ratio: .62,
				zoom: [13.7, 14]
			}
		},
		park: {
			enabled: true,
			landmarkRides: [{
				kind: "ferris",
				lngLat: [126.8853, 37.5682],
				diameterM: 180,
				yawDeg: 20
			}]
		},
		me: { look: "visitor" },
		sun: { light: "park" }
	}
};
export { coaster_default as default };
