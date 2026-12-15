// web/modes/basic/palette.mts
var MAP_THEMES = {
	light: {
		bld3d: "#f3f5f7",
		bld3dOpacity: .5,
		krBld3dOpacity: .8,
		krBldOpacity: 1,
		bldName: "#66737a",
		bg: "#edf2f1",
		water: "#cfe0e8",
		park: "#dde8da",
		land: "#e1eadf",
		bld: "#d4dbe1",
		bldLine: "#b3bec7",
		roadCar: "#ffffff",
		roadMajor: "#fff1c2",
		roadCurb: "#b9c4c9",
		roadAlley: "#f3ead8",
		roadAlleyCase: "#d9cdb5",
		walk: "#e2ddd3",
		walkPath: "#d5cebf",
		rail: "#c3cbcf",
		text: "#56656a",
		road: "#7a8589",
		waterText: "#5d8aa3",
		parkText: "#5f8a5a",
		poi: "#8a7f6d",
		halo: "rgba(255,255,255,.9)",
		stationText: "#141414"
	},
	dark: {
		bld3d: "#364650",
		bld3dOpacity: .78,
		krBld3dOpacity: .85,
		krBldOpacity: 1,
		bldName: "#a9b8bd",
		bg: "#10181c",
		water: "#16293a",
		park: "#15241c",
		land: "#15211b",
		bld: "#253038",
		bldLine: "#3a4a54",
		roadCar: "#3a4b54",
		roadMajor: "#55503a",
		roadCurb: "#0a1114",
		roadAlley: "#2e2c25",
		roadAlleyCase: "#16150f",
		walk: "#222a2e",
		walkPath: "#2d373c",
		rail: "#35454d",
		text: "#9aabb1",
		road: "#7f9096",
		waterText: "#6f9bb5",
		parkText: "#6e9a69",
		poi: "#a59a86",
		halo: "rgba(12,19,23,.9)",
		stationText: "#eef3f4"
	}
};
var MAP_COLORS = {
	light: {
		water: "#7cbfe8",
		park: "#9dd487",
		land: "#b3daa0",
		bld: "#e5dac8",
		bld3d: "#ddd0bb",
		bld3dOpacity: .6,
		bg: "#eeeadc",
		rail: "#b9b2c8",
		waterText: "#2f78a8",
		parkText: "#3f8a3a"
	},
	dark: {
		water: "#1a4260",
		park: "#21452c",
		land: "#1e3a28",
		bld: "#262d38",
		bld3d: "#444a5c",
		bld3dOpacity: .78,
		bg: "#141c24",
		rail: "#4a4560",
		waterText: "#7fb4d8",
		parkText: "#7cbf74"
	}
};
var PARK_COLORS = {
	light: {
		blocks: [
			"#eacb80",
			"#e5ae91",
			"#dca2b9",
			"#baaad8",
			"#96c5d8",
			"#abd0ae"
		],
		bg: "#f5eedf",
		park: "#c5ddb3",
		land: "#d8e4c6",
		water: "#afd5de",
		bld: "#dfd2c0",
		shadow: .06,
		light: "#ffffff",
		lightK: .35
	},
	dark: {
		blocks: [
			"#ad9159",
			"#ab7864",
			"#a46c89",
			"#8977ad",
			"#6597ad",
			"#789d7d"
		],
		bg: "#242329",
		park: "#354a39",
		land: "#303d32",
		water: "#2b4c5b",
		bld: "#3b343e",
		shadow: .03,
		light: "#fff1de",
		lightK: .25
	}
};
export { MAP_COLORS, MAP_THEMES, PARK_COLORS };
