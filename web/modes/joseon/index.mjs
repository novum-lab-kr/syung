import { tr } from "../../i18n/index.mjs";
import { JOSEON_DELTA } from "./style.mjs";
// web/modes/joseon/index.mts
var joseon_default = {
	id: "joseon",
	from: "simcity",
	label: tr("조선"),
	settings: {
		city: {
			zoomOutBasic: false,
			realRoads: false,
			pack: JOSEON_DELTA,
			groundTexture: true,
			life: {
				cars: false,
				crossings: false
			},
			landmarks: "wood-tower"
		},
		map: {
			exitLook: "jangseung",
			buildings: "osm"
		},
		trains: { look: "fleet" },
		me: { look: "seonbi" },
		buses: {
			look: "palanquin",
			size: "screen"
		},
		sun: { lowHouseM: 5 }
	}
};
export { joseon_default as default };
