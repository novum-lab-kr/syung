// 바탕 지도 타일 셈 Worker(2026-12-15 바탕 지도 정밀화 1단계): 화면 쪽(map/tile_jobs.mts)이 받은 타일 바이트를 보내면 여기서 셈해 돌려준다 —
//  실폭도로 타일 만들기(map/real_roads.mts buildRoadTile — 한 장 9~215 ms 라 화면 쪽에서 돌면 지도가 멈칫한다) ·
//  건물 타일 합치기(map/building_merge.mts mergeBuildingTiles — 국토부 + 겹치지 않는 OSM · 3단계).
// 받기(fetch)는 화면 쪽이 한다: 앱 지도 모드의 서버 주소(lib/server_url.mts)가 document 를 보고, 브라우저 캐시도 화면 쪽과 같이 쓴다.
// 한 번에 일 하나 — 화면 쪽이 하나 끝나야 다음을 보낸다(끊긴 일은 보내기 전에 버린다). 결과 바이트는 옮겨(transfer) 돌려준다.
import { buildRoadTile } from './real_roads.mts';
import { mergeBuildingTiles } from './building_merge.mts';

// 화면 쪽이 보내는 일(바이트는 옮겨 받는다 — 없으면 null)
//  road: 실폭도로 면(roads) + OFM → 지도 타일 · bld: 국토부 건물(kr) + OFM → 합친 건물 타일
export type TileJob = { id:number; kind:'road'; roads:ArrayBuffer | null; ofm:ArrayBuffer | null; z:number; y:number } | { id:number; kind:'bld'; kr:ArrayBuffer; ofm:ArrayBuffer };
// 일 하나 셈(화면 쪽 map/tile_jobs.mts runHere 도 같은 셈 — 이 파일을 화면 쪽에서 import 하면 self.onmessage 가 걸려 따로 둔다)
function runTileJob(job:TileJob):Uint8Array {
  return job.kind === 'bld' ? mergeBuildingTiles(new Uint8Array(job.kr), new Uint8Array(job.ofm)) : buildRoadTile(bytes(job.roads), bytes(job.ofm), { z: job.z, y: job.y });
}
export type TileReply = { id:number; data:ArrayBuffer } | { id:number; error:string };
// Worker 의 전역(tsconfig 는 DOM 만 — postMessage 의 옮기기 목록 칸만)
interface WorkerScope { postMessage(message:unknown, transfer:Transferable[]):void }

function bytes(buffer:ArrayBuffer | null) { return buffer ? new Uint8Array(buffer) : null }

self.onmessage = (event:MessageEvent<TileJob>) => {
  const job = event.data, scope = self as unknown as WorkerScope;
  try {
    const out = runTileJob(job);
    // 바이트가 버퍼 일부면(받은 면 타일 그대로 돌려줄 때는 버퍼 전체) 그 부분만 새 버퍼로
    const data = out.byteOffset === 0 && out.byteLength === out.buffer.byteLength ? out.buffer as ArrayBuffer : out.slice().buffer;
    scope.postMessage({ id: job.id, data } satisfies TileReply, [data]);
  } catch (err) { scope.postMessage({ id: job.id, error: String((err as Error)?.stack ?? err) } satisfies TileReply, []) }
};
