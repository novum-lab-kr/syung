// 문화행사 시트: 지도 문화행사 층에서 누른 행사 하나(다리 eventTap) · 웹 components/event_sheet.tsx + syung.css .course*(B 노선도 모양).
// 행사 = 노란 노선 위 역 동그라미 · 분류는 분홍 칩 · 「자세히」는 앱 위 브라우저. 글자는 모두 텍스트로만 그린다.
import * as WebBrowser from 'expo-web-browser';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Sheet } from '../components/Sheet';
import type { EventInfo } from '../map/bridge';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';

const CHIP_PINK = '#e8467c';

// 앱 안 브라우저로 열고 못 열면 시스템 브라우저로(MapWebView 와 같은 길)
function openLink(url: string): void {
  WebBrowser.openBrowserAsync(url).catch(() => { Linking.openURL(url).catch(() => undefined); });
}

// 장소 · 날짜 · 요금 한 줄(웹 course-event 와 같은 차례)
const detailLine = (event: EventInfo) => [event.venue, event.date, event.free ? '무료' : event.fee].filter(Boolean).join(' · ');

export function EventSheet({ event, onClose }: { event: EventInfo; onClose(): void }) {
  const theme = useTheme();
  const body = { fontFamily: theme.font.body };
  return (
    <Sheet onClose={onClose}>
      <View style={styles.course}>
        <View style={[styles.line, { backgroundColor: theme.color.syung }]} />
        <View style={[styles.heading, { borderColor: theme.color.syung, backgroundColor: theme.color.paper, boxShadow: theme.shadow.edgeChip }]}>
          <Text accessibilityRole="header" style={[styles.headingText, { color: theme.color.ink, fontFamily: theme.font.round }]}>문화행사</Text>
        </View>
        <View style={styles.place}>
          {event.image ? (
            <Image source={{ uri: event.image }} accessibilityLabel={event.name} style={[styles.thumb, { borderColor: theme.color.syung, backgroundColor: theme.color.selected }]} />
          ) : (
            <View style={[styles.dot, { borderColor: theme.color.syung, backgroundColor: theme.color.paper }]} />
          )}
          <View style={styles.text}>
            <Text style={[styles.name, { color: theme.color.ink, fontFamily: theme.font.round }]}>{event.name}</Text>
            {event.category ? <View style={styles.chip}><Text style={[styles.chipText, body]}>{event.category}</Text></View> : null}
            <Text style={[styles.detail, body, { color: theme.color.secondary }]}>{detailLine(event)}</Text>
          </View>
          {event.link ? (
            <Pressable accessibilityRole="link" accessibilityLabel={`${event.name} 자세히`} onPress={() => openLink(event.link ?? '')}
              style={[styles.more, { borderColor: theme.color.syung, backgroundColor: theme.color.paper }]}>
              <Text style={[styles.moreText, { color: theme.color.ink, fontFamily: theme.font.body }]}>자세히</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  course: { paddingTop: 4 },
  line: { position: 'absolute', left: 31, top: 40, bottom: 8, width: 8, borderRadius: 4 },
  heading: { alignSelf: 'flex-start', marginBottom: 6, paddingTop: 3, paddingBottom: 4, paddingHorizontal: 14, borderWidth: 3, borderRadius: tokens.radius.pill },
  headingText: { fontSize: tokens.text[17], lineHeight: 22 },
  place: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space[3], paddingVertical: 12 },
  thumb: { width: 70, height: 70, borderRadius: 35, borderWidth: 3 },
  dot: { width: 28, height: 28, marginTop: 6, marginHorizontal: 21, borderRadius: 14, borderWidth: 5 },
  text: { flex: 1, minWidth: 0, gap: 4, paddingTop: 4 },
  name: { fontSize: tokens.text[18], lineHeight: 23 },
  chip: { alignSelf: 'flex-start', paddingHorizontal: 9, borderRadius: tokens.radius.pill, backgroundColor: CHIP_PINK },
  chipText: { color: '#ffffff', fontSize: 11.5, fontWeight: tokens.weight.bold, lineHeight: 18 },
  detail: { fontSize: 12.5, lineHeight: 18 },
  more: { alignSelf: 'center', justifyContent: 'center', height: 32, paddingHorizontal: 12, borderWidth: 2, borderRadius: tokens.radius.pill },
  moreText: { fontSize: tokens.text[13], fontWeight: tokens.weight.bold },
});
