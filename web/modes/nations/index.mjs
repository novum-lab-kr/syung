import { tr } from "../../i18n/index.mjs";
import { SEOUL_KEEP } from "../starcraft/style.mjs";
import { GREECE_DELTA } from "./greece.mjs";
import { NETHERLANDS_DELTA } from "./netherlands.mjs";
import { PARIS_DELTA } from "./paris.mjs";
import { EGYPT_DELTA } from "./egypt.mjs";
// web/modes/nations/index.mts
var withModels = (pack, kind) => ({
	...pack,
	race: {
		kind,
		keep: SEOUL_KEEP
	}
});
var GREECE = {
	id: "greece",
	from: "simcity",
	label: tr("그리스"),
	settings: {
		map: { buildings: "osm" },
		city: {
			zoomOutBasic: false,
			realRoads: false,
			heritage: false,
			pack: withModels(GREECE_DELTA, "greece")
		}
	}
};
var NETHERLANDS = {
	id: "netherlands",
	from: "simcity",
	label: tr("네덜란드"),
	settings: {
		map: { buildings: "osm" },
		city: {
			zoomOutBasic: false,
			realRoads: false,
			heritage: false,
			pack: withModels(NETHERLANDS_DELTA, "netherlands")
		}
	}
};
var PARIS = {
	id: "paris",
	from: "simcity",
	label: tr("파리"),
	settings: {
		map: { buildings: "osm" },
		city: {
			zoomOutBasic: false,
			realRoads: false,
			heritage: false,
			pack: withModels(PARIS_DELTA, "paris")
		}
	}
};
var EGYPT = {
	id: "egypt",
	from: "simcity",
	label: tr("이집트"),
	settings: {
		map: { buildings: "osm" },
		city: {
			zoomOutBasic: false,
			realRoads: false,
			heritage: false,
			pack: withModels(EGYPT_DELTA, "egypt")
		}
	}
};
var nations_default = [
	GREECE,
	NETHERLANDS,
	PARIS,
	EGYPT
];
export { EGYPT, GREECE, NETHERLANDS, PARIS, nations_default as default };
