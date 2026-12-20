// 개발자 모드 칸(앱만 · 개발자 회원에게만 — 서버 me.developer): 켜면 지도가 ?fakegps=1 로 다시 떠 웹 가짜 GPS 패널이 나온다(map/devMode.ts).
// 측정 표시(2026-12-20 10단계): 지도 구석 숫자 상자(fps · 방향 값 간격 · 센서 간격 · 지연) — 지도를 다시 띄우지 않는다(map/useHeadingMeasure.ts)
import { t } from '../../i18n/t';
import type { StyleProp, ViewStyle } from 'react-native';
import { View } from 'react-native';
import { setDevMode, useDevMode } from '../../map/devMode';
import { setMeasureWanted, useMeasureWanted } from '../../map/measureSetting';
import { useTheme } from '../../theme/useTheme';
import { DeviceIcon } from '../Icons';
import { Switch } from './Switch';

export function DevMode({ sectionStyle }: { sectionStyle: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const devMode = useDevMode();
  const measure = useMeasureWanted();
  if (!devMode.allowed) return null;
  return (
    <View style={sectionStyle}>
      <Switch plain name={t('menu.devMode')} description={t('menu.devModeNote')} icon={<DeviceIcon size={18} color={theme.color.secondary} />} pressed={devMode.on} onPress={() => setDevMode(!devMode.on)} />
      <Switch plain name={t('menu.measure')} description={t('menu.measureNote')} icon={<DeviceIcon size={18} color={theme.color.secondary} />} pressed={measure} onPress={() => setMeasureWanted(!measure)} />
    </View>
  );
}
