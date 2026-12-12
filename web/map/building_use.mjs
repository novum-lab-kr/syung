// web/map/building_use.mts
var USE_GROUPS = [
	"apt",
	"villa",
	"house",
	"shop",
	"public",
	"factory"
];
var BY_PREFIX = {
	"01": "house",
	"03": "shop",
	"04": "shop",
	"07": "shop",
	"14": "shop",
	"15": "shop",
	"16": "shop",
	Z3: "shop",
	Z6: "shop",
	"05": "public",
	"06": "public",
	"08": "public",
	"09": "public",
	"10": "public",
	"11": "public",
	"12": "public",
	"13": "public",
	"23": "public",
	"24": "public",
	"26": "public",
	"27": "public",
	"29": "public",
	Z5: "public",
	Z8: "public",
	Z9: "public",
	"17": "factory",
	"18": "factory",
	"19": "factory",
	"20": "factory",
	"21": "factory",
	"22": "factory",
	"25": "factory"
};
function useGroup(use, floors) {
	if (typeof use !== "string" || use.length < 2) return null;
	const prefix = use.slice(0, 2);
	if (prefix === "02") return typeof floors === "number" && floors >= 6 ? "apt" : "villa";
	return BY_PREFIX[prefix] ?? null;
}
function useColorExpr(colors, fallback) {
	const prefix = [
		"slice",
		[
			"coalesce",
			["get", "use"],
			""
		],
		0,
		2
	];
	const floors = [
		"coalesce",
		["get", "floors"],
		0
	];
	const byGroup = (group) => Object.keys(BY_PREFIX).filter((key) => BY_PREFIX[key] === group);
	const variant = (group) => {
		const list = colors.groups[group] ?? [];
		if (list.length < 2) return list[0] ?? fallback;
		const arms = [];
		list.forEach((color, index) => {
			if (index) arms.push(index, color);
		});
		return [
			"match",
			[
				"%",
				floors,
				list.length
			],
			...arms,
			list[0]
		];
	};
	return [
		"case",
		[
			"==",
			prefix,
			"02"
		],
		[
			"case",
			[
				">=",
				floors,
				6
			],
			variant("apt"),
			variant("villa")
		],
		[
			"in",
			prefix,
			["literal", byGroup("house")]
		],
		variant("house"),
		[
			"in",
			prefix,
			["literal", byGroup("shop")]
		],
		[
			"case",
			[
				">=",
				floors,
				7
			],
			colors.office,
			variant("shop")
		],
		[
			"in",
			prefix,
			["literal", byGroup("public")]
		],
		variant("public"),
		[
			"in",
			prefix,
			["literal", byGroup("factory")]
		],
		variant("factory"),
		fallback
	];
}
export { USE_GROUPS, useColorExpr, useGroup };
