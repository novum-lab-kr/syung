// 지도 맨 위 한 줄: 맨 앞 「행사」 · 「즐길 곳」(켜기 · 끄기) + 가게 종류 14칸(그림 + 이름만 · 개수 없음). 한 종이색 알약 안에서 옆으로 민다.
// 한 번에 하나만 켜진다 — 규칙은 지도가 지킨다(다리 setShopKind · setPref events · funPlaces), 여기는 받은 값을 그리기만. 더 있는 쪽 끝은 흐려진다.
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { t } from '../i18n/t';
import { SHOP_KINDS, type ShopKind } from '../sheets/shopKinds';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';
import { EventsMark } from './EventKindMark';
import { FunPlaceMark } from './FunPlaceMark';
import { ShopKindMark } from './ShopKindMark';
import { diag } from '../diag/store';

const FADE = 28;

interface Props {
  top: number; right: number;
  events: boolean | null;   // null = 행사 층을 모르는 지도(칸을 숨긴다)
  funPlaces: boolean | null;   // null = 즐길 곳 층을 모르는 지도(칸을 숨긴다)
  under: { text: string; failed: boolean; onPress(): void } | null;   // 즐길 곳이 켜져 있을 때 줄 아래: 확대 단추 · 못 받음
  shopKind: ShopKind | null;
  onEvents(): void; onFunPlaces(): void; onShopKind(kind: ShopKind): void;
}

export function TopBar({ top, right, events, funPlaces, under, shopKind, onEvents, onFunPlaces, onShopKind }: Props) {
  const theme = useTheme();
  const [view, setView] = useState(0);
  const [content, setContent] = useState(0);
  const [atEnd, setAtEnd] = useState(false);
  const chip = (id: string, name: string, on: boolean, mark: ReactNode, onPress: () => void) => (
    <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { diag({ k: 'tap', id: `chip.${id}` }); onPress(); }} hitSlop={{ top: 4, bottom: 4 }}
      style={[styles.chip, on ? { backgroundColor: theme.color.syung } : null]}>
      {mark}
      <Text style={[styles.name, { color: on ? theme.color.syungInk : theme.color.secondary, fontFamily: theme.font.body }]}>{name}</Text>
    </Pressable>
  );
  return (
    <View style={[styles.float, { top, right }]} pointerEvents="box-none">
      <View style={[styles.pill, { backgroundColor: theme.color.paper, boxShadow: theme.shadow.DEFAULT }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.row}
          accessibilityLabel={t('topBar.shopKinds')} scrollEventThrottle={32} onLayout={(event) => setView(event.nativeEvent.layout.width)} onContentSizeChange={setContent}
          onScroll={({ nativeEvent: { contentOffset, layoutMeasurement, contentSize } }) => setAtEnd(contentOffset.x + layoutMeasurement.width >= contentSize.width - 2)}>
          {events === null ? null : chip('events', t('topBar.events'), events, <EventsMark />, onEvents)}
          {funPlaces === null ? null : chip('funPlaces', t('funPlaces.name'), funPlaces, <FunPlaceMark kind="landmark" />, onFunPlaces)}
          {SHOP_KINDS.map((kind) => chip(kind, t(`shopKind.${kind}`), kind === shopKind, <ShopKindMark kind={kind} />, () => onShopKind(kind)))}
        </ScrollView>
        {content > view + 2 && !atEnd ? (
          <View pointerEvents="none" style={styles.fade}>
            <Svg width={FADE} height="100%">
              <Defs>
                <LinearGradient id="topBarFade" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={theme.color.paper} stopOpacity={0} /><Stop offset="1" stopColor={theme.color.paper} stopOpacity={1} />
                </LinearGradient>
              </Defs>
              <Rect width={FADE} height="100%" fill="url(#topBarFade)" />
            </Svg>
          </View>
        ) : null}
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
  float: { position: 'absolute', zIndex: 6, left: 10, flexDirection: 'row' },
  pill: { flexShrink: 1, borderRadius: tokens.radius.pill },
  scroll: { flexGrow: 0, borderRadius: tokens.radius.pill },
  row: { alignItems: 'center', gap: 2, padding: 4 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[1], height: 36, paddingHorizontal: tokens.space[2], borderRadius: tokens.radius.pill },
  name: { fontSize: tokens.text[12], fontWeight: tokens.weight.bold },
  under: { position: 'absolute', top: 44 + tokens.space[2], left: 0, maxWidth: '100%', minHeight: 44, justifyContent: 'center', paddingVertical: tokens.space[2], paddingHorizontal: tokens.space[4], borderRadius: 22 },
  underText: { fontSize: tokens.text[14], fontWeight: tokens.weight.bold },
  fade: { position: 'absolute', top: 0, bottom: 0, right: 0, width: FADE, overflow: 'hidden', borderTopRightRadius: 22, borderBottomRightRadius: 22 },
});
