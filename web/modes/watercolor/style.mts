// 수채화 모드의 도시 팩: 심시티 팩에서 다른 것만 — 회녹색 땅 · 옅은 하늘빛 물 · 크림색 붓 길 · 붓으로 찍은 침엽수와 연분홍 벚꽃.
// 뼈대(도우미 · 같이 쓰는 값)는 스케치 팩의 것, 여기는 물감 값만.
import { mergeSettings, type Settings } from '../merge.mts';
import { COMMON, families, pair, roads, roofs, treeProps } from '../sketch/style.mts';

export const WATERCOLOR_DELTA = mergeSettings(COMMON, {
  id: 'watercolor',
  xray: { trains: false },   // 열차를 가린 건물은 그대로 둔다 — 열차를 따라 건물에 구멍이 생겨 모양이 변해 보였다(2026-12-27). 역 비침은 그대로
  // ink 0: 펜 선 없음 — 대신 rim(같은 색이 고인 테) · pool(가장자리 고임) · glaze(땅의 겹친 붓질)
  watercolor: { blotch: .24, pale: .34, moss: .3, ink: 0, inkWidth: 1.1, rim: .3, pool: 1.3, windows: .5, wash: 1.3, grain: .5, glaze: 1, plot: pair('#D9DCCB', '#46524E'), road: 'brush' },
  ground: {
    light: { base: '#A3B798', residential: '#A6B99B', commercial: '#AEBCA3', retail: '#B3BDA6', industrial: '#A9B4A2', civic: '#A9BC9F', hospital: '#AEBDA6', park: '#8DA883', grass: '#97B08B', forest: '#7C9873', water: '#A9BEDA', sidewalk: '#CBD6BF', ballast: '#A7AC9C' },
    dark: { base: '#2C3A37', residential: '#2D3B38', commercial: '#323E3D', retail: '#36403E', industrial: '#2F3A3A', civic: '#2F3D39', hospital: '#323E3C', park: '#263730', grass: '#2A3B34', forest: '#20302A', water: '#2B3F5C', sidewalk: '#414D49', ballast: '#363F3D' },
  },
  roads: roads(pair('#EDF1E4', '#5C6864'), pair('#E3EADA', '#505C58')),
  materialFamilies: families(
    { light: ['#F4F3EA', '#ECEDE4', '#F1EBDD'], dark: ['#5F6A70', '#59646A', '#5F6567'] }, { light: ['#D9AE9B', '#E3C2B0', '#EBDCCB'], dark: ['#6B5854', '#6C5F5B', '#66625F'] },
    { light: ['#A9BCC4', '#B7C6C6', '#D9CFA4'], dark: ['#33434F', '#38474F', '#3B4850'] }, { light: ['#C3CBC0', '#D5D8CC', '#C9B3A4'], dark: ['#434F52', '#495457', '#504E4E'] }),
  buildings: roofs({ light: ['#C6CDC2', '#B9C6CB', '#D3B3A2', '#DCDCCF'], dark: ['#454F52', '#3F4B55', '#534945', '#50554F'] }, { light: ['#C79C89', '#AAB7AB', '#D2B79E'], dark: ['#54443F', '#414E4B', '#574B41'] }),
  props: treeProps(['#9CAF7E', '#6F8F6C', '#F3DADE'], ['#1F2E29', '#1D2B24', '#6F5F6B'], pair('#5B5148', '#24272A'), 4.6, 'paint', { near: { zoom: [15.5, 20], size: .3, park: .08 }, withBuildings: true }),   // 멀어지면 건물과 같이 사라진다 · 확대하면 나무를 작게 · 공원은 드물게 — 그대로 두면 서울숲이 나무로 덮인다(줌 18.5 에서 화면의 78%)
} as Settings);
