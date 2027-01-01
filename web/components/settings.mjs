import { tr } from "../i18n/index.mjs";
import { Fragment as M } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { EVENT_PIN, TICKET } from "./icons.mjs";
import { MenuItem, SettingSwitch } from "./drawer.mjs";
import { LoginButton } from "./login_button.mjs";
import { REPORT_TEXT_MAX, canSendReport } from "../user/bug_report.mjs";
import { LOCATION_WITHDRAW_TEXT } from "../user/location_consent.mjs";
// web/components/settings.tsx
var ICON = {
	report: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ a("path", { d: "M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-4.5 3.5V17H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" }), /* @__PURE__ */ a("path", { d: "M12 7.5v4M12 14v.01" })]
	}),
	auto: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		"aria-hidden": "true",
		children: [
			/* @__PURE__ */ a("path", {
				d: "M12 3a9 9 0 0 0 0 18z",
				fill: "#f5a524"
			}),
			/* @__PURE__ */ a("path", {
				d: "M12 3a9 9 0 0 1 0 18z",
				fill: "#4a5b78"
			}),
			/* @__PURE__ */ a("circle", {
				cx: "12",
				cy: "12",
				r: "9",
				fill: "none",
				stroke: "currentColor",
				"stroke-width": "1.4",
				opacity: ".6"
			})
		]
	}),
	light: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		"aria-hidden": "true",
		fill: "none",
		"stroke-linecap": "round",
		children: [/* @__PURE__ */ a("circle", {
			cx: "12",
			cy: "12",
			r: "4.2",
			fill: "#f5a524",
			stroke: "#d98a0b",
			"stroke-width": "1.6"
		}), /* @__PURE__ */ a("path", {
			d: "M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6",
			stroke: "#e39a17",
			"stroke-width": "2"
		})]
	}),
	dark: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		"aria-hidden": "true",
		children: /* @__PURE__ */ a("path", {
			d: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
			fill: "#b8c9da",
			stroke: "#7f97b0",
			"stroke-width": "1"
		})
	}),
	simcity: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: /* @__PURE__ */ a("path", { d: "M3 21h18M4 21V10h6v11M10 21V3h9v18M7 13v1m0 3v1m6-11h3m-3 4h3m-3 4h3m-3 4h3" })
	}),
	joseon: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: /* @__PURE__ */ a("path", { d: "M2 10.5c3.5.3 6.5-1.8 10-5.5 3.5 3.7 6.5 5.8 10 5.5M5 9.5V20M19 9.5V20M3 20h18M9.5 20v-5h5v5" })
	}),
	starcraft: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: [
			/* @__PURE__ */ a("circle", {
				cx: "12",
				cy: "12",
				r: "7"
			}),
			/* @__PURE__ */ a("circle", {
				cx: "12",
				cy: "12",
				r: "2"
			}),
			/* @__PURE__ */ a("path", { d: "M12 2v4M12 18v4M2 12h4M18 12h4" })
		]
	}),
	flat: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: /* @__PURE__ */ a("path", { d: "M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20zM9 4v13.5M15 6.5V20" })
	}),
	retro: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "square",
		"stroke-linejoin": "miter",
		"aria-hidden": "true",
		children: /* @__PURE__ */ a("path", { d: "M4 4h4v4H4zM10 4h4v4h-4zM16 10h4v4h-4zM10 10h4v4h-4zM4 16h4v4H4zM16 16h4v4h-4z" })
	}),
	watercolor: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: /* @__PURE__ */ a("path", { d: "M20 4 11.5 12.5M9.5 12a3 3 0 0 1 3 3c0 3-3.5 5-8 4.5 1.5-1 2-2.5 2-4a3 3 0 0 1 3-3.5zM20 4l-5.5 10.5M20 4 9.5 9.5" })
	}),
	sketch: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: /* @__PURE__ */ a("path", { d: "M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19zM14 6.5l3.5 3.5M5 15.5 8.5 19" })
	}),
	nation: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ a("circle", {
			cx: "12",
			cy: "12",
			r: "9"
		}), /* @__PURE__ */ a("path", { d: "M3 12h18M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.7-3.9-9S9.4 5.7 12 3z" })]
	}),
	prebuild: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: /* @__PURE__ */ a("path", { d: "M4 21V9l5-3v15M9 21V4h8v17M3 21h18M13 2l-2 4h4l-2 4" })
	}),
	saver: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ a("rect", {
			x: "3",
			y: "7",
			width: "16",
			height: "10",
			rx: "2"
		}), /* @__PURE__ */ a("path", { d: "M21 11v2M7 10v4M10 10v4" })]
	}),
	tickets: TICKET,
	locationOff: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: [
			/* @__PURE__ */ a("path", { d: "M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" }),
			/* @__PURE__ */ a("circle", {
				cx: "12",
				cy: "10",
				r: "2.3"
			}),
			/* @__PURE__ */ a("path", { d: "M4 4l16 16" })
		]
	}),
	device: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ a("rect", {
			x: "6",
			y: "2",
			width: "12",
			height: "20",
			rx: "2.5"
		}), /* @__PURE__ */ a("path", { d: "M11 18h2" })]
	}),
	crowd: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: [
			/* @__PURE__ */ a("circle", {
				cx: "9",
				cy: "8",
				r: "3.2"
			}),
			/* @__PURE__ */ a("path", { d: "M3.5 19.5a5.5 5.5 0 0 1 11 0" }),
			/* @__PURE__ */ a("path", { d: "M15.5 5.2a3 3 0 0 1 0 5.6M17.5 14.3a5.2 5.2 0 0 1 3 5.2" })
		]
	}),
	shadow: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: [
			/* @__PURE__ */ a("circle", {
				cx: "18.5",
				cy: "5.5",
				r: "2.2"
			}),
			/* @__PURE__ */ a("path", { d: "M5 20V9h5v11" }),
			/* @__PURE__ */ a("path", { d: "M10 20h9.5l-4-5H10" })
		]
	}),
	events: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: EVENT_PIN
	}),
	sources: /* @__PURE__ */ a("svg", {
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.9",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ a("ellipse", {
			cx: "12",
			cy: "5.5",
			rx: "7.5",
			ry: "2.8"
		}), /* @__PURE__ */ a("path", { d: "M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8" })]
	})
};
var yes = (on) => on ? "true" : "false";
var pressedBy = (want, value) => want === void 0 ? void 0 : yes(want === value);
var Icon = ({ children }) => /* @__PURE__ */ a("span", {
	class: "setting-icon",
	"aria-hidden": "true",
	children
});
var RawIcon = ({ svg }) => /* @__PURE__ */ a("span", {
	class: "setting-icon",
	"aria-hidden": "true",
	dangerouslySetInnerHTML: { __html: svg }
});
var THEME_CHOICES = [
	[
		"auto",
		ICON.auto,
		tr("자동")
	],
	[
		"light",
		ICON.light,
		tr("라이트")
	],
	[
		"dark",
		ICON.dark,
		tr("다크")
	]
];
var ThemePicker = ({ theme, sky, onPick }) => /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a("div", {
	id: "sunPath",
	class: sky.night ? "sun-path is-night" : "sun-path",
	role: sky.label ? "img" : void 0,
	"aria-label": sky.label,
	children: [/* @__PURE__ */ a("div", {
		class: "sun-svg",
		dangerouslySetInnerHTML: { __html: sky.html }
	}), /* @__PURE__ */ a("div", {
		id: "skyMotion",
		class: "sky-motion",
		"aria-hidden": "true"
	})]
}), /* @__PURE__ */ a("div", {
	class: "theme-seg",
	role: "group",
	"aria-label": tr("테마"),
	children: THEME_CHOICES.map(([choice, icon, label]) => /* @__PURE__ */ a("button", {
		type: "button",
		"data-theme-choice": choice,
		"aria-pressed": pressedBy(theme, choice),
		onClick: () => onPick?.(choice),
		children: [icon, /* @__PURE__ */ a("span", { children: label })]
	}))
})] });
var RACES = [
	["terran", tr("테란")],
	["zerg", tr("저그")],
	["protoss", tr("프로토스")]
];
var NATIONS = [
	["greece", tr("그리스")],
	["netherlands", tr("네덜란드")],
	["paris", tr("파리")],
	["egypt", tr("이집트")]
];
var SPEEDS = [
	1,
	5,
	20
];
function ModeSwitch({ id, name, desc, icon, controls, pressed, onSwitch }) {
	const key = id.slice(6).toLowerCase();
	return /* @__PURE__ */ a(SettingSwitch, {
		id,
		name,
		note: desc,
		icon,
		pressed,
		nameId: `${key}Name`,
		noteId: `${key}Description`,
		describedBy: `${key}Description cityModeHelp`,
		controls,
		onClick: () => onSwitch?.(id)
	});
}
function CityModes({ developer = false, pressed, hidden, race, nation, speed, speedNote, icons, onSwitch, onRace, onNation, onSpeed }) {
	return /* @__PURE__ */ a(M, { children: [
		/* @__PURE__ */ a("h3", {
			id: "cityModeTitle",
			class: "sr",
			children: tr("테마")
		}),
		/* @__PURE__ */ a(ModeSwitch, {
			id: "toggleFlat",
			name: tr("평면"),
			desc: tr("위에서 내려다보는 가벼운 2D 지도예요"),
			icon: /* @__PURE__ */ a(Icon, { children: ICON.flat }),
			pressed: pressed.toggleFlat,
			onSwitch
		}),
		/* @__PURE__ */ a(ModeSwitch, {
			id: "toggleSimcity",
			name: tr("미니 도시"),
			desc: tr("작은 서울을 거닐어요"),
			icon: /* @__PURE__ */ a(Icon, { children: ICON.simcity }),
			pressed: pressed.toggleSimcity,
			onSwitch
		}),
		/* @__PURE__ */ a(ModeSwitch, {
			id: "toggleJoseon",
			name: tr("조선"),
			desc: tr("한양 기와집 사이를 거닐어요"),
			icon: /* @__PURE__ */ a(Icon, { children: ICON.joseon }),
			pressed: pressed.toggleJoseon,
			onSwitch
		}),
		developer && /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a(ModeSwitch, {
			id: "toggleStarcraft",
			name: tr("스타크래프트"),
			desc: tr("종족을 골라 서울을 거닐어요"),
			icon: /* @__PURE__ */ a(Icon, { children: ICON.starcraft }),
			controls: "starcraftRace",
			pressed: pressed.toggleStarcraft,
			onSwitch
		}), /* @__PURE__ */ a("div", {
			id: "starcraftRace",
			class: "setting-row",
			hidden: hidden.starcraftRace,
			children: [
				/* @__PURE__ */ a(Icon, {}),
				/* @__PURE__ */ a("span", {
					class: "setting-name",
					children: tr("종족")
				}),
				/* @__PURE__ */ a("div", {
					class: "segmented",
					role: "group",
					"aria-label": tr("종족"),
					children: RACES.map(([value, label]) => /* @__PURE__ */ a("button", {
						type: "button",
						"data-race": value,
						"aria-pressed": pressedBy(race, value),
						onClick: () => onRace?.(value),
						children: label
					}))
				})
			]
		})] }),
		/* @__PURE__ */ a(ModeSwitch, {
			id: "toggleRetro",
			name: tr("레트로"),
			desc: tr("도트 게임 속 서울을 거닐어요"),
			icon: /* @__PURE__ */ a(Icon, { children: ICON.retro }),
			pressed: pressed.toggleRetro,
			onSwitch
		}),
		/* @__PURE__ */ a(ModeSwitch, {
			id: "toggleColorpen",
			name: tr("스케치"),
			desc: tr("펜으로 그린 서울을 거닐어요"),
			icon: /* @__PURE__ */ a(Icon, { children: ICON.sketch }),
			pressed: pressed.toggleColorpen,
			onSwitch
		}),
		developer && /* @__PURE__ */ a(ModeSwitch, {
			id: "toggleSketch",
			name: tr("옛 펜 스케치"),
			desc: tr("펜으로 그린 서울을 거닐어요"),
			icon: /* @__PURE__ */ a(Icon, { children: ICON.sketch }),
			pressed: pressed.toggleSketch,
			onSwitch
		}),
		/* @__PURE__ */ a(ModeSwitch, {
			id: "toggleWatercolor",
			name: tr("수채화"),
			desc: tr("물감으로 그린 서울을 거닐어요"),
			icon: /* @__PURE__ */ a(Icon, { children: ICON.watercolor }),
			pressed: pressed.toggleWatercolor,
			onSwitch
		}),
		developer && /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a(ModeSwitch, {
			id: "toggleNation",
			name: tr("세계 여행"),
			desc: tr("서울을 다른 나라 풍으로 거닐어요"),
			icon: /* @__PURE__ */ a(Icon, { children: ICON.nation }),
			controls: "nationRow",
			pressed: pressed.toggleNation,
			onSwitch
		}), /* @__PURE__ */ a("div", {
			id: "nationRow",
			class: "setting-row",
			hidden: hidden.nationRow,
			children: [
				/* @__PURE__ */ a(Icon, {}),
				/* @__PURE__ */ a("span", {
					class: "setting-name",
					children: tr("나라")
				}),
				/* @__PURE__ */ a("div", {
					class: "segmented",
					role: "group",
					"aria-label": tr("나라"),
					children: NATIONS.map(([value, label]) => /* @__PURE__ */ a("button", {
						type: "button",
						"data-nation": value,
						"aria-pressed": pressedBy(nation, value),
						onClick: () => onNation?.(value),
						children: label
					}))
				})
			]
		})] }),
		/* @__PURE__ */ a(ModeSwitch, {
			id: "toggleCoaster",
			name: tr("롤러코스터"),
			desc: tr("도시 위를 달려요"),
			icon: /* @__PURE__ */ a(RawIcon, { svg: icons.coaster }),
			controls: "coasterSpeed",
			pressed: pressed.toggleCoaster,
			onSwitch
		}),
		/* @__PURE__ */ a("div", {
			id: "coasterSpeed",
			class: "setting-row",
			hidden: hidden.coasterSpeed,
			children: [
				/* @__PURE__ */ a(RawIcon, { svg: icons.speed }),
				/* @__PURE__ */ a("span", {
					class: "setting-name",
					children: [tr("열차 속도"), /* @__PURE__ */ a("small", {
						id: "speedNote",
						children: speedNote
					})]
				}),
				/* @__PURE__ */ a("div", {
					class: "segmented",
					role: "group",
					"aria-label": tr("열차 속도"),
					children: SPEEDS.map((value) => /* @__PURE__ */ a("button", {
						type: "button",
						"data-speed": value,
						"aria-pressed": pressedBy(speed, value),
						onClick: () => onSpeed?.(value),
						children: tr("{n}배", { n: value })
					}))
				})
			]
		}),
		/* @__PURE__ */ a("p", {
			id: "cityModeHelp",
			class: "setting-help",
			children: [
				tr("한 번에 하나만 켤 수 있어요."),
				/* @__PURE__ */ a("br", {}),
				tr("모두 끄면 기본 지도예요.")
			]
		})
	] });
}
var DevTools = ({ prebuild, saver, fps, devMode, speedIcon, onPrebuild, onSaver, onFps, onDevMode }) => /* @__PURE__ */ a(M, { children: [
	/* @__PURE__ */ a(SettingSwitch, {
		id: "togglePrebuild",
		name: tr("건물 미리 짓기"),
		note: tr("모드 전환이 빨라져요 · 발열 주의"),
		icon: /* @__PURE__ */ a(Icon, { children: ICON.prebuild }),
		pressed: prebuild,
		onClick: onPrebuild
	}),
	/* @__PURE__ */ a(SettingSwitch, {
		id: "toggleSaver",
		name: tr("절전"),
		note: tr("움직임을 조금 덜 부드럽게 · 배터리 아낌"),
		icon: /* @__PURE__ */ a(Icon, { children: ICON.saver }),
		pressed: saver,
		onClick: onSaver
	}),
	/* @__PURE__ */ a(SettingSwitch, {
		id: "toggleFps",
		name: tr("성능 숫자"),
		note: tr("지도 구석에 화면 · 방향 숫자를 보여요"),
		icon: /* @__PURE__ */ a(RawIcon, { svg: speedIcon }),
		pressed: fps,
		onClick: onFps
	}),
	/* @__PURE__ */ a(SettingSwitch, {
		id: "toggleDevMode",
		name: tr("개발자 모드"),
		note: tr("가짜 GPS로 타고 가기를 시험해요 · 지도가 다시 떠요"),
		icon: /* @__PURE__ */ a(Icon, { children: ICON.device }),
		pressed: devMode,
		onClick: onDevMode
	})
] });
var MapLayerSettings = ({ crowd, shadows, onCrowd, onShadows }) => /* @__PURE__ */ a(M, { children: [/* @__PURE__ */ a(SettingSwitch, {
	id: "toggleCrowd",
	name: tr("혼잡도"),
	note: tr("붐비는 서울 장소를 지도에 색으로"),
	icon: /* @__PURE__ */ a(Icon, { children: ICON.crowd }),
	pressed: crowd,
	onClick: onCrowd
}), /* @__PURE__ */ a(SettingSwitch, {
	id: "toggleShadows",
	name: tr("그림자"),
	note: tr("건물의 해 그림자를 지도에"),
	icon: /* @__PURE__ */ a(Icon, { children: ICON.shadow }),
	pressed: shadows,
	onClick: onShadows
})] });
var Out = ({ href, children }) => /* @__PURE__ */ a("a", {
	href,
	target: "_blank",
	rel: "noopener",
	children
});
var SourceLink = ({ href, children }) => /* @__PURE__ */ a("span", {
	class: "source-link",
	children: /* @__PURE__ */ a(Out, {
		href,
		children
	})
});
var SourceList = () => /* @__PURE__ */ a("ul", {
	class: "source-list",
	children: [
		/* @__PURE__ */ a("li", { children: [
			/* @__PURE__ */ a("b", { children: tr("노선 · 역 · 시간표") }),
			/* @__PURE__ */ a("span", { children: tr("KTDB(국가교통DB, 한국교통연구원) 대중교통 GTFS") }),
			/* @__PURE__ */ a(SourceLink, {
				href: "https://www.ktdb.go.kr/",
				children: "ktdb.go.kr"
			})
		] }),
		/* @__PURE__ */ a("li", { children: [
			/* @__PURE__ */ a("b", { children: tr("실시간 열차 위치 · 도착") }),
			/* @__PURE__ */ a("span", { children: tr("서울특별시 열린데이터광장 지하철 실시간 도착 · 위치 정보") }),
			/* @__PURE__ */ a(SourceLink, {
				href: "https://data.seoul.go.kr/",
				children: "data.seoul.go.kr"
			})
		] }),
		/* @__PURE__ */ a("li", { children: [
			/* @__PURE__ */ a("b", { children: tr("버스 노선 · 정류장") }),
			/* @__PURE__ */ a("span", { children: tr("서울특별시 열린데이터광장 버스 노선 · 정류소 정보 · 공공누리 제1유형(출처표시)") }),
			/* @__PURE__ */ a(SourceLink, {
				href: "https://data.seoul.go.kr/",
				children: "data.seoul.go.kr"
			})
		] }),
		/* @__PURE__ */ a("li", { children: [
			/* @__PURE__ */ a("b", { children: tr("서울 마을버스 타는 시간") }),
			/* @__PURE__ */ a("span", { children: tr("서울 교통빅데이터플랫폼 정류장 · 차량 운행 통계 · 출처표시") }),
			/* @__PURE__ */ a(SourceLink, {
				href: "https://t-data.seoul.go.kr/",
				children: "t-data.seoul.go.kr"
			})
		] }),
		/* @__PURE__ */ a("li", { children: [/* @__PURE__ */ a("b", { children: tr("실시간 버스 위치 · 도착") }), /* @__PURE__ */ a("span", { children: tr("서울특별시 버스 정보 API(ws.bus.go.kr)") })] }),
		/* @__PURE__ */ a("li", { children: [
			/* @__PURE__ */ a("b", { children: tr("날씨") }),
			/* @__PURE__ */ a("span", { children: tr("기상청 단기예보 조회서비스(공공데이터포털) 초단기실황 · 초단기예보 · 공공누리 제1유형(출처표시)") }),
			/* @__PURE__ */ a(SourceLink, {
				href: "https://www.data.go.kr/data/15084084/openapi.do",
				children: "data.go.kr"
			})
		] }),
		/* @__PURE__ */ a("li", { children: [
			/* @__PURE__ */ a("b", { children: tr("명소") }),
			/* @__PURE__ */ a("span", { children: tr("한국관광공사 TourAPI 관광 정보(공공데이터포털) · 사진은 사진마다 공공누리 제1유형 · 제3유형") }),
			/* @__PURE__ */ a(SourceLink, {
				href: "https://www.data.go.kr/data/15101578/openapi.do",
				children: "data.go.kr"
			})
		] }),
		/* @__PURE__ */ a("li", { children: [
			/* @__PURE__ */ a("b", { children: tr("문화행사") }),
			/* @__PURE__ */ a("span", { children: tr("서울특별시 열린데이터광장 문화행사 정보(OA-15486) · 공공누리 제1유형(출처표시)") }),
			/* @__PURE__ */ a(SourceLink, {
				href: "https://data.seoul.go.kr/",
				children: "data.seoul.go.kr"
			})
		] }),
		/* @__PURE__ */ a("li", { children: [
			/* @__PURE__ */ a("b", { children: tr("건물(수도권 · 강원 · 충남)") }),
			/* @__PURE__ */ a("span", { children: tr("국토교통부 GIS건물통합정보(V-World) · CC BY") }),
			/* @__PURE__ */ a(SourceLink, {
				href: "https://www.vworld.kr/",
				children: "vworld.kr"
			})
		] }),
		/* @__PURE__ */ a("li", { children: [
			/* @__PURE__ */ a("b", { children: tr("도로 폭(수도권 · 강원 · 충남)") }),
			/* @__PURE__ */ a("span", { children: tr("행정안전부 도로명주소 실폭도로(V-World)") }),
			/* @__PURE__ */ a(SourceLink, {
				href: "https://www.vworld.kr/dtmk/dtmk_ntads_s002.do?dsId=30057",
				children: "vworld.kr"
			})
		] }),
		/* @__PURE__ */ a("li", { children: [
			/* @__PURE__ */ a("b", { children: tr("인도(수도권 · 강원 · 충남)") }),
			/* @__PURE__ */ a("span", { children: tr("국토지리정보원 국가기본도 보도경계면(V-World) · CC BY") }),
			/* @__PURE__ */ a(SourceLink, {
				href: "https://www.vworld.kr/dtmk/dtmk_ntads_s002.do?dsId=20250121DS00018",
				children: "vworld.kr"
			})
		] }),
		/* @__PURE__ */ a("li", { children: [
			/* @__PURE__ */ a("b", { children: tr("횡단보도(수도권)") }),
			/* @__PURE__ */ a("span", { children: [
				tr("서울특별시 교통안전시설물 횡단보도"),
				" · ",
				/* @__PURE__ */ a(Out, {
					href: "https://www.openstreetmap.org/copyright",
					children: "© OpenStreetMap contributors"
				})
			] }),
			/* @__PURE__ */ a(SourceLink, {
				href: "https://data.seoul.go.kr/",
				children: "data.seoul.go.kr"
			})
		] }),
		/* @__PURE__ */ a("li", { children: [
			/* @__PURE__ */ a("b", { children: tr("가게(수도권 · 강원 · 충남)") }),
			/* @__PURE__ */ a("span", { children: tr("소상공인시장진흥공단 상가(상권)정보(공공데이터포털) · 이용허락범위 제한 없음") }),
			/* @__PURE__ */ a(SourceLink, {
				href: "https://www.data.go.kr/data/15083033/fileData.do",
				children: "data.go.kr"
			})
		] }),
		/* @__PURE__ */ a("li", { children: [/* @__PURE__ */ a("b", { children: tr("배경 지도 · 선로") }), /* @__PURE__ */ a("span", { children: [
			/* @__PURE__ */ a(Out, {
				href: "https://openmaptiles.org/",
				children: "© OpenMapTiles"
			}),
			" · ",
			/* @__PURE__ */ a(Out, {
				href: "https://www.openstreetmap.org/copyright",
				children: "© OpenStreetMap"
			}),
			" ",
			tr("기여자(ODbL) · 지도 타일 OpenFreeMap")
		] })] })
	]
});
var AccountRows = () => /* @__PURE__ */ a(M, { children: [
	/* @__PURE__ */ a(LoginButton, {}),
	/* @__PURE__ */ a(MenuItem, {
		id: "accountRow",
		page: "menuAccount",
		hidden: true,
		nameId: "accountItemName",
		icon: /* @__PURE__ */ a("span", {
			id: "accountAvatar",
			class: "account-avatar face",
			"aria-hidden": "true"
		})
	}),
	/* @__PURE__ */ a(MenuItem, {
		id: "ticketsRow",
		page: "menuTickets",
		hidden: true,
		name: tr("승차권"),
		icon: /* @__PURE__ */ a(Icon, { children: ICON.tickets })
	}),
	/* @__PURE__ */ a("button", {
		id: "ticketOpen",
		type: "button",
		"data-menu-page": "menuTicket",
		"aria-controls": "menuTicket",
		hidden: true,
		tabIndex: -1
	}),
	/* @__PURE__ */ a("button", {
		id: "routeOpen",
		type: "button",
		"data-menu-page": "menuRoute",
		"aria-controls": "menuRoute",
		hidden: true,
		tabIndex: -1
	})
] });
var MenuGroup = ({ id, name, plain = false, children }) => /* @__PURE__ */ a("div", {
	class: "menu-group",
	role: "group",
	"aria-label": plain ? name : void 0,
	"aria-labelledby": plain ? void 0 : id,
	children: [!plain && /* @__PURE__ */ a("h3", {
		id,
		children: name
	}), children]
});
var MenuNav = ({ language = true, report = true, developer = false, location = false }) => /* @__PURE__ */ a(M, { children: [
	/* @__PURE__ */ a(MenuGroup, {
		id: "menuGroupMap",
		name: tr("지도"),
		children: [/* @__PURE__ */ a(MenuItem, {
			page: "menuModes",
			name: tr("테마"),
			icon: /* @__PURE__ */ a(Icon, { children: ICON.simcity })
		}), /* @__PURE__ */ a(MenuItem, {
			page: "menuMapShow",
			name: tr("표시 정보"),
			icon: /* @__PURE__ */ a(Icon, { children: ICON.events })
		})]
	}),
	/* @__PURE__ */ a(MenuGroup, {
		id: "menuGroupSettings",
		name: tr("설정"),
		children: [
			/* @__PURE__ */ a(MenuItem, {
				page: "menuLanguage",
				name: tr("언어"),
				icon: /* @__PURE__ */ a(Icon, { children: ICON.nation }),
				hidden: !language
			}),
			/* @__PURE__ */ a(MenuItem, {
				page: "menuLocation",
				name: LOCATION_WITHDRAW_TEXT.name,
				icon: /* @__PURE__ */ a(Icon, { children: ICON.locationOff }),
				hidden: !location
			}),
			/* @__PURE__ */ a(MenuItem, {
				page: "menuDevTools",
				name: tr("개발 도구"),
				icon: /* @__PURE__ */ a(Icon, { children: ICON.device }),
				hidden: !developer
			})
		]
	}),
	/* @__PURE__ */ a(MenuGroup, {
		id: "menuGroupHelp",
		name: tr("도움말"),
		plain: true,
		children: [/* @__PURE__ */ a(MenuItem, {
			page: "menuReport",
			name: tr("버그 신고"),
			icon: /* @__PURE__ */ a(Icon, { children: ICON.report }),
			hidden: !report
		}), /* @__PURE__ */ a(MenuItem, {
			page: "menuSources",
			name: tr("정보 출처"),
			icon: /* @__PURE__ */ a(Icon, { children: ICON.sources })
		})]
	})
] });
var WithdrawLocation = ({ onWithdraw }) => /* @__PURE__ */ a("div", {
	class: "report-form",
	children: [/* @__PURE__ */ a("p", {
		id: "withdrawNote",
		class: "setting-help",
		children: LOCATION_WITHDRAW_TEXT.note
	}), /* @__PURE__ */ a("button", {
		id: "withdrawLocation",
		class: "tf-save",
		type: "button",
		"aria-describedby": "withdrawNote",
		onClick: () => onWithdraw?.(),
		children: LOCATION_WITHDRAW_TEXT.action
	})]
});
var ReportForm = ({ text, sent, onText, onSend }) => {
	const sending = sent.step === "sending";
	let result = "";
	if (sent.step === "done") result = tr("접수됐어요 · 번호 {id}", { id: sent.id });
	if (sent.step === "failed") result = sent.message;
	return /* @__PURE__ */ a("form", {
		class: "report-form",
		onSubmit: (event) => {
			event.preventDefault();
			onSend?.();
		},
		children: [
			/* @__PURE__ */ a("label", {
				class: "tf-in report-text",
				children: [/* @__PURE__ */ a("textarea", {
					rows: 6,
					maxlength: REPORT_TEXT_MAX,
					placeholder: tr("불편했던 점을 적어 주세요"),
					"aria-label": tr("버그 신고"),
					"aria-describedby": "reportNotes",
					readOnly: sending,
					value: text,
					onInput: (event) => onText?.(event.currentTarget.value)
				}), /* @__PURE__ */ a("small", { children: `${text.length}/${REPORT_TEXT_MAX}` })]
			}),
			/* @__PURE__ */ a("div", {
				id: "reportNotes",
				children: [
					/* @__PURE__ */ a("p", {
						class: "setting-help",
						children: /* @__PURE__ */ a("b", { children: tr("글에 이름 · 전화번호 같은 개인정보는 쓰지 마세요.") })
					}),
					/* @__PURE__ */ a("p", {
						class: "setting-help",
						children: tr("문제를 고치는 데만 써요. 쓰신 글과 웹 화면 판이 함께 가요. 로그인했으면 내 계정과 연결돼요.")
					}),
					/* @__PURE__ */ a("p", {
						class: "setting-help",
						children: tr("90일 보관하고 탈퇴하면 바로 지워요. 보내지 않으면 아무것도 서버로 가지 않아요.")
					})
				]
			}),
			/* @__PURE__ */ a("button", {
				id: "reportSend",
				class: "tf-save",
				type: "submit",
				disabled: !canSendReport({
					text,
					sent
				}),
				children: sending ? tr("보내는 중…") : tr("보내기")
			}),
			/* @__PURE__ */ a("p", {
				class: "report-result",
				role: "status",
				children: result
			})
		]
	});
};
var LANGUAGE_NAMES = [
	["ko", "한국어"],
	["en", "English"],
	["ja", "日本語"],
	["zh-Hans", "简体中文"],
	["zh-Hant", "繁體中文"]
];
var CHECK = /* @__PURE__ */ a("svg", {
	viewBox: "0 0 24 24",
	width: "20",
	height: "20",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "2.2",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
	"aria-hidden": "true",
	children: /* @__PURE__ */ a("path", { d: "m5 12.5 4.5 4.5L19 7.5" })
});
var LanguageRow = ({ value, name, note, nameLang, choice, onPick }) => /* @__PURE__ */ a("button", {
	type: "button",
	class: "setting-switch lang-choice",
	"data-lang-choice": value,
	"aria-pressed": yes(choice === value),
	onClick: () => onPick?.(value),
	children: [/* @__PURE__ */ a("span", {
		class: "setting-name",
		children: [/* @__PURE__ */ a("span", {
			lang: nameLang,
			children: name
		}), note && /* @__PURE__ */ a("small", { children: note })]
	}), /* @__PURE__ */ a("span", {
		class: "lang-check",
		children: choice === value && CHECK
	})]
});
var LanguagePicker = ({ choice, onPick }) => /* @__PURE__ */ a("div", {
	class: "lang-list",
	role: "group",
	"aria-label": tr("언어"),
	children: [/* @__PURE__ */ a(LanguageRow, {
		value: "auto",
		name: tr("자동"),
		note: tr("기기 언어를 따라요"),
		choice,
		onPick
	}), LANGUAGE_NAMES.map(([value, name]) => /* @__PURE__ */ a(LanguageRow, {
		value,
		name,
		nameLang: value,
		choice,
		onPick
	}, value))]
});
export { AccountRows, CityModes, DevTools, ICON, LanguagePicker, MapLayerSettings, MenuNav, ReportForm, SourceList, ThemePicker, WithdrawLocation };
