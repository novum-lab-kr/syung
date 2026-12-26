import { tr } from "../../i18n/index.mjs";
import { SKETCH_DELTA } from "./style.mjs";
// web/modes/sketch/index.mts
var sketch_default = {
	id: "sketch",
	from: "simcity",
	label: tr("스케치"),
	settings: {
		map: { shops: false },
		city: {
			zoomOutBasic: false,
			pack: SKETCH_DELTA
		}
	}
};
export { sketch_default as default };
