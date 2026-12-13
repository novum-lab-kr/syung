import { tr } from "../../i18n/index.mjs";
import { RETRO_DELTA } from "./style.mjs";
// web/modes/retro/index.mts
var retro_default = {
	id: "retro",
	from: "simcity",
	label: tr("레트로"),
	settings: {
		map: {
			pixel: { enabled: true },
			fov: 12,
			buildings: "osm"
		},
		city: {
			zoomOutBasic: false,
			realRoads: false,
			pack: RETRO_DELTA
		}
	}
};
export { retro_default as default };
