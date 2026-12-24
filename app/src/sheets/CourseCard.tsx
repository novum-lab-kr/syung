// 「오늘 뭐 하지?」 칸: 웹 components/station_sheet.tsx Course · CoursePlaceCard + syung.css .course*(B 노선도 모양)을 네이티브로.
// 역 시트(출구 아래)와 길찾기 결과(도착역 근처 — 이름판 아래 「○○역 근처」)가 같이 쓴다. 그릴 거리는 data/events.ts courseView(웹 lib/course.mts 그대로).
// 행사 = 굵은 노란 세로 노선 위의 역 동그라미(그림 · 없거나 못 받으면 빈 동그라미) · 분류는 지도 핀과 같은 분류 색 칩 · 「자세히」는 앱 위 브라우저. 글자 · 주소는 텍스트 · 속성으로만.
import { stationName } from '../i18n/names';
import { t } from '../i18n/t';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import type { CoursePlaceView, CourseView } from '../data/events';
import { tokens } from '../theme/tokens';
import { useTheme, type Theme } from '../theme/useTheme';
import { eventKindColor, eventKindLabel } from './eventKinds';

// 분류 글자가 없을 때의 칩 색(웹 .course-text .muted 바탕)
const CHIP_PINK = '#e8467c';
const CHIP_INK = '#ffffff';

// 앱 안 브라우저로 열고 못 열면 시스템 브라우저로(MapWebView 와 같은 길)
function openLink(url: string): void {
  WebBrowser.openBrowserAsync(url).catch(() => { Linking.openURL(url).catch(() => undefined); });
}

// 길찾기 도착역 근처일 때 이름판 아래 한 줄(웹 journey_sheet.tsx nearWhere)
// 외국어면 역 이름 표로 바꿔 「… Station」 꼴로(못 찾은 이름은 한국어 「○○역」 그대로) · 한국어는 전과 같다
export const nearWhere = (station: string): string => {
  if (!station) return '';
  const shown = stationName(station);
  return t('course.near', { station: shown.endsWith('역') ? shown : t('station.named', { name: shown }) });
};

export function CourseSection({ course, where = '' }: { course: CourseView; where?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.course}>
      <View style={styles.heading}>
        <View style={[styles.band, styles.bandLeft, { backgroundColor: theme.color.syung }]} />
        <View style={[styles.plate, { borderColor: theme.color.syung, backgroundColor: theme.color.paper, boxShadow: theme.shadow.edgeChip }]}>
          <Text accessibilityRole="header" style={[styles.plateText, { color: theme.color.ink, fontFamily: theme.font.round }]}>{t('course.title')}</Text>
        </View>
        <View style={[styles.band, styles.bandRight, { backgroundColor: theme.color.syung }]} />
      </View>
      {where ? <Text style={[styles.where, { color: theme.color.secondary, fontFamily: theme.font.body }]}>{where}</Text> : null}
      <View>
        {/* 세로 노선: 첫 행사 동그라미 안쪽(행사 위 여백 12 + 20)에서 시작 · 끝은 점선 꼬리(웹 .course:before · :after) */}
        <View style={[styles.rail, { backgroundColor: theme.color.syung }]} />
        <DottedTail color={theme.color.secondary} />
        {course.places.map((place, index) => <PlaceCard key={`${place.name}-${index}`} theme={theme} place={place} first={index === 0} />)}
      </View>
    </View>
  );
}

function PlaceCard({ theme, place, first }: { theme: Theme; place: CoursePlaceView; first: boolean }) {
  const [broken, setBroken] = useState(false);
  const label = [eventKindLabel(place.kind), place.walk].filter(Boolean).join(' · ');
  const body = { fontFamily: theme.font.body };
  return (
    <View style={styles.place}>
      {first ? null : <DashedRule color={theme.color.rule} />}
      {place.image && !broken ? (
        // 그림 동그라미: 종이색 5px 테 + 노란 3px 바깥 테(웹 border 5 · outline 3 · offset -1)
        <View style={[styles.thumbRing, { backgroundColor: theme.color.syung }]}>
          <View style={[styles.thumbPaper, { backgroundColor: theme.color.paper }]}>
            <Image source={{ uri: place.image }} accessibilityLabel={place.name} onError={() => setBroken(true)}
              style={[styles.thumb, { backgroundColor: theme.color.selected }]} />
          </View>
        </View>
      ) : (
        <View style={[styles.dot, { borderColor: theme.color.syung, backgroundColor: theme.color.paper }]} />
      )}
      <View style={styles.text}>
        <Text style={[styles.name, { color: theme.color.ink, fontFamily: theme.font.round }]}>{place.name}</Text>
        {label ? (
          <View style={[styles.chip, { backgroundColor: place.kind ? eventKindColor(place.kind) : CHIP_PINK }]}>
            <Text style={[styles.chipText, body]}>{label}</Text>
          </View>
        ) : null}
        {place.event ? <Text style={[styles.event, body, { color: theme.color.secondary }]}>{place.event}</Text> : null}
      </View>
      {place.link ? (
        <Pressable accessibilityRole="link" onPress={() => openLink(place.link)}
          style={({ pressed }) => [styles.link, { borderColor: theme.color.syung, backgroundColor: pressed ? theme.color.selected : theme.color.paper }]}>
          <Text style={[styles.linkText, body, { color: theme.color.ink }]}>{t('course.more')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// 행사 사이 1px 점선(글자 쪽에만 · 웹 .course-place+.course-place:after): iOS 는 한 변만 점선을 못 그려 네 변 점선 상자의 윗변만 잘라 보인다
function DashedRule({ color }: { color: string }) {
  return <View style={styles.dashedRule}><View style={[styles.dashedBox, { borderColor: color }]} /></View>;
}

// 노선 끝 점선 꼬리: 지름 2.6 점 · 6px 마다 · 흐리게(웹 radial-gradient 4px/6px repeat-y · opacity .6)
const TAIL_DOTS = [0, 1, 2, 3];
function DottedTail({ color }: { color: string }) {
  return (
    <View style={styles.tail} pointerEvents="none">
      {TAIL_DOTS.map((dot) => <View key={dot} style={[styles.tailDot, { top: 3 + dot * 6 - 1.3, backgroundColor: color }]} />)}
    </View>
  );
}

const THUMB = 70;          // 웹 .course-thumb 70px(테 포함)
const RING = 2;            // 노란 바깥 테가 상자 밖으로 나온 만큼(3 - offset 1)
const styles = StyleSheet.create({
  course: { marginTop: 18, paddingTop: tokens.space[1] },
  heading: { flexDirection: 'row', alignItems: 'center', marginBottom: tokens.space[4], zIndex: 1 },
  band: { flex: 1, height: 12 },
  bandLeft: { borderTopLeftRadius: 6, borderBottomLeftRadius: 6 },
  bandRight: { borderTopRightRadius: 6, borderBottomRightRadius: 6 },
  plate: { flex: 0, paddingTop: 3, paddingBottom: tokens.space[1], paddingHorizontal: tokens.space[4], borderWidth: 3, borderRadius: tokens.radius.pill },
  plateText: { fontSize: tokens.text[17], lineHeight: 22 },
  where: { marginTop: -tokens.space[2], marginBottom: tokens.space[1], textAlign: 'center', fontSize: tokens.text['12.5'] },
  rail: { position: 'absolute', left: 31, top: 32, bottom: 30, width: tokens.space[2], borderRadius: 4 },
  tail: { position: 'absolute', left: 33, bottom: tokens.space[1], height: 22, width: 4, opacity: 0.6 },
  tailDot: { position: 'absolute', left: 0.7, width: 2.6, height: 2.6, borderRadius: 1.3 },
  place: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space[3], paddingVertical: tokens.space[3] },
  dashedRule: { position: 'absolute', top: 0, left: 82, right: 0, height: 1, overflow: 'hidden' },
  dashedBox: { height: 3, borderWidth: 1, borderStyle: 'dashed' },
  thumbRing: { width: THUMB + RING * 2, height: THUMB + RING * 2, margin: -RING, borderRadius: THUMB / 2 + RING, padding: 3, zIndex: 1 },
  thumbPaper: { flex: 1, borderRadius: THUMB / 2 - 1, padding: 4, overflow: 'hidden' },
  thumb: { flex: 1, borderRadius: THUMB / 2 - 5 },
  dot: { width: 28, height: 28, marginTop: 6, marginHorizontal: 21, borderRadius: 14, borderWidth: 5, zIndex: 1 },
  text: { flex: 1, minWidth: 0, gap: tokens.space[1], paddingTop: tokens.space[1] },
  name: { fontSize: tokens.text[18], lineHeight: 22.5 },
  chip: { alignSelf: 'flex-start', paddingVertical: 1, paddingHorizontal: 9, borderRadius: tokens.radius.pill },
  chipText: { color: CHIP_INK, fontSize: tokens.text['11.5'], lineHeight: 18, fontWeight: tokens.weight.bold },
  event: { fontSize: tokens.text['12.5'] },
  link: { flex: 0, alignSelf: 'center', height: 32, justifyContent: 'center', paddingHorizontal: tokens.space[3], borderWidth: 2, borderRadius: tokens.radius.pill },
  linkText: { fontSize: tokens.text[13], fontWeight: tokens.weight.bold },
});
