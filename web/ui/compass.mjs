import { createHeadingFeed, readOrientation } from "../lib/heading.mjs";
// web/ui/compass.mts
function createCompass({ wanted, on }) {
	const feed = createHeadingFeed(on);
	const type = "ondeviceorientationabsolute" in window ? "deviceorientationabsolute" : "deviceorientation";
	let listening = false;
	const hear = (event) => {
		if (!wanted()) return sync();
		feed.push(readOrientation(event, screen.orientation?.angle ?? 0));
	};
	function sync() {
		const want = wanted();
		if (want === listening) return;
		listening = want;
		if (want) window.addEventListener(type, hear);
		else {
			window.removeEventListener(type, hear);
			feed.clear();
		}
	}
	function ask() {
		window.DeviceOrientationEvent?.requestPermission?.().then((answer) => {
			if (answer !== "granted" || !listening) return;
			window.removeEventListener(type, hear);
			window.addEventListener(type, hear);
		}, () => {});
	}
	return {
		sync,
		ask
	};
}
export { createCompass };
