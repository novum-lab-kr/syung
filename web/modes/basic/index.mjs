import { tr } from "../../i18n/index.mjs";
import { PARK_DEFAULTS } from "./park.mjs";
import { SEOUL_CITY_STYLE } from "./city.mjs";
import { MAP_COLORS, MAP_THEMES, PARK_COLORS } from "./palette.mjs";
// web/modes/basic/index.mts
var basic_default = {
	id: "basic",
	label: tr("기본"),
	settings: {
		themeChoice: "auto",
		mapColor: "calm",
		map: {
			themes: MAP_THEMES,
			colors: MAP_COLORS,
			park: PARK_COLORS,
			paletteKind: "base",
			verticalGradient: true,
			exitLook: "pillar",
			pixel: {
				enabled: false,
				size: 1.5,
				palette: "endesga32",
				outline: true
			},
			buildings: "kr",
			fov: null,
			view: "tilt",
			buildings3d: true,
			shops: true
		},
		city: {
			enabled: false,
			heritage: false,
			zoomOutBasic: false,
			groundTexture: false,
			xray: false,
			tone: "simcity",
			lampPool: 1.4,
			life: {
				cars: true,
				crossings: true,
				units: null
			},
			landmarks: "tower",
			pack: SEOUL_CITY_STYLE,
			lowRise: {
				maxHeightM: 0,
				zoom: [17, 17.5]
			}
		},
		park: {
			enabled: false,
			towerM: 150,
			style: PARK_DEFAULTS,
			landmarkRides: []
		},
		track: {
			kind: "ground",
			platform: "ribbon",
			platformHideZoom: null
		},
		trains: {
			look: "commuter",
			body: "wide",
			predictStops: 3,
			timeWarp: false,
			farCars: null,
			carFit: null,
			units: {
				lead: "siegeTank",
				rest: "siegeTank"
			}
		},
		buses: {
			look: "bus",
			size: "screen"
		},
		me: { look: "sprout" },
		sky: {
			units: [],
			everyS: 12,
			maxN: 3,
			altM: 90,
			sizeM: 28,
			speedMps: 45
		},
		sun: {
			light: "map",
			lowHouseM: null
		}
	}
};
export { basic_default as default };
