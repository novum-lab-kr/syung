// 바탕 지도 타일 셈을 Worker(map/tile_worker.mts)에 맡기는 화면 쪽 창구(2026-12-15 바탕 지도 정밀화 1단계).
//  실폭도로 타일 만들기가 화면 쪽에서 돌면 한 장 9~215 ms 동안 지도가 멈칫한다 — 셈만 Worker 로, 받기는 부른 쪽(real_roads.mts loadRoadTile · buildings.mts loadTile)이 그대로 한다.
//  일 두 가지: 실폭도로 타일(buildRoadTileOff) · 건물 타일 합치기(mergeBuildingTilesOff — 국토부 + 겹치지 않는 OSM · 3단계).
//  Worker 마다 일 하나씩 보내고 나머지는 여기 줄에 둔다: 지도가 끊은 일(AbortSignal)은 보내기 전에 버린다.
//  Worker 를 못 띄우거나 Worker 가 죽으면 화면 쪽에서 그대로 셈한다(지도에서 길이 사라지지 않게).
// real_roads.mts 에 두지 않는 까닭: 도시 건물 Worker(city/worker.mts)가 real_roads.mts 를 부른다 — 거기 new Worker 가 있으면 Worker 안에 이 Worker 가 또 묶인다.
// 본체가 직접 import 하는 모듈(real_roads.mts · building_merge.mts)만 부른다(본체에 같은 단계 import 줄 — 첫 화면 요청 한 단계).
import { buildRoadTile } from './real_roads.mts';
import { mergeBuildingTiles } from './building_merge.mts';
import type { TileJob, TileReply } from './tile_worker.mts';

interface Pending { job:TileJob; signal:AbortSignal; resolve:(data:Uint8Array) => void; reject:(err:unknown) => void; settled:boolean }
interface Slot { worker:Worker; busy:Pending | null }

const queue:Pending[] = [];
let slots:Slot[] | null = null, nextId = 1;

const aborted = () => new DOMException('aborted', 'AbortError');
// 바이트를 옮길 버퍼로(버퍼 일부면 그 부분만 새로)
const ownBuffer = (bytes:Uint8Array | null):ArrayBuffer | null => {
  if (!bytes) return null;
  return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer as ArrayBuffer : bytes.slice().buffer;
};
const settle = (pending:Pending, done:() => void) => { if (pending.settled) return; pending.settled = true; done() };

// 화면 쪽에서 셈(Worker 가 없을 때 · 죽었을 때)
function runHere(pending:Pending) {
  const { job } = pending;
  try {
    const out = job.kind === 'bld' ? mergeBuildingTiles(new Uint8Array(job.kr), new Uint8Array(job.ofm))
      : buildRoadTile(job.roads && new Uint8Array(job.roads), job.ofm && new Uint8Array(job.ofm), { z: job.z, y: job.y });
    settle(pending, () => pending.resolve(out));
  } catch (err) { settle(pending, () => pending.reject(err)) }
}

// Worker 가 죽으면: 다 치우고 맡긴 일 · 줄의 일은 화면 쪽에서. 그 뒤로도 화면 쪽에서만
function dropWorkers(reason:unknown) {
  console.warn('tile-jobs: Worker 를 못 써 화면 쪽에서 셈한다', reason);
  const busy = (slots ?? []).flatMap(slot => { try { slot.worker.terminate() } catch { /* (이미 꺼짐) */ } return slot.busy ? [slot.busy] : [] });
  slots = [];
  for (const pending of [...busy, ...queue.splice(0)]) if (!pending.settled) runHere(pending);
}

function startWorkers():Slot[] {
  if (slots) return slots;
  slots = [];
  if (typeof Worker === 'undefined') return slots;
  // 둘이면 첫 화면 타일이 한 줄로 밀리지 않는다 — 코어가 적은 기기는 하나(셈하는 동안 화면 쪽 몫을 남긴다)
  const count = (globalThis.navigator?.hardwareConcurrency ?? 2) >= 4 ? 2 : 1;
  try {
    for (let i = 0; i < count; i++) {
      const slot:Slot = { worker: new Worker(new URL('./tile_worker.mts', import.meta.url), { type: 'module' }), busy: null };
      slot.worker.onmessage = (event:MessageEvent<TileReply>) => finish(slot, event.data);
      slot.worker.onerror = event => { event.preventDefault(); dropWorkers(event.message || event) };
      slots.push(slot);
    }
  } catch (err) { dropWorkers(err) }
  return slots;
}

function finish(slot:Slot, reply:TileReply) {
  const pending = slot.busy;
  slot.busy = null;
  if (pending && pending.job.id === reply.id) {
    if ('data' in reply) settle(pending, () => pending.resolve(new Uint8Array(reply.data)));
    else settle(pending, () => pending.reject(new Error(reply.error)));
  }
  pump();
}

// 쉬는 Worker 에 줄의 다음 일을(끊긴 일은 버린다)
function pump() {
  for (const slot of slots ?? []) {
    while (!slot.busy && queue.length) {
      const pending = queue.shift()!;
      if (pending.settled) continue;
      if (pending.signal.aborted) { settle(pending, () => pending.reject(aborted())); continue }
      slot.busy = pending;
      const { job } = pending;
      slot.worker.postMessage(job, (job.kind === 'bld' ? [job.kr, job.ofm] : [job.roads, job.ofm]).filter((buffer):buffer is ArrayBuffer => buffer != null));
    }
  }
}

// 실폭도로 타일 만들기(real_roads.mts buildRoadTile 과 같은 결과)를 Worker 에서. 들어온 바이트는 옮겨 보내니 부른 쪽은 다시 쓰지 않는다.
//  OFM 타일이 없으면 셈할 것이 없어(받은 면 그대로) 바로 돌려준다
export function buildRoadTileOff(roads:Uint8Array | null, ofm:Uint8Array | null, at:{ z:number; y:number }, signal:AbortSignal):Promise<Uint8Array> {
  if (!ofm) return Promise.resolve(buildRoadTile(roads, null, at));
  return send({ id: nextId++, kind: 'road', roads: ownBuffer(roads), ofm: ownBuffer(ofm), z: at.z, y: at.y }, signal);
}
// 건물 타일 합치기(building_merge.mts mergeBuildingTiles 와 같은 결과)를 Worker 에서. 들어온 바이트는 옮겨 보내니 부른 쪽은 다시 쓰지 않는다
export function mergeBuildingTilesOff(kr:Uint8Array, ofm:Uint8Array, signal:AbortSignal):Promise<Uint8Array> {
  return send({ id: nextId++, kind: 'bld', kr: ownBuffer(kr)!, ofm: ownBuffer(ofm)! }, signal);
}
function send(job:TileJob, signal:AbortSignal):Promise<Uint8Array> {
  if (signal.aborted) return Promise.reject(aborted());
  return new Promise<Uint8Array>((resolve, reject) => {
    const pending:Pending = { job, signal, resolve, reject, settled: false };
    signal.addEventListener('abort', () => {
      const index = queue.indexOf(pending);
      if (index >= 0) queue.splice(index, 1);
      settle(pending, () => reject(aborted()));   // (Worker 가 셈하는 중이면 결과는 버린다)
    }, { once: true });
    if (!startWorkers().length) { runHere(pending); return }
    queue.push(pending);
    pump();
  });
}
