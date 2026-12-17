import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LocationConsentHost } from '../sheets/LocationConsentSheet';
import { useAppFonts } from '../theme/fonts';
// 잠금 중 위치 받기 작업은 앱이 뒤에서 깨어날 때도 정의돼 있어야 한다 — 맨 처음 불리는 이 파일에서 불러 둔다
import '../map/rideBackground';

export default function RootLayout() {
  const fontsReady = useAppFonts();
  if (!fontsReady) return null;
  return (
    // 아래 시트 본문 끌기(components/useBodyDrag.ts)가 손동작을 받으려면 맨 바깥에 있어야 한다
    <GestureHandlerRootView>
      <SafeAreaProvider>
        <Stack screenOptions={{ headerShown: false }}>
          {/* 회원 화면은 웹처럼 지도 위 서랍 · 시트 — 뒤의 지도가 비쳐 보이게 투명 모달로 열고, 나타나는 움직임은 서랍 · 시트가 직접 한다(account/ui.tsx) */}
          <Stack.Screen name="account" options={{ presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
        </Stack>
        <LocationConsentHost />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
