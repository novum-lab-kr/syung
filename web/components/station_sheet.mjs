import { tr } from "../i18n/index.mjs";
import { Fragment as M } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { eventKindColor, eventKindLabel } from "../map/events.mjs";
import { CrowdNowLine } from "./crowd_line.mjs";
// web/components/station_sheet.tsx
function Head({ name, chips, sub, crowd }) {
	return /* @__PURE__ */ a(M, { children: [
		/* @__PURE__ */ a("div", {
			class: "tp-line",
			children: chips.map((chip) => /* @__PURE__ */ a("span", {
				class: "chip",
				style: `--c:${chip.color}`,
				children: [/* @__PURE__ */ a("span", { class: "dot" }), chip.name]
			}))
		}),
		/* @__PURE__ */ a("div", {
			class: "tp-dest",
			children: name
		}),
		crowd && /* @__PURE__ */ a(CrowdNowLine, { view: crowd }),
		/* @__PURE__ */ a("div", {
			class: "tp-now",
			children: sub
		}),
		/* @__PURE__ */ a("div", {
			class: "st-journey",
			children: [/* @__PURE__ */ a("button", {
				type: "button",
				"data-end": "from",
				children: tr("여기서 출발")
			}), /* @__PURE__ */ a("button", {
				type: "button",
				"data-end": "to",
				children: tr("여기로 도착")
			})]
		})
	] });
}
function splitTime(text) {
	const found = /^(\d+분) 후$/.exec(text);
	return found?.[1] ? {
		big: found[1],
		small: "후",
		long: false
	} : {
		big: text,
		small: "",
		long: text.length > 5
	};
}
var arrivingNow = (text) => text === tr("곧 도착") || /도착|진입/.test(text) && !/전역/.test(text);
var rowTags = (row) => `${row.express ? ` · ${tr("급행")}` : ""}${row.last ? ` · ${tr("막차")}` : ""}`;
function ArrivalLine({ card }) {
	const [next, after] = card.rows;
	const time = splitTime(next?.text ?? "-");
	return /* @__PURE__ */ a("div", {
		class: "arr",
		style: `--c:${card.color}`,
		children: [/* @__PURE__ */ a("div", {
			class: "arr-mid",
			children: [/* @__PURE__ */ a("b", {
				class: "arr-toward",
				children: card.toward || card.direction
			}), /* @__PURE__ */ a("span", {
				class: "arr-sub",
				children: [
					/* @__PURE__ */ a("b", { children: card.line }),
					" ",
					card.direction,
					next ? ` · ${tr("{station}행", { station: next.destination })}${rowTags(next)}` : ""
				]
			})]
		}), /* @__PURE__ */ a("div", {
			class: "arr-right",
			children: [/* @__PURE__ */ a("span", {
				class: `arr-time${time.long ? " long" : ""}${next && (next.now ?? arrivingNow(next.text)) ? " now" : ""}`,
				children: [/* @__PURE__ */ a("b", { children: time.big }), time.small && /* @__PURE__ */ a("small", { children: [" ", time.small] })]
			}), after && /* @__PURE__ */ a("span", {
				class: "arr-after",
				children: tr("다음 {time}", { time: after.text })
			})]
		})]
	});
}
function Exits({ exits }) {
	return /* @__PURE__ */ a("div", {
		class: "exits",
		children: exits.map((exit) => /* @__PURE__ */ a("span", {
			class: "exit",
			title: `${tr("{n}번 출구", { n: exit.ref })}${exit.wheelchair ? ` · ${tr("휠체어 가능")}` : ""}`,
			children: [exit.ref, exit.wheelchair && /* @__PURE__ */ a("i", { children: "♿" })]
		}))
	});
}
var hideBroken = (event) => {
	event.currentTarget.hidden = true;
};
function CoursePlaceCard({ place }) {
	return /* @__PURE__ */ a("div", {
		class: "course-place",
		children: [
			place.image && /* @__PURE__ */ a("img", {
				class: "course-thumb",
				src: place.image,
				alt: place.name,
				loading: "lazy",
				decoding: "async",
				referrerpolicy: "no-referrer",
				onError: hideBroken
			}),
			/* @__PURE__ */ a("div", {
				class: "course-text",
				children: [
					/* @__PURE__ */ a("b", { children: place.name }),
					/* @__PURE__ */ a("span", {
						class: "muted",
						style: place.kind ? { background: eventKindColor(place.kind) } : void 0,
						children: [eventKindLabel(place.kind), place.walk].filter(Boolean).join(" · ")
					}),
					place.event && /* @__PURE__ */ a("span", {
						class: "course-event",
						children: place.event
					})
				]
			}),
			place.link && /* @__PURE__ */ a("a", {
				class: "course-link",
				href: place.link,
				target: "_blank",
				rel: "noopener noreferrer",
				children: tr("자세히")
			})
		]
	});
}
function Course({ course, where = "" }) {
	return /* @__PURE__ */ a("div", {
		class: "course",
		children: [
			/* @__PURE__ */ a("div", {
				class: "course-h",
				children: /* @__PURE__ */ a("span", { children: tr("오늘 뭐 하지?") })
			}),
			where && /* @__PURE__ */ a("p", {
				class: "course-where",
				children: where
			}),
			course.places.map((place) => /* @__PURE__ */ a(CoursePlaceCard, { place }))
		]
	});
}
function StationSheet({ name, chips, exits, state, course, crowd }) {
	if (state.kind === "failed") return /* @__PURE__ */ a("div", {
		class: "train-inspect station-sheet",
		children: /* @__PURE__ */ a(Head, {
			name,
			chips,
			crowd,
			sub: tr("도착 정보를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.")
		})
	});
	if (state.kind === "loading") return /* @__PURE__ */ a("div", {
		class: "train-inspect station-sheet",
		children: [
			/* @__PURE__ */ a(Head, {
				name,
				chips,
				crowd,
				sub: tr("도착 정보 불러오는 중…")
			}),
			/* @__PURE__ */ a("div", {
				class: "sec",
				children: tr("곧 오는 열차")
			}),
			/* @__PURE__ */ a("div", {
				class: "arrs st-sk",
				"aria-hidden": "true",
				children: Array.from({ length: state.rows }, () => /* @__PURE__ */ a("div", {
					class: "arr",
					children: [/* @__PURE__ */ a("div", {
						class: "arr-mid",
						children: [/* @__PURE__ */ a("i", {}), /* @__PURE__ */ a("i", {})]
					}), /* @__PURE__ */ a("i", {})]
				}))
			})
		]
	});
	return /* @__PURE__ */ a("div", {
		class: "train-inspect station-sheet",
		children: [
			/* @__PURE__ */ a(Head, {
				name,
				chips,
				crowd,
				sub: tr("서울시 실시간 도착정보 · {time} 기준", { time: state.time })
			}),
			/* @__PURE__ */ a("div", {
				class: "sec",
				children: tr("곧 오는 열차")
			}),
			state.cards.length ? /* @__PURE__ */ a("div", {
				class: "arrs",
				children: state.cards.map((card) => /* @__PURE__ */ a(ArrivalLine, { card }))
			}) : /* @__PURE__ */ a("div", {
				class: "muted empty",
				children: tr("지금 도착 예정 열차 정보가 없어요.")
			}),
			exits.length > 0 && /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("div", {
				class: "sec",
				children: tr("출구")
			}), /* @__PURE__ */ a(Exits, { exits })] }),
			course && /* @__PURE__ */ a(Course, { course })
		]
	});
}
export { Course, CoursePlaceCard, StationSheet };
