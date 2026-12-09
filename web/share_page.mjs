import { localizeDom } from "./i18n/index.mjs";
import { drawRideCard } from "./components/ride_card.mjs";
import { LINE_COLORS } from "./lib/line_colors.mjs";
import { startAnalytics } from "./lib/analytics.mjs";
import { shareIdFromPath } from "./lib/ride-share.mjs";
import { createRideWatch } from "./ui/ride_watch.mjs";
// web/share_page.mts
localizeDom(document);
var { id, path } = shareIdFromPath(location.pathname);
if (path) history.replaceState(history.state, "", path + location.search);
startAnalytics();
createRideWatch({
	id,
	drawRideCard,
	look: () => void 0,
	lineColor: (line) => LINE_COLORS[line]
});
