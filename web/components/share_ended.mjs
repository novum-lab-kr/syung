import { tr } from "../i18n/index.mjs";
import { render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
// web/components/share_ended.tsx
function StoreLogo({ store }) {
	if (store === "ios") return /* @__PURE__ */ a("svg", {
		class: "se-badge-logo",
		viewBox: "0 0 24 24",
		"aria-hidden": "true",
		children: /* @__PURE__ */ a("path", {
			fill: "currentColor",
			d: "M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"
		})
	});
	return /* @__PURE__ */ a("svg", {
		class: "se-badge-logo",
		viewBox: "0 0 24 24",
		"aria-hidden": "true",
		children: [
			/* @__PURE__ */ a("path", {
				fill: "#00a0ff",
				d: "M1.337.924a1.486 1.486 0 0 0-.112.568v21.017c0 .217.045.419.124.6l11.155-11.087z"
			}),
			/* @__PURE__ */ a("path", {
				fill: "#00f076",
				d: "M13.544 10.989l3.258-3.238L3.45.195a1.466 1.466 0 0 0-.946-.179z"
			}),
			/* @__PURE__ */ a("path", {
				fill: "#ffd500",
				d: "M22.018 13.298l-3.919 2.218-3.515-3.493 3.543-3.521 3.891 2.202a1.49 1.49 0 0 1 0 2.594z"
			}),
			/* @__PURE__ */ a("path", {
				fill: "#f43249",
				d: "M13.544 13.056l-11 10.933c.298.036.612-.016.906-.183l13.324-7.54z"
			})
		]
	});
}
var STORE_NAME = {
	ios: "App Store",
	android: "Google Play"
};
function Get({ view }) {
	return /* @__PURE__ */ a("div", {
		class: "se-get",
		children: [view.soon && /* @__PURE__ */ a("p", {
			class: "se-soon",
			children: view.soon
		}), /* @__PURE__ */ a("div", {
			class: "se-get-row",
			children: [view.stores.map((link) => /* @__PURE__ */ a("a", {
				class: "se-badge",
				href: link.href,
				target: "_blank",
				rel: "noopener",
				"aria-label": link.label,
				children: [/* @__PURE__ */ a(StoreLogo, { store: link.store }), /* @__PURE__ */ a("span", {
					class: "se-badge-words",
					children: [/* @__PURE__ */ a("small", { children: tr("슝 앱 받기") }), /* @__PURE__ */ a("b", { children: STORE_NAME[link.store] })]
				})]
			}, link.href)), /* @__PURE__ */ a("a", {
				class: "se-web",
				href: view.web.href,
				children: [/* @__PURE__ */ a("svg", {
					viewBox: "0 0 24 24",
					"aria-hidden": "true",
					fill: "none",
					stroke: "currentColor",
					"stroke-width": "2",
					"stroke-linecap": "round",
					"stroke-linejoin": "round",
					children: [/* @__PURE__ */ a("path", { d: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z" }), /* @__PURE__ */ a("path", { d: "M9 4v14M15 6v14" })]
				}), view.web.label]
			})]
		})]
	});
}
function Crayon() {
	return /* @__PURE__ */ a("svg", {
		class: "se-defs",
		width: "0",
		height: "0",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ a("filter", {
			id: "se-crayon",
			x: "-20%",
			y: "-20%",
			width: "140%",
			height: "140%",
			children: [
				/* @__PURE__ */ a("feTurbulence", {
					type: "fractalNoise",
					baseFrequency: ".12",
					numOctaves: "2",
					seed: "4",
					result: "wobble"
				}),
				/* @__PURE__ */ a("feDisplacementMap", {
					in: "SourceGraphic",
					in2: "wobble",
					scale: "2.6",
					result: "shape"
				}),
				/* @__PURE__ */ a("feTurbulence", {
					type: "fractalNoise",
					baseFrequency: ".8 .5",
					numOctaves: "2",
					seed: "9"
				}),
				/* @__PURE__ */ a("feColorMatrix", {
					values: "0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.6 2.4",
					result: "grain"
				}),
				/* @__PURE__ */ a("feComposite", {
					in: "shape",
					in2: "grain",
					operator: "in"
				})
			]
		}), /* @__PURE__ */ a("filter", {
			id: "se-crayon-fine",
			x: "-20%",
			y: "-20%",
			width: "140%",
			height: "140%",
			children: [
				/* @__PURE__ */ a("feTurbulence", {
					type: "fractalNoise",
					baseFrequency: ".3",
					numOctaves: "2",
					seed: "4",
					result: "wobble"
				}),
				/* @__PURE__ */ a("feDisplacementMap", {
					in: "SourceGraphic",
					in2: "wobble",
					scale: ".8",
					result: "shape"
				}),
				/* @__PURE__ */ a("feTurbulence", {
					type: "fractalNoise",
					baseFrequency: "1.6 1",
					numOctaves: "2",
					seed: "9"
				}),
				/* @__PURE__ */ a("feColorMatrix", {
					values: "0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.2 2.2",
					result: "grain"
				}),
				/* @__PURE__ */ a("feComposite", {
					in: "shape",
					in2: "grain",
					operator: "in"
				})
			]
		})]
	});
}
function Stopped() {
	return /* @__PURE__ */ a("svg", {
		class: "se-b-line",
		viewBox: "0 0 120 150",
		fill: "none",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: /* @__PURE__ */ a("g", {
			filter: "url(#se-crayon)",
			children: [/* @__PURE__ */ a("path", {
				class: "ink",
				d: "M22 -6V96l-3 6 5 4-4 5 2 5",
				"stroke-width": "4.4"
			}), /* @__PURE__ */ a("g", {
				transform: "translate(22 128) rotate(-28)",
				children: [
					/* @__PURE__ */ a("path", {
						class: "wood",
						d: "M1 0l13-6v12z"
					}),
					/* @__PURE__ */ a("path", {
						class: "lead",
						d: "M0 0l5.5-2.5v5z"
					}),
					/* @__PURE__ */ a("rect", {
						class: "body",
						x: "14",
						y: "-6",
						width: "60",
						height: "12"
					}),
					/* @__PURE__ */ a("path", {
						class: "shade",
						d: "M14 2.5h60"
					}),
					/* @__PURE__ */ a("rect", {
						class: "band",
						x: "74",
						y: "-6",
						width: "8",
						height: "12"
					}),
					/* @__PURE__ */ a("rect", {
						class: "rubber",
						x: "82",
						y: "-6",
						width: "9",
						height: "12",
						rx: "3"
					})
				]
			})]
		})
	});
}
function Marker() {
	return /* @__PURE__ */ a("svg", {
		class: "se-b-marker",
		viewBox: "0 0 200 24",
		preserveAspectRatio: "none",
		fill: "none",
		"stroke-linecap": "round",
		"aria-hidden": "true",
		children: /* @__PURE__ */ a("g", {
			filter: "url(#se-crayon)",
			children: [/* @__PURE__ */ a("path", {
				d: "M4 15C60 11 130 10 196 12",
				"stroke-width": "13"
			}), /* @__PURE__ */ a("path", {
				d: "M10 19C70 17 140 16 190 18",
				"stroke-width": "6",
				opacity: ".6"
			})]
		})
	});
}
var ICON_PATHS = {
	train: [
		"M10 4h12a5 5 0 0 1 5 5v12a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V9a5 5 0 0 1 5-5z",
		"M5 14h22",
		"M11 19.5h.1M21 19.5h.1",
		"M10 24l-3 4M22 24l3 4"
	],
	route: [
		"M7 25c0-6 18-4 18-11",
		"M7 28.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z",
		"M25 14s-5-4-5-7.5a5 5 0 0 1 10 0C30 10 25 14 25 14z"
	],
	ticket: [
		"M4 9h24v4.5a2.5 2.5 0 0 0 0 5V23H4v-4.5a2.5 2.5 0 0 0 0-5z",
		"M21 9.5v13",
		"M8.5 14h8M8.5 18h5"
	]
};
function FeatureIcon({ icon }) {
	return /* @__PURE__ */ a("span", {
		class: "se-b-icon",
		"aria-hidden": "true",
		children: /* @__PURE__ */ a("svg", {
			viewBox: "0 0 32 32",
			fill: "none",
			"stroke-linecap": "round",
			"stroke-linejoin": "round",
			children: /* @__PURE__ */ a("g", {
				filter: "url(#se-crayon-fine)",
				children: ICON_PATHS[icon].map((path) => /* @__PURE__ */ a("path", {
					d: path,
					"stroke-width": "2.2"
				}, path))
			})
		})
	});
}
function Intro({ view }) {
	const { intro } = view;
	return /* @__PURE__ */ a("section", {
		class: "se-b-intro",
		"aria-labelledby": "se-intro",
		children: [
			/* @__PURE__ */ a("div", {
				class: "se-b-hello",
				children: [/* @__PURE__ */ a("div", {
					class: "se-b-hello-words",
					children: [/* @__PURE__ */ a("p", {
						class: "se-b-brand",
						children: [/* @__PURE__ */ a("img", {
							src: "./brand/syung-light.svg",
							alt: "",
							width: "26",
							height: "26"
						}), tr("슝")]
					}), /* @__PURE__ */ a("p", {
						class: "se-b-tag",
						children: [/* @__PURE__ */ a(Marker, {}), /* @__PURE__ */ a("span", { children: intro.tag })]
					})]
				}), /* @__PURE__ */ a("i", {
					class: `se-sprout${view.flip ? " flip" : ""}`,
					"aria-hidden": "true",
					style: `background-image:url("./brand/characters/${view.image}")`
				})]
			}),
			/* @__PURE__ */ a("h2", {
				id: "se-intro",
				class: "se-b-head",
				children: intro.head
			}),
			/* @__PURE__ */ a("ul", {
				class: "se-b-feats",
				children: intro.features.map((feature) => /* @__PURE__ */ a("li", { children: [/* @__PURE__ */ a(FeatureIcon, { icon: feature.icon }), /* @__PURE__ */ a("div", { children: [/* @__PURE__ */ a("h3", { children: feature.title }), /* @__PURE__ */ a("p", { children: feature.body })] })] }, feature.title))
			}),
			/* @__PURE__ */ a(Get, { view })
		]
	});
}
function Notebook({ view }) {
	return /* @__PURE__ */ a("main", {
		class: "se se-b",
		"aria-labelledby": "se-title",
		children: [
			/* @__PURE__ */ a(Crayon, {}),
			/* @__PURE__ */ a("header", {
				class: "se-b-top",
				children: [/* @__PURE__ */ a(Stopped, {}), /* @__PURE__ */ a("div", {
					class: "se-b-note",
					children: [/* @__PURE__ */ a("h1", {
						id: "se-title",
						children: view.title
					}), /* @__PURE__ */ a("p", { children: view.sub })]
				})]
			}),
			/* @__PURE__ */ a(Intro, { view })
		]
	});
}
function drawShareEnded(host, view) {
	K(/* @__PURE__ */ a(Notebook, { view }), host);
}
export { drawShareEnded };
