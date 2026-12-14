import { tr } from "../../i18n/index.mjs";
// web/modes/flat/index.mts
var flat_default = {
	id: "flat",
	label: tr("평면"),
	settings: {
		map: {
			view: "flat",
			buildings3d: false
		},
		trains: { look: "dot" },
		buses: { look: "dot" }
	}
};
export { flat_default as default };
