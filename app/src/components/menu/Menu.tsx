// 메뉴 서랍: web/index.html #settingsPanel + 본체 setOpen · showPage + syung.css .settings-panel(오른쪽 폭 min(340, 86%) · 0.26초).
// 첫 단계 차례: 테마 칸 → 선 → 로그인(또는 내 정보 · 승차권) → 세 묶음(위에 가는 선): 지도(테마(지도 모드) · 표시 정보) · 설정(하차 알림(앱만) · 언어 · 위치 동의 · (개발자 회원만) 개발 도구) · 머리 글씨 없이 버그 신고 · 정보 출처 · 평가하기(앱만). 로그인 칸은 웹처럼 답이 오기 전 · 연결이 끊겼을 때는 숨긴다.
import { t } from '../../i18n/t';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, BackHandler, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AvatarFace } from '../../account/ui';
import { bootSession, useSession } from '../../account/session';
import { useDiagScreen } from '../../diag/screen';
import { diag } from '../../diag/store';
import { useDevMode } from '../../map/devMode';
import { useLocationConsent, withdrawConsent } from '../../map/locationConsent';
import { stopAlertHere } from '../../map/stopAlarm';
import { askMyLocation } from '../../map/useMyLocation';
import type { PrefsState, SkyState, ThemeChoice, ThemeState } from '../../map/bridge';
import { tokens } from '../../theme/tokens';
import { useReducedMotion, useTheme } from '../../theme/useTheme';
import { BackIcon, BellIcon, ChevronIcon, CloseIcon, DeviceIcon, EventsIcon, LanguageIcon, LocationIcon, LoginGoIcon, RateIcon, SimcityIcon, ReportIcon, SourcesIcon, TicketsIcon } from '../Icons';
import { Alerts } from './Alerts';
import { Language } from './Language';
import { DevTools } from './DevTools';
import { MapLayers } from './MapLayers';
import { Modes } from './Modes';
import { openStoreReview } from './rateApp';
import { Sources } from './Sources';
import { SwitchTrack } from './Switch';
import { ThemePick } from './ThemePick';

type Page = 'modes' | 'layers' | 'devTools' | 'alerts' | 'sources' | 'language';
const TITLES: Record<Page, string> = { modes: t('menu.modes'), layers: t('menu.layers'), devTools: t('menu.devTools'), alerts: t('menu.alerts'), sources: t('menu.sources'), language: t('menu.language') };
const [x1, y1, x2, y2] = tokens.ease.standard;
const STANDARD = Easing.bezier(x1, y1, x2, y2);

interface Props {
  open: boolean; covered: boolean; aside: boolean; onClose(): void; wantedMode: string; onPickMode(mode: string): void; onAccount(): void; onTickets(): void; onReport(): void;
  themeState: ThemeState | null; sky: SkyState | null; prefs: PrefsState | null; onTheme(choice: ThemeChoice): void; onPref(key: 'prebuild' | 'saver' | 'crowd' | 'shadows' | 'speed', value: boolean | number): void;
}

export function Menu({ open, covered, aside, onClose, wantedMode, onPickMode, onAccount, onTickets, onReport, themeState, sky, prefs, onTheme, onPref }: Props) {
  const theme = useTheme();
  const session = useSession();
  const insets = useSafeAreaInsets();
  const navCut = Platform.OS === 'android' ? insets.bottom : 0;
  const reduced = useReducedMotion();
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.min(340, screenWidth * 0.86);
  const [mounted, setMounted] = useState(open);
  const [page, setPage] = useState<Page | null>(null);
  const [progress] = useState(() => new Animated.Value(0));
  const [pageSlide] = useState(() => new Animated.Value(1));
  const [pageFrom, setPageFrom] = useState(28);
  const [lastOpen, setLastOpen] = useState(open);

  // 열릴 때마다 첫 단계부터 보인다
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) { setMounted(true); setPage(null); }
  }

  // 개발 도구 쪽을 연 채 로그아웃 · 만료되면 첫 단계로
  const developer = useDevMode().allowed;
  if (page === 'devTools' && !developer) setPage(null);

  const agreed = useLocationConsent();   // 위치 동의(이 기기 기록 · 로그인과 무관)

  useDiagScreen(open && page ? `menu.${page}` : null);   // 진단 기록 — 메뉴 안 쪽(서랍 자체는 지도 화면이 남긴다)

  // 로그인 칸에 쓸 상태: 메뉴를 처음 열 때 받는다(내 정보 화면을 열기 전에는 아무도 안 받는다)
  const sessionLoading = session.status === 'loading';
  useEffect(() => { if (open && sessionLoading) void bootSession(); }, [open, sessionLoading]);

  useEffect(() => {
    Animated.timing(progress, { toValue: open ? 1 : 0, duration: reduced ? 0 : tokens.duration[260], easing: STANDARD, useNativeDriver: true })
      .start(({ finished }) => { if (finished && !open) setMounted(false); });
  }, [open, progress, reduced]);

  const go = (next: Page | null) => {
    setPageFrom(next ? 28 : -28);
    setPage(next);
    pageSlide.setValue(0);
    Animated.timing(pageSlide, { toValue: 1, duration: reduced ? 0 : tokens.duration[220], easing: STANDARD, useNativeDriver: true }).start();
  };

  // 안드로이드 뒤로: 쪽 → 첫 단계 → 닫기
  useEffect(() => {
    if (!open || covered) return undefined;   // 회원 화면이 위에 있으면 뒤로 키는 그 화면 차례
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      diag({ k: 'nav', op: 'back' });
      if (page) go(null); else onClose();
      return true;
    });
    return () => subscription.remove();
    // go 는 받은 값 없이 같은 일을 한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, covered, page, onClose]);

  // 회원 화면에서 돌아오면 패널은 그대로, 첫 단계만 왼쪽에서 밀려 온다(.menu-out)
  const [wasCovered, setWasCovered] = useState(covered);
  if (covered !== wasCovered) {
    setWasCovered(covered);
    if (!covered) setPageFrom(-28);
  }
  const coveredBefore = useRef(covered);
  useEffect(() => {
    const returned = coveredBefore.current && !covered;
    coveredBefore.current = covered;
    if (!returned || !open) return;
    pageSlide.setValue(0);
    Animated.timing(pageSlide, { toValue: 1, duration: reduced ? 0 : tokens.duration[220], easing: STANDARD, useNativeDriver: true }).start();
  }, [covered, open, pageSlide, reduced]);

  if (!mounted) return null;
  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [width, 0] });
  const contentX = pageSlide.interpolate({ inputRange: [0, 1], outputRange: [pageFrom, 0] });

  const row = (name: string, icon: ReactNode, onPress: () => void) => (
    <Pressable key={name} onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => [styles.item, pressed && { backgroundColor: theme.color.selected }]}>
      {icon}
      <Text numberOfLines={1} style={[styles.itemName, { color: theme.color.ink, fontFamily: theme.font.body }]}>{name}</Text>
      <ChevronIcon size={20} color={theme.color.muted} />
    </Pressable>
  );
  // row 와 같은 칸 · 글자에 꺾쇠 대신 스위치(줄 높이 · 이름 크기가 위아래 줄과 나란하게)
  const switchRow = (name: string, icon: ReactNode, on: boolean, onPress: () => void) => (
    <Pressable key={name} onPress={onPress} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={name}
      style={({ pressed }) => [styles.item, pressed && { backgroundColor: theme.color.selected }]}>
      {icon}
      <Text numberOfLines={1} style={[styles.itemName, { color: theme.color.ink, fontFamily: theme.font.body }]}>{name}</Text>
      <SwitchTrack pressed={on} />
    </Pressable>
  );
  const groupName = (name: string) => (
    <Text accessibilityRole="header" style={[styles.groupName, { color: theme.color.muted, fontFamily: theme.font.body }]}>{name}</Text>
  );
  const icon = (drawing: ReactNode) => <View style={styles.itemIcon}>{drawing}</View>;
  const iconColor = theme.color.secondary;
  const rule = { borderTopColor: theme.color.rule };

  return (
    <View style={[StyleSheet.absoluteFill, styles.root, aside && styles.aside]} pointerEvents={aside ? 'none' : 'auto'} accessibilityViewIsModal={!aside}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: progress }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('menu.close')} />
      </Animated.View>
      <Animated.View style={[styles.panel, {
        width, paddingTop: insets.top, paddingRight: insets.right, backgroundColor: theme.color.paper, transform: [{ translateX }],
        boxShadow: '-6px 0 24px rgba(20,20,20,.18)',
      }]}>
        <View style={styles.head}>
          {page ? (
            <Pressable style={styles.back} onPress={() => go(null)} accessibilityRole="button" accessibilityLabel={t('common.backToMenu')}>
              <BackIcon size={24} color={theme.color.ink} />
            </Pressable>
          ) : null}
          <Text style={[styles.title, { color: theme.color.ink, fontFamily: theme.font.round }]} accessibilityRole="header">{page ? TITLES[page] : t('menu.title')}</Text>
          <Pressable style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('menu.close')}>
            <CloseIcon size={22} color={theme.color.secondary} />
          </Pressable>
        </View>
        {/* Android 는 스크롤 칸을 내비 줄 위에서 끊는다 — 그 아래는 서랍 바탕(paper)이 그대로 보여 3버튼 줄 뒤로 글이 비치지 않는다(2026-12-09 결정 R1) */}
        <ScrollView style={[styles.body, navCut > 0 && { marginBottom: navCut }]} contentContainerStyle={{ paddingBottom: tokens.space[4] + insets.bottom - navCut }}>
          <Animated.View style={[styles.content, { opacity: pageSlide, transform: [{ translateX: contentX }] }]}>
            {page === 'modes' ? <Modes developer={developer} wanted={wantedMode} onPick={onPickMode} prefs={prefs} onSpeed={(speed) => onPref('speed', speed)} /> : null}
            {page === 'layers' ? <MapLayers prefs={prefs} onPref={onPref} /> : null}
            {page === 'devTools' ? <DevTools prefs={prefs} onPref={onPref} /> : null}
            {page === 'alerts' ? <Alerts /> : null}
            {page === 'sources' ? <Sources /> : null}
            {page === 'language' ? <Language /> : null}
            {page === null ? (
              <View>
                <ThemePick sky={sky} state={themeState} onChoose={onTheme} />
                {session.status === 'out' ? (
                  <View style={[styles.section, rule]}>
                    <Pressable onPress={onAccount} accessibilityRole="button" accessibilityLabel={t('login.title')} style={[styles.login, { backgroundColor: theme.color.control }]}>
                      <AvatarFace avatar={null} size={28} frame={38} background={theme.color.paper} />
                      <Text style={[styles.loginName, { color: theme.color.ink, fontFamily: theme.font.body }]}>{t('login.title')}</Text>
                      <View style={[styles.loginGo, { backgroundColor: theme.color.syung, boxShadow: theme.shadow.knob }]}><LoginGoIcon size={20} color={theme.color.syungInk} /></View>
                    </Pressable>
                  </View>
                ) : null}
                {session.status === 'in' ? (
                  <View style={[styles.section, rule]}>
                    {row(session.me.name, <AvatarFace avatar={session.me.avatar} size={28} frame={32} radius={11} />, onAccount)}
                    {row(t('tickets.title'), icon(<TicketsIcon size={18} color={iconColor} />), onTickets)}
                  </View>
                ) : null}
                <View style={[styles.section, rule]}>
                  {groupName(t('menu.groupMap'))}
                  {row(TITLES.modes, icon(<SimcityIcon size={18} color={iconColor} />), () => go('modes'))}
                  {prefs?.crowd === undefined && prefs?.shadows === undefined ? null : row(TITLES.layers, icon(<EventsIcon size={18} color={iconColor} />), () => go('layers'))}
                </View>
                <View style={[styles.section, rule]}>
                  {groupName(t('menu.groupSettings'))}
                  {stopAlertHere() ? row(TITLES.alerts, icon(<BellIcon size={18} color={iconColor} />), () => go('alerts')) : null}
                  {row(TITLES.language, icon(<LanguageIcon size={18} color={iconColor} />), () => go('language'))}
                  {/* 위치 동의(2027-01-02 사용자 — 쪽을 여는 줄이 메뉴처럼 보여 스위치로): 끄면 바로 철회, 켜면 동의 시트 → OS 권한(거절 뒤면 설정 앱 안내) → 내 위치 한 번 받기. 눌림은 동의 기록을 따르니 시트에서 취소하면 꺼짐 그대로다 */}
                  {switchRow(t('menu.locationConsent'), icon(<LocationIcon size={18} color={iconColor} />), agreed, () => { if (agreed) withdrawConsent(); else void askMyLocation(); })}
                  {developer ? row(TITLES.devTools, icon(<DeviceIcon size={18} color={iconColor} />), () => go('devTools')) : null}
                </View>
                <View style={[styles.section, rule]}>
                  {/* 버그 신고(모든 사용자 · 로그인 없이도) — 회원 화면 묶음의 /account/report */}
                  {row(t('report.title'), icon(<ReportIcon size={18} color={iconColor} />), onReport)}
                  {row(TITLES.sources, icon(<SourcesIcon size={18} color={iconColor} />), () => go('sources'))}
                  {row(t('menu.rate'), icon(<RateIcon size={18} color={iconColor} />), () => void openStoreReview())}
                </View>
              </View>
            ) : null}
          </Animated.View>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  aside: { opacity: 0 },   // 경로 선택(지도와 함께 보는 쪽)이 열린 동안
  root: { zIndex: 20 },   // 웹처럼 머리줄 · 검색칸까지 덮는다
  scrim: { backgroundColor: 'rgba(20,20,20,.32)' },
  panel: { position: 'absolute', top: 0, right: 0, bottom: 0, borderTopLeftRadius: tokens.radius[18], borderBottomLeftRadius: tokens.radius[18] },
  head: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[2], minHeight: 56, paddingTop: tokens.space[2], paddingRight: tokens.space[2], paddingBottom: tokens.space[1], paddingLeft: 18 },
  back: { width: 40, height: 40, marginLeft: -10, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius[10] },
  title: { flex: 1, minWidth: 0, fontSize: tokens.text[20] },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius[10] },
  body: { flex: 1, paddingHorizontal: tokens.space[2] },
  content: { paddingVertical: tokens.space[1] },
  section: { marginTop: tokens.space[2], paddingTop: tokens.space[2], borderTopWidth: 1 },
  groupName: { paddingHorizontal: 10, paddingTop: tokens.space[1], fontSize: tokens.text[12], fontWeight: tokens.weight.semibold },
  login: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: tokens.space[1], minHeight: 52, paddingVertical: tokens.space[1], paddingLeft: tokens.space[2], paddingRight: tokens.space[1], borderRadius: tokens.radius.pill },
  loginName: { flex: 1, fontSize: tokens.text[16], fontWeight: tokens.weight.bold },
  loginGo: { width: 64, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.pill },
  item: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[3], minHeight: 56, paddingHorizontal: 10, borderRadius: tokens.radius[12] },
  itemIcon: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  itemName: { flex: 1, minWidth: 0, fontSize: tokens.text[16], fontWeight: tokens.weight.semibold },
});
