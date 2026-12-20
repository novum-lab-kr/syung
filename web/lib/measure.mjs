// web/lib/measure.mts
function summarize(values) {
	if (!values.length) return null;
	const sorted = [...values].sort((left, right) => left - right);
	const rank = (share) => sorted[Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1)];
	return {
		avg: sorted.reduce((sum, value) => sum + value, 0) / sorted.length,
		p50: rank(.5),
		p90: rank(.9),
		max: sorted[sorted.length - 1],
		n: sorted.length
	};
}
function refreshHz(frameGaps) {
	const middle = summarize(frameGaps)?.p50;
	return middle ? 1e3 / middle : null;
}
function createHeadingClock(now = () => performance.now(), wall = () => Date.now()) {
	let last = 0;
	const gaps = [], delays = [];
	return {
		arrived(at) {
			const time = now();
			if (last) gaps.push(time - last);
			last = time;
			if (at !== null) delays.push(wall() - at);
		},
		reset() {
			last = 0;
			gaps.length = delays.length = 0;
		},
		take() {
			const taken = {
				gaps: summarize(gaps),
				delays: summarize(delays)
			};
			gaps.length = delays.length = 0;
			return taken;
		}
	};
}
var ms = (value) => value.toFixed(0);
var gapText = (stats) => stats ? `${ms(stats.avg)} / ${ms(stats.p90)} / ${ms(stats.max)} ms (${stats.n})` : "-";
var delayText = (stats) => stats ? `${ms(stats.p50)} / ${ms(stats.p90)} ms` : "-";
var platformName = (agent) => /Android/i.test(agent) ? "Android" : /iPhone|iPad|iPod/i.test(agent) ? "iOS" : /Mac OS X/i.test(agent) ? "Mac" : "기타";
export { createHeadingClock, delayText, gapText, platformName, refreshHz, summarize };
