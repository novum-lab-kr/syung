import { lineName, tr } from "../i18n/index.mjs";
import { distanceText, inkOn } from "../lib/place-search.mjs";
import { addressLabel, spotWords } from "../lib/place-name.mjs";
import { Fragment as M } from "../npm/preact/dist/preact.mjs";
import { startWhereMotion } from "../lib/where_motion.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { EVENT_PIN } from "./icons.mjs";
import { eventKindColor, eventKindLabel } from "../map/events.mjs";
import { CrowdNowLine } from "./crowd_line.mjs";
// web/components/place_search.tsx
var SEARCH = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	width: "20",
	height: "20",
	"aria-hidden": "true",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2.4",
	"stroke-linecap": "round",
	children: [/* @__PURE__ */ a("circle", {
		cx: "11",
		cy: "11",
		r: "7"
	}), /* @__PURE__ */ a("path", { d: "m16 16 5 5" })]
});
var CLEAR = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	width: "18",
	height: "18",
	"aria-hidden": "true",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2.4",
	"stroke-linecap": "round",
	children: /* @__PURE__ */ a("path", { d: "M6 6l12 12M18 6 6 18" })
});
var PIN = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	width: "22",
	height: "22",
	"aria-hidden": "true",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2",
	"stroke-linejoin": "round",
	children: [/* @__PURE__ */ a("path", { d: "M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" }), /* @__PURE__ */ a("circle", {
		cx: "12",
		cy: "9.5",
		r: "2.4"
	})]
});
var TRAIN = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	width: "22",
	height: "22",
	"aria-hidden": "true",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
	children: [
		/* @__PURE__ */ a("rect", {
			x: "5",
			y: "3.5",
			width: "14",
			height: "14",
			rx: "3.5"
		}),
		/* @__PURE__ */ a("path", { d: "M5 11h14M9 21l2-3.5M15 21l-2-3.5" }),
		/* @__PURE__ */ a("path", { d: "M9 14.5h.01M15 14.5h.01" })
	]
});
var EVENT = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	width: "22",
	height: "22",
	"aria-hidden": "true",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
	children: EVENT_PIN
});
var HERE = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	width: "22",
	height: "22",
	"aria-hidden": "true",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2",
	"stroke-linecap": "round",
	children: [
		/* @__PURE__ */ a("circle", {
			cx: "12",
			cy: "12",
			r: "6.5"
		}),
		/* @__PURE__ */ a("circle", {
			cx: "12",
			cy: "12",
			r: "2"
		}),
		/* @__PURE__ */ a("path", { d: "M12 2.5v3M12 18.500v3M2.500 12h3M18.500 12h3" })
	]
});
var PLACE_SEARCH_LABEL = tr("장소 검색");
var noop = () => {};
function PlaceSearchField({ value = "", label = PLACE_SEARCH_LABEL, onInput = noop, onClear = noop, onEnter = noop, onKey, combo = {} }) {
	return /* @__PURE__ */ a("div", {
		class: "ps-field",
		children: [
			SEARCH,
			/* @__PURE__ */ a("input", {
				id: "placeInput",
				type: "text",
				autocomplete: "off",
				"aria-label": label,
				enterkeyhint: "go",
				placeholder: PLACE_SEARCH_LABEL,
				...combo,
				value,
				onInput: (event) => onInput(event.currentTarget.value),
				onKeyDown: (event) => {
					if (onKey?.(event)) return;
					if (event.key === "Enter" && !event.isComposing) onEnter();
				}
			}),
			value && /* @__PURE__ */ a("button", {
				type: "button",
				class: "ps-clear",
				"aria-label": tr("지우기"),
				onClick: onClear,
				children: CLEAR
			})
		]
	});
}
function marks(text, query) {
	const wanted = text.includes(query) ? query : query.replace(/역$/, ""), at = wanted ? text.indexOf(wanted) : -1;
	return at < 0 ? text : /* @__PURE__ */ a(M, { children: [
		text.slice(0, at),
		/* @__PURE__ */ a("mark", { children: wanted }),
		text.slice(at + wanted.length)
	] });
}
var wordsOf = (hit) => hit.event ? {
	main: hit.name,
	ko: ""
} : spotWords(hit.name, hit, !!hit.lines);
var KoName = ({ ko }) => ko ? /* @__PURE__ */ a(M, { children: [" ", /* @__PURE__ */ a("small", {
	class: "ko-name",
	lang: "ko",
	children: ko
})] }) : null;
var Marked = ({ hit, query }) => {
	const { main, ko } = wordsOf(hit);
	return /* @__PURE__ */ a("span", {
		class: "ps-name",
		children: [/* @__PURE__ */ a("b", { children: marks(main, query) }), ko && /* @__PURE__ */ a(M, { children: [" ", /* @__PURE__ */ a("small", {
			class: "ko-name",
			lang: "ko",
			children: marks(ko, query)
		})] })]
	});
};
var tileOf = (hit) => {
	if (hit.lines) return /* @__PURE__ */ a("span", {
		class: "ps-tile station",
		children: TRAIN
	});
	return hit.event ? /* @__PURE__ */ a("span", {
		class: "ps-tile event",
		style: `--ev:${eventKindColor(hit.event.kind)}`,
		children: EVENT
	}) : /* @__PURE__ */ a("span", {
		class: "ps-tile",
		children: PIN
	});
};
var metresText = (hit) => hit.metres === void 0 ? "" : distanceText(hit.metres);
function SubLine({ hit, query }) {
	if (hit.lines) return /* @__PURE__ */ a(Chips, { hit });
	if (!hit.event) return /* @__PURE__ */ a("small", { children: [addressLabel(hit.address ?? ""), metresText(hit)].filter(Boolean).join(" · ") });
	const parts = [
		{
			text: eventKindLabel(hit.event.kind),
			mark: false
		},
		{
			text: hit.event.venue,
			mark: true
		},
		{
			text: metresText(hit),
			mark: false
		}
	].filter((part) => part.text);
	return /* @__PURE__ */ a("small", { children: parts.map((part, index) => /* @__PURE__ */ a(M, { children: [index > 0 && " · ", part.mark ? marks(part.text, query) : part.text] })) });
}
var Chips = ({ hit }) => /* @__PURE__ */ a("span", {
	class: "ps-chips",
	children: hit.lines.map((line) => /* @__PURE__ */ a("i", {
		style: `--c:${line.color};--t:${inkOn(line.color)}`,
		children: lineName(line.name)
	}))
});
var PlaceRow = ({ hit, query, onPick = noop }) => /* @__PURE__ */ a("button", {
	type: "button",
	class: "ps-row",
	onClick: () => onPick(hit),
	children: [tileOf(hit), /* @__PURE__ */ a("span", {
		class: "ps-text",
		children: [/* @__PURE__ */ a(Marked, {
			hit,
			query
		}), /* @__PURE__ */ a(SubLine, {
			hit,
			query
		})]
	})]
});
var PlaceList = ({ hits, query, onPick, here }) => /* @__PURE__ */ a("ul", {
	class: "ps-list",
	"aria-label": tr("찾은 곳"),
	children: [here && /* @__PURE__ */ a("li", { children: here }), hits.map((hit) => /* @__PURE__ */ a("li", { children: /* @__PURE__ */ a(PlaceRow, {
		hit,
		query,
		...onPick ? { onPick } : {}
	}) }))]
});
var PlaceHereRow = ({ onPick }) => /* @__PURE__ */ a("button", {
	type: "button",
	class: "ps-row",
	onClick: onPick,
	children: [/* @__PURE__ */ a("span", {
		class: "ps-tile",
		children: HERE
	}), /* @__PURE__ */ a("span", {
		class: "ps-text",
		children: /* @__PURE__ */ a("b", { children: tr("내 위치") })
	})]
});
var PlaceMapRow = ({ onPick }) => /* @__PURE__ */ a("button", {
	type: "button",
	class: "ps-row",
	onClick: onPick,
	children: [/* @__PURE__ */ a("span", {
		class: "ps-tile",
		children: PIN
	}), /* @__PURE__ */ a("span", {
		class: "ps-text",
		children: /* @__PURE__ */ a("b", { children: tr("지도에서 고르기") })
	})]
});
var LOGO = /* @__PURE__ */ a("img", {
	src: "./brand/syung-light.svg",
	alt: "",
	width: 47,
	height: 47
});
var stopMotion = null;
var motionRef = (box) => {
	stopMotion?.();
	stopMotion = box ? startWhereMotion(box) : null;
};
var PlaceEmpty = ({ query, failed = false, onRetry }) => /* @__PURE__ */ a("div", {
	class: "ps-empty",
	children: [
		!failed && !query ? /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("div", {
			class: "ps-logo",
			children: LOGO
		}), /* @__PURE__ */ a("div", {
			class: "ps-motion-clip",
			"aria-hidden": "true",
			children: /* @__PURE__ */ a("div", {
				class: "login-motion ps-motion",
				ref: motionRef
			})
		})] }) : LOGO,
		failed && /* @__PURE__ */ a(M, { children: [
			/* @__PURE__ */ a("b", { children: tr("검색하지 못했어요") }),
			/* @__PURE__ */ a("small", { children: tr("잠시 뒤 다시 찾아 보세요") }),
			onRetry && /* @__PURE__ */ a("button", {
				type: "button",
				class: "ps-retry",
				onClick: onRetry,
				children: tr("다시 찾기")
			})
		] }),
		!failed && query && /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("b", { children: tr("찾는 곳이 없어요") }), /* @__PURE__ */ a("small", { children: tr("「{query}」 대신 다른 이름으로 찾아 보세요", { query }) })] }),
		!failed && !query && /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("b", { children: tr("어디든 슝!") }), /* @__PURE__ */ a("small", { children: tr("가는 길은 슝이 함께해요") })] })
	]
});
var MIN_ASK = 2;
var PlaceSearch = ({ title = tr("어디로 갈까요?"), query = "", hits = [], failed = false, pending = false, notice = "", onPick, onRetry, here, children }) => {
	const wanted = query.trim(), listed = hits.length > 0 || !!here;
	return /* @__PURE__ */ a("div", {
		class: "ps",
		children: [
			/* @__PURE__ */ a("h3", {
				class: "ps-title",
				children: title
			}),
			/* @__PURE__ */ a("div", {
				class: "ps-stick",
				children: children ?? /* @__PURE__ */ a(PlaceSearchField, { value: query })
			}),
			notice && /* @__PURE__ */ a("p", {
				class: "ps-notice",
				role: "alert",
				children: notice
			}),
			listed && /* @__PURE__ */ a(PlaceList, {
				hits,
				query: wanted,
				here,
				...onPick ? { onPick } : {}
			}),
			pending && /* @__PURE__ */ a("p", {
				class: "ps-pending",
				role: "status",
				children: tr("장소를 찾고 있어요")
			}),
			listed && failed && /* @__PURE__ */ a("p", {
				class: "ps-failed",
				role: "status",
				children: [tr("장소를 찾지 못했어요"), onRetry && /* @__PURE__ */ a("button", {
					type: "button",
					class: "ps-retry",
					onClick: onRetry,
					children: tr("다시 찾기")
				})]
			}),
			!listed && !pending && /* @__PURE__ */ a(PlaceEmpty, {
				failed,
				...wanted.length >= MIN_ASK ? { query: wanted } : {},
				...onRetry ? { onRetry } : {}
			})
		]
	});
};
var PlacePickedSheet = ({ hit, notice = "", crowd = null, only = null, onEnd = noop, onArrivals = noop }) => /* @__PURE__ */ a("div", {
	class: "ps-picked",
	children: [
		/* @__PURE__ */ a("h3", { children: [wordsOf(hit).main, /* @__PURE__ */ a(KoName, { ko: wordsOf(hit).ko })] }),
		hit.lines ? /* @__PURE__ */ a(Chips, { hit }) : hit.address && /* @__PURE__ */ a("p", { children: addressLabel(hit.address) }),
		crowd && /* @__PURE__ */ a(CrowdNowLine, { view: crowd }),
		notice && /* @__PURE__ */ a("p", {
			class: "ps-notice",
			role: "alert",
			children: notice
		}),
		hit.lines && /* @__PURE__ */ a("button", {
			type: "button",
			class: "ps-arrivals",
			onClick: onArrivals,
			children: tr("곧 오는 열차")
		}),
		/* @__PURE__ */ a("div", {
			class: only ? "ps-ends one" : "ps-ends",
			children: [only !== "to" && /* @__PURE__ */ a("button", {
				type: "button",
				"data-end": "from",
				onClick: () => onEnd("from"),
				children: tr("여기서 출발")
			}), only !== "from" && /* @__PURE__ */ a("button", {
				type: "button",
				class: "to",
				"data-end": "to",
				onClick: () => onEnd("to"),
				children: tr("여기로 도착")
			})]
		})
	]
});
var PlaceEndsCard = ({ fixedName, fixed, value = "", onInput = noop, onClear = noop, onEnter = noop }) => {
	const fixedWords = spotWords(fixedName);
	const row = /* @__PURE__ */ a("div", {
		class: "ps-end",
		children: [/* @__PURE__ */ a("i", {
			class: `jdot ${fixed}`,
			"aria-hidden": "true"
		}), /* @__PURE__ */ a("span", { children: [
			/* @__PURE__ */ a("small", { children: fixed === "from" ? tr("출발") : tr("도착") }),
			/* @__PURE__ */ a("b", { children: fixedWords.main }),
			/* @__PURE__ */ a(KoName, { ko: fixedWords.ko })
		] })]
	});
	const field = /* @__PURE__ */ a(PlaceSearchField, {
		value,
		label: fixed === "from" ? tr("도착지") : tr("출발지"),
		onInput,
		onClear,
		onEnter
	});
	return /* @__PURE__ */ a("div", {
		class: "ps-route",
		children: fixed === "from" ? /* @__PURE__ */ a(M, { children: [row, field] }) : /* @__PURE__ */ a(M, { children: [field, row] })
	});
};
var BACK = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	width: "24",
	height: "24",
	"aria-hidden": "true",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
	children: /* @__PURE__ */ a("path", { d: "m15 6-6 6 6 6" })
});
var JourneyStep = ({ canBack, onPress = noop }) => /* @__PURE__ */ a("button", {
	type: "button",
	class: canBack ? "jstep back" : "jstep",
	"aria-label": canBack ? tr("뒤로") : tr("닫기"),
	onClick: onPress,
	children: canBack ? BACK : CLEAR
});
export { JourneyStep, KoName, PLACE_SEARCH_LABEL, PlaceEmpty, PlaceEndsCard, PlaceHereRow, PlaceList, PlaceMapRow, PlacePickedSheet, PlaceRow, PlaceSearch, PlaceSearchField };
