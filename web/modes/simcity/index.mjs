import { tr } from "../../i18n/index.mjs";
// web/modes/simcity/index.mts
var simcity_default = {
	id: "simcity",
	from: "basic",
	label: tr("미니 도시"),
	settings: {
		map: { paletteKind: "city" },
		city: {
			enabled: true,
			xray: true,
			heritage: true,
			zoomOutBasic: true,
			lowRise: { maxHeightM: 14 }
		},
		track: { kind: "viaduct" },
		trains: { body: "slim" },
		buses: { size: "ground" },
		me: { look: "builder" }
	}
};
export { simcity_default as default };
