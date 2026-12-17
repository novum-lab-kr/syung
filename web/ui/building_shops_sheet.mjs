import { Fragment as M, render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
// web/ui/building_shops_sheet.tsx
var ICON_COLOR = {
	cafe: "#a0704a",
	food: "#ee7a35",
	shop: "#4f86d9",
	hospital: "#e0485c",
	pharmacy: "#2f9e6e",
	lodging: "#8a68c8",
	other: "#8b95a1"
};
function ShopIcon({ kind }) {
	const ink = ICON_COLOR[kind] ?? ICON_COLOR.other;
	return /* @__PURE__ */ a("svg", {
		class: "bshop-ic",
		viewBox: "3 3 10 10",
		"aria-hidden": "true",
		children: /* @__PURE__ */ a("g", {
			fill: "none",
			stroke: ink,
			"stroke-width": "1.3",
			"stroke-linecap": "round",
			"stroke-linejoin": "round",
			children: (() => {
				if (kind === "cafe") return /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("path", {
					d: "M3.5 4.5h7v5a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2z",
					fill: ink
				}), /* @__PURE__ */ a("path", { d: "M10.6 5.6a1.9 1.9 0 0 1 0 3.8" })] });
				if (kind === "food") return /* @__PURE__ */ a("path", { d: "M5.5 3.5v9M4 3.5v3h3v-3M10.5 12.5v-9q2 2 0 5" });
				if (kind === "shop") return /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("rect", {
					x: "4",
					y: "6.5",
					width: "8",
					height: "6",
					rx: "1",
					fill: ink,
					stroke: "none"
				}), /* @__PURE__ */ a("path", { d: "M5.8 6.5a2.2 2.2 0 0 1 4.4 0" })] });
				if (kind === "hospital") return /* @__PURE__ */ a("path", {
					d: "M6.5 3.5h3v3h3v3h-3v3h-3v-3h-3v-3h3z",
					fill: ink,
					stroke: "none"
				});
				if (kind === "pharmacy") return /* @__PURE__ */ a("g", {
					transform: "rotate(-45 8 8)",
					children: [/* @__PURE__ */ a("rect", {
						x: "3.2",
						y: "5.8",
						width: "9.6",
						height: "4.4",
						rx: "2.2"
					}), /* @__PURE__ */ a("path", {
						d: "M8 5.8H5.4a2.2 2.2 0 0 0 0 4.4H8z",
						fill: ink
					})]
				});
				if (kind === "lodging") return /* @__PURE__ */ a(M, { children: [
					/* @__PURE__ */ a("path", { d: "M3.7 4.5v7M12.3 9.5v2" }),
					/* @__PURE__ */ a("path", {
						d: "M3.7 7.5h7.1a1.5 1.5 0 0 1 1.5 1.5v1H3.7z",
						fill: ink,
						stroke: "none"
					}),
					/* @__PURE__ */ a("circle", {
						cx: "5.9",
						cy: "5.8",
						r: "1.2",
						fill: ink,
						stroke: "none"
					})
				] });
				return /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("rect", {
					x: "4.5",
					y: "3.5",
					width: "7",
					height: "9",
					fill: ink,
					stroke: "none"
				}), /* @__PURE__ */ a("path", {
					d: "M6 5h1.5v1.5H6zM8.5 5H10v1.5H8.5zM6 7.5h1.5V9H6zM8.5 7.5H10V9H8.5z",
					fill: "var(--paper)",
					stroke: "none"
				})] });
			})()
		})
	});
}
var SCENE_W = 320;
var SCENE_H = 120;
var GROUND = 117;
var FACADE_MAX = 10;
var FLOOR_PX = 7;
var PILLAR_MARK = "슝";
var PILLAR_LINE = "#00A84D";
var WALLS = [
	"--bs-cream",
	"--bs-blue",
	"--bs-pink",
	"--bs-mint",
	"--bs-coral"
];
var paint = (name) => `var(${name})`;
function Block({ left, width, height, wall, far, kind }) {
	const top = GROUND - height, rows = Math.max(0, Math.ceil((height - 16) / 8)), cols = Math.max(0, Math.floor((width - 4) / 10));
	return /* @__PURE__ */ a(M, { children: [
		/* @__PURE__ */ a("rect", {
			x: left,
			y: top,
			width,
			height: height + 6,
			rx: "4",
			fill: paint(wall)
		}),
		Array.from({ length: rows }, (_, row) => kind === 1 ? /* @__PURE__ */ a("rect", {
			x: left + 4,
			y: top + 6 + row * 8,
			width: width - 8,
			height: "3.4",
			rx: "1.5",
			fill: paint("--bs-glass")
		}) : Array.from({ length: cols }, (_, col) => /* @__PURE__ */ a("rect", {
			x: left + 5 + col * 10,
			y: top + 6 + row * 8,
			width: "6",
			height: "4",
			rx: "1.2",
			fill: paint("--bs-win")
		}))),
		kind === 2 ? /* @__PURE__ */ a("rect", {
			x: left + width - 14,
			y: top - 7,
			width: "9",
			height: "7",
			rx: "2",
			fill: paint("--bs-roof")
		}) : null,
		kind === 1 ? /* @__PURE__ */ a("path", {
			d: `M${left + width / 2} ${top}v-10`,
			stroke: paint("--bs-roof"),
			"stroke-width": "2",
			"stroke-linecap": "round"
		}) : null,
		far ? /* @__PURE__ */ a("rect", {
			x: left,
			y: top,
			width,
			height: height + 6,
			rx: "4",
			fill: paint("--bs-shade")
		}) : null
	] });
}
function Row({ widths, heights, far, gap, offset }) {
	const blocks = [];
	for (let left = -6 + offset, index = 0; left < SCENE_W; index++) {
		const width = widths[index % widths.length];
		blocks.push({
			left,
			width,
			height: heights[index % heights.length],
			wall: WALLS[(index * 2 + (far ? 1 : 0)) % WALLS.length],
			kind: index % 3
		});
		left += width + gap;
	}
	return /* @__PURE__ */ a(M, { children: blocks.map((block) => /* @__PURE__ */ a(Block, {
		...block,
		far
	})) });
}
var Face = ({ d, fill }) => /* @__PURE__ */ a("path", {
	d,
	fill,
	stroke: fill,
	"stroke-width": "1.6",
	"stroke-linejoin": "round"
});
var Shaded = ({ d, wall, over }) => /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a(Face, {
	d,
	fill: paint(wall)
}), /* @__PURE__ */ a(Face, {
	d,
	fill: paint(over)
})] });
function Apartment({ floors, left, base }) {
	const width = 44, height = floors * FLOOR_PX + 4, depth = 14, top = base - height, rise = depth * .55, wall = "--bs-mint", side = 8;
	return /* @__PURE__ */ a(M, { children: [
		/* @__PURE__ */ a(Shaded, {
			d: `M${left + width} ${base}V${top}l${depth} -${rise}V${base - rise}z`,
			wall,
			over: "--bs-shade"
		}),
		/* @__PURE__ */ a(Face, {
			d: `M${left} ${base}V${top}h${width}V${base}z`,
			fill: paint(wall)
		}),
		/* @__PURE__ */ a(Shaded, {
			d: `M${left} ${top}l${depth} -${rise}h${width}l-${depth} ${rise}z`,
			wall,
			over: "--bs-lit"
		}),
		Array.from({ length: floors - 1 }, (_, row) => /* @__PURE__ */ a(M, { children: [[
			0,
			1,
			2
		].map((col) => /* @__PURE__ */ a("rect", {
			x: left + 6 + col * 12.5,
			y: top + 5 + row * FLOOR_PX,
			width: "7.5",
			height: "4.4",
			rx: "1.2",
			fill: paint("--bs-win")
		})), /* @__PURE__ */ a("path", {
			d: `M${left + width + 3} ${top + 5 + row * FLOOR_PX}l${side} -${side * .55}v3.6l-${side} ${side * .55}z`,
			fill: paint("--bs-win"),
			opacity: ".55"
		})] })),
		/* @__PURE__ */ a("rect", {
			x: left + 26,
			y: top - 15,
			width: "11",
			height: "9",
			rx: "2",
			fill: paint("--bs-roof")
		}),
		/* @__PURE__ */ a("rect", {
			x: left - 1,
			y: base - 11,
			width: 46,
			height: "4.5",
			rx: "1.5",
			fill: paint("--bs-red")
		}),
		/* @__PURE__ */ a("rect", {
			x: left + 4,
			y: base - 5.5,
			width: "20",
			height: "4",
			rx: "1",
			fill: paint("--bs-win")
		}),
		/* @__PURE__ */ a("rect", {
			x: left + width - 11,
			y: base - 6.5,
			width: "7",
			height: "6.5",
			rx: "1",
			fill: paint("--bs-door")
		})
	] });
}
function Pillar({ left, base }) {
	const side = 15, tall = 36, dx = 5, dy = 3, split = base - tall * .38, top = base - tall;
	const sideGrey = `M${left + side} ${base}V${split}l${dx} -${dy}V${base - dy}z`, sideColor = `M${left + side} ${split}V${top}l${dx} -${dy}V${split - dy}z`;
	const lid = `M${left} ${top}l${dx} -${dy}h${side}l-${dx} ${dy}z`;
	return /* @__PURE__ */ a(M, { children: [
		/* @__PURE__ */ a("path", {
			d: sideGrey,
			fill: paint("--bs-grey")
		}),
		/* @__PURE__ */ a("path", {
			d: sideGrey,
			fill: paint("--bs-shade")
		}),
		/* @__PURE__ */ a("path", {
			d: sideColor,
			fill: PILLAR_LINE
		}),
		/* @__PURE__ */ a("path", {
			d: sideColor,
			fill: paint("--bs-shade")
		}),
		/* @__PURE__ */ a("path", {
			d: `M${left} ${base}V${split}h${side}V${base}z`,
			fill: paint("--bs-grey")
		}),
		/* @__PURE__ */ a("path", {
			d: `M${left} ${split}V${top}h${side}V${split}z`,
			fill: PILLAR_LINE
		}),
		/* @__PURE__ */ a("path", {
			d: lid,
			fill: PILLAR_LINE
		}),
		/* @__PURE__ */ a("path", {
			d: lid,
			fill: paint("--bs-lit")
		}),
		/* @__PURE__ */ a("text", {
			x: left + side / 2,
			y: top + tall * .42,
			"text-anchor": "middle",
			"font-weight": "800",
			"font-size": "11",
			fill: "#fff",
			children: PILLAR_MARK
		})
	] });
}
var Tree = ({ left, base }) => /* @__PURE__ */ a(M, { children: [
	/* @__PURE__ */ a("rect", {
		x: left - 1.5,
		y: base - 12,
		width: "3",
		height: "12",
		rx: "1",
		fill: paint("--bs-trunk")
	}),
	/* @__PURE__ */ a("ellipse", {
		cx: left,
		cy: base - 18,
		rx: "9",
		ry: "10",
		fill: paint("--bs-leaf")
	}),
	/* @__PURE__ */ a("path", {
		d: `M${left} ${base - 28}a9 10 0 0 1 0 20z`,
		fill: paint("--bs-shade")
	}),
	/* @__PURE__ */ a("ellipse", {
		cx: left - 3,
		cy: base - 22,
		rx: "3.5",
		ry: "3",
		fill: paint("--bs-leaf2")
	})
] });
function Scene({ floors }) {
	const box = `0 0 ${SCENE_W} ${SCENE_H}`;
	return /* @__PURE__ */ a("span", {
		class: "bshop-art",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ a("svg", {
			class: "bshop-scene",
			viewBox: box,
			preserveAspectRatio: "xMaxYMax slice",
			children: [
				/* @__PURE__ */ a(Row, {
					widths: [
						30,
						24,
						34,
						26
					],
					heights: [
						96,
						80,
						104,
						88
					],
					far: true,
					gap: 3,
					offset: 4
				}),
				/* @__PURE__ */ a(Row, {
					widths: [
						28,
						36,
						24
					],
					heights: [
						44,
						58,
						36
					],
					far: false,
					gap: 5,
					offset: 0
				}),
				/* @__PURE__ */ a("rect", {
					x: "0",
					y: GROUND,
					width: SCENE_W,
					height: SCENE_H - GROUND,
					fill: paint("--bs-walk")
				})
			]
		}), /* @__PURE__ */ a("svg", {
			viewBox: box,
			preserveAspectRatio: "xMaxYMax slice",
			children: /* @__PURE__ */ a("g", {
				transform: `translate(${SCENE_W - 112} 15)`,
				children: [
					floors > 0 ? /* @__PURE__ */ a(Apartment, {
						floors: Math.min(floors, FACADE_MAX),
						left: 20,
						base: 102
					}) : null,
					/* @__PURE__ */ a(Pillar, {
						left: floors > 0 ? -2 : 40,
						base: 103
					}),
					/* @__PURE__ */ a(Tree, {
						left: 86,
						base: 103
					})
				]
			})
		})]
	});
}
function Header({ view }) {
	return /* @__PURE__ */ a("div", {
		class: "bshop-head",
		children: [/* @__PURE__ */ a("div", {
			class: "bshop-head-text",
			children: [/* @__PURE__ */ a("div", {
				class: "tp-dest",
				children: view.title
			}), view.sub ? /* @__PURE__ */ a("div", {
				class: "tp-now",
				children: view.sub
			}) : null]
		}), /* @__PURE__ */ a(Scene, { floors: view.floors })]
	});
}
function BuildingShops({ view }) {
	return /* @__PURE__ */ a("div", {
		class: "train-inspect bshop-sheet",
		children: [/* @__PURE__ */ a(Header, { view }), view.groups.map((group) => /* @__PURE__ */ a("section", {
			class: "bshop-group",
			children: [group.label ? /* @__PURE__ */ a("h3", {
				class: "bshop-level",
				children: group.label
			}) : null, /* @__PURE__ */ a("ul", {
				class: "bshop",
				children: group.shops.map((shop) => /* @__PURE__ */ a("li", {
					style: `--k:${ICON_COLOR[shop.icon] ?? ICON_COLOR.other}`,
					children: [/* @__PURE__ */ a("span", {
						class: "bshop-text",
						children: [/* @__PURE__ */ a("span", {
							class: "bshop-main",
							children: [/* @__PURE__ */ a("b", {
								class: "bshop-name",
								children: shop.name
							}), shop.floors.length > 1 ? /* @__PURE__ */ a("span", {
								class: "bshop-floor",
								children: shop.floors.join(" · ")
							}) : null]
						}), shop.branch ? /* @__PURE__ */ a("span", {
							class: "bshop-branch",
							children: shop.branch
						}) : null]
					}), /* @__PURE__ */ a(ShopIcon, { kind: shop.icon })]
				}))
			})]
		}))]
	});
}
var drawBuildingShops = (body, view) => K(/* @__PURE__ */ a(BuildingShops, { view }), body);
var clearBuildingShops = (body) => K(null, body);
export { clearBuildingShops, drawBuildingShops };
