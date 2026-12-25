// 기본 모드: 모든 설정의 원본. 다른 모드는 여기서 다른 것만 적는다(web/modes/<모드>/index.mts, from 을 안 적으면 basic).
// 데이터뿐: 큰 자료는 옆 파일(palette …)에 두고 여기서 모은다. 엔진 함수 · DOM · 클래스는 넣지 않는다.
// (옆 파일은 본체도 직접 import 한다: 자식만 부르는 import 는 첫 화면 요청을 한 단계 늦춘다)
import { MAP_THEMES, MAP_COLORS, PARK_COLORS } from './palette.mts';
import CITY_PACK from './city.mts';
import PARK_DEFAULTS from './park.mts';
import { tr } from '../../i18n/index.mts';

export default {
  id: 'basic',
  label: tr('기본'),
  settings: {
    themeChoice: 'auto',   // 내 설정(테마): auto · light · dark — 저장 이름 subway-theme
    mapColor: 'calm',      // 내 설정(지도 색): calm · color — 저장 이름 subway-map-color
    // 지도 색: 테마별 바탕 · '컬러' 덧칠 · 공원(롤코). paletteKind 는 섞는 차례 — base(바탕만) · city(+도시 땅) · park-city(+공원 색 · 도시 땅)
    // verticalGradient: 지도 3D 건물 위아래 명암
    map: { themes: MAP_THEMES, colors: MAP_COLORS, park: PARK_COLORS, paletteKind: 'base', verticalGradient: true, exitLook: 'pillar',
      // pixel: 도트(레트로) — 지도 · 열차 캔버스를 size CSS px 한 칸의 도트로, palette 색표(none · endesga32), outline 앞 물체 가장자리 먹선. 역 이름표는 선명하게
      pixel: { enabled: false, size: 1.5, palette: 'endesga32', outline: true },   // (size 3 · 2 는 휴대폰에서 거칠었다 — 행님 2026-10-22)
      buildings: 'kr',   // buildings: 지도 건물 자료 — kr(수도권은 국토교통부 GIS건물통합정보, 그 밖은 OpenFreeMap) · osm(OpenFreeMap 그대로 — 지금 쓰는 모드 없음. 조선 · 롤코 · 스타 · 레트로 · 나라는 2026-12-15 결정 D2 로 kr). kr 은 국토부 타일에 겹치지 않는 OSM 건물을 더한다(map/building_merge.mts)
      fov: null,
      // view: 시점 — tilt(기울여 보는 3D · 손가락으로 기울이기) · flat(위에서 똑바로 내려다보는 2D — 기울기 0 고정, 평면 모드). buildings3d: 지도 3D 건물(끄면 바닥 윤곽만 — 해 그림자 · 열차 건물 깊이도 같이 꺼진다)
      view: 'tilt', buildings3d: true,
      shops: true },   // shops: 가게 · 건물 이름표 · 건물 누르면 뜨는 가게 목록(끄면 상단 줄에서 고른 종류만 지도에 보인다 — 스타크래프트)   // fov: 카메라 세로 시야각(도) — null 이면 MapLibre 기본, 작을수록 원근이 없어 아이소메트릭에 가깝다(레트로)   // exitLook: 출구 표지 — pillar(노선색 기둥) · jangseung(장승 + 양쪽 횃불, 조선)
    // 미니어처 도시(색 · 치수 · 줌 팩): 심시티 · 롤코는 이 팩 그대로(같은 참조), 조선은 덧쓴다. groundTexture: 땅에 흙 질감(팩의 ground.texture)
    // xray: 역 · 열차를 가린 건물을 유리로(치수는 팩의 xray)
    // tone: 팩의 modes 항목 이름(땅 · 건물 · 사람의 채도 · 밝기 · 그림자), lampPool: 가로등 빛 웅덩이 배수(null 이면 그 tone 의 lampPool)
    // life: 도시 생활(차 · 횡단보도, units: 사람 · 차 대신 세울 유닛 {people: [모양…], cars: [모양…]} — 스타크래프트, null 이면 사람 · 차), landmarks: 랜드마크 탑 모양(tower · wood-tower)
    // zoomOutBasic: 고가 상판이 나오기 전 줌(고가 팩 lod.deck[0])보다 멀면 노선 · 역 · 열차 굵기를 기본 모드 모습으로(web/modes/zoom_out.mts — track 밖에 둔다: 가족 모드끼리 track 참조가 같아야 전환 때 선로를 다시 짓지 않는다)
    city: { enabled: false, heritage: false, zoomOutBasic: false, groundTexture: false, xray: false, tone: 'simcity', lampPool: 1.4, life: { cars: true, crossings: true, units: null }, landmarks: 'tower', pack: CITY_PACK,
      // lowRise: 국토부 건물(map.buildings 'kr')일 때 높이 maxHeightM 미만 저층은 확대해야 보인다 — 줌 zoom[0] → zoom[1] 동안 건물마다 차례로(0 = 끔)
      lowRise: { maxHeightM: 0, zoom: [17, 17.5] } },
    // 공원(롤코): 꺼 둔 기본 — 선로 · 역 · 놀이기구 · 밤 · 1인칭 자료. 놀이기구는 towerM 이상 탑마다 하나, 그 둘레 공원 안 빈 자리에(건물은 그대로)
    park: { enabled: false, towerM: 150, style: PARK_DEFAULTS, landmarkRides: [] },   // landmarkRides: 늘 그 자리에 서는 큰 놀이기구 [{kind:'ferris', lngLat:[경도, 위도], diameterM, yawDeg?}]
    // 선로: kind 는 노선 · 열차가 달리는 길 — ground(땅 위 노선, 도로 맞춤 · 공유 선로 칸은 경로 안), viaduct(심시티 고가 위, 공유 선로 칸은 옆으로 벌림),
    // coaster(롤코 언덕 길). platform 은 승강장 모양 — ribbon(노선을 따라 휘는 띠, 모든 모드), straight(선로에 맞춘 곧은 상자, 지금 쓰는 모드 없음)
    // platformHideZoom: 땅 위 승강장 막대를 그리지 않는 줌 [시작, 끝)(null = 늘 그린다) — 역 누르기(투명 층 stations)는 그대로
    track: { kind: 'ground', platform: 'ribbon', platformHideZoom: null },
    // 열차: look 은 모양 — commuter(전동차) · fleet(배 선단, 맨 앞 거북선) · coaster88(88열차 칸) · units(스타크래프트 유닛 행렬), body 는 굵기 — wide(지도 위) · slim(고가 · 공원),
    // farCars 는 축소 화면에서 그릴 칸 수(coaster88 만 · null = 늘 전체 칸): zoom 위로는 전체 칸, zoom - ease 아래로는 cars 칸(가운데), 그 사이는 한 칸씩 줄어든다
    // carFit 은 칸을 제 차선보다 좁게 그리기(coaster88 만 · null = 차선 폭 그대로): zoom[1] 위로는 칸 폭 · 길이가 ratio 배, zoom[0] 아래로는 1 배, 그 사이는 이어진다 — 켜면 띠 하나로 보이는 줌에서 칸을 띠 안(줄어든 차선 · 띠 폭 안 크기)으로 모은다
    // predictStops 는 새 자료 없이 미리 달려 갈 정차 역 수, timeWarp 는 배속으로 앞서 달리기(롤코 배속 버튼)
    // units: look 이 units(스타크래프트 유닛 행렬)일 때 맨 앞 · 뒤 유닛 모양 이름(web/modes/starcraft/unit_shapes.mts)
    trains: { look: 'commuter', body: 'wide', predictStops: 3, timeWarp: false, farCars: null, carFit: null, units: { lead: 'siegeTank', rest: 'siegeTank' } },
    // 버스: look 은 모양 — bus · palanquin(가마) · siegeTank · ultralisk · reaver(스타크래프트 유닛) · dot(버스 종류 색 점 + 가는 쪽 화살표, 평면),
    // size 는 멀리서 크기 — screen(화면 크기를 지킨다 — 축소하면 땅 위에선 커진다) · ground(땅 위 크기 — 도시 차와 같이, web/bus/layer.mts busRoadScale)
    buses: { look: 'bus', size: 'screen' },
    // 내 위치 캐릭터(줌 15 부터 노란 점 대신, web/map/avatars/): sprout(새싹 볼빵 후디) · builder(꼬마 건설 반장) · seonbi(꼬마 선비) · visitor(놀이공원 아이) · scv · drone · probe(스타크래프트 종족 일꾼)
    me: { look: 'sprout' },
    // 하늘: units 는 가끔 화면을 가로질러 나는 유닛 모양(web/modes/starcraft/unit_shapes.mts — 비면 없음), 평균 everyS 초마다 하나 · 동시에 maxN, 높이 altM · 몸 폭 sizeM(m) · 빠르기 speedMps
    sky: { units: [], everyS: 12, maxN: 3, altM: 90, sizeM: 28, speedMps: 45 },
    // 해: light 는 지도 빛(map: 해 따라 · park: 공원의 따뜻한 빛 PARK_COLORS), lowHouseM 은 그 팩의 hanok.tall.towerMinH 보다 낮은 건물 그림자 높이(m, 없으면 실제 높이)
    sun: { light: 'map', lowHouseM: null },
  },
};
