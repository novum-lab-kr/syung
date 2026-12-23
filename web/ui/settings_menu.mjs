import { tr } from "../i18n/index.mjs";
import { render as K } from "../npm/preact/dist/preact.mjs";
import { jsx as a } from "../npm/preact/jsx-runtime/dist/jsxRuntime.mjs";
import { DrawerHead } from "../components/drawer.mjs";
import { AccountRows, CityModes, DevModeSwitch, DeviceSettings, LanguagePicker, MapLayerSettings, MenuNav, SourceList, ThemePicker } from "../components/settings.mjs";
import { LOCATION_WITHDRAW_TEXT } from "../user/location_consent.mjs";
var state = {
	pressed: Object.fromEntries([
		"toggleFlat",
		"toggleSimcity",
		"toggleJoseon",
		"toggleStarcraft",
		"toggleRetro",
		"toggleNation",
		"toggleCoaster",
		"togglePrebuild",
		"toggleSaver",
		"toggleEvents",
		"toggleFunPlaces",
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
	location: null,
	sky: {
		html: "",
		night: false
	},
	language: "auto"
};
var handlers = { switches: {} };
var Modes = () => /* @__PURE__ */ a(CityModes, {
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
var Device = () => /* @__PURE__ */ a(DeviceSettings, {
	prebuild: state.pressed.togglePrebuild,
	saver: state.pressed.toggleSaver,
	onPrebuild: () => handlers.switches.togglePrebuild?.(),
	onSaver: () => handlers.switches.toggleSaver?.(),
	location: state.location === null ? void 0 : {
		agreed: state.location,
		...LOCATION_WITHDRAW_TEXT,
		onWithdraw: () => handlers.withdrawLocation?.()
	}
});
var MapLayers = () => /* @__PURE__ */ a(MapLayerSettings, {
	events: state.pressed.toggleEvents,
	funPlaces: state.pressed.toggleFunPlaces,
	onFunPlaces: () => handlers.switches.toggleFunPlaces?.(),
	crowd: state.pressed.toggleCrowd,
	shadows: state.pressed.toggleShadows,
	onEvents: () => handlers.switches.toggleEvents?.(),
	onCrowd: () => handlers.switches.toggleCrowd?.(),
	onShadows: () => handlers.switches.toggleShadows?.()
});
var DevMode = () => /* @__PURE__ */ a(DevModeSwitch, {
	on: state.pressed.toggleDevMode,
	onClick: () => handlers.switches.toggleDevMode?.()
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
var roots = [
	[document.querySelector("#menuRoot .theme-pick"), () => /* @__PURE__ */ a(Theme, {})],
	[document.getElementById("menuModes"), () => /* @__PURE__ */ a(Modes, {})],
	[document.getElementById("menuDevice"), () => /* @__PURE__ */ a(Device, {})],
	[document.getElementById("menuMapShow"), () => /* @__PURE__ */ a(MapLayers, {})],
	[document.getElementById("menuDevMode"), () => /* @__PURE__ */ a(DevMode, {})],
	[document.getElementById("menuLanguage"), () => /* @__PURE__ */ a(Language, {})]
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
	[document.querySelector("#menuRoot .menu-nav"), /* @__PURE__ */ a(MenuNav, { language: document.documentElement.dataset.app !== "map" })],
	[document.getElementById("menuSources"), /* @__PURE__ */ a(SourceList, {})]
];
for (const [root, view] of once) if (root) K(view, root);
paint({});
export { settingsMenu };
