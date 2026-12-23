// 성능 · 화면 비교 도구가 같이 쓰는 모드 전환 이름과 찍는 자리
export const MODES = {
  basic: null, simcity: ['setSimcity', true], joseon: ['setJoseon', true], coaster: ['setCoaster', true],
  terran: ['setStarcraft', true, 'terran'], zerg: ['setStarcraft', true, 'zerg'], protoss: ['setStarcraft', true, 'protoss'], retro: ['setRetro', true],
  greece: ['setNation', true, 'greece'], netherlands: ['setNation', true, 'netherlands'], paris: ['setNation', true, 'paris'], egypt: ['setNation', true, 'egypt'],
};
export const VIEWS = {
  near: { center: [127.0290, 37.4995], zoom: 17.6, pitch: 60, bearing: 30 },
  mid: { center: [127.0276, 37.4979], zoom: 16.2, pitch: 55, bearing: 0 },
  far: { center: [127.0490, 37.5045], zoom: 15.6, pitch: 50, bearing: -40 },
  dark: { center: [127.0276, 37.4979], zoom: 16.6, pitch: 55, bearing: 70, theme: 'dark' },
};
