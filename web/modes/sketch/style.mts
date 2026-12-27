// 스케치 모드의 도시 팩: 심시티 팩에서 다른 것만 — 종이 바탕 · 옅은 파스텔 벽 · 펜 선(팩 watercolor) · 펜 길 · 손으로 그린 나무.
// 그림체 뼈대(팩 watercolor · props.toy.sketch · road)는 물감 모드(수채화 — 다음 단계)와 같이 쓴다: 그 모드는 값만 다른 팩을 얹는다.
import { mergeSettings, type Settings } from '../merge.mts';

type Pair = { light:string; dark:string };
export const pair = (light:string, dark:string):Pair => ({ light, dark });
export const roads = (main:Pair, small:Pair) => ({
  classes: Object.fromEntries(['motorway', 'primary', 'secondary', 'tertiary', 'minor', 'service'].map((cls, rank) => [cls, { colors: rank < 4 ? main : small }])),
  lane: { opacity: { light: 0, dark: 0 } }, centerLine: { opacity: { light: 0, dark: 0 } },   // 차선은 그리지 않는다 — 붓 길 하나
});
type Walls = { light:string[]; dark:string[] };
const family = (wall:Walls, glass:Walls, roof:Walls) => ({ wall, glass, roof, facade: { reflectionScale: 0 } });
export function families(plain:Walls, brick:Walls, glass:Walls, roof:Walls) {
  const white = family(plain, glass, roof), red = family(brick, glass, roof);
  return { navyGlass: white, silverGlass: white, blueGlass: white, ivoryStone: white, warmStone: red, redBrick: red, paintedConcrete: white, plaster: white, galvanizedMetal: white };
}
export const roofs = (variants:Walls, pitched:Walls) => Object.fromEntries(['house', 'apartment', 'shop', 'office', 'industrial', 'civic'].map(type => [type, { roof: { variants, ...(type === 'house' ? { pitched: { colors: pitched } } : {}) } }]));
// 그림체가 달라도 같은 것(간판 · 옥상 기계 · 번화가 밤 불빛 없음)
export const COMMON = {
  useLook: false, groundDoors: false,
  signs: { minHeightM: 9999 },   // 간판 · 옥상 기계 없음: 그림이 어수선해진다
  buildingDefaults: { equipment: { minHeightM: 9999 } },
  night: { ground: { downtown: null } },
};
export const treeProps = (light:string[], dark:string[], trunk:Pair, size:number, sketch:'paint' | 'pen' | 'ink', extra:{ near?:{ zoom:[number, number]; size:number; park:number }; withBuildings?:boolean } = {}) => ({
  toy: { tree: size, upright: false, car: 1, sketch, ...extra },
  trees: { colors: { light, dark }, weights: [.45, .33, .22], trunk, maxVisible: { desktop: 1300, phone: 500 } },   // 색 칸 0 · 1 = 침엽수, 2 = 벚꽃
});

export const SKETCH_DELTA = mergeSettings(COMMON, {
  id: 'sketch',
  watercolor: { blotch: .1, pale: .34, moss: .08, ink: .9, inkWidth: .85, windows: .55, wash: .42, grain: .75, plot: pair('#F0DCCB', '#3C4048'), road: 'pen' },
  ground: {
    light: { base: '#F3EEE1', residential: '#F3EEE1', commercial: '#F1EADB', retail: '#F3E8DA', industrial: '#ECE9E0', civic: '#EFEDDF', hospital: '#F1EBE1', park: '#D3DFC0', grass: '#DCE5CA', forest: '#C3D4B2', water: '#C9DDE8', sidewalk: '#FBF8F0', ballast: '#DDD8CB' },
    dark: { base: '#2B2F36', residential: '#2B2F36', commercial: '#2E3138', retail: '#312F36', industrial: '#2B3036', civic: '#2D3237', hospital: '#2E3138', park: '#2A3835', grass: '#2D3A37', forest: '#25332F', water: '#2A3D50', sidewalk: '#3A3E45', ballast: '#35383E' },
  },
  roads: roads(pair('#FDFBF5', '#454A52'), pair('#FBF8F0', '#40454D')),
  materialFamilies: families(
    { light: ['#FBF7EC', '#F6F0E2', '#F4E7D6'], dark: ['#565B65', '#50555F', '#5A5A60'] }, { light: ['#F0CDBD', '#F4DCCB', '#F2E2C4'], dark: ['#655856', '#625B5C', '#605D59'] },
    { light: ['#C5D8DE', '#D3E0DC', '#E9DFB9'], dark: ['#343F4C', '#38424D', '#3B444D'] }, { light: ['#E7E4D8', '#DDE3DB', '#EBCDBF'], dark: ['#42474F', '#454B52', '#4E494B'] }),
  buildings: roofs({ light: ['#E6E5DA', '#D3E0E6', '#F0D3C5', '#F1ECDD'], dark: ['#434951', '#3F4A55', '#514A4C', '#4D5052'] }, { light: ['#EBC2B0', '#CFDCCB', '#EFD9BF'], dark: ['#554744', '#434E4C', '#574D45'] }),
  props: treeProps(['#9DB58B', '#AABFA9', '#F3D2D6'], ['#34463F', '#374647', '#76656F'], pair('#6B625A', '#4B4C50'), 3, 'pen'),
} as Settings);
