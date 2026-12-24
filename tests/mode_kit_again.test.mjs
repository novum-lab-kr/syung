import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

// 모드 코드를 한 번 못 받아도 연결이 돌아오면 다시 켜진다(web/modes/kit_again.mts).
// 브라우저는 실패한 import 를 주소로 기억해 다시 요청하지 않는다(Chromium 153 · WebKit 27 의 하위 파일) — 여기서도 그렇게 흉내 낸다
const source = readFileSync(new URL('../web/maplibre_runtime.mts', import.meta.url), 'utf8');
const again = readFileSync(new URL('../web/modes/kit_again.mts', import.meta.url), 'utf8');
const AGAIN = './mode_kit_again.mjs';

function setup() {
  const from = source.indexOf('const MODE_KIT_DEPS='), to = source.indexOf('// city-build: 심시티 x-ray', from);
  assert.ok(from > 0 && to > from, '본체에서 loadModeKit 구간을 찾지 못함');
  const code = stripTypeScriptTypes(source.slice(from, to)).replace(/\bimport\(/g, 'browserImport(');
  const blocked = new Set(), remembered = new Map(), asked = [];
  class Part {}
  const names = ['RoofLabels', 'UnitConvoy', 'PixelPalette', 'LifeUnits', 'SkyUnits', 'FestoonLayer', 'NightBloom', 'CityBuildings', 'CityLandmarks', 'TurtleShips', 'CoasterTrain', 'RideTrack', 'RideLayer', 'CoasterRidePlacement'];
  const module = Object.fromEntries([...names, 'SLEEPER_M', 'sampleRideTracks'].map(name => [name, Part]));
  const browserImport = address => {
    if (!remembered.has(address)) {
      asked.push(address);
      const file = address.replace(/#.*/, '').replace(/\.m[jt]s$/, '');
      remembered.set(address, blocked.has(file) ? Promise.reject(new Error(`못 받음 ${address}`)) : Promise.resolve(address.startsWith(AGAIN) ? {kit: Array(17).fill(module)} : module));
    }
    return remembered.get(address);
  };
  const context = vm.createContext({browserImport, Promise, PHONE: false, map: {triggerRepaint() {}}, console: {warn() {}}, kitReady: false, kitLoad: null, kitAgain: 0, cityBuildings: null, cityLandmarks: null,
    ...Object.fromEntries(Object.keys(module).map(name => [name, null]))});
  vm.runInContext(code, context);
  return {blocked, asked, load: () => context.loadModeKit(), get ready() { return context.kitReady }};
}

test('평소에는 모드 파일을 하나씩만 받고 다시 받기 묶음은 부르지 않아요', async () => {
  const kit = setup();
  await Promise.all([kit.load(), kit.load()]); await kit.load();
  assert.equal(kit.ready, true);
  assert.equal(new Set(kit.asked).size, kit.asked.length);
  assert.ok(!kit.asked.some(address => address.startsWith(AGAIN)));
});

for (const [name, file] of [['모드 파일', './modes/joseon/turtle_ship'], ['같이 받는 파일', './city/buildings']])
  test(`${name}을 한 번 못 받아도 연결이 돌아오면 다시 켜져요`, async () => {
    const kit = setup(); kit.blocked.add(file);
    await assert.rejects(kit.load()); assert.equal(kit.ready, false);
    const before = kit.asked.length; kit.blocked.clear();
    await kit.load();
    assert.equal(kit.ready, true);
    assert.deepEqual(kit.asked.slice(before), [`${AGAIN}#1`]);   // 기억된 주소를 피해 한 파일만
  });

test('다시 받기도 실패하면 다음번엔 또 새 주소로 받아요', async () => {
  const kit = setup(); kit.blocked.add('./modes/joseon/turtle_ship').add('./mode_kit_again');
  for (let turn = 0; turn < 3; turn++) await assert.rejects(kit.load());
  kit.blocked.clear(); await kit.load(); await kit.load();
  assert.equal(kit.ready, true);
  assert.deepEqual(kit.asked.filter(address => address.startsWith(AGAIN)), [1, 2, 3].map(turn => `${AGAIN}#${turn}`));
});

test('다시 받기 묶음은 본체가 받는 모드 파일과 같은 차례예요', () => {
  const kit = [...source.match(/kitLoad\?\?=.*?Promise\.all\(\[([^\]]+)\]/)[1].matchAll(/import\('\.\/([^']+)'\)/g)].map(found => found[1]);
  const files = new Map([...again.matchAll(/^import \* as (\w+) from '([^']+)'/gm)].map(([, name, path]) => [name, new URL(path, 'http://x/modes/').pathname.slice(1)]));
  const order = again.match(/export const kit = \[([^\]]+)\]/)[1].split(',').map(name => files.get(name.trim()));
  assert.equal(kit.length, 17);
  assert.deepEqual(order, kit);
});
