// 즐길 곳 자세히 보기 창: 웹 components/fun_place_modal.tsx + syung.css .fun-modal. 행사 창(EventModal)과 같은 가운데 카드(RN Modal).
// 사진은 자르지 않고 전체를 보인다(contain) — 공공누리 3유형(변경 금지) 사진이 섞여 있어 자르기 · 흐린 바탕 깔기를 하지 않는다. 글자는 모두 텍스트로만.
// 소개는 처음부터 다 보이고, 길면 주소 + 소개 칸만 스크롤 · 아래 단추와 자료 줄은 카드 바닥에 그대로(2026-12-23 사용자 「하단버튼은 고정하구 글만 스크롤되게」). 소개 · 홈페이지가 없는 곳은 그 칸을 그리지 않는다.
// 휴대폰 글자를 크게 해 두면 이름만으로 카드가 다 차 단추가 잘린다 — 그때는 이름 · 종류 · 다른 곳도 소개와 같이 스크롤하고, 고정된 단추(위아래로 쌓음) · 자료 줄은 글자를 어느 만큼까지만 키운다.
import { type ReactNode, useState } from 'react';
import { Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { CloseIcon, ExternalIcon, RouteIcon } from '../components/Icons';
import { FunPlaceMark } from '../components/FunPlaceMark';
import type { FunPlaceView } from '../data/funPlaceRead';
import { ONE_LINE, t } from '../i18n/t';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';
import { FUN_PLACE_LOOK, funPlaceLookId } from './funPlaceKinds';

const FACE = require('../../assets/sprout-84.png') as number;

interface FunPlaceModalProps { id: string; view: FunPlaceView; others: { id: string; name: string; kind: string }[]; onOther(id: string): void; onRoute(): void; onClose(): void }

const CARD_WIDTH = 360;
const LOW_SCREEN = 600;   // 320×568 같은 작은 폰
const WORDS_MIN = 96;   // 주소 + 소개 세 줄쯤 — 자리가 모자라면 글이 여기까지 먼저 줄고 그다음 사진이 준다(웹과 같게)

const BIG_TEXT = 1.2;   // 휴대폰 글자 배율이 이보다 크면 큰 글자 배치
const BIG_TEXT_LOW = 1.05;   // 낮은 화면은 조금만 커져도 「다른 곳」이 있을 때 넘친다
const NAME_MAX = 2;   // 이름은 원래 커서 두 배까지만 — 소개는 휴대폰 설정 그대로 커진다
const FOOT_BIG = 1.5;   // 큰 글자 배치에서 고정 칸(단추 · 자료 줄) 글자를 키우는 한도

// 가운데 스크롤 칸(주소 · 소개 · 받는 중 글, 큰 글자면 이름 · 다른 곳까지): 넘치면 이 칸만 스크롤. 짧은 글은 제 높이보다 크게 잡지 않아 아래에 빈칸이 안 생긴다. 부르는 쪽이 곳마다 key 를 달아 다른 곳으로 바꾸면 맨 위부터.
function Words({ view, least, top, bottom }: { view: FunPlaceView; least: number; top?: ReactNode; bottom?: ReactNode }) {
  const theme = useTheme();
  const [tall, setTall] = useState(0);
  const muted = { color: theme.color.muted, fontFamily: theme.font.body };
  return (
    <ScrollView bounces={false} onContentSizeChange={(_width, height) => setTall(height)} style={[styles.words, { minHeight: Math.min(tall, least) }]} contentContainerStyle={styles.wordsIn} accessibilityLiveRegion="polite">
      {top}
      {view.address ? <Text style={[styles.text, muted]}>{view.address}</Text> : null}
      {view.overview ? <Text style={[styles.text, { color: theme.color.ink, fontFamily: theme.font.body }]}>{view.overview}</Text> : null}
      {view.state === 'loading' ? <Text style={[styles.text, muted]}>{t('funPlaces.loading')}</Text> : null}
      {view.state === 'failed' ? <Text style={[styles.text, muted]}>{t('funPlaces.failed')}</Text> : null}
      {bottom}
    </ScrollView>
  );
}

export function FunPlaceModal({ id, view, others, onOther, onRoute, onClose }: FunPlaceModalProps) {
  const theme = useTheme();
  const { width, height, fontScale } = useWindowDimensions();
  const photoWidth = Math.min(CARD_WIDTH, width - tokens.space[6] * 2) - tokens.space[5] * 2;
  const [broken, setBroken] = useState('');
  const picture = view.image === broken ? '' : view.image;
  const lookId = funPlaceLookId(view.kind);
  const muted = { color: theme.color.muted, fontFamily: theme.font.body };
  const big = fontScale > (height < LOW_SCREEN ? BIG_TEXT_LOW : BIG_TEXT);
  const footMax = big ? FOOT_BIG : 1;
  const title = (
    <>
      <Text accessibilityRole="header" maxFontSizeMultiplier={NAME_MAX} style={[styles.name, { color: theme.color.ink, fontFamily: theme.font.round }]}>{view.name}</Text>
      <View style={[styles.chip, { backgroundColor: FUN_PLACE_LOOK[lookId].color }]}>
        <View style={styles.chipMark}><FunPlaceMark kind={view.kind} size={20} /></View>
        <Text style={[styles.chipText, { fontFamily: theme.font.body }]}>{t(`funPlaceKind.${lookId}`)}</Text>
      </View>
    </>
  );
  const otherPlaces = others.length ? (
    <View>
      <Text style={[styles.small, muted]}>{t('funPlaces.others')}</Text>
      <ScrollView bounces={false} scrollEnabled={!big} style={[styles.others, height < LOW_SCREEN ? styles.othersLow : null, big ? styles.othersBig : null]} contentContainerStyle={styles.othersIn}>
        {others.map((other) => (
          <Pressable key={other.id} accessibilityRole="button" onPress={() => onOther(other.id)} style={[styles.other, { backgroundColor: theme.color.control }]}>
            <FunPlaceMark kind={other.kind} size={20} />
            <Text style={[styles.otherText, { color: theme.color.ink, fontFamily: theme.font.body }]}>{other.name}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  ) : null;
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel={t('common.close')} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.card, { backgroundColor: theme.color.paper }]}>
          <View style={[styles.frame, { height: photoWidth * 2 / 3, backgroundColor: picture ? theme.color.control : theme.color.selected }]}>
            {picture
              ? <Image source={{ uri: picture }} resizeMode="contain" onError={() => setBroken(picture)} style={StyleSheet.absoluteFill} accessible={false} />
              : <Image source={FACE} resizeMode="contain" style={styles.face} accessibilityLabel={t('events.face')} />}
          </View>
          {big ? null : title}
          <Words key={id} view={view} least={big ? height * 0.4 : WORDS_MIN} top={big ? title : null} bottom={big ? otherPlaces : null} />
          {big ? null : otherPlaces}
          <View style={[styles.buttons, big ? styles.buttonsBig : null]}>
            {view.homepage ? (
              <Pressable accessibilityRole="link" onPress={() => { Linking.openURL(view.homepage).catch(() => undefined); }} style={[styles.button, big ? styles.buttonBig : null, { backgroundColor: theme.color.control }]}>
                <ExternalIcon size={18} color={theme.color.ink} />
                <Text {...ONE_LINE} maxFontSizeMultiplier={footMax} style={[styles.buttonText, { color: theme.color.ink, fontFamily: theme.font.round }]}>{t('funPlaces.homepage')}</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" onPress={onRoute} style={[styles.button, big ? styles.buttonBig : null, { backgroundColor: theme.color.syung }]}>
              <RouteIcon size={18} color={theme.color.syungInk} />
              <Text {...ONE_LINE} maxFontSizeMultiplier={footMax} style={[styles.buttonText, { color: theme.color.syungInk, fontFamily: theme.font.round }]}>{t('events.directions')}</Text>
            </Pressable>
          </View>
          {view.source ? <Text maxFontSizeMultiplier={footMax} style={[styles.source, muted]}>{t('funPlaces.source', { name: view.source })}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={onClose} hitSlop={8} style={styles.x}><View style={styles.xShadow}><CloseIcon size={24} color="#000000" /></View><CloseIcon size={24} color="#ffffff" /></Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: tokens.space[6], backgroundColor: 'rgba(20,20,20,.5)' },
  card: { width: '100%', maxWidth: CARD_WIDTH, maxHeight: '90%', overflow: 'hidden', padding: tokens.space[5], paddingTop: tokens.space[3], gap: tokens.space[2], borderRadius: tokens.radius[27], boxShadow: '0 18px 50px rgba(23,30,24,.22)' },
  // 3:2 칸(높이는 화면 폭으로 셈). 자리가 모자라면 높이만 줄고 폭은 그대로 — 사진은 자르지 않고 작게
  frame: { width: '100%', flexShrink: 1, minHeight: 44, borderRadius: tokens.radius[16], overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  face: { width: '45%', height: '45%' },
  name: { marginTop: tokens.space[1], fontSize: tokens.text[21], lineHeight: 27 },
  chip: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 3, paddingHorizontal: 10, borderRadius: tokens.radius.pill },
  chipMark: { margin: -3 },   // 표지의 동그라미는 알약과 같은 색이라 안 보인다 — 그림만 웹(13px)만 하게 키우고 자리는 14 그대로
  chipText: { color: '#ffffff', fontSize: tokens.text['12.5'], fontWeight: tokens.weight.bold },
  // 줄어드는 칸은 사진 · 글 둘뿐 — 글 뒤에 줄어드는 칸을 또 두면 RN 배치가 모자란 만큼을 다 못 줄여 자료 줄이 카드 밖으로 잘린다
  words: { flexGrow: 0, flexShrink: 1000 },
  wordsIn: { gap: tokens.space[2] },
  text: { fontSize: tokens.text[14], lineHeight: 22 },
  small: { fontSize: tokens.text[12] },
  others: { flexGrow: 0, maxHeight: 88, marginTop: tokens.space[2] },
  othersLow: { maxHeight: 52 },   // 한 줄 + 다음 줄이 살짝
  othersBig: { maxHeight: undefined },   // 바깥 칸이 스크롤하니 다 펼친다
  othersIn: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space[2] },
  other: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, maxWidth: '100%', paddingLeft: 8, paddingRight: 12, borderRadius: tokens.radius.pill },
  otherText: { flexShrink: 1, fontSize: tokens.text[12], fontWeight: tokens.weight.bold },
  buttons: { flexDirection: 'row', gap: tokens.space[2], marginTop: tokens.space[1] },
  buttonsBig: { flexDirection: 'column' },
  buttonBig: { flex: 0 },
  button: { flex: 1, minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, borderRadius: tokens.radius.pill },
  buttonText: { flexShrink: 1, fontSize: tokens.text[15], fontWeight: tokens.weight.bold },
  source: { fontSize: tokens.text['11.5'] },
  // 사진 안쪽 구석(웹과 같게) — 카드 구석이면 흰 X 가 반쯤 종이색 위로 나와 라이트에서 안 보인다
  x: { position: 'absolute', top: tokens.space[3] + 6, right: tokens.space[5] + 6, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  xShadow: { position: 'absolute', top: 7, left: 6, opacity: 0.35 },   // EventModal 과 같은 까닭(RN 은 아이콘 그림자가 없다)
});
