// 내 정보(웹 서랍 안 내 정보 — web/user/account_view.tsx AccountPage 와 같은 칸 · 값): 프로필 줄 · 내 통계 · 약관 및 정책 묶음 · 로그아웃 단추 · 탈퇴하기 묶음(탈퇴 확인은 가운데 팝업).
// 로그인이 안 됐으면 웹 #loginSheet 모양의 시트(열 때 서랍은 닫고, 로그인하면 웹처럼 지도 첫 화면으로 돌아간다). 승차권은 웹처럼 메뉴 첫 단계에만 있다.
import { router } from 'expo-router';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { legalUrl } from '../i18n/legal';
import { t, type TextKey } from '../i18n/t';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';
import { call, statsOf, type Stats } from './api';
import { ExternalIcon } from '../components/Icons';
import { PencilIcon } from './icons';
import { form } from './literals';
import { LoginPanel } from './LoginPanel';
import { closeMenu } from './menuLink';
import { dropSession, refreshMe, signOut, useSession } from './session';
import { StepsPart } from './StepsPart';
import { body, makeStyles, round } from './style';
import { resetTickets } from './tickets';
import { showToast } from './toast';
import { useSteps } from './useSteps';
import { AvatarFace, BottomSheet, closeAll, goBack, Message, PROVIDER_NAMES, Screen, Section } from './ui';

const FARE_REASONS: Record<string, TextKey> = { route: 'account.fareWhy.route', distance: 'account.fareWhy.distance', outside: 'account.fareWhy.outside',
  extra: 'account.fareWhy.extra', bus: 'account.fareWhy.bus', none: 'account.fareWhy.none' };
const fareReason = (key: string) => { const known = FARE_REASONS[key]; return known ? t(known) : key; };
// 약관 줄(앱 안 브라우저로 연다) — 웹 account_page.tsx LEGAL 과 같은 차례 · 문구
const LEGAL = [['/privacy.html', 'legal.privacy'], ['/terms.html', 'legal.terms'], ['/location-terms.html', 'legal.locationTerms']] as const;
const won = (count: number) => t('unit.won', { n: count.toLocaleString('ko-KR') });

const useStyles = makeStyles(theme => {
  const note = { ...body(theme, tokens.text[11], tokens.weight.regular, theme.color.muted), lineHeight: tokens.text[11] * 1.45 };
  const plainButton = { alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.paper, boxShadow: `inset 0 0 0 1px ${theme.color.rule}` } as const;
  return {
    wait: { marginTop: 40 },
    retry: { ...plainButton, minHeight: 42, marginTop: tokens.space[3], borderRadius: tokens.radius[12] },
    retryText: body(theme, tokens.text[13], tokens.weight.bold),
    prof: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: tokens.space[1], marginBottom: 14 },
    bigAvatar: { width: 84, height: 84 },
    badge: { position: 'absolute', right: -4, bottom: -4, width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: theme.color.syung, boxShadow: `0 0 0 3px ${theme.color.paper}` },
    who: { flex: 1, minWidth: 0 },
    name: body(theme, tokens.text[17], tokens.weight.bold),
    provider: body(theme, tokens.text[12], tokens.weight.regular, theme.color.muted),
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space[2] },
    cell: { flexBasis: '47%', flexGrow: 1, paddingVertical: 10, paddingHorizontal: tokens.space[3], borderRadius: tokens.radius[14], backgroundColor: theme.color.paper },
    cellValue: { ...body(theme, tokens.text[18], tokens.weight.bold), lineHeight: tokens.text[18] * 1.2 },
    // 웹 .st-cell small 은 줄 안 글자라 줄 높이가 칸(부모) 기준 — 캡처로 잰 약 18px
    cellLabel: { ...body(theme, tokens.text['11.5'], tokens.weight.regular, theme.color.muted), lineHeight: 18 },
    bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 44, marginTop: 10, marginHorizontal: 2, borderBottomWidth: 1, borderBottomColor: theme.color.rule },
    bar: { flex: 1, minWidth: 2, borderTopLeftRadius: tokens.radius[2], borderTopRightRadius: tokens.radius[2], backgroundColor: theme.color.syungDeep },
    note: { ...note, marginTop: tokens.space[2], marginHorizontal: 2 },
    fare: { marginTop: tokens.space[3], padding: tokens.space[3], borderRadius: tokens.radius[14], backgroundColor: theme.color.paper },
    fareTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
    fareTitle: body(theme, tokens.text[13], tokens.weight.bold),
    fareTotal: body(theme, tokens.text[20], tokens.weight.bold),
    fareList: { marginTop: 10, gap: 6 },
    fareRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
    fareName: { ...body(theme, tokens.text[13]), flex: 1 },
    fareCount: body(theme, tokens.text[11], tokens.weight.regular, theme.color.muted),
    fareValue: body(theme, tokens.text[13], tokens.weight.bold),
    skip: { ...body(theme, tokens.text[12], tokens.weight.bold, theme.color.secondary), marginTop: tokens.space[2], marginHorizontal: 2 },
    // 맨 아래(웹 account_page.tsx 와 같은 모양): 소제목 · 약관 맨 줄 셋(배경 없음 · 높이 48 · 글자 15 · 줄 사이 1px 선)
    // → 첫 메뉴 목록 위 선(.menu-nav · Menu.tsx section)과 같은 가로선 뒤 로그아웃 단추 → 24 띄우고 가운데 작은 밑줄 글 탈퇴하기(누르는 자리 44)
    groupTitle: { ...body(theme, tokens.text[12], tokens.weight.bold, theme.color.muted), lineHeight: tokens.text[12] * 1.3, marginHorizontal: 10, marginVertical: tokens.space[1] },
    // 누를 때 바탕은 앱 메뉴 첫 목록 줄(Menu.tsx item)처럼 모서리 12 · 줄 사이 선은 글자 폭 안쪽(좌우 10)
    row: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[3], minHeight: 48, paddingHorizontal: 10, borderRadius: tokens.radius[12] },
    rowLine: { height: 1, marginHorizontal: 10, backgroundColor: theme.color.rule },
    rowPressed: { backgroundColor: theme.color.selected },
    rowName: { ...body(theme, tokens.text[15], tokens.weight.semibold), flex: 1, minWidth: 0 },
    logoutPart: { marginTop: tokens.space[2], paddingTop: tokens.space[2], borderTopWidth: 1, borderTopColor: theme.color.rule },
    // 로그아웃: 가로 가득 보조 단추(2026-12-14 사용자 「로그아웃 버튼형태로」) — 웹 .account-out .account-logout(sy-btn-secondary)과 같은 값:
    // 알약 · 테두리 1.5 글자색 · 바탕 없음 · 높이 44 · round 글꼴 15. 누르면 .94 로 작아지고 바탕은 글자색 14%(웹 .sy-btn:active)
    logout: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.pill, borderWidth: 1.5, borderColor: theme.color.ink },
    logoutPressed: { transform: [{ scale: 0.94 }], backgroundColor: `${theme.color.ink}24` },   // 24 = 14% 불투명(ink 는 #rrggbb)
    logoutText: { ...round(theme, tokens.text[15]), lineHeight: 17 },
    deleteLink: { alignSelf: 'center', justifyContent: 'center', minHeight: 44, marginTop: 24, paddingHorizontal: tokens.space[3] },
    deleteText: { ...body(theme, tokens.text[13], tokens.weight.regular, theme.color.muted), textDecorationLine: 'underline' },
    deletePressed: { opacity: 0.6 },
    // 탈퇴 확인 팝업(웹 탈퇴 확인 팝업과 같은 값 — 뒤 어둡게 · 가운데 카드 · 알약 단추 둘)
    backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, backgroundColor: 'rgba(18,18,18,.4)' },
    dialog: { width: '100%', maxWidth: 360, padding: tokens.space[5], borderRadius: tokens.radius[27], backgroundColor: theme.color.paper, boxShadow: '0 18px 50px rgba(23,30,24,.22)' },
    confirmText: { ...body(theme, tokens.text[16], tokens.weight.bold), textAlign: 'center', marginTop: tokens.space[2], marginBottom: tokens.space[5] },
    confirmRow: { flexDirection: 'row', gap: tokens.space[2] },
    confirmNo: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.pill, borderWidth: 1.5, borderColor: theme.color.ink },
    confirmYes: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.pill, backgroundColor: form.danger },
    confirmNoText: body(theme, tokens.text[15], tokens.weight.bold),
    confirmYesText: body(theme, tokens.text[15], tokens.weight.bold, form.white),
    locked: { opacity: 0.5 },
  };
});

export function AccountScreen() {
  const session = useSession();
  const styles = useStyles();
  const theme = useTheme();
  // 로그아웃 · 탈퇴는 메뉴 첫 단계로 먼저 돌아간다 — 그사이 로그인 시트가 비치지 않게 비워 둔다
  const [leaving, setLeaving] = useState(false);
  const leave = useCallback(() => { setLeaving(true); resetTickets(); goBack(); }, []);
  const signedOut = session.status === 'out';
  const wasOut = useRef(signedOut);
  useEffect(() => {
    if (wasOut.current && !signedOut && session.status === 'in') closeAll();   // 로그인 성공: 지도 첫 화면 그대로(웹 #login=ok) — 만료 뒤라 밑에 안쪽 쪽이 남아 있어도 지도로
    wasOut.current = signedOut;
  }, [signedOut, session.status]);
  useEffect(() => { if (signedOut && !leaving) closeMenu(); }, [signedOut, leaving]);   // 웹 openSheet: 로그인 팝업을 열 때 서랍은 닫는다
  if (signedOut) return leaving ? null : <BottomSheet onClose={closeAll}><LoginPanel /></BottomSheet>;
  return (
    <Screen title={t('account.title')} once>
      {session.status === 'in' && <Signed onLeave={leave} />}
      {session.status === 'loading' && <ActivityIndicator color={theme.color.ink} style={styles.wait} />}
      {session.status === 'offline' && (
        <>
          <Message>{t('account.loadFailed')}</Message>
          <Pressable onPress={() => void refreshMe()} accessibilityRole="button" style={styles.retry}><Text style={styles.retryText}>{t('common.retry')}</Text></Pressable>
        </>
      )}
    </Screen>
  );
}

// 내 통계(못 받으면 null — 다음에 열 때 다시 · 프로필 줄은 그대로)
async function fetchStats(): Promise<Stats | null> {
  try {
    const reply = await call('GET', '/api/me/stats');
    return reply.ok ? statsOf(reply.body) : null;
  } catch {
    return null;
  }
}

function Signed({ onLeave }: { onLeave(): void }) {
  const styles = useStyles();
  const theme = useTheme();
  const session = useSession();
  const me = session.status === 'in' ? session.me : null;
  const [stats, setStats] = useState<Stats | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetchStats().then(loaded => { if (alive && loaded) setStats(loaded); });
    return () => { alive = false; };
  }, []);

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      const reply = await call('DELETE', '/api/me');
      if (!reply.ok && reply.status !== 401) { showToast(t('account.deleteFailed'), true); return; }
      setConfirm(false);
      onLeave();
      await dropSession(t('account.deleted'));
    } catch {
      showToast(t('account.deleteOffline'), true);
    } finally {
      setDeleting(false);
    }
  };

  if (!me) return null;
  return (
    <>
      <View style={styles.prof}>
        <Pressable onPress={() => router.push('/account/profile')} accessibilityRole="button" accessibilityLabel={t('account.editProfile')} style={styles.bigAvatar}>
          <AvatarFace avatar={me.avatar} size={72} frame={84} radius={28} />
          <View style={styles.badge}><PencilIcon color={theme.color.syungInk} /></View>
        </Pressable>
        <View style={styles.who}>
          <Text style={styles.name} numberOfLines={1}>{me.name}</Text>
          <Text style={styles.provider}>{PROVIDER_NAMES[me.provider] ?? me.provider}</Text>
        </View>
      </View>

      {stats && <Section title={t('account.stats')}><StatsBody stats={stats} /></Section>}

      <Text style={styles.groupTitle} accessibilityRole="header">{t('legal.title')}</Text>
      <View>
        {LEGAL.map(([path, name], index) => (
          <Fragment key={path}>
            {index > 0 && <View style={styles.rowLine} />}
            <Pressable onPress={() => void WebBrowser.openBrowserAsync(legalUrl(path))} accessibilityRole="link"
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
              <Text style={styles.rowName}>{t(name)}</Text>
              <ExternalIcon size={20} color={theme.color.muted} />
            </Pressable>
          </Fragment>
        ))}
      </View>
      <View style={styles.logoutPart}>
        <Pressable onPress={() => { onLeave(); void signOut(); }} accessibilityRole="button" style={({ pressed }) => [styles.logout, pressed && styles.logoutPressed]}>
          <Text style={styles.logoutText}>{t('account.logout')}</Text>
        </Pressable>
      </View>
      <Pressable onPress={() => setConfirm(true)} accessibilityRole="button" hitSlop={{ left: 8, right: 8 }} style={({ pressed }) => [styles.deleteLink, pressed && styles.deletePressed]}>
        <Text style={styles.deleteText}>{t('account.delete')}</Text>
      </Pressable>
      {confirm && (
        <Modal transparent animationType="fade" onRequestClose={() => { if (!deleting) setConfirm(false); }} statusBarTranslucent>
          <View style={styles.backdrop}>
            <Pressable accessibilityLabel={t('common.close')} style={StyleSheet.absoluteFill} onPress={() => { if (!deleting) setConfirm(false); }} />
            <View style={styles.dialog} accessibilityViewIsModal>
              <Text style={styles.confirmText} accessibilityRole="header">{t('account.deleteConfirm')}</Text>
              <View style={styles.confirmRow}>
                <Pressable onPress={() => setConfirm(false)} disabled={deleting} accessibilityRole="button" style={[styles.confirmNo, deleting && styles.locked]}><Text style={styles.confirmNoText}>{t('common.cancel')}</Text></Pressable>
                <Pressable onPress={() => void deleteAccount()} disabled={deleting} accessibilityRole="button" accessibilityState={{ busy: deleting }} style={[styles.confirmYes, deleting && styles.locked]}><Text style={styles.confirmYesText}>{t('account.deleteYes')}</Text></Pressable>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

const Cell = ({ value, label }: { value: string; label: string }) => {
  const styles = useStyles();
  return <View style={styles.cell}><Text style={styles.cellValue}>{value}</Text><Text style={styles.cellLabel}>{label}</Text></View>;
};

function StatsBody({ stats }: { stats: Stats }) {
  const styles = useStyles();
  const { steps, ask } = useSteps();
  const most = Math.max(1, ...stats.daily.map(day => day.open + day.route + day.ticket));
  const fare = stats.fare;
  const month = fare ? Number(fare.month.split('-')[1]) : 0;
  const why = fare ? Object.entries(fare.reasons).map(([key, count]) => t('account.fareWhyCount', { why: fareReason(key), n: count })).join(' · ') : '';
  const { days } = stats.recent;
  return (
    <>
      <StepsPart state={steps} onAsk={ask} onSettings={() => { Linking.openSettings().catch(() => undefined); }} />
      <View style={styles.grid}>
        <Cell value={t('unit.days', { n: stats.daysTogether })} label={t('account.daysTogether')} />
        <Cell value={t('unit.tickets', { n: stats.tickets })} label={t('account.tickets')} />
        <Cell value={t('unit.days', { n: stats.recent.openDays })} label={t('account.openDays', { days })} />
        <Cell value={t('unit.times', { n: stats.recent.route })} label={t('account.routes', { days })} />
      </View>
      <View style={styles.bars} accessibilityRole="image" accessibilityLabel={t('account.dailyUse', { days })}>
        {stats.daily.map(day => {
          const count = day.open + day.route + day.ticket;
          const height = count ? Math.max(8, Math.round((count / most) * 100)) : 0;
          return <View key={day.day} style={[styles.bar, { height: `${height}%` }]} />;
        })}
      </View>
      <Text style={styles.note}>{t('account.weekly', { rides: stats.weeklyRides, seen: stats.recent.ticket, days })}</Text>
      {fare && stats.tickets > 0 && (
        <View style={styles.fare}>
          <View style={styles.fareTop}><Text style={styles.fareTitle}>{t('account.fareTitle', { m: month })}</Text><Text style={styles.fareTotal}>{won(fare.total)}</Text></View>
          <Text style={styles.note}>{t('account.fareAssume')}</Text>
          {fare.tickets.length > 0 && (
            <View style={styles.fareList}>
              {fare.tickets.map(ticket => (
                <View key={ticket.name} style={styles.fareRow}>
                  <Text style={styles.fareName} numberOfLines={1}>{ticket.name}</Text>
                  <Text style={styles.fareCount}>{t('account.fareTimes', { fare: won(ticket.fare), n: ticket.rides })}</Text>
                  <Text style={styles.fareValue}>{won(ticket.monthly)}</Text>
                </View>
              ))}
            </View>
          )}
          {fare.skipped > 0 && <Text style={styles.skip}>{`${t('account.fareSkipped', { n: fare.skipped })}${why ? ` — ${why}` : ''}`}</Text>}
          <Text style={styles.note}>{t('account.fareBasis')}</Text>
        </View>
      )}
    </>
  );
}
