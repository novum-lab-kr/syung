// 메트로 설정: 웹 디자인 토큰 생성물(web/tokens/tokens.mts — 앱용으로 만든 파일)을 앱이 복사 없이 바로 import 한다(계획서 6절 확정 (나)).
// 레포 루트 전체가 아니라 그 폴더 하나만 지켜본다 — 웹 node_modules · dist 를 메트로가 훑지 않게.
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, '..', 'web', 'tokens'), path.resolve(__dirname, '..', 'web', 'lib'), path.resolve(__dirname, '..', 'web', 'ui'), path.resolve(__dirname, '..', 'web', 'brand'), path.resolve(__dirname, '..', 'web', 'i18n'), path.resolve(__dirname, '..', 'web', 'map')];   // web/lib: 행사 · 코스 글자 셈(course.mts — 순수한 파일, 다른 모듈을 안 끌고 온다) · web/ui: 아래 시트 손잡이 규칙(sheet_grab.mts — 웹 · 앱이 같은 값을 쓴다) · web/brand: 타는 중 위 풍경 · 로고 Lottie JSON(sheets/RideScenery.tsx — 앱 속 지도 서버 없이 읽는다) · web/i18n: 역 · 노선 외국어 이름 · 공공 자료 글 표(i18n/names.ts) · web/map: 가게 종류 색 · 그림 표(shop_kinds.mts)
config.resolver.sourceExts = [...config.resolver.sourceExts, 'mts'];

module.exports = config;
