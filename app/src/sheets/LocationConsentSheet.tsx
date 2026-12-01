// 위치기반서비스 동의 시트: 웹 위치 동의 시트와 같은 글. 아래에서 올라오는 시트(RN Modal) — 짧은 설명 · 약관 링크 · [동의하고 계속] [취소].
import { useSyncExternalStore } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SERVER_ORIGIN } from '../config';
import { answerConsent, isConsentOpen, subscribeConsent } from '../map/locationConsent';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';

export function LocationConsentHost() {
  const open = useSyncExternalStore(subscribeConsent, isConsentOpen);
  return open ? <LocationConsentSheet /> : null;
}

function LocationConsentSheet() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const body = { fontFamily: theme.font.body };
  const agreeBack = theme.name === 'dark' ? theme.literal.syungDark : theme.color.syung;   // 웹 다크는 --syung 을 덮어 쓴다
  const cancel = () => answerConsent(false);
  return (
    <Modal transparent animationType="slide" onRequestClose={cancel} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel="닫기" style={StyleSheet.absoluteFill} onPress={cancel} />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: theme.color.paper, paddingBottom: tokens.space[7] + insets.bottom }]}>
          <View style={[styles.grab, { backgroundColor: theme.color.rule }]} />
          <Text accessibilityRole="header" style={[styles.title, { color: theme.color.ink, fontFamily: theme.font.round }]}>내 위치를 써도 될까요?</Text>
          <Text lineBreakStrategyIOS="hangul-word" style={[styles.text, body, { color: theme.color.secondary }]}>
            내 위치 단추 · 길찾기 출발점 · 타고 가기를 누를 때 이 기기의 위치를 받아 지도에 보여 줘요. 길찾기에 쓴 위치는 저장하지 않고, 승차권에 「내 위치」로 담을 때만 그 자리가 저장돼요.
          </Text>
          <Pressable accessibilityRole="button" onPress={() => answerConsent(true)} style={({ pressed }) => [styles.button, { backgroundColor: agreeBack }, pressed && styles.pressed]}>
            <Text style={[styles.buttonText, body, { color: theme.color.syungInk, fontWeight: tokens.weight.bold }]}>동의하고 계속</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={cancel} style={({ pressed }) => [styles.button, styles.cancel, { backgroundColor: theme.color.control }, pressed && styles.pressed]}>
            <Text style={[styles.buttonText, body, { color: theme.color.ink, fontWeight: tokens.weight.semibold }]}>취소</Text>
          </Pressable>
          <Pressable onPress={() => void WebBrowser.openBrowserAsync(`${SERVER_ORIGIN}/location-terms.html`)} accessibilityRole="link" hitSlop={8} style={styles.linkBox}>
            <Text style={[styles.link, body, { color: theme.color.muted }]}>위치기반서비스 이용약관</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

// 값은 웹 .login-card · .loc-consent 와 같다(2026-12-01 syung-fe 확정 — 모든 글 가운데 정렬)
const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(18,18,18,.4)' },
  sheet: { alignItems: 'center', paddingTop: tokens.space[3], paddingHorizontal: tokens.space[6], borderTopLeftRadius: tokens.radius[27], borderTopRightRadius: tokens.radius[27], boxShadow: '0 -10px 30px rgba(23,30,24,.13)' },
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
