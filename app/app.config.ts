// app.json 위에 얹는 설정 — 빌드 때 환경 변수로 받는 값만 여기서 넣는다(나머지는 app.json 그대로).
// KAKAO_NATIVE_APP_KEY: 카카오 디벨로퍼스 슝 앱의 네이티브 앱 키(카카오톡 공유 — @react-native-kakao). 앱에 실리는 공개 값이지만 레포에는 적지 않는다
//  (로컬은 git 이 무시하는 app/.env.local · EAS 는 환경 변수). 없으면 카카오 플러그인을 넣지 않고(플러그인은 키가 없으면 prebuild 를 멈춘다) 앱은 카카오톡 단추를 숨긴다.
// 카카오 Android SDK 는 Maven Central 이 아니라 devrepo.kakao.com 에만 있다 — 키가 없어도 모듈은 자동 링크되니 그 저장소는 app.json 의
//  expo-build-properties android.extraMavenRepos 로 늘 넣는다(빼면 Android 빌드가 의존성을 못 찾아 실패).
// GOOGLE_SERVICES_JSON(EAS 파일 환경 변수 — 경로) 또는 app/google-services.json(로컬 · git 무시): Firebase 프로젝트 파일 — 안드로이드 내리기 전 알람을
//  서버가 FCM 으로 깨워 보낸다(modules/stop-alarm · 계획서 plans/task/20261213-syung-app-슝-앱-내리기-전-알림을-알람처럼-울리게-설정.md). 사용자 준비물이라
//  없을 수 있다 — 없으면 android.googleServicesFile 을 넣지 않아 빌드는 그대로 되고, 앱은 Firebase 가 없으니 FCM 토큰이 없어 안드로이드 알람만 꺼진다.
import { existsSync } from 'node:fs';
import type { ConfigContext, ExpoConfig } from 'expo/config';

function withGoogleServices(config: ExpoConfig): ExpoConfig {
  const file = process.env.GOOGLE_SERVICES_JSON?.trim() || './google-services.json';
  if (!existsSync(file)) return config;
  return { ...config, android: { ...config.android, googleServicesFile: file } };
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const kakaoKey = process.env.KAKAO_NATIVE_APP_KEY?.trim() ?? '';
  if (!kakaoKey) return withGoogleServices(config as ExpoConfig);
  return withGoogleServices({
    ...config,
    name: config.name ?? '슝',
    slug: config.slug ?? 'syung',
    // 플러그인: iOS URL 스킴 kakao<키> · LSApplicationQueriesSchemes(kakaolink 등 — 카카오톡이 있는지 보고 연다). 로그인은 안 쓰니 핸들러는 끈다
    plugins: [...(config.plugins ?? []), ['@react-native-kakao/core', { nativeAppKey: kakaoKey, android: {}, ios: {} }]],
    extra: { ...config.extra, kakaoNativeAppKey: kakaoKey },
  });
};
