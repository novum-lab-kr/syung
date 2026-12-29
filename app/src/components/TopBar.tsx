// 지도 맨 위 한 줄: 맨 앞 「문화 · 명소」(행사 + 즐길 곳을 같이 켜고 끈다 · 2026-12-23) + 가게 종류 14칸(그림 + 이름만 · 개수 없음). 한 반투명 알약(검색 막대와 같은 값) 안에서 옆으로 민다.
// 한 번에 하나만 켜진다 — 규칙은 지도가 지킨다(다리 setShopKind · setPref events), 여기는 받은 값을 그리기만. 더 있는 쪽 끝은 흐려진다.
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { t } from '../i18n/t';
import { SHOP_KINDS, type ShopKind } from '../sheets/shopKinds';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';
import { MaskedView } from '../sheets/RouteParts';
import { PosterMark } from './EventKindMark';
import { glassOf, HaloText } from './glass';
import { ShopKindMark } from './ShopKindMark';
import { diag } from '../diag/store';

const FADE = 28;

interface Props {
  top: number; right: number;
  events: boolean | null;   // null = 행사 층을 모르는 지도(칸을 숨긴다)
  under: { text: string; failed: boolean; onPress(): void } | null;   // 즐길 곳이 켜져 있을 때 줄 아래: 확대 단추 · 못 받음
  shopKind: ShopKind | null;
  onEvents(): void; onShopKind(kind: ShopKind): void;
}

export function TopBar({ top, right, events, under, shopKind, onEvents, onShopKind }: Props) {
  const theme = useTheme();
  const glass = glassOf(theme);
  const [view, setView] = useState(0);
  const [content, setContent] = useState(0);
  const [atEnd, setAtEnd] = useState(false);
  const chip = (id: string, name: string, on: boolean, mark: ReactNode, onPress: () => void) => (
    <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { diag({ k: 'tap', id: `chip.${id}` }); onPress(); }} hitSlop={{ top: 4, bottom: 4 }}
      style={[styles.chip, on ? { backgroundColor: glass.onFill } : null]}>
      {mark}
      <HaloText text={name} halo={on ? glass.onTextHalo : glass.halo} style={[styles.name, { color: on ? theme.color.syungInk : theme.color.ink, fontFamily: theme.font.body }]} />
    </Pressable>
  );
  // 끝 흐림은 칸에만 건다 — 알약에 걸면 바탕과 테두리까지 사라진다
  const mask = (
    <View style={styles.mask}>
      <View style={styles.maskBody} />
      {content > view + 2 && !atEnd ? (
        <Svg width={FADE} height="100%">
          <Defs>
            <LinearGradient id="topBarFade" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#000" stopOpacity={1} /><Stop offset="1" stopColor="#000" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width={FADE} height="100%" fill="url(#topBarFade)" />
        </Svg>
      ) : null}
    </View>
  );
  return (
    <View style={[styles.float, { top, right }]} pointerEvents="box-none">
      <View style={[styles.pill, { backgroundColor: glass.fill, borderColor: glass.edge }]}>
        <MaskedView maskElement={mask}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.row}
          accessibilityLabel={t('topBar.shopKinds')} scrollEventThrottle={32} onLayout={(event) => setView(event.nativeEvent.layout.width)} onContentSizeChange={setContent}
          onScroll={({ nativeEvent: { contentOffset, layoutMeasurement, contentSize } }) => setAtEnd(contentOffset.x + layoutMeasurement.width >= contentSize.width - 2)}>
          {events === null ? null : chip('events', t('culture.name'), events, <PosterMark color={events ? theme.color.syungInk : theme.color.ink} halo={events ? glass.onHalo : glass.halo} />, onEvents)}
          {SHOP_KINDS.map((kind) => chip(kind, t(`shopKind.${kind}`), kind === shopKind, <ShopKindMark kind={kind} />, () => onShopKind(kind)))}
        </ScrollView>
        </MaskedView>
      </View>
      {under ? (
        <Pressable accessibilityRole="button" onPress={() => { diag({ k: 'tap', id: under.failed ? 'funPlaces.retry' : 'funPlaces.near' }); under.onPress(); }}
          style={[styles.under, { backgroundColor: under.failed ? theme.color.paper : theme.color.syung, boxShadow: theme.shadow.DEFAULT }]}>
          <Text style={[styles.underText, { color: under.failed ? theme.color.ink : theme.color.syungInk, fontFamily: theme.font.round }]}>{under.text}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  float: { position: 'absolute', zIndex: 8, left: 10, flexDirection: 'row' },
  pill: { flexShrink: 1, height: 44, overflow: 'hidden', borderWidth: 1, borderRadius: tokens.radius.pill },
  scroll: { flexGrow: 0, borderRadius: tokens.radius.pill },
  row: { alignItems: 'center', gap: 2, padding: 2 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[1], height: 38, paddingHorizontal: tokens.space[2], borderRadius: tokens.radius.pill },
  name: { fontSize: tokens.text[12], fontWeight: tokens.weight.bold },
  under: { position: 'absolute', top: 44 + tokens.space[2], left: 0, maxWidth: '100%', minHeight: 44, justifyContent: 'center', paddingVertical: tokens.space[2], paddingHorizontal: tokens.space[4], borderRadius: 22 },
  underText: { fontSize: tokens.text[14], fontWeight: tokens.weight.bold },
  mask: { flex: 1, flexDirection: 'row' },
  maskBody: { flex: 1, backgroundColor: '#000' },
});
