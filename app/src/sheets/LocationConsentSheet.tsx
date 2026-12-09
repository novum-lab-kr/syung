// 위치기반서비스 동의 시트: 웹 위치 동의 시트와 같은 글. 아래에서 올라오는 시트(RN Modal) — 짧은 설명 · 약관 링크 · [동의하고 계속] [취소].
// 움직임은 웹 .login-sheet 와 같다: 가림막은 제자리에서 흐려지고(.login-scrim 0.22초) 시트만 아래에서 올라온다(.login-card 0.26초).
// RN Modal 의 slide 는 가림막까지 통째로 밀어 올리고 내려서 쓰지 않는다 — 답을 누르면 내려가는 움직임을 다 본 뒤에 답한다.
import { t } from '../i18n/t';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SERVER_ORIGIN } from '../config';
import { answerConsent, isConsentOpen, subscribeConsent } from '../map/locationConsent';
import { tokens } from '../theme/tokens';
import { useReducedMotion, useTheme } from '../theme/useTheme';

const CARD_MS = tokens.duration[260];   // .login-card transform(--ease-standard)
const SCRIM_MS = tokens.duration[220];   // .login-scrim opacity(CSS 기본 곡선 ease)
const [x1, y1, x2, y2] = tokens.ease.standard;
const STANDARD = Easing.bezier(x1, y1, x2, y2);
const CSS_EASE = Easing.bezier(0.25, 0.1, 0.25, 1);

export function LocationConsentHost() {
  const open = useSyncExternalStore(subscribeConsent, isConsentOpen);
  return open ? <LocationConsentSheet /> : null;
}

function LocationConsentSheet() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const body = { fontFamily: theme.font.body };
  const reduced = useReducedMotion();
  const agreeBack = theme.name === 'dark' ? theme.literal.syungDark : theme.color.syung;   // 웹 다크는 --syung 을 덮어 쓴다
  const [height, setHeight] = useState(0);
  const [scrim] = useState(() => new Animated.Value(0));
  const [rise] = useState(() => new Animated.Value(0));   // 0 = 화면 아래 · 1 = 제자리
  const leaving = useRef(false);

  // 시트 높이를 잰 뒤에 올린다(재기 전에는 화면 밖에 둔다)
  useEffect(() => {
    if (!height) return;
    if (reduced) { scrim.setValue(1); rise.setValue(1); return; }
    Animated.parallel([
      Animated.timing(scrim, { toValue: 1, duration: SCRIM_MS, easing: CSS_EASE, useNativeDriver: true }),
      Animated.timing(rise, { toValue: 1, duration: CARD_MS, easing: STANDARD, useNativeDriver: true }),
    ]).start();
  }, [height, reduced, rise, scrim]);

  // 한 번만 답한다(내려가는 사이 단추를 또 눌러도 무시)
  const answer = useCallback((ok: boolean) => {
    if (leaving.current) return;
    leaving.current = true;
    if (reduced || !height) { answerConsent(ok); return; }
    Animated.parallel([
      Animated.timing(scrim, { toValue: 0, duration: SCRIM_MS, easing: CSS_EASE, useNativeDriver: true }),
      Animated.timing(rise, { toValue: 0, duration: CARD_MS, easing: STANDARD, useNativeDriver: true }),
    ]).start(() => answerConsent(ok));
  }, [height, reduced, rise, scrim]);
  const cancel = () => answer(false);
  const lift = { transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [height || 2000, 0] }) }] };
  return (
    <Modal transparent animationType="none" onRequestClose={cancel} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Animated.View style={[styles.scrim, { opacity: scrim }]}>
          <Pressable accessibilityLabel={t('common.close')} style={StyleSheet.absoluteFill} onPress={cancel} />
        </Animated.View>
        <Animated.View accessibilityViewIsModal onLayout={(event) => setHeight(event.nativeEvent.layout.height)} style={[styles.sheet, { backgroundColor: theme.color.paper, paddingBottom: tokens.space[7] + insets.bottom }, lift]}>
          <View style={[styles.grab, { backgroundColor: theme.color.rule }]} />
          {/* 글이 커서(큰 글씨 설정) 최대 높이를 넘으면 손잡이 아래가 안에서 스크롤한다 */}
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} bounces={false}>
            <Text accessibilityRole="header" style={[styles.title, { color: theme.color.ink, fontFamily: theme.font.round }]}>{t('consent.title')}</Text>
            <Text lineBreakStrategyIOS="hangul-word" style={[styles.text, body, { color: theme.color.secondary }]}>
              {t('consent.body')}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => answer(true)} style={({ pressed }) => [styles.button, { backgroundColor: agreeBack }, pressed && styles.pressed]}>
              <Text style={[styles.buttonText, body, { color: theme.color.syungInk, fontWeight: tokens.weight.bold }]}>{t('consent.agree')}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={cancel} style={({ pressed }) => [styles.button, styles.cancel, { backgroundColor: theme.color.control }, pressed && styles.pressed]}>
              <Text style={[styles.buttonText, body, { color: theme.color.ink, fontWeight: tokens.weight.semibold }]}>{t('common.cancel')}</Text>
            </Pressable>
            <Pressable onPress={() => void WebBrowser.openBrowserAsync(`${SERVER_ORIGIN}/location-terms.html`)} accessibilityRole="link" hitSlop={8} style={styles.linkBox}>
              <Text style={[styles.link, body, { color: theme.color.muted }]}>{t('legal.locationTerms')}</Text>
            </Pressable>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

// 값은 웹 .login-card · .loc-consent 와 같다(2026-12-01 syung-fe 확정 — 모든 글 가운데 정렬)
const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(18,18,18,.4)' },
  sheet: { alignItems: 'center', paddingTop: tokens.space[3], paddingHorizontal: tokens.space[6], borderTopLeftRadius: tokens.radius[27], borderTopRightRadius: tokens.radius[27], boxShadow: '0 -10px 30px rgba(23,30,24,.13)', maxHeight: '92%' },
  body: { alignSelf: 'stretch', flexGrow: 0, flexShrink: 1 },
  bodyContent: { alignItems: 'center' },
  grab: { width: 32, height: 4, borderRadius: 5, marginBottom: 23 },
  title: { fontSize: 25, textAlign: 'center', marginBottom: tokens.space[3] },
  text: { alignSelf: 'stretch', fontSize: tokens.text[14], lineHeight: 21, textAlign: 'center', marginBottom: 22 },
  button: { alignSelf: 'stretch', minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius[12] },
  cancel: { marginTop: 9 },
  pressed: { opacity: 0.8 },
  buttonText: { fontSize: tokens.text[15] },
  linkBox: { marginTop: 14 },
  link: { fontSize: tokens.text[11], textDecorationLine: 'underline', textAlign: 'center' },
});
