// 색 펜 모드의 도시 팩: 심시티 팩에서 다른 것만 — 흰 종이 땅 · 종이색 길 · 선으로만 그린 건물(lines) · 색 펜 나무(초록 · 분홍).
// 뼈대(도우미 · 같이 쓰는 값)는 스케치 팩의 것, 여기는 색 펜 값만. 벽 · 지붕 색은 스케치와 같은 값(lines 가 종이색으로 바랜다 — pale .95).
import { PAPER } from '../../lib/paper_grain.mts';
import { mergeSettings, type Settings } from '../merge.mts';
import { COMMON, families, pair, roads, roofs, treeProps } from '../sketch/style.mts';

export const COLORPEN_DELTA = mergeSettings(COMMON, {
  id: 'colorpen',
  xray: { trains: false },   // 열차를 가린 건물은 그대로 둔다 — 열차를 따라 건물에 구멍이 생겨 모양이 변해 보였다(2026-12-27). 역 비침은 그대로
  // lines: 물감 대신 흰 종이 + 빗금 + 끊기지 않는 윤곽선(wash 0 · moss 0 — 땅 번짐 없음)
  watercolor: { lines: true, blotch: .1, pale: .95, moss: 0, ink: 1, inkWidth: 1.35, windows: .6, wash: 0, grain: .22, plot: pair('#FCFBF7', '#262A31'), road: 'pen', paper: PAPER },
  ground: {
    light: { base: '#FDFCF8', residential: '#FDFCF8', commercial: '#FDFCF8', retail: '#FDFCF8', industrial: '#FDFCF8', civic: '#FDFCF8', hospital: '#FDFCF8', park: '#FBFCF6', grass: '#FBFCF6', forest: '#FAFCF4', water: '#FAFCFE', sidewalk: '#FFFEFB', ballast: '#F6F4EE' },
    dark: { base: '#23272E', residential: '#23272E', commercial: '#23272E', retail: '#23272E', industrial: '#23272E', civic: '#23272E', hospital: '#23272E', park: '#222A2B', grass: '#222A2B', forest: '#20292A', water: '#1F2A38', sidewalk: '#2B3038', ballast: '#2A2E35' },
  },
  roads: roads(pair('#FFFEFB', '#2C313A'), pair('#FFFEFB', '#292E36')),
  materialFamilies: families(
    { light: ['#FBF7EC', '#F6F0E2', '#F4E7D6'], dark: ['#565B65', '#50555F', '#5A5A60'] }, { light: ['#F0CDBD', '#F4DCCB', '#F2E2C4'], dark: ['#655856', '#625B5C', '#605D59'] },
    { light: ['#C5D8DE', '#D3E0DC', '#E9DFB9'], dark: ['#343F4C', '#38424D', '#3B444D'] }, { light: ['#E7E4D8', '#DDE3DB', '#EBCDBF'], dark: ['#42474F', '#454B52', '#4E494B'] }),
  buildings: roofs({ light: ['#E6E5DA', '#D3E0E6', '#F0D3C5', '#F1ECDD'], dark: ['#434951', '#3F4A55', '#514A4C', '#4D5052'] }, { light: ['#EBC2B0', '#CFDCCB', '#EFD9BF'], dark: ['#554744', '#434E4C', '#574D45'] }),
  props: treeProps(['#2E8B4A', '#1F7A55', '#D9568A'], ['#6FBF86', '#62B596', '#E58BB0'], pair('#5B4636', '#A99A8C'), 3, 'ink'),
} as Settings);
