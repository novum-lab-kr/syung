import { tr } from "../../i18n/index.mjs";
import { mergeSettings } from "../merge.mjs";
import { RETRO_DELTA } from "./style.mjs";
import { VILLAGE_DELTA } from "./village.mjs";
import { useRetroSigns } from "./signs.mjs";
import { usePlaceNames } from "./place_names.mjs";
// web/modes/retro/index.mts
var SETTINGS = {
	map: {
		pixel: {
			enabled: true,
			size: 2
		},
		fov: 12,
		shops: false
	},
	city: {
		zoomOutBasic: false,
		groundTexture: true,
		pack: RETRO_DELTA
	}
};
useRetroSigns();
usePlaceNames();
var retro_default = {
	id: "retro",
	from: "simcity",
	label: tr("레트로"),
	settings: mergeSettings(SETTINGS, { city: { pack: VILLAGE_DELTA } })
};
export { retro_default as default };
