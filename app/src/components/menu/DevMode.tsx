// 개발자 모드 칸(앱만 · 개발자 회원에게만 — 서버 me.developer): 켜면 지도가 ?fakegps=1 로 다시 떠 웹 가짜 GPS 패널이 나온다(map/devMode.ts).
import type { StyleProp, ViewStyle } from 'react-native';
import { View } from 'react-native';
import { setDevMode, useDevMode } from '../../map/devMode';
import { useTheme } from '../../theme/useTheme';
import { DeviceIcon } from '../Icons';
import { Switch } from './Switch';

export function DevMode({ sectionStyle }: { sectionStyle: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const devMode = useDevMode();
  if (!devMode.allowed) return null;
  return (
    <View style={sectionStyle}>
      <Switch plain name="개발자 모드" description="가짜 GPS로 타고 가기를 시험해요 · 지도가 다시 떠요" icon={<DeviceIcon size={18} color={theme.color.secondary} />} pressed={devMode.on} onPress={() => setDevMode(!devMode.on)} />
    </View>
  );
}
