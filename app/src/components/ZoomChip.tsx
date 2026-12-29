// 개발자 회원에게만: 지금 지도 줌(소수 한 자리). 오른쪽 위 단추와 같은 판 · 누르기 없음 — 칸 위에서도 지도가 그대로 끌린다. 웹 .dev-zoom 과 같은 값
import { useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { subscribeZoom, zoomLabel } from '../map/zoomNow';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';
import { glassOf, HaloText } from './glass';

export function ZoomChip({ top }: { top: number }) {
  const theme = useTheme();
  const glass = glassOf(theme);
  const label = useSyncExternalStore(subscribeZoom, zoomLabel);
  if (label === null) return null;
  return (
    <View pointerEvents="none" style={[styles.chip, { top, backgroundColor: glass.fill, borderColor: glass.edge }]}>
      <HaloText text={label} halo={glass.halo} scale={false} style={[styles.zoom, { color: theme.color.ink, fontFamily: theme.font.round }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { position: 'absolute', zIndex: 8, right: 10, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: tokens.radius[16] },
  zoom: { fontSize: tokens.text[14], fontVariant: ['tabular-nums'] },
});
