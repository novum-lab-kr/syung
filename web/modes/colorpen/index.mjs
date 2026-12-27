import { tr } from "../../i18n/index.mjs";
import { COLORPEN_DELTA } from "./style.mjs";
// web/modes/colorpen/index.mts
var colorpen_default = {
	id: "colorpen",
	from: "simcity",
	label: tr("색 펜"),
	settings: {
		map: { shops: false },
		city: {
			zoomOutBasic: false,
			pack: COLORPEN_DELTA
		}
	}
};
export { colorpen_default as default };
