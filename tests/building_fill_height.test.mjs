// 국토부 자료에 높이 · 층수가 없는 건물을 같은 건물인 OSM 건물의 높이로 채우기(2026-12-28 · map/building_merge.mts) — 수락리버시티 단지가 기본값 9 m 로 낮게 서던 것
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeBuildingTiles } from '../web/map/building_merge.mts';
import { encodeLayer, readLayer } from '../web/map/real_roads.mts';
import { buildingHeightM } from '../web/map/building_props.mts';

const rect = (x, y, width, height) => [[x, y], [x + width, y], [x + width, y + height], [x, y + height], [x, y]];
const building = (parts, props = {}) => ({ type: 3, parts, props });
const osm = (parts, render_height, render_min_height = 0) => building(parts, { render_height, render_min_height });
const tile = (...feats) => encodeLayer('building', feats, 4096);
// 국토부 건물들의 높이(합친 타일의 앞쪽이 국토부 건물)
const heights = (own, extra) => readLayer(mergeBuildingTiles(tile(...own), tile(...extra)), 'building').feats.slice(0, own.length).map(feat => buildingHeightM(feat.props));
const slab = rect(1000, 1000, 100, 30);   // 약 47 × 14 m 아파트 한 동

test('높이 · 층수가 없으면 같은 건물인 OSM 건물의 높이로 선다(윤곽이 조금 어긋나도)', () => {
  assert.deepEqual(heights([building([slab])], [osm([rect(1006, 1004, 96, 28)], 43)]), [43]);
});

test('OSM 이 높이가 같은 여러 동을 한 피처로 묶어 줘도 동마다 맞춘다', () => {
  const second = rect(1000, 1200, 100, 30);
  assert.deepEqual(heights([building([slab]), building([second])], [osm([slab, second, rect(3000, 3000, 100, 30)], 34)]), [34, 34]);
});

test('국토부에 높이나 층수가 있으면 그대로 둔다', () => {
  const other = rect(1000, 1200, 100, 30);
  assert.deepEqual(heights([building([slab], { height: 20 }), building([other], { floors: 5 })], [osm([slab, other], 43)]), [20, 16]);
});

test('OSM 기본값 5 m · 0 이하 · 땅에서 서지 않는 위층 조각은 높이로 쓰지 않는다', () => {
  for (const extra of [osm([slab], 5), osm([slab], 0), osm([slab], -3), osm([slab], 43, 20)]) assert.deepEqual(heights([building([slab])], [extra]), [NaN]);
});

test('같은 건물인지 애매하면 채우지 않는다', () => {
  const podium = rect(1000, 1000, 100, 100);
  assert.deepEqual(heights([building([podium])], [osm([slab], 43)]), [NaN], '큰 윤곽 안의 한 동');
  assert.deepEqual(heights([building([podium])], [osm([slab], 43), osm([rect(1000, 1060, 100, 30)], 34)]), [NaN], '윤곽 하나에 여러 동');
  assert.deepEqual(heights([building([slab])], [osm([podium], 43)]), [NaN], 'OSM 윤곽이 훨씬 크다');
  assert.deepEqual(heights([building([slab])], [osm([rect(1000, 1000, 70, 30)], 43), osm([rect(1070, 1000, 30, 30)], 12)]), [NaN], '높이가 다른 건물이 같이 걸린다');
  assert.deepEqual(heights([building([slab]), building([rect(1000, 1030, 100, 20)], { floors: 2 })], [osm([rect(1000, 1000, 100, 50)], 43)]), [NaN, 6.4], 'OSM 건물에 다른 국토부 건물이 같이 걸린다');
});

test('옥상 조각처럼 조금만 걸친 것은 채우기를 막지 않는다', () => {
  assert.deepEqual(heights([building([slab])], [osm([slab], 43), osm([rect(1040, 1010, 20, 15)], 48)]), [43]);
});
