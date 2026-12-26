// 레트로 「16비트 게임 마을」(2026-12-26 고른 시안 「나」): 크림 벽 · 큰 붉은 경사 지붕 · 흙길 · 둥근 나무 · 밤엔 따뜻한 등불. 레트로 바탕 팩(style.mts) 위에 다른 것만 덧쓴다.
// 밤 색: 낮 색을 같은 비율로 어둡게(색조는 그대로 — 남색 한 덩어리가 되지 않게)
function shade(colors:readonly string[], factor:number):string[] {
  return colors.map(hex => '#' + [1, 3, 5].map(at => Math.round(parseInt(hex.slice(at, at + 2), 16) * factor).toString(16).padStart(2, '0')).join(''));
}
const dayNight = (colors:readonly string[], factor:number) => ({ light: [...colors], dark: shade(colors, factor) });

const NIGHT = .55;
const CREAM = dayNight(['#EAD4AA', '#EAD4AA', '#E8B796'], NIGHT);
const CLAY = dayNight(['#E8B796', '#E4A672', '#EAD4AA'], NIGHT);
const ROOFS = dayNight(['#BE4A2F', '#A22633', '#D77643'], .5);
const GLASS = dayNight(['#124E89', '#124E89', '#3A4466'], .45);
const LIT = ['#FFC043', '#FFB238', '#FFD98A'];

// 재질 가족: 벽 색 · 지붕 색 · 큰 창(office 는 가족의 facade 를 쓴다)
const family = (wall:typeof CREAM) => ({ wall, glass: GLASS, roof: ROOFS, facade: { pattern: 'regular-grid', windowRatio: [.56, .56], reflectionScale: 0, bayM: 9 } });
// 지붕: 높은 건물까지 경사 지붕. boxFit — 조금 들쭉날쭉한 건물은 둘러싼 네모(넓이 1.35배까지)로 펴서 지붕을 얹는다(web/city/mesh.mts gable)
const roof = {
  variants: ROOFS, variantWeights: [.5, .3, .2],
  flat: { light: '#BE4A2F', dark: '#5f2518' },
  pitched: { probability: 1, maxHeightM: 400, areaM2: [30, 12000], riseMaxM: 16, riseHeightRatio: .45, boxFit: 1.35, colors: ROOFS, weights: [.5, .3, .2] },
};
const night = { litRatio: .55, groundFloorLitRatio: .7, temperatureWeights: [.6, .3, .1] };

export const VILLAGE_DELTA = {
  village: { squeeze: { aboveM: 22, ratio: .25 } },   // 기와 처마 · 문 · 차양 · 그림 간판(web/city/village_skin.mts). 22 m 위는 4분의 1만 남겨 마을 비율로(2026-12-26 사용자가 고른 시안 「나」)
  ground: {
    texture: { size: 192, pixelRatio: 1, blotch: 0, grain: 0, crumbs: 0, pebbles: 0, dot: 3 },   // 풀 · 꽃 · 흙 · 물결 도트(web/city/style.mts villagePattern)
    light: { base: '#63C74D', residential: '#63C74D', commercial: '#63C74D', retail: '#EAD4AA', industrial: '#C28569', civic: '#63C74D', hospital: '#63C74D', sidewalk: '#B86F50' },
    dark: { base: '#2f5c34', residential: '#2f5c34', commercial: '#2f5c34', retail: '#6b5b48', industrial: '#51382c', civic: '#2f5c34', hospital: '#2f5c34', sidewalk: '#4d3230' },
  },
  roads: {
    classes: {   // 흙길: 큰길은 짙은 흙, 골목은 모래
      motorway: { colors: { light: '#B86F50', dark: '#4d3230' } }, primary: { colors: { light: '#E4A672', dark: '#65483a' } },
      secondary: { colors: { light: '#E4A672', dark: '#65483a' } }, tertiary: { colors: { light: '#E4A672', dark: '#65483a' } },
      minor: { colors: { light: '#E8B796', dark: '#6b5043' } }, service: { colors: { light: '#E8B796', dark: '#6b5043' } },
    },
    lane: { colors: { light: '#EAD4AA', dark: '#8a7458' } }, centerLine: { colors: { light: '#EAD4AA', dark: '#8a7458' } },
  },
  classification: { mergedLowrise: { areaGreaterThanM2: 1000000 } },   // 넓고 낮은 건물도 경사 지붕을 얹게
  signs: { minHeightM: 9999 },   // 간판 끄기: 도트로 줄이면 지글거리기만 한다
  xray: { alpha: .1, edgeAlpha: .35 },   // 역 · 열차를 가린 건물 유리를 더 옅게 — 뒤 창이 고가 위에 덜 비친다(기본 .3 · .75)
  buildingDefaults: {
    floorsPerWindowRow: 3,   // 세 층에 창 한 줄
    equipment: { minHeightM: 9999 },   // 옥상 기계 끄기
    glass: { light: '#124E89', dark: '#0c2747' },
    waterproofRoof: { colors: { light: '#A22633', dark: '#51131a' } },
    litWindows: { colors: LIT, emission: .95, groundFloorEmission: 1, floorProbabilityMultiplier: [.9, 1.1] },
  },
  facadeFaces: { windowScale: { house: 1, apartment: 1, shop: 1, office: 1, industrial: 1, civic: 1 } },
  buildings: {
    house: { floorM: 5, bayM: 6, windowRatio: [.54, .54], pattern: 'regular-grid', roof, night },
    apartment: { floorM: 9, bayM: 9, windowRatio: [.54, .54], pattern: 'regular-grid', roof, night },
    shop: { floorM: 8, bayM: 8, windowRatio: [.56, .56], pattern: 'regular-grid', roof, night },
    office: { articulation: null, setback: null, floorM: 10, bayM: 9, windowRatio: [.56, .56], pattern: 'regular-grid', roof, night: { ...night, windowRatio: null, brightnessTiers: null, maxContiguousLitBays: 0, emission: .95, groundFloorEmission: 1, floorProbabilityMultiplier: [.9, 1.1] } },
    industrial: { floorM: 9, bayM: 10, windowRatio: [.5, .5], pattern: 'regular-grid', roof, night },
    civic: { floorM: 9, bayM: 9, windowRatio: [.54, .54], pattern: 'regular-grid', roof, night: { ...night, landuseLitRatio: { hospital: .6 } } },
  },
  materialFamilies: {
    navyGlass: family(CREAM), silverGlass: family(CREAM), blueGlass: family(CLAY), ivoryStone: family(CREAM), warmStone: family(CLAY),
    redBrick: family(CLAY), paintedConcrete: family(CREAM), plaster: family(CREAM), galvanizedMetal: family(CLAY),
  },
  props: {
    // far: 먼 줌에서는 나무가 도트 서너 칸이라 전부 가장자리 — 먹선(pixel_palette)은 투명한 바탕과 맞닿은 칸을 모두 검게 칠해 잎 색이 남지 않는다.
    // 그래서 zoom 구간 아래쪽으로 갈수록 명암 없이 색표에 있는 초록 하나로, 속이 남을 만큼 크게
    toy: { tree: 2.1, upright: false, car: 1.35, far: { zoom: [15.6, 16.4], grow: 2, leaf: '#3E8948', trunk: '#B86F50' } },   // 나무 · 차를 이만큼 키운다(web/city/life.mts — 심는 자리는 기본 팩 그대로)
    trees: { colors: { light: ['#265C42', '#3E8948', '#3E8948'], dark: ['#16362a', '#235033', '#235033'] }, trunk: { light: '#733E39', dark: '#3E2731' }, maxVisible: { desktop: 900, phone: 260 } },
    lamps: { heightM: 8, armM: 1.6, poleDiameterM: .5, light: '#FFC860', poolRadiusM: 4 },
    vehicles: { maxVisible: { desktop: 200, phone: 70 } },
    people: { heightM: 2.6, shoulderM: .8, maxVisible: { desktop: 110, phone: 35 } },
  },
  // ground.downtown 끄기: 가게가 모인 곳의 옅은 주황빛이 풀 · 건물 바닥의 초록과 섞이면 색표에서 가장 가까운 칸이 회색이 되어 땅에 얼룩이 졌다. 마을의 불빛은 창과 가로등이 낸다
  night: { ground: { downtown: null }, lights: { litRatioMul: 1.15, litRatioMax: .85, emissionMul: 1.6, moon: { color: '#C9C3D8', k: .85, roofK: .9 }, street: { color: '#FFB860', strength: 2, heightM: 5 }, lampPool: { opacity: .42, radiusMul: 3, lod: [14.2, 14.8] } } },
};
