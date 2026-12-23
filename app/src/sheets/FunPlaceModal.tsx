// 즐길 곳 자세히 보기 창: 웹 components/fun_place_modal.tsx + syung.css .fun-modal. 행사 창(EventModal)과 같은 가운데 카드(RN Modal).
// 사진은 자르지 않고 전체를 보인다(contain) — 공공누리 3유형(변경 금지) 사진이 섞여 있어 자르기 · 흐린 바탕 깔기를 하지 않는다. 글자는 모두 텍스트로만.
// 소개는 세 줄만 보이고 넘치면 「더 보기」로 편다(글만 스크롤). 소개 · 홈페이지가 없는 곳은 그 칸을 그리지 않는다(2026-12-23 사용자 결정 시안 A).
import { useState } from 'react';
import { Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CloseIcon, ExternalIcon, RouteIcon } from '../components/Icons';
import { FunPlaceMark } from '../components/FunPlaceMark';
import type { FunPlaceView } from '../data/funPlaceRead';
import { ONE_LINE, t } from '../i18n/t';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';
import { FUN_PLACE_LOOK, funPlaceLookId } from './funPlaceKinds';

const FACE = require('../../assets/sprout-84.png') as number;

interface FunPlaceModalProps { id: string; view: FunPlaceView; others: { id: string; name: string; kind: string }[]; onOther(id: string): void; onRoute(): void; onClose(): void }

const LINES = 3;
// 주소 · 소개 · 받는 중 글. 부르는 쪽이 곳마다 key 를 달아 다른 곳으로 바꾸면 접힌 채 맨 위부터.
// 세 줄에 다 들어가는지는 안 보이는 전체 글을 같은 폭에 그려 줄 수로 안다(iOS 는 numberOfLines 를 준 글의 남은 줄을 안 알려 준다) — 넘칠 때만 「더 보기」
function Words({ view }: { view: FunPlaceView }) {
  const theme = useTheme();
  const [full, setFull] = useState(false);
  const [cut, setCut] = useState(false);
  const muted = { color: theme.color.muted, fontFamily: theme.font.body };
  const overview = [styles.text, { color: theme.color.ink, fontFamily: theme.font.body }];
  return (
    <>
      <ScrollView bounces={false} style={[styles.words, full ? styles.wordsFull : null]} contentContainerStyle={styles.wordsIn} accessibilityLiveRegion="polite">
        {view.address ? <Text style={[styles.text, muted]}>{view.address}</Text> : null}
        {view.overview ? (
          <View>
            <Text numberOfLines={full ? undefined : LINES} style={overview}>{view.overview}</Text>
            {full ? null : (
              <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.measure}>
                <Text onTextLayout={({ nativeEvent }) => setCut(nativeEvent.lines.length > LINES)} style={[overview, styles.measured]}>{view.overview}</Text>
              </View>
            )}
          </View>
        ) : null}
        {view.state === 'loading' ? <Text style={[styles.text, muted]}>{t('funPlaces.loading')}</Text> : null}
        {view.state === 'failed' ? <Text style={[styles.text, muted]}>{t('funPlaces.failed')}</Text> : null}
      </ScrollView>
      {view.overview && cut && !full ? (
        <Pressable accessibilityRole="button" onPress={() => setFull(true)} style={styles.more}>
          <Text style={[styles.moreText, { color: theme.color.ink, fontFamily: theme.font.body }]}>{t('funPlaces.more')}</Text>
        </Pressable>
      ) : null}
    </>
  );
}

export function FunPlaceModal({ id, view, others, onOther, onRoute, onClose }: FunPlaceModalProps) {
  const theme = useTheme();
  const [broken, setBroken] = useState('');
  const picture = view.image === broken ? '' : view.image;
  const lookId = funPlaceLookId(view.kind);
  const muted = { color: theme.color.muted, fontFamily: theme.font.body };
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel={t('common.close')} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.card, { backgroundColor: theme.color.paper }]}>
          <View style={[styles.frame, { backgroundColor: picture ? theme.color.control : theme.color.selected }]}>
            {picture
              ? <Image source={{ uri: picture }} resizeMode="contain" onError={() => setBroken(picture)} style={StyleSheet.absoluteFill} accessible={false} />
              : <Image source={FACE} resizeMode="contain" style={styles.face} accessibilityLabel={t('events.face')} />}
          </View>
          <Text accessibilityRole="header" style={[styles.name, { color: theme.color.ink, fontFamily: theme.font.round }]}>{view.name}</Text>
          <View style={[styles.chip, { backgroundColor: FUN_PLACE_LOOK[lookId].color }]}>
            <View style={styles.chipMark}><FunPlaceMark kind={view.kind} size={20} /></View>
            <Text style={[styles.chipText, { fontFamily: theme.font.body }]}>{t(`funPlaceKind.${lookId}`)}</Text>
          </View>
          <Words key={id} view={view} />
          {others.length ? (
            <View>
              <Text style={[styles.small, muted]}>{t('funPlaces.others')}</Text>
              <ScrollView bounces={false} style={styles.others} contentContainerStyle={styles.othersIn}>
                {others.map((other) => (
                  <Pressable key={other.id} accessibilityRole="button" onPress={() => onOther(other.id)} style={[styles.other, { backgroundColor: theme.color.control }]}>
                    <FunPlaceMark kind={other.kind} size={20} />
                    <Text style={[styles.otherText, { color: theme.color.ink, fontFamily: theme.font.body }]}>{other.name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}
          <View style={styles.buttons}>
            {view.homepage ? (
              <Pressable accessibilityRole="link" onPress={() => { Linking.openURL(view.homepage).catch(() => undefined); }} style={[styles.button, { backgroundColor: theme.color.control }]}>
                <ExternalIcon size={18} color={theme.color.ink} />
                <Text {...ONE_LINE} style={[styles.buttonText, { color: theme.color.ink, fontFamily: theme.font.round }]}>{t('funPlaces.homepage')}</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" onPress={onRoute} style={[styles.button, { backgroundColor: theme.color.syung }]}>
              <RouteIcon size={18} color={theme.color.syungInk} />
              <Text {...ONE_LINE} style={[styles.buttonText, { color: theme.color.syungInk, fontFamily: theme.font.round }]}>{t('events.directions')}</Text>
            </Pressable>
          </View>
          {view.source ? <Text style={[styles.source, muted]}>{t('funPlaces.source', { name: view.source })}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={onClose} hitSlop={8} style={styles.x}><View style={styles.xShadow}><CloseIcon size={24} color="#000000" /></View><CloseIcon size={24} color="#ffffff" /></Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: tokens.space[6], backgroundColor: 'rgba(20,20,20,.5)' },
  card: { width: '100%', maxWidth: 360, maxHeight: '90%', overflow: 'hidden', padding: tokens.space[5], paddingTop: tokens.space[3], gap: tokens.space[2], borderRadius: tokens.radius[27], boxShadow: '0 18px 50px rgba(23,30,24,.22)' },
  frame: { width: '100%', aspectRatio: 3 / 2, borderRadius: tokens.radius[16], overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  face: { width: '45%', height: '45%' },
  name: { marginTop: tokens.space[1], fontSize: tokens.text[21], lineHeight: 27 },
  chip: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 3, paddingHorizontal: 10, borderRadius: tokens.radius.pill },
  chipMark: { margin: -3 },   // 표지의 동그라미는 알약과 같은 색이라 안 보인다 — 그림만 웹(13px)만 하게 키우고 자리는 14 그대로
  chipText: { color: '#ffffff', fontSize: tokens.text['12.5'], fontWeight: tokens.weight.bold },
  words: { flexGrow: 0, flexShrink: 1 },
  wordsFull: { minHeight: 96 },
  measure: { position: 'absolute', top: 0, left: 0, right: 0, height: 0, overflow: 'hidden' },
  measured: { position: 'absolute', top: 0, left: 0, right: 0, opacity: 0 },
  more: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', marginVertical: -tokens.space[2] },
  moreText: { fontSize: tokens.text[14], fontWeight: tokens.weight.bold, textDecorationLine: 'underline' },
  wordsIn: { gap: tokens.space[2] },
  text: { fontSize: tokens.text[14], lineHeight: 22 },
  small: { fontSize: tokens.text[12] },
  others: { flexGrow: 0, maxHeight: 88, marginTop: tokens.space[2] },
  othersIn: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space[2] },
  other: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, maxWidth: '100%', paddingLeft: 8, paddingRight: 12, borderRadius: tokens.radius.pill },
  otherText: { flexShrink: 1, fontSize: tokens.text[12], fontWeight: tokens.weight.bold },
  buttons: { flexDirection: 'row', gap: tokens.space[2], marginTop: tokens.space[1] },
  button: { flex: 1, minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderRadius: tokens.radius.pill },
  buttonText: { flexShrink: 1, fontSize: tokens.text[15], fontWeight: tokens.weight.bold },
  source: { fontSize: tokens.text['11.5'] },
  // 사진 안쪽 구석(웹과 같게) — 카드 구석이면 흰 X 가 반쯤 종이색 위로 나와 라이트에서 안 보인다
  x: { position: 'absolute', top: tokens.space[3] + 6, right: tokens.space[5] + 6, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  xShadow: { position: 'absolute', top: 7, left: 6, opacity: 0.35 },   // EventModal 과 같은 까닭(RN 은 아이콘 그림자가 없다)
});
