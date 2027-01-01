import { tr } from "../i18n/index.mjs";
import { render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { DrawerHead } from "../components/drawer.mjs";
import { createBugReport } from "../user/bug_report.mjs";
import { AccountRows, CityModes, DevTools, LanguagePicker, MapLayerSettings, MenuNav, ReportForm, SourceList, ThemePicker, WithdrawLocation } from "../components/settings.mjs";
var state = {
	pressed: Object.fromEntries([
		"toggleFlat",
		"toggleSimcity",
		"toggleJoseon",
		"toggleStarcraft",
		"toggleRetro",
		"toggleColorpen",
		"toggleSketch",
		"toggleWatercolor",
		"toggleNation",
		"toggleCoaster",
		"togglePrebuild",
		"toggleSaver",
		"toggleFps",
		"toggleCrowd",
		"toggleShadows",
		"toggleDevMode"
	].map((id) => [id, false])),
	hidden: {
		starcraftRace: true,
		nationRow: true,
		coasterSpeed: true
	},
	speedNote: tr("실시간"),
	icons: {
		coaster: "",
		speed: ""
	},
	location: false,
	sky: {
		html: "",
		night: false
	},
	developer: false,
	report: {
		text: "",
		sent: { step: "idle" }
	},
	language: "auto"
};
var handlers = { switches: {} };
var Modes = () => /* @__PURE__ */ a(CityModes, {
	developer: state.developer,
	pressed: state.pressed,
	hidden: state.hidden,
	race: state.race,
	nation: state.nation,
	speed: state.speed,
	speedNote: state.speedNote,
	icons: state.icons,
	onSwitch: (id) => handlers.switches[id]?.(),
	onRace: (race) => handlers.race?.(race),
	onNation: (nation) => handlers.nation?.(nation),
	onSpeed: (speed) => handlers.speed?.(speed)
});
var Tools = () => /* @__PURE__ */ a(DevTools, {
	prebuild: state.pressed.togglePrebuild,
	saver: state.pressed.toggleSaver,
	fps: state.pressed.toggleFps,
	devMode: state.pressed.toggleDevMode,
	speedIcon: state.icons.speed,
	onPrebuild: () => handlers.switches.togglePrebuild?.(),
	onSaver: () => handlers.switches.toggleSaver?.(),
	onFps: () => handlers.switches.toggleFps?.(),
	onDevMode: () => handlers.switches.toggleDevMode?.()
});
var MapLayers = () => /* @__PURE__ */ a(MapLayerSettings, {
	crowd: state.pressed.toggleCrowd,
	shadows: state.pressed.toggleShadows,
	onCrowd: () => handlers.switches.toggleCrowd?.(),
	onShadows: () => handlers.switches.toggleShadows?.()
});
var withdraw = () => {
	handlers.withdrawLocation?.();
	document.querySelector("#menuRoot [data-menu-page=menuLanguage]")?.focus({ preventScroll: true });
};
var Nav = () => /* @__PURE__ */ a(MenuNav, {
	language: document.documentElement.dataset.app !== "map",
	report: document.documentElement.dataset.app !== "map",
	developer: state.developer,
	location: state.location
});
var Theme = () => /* @__PURE__ */ a(ThemePicker, {
	theme: state.theme,
	sky: state.sky,
	onPick: (choice) => handlers.theme?.(choice)
});
var Language = () => /* @__PURE__ */ a(LanguagePicker, {
	choice: state.language,
	onPick: (choice) => handlers.language?.(choice)
});
var bugReport = createBugReport((report) => paint({ report }));
var Report = () => /* @__PURE__ */ a(ReportForm, {
	...state.report,
	onText: (text) => bugReport.type(text),
	onSend: () => void bugReport.send()
});
var roots = [
	[document.querySelector("#menuRoot .theme-pick"), () => /* @__PURE__ */ a(Theme, {})],
	[document.getElementById("menuModes"), () => /* @__PURE__ */ a(Modes, {})],
	[document.getElementById("menuDevTools"), () => /* @__PURE__ */ a(Tools, {})],
	[document.querySelector("#menuRoot .menu-nav"), () => /* @__PURE__ */ a(Nav, {})],
	[document.getElementById("menuMapShow"), () => /* @__PURE__ */ a(MapLayers, {})],
	[document.getElementById("menuLanguage"), () => /* @__PURE__ */ a(Language, {})],
	[document.getElementById("menuReport"), () => /* @__PURE__ */ a(Report, {})],
	[document.getElementById("menuLocation"), () => /* @__PURE__ */ a(WithdrawLocation, { onWithdraw: withdraw })]
];
function paint(patch) {
	state = {
		...state,
		...patch
	};
	for (const [root, view] of roots) if (root) K(view(), root);
}
var settingsMenu = {
	press(id, on) {
		paint({ pressed: {
			...state.pressed,
			[id]: on
		} });
	},
	hide(id, hidden) {
		paint({ hidden: {
			...state.hidden,
			[id]: hidden
		} });
	},
	race(want) {
		paint({ race: want });
	},
	nation(want) {
		paint({ nation: want });
	},
	speed(speed, note) {
		paint({
			speed,
			speedNote: note
		});
	},
	icons(coaster, speed) {
		paint({ icons: {
			coaster,
			speed
		} });
	},
	theme(choice) {
		paint({ theme: choice });
	},
	language(choice) {
		paint({ language: choice });
	},
	developer(on) {
		paint({ developer: on });
	},
	location(agreed) {
		paint({ location: agreed });
	},
	sky(html, night, label) {
		paint({ sky: {
			html,
			night,
			label
		} });
	},
	on(more) {
		Object.assign(handlers.switches, more.switches);
		if (more.race) handlers.race = more.race;
		if (more.nation) handlers.nation = more.nation;
		if (more.speed) handlers.speed = more.speed;
		if (more.theme) handlers.theme = more.theme;
		if (more.language) handlers.language = more.language;
		if (more.withdrawLocation) handlers.withdrawLocation = more.withdrawLocation;
	}
};
var once = [
	[document.querySelector("#settingsPanel .menu-head"), /* @__PURE__ */ a(DrawerHead, { title: tr("메뉴") })],
	[document.getElementById("accountItem"), /* @__PURE__ */ a(AccountRows, {})],
	[document.getElementById("menuSources"), /* @__PURE__ */ a(SourceList, {})]
];
for (const [root, view] of once) if (root) K(view, root);
paint({});
export { settingsMenu };
