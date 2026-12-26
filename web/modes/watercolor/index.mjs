import { tr } from "../../i18n/index.mjs";
import { WATERCOLOR_DELTA } from "./style.mjs";
// web/modes/watercolor/index.mts
var watercolor_default = {
	id: "watercolor",
	from: "simcity",
	label: tr("수채화"),
	settings: {
		map: { shops: false },
		city: {
			zoomOutBasic: false,
			pack: WATERCOLOR_DELTA
		}
	}
};
export { watercolor_default as default };
