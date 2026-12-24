// 모드 코드 다시 받기 묶음의 입구: 본체 loadModeKit 이 받는 모듈을 같은 차례로 내보낸다(tests/mode_kit_again.test.mjs 가 맞춰 본다).
// 빌드(vite.config.mts modeKitAgain)가 이 파일을 dist/web/mode_kit_again.mjs 한 파일로 묶는다. 평소에는 받지 않는다 — 모드 코드 받기가 한 번 실패한 뒤에만.
// 왜: 한 번 못 받은 import 를 브라우저가 기억해 연결이 돌아와도 다시 요청하지 않는다(2026-12-24 잼 — Chromium 153: 직접 · 하위 파일 모두,
// WebKit 27: 하위 파일. Chromium 161 · Firefox 162 는 다시 받는다). 한 파일이면 주소 끝 #번호만 바꿔 통째로 새로 받을 수 있다.
import * as buildings from '../city/buildings.mts';
import * as landmarks from '../city/landmarks.mts';
import * as turtleShip from './joseon/turtle_ship.mts';
import * as coasterTrain from './coaster/train.mts';
import * as rideTrack from './coaster/ride_track.mts';
import * as rides from './coaster/rides.mts';
import * as ridePlacement from './coaster/ride_placement.mts';
import * as hanok from './joseon/hanok.mts';
import * as festoon from './coaster/festoon.mts';
import * as bloom from '../city/bloom.mts';
import * as convoy from './starcraft/convoy.mts';
import * as raceBuildings from './starcraft/race_buildings.mts';
import * as pixelPalette from '../city/pixel_palette.mts';
import * as nationParts from './nations/parts.mts';
import * as lifeUnits from './starcraft/life_units.mts';
import * as skyUnits from './starcraft/sky_units.mts';
import * as roofLabels from '../city/roof_labels.mts';

export const kit = [buildings, landmarks, turtleShip, coasterTrain, rideTrack, rides, ridePlacement, hanok, festoon, bloom, convoy, raceBuildings, pixelPalette, nationParts, lifeUnits, skyUnits, roofLabels] as const;
