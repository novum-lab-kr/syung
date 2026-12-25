import { publicWordsReady, withLang } from "../i18n/index.mjs";
import { serverUrl } from "../lib/server_url.mjs";
import { __vitePreload } from "../_virtual/_vite/preload-helper.mjs";
import { loadPlaceNames } from "../lib/place-book.mjs";
import { characterOf } from "../lib/ride-along.mjs";
import { SHARE_POLL_MS, readShareReply, shareCard, shareDevice, shareEndedView, shareNames, shareSettled, shareStoreLinks } from "../lib/ride-share.mjs";
// web/ui/ride_watch.mts
function createRideWatch({ id, drawRideCard, look, lineColor }) {
	const host = document.createElement("div");
	host.className = "rg-host";
	document.body.append(host);
	let reply = id ? null : {
		ok: true,
		status: "ended"
	}, failed = false, painted = "";
	let pollTimer = 0, asking = false;
	const actions = {
		close: () => {},
		detour: () => {},
		follow: () => {}
	};
	const stores = shareStoreLinks(shareDevice(navigator.userAgent, navigator.maxTouchPoints));
	function drawEnded(image, flip) {
		drawRideCard(host, null, actions);
		const view = shareEndedView({
			image,
			flip,
			stores
		});
		__vitePreload(() => import("../components/share_ended.mjs").then((module) => module.drawShareEnded(host, view)), [], import.meta.url).catch((error) => console.warn("끝난 화면을 띄우지 못했어요", error));
	}
	function draw() {
		const character = characterOf(look());
		if (reply?.status === "ended") {
			if (painted !== "ended") {
				painted = "ended";
				drawEnded(character.file, character.flip);
			}
			return;
		}
		const next = shareCard(reply && shareNames(reply), {
			image: character.file,
			flip: character.flip,
			colorOf: lineColor
		}, failed);
		const text = JSON.stringify(next);
		if (text === painted) return;
		painted = text;
		drawRideCard(host, next, actions);
	}
	async function poll() {
		pollTimer = 0;
		if (!id || asking || document.hidden) return;
		asking = true;
		try {
			const response = await fetch(serverUrl(`./api/ride/share/${encodeURIComponent(id)}`), withLang({ cache: "no-store" }));
			const answer = response.ok ? readShareReply(await response.json()) : null;
			failed = !answer;
			if (answer) reply = answer;
		} catch {
			failed = true;
		} finally {
			asking = false;
		}
		draw();
		if (reply && shareSettled(reply)) return;
		pollTimer = setTimeout(() => void poll(), SHARE_POLL_MS);
	}
	document.addEventListener("visibilitychange", () => {
		if (document.hidden || asking || reply && shareSettled(reply)) return;
		if (pollTimer) clearTimeout(pollTimer);
		poll();
	});
	document.body.classList.add("riding-along");
	draw();
	publicWordsReady().then(draw);
	loadPlaceNames().then(draw);
	if (!reply || !shareSettled(reply)) poll();
}
export { createRideWatch };
