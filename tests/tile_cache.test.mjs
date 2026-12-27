import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { capTileCache } from '../web/map/tile_cache.mts';

test('정한 source 에만 화면 밖 타일 한도를 두고, source 를 다시 넣어도 다시 둔다', () => {
  let heard;
  const map = { on:(name, listener) => { assert.equal(name, 'sourcedata'); heard = listener }, style:{ tileManagers:{ roads:{ _maxTileCacheSize:null }, stations:{ _maxTileCacheSize:null } } } };
  capTileCache(map, { roads:8 });
  heard({ sourceId:'roads' }); heard({ sourceId:'stations' });
  assert.equal(map.style.tileManagers.roads._maxTileCacheSize, 8);
  assert.equal(map.style.tileManagers.stations._maxTileCacheSize, null);
  map.style.tileManagers.roads = { _maxTileCacheSize:null };
  heard({ sourceId:'roads' });
  assert.equal(map.style.tileManagers.roads._maxTileCacheSize, 8);
  delete map.style.tileManagers.roads;
  assert.doesNotThrow(() => heard({ sourceId:'roads' }));
});

test('maplibre 가 한도를 읽는 안쪽 이름이 그대로다(판을 올리면 여기서 안다)', () => {
  const code = fs.readFileSync(new URL('../web/vendor/maplibre-gl.mjs', import.meta.url), 'utf8');
  assert.match(code, /typeof this\._maxTileCacheSize==`number`\?Math\.min\(this\._maxTileCacheSize/);
  assert.match(code, /\.tileManagers\[/);   // (우리가 한도를 넣으러 찾아가는 칸)
});
