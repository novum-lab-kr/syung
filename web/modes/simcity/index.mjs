import { tr } from "../../i18n/index.mjs";
// web/modes/simcity/index.mts
var simcity_default = {
	id: "simcity",
	from: "basic",
	label: tr("심시티"),
	settings: {
		map: { paletteKind: "city" },
		city: {
			enabled: true,
			xray: true,
			heritage: true,
			zoomOutBasic: true,
			realRoads: true,
			lowRise: { maxHeightM: 14 }
		},
		track: { kind: "viaduct" },
		trains: { body: "slim" },
		buses: { size: "ground" },
		me: { look: "builder" }
	}
};
export { simcity_default as default };
