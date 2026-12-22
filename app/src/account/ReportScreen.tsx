// 버그 신고 보내기(계획서 20261222 「공통 스펙」 3 · 6절 · 「legal 답」 2) 보내기 화면 문구): 메뉴 「버그 신고」 → 이 화면(모든 사용자 · 로그인 없이도).
// 쓴 글 + 폰에 쌓인 최근 7일 기록(src/diag) + 앱 판 · 기종을 POST /api/bug-reports 로 보낸다. 자동 전송은 없다 — 사용자가 [보내기] 를 눌렀을 때만.
// 고지 네 가지(목적 · 항목 · 기간 · 거부 권리)는 [보내기] 바로 위 작은 글씨 두 줄로(사용자 결정 2026-12-22 — 상자 · [기록 보기] 없이). 위치 기록은 따로 고르고(기본 꺼짐) 7일 기록에 좌표가 없으면 그 칸을 숨긴다.
// 판 값(privacyVersion · locationTermsVersion)은 이 화면이 보여 준 처리방침 · 위치약관의 시행일 — 서버가 신고와 함께 남긴다(그 신고의 좌표가 동의받은 것인지의 근거).
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { readAppInfo } from '../diag/appInfo';
import { forSending, hasPlace } from '../diag/rules';
import { diag, readDiag } from '../diag/store';
import { syncDiagOwner } from '../diag/watch';
import { legalUrl } from '../i18n/legal';
import { t } from '../i18n/t';
import { LOCATION_TERMS_VERSION } from '../map/locationConsent';
import { mapModeAt } from '../map/rideLog';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';
import { call, errorMessage, isRecord } from './api';
import { useSession } from './session';
import { body, makeStyles } from './style';
import { Message, Screen } from './ui';

export const PRIVACY_VERSION = '2026-12-22';   // web/privacy.html 시행일(syung-fe 와 맞춤)
const TEXT_MAX = 2000;

const useStyles = makeStyles(theme => {
  const button = { alignItems: 'center', justifyContent: 'center', minHeight: 50, borderRadius: tokens.radius[14] } as const;
  return {
    input: {
      ...body(theme, tokens.text[15], tokens.weight.regular), minHeight: 132, padding: tokens.space[3], marginBottom: tokens.space[1], borderRadius: tokens.radius[14],
      backgroundColor: theme.color.control, textAlignVertical: 'top',
    },
    count: { ...body(theme, tokens.text[11], tokens.weight.regular, theme.color.muted), alignSelf: 'flex-end', marginBottom: tokens.space[3] },
    box: { marginBottom: 14, padding: tokens.space[3], borderRadius: tokens.radius[18], backgroundColor: theme.color.control },
    note: { ...body(theme, tokens.text[12], tokens.weight.regular, theme.color.secondary), lineHeight: tokens.text[12] * 1.5, marginBottom: tokens.space[1] },
    check: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space[2] },
    checkBox: { width: 22, height: 22, marginTop: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 6, borderWidth: 2, borderColor: theme.color.rule, backgroundColor: theme.color.paper },
    checkOn: { borderColor: theme.color.syungDeep, backgroundColor: theme.color.syung },
    checkMark: { ...body(theme, tokens.text[13], tokens.weight.bold, theme.color.syungInk), lineHeight: 16 },
    checkName: { ...body(theme, tokens.text[14], tokens.weight.bold), flex: 1 },
    optional: { color: theme.color.muted, fontWeight: tokens.weight.regular },
    checkNote: { ...body(theme, tokens.text[12], tokens.weight.regular, theme.color.secondary), lineHeight: tokens.text[12] * 1.5, marginTop: tokens.space[1], marginLeft: 30 },
    link: { ...body(theme, tokens.text[12], tokens.weight.bold, theme.color.secondary), textDecorationLine: 'underline', marginTop: tokens.space[1], marginLeft: 30 },
    warn: { ...body(theme, tokens.text[12], tokens.weight.bold, theme.color.secondary), marginBottom: tokens.space[3] },
    send: { ...button, backgroundColor: theme.color.syung },
    sendText: body(theme, tokens.text[16], tokens.weight.bold, theme.color.syungInk),
    locked: { opacity: 0.5 },
  };
});

type Sent = { state: 'idle' } | { state: 'sending' } | { state: 'done'; id: string } | { state: 'failed'; message: string };

export function ReportScreen() {
  const styles = useStyles();
  const theme = useTheme();
  const linked = useSession().status !== 'out';   // 토큰이 있으면(loading · offline 포함) 서버가 회원번호를 붙일 수 있다 — 그때도 계정 연결을 알린다
  const [text, setText] = useState('');
  const [withPlace, setWithPlace] = useState(false);   // 7일 기록에 좌표가 있을 때만 위치 칸을 보인다
  const [location, setLocation] = useState(false);   // 기본 꺼짐
  const [sent, setSent] = useState<Sent>({ state: 'idle' });
  useEffect(() => { syncDiagOwner(); readDiag().then(events => setWithPlace(hasPlace(events))).catch(() => setWithPlace(false)); }, []);   // 화면 열고 닫힘은 뿌리 레이아웃이 경로로 남긴다
  const sending = sent.state === 'sending';
  const canSend = text.trim().length > 0 && !sending && sent.state !== 'done';

  const send = async () => {
    if (!canSend) return;
    diag({ k: 'tap', id: 'report.send' });
    setSent({ state: 'sending' });
    try {
      const log = forSending(await readDiag(), location && withPlace);   // 보내는 그때까지 쌓인 것
      const app = await readAppInfo(mapModeAt(Date.now()));
      const report = { text: text.trim(), privacyVersion: PRIVACY_VERSION, location: location && withPlace, ...(location && withPlace ? { locationTermsVersion: LOCATION_TERMS_VERSION } : {}), app, log };
      const answer = await call('POST', '/api/bug-reports', report);
      const id = isRecord(answer.body) ? answer.body.id : undefined;
      if (answer.status === 201 && (typeof id === 'string' || typeof id === 'number')) {
        setSent({ state: 'done', id: String(id) });
        setText('');
        return;
      }
      setSent({ state: 'failed', message: errorMessage(answer.body) ?? t('report.failed') });
    } catch {
      setSent({ state: 'failed', message: t('report.failed') });
    }
  };

  return (
    <Screen title={t('report.title')}>
      <TextInput value={text} onChangeText={setText} maxLength={TEXT_MAX} multiline placeholder={t('report.placeholder')} placeholderTextColor={theme.color.muted}
        style={styles.input} accessibilityLabel={t('report.title')} editable={!sending} />
      <Text style={styles.count}>{`${text.length}/${TEXT_MAX}`}</Text>

      {withPlace ? (
        <View style={styles.box}>
          <Pressable onPress={() => setLocation(!location)} accessibilityRole="checkbox" accessibilityState={{ checked: location }} style={styles.check}>
            <View style={[styles.checkBox, location && styles.checkOn]}>{location ? <Text style={styles.checkMark}>✓</Text> : null}</View>
            <Text style={styles.checkName}>{t('report.location')} <Text style={styles.optional}>{t('report.optional')}</Text></Text>
          </Pressable>
          <Text style={styles.checkNote}>{t('report.locationNote')}</Text>
          <Text style={styles.checkNote}>{t('report.locationOptional')}</Text>
          <Pressable onPress={() => void WebBrowser.openBrowserAsync(legalUrl('/location-terms.html'))} accessibilityRole="link" hitSlop={8}>
            <Text style={styles.link}>{`${t('legal.locationTerms')} ›`}</Text>
          </Pressable>
        </View>
      ) : null}

      <Text style={styles.warn}>{t('report.noPersonal')}</Text>
      <Text style={styles.note}>{linked ? `${t('report.sends')} ${t('report.sendsAccount')}` : t('report.sends')}</Text>
      <Text style={[styles.note, { marginBottom: tokens.space[3] }]}>{t('report.keep')}</Text>
      <Pressable onPress={() => void send()} disabled={!canSend} accessibilityRole="button" accessibilityState={{ disabled: !canSend, busy: sending }} style={[styles.send, !canSend && styles.locked]}>
        <Text style={styles.sendText}>{t('report.send')}</Text>
      </Pressable>
      {sent.state === 'done' ? <Message>{t('report.done', { id: sent.id })}</Message> : null}
      {sent.state === 'failed' ? <Message>{sent.message}</Message> : null}
    </Screen>
  );
}
