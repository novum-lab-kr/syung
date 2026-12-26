// web/modes/retro/village.mts
function shade(colors, factor) {
	return colors.map((hex) => "#" + [
		1,
		3,
		5
	].map((at) => Math.round(parseInt(hex.slice(at, at + 2), 16) * factor).toString(16).padStart(2, "0")).join(""));
}
var dayNight = (colors, factor) => ({
	light: [...colors],
	dark: shade(colors, factor)
});
var NIGHT = .55;
var CREAM = dayNight([
	"#EAD4AA",
	"#EAD4AA",
	"#E8B796"
], NIGHT);
var CLAY = dayNight([
	"#E8B796",
	"#E4A672",
	"#EAD4AA"
], NIGHT);
var ROOFS = dayNight([
	"#BE4A2F",
	"#A22633",
	"#D77643"
], .5);
var GLASS = dayNight([
	"#124E89",
	"#124E89",
	"#3A4466"
], .45);
var LIT = [
	"#FFC043",
	"#FFB238",
	"#FFD98A"
];
var family = (wall) => ({
	wall,
	glass: GLASS,
	roof: ROOFS,
	facade: {
		pattern: "regular-grid",
		windowRatio: [.56, .56],
		reflectionScale: 0,
		bayM: 9
	}
});
var roof = {
	variants: ROOFS,
	variantWeights: [
		.5,
		.3,
		.2
	],
	flat: {
		light: "#BE4A2F",
		dark: "#5f2518"
	},
	pitched: {
		probability: 1,
		maxHeightM: 400,
		areaM2: [30, 12e3],
		riseMaxM: 16,
		riseHeightRatio: .45,
		boxFit: 1.35,
		colors: ROOFS,
		weights: [
			.5,
			.3,
			.2
		]
	}
};
var night = {
	litRatio: .55,
	groundFloorLitRatio: .7,
	temperatureWeights: [
		.6,
		.3,
		.1
	]
};
var VILLAGE_DELTA = {
	village: { squeeze: {
		aboveM: 22,
		ratio: .25
	} },
	ground: {
		texture: {
			size: 192,
			pixelRatio: 1,
			blotch: 0,
			grain: 0,
			crumbs: 0,
			pebbles: 0,
			dot: 3
		},
		light: {
			base: "#63C74D",
			residential: "#63C74D",
			commercial: "#63C74D",
			retail: "#EAD4AA",
			industrial: "#C28569",
			civic: "#63C74D",
			hospital: "#63C74D",
			sidewalk: "#B86F50"
		},
		dark: {
			base: "#2f5c34",
			residential: "#2f5c34",
			commercial: "#2f5c34",
			retail: "#6b5b48",
			industrial: "#51382c",
			civic: "#2f5c34",
			hospital: "#2f5c34",
			sidewalk: "#4d3230"
		}
	},
	roads: {
		classes: {
			motorway: { colors: {
				light: "#B86F50",
				dark: "#4d3230"
			} },
			primary: { colors: {
				light: "#E4A672",
				dark: "#65483a"
			} },
			secondary: { colors: {
				light: "#E4A672",
				dark: "#65483a"
			} },
			tertiary: { colors: {
				light: "#E4A672",
				dark: "#65483a"
			} },
			minor: { colors: {
				light: "#E8B796",
				dark: "#6b5043"
			} },
			service: { colors: {
				light: "#E8B796",
				dark: "#6b5043"
			} }
		},
		lane: { colors: {
			light: "#EAD4AA",
			dark: "#8a7458"
		} },
		centerLine: { colors: {
			light: "#EAD4AA",
			dark: "#8a7458"
		} }
	},
	classification: { mergedLowrise: { areaGreaterThanM2: 1e6 } },
	signs: { minHeightM: 9999 },
	xray: {
		alpha: .1,
		edgeAlpha: .35
	},
	buildingDefaults: {
		floorsPerWindowRow: 3,
		equipment: { minHeightM: 9999 },
		glass: {
			light: "#124E89",
			dark: "#0c2747"
		},
		waterproofRoof: { colors: {
			light: "#A22633",
			dark: "#51131a"
		} },
		litWindows: {
			colors: LIT,
			emission: .95,
			groundFloorEmission: 1,
			floorProbabilityMultiplier: [.9, 1.1]
		}
	},
	facadeFaces: { windowScale: {
		house: 1,
		apartment: 1,
		shop: 1,
		office: 1,
		industrial: 1,
		civic: 1
	} },
	buildings: {
		house: {
			floorM: 5,
			bayM: 6,
			windowRatio: [.54, .54],
			pattern: "regular-grid",
			roof,
			night
		},
		apartment: {
			floorM: 9,
			bayM: 9,
			windowRatio: [.54, .54],
			pattern: "regular-grid",
			roof,
			night
		},
		shop: {
			floorM: 8,
			bayM: 8,
			windowRatio: [.56, .56],
			pattern: "regular-grid",
			roof,
			night
		},
		office: {
			articulation: null,
			setback: null,
			floorM: 10,
			bayM: 9,
			windowRatio: [.56, .56],
			pattern: "regular-grid",
			roof,
			night: {
				...night,
				windowRatio: null,
				brightnessTiers: null,
				maxContiguousLitBays: 0,
				emission: .95,
				groundFloorEmission: 1,
				floorProbabilityMultiplier: [.9, 1.1]
			}
		},
		industrial: {
			floorM: 9,
			bayM: 10,
			windowRatio: [.5, .5],
			pattern: "regular-grid",
			roof,
			night
		},
		civic: {
			floorM: 9,
			bayM: 9,
			windowRatio: [.54, .54],
			pattern: "regular-grid",
			roof,
			night: {
				...night,
				landuseLitRatio: { hospital: .6 }
			}
		}
	},
	materialFamilies: {
		navyGlass: family(CREAM),
		silverGlass: family(CREAM),
		blueGlass: family(CLAY),
		ivoryStone: family(CREAM),
		warmStone: family(CLAY),
		redBrick: family(CLAY),
		paintedConcrete: family(CREAM),
		plaster: family(CREAM),
		galvanizedMetal: family(CLAY)
	},
	props: {
		toy: {
			tree: 2.1,
			upright: false,
			car: 1.35,
			far: {
				zoom: [15.6, 16.4],
				grow: 2,
				leaf: "#3E8948",
				trunk: "#B86F50"
			}
		},
		trees: {
			colors: {
				light: [
					"#265C42",
					"#3E8948",
					"#3E8948"
				],
				dark: [
					"#16362a",
					"#235033",
					"#235033"
				]
			},
			trunk: {
				light: "#733E39",
				dark: "#3E2731"
			},
			maxVisible: {
				desktop: 900,
				phone: 260
			}
		},
		lamps: {
			heightM: 8,
			armM: 1.6,
			poleDiameterM: .5,
			light: "#FFC860",
			poolRadiusM: 4
		},
		vehicles: { maxVisible: {
			desktop: 200,
			phone: 70
		} },
		people: {
			heightM: 2.6,
			shoulderM: .8,
			maxVisible: {
				desktop: 110,
				phone: 35
			}
		}
	},
	night: {
		ground: { downtown: null },
		lights: {
			litRatioMul: 1.15,
			litRatioMax: .85,
			emissionMul: 1.6,
			moon: {
				color: "#C9C3D8",
				k: .85,
				roofK: .9
			},
			street: {
				color: "#FFB860",
				strength: 2,
				heightM: 5
			},
			lampPool: {
				opacity: .42,
				radiusMul: 3,
				lod: [14.2, 14.8]
			}
		}
	}
};
export { VILLAGE_DELTA };
