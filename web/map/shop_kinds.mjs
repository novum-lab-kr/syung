import { tr } from "../i18n/index.mjs";
// web/map/shop_kinds.mts
var SHOP_KINDS = [
	{
		id: "food",
		name: tr("음식점")
	},
	{
		id: "cafe",
		name: tr("카페")
	},
	{
		id: "bar",
		name: tr("술집")
	},
	{
		id: "conv",
		name: tr("편의점")
	},
	{
		id: "clothes",
		name: tr("옷")
	},
	{
		id: "shop",
		name: tr("쇼핑")
	},
	{
		id: "beauty",
		name: tr("미용")
	},
	{
		id: "hospital",
		name: tr("병원")
	},
	{
		id: "pharmacy",
		name: tr("약국")
	},
	{
		id: "gym",
		name: tr("운동")
	},
	{
		id: "edu",
		name: tr("학원")
	},
	{
		id: "bank",
		name: tr("은행")
	},
	{
		id: "estate",
		name: tr("부동산")
	},
	{
		id: "lodging",
		name: tr("숙박")
	}
];
var SHOP_COLOR = {
	food: "#ee7a35",
	cafe: "#a0704a",
	bar: "#d09000",
	conv: "#1b9fbd",
	clothes: "#5868d8",
	shop: "#4f86d9",
	beauty: "#e56aa6",
	hospital: "#e0485c",
	pharmacy: "#2f9e6e",
	gym: "#34465a",
	edu: "#7a9a2c",
	bank: "#2f5597",
	estate: "#5c7f8c",
	lodging: "#8a68c8",
	other: "#8b95a1"
};
var round = (x, y, radius) => `M${x - radius} ${y}a${radius} ${radius} 0 1 0 ${radius * 2} 0a${radius} ${radius} 0 1 0 ${-radius * 2} 0z`;
var rect = (x, y, width, height) => `M${x} ${y}h${width}v${height}h${-width}z`;
var SHOP_GLYPH = {
	cafe: [{
		d: "M-4.5 -3.5h7v5a2 2 0 0 1 -2 2h-3a2 2 0 0 1 -2 -2z",
		fill: true
	}, { d: "M2.6 -2.4a1.9 1.9 0 0 1 0 3.8" }],
	food: [{ d: "M-2.5 -4.5v9M-4 -4.5v3h3v-3M2.5 4.5v-9Q4.5 -2.5 2.5 .5" }],
	shop: [{
		d: "M-3 -1.5h6a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-6a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1z",
		fill: true
	}, { d: "M-2.2 -1.5a2.2 2.2 0 0 1 4.4 0" }],
	hospital: [{
		d: rect(-1.5, -4.5, 3, 9) + rect(-4.5, -1.5, 3, 3) + rect(1.5, -1.5, 3, 3),
		fill: true
	}],
	pharmacy: [{ d: "M1.84 -4.95a2.2 2.2 0 0 1 3.11 3.11l-6.79 6.79a2.2 2.2 0 0 1 -3.11 -3.11z" }, {
		d: "M-1.56 -1.56l3.12 3.12l-3.4 3.39a2.2 2.2 0 0 1 -3.11 -3.11z",
		fill: true
	}],
	lodging: [{ d: "M-4.5 -3.5v7M4.5 1.5v2" }, {
		d: "M-4.5 -.5h7.5a1.5 1.5 0 0 1 1.5 1.5v1h-9z" + round(-2.3, -2.2, 1.2),
		fill: true
	}],
	bar: [
		{
			d: "M-3 -3h4a1 1 0 0 1 1 1v5.5a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-5.5a1 1 0 0 1 1 -1z",
			fill: true
		},
		{ d: "M2 -1.6a2.1 2.1 0 0 1 0 4.2" },
		{
			d: round(-3, -3.2, 1.4),
			fill: true
		},
		{
			d: round(-1, -3.2, 1.4),
			fill: true
		},
		{
			d: round(1, -3.2, 1.4),
			fill: true
		}
	],
	conv: [{
		text: "24",
		size: 6.6
	}],
	clothes: [{
		d: "M-1.8 -4L-5 -2L-3.8 .4L-2.8 0V4.3H2.8V0L3.8 .4L5 -2L1.8 -4L0 -2.6z",
		fill: true
	}],
	beauty: [{ d: round(-2.6, 3, 1.5) + round(2.6, 3, 1.5) + "M-1.8 1.8L2.6 -4.5M1.8 1.8L-2.6 -4.5" }],
	gym: [{
		d: rect(-3, -.7, 6, 1.4) + rect(-4.1, -3.5, 1.8, 7) + rect(2.3, -3.5, 1.8, 7) + rect(-5.6, -2, 1.2, 4) + rect(4.4, -2, 1.2, 4),
		fill: true
	}],
	edu: [{
		d: "M0 -4L5.2 -1.4L0 1.2L-5.2 -1.4z",
		fill: true
	}, { d: "M-3 .6V2.8L0 4L3 2.8V.6" }],
	bank: [{
		text: "₩",
		size: 8.5
	}],
	estate: [{
		d: "M0 -4.8L5 -.4H3.6V4H1.1V1H-1.1V4H-3.6V-.4H-5z",
		fill: true
	}],
	other: [{
		d: "M-3.5 -4.5h7v9h-7zM-2 -3v1.5h1.5v-1.5zM.5 -3v1.5h1.5v-1.5zM-2 -.5v1.5h1.5v-1.5zM.5 -.5v1.5h1.5v-1.5z",
		fill: true
	}]
};
var SHOP_RULES = [
	[
		6,
		[
			"I21201",
			"I21001",
			"I21008"
		],
		"cafe"
	],
	[
		6,
		["G21501"],
		"pharmacy"
	],
	[
		6,
		["G20405"],
		"conv"
	],
	[
		6,
		["P10601", "P10603"],
		"gym"
	],
	[
		4,
		["Q101", "Q102"],
		"hospital"
	],
	[
		4,
		["S207"],
		"beauty"
	],
	[
		4,
		["G209"],
		"clothes"
	],
	[
		4,
		["R103"],
		"gym"
	],
	[
		4,
		["I211"],
		"bar"
	],
	[
		2,
		["P1"],
		"edu"
	],
	[
		2,
		["L1"],
		"estate"
	]
];
var CAT_KIND = [
	["I1", "lodging"],
	["I2", "food"],
	["G2", "shop"]
];
function shopIcon(props) {
	const code = typeof props.kind === "string" ? props.kind : "";
	return SHOP_RULES.find(([size, codes]) => codes.includes(code.slice(0, size)))?.[2] ?? CAT_KIND.find(([cat]) => cat === props.cat)?.[1] ?? "other";
}
var CODE = [
	"coalesce",
	["get", "kind"],
	""
];
var SHOP_ICON_EXPR = [
	"case",
	...SHOP_RULES.flatMap(([size, codes, kind]) => [[
		"in",
		[
			"slice",
			CODE,
			0,
			size
		],
		["literal", codes]
	], kind]),
	...CAT_KIND.flatMap(([cat, kind]) => [[
		"==",
		["get", "cat"],
		cat
	], kind]),
	"other"
];
var OSM_SUB = {
	convenience: "conv",
	estate_agent: "estate",
	beauty: "beauty"
};
var OSM_CLASS = [
	["cafe", [
		"cafe",
		"bakery",
		"ice_cream"
	]],
	["food", ["restaurant", "fast_food"]],
	["bar", ["bar", "beer"]],
	["beauty", ["hairdresser"]],
	["clothes", ["clothing_store", "shoe"]],
	["bank", ["bank"]],
	["shop", [
		"shop",
		"grocery",
		"convenience",
		"butcher",
		"alcohol_shop",
		"jewelry",
		"furniture",
		"florist",
		"hardware",
		"mobile_phone",
		"music",
		"optician",
		"toys",
		"books",
		"gift",
		"electronics",
		"sports",
		"cosmetics"
	]],
	["hospital", [
		"hospital",
		"doctors",
		"dentist"
	]],
	["pharmacy", ["pharmacy"]],
	["lodging", ["lodging"]]
];
function osmKind(cls, sub) {
	return (typeof sub === "string" && Object.hasOwn(OSM_SUB, sub) ? OSM_SUB[sub] : void 0) ?? OSM_CLASS.find(([, classes]) => classes.includes(String(cls)))?.[0] ?? "other";
}
var OSM_ICON_EXPR = [
	"match",
	[
		"coalesce",
		["get", "subclass"],
		""
	],
	...Object.entries(OSM_SUB).flat(),
	[
		"match",
		[
			"coalesce",
			["get", "class"],
			""
		],
		...OSM_CLASS.flatMap(([kind, classes]) => [[...classes], kind]),
		"other"
	]
];
export { OSM_ICON_EXPR, SHOP_COLOR, SHOP_GLYPH, SHOP_ICON_EXPR, SHOP_KINDS, osmKind, shopIcon };
