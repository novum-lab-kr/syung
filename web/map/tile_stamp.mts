// 타일 자료 열쇠: 「지금 map.querySourceFeatures 로 물으면 지난번과 같은 것이 나오는가」를 feature 를 풀지 않고 가린다.
// 이름 · 가게 계산(ui/building_shops.mts · city/roof_labels.mts)은 지도가 멈추거나 타일이 올 때마다 도는데, 절반 넘게는 같은 타일로 되풀이였다(2026-12-17 심시티 서울 왕복에서 잼).
//  · 답을 정하는 것(maplibre 6.11 querySourceFeatures): 그 source 의 타일 관리자 → 그리는 타일 번호 차례 → 타일마다 받은 원자료 버퍼
//  · 층 필터만 바뀌어 타일을 다시 나눌 때는 버퍼가 그대로다(열쇠도 그대로) · 새로 받으면 새 버퍼 · source 를 다시 넣으면(모드 · 테마) 새 관리자
//  · 버퍼는 쥐지 않고 번호만 붙인다(WeakMap) — 화면 밖 타일 원자료가 이 때문에 메모리에 남지 않게
// 안쪽 칸이 없으면(판이 바뀜 · 시험의 가짜 지도) null = 모른다 → 부르는 쪽은 늘 다시 계산한다
interface StampTile { latestFeatureIndex?:{ rawTileData?:object | null } | null }
interface StampManager { getRenderableIds?():string[]; getTileByID?(id:string):StampTile | undefined }
export type TileStamp = (sourceId:string) => string | null;

export function createTileStamp(map:object):TileStamp {
  const numbers = new WeakMap<object, number>();
  let last = 0;
  const numberOf = (thing:object):number => {
    let found = numbers.get(thing);
    if (!found) { found = ++last; numbers.set(thing, found) }
    return found;
  };
  return sourceId => {
    const manager = (map as { style?:{ tileManagers?:Record<string, StampManager | undefined> } }).style?.tileManagers?.[sourceId];
    if (!manager?.getRenderableIds || !manager.getTileByID) return null;
    let stamp = `${numberOf(manager)}`;
    for (const id of manager.getRenderableIds()) {
      const raw = manager.getTileByID(id)?.latestFeatureIndex?.rawTileData;
      stamp += `,${id}:${raw ? numberOf(raw) : 0}`;
    }
    return stamp;
  };
}
// 열쇠 여럿을 하나로 — 하나라도 모르면(null) 모른다
export const joinStamps = (...parts:(string | number | null)[]):string | null => parts.includes(null) ? null : parts.join('|');
