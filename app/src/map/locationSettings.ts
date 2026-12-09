// OS 위치 권한을 이미 거절해 다시 물을 수 없을 때(설정에서만 켤 수 있음) 설정 앱으로 안내한다 — 위치 기능을 손으로 누른 때만 부른다(앱 열 때 자동 위치는 조용히).
// 처음 권한 창에서 막 거절한 때는 띄우지 않는다: 누르기 전에 이미 「다시 물을 수 없음」이었을 때만(2026-12-03 사용자 「위치 기능을 누를 때마다 다시 묻기 · OS 거절이면 설정 앱 안내」).
import { t } from '../i18n/t';
import { Alert, Linking } from 'react-native';
import type * as ExpoLocation from 'expo-location';

type Permissions = Pick<typeof ExpoLocation, 'getForegroundPermissionsAsync' | 'requestForegroundPermissionsAsync'>;

let showing = false;   // 여러 곳이 같이 물어도 안내는 하나

function guide() {
  if (showing) return;
  showing = true;
  const done = () => { showing = false; };
  Alert.alert(t('location.settingsTitle'), t('location.settingsBody'), [
    { text: t('common.close'), style: 'cancel', onPress: done },
    { text: t('location.openSettings'), onPress: () => { done(); Linking.openSettings().catch(() => undefined); } },
  ], { cancelable: true, onDismiss: done });
}

// OS 권한을 받는다. pressed(손으로 누름)이고 이미 다시 물을 수 없는 거절이면 설정 안내를 띄우고 false
export async function grantLocation(Location: Permissions, pressed: boolean): Promise<boolean> {
  if (pressed) {
    const now = await Location.getForegroundPermissionsAsync();
    if (!now.granted && !now.canAskAgain) { guide(); return false; }
  }
  const { granted } = await Location.requestForegroundPermissionsAsync();
  return granted;
}
