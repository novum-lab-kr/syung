// 기본 지도 색(모든 모드의 원본): 밝은 · 어두운 테마, 지도 색 '컬러' 덧칠, 롤코 공원 색. 데이터뿐 — 섞는 식은 web/map/theme.mjs.
// (web/map/theme.mjs 에서 그대로 옮김: 값 · 키 차례 같음)
// 자동 (default): light from sunrise to sunset in Seoul, dark at night; 라이트 / 다크: fixed by the viewer.
export const MAP_THEMES={
  light:{bld3d:'#f3f5f7',bld3dOpacity:.5,krBld3dOpacity:.8,krBldOpacity:1,bldName:'#66737a',bg:'#edf2f1',water:'#cfe0e8',park:'#dde8da',land:'#e1eadf',bld:'#d4dbe1',bldLine:'#b3bec7',roadCar:'#ffffff',roadMajor:'#fff1c2',roadCurb:'#b9c4c9',roadAlley:'#f3ead8',roadAlleyCase:'#d9cdb5',walk:'#e2ddd3',walkPath:'#d5cebf',rail:'#c3cbcf',
         text:'#56656a',road:'#7a8589',waterText:'#5d8aa3',parkText:'#5f8a5a',poi:'#8a7f6d',halo:'rgba(255,255,255,.9)',stationText:'#141414'},
  dark:{bld3d:'#364650',bld3dOpacity:.78,krBld3dOpacity:.85,krBldOpacity:1,bldName:'#a9b8bd',bg:'#10181c',water:'#16293a',park:'#15241c',land:'#15211b',bld:'#253038',bldLine:'#3a4a54',roadCar:'#3a4b54',roadMajor:'#55503a',roadCurb:'#0a1114',roadAlley:'#2e2c25',roadAlleyCase:'#16150f',walk:'#222a2e',walkPath:'#2d373c',rail:'#35454d',
        text:'#9aabb1',road:'#7f9096',waterText:'#6f9bb5',parkText:'#6e9a69',poi:'#a59a86',halo:'rgba(12,19,23,.9)',stationText:'#eef3f4'},
};
// kr*: 국토부 건물(map.buildings 'kr')일 때 건물 면 · 3D 투명도 — OSM 보다 약 15배 촘촘하다(2026-12-11 design). 3D 는 바닥 면을 끈 줌에서 밝은 지붕 · 벽만 보이게 진하게(2026-12-15 안 B — map/theme.mts). bldName: 건물 이름 글자(가게 이름표보다 작고 대비는 높게)
// 도로 · 건물(2026-12-15 확정 시안 — 사용자 「인도 건물 도로 색상 · 골목은?」 · 골목은 따로): roadCar 차도 · roadMajor 큰길(motorway · trunk · primary) 차도 · roadCurb 차도 테두리(연석) ·
//  roadAlley · roadAlleyCase 골목(차와 사람이 같이 다니는 길 — 인도로 보이면 위험해 인도와 다른 색) · walk 차도 옆 인도 띠 · walkPath 인도 길(OFM path) · bld · bldLine 건물 면 · 테두리(불투명 — 블록이 바탕에 묻히지 않게)
// 지도 색 (settings): 차분 keeps the quiet greys above; 컬러 paints water, green, roads and buildings over them
export const MAP_COLORS={
  light:{water:'#7cbfe8',park:'#9dd487',land:'#b3daa0',bld:'#e5dac8',bld3d:'#ddd0bb',bld3dOpacity:.6,bg:'#eeeadc',rail:'#b9b2c8',waterText:'#2f78a8',parkText:'#3f8a3a'},
  dark:{water:'#1a4260',park:'#21452c',land:'#1e3a28',bld:'#262d38',bld3d:'#444a5c',bld3dOpacity:.78,bg:'#141c24',rail:'#4a4560',waterText:'#7fb4d8',parkText:'#7cbf74'},
};
// 롤러코스터: the city as a pastel amusement park (Codex design) — every building one of six pastels by its feature id, solid
// (just for fun: a building may hide a train), the ground in park colours (차분: 15 % toward the background). The towers stay
// buildings (the rides stand in the parks round them).
export const PARK_COLORS={
  light:{blocks:['#eacb80','#e5ae91','#dca2b9','#baaad8','#96c5d8','#abd0ae'],bg:'#f5eedf',park:'#c5ddb3',land:'#d8e4c6',water:'#afd5de',bld:'#dfd2c0',shadow:.06,light:'#ffffff',lightK:.35},
  dark:{blocks:['#ad9159','#ab7864','#a46c89','#8977ad','#6597ad','#789d7d'],bg:'#242329',park:'#354a39',land:'#303d32',water:'#2b4c5b',bld:'#3b343e',shadow:.03,light:'#fff1de',lightK:.25},
};
