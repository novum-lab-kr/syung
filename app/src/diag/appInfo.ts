// 버그 신고에 싣는 앱 판 · 기종(계획서 20261222 「공통 스펙」 3절 app 칸 — 서버가 칸마다 40자로 자른다). 기기 고유번호는 싣지 않는다(6절).
// 판 · 빌드 번호는 expo-application(EAS 가 빌드 번호를 원격으로 올려 설정에 없다), 기종 · OS 판은 expo-device.
// 두 모듈이 없는 옛 빌드도 Metro 로 새 JS 를 받으니 있는지 보고 나서 불러온다(phoneState.ts 와 같은 까닭) — 없으면 그 칸 없이.
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { LANG } from '../i18n/t';

export interface AppInfo { version?: string; build?: string; os: string; osVersion?: string; model?: string; lang: string; mapMode?: string }

export async function readAppInfo(mapMode: string | undefined): Promise<AppInfo> {
  const info: AppInfo = { os: Platform.OS, lang: LANG, osVersion: String(Platform.Version), ...(mapMode ? { mapMode } : {}) };
  try {
    if (requireOptionalNativeModule('ExpoApplication')) {
      const application = await import('expo-application');
      if (application.nativeApplicationVersion) info.version = application.nativeApplicationVersion;
      if (application.nativeBuildVersion) info.build = application.nativeBuildVersion;
    }
  } catch { /* 판을 못 읽음: 그 칸 없이 */ }
  try {
    if (requireOptionalNativeModule('ExpoDevice')) {
      const device = await import('expo-device');
      if (device.modelName) info.model = device.modelName;
      if (device.osVersion) info.osVersion = device.osVersion;
    }
  } catch { /* 기종을 못 읽음: 그 칸 없이 */ }
  return info;
}
