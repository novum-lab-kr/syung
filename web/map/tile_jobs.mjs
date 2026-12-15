import { buildRoadTile } from "./real_roads.mjs";
import { mergeBuildingTiles } from "./building_merge.mjs";
// web/map/tile_jobs.mts
var queue = [];
var slots = null;
var nextId = 1;
var aborted = () => new DOMException("aborted", "AbortError");
var ownBuffer = (bytes) => {
	if (!bytes) return null;
	return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer;
};
var settle = (pending, done) => {
	if (pending.settled) return;
	pending.settled = true;
	done();
};
function runHere(pending) {
	const { job } = pending;
	try {
		const out = job.kind === "bld" ? mergeBuildingTiles(new Uint8Array(job.kr), new Uint8Array(job.ofm)) : buildRoadTile(job.roads && new Uint8Array(job.roads), job.ofm && new Uint8Array(job.ofm), {
			z: job.z,
			y: job.y
		});
		settle(pending, () => pending.resolve(out));
	} catch (err) {
		settle(pending, () => pending.reject(err));
	}
}
function dropWorkers(reason) {
	console.warn("tile-jobs: Worker 를 못 써 화면 쪽에서 셈한다", reason);
	const busy = (slots ?? []).flatMap((slot) => {
		try {
			slot.worker.terminate();
		} catch {}
		return slot.busy ? [slot.busy] : [];
	});
	slots = [];
	for (const pending of [...busy, ...queue.splice(0)]) if (!pending.settled) runHere(pending);
}
function startWorkers() {
	if (slots) return slots;
	slots = [];
	if (typeof Worker === "undefined") return slots;
	const count = (globalThis.navigator?.hardwareConcurrency ?? 2) >= 4 ? 2 : 1;
	try {
		for (let i = 0; i < count; i++) {
			const slot = {
				worker: new Worker(new URL(
					/* @vite-ignore */
					new URL("../assets/tile_worker-CREbD7d-.js", import.meta.url).href,
					"" + import.meta.url
				), { type: "module" }),
				busy: null
			};
			slot.worker.onmessage = (event) => finish(slot, event.data);
			slot.worker.onerror = (event) => {
				event.preventDefault();
				dropWorkers(event.message || event);
			};
			slots.push(slot);
		}
	} catch (err) {
		dropWorkers(err);
	}
	return slots;
}
function finish(slot, reply) {
	const pending = slot.busy;
	slot.busy = null;
	if (pending && pending.job.id === reply.id) {
		if ("data" in reply) settle(pending, () => pending.resolve(new Uint8Array(reply.data)));
		else settle(pending, () => pending.reject(new Error(reply.error)));
	}
	pump();
}
function pump() {
	for (const slot of slots ?? []) while (!slot.busy && queue.length) {
		const pending = queue.shift();
		if (pending.settled) continue;
		if (pending.signal.aborted) {
			settle(pending, () => pending.reject(aborted()));
			continue;
		}
		slot.busy = pending;
		const { job } = pending;
		slot.worker.postMessage(job, (job.kind === "bld" ? [job.kr, job.ofm] : [job.roads, job.ofm]).filter((buffer) => buffer != null));
	}
}
function buildRoadTileOff(roads, ofm, at, signal) {
	if (!ofm) return Promise.resolve(buildRoadTile(roads, null, at));
	return send({
		id: nextId++,
		kind: "road",
		roads: ownBuffer(roads),
		ofm: ownBuffer(ofm),
		z: at.z,
		y: at.y
	}, signal);
}
function mergeBuildingTilesOff(kr, ofm, signal) {
	return send({
		id: nextId++,
		kind: "bld",
		kr: ownBuffer(kr),
		ofm: ownBuffer(ofm)
	}, signal);
}
function send(job, signal) {
	if (signal.aborted) return Promise.reject(aborted());
	return new Promise((resolve, reject) => {
		const pending = {
			job,
			signal,
			resolve,
			reject,
			settled: false
		};
		signal.addEventListener("abort", () => {
			const index = queue.indexOf(pending);
			if (index >= 0) queue.splice(index, 1);
			settle(pending, () => reject(aborted()));
		}, { once: true });
		if (!startWorkers().length) {
			runHere(pending);
			return;
		}
		queue.push(pending);
		pump();
	});
}
export { buildRoadTileOff, mergeBuildingTilesOff };
