// 타고 가기 카드: 웹 components/ride_card.tsx + syung.css .rg-*. 엔진은 지도(웹)가 돌리고 글(RideCardView)만 받아 그린다 — 단추는 rideAct 로 돌려보낸다.
// 말풍선(큰 글 · 한마디 · 작은 글 · 바로잡기 · ✕ 접기) + 캐릭터 + 오른쪽 위 「안내 종료」 아이콘 단추(누르면 말풍선이 「끝낼까요?」로 묻는다). 지하철 · 버스를 탄 동안엔 지도 대신 여정 전체 역 목록(정보 화면)이 깔린다.
// 색연필 질감 · 풍경 · 승강장 · 목록 그림은 Crayon.tsx · RideArt.tsx · RideList.tsx · RideScenery.tsx 가 웹 그대로 그린다.
import { usePlaceNames } from '../data/placeBook';
import { endLabel } from '../i18n/placeName';
import { ONE_LINE, t } from '../i18n/t';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useFocusEffect } from 'expo-router';
import Svg, { Line, Path } from 'react-native-svg';
import { Animated, Easing, Image, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType, type LayoutChangeEvent, type StyleProp, type TextLayoutEvent, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RIDE_END_LABEL, rideEndAsk, rideSwapAsk, type RideCardView, type RideFixView, type RideMark, type RideSaid } from '../../../web/lib/ride-along.mts';
import { SHARE_ASK, SHARE_LABEL, SHARE_LOGIN, SHARE_ON_LABEL, SHARE_ON_TICKET, SHARE_TICKET, shareUntil } from '../../../web/lib/ride-share-send.mts';
import type { ShareState } from '../../../web/ui/ride_share_send.mts';
import { sessionNow } from '../account/session';
import { topRowOf } from '../components/edges';
import { glassOf } from '../components/glass';
import { CloseIcon, RideEndIcon, ShareIcon } from '../components/Icons';
import type { RideAct, WeatherTalk } from '../map/bridge';
import { rideShare, useRideShare } from '../map/rideShare';
import { tokens } from '../theme/tokens';
import { PenLine, PlatformArt, SkyArt, StarArt, PLATFORM_H, PLATFORM_W } from './RideArt';
import { RideList } from './RideList';
import { RideScenery, sceneryHeight } from './RideScenery';
import { TurnLine, unbroken } from './TurnLine';
import { useReducedMotion, useTheme } from '../theme/useTheme';

const CHARACTERS: Record<string, ImageSourcePropType> = {
  'sprout-left.webp': require('../../assets/characters/sprout-left.webp') as number,
  'builder-right.webp': require('../../assets/characters/builder-right.webp') as number,
  'seonbi-right.webp': require('../../assets/characters/seonbi-right.webp') as number,
  'visitor-left.webp': require('../../assets/characters/visitor-left.webp') as number,
};
// 걷는 동안 = 지도 메뉴 단추 자리(첫 줄 topRowOf · 웹 .rg-end-map right 10) · 탄 동안 = 풍경 그림 바로 아래 12 · right 12(웹 .rg-end)
const END_RIGHT_MAP = 10, END_BELOW_SCENERY = 12, END_RIGHT_RIDE = 12;
// 위치 공유 단추(2026-12-05 사용자 확정 — 계획서 「보내는 쪽 공유 단추 자리」): 탄 동안 = 풍경 그림 오른쪽 위(웹 d2 · 풍경 위 끝에서 12 · right 12 —
//  풍경은 상태 줄 아래에서 시작한다. 자리는 모두 안전 영역 아래부터 센다),
// 걷는 동안 = 끝내기 단추 바로 아래 같은 크기(옆에 붙이지 않는다 — 사용자 「안내종료 아이콘 아래로」) · 사이 8
const SHARE_TOP_SCENERY = 12, SHARE_BELOW_END = 8;
const CARD_BOTTOM = 116;   // 웹 .rg-stack bottom: 카드는 화면 아래에서 116px 위 — 그 밑에 캐릭터가 선다

export interface SkyReport { at: [number, number]; talk: WeatherTalk | null }
export interface RideCardProps {
  view: RideCardView;
  sky: SkyReport | null;
  onAct(act: RideAct): void;
  // 다른 길 찾기: 카드를 닫고 앱 길찾기를 연다(부모가 한다)
  onDetour(): void;
  // 말풍선 쪽이 차지하는 높이(화면 px) — 지도가 열차 · 내 위치를 그 위로 잡게
  onHeight(height: number): void;
  // 끝낼지 묻는 중(「안내 종료」 단추 · 안드로이드 뒤로가기가 연다 — 뒤로가기가 부모에 있어 상태도 부모가 든다)
  ending: boolean;
  onEnding(open: boolean): void;
}

export function RideCard({ view, sky, onAct, onDetour, onHeight, ending, onEnding }: RideCardProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height: screenHeight } = useWindowDimensions();
  const [stackHeight, setStackHeight] = useState(0);
  const [asking, setAsking] = useState<RideMark | null>(null);
  // 말풍선 접기(2026-11-30 사용자 「캐릭터 클릭하면 숨기고 말풍선 아주 작게해서 …만 보여주고 다시 캐릭터 누르면 노출」):
  // 새싹을 누르면 접힘 ↔ 펼침 · 접히면 새싹 위 작은 말풍선에 「…」만(눌러도 펼침)
  // 펼친 말풍선의 ✕ 도 접기다 — 끝내기는 따로 오른쪽 위 「안내 종료」 단추 + 확인(2026-12-03 사용자 「닫기는 말풍선 닫기로 · 종료 버튼은 따로 · 종료할 때 말풍선으로 다시 확인」)
  const [folded, setFolded] = useState(false);
  // 답이 필요한 물음(바로잡기 단추 — 「탔어요?」 등)이 새로 오면 접혀 있어도 저절로 펼친다 · 평소 안내 글이 바뀌는 것은 접힌 채(2026-11-30 사용자 결정)
  // 같은 물음이 이어지는 동안 다시 접으면 접힌 채 둔다 — 물음이 바뀔 때만 본다(그리는 중 앞 값과 견주기 · effect 로 한 번 더 그리지 않게)
  const askKey = view.fix?.buttons.map(button => button.act).join(' ') ?? '';
  const [seenAsk, setSeenAsk] = useState(askKey);
  if (askKey !== seenAsk) {
    setSeenAsk(askKey);
    if (askKey) setFolded(false);
  }
  const info = view.info;
  const talk = info?.talk ?? null;
  const body = { fontFamily: theme.font.body };
  const bottom = CARD_BOTTOM + insets.bottom;
  const night = theme.name === 'dark';
  const cardWidth = Math.min(560, width - 24);

  useEffect(() => { onHeight(stackHeight ? stackHeight + bottom : 0); }, [bottom, onHeight, stackHeight]);
  useEffect(() => () => onHeight(0), [onHeight]);

  // 말풍선 글 조각: 노란 색연필 밑줄(line) · 살짝 크게(mark) · 색연필 별(star) — 작은 글(more)에서는 1.14배
  const said = (parts: readonly RideSaid[], big = false, fixed?: number): ReactNode[] => parts.map((part, order) => {
    if (typeof part === 'string') return part;
    const size = fixed ?? (big ? 16 : undefined);
    if (part.mark === 'line') {
      return <LinedWord key={order} text={part.text} style={[styles.bold, { color: theme.color.ink, fontSize: size }]} />;
    }
    if (part.mark === 'star') {
      return (
        <View key={order} style={styles.starRow}>
          <Text style={[styles.bold, { color: theme.color.ink, fontSize: size }]}>{part.text}</Text>
          <StarArt size={(size ?? 22) * 1.3} />
        </View>
      );
    }
    return <Text key={order} style={[styles.bold, { color: theme.color.ink, fontSize: size }]}>{part.text}</Text>;
  });
  // 새싹 누름: 묻는 중이면 물음을 닫고(= 계속 가기) 원래 말풍선으로, 아니면 접기 ↔ 펼치기
  const sproutLabel = ending ? t('ride.keepGoing') : folded ? t('ride.unfold') : t('ride.fold');
  const onStack = (event: LayoutChangeEvent) => setStackHeight(Math.round(event.nativeEvent.layout.height));
  const skyHere = info?.sky && sky?.talk && sky.at.join() === info.sky.at.join() ? { spot: info.sky, talk: sky.talk } : null;
  const platformRight = Math.max(6, (width - cardWidth) / 2 - 6 + 6) + 48 - 400;   // 웹 .rg-platform right: max(6px, 50% - 286px) + 48px - 400px
  const endTop = info ? insets.top + sceneryHeight(width, screenHeight) + END_BELOW_SCENERY : topRowOf(insets), endRight = info ? END_RIGHT_RIDE : END_RIGHT_MAP;

  return (
    <>
      {info ? (
        <View style={[styles.info, { paddingTop: insets.top, backgroundColor: theme.color.board }]} accessibilityLabel={t('ride.where')}>
          <View pointerEvents="none" style={{ position: 'absolute', width: PLATFORM_W, height: PLATFORM_H, right: platformRight, bottom: 30 + insets.bottom - 200 }}><PlatformArt theme={theme} /></View>
          <RideScenery />
          <RideList list={info.list} bottomSpace={stackHeight + bottom + 22} onPick={(mark) => setAsking(mark)} />
        </View>
      ) : null}
      {/* 끝내기 단추: 오른쪽 위 구석(2026-12-03 사용자 캡처 빨간 표시) — 탄 동안은 풍경 그림 바로 아래 역 목록 오른쪽 위 빈칸,
          걷는 동안은 지도 단추(내 위치 · 문화행사) 자리(타고 가기 중엔 그 단추들을 숨긴다 — index.tsx · 웹). 바탕 · 테두리는 첫 화면 단추와 같다(반투명 · 1px · 그림자 없음 — 2026-12-29 사용자). 말풍선을 접어도 남고, 묻는 동안만 감춘다 */}
      {!ending ? (
        <Pressable accessibilityRole="button" accessibilityLabel={RIDE_END_LABEL} onPress={() => onEnding(true)} hitSlop={4}
          style={({ pressed }) => [styles.end, { top: endTop, right: endRight }, { backgroundColor: glassOf(theme).fill, borderColor: glassOf(theme).edge }, pressed && styles.pressed]}>
          <RideEndIcon size={20} color={theme.color.ink} />
        </Pressable>
      ) : null}
      {!ending ? <ShareButton top={info ? insets.top + SHARE_TOP_SCENERY : endTop + 44 + SHARE_BELOW_END} right={endRight} /> : null}
      <View pointerEvents="box-none" style={[styles.stack, { bottom }]} onLayout={onStack}>
        <View pointerEvents="box-none" style={{ width: cardWidth, alignSelf: 'center' }}>
          {/* 접어 둔 동안은 「다시 따라가기」도 숨긴다(펼치면 다시 · 끝내기 물음 때는 보인다 — 2026-12-17 사용자 · 웹 ride_card.tsx 와 같다) */}
          {!view.following && (ending || !folded) ? (
            <Pressable accessibilityRole="button" onPress={() => onAct({ act: 'follow' })} style={[styles.follow, { backgroundColor: theme.color.syung, boxShadow: theme.shadow.DEFAULT }]}>
              <Text style={[styles.followText, { color: theme.color.syungInk, fontFamily: theme.font.round }]}>{t('ride.followAgain')}</Text>
            </Pressable>
          ) : null}
          {ending ? <EndAsk onEnd={() => onAct({ act: 'close' })} onStay={() => onEnding(false)} /> : folded ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('ride.unfold')} onPress={() => setFolded(false)} hitSlop={8}
              style={({ pressed }) => [styles.mini, { backgroundColor: theme.color.paper, boxShadow: theme.shadow.DEFAULT }, pressed && styles.pressed]}>
              <Text style={[styles.miniText, { color: theme.color.ink, fontFamily: theme.font.round }]}>…</Text>
              <View pointerEvents="none" style={[styles.miniTail, { backgroundColor: theme.color.paper }]} />
            </Pressable>
          ) : (
          <View accessibilityRole="summary" accessibilityLiveRegion="polite" style={[styles.talk, { backgroundColor: theme.color.paper, boxShadow: `${theme.shadow.DEFAULT}` }]}>
            <Text style={[styles.title, { color: theme.color.ink, fontFamily: theme.font.round }]}>{talk ? said(keepWords(talk.title), false, 22) : unbroken(view.title)}</Text>
            {view.turn ? <View style={styles.turn}><TurnLine turn={view.turn} icon={22} fontSize={tokens.text[16]} lineHeight={22.4} style={styles.turnText} /></View> : null}
            {view.say ? (
              <View style={styles.sayBox}>
                <View pointerEvents="none" style={styles.sayPen}><PenLine width="100%" height={16} /></View>
                <Text style={[styles.say, { color: theme.color.ink, fontFamily: theme.font.round }]}>{view.say}</Text>
              </View>
            ) : null}
            {view.detour ? (
              <Pressable accessibilityRole="link" onPress={onDetour} hitSlop={6}><Text style={[styles.sub, styles.link, body, { color: theme.color.secondary }]}>{t('ride.detour')}</Text></Pressable>
            ) : (talk || view.sub) ? <Text style={[styles.sub, body, { color: theme.color.secondary }]}>{talk ? said(talk.sub) : view.sub}</Text> : <View style={{ height: 6 }} />}
            {talk?.todo ? <Text style={[styles.more, body, { color: theme.color.ink }]}>{said(talk.todo, true)}</Text> : null}
            {skyHere ? <SkyLine spot={skyHere.spot.name} talk={skyHere.talk} said={said} night={night} /> : null}
            {view.fix ? <FixAsk fix={view.fix} onFix={(value) => onAct({ act: 'fix', value })} /> : null}
            {view.dev ? (
              <View accessibilityLabel={t('ride.devRode')} style={styles.askRow}>
                {([['rode', t('ride.rode')], ['not_rode', t('ride.notRode')]] as const).map(([value, label]) => (
                  <Chip size="dev" key={value} label={label} main={view.dev?.answered === value} onPress={() => onAct({ act: 'answer', value })} />
                ))}
              </View>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel={t('ride.fold')} onPress={() => setFolded(true)} hitSlop={4} style={styles.x}>
              <View style={[styles.xDisc, { backgroundColor: theme.color.control }]}><CloseIcon size={16} color={theme.color.ink} /></View>
            </Pressable>
            <View pointerEvents="none" style={[styles.tail, { backgroundColor: theme.color.paper }]} />
          </View>
          )}
          <Pressable accessibilityRole="button" accessibilityLabel={sproutLabel} onPress={() => { if (ending) onEnding(false); else setFolded(!folded); }} style={styles.sprout}>
            <Image source={CHARACTERS[view.image] ?? CHARACTERS['sprout-left.webp']} resizeMode="contain" style={[styles.sproutArt, view.flip && styles.flip]} />
          </Pressable>
        </View>
      </View>
      <ShareTicket />
      {asking ? <SwapAsk mark={asking} yes={() => { const { id } = asking; setAsking(null); if (id) onAct({ act: 'pick', value: id }); }} no={() => setAsking(null)} /> : null}
    </>
  );
}

// 노란 색연필 밑줄 낱말: 글 줄 속 View 는 아래 끝이 기준선에 붙어 그 안 글자가 (아래 여백 + descent) 만큼 떠 보였다(2026-11-30 사용자 「밑줄 때문에 글자가 살짝 위로」).
// 글 배치에서 잰 descent 로 그만큼 내려 같은 줄 글자와 기준선을 맞춘다(transform 이라 줄 높이는 그대로)
const LINE_GAP = 3;
// 말풍선 제목이 낱말 가운데(「내 / 려요」)서 줄이 바뀌지 않게 — 웹 .rg-talk b 의 word-break:keep-all 과 같게(2026-12-21 사용자 캡처).
//  RN 에는 keep-all 이 없어 글 조각의 글자 사이와, 밑줄 낱말(LinedWord — 글 속 그림 칸)과 붙은 끝(「…6단지」+「에서」)에 보이지 않는 이음 글자를 넣는다. 띄어쓴 곳에서만 바뀐다
function keepWords(parts: readonly RideSaid[]): RideSaid[] {
  return parts.map((part, order) => {
    if (typeof part !== 'string') return part;
    const head = order > 0 && /^\S/.test(part) ? '\u2060' : '';
    const tail = order < parts.length - 1 && /\S$/.test(part) ? '\u2060' : '';
    return `${head}${unbroken(part)}${tail}`;
  });
}

function LinedWord({ text, style }: { text: string; style: StyleProp<TextStyle> }) {
  const [drop, setDrop] = useState(0);
  const onLayout = (event: TextLayoutEvent) => {
    const line = event.nativeEvent.lines[0];
    if (line) setDrop(LINE_GAP + Math.abs(line.descender));
  };
  return (
    <View style={{ transform: [{ translateY: drop }] }}>
      <Text style={[style, { paddingBottom: LINE_GAP }]} onTextLayout={onLayout}>{text}</Text>
      <View pointerEvents="none" style={styles.underline}><PenLine width="100%" height={7} /></View>
    </View>
  );
}

// 웹 .sy-btn: 채운 단추(sy-btn-primary — 글자색 바탕 · 종이색 글자)와 테두리 단추(sy-btn-secondary — 1.5 테두리). 높이 · 글자는 놓인 자리마다(.rg-ask 38/15 · .rg-dev 30/14 · .rg-swap-do 44/15 + 한 칸씩 가득), 누르면 .94 로 작아진다
const CHIP_SIZE = { ask: { minHeight: 38, fontSize: tokens.text[15] }, dev: { minHeight: 30, fontSize: tokens.text[14] }, swap: { minHeight: 44, fontSize: tokens.text[15], flex: 1 }, ticket: { minHeight: 48, fontSize: tokens.text[15], flex: 1 } } as const;
// busy: 누른 일이 도는 중(웹 disabled · aria-busy — 공유 링크 만드는 중) — 다시 못 누르고 흐리게
function Chip({ label, main, onPress, size = 'ask', busy = false }: { label: string; main: boolean; onPress(): void; size?: keyof typeof CHIP_SIZE; busy?: boolean }) {
  const theme = useTheme();
  const { fontSize, ...box } = CHIP_SIZE[size];
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: main, disabled: busy, busy }} disabled={busy} onPress={onPress}
      style={({ pressed }) => [styles.chip, box, main ? { backgroundColor: theme.color.ink } : { borderWidth: 1.5, borderColor: theme.color.ink, paddingVertical: 1.5, paddingHorizontal: 8.5 }, busy && styles.busy, pressed && styles.pressed]}>
      <Text {...ONE_LINE} style={[styles.chipText, { fontSize, color: main ? theme.color.paper : theme.color.ink, fontFamily: theme.font.round }]}>{label}</Text>
    </Pressable>
  );
}

// 바로잡기 창구: 슝이 헷갈려 묻는 단추 · 늘 보이는 글 링크(웹 FixAsk)
function FixAsk({ fix, onFix }: { fix: RideFixView; onFix(act: RideFixView['links'][number]['act']): void }) {
  const theme = useTheme();
  return (
    <>
      {fix.buttons.length ? (
        <View accessibilityLabel={t('ride.askRode')} style={styles.askRow}>
          {fix.buttons.map((button) => <Chip key={button.act} label={button.text} main={button.main} onPress={() => onFix(button.act)} />)}
        </View>
      ) : null}
      {fix.links.length || fix.hint ? (
        <Text style={[styles.sub, { color: theme.color.secondary, fontFamily: theme.font.body }]}>
          {fix.hint ? `${fix.hint} · ` : ''}
          {fix.links.map((link, order) => (
            <Text key={link.act}>
              {order > 0 ? ' · ' : ''}
              <Text accessibilityRole="link" onPress={() => onFix(link.act)} style={styles.link}>{link.text}</Text>
            </Text>
          ))}
        </Text>
      ) : null}
    </>
  );
}

// 내릴 곳 날씨 한 줄: 색연필 그림 40 + 「지금 (잠실)엔 (비가 와요), (12도)예요.」 + 한마디 끝의 색연필 별(웹 RideSky · 못 받으면 줄 없이)
function SkyLine({ spot, talk, said, night }: { spot: string; talk: WeatherTalk; said(parts: readonly RideSaid[], big?: boolean, fixed?: number): ReactNode[]; night: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.skyRow}>
      <SkyArt icon={talk.icon} night={night} />
      <Text style={[styles.more, styles.skyText, { color: theme.color.secondary, fontFamily: theme.font.body }]}>
        {t('ride.skyAt', { spot })}{said(talk.said as readonly RideSaid[], true)}{talk.tip ? said([{ text: talk.tip, mark: 'star' }] as readonly RideSaid[], true) : null}
      </Text>
    </View>
  );
}

// 끝낼지 묻는 말풍선(글은 웹 lib/ride-along rideEndAsk — 웹 카드와 같은 글): 큰 글 한 줄 + [계속 가기](주 단추 · 실수로 끝내지 않게) [끝내기]
function EndAsk({ onEnd, onStay }: { onEnd(): void; onStay(): void }) {
  const theme = useTheme();
  const ask = rideEndAsk();
  return (
    <View accessibilityRole="alert" style={[styles.talk, styles.askTalk, { backgroundColor: theme.color.paper, boxShadow: theme.shadow.DEFAULT }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.color.ink, fontFamily: theme.font.round }]}>{ask.title}</Text>
      <View style={styles.askRow}>
        <Chip label={ask.no} main onPress={onStay} />
        <Chip label={ask.yes} main={false} onPress={onEnd} />
      </View>
      <View pointerEvents="none" style={[styles.tail, { backgroundColor: theme.color.paper }]} />
    </View>
  );
}

// 목록의 다른 열차를 누르면 바로 바꾸지 않고 묻는다(글은 웹 lib/ride-along rideSwapAsk)
function SwapAsk({ mark, yes, no }: { mark: RideMark; yes(): void; no(): void }) {
  const theme = useTheme();
  const ask = rideSwapAsk(mark.name);
  return (
    <Modal transparent animationType="fade" onRequestClose={no} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel={t('common.close')} style={StyleSheet.absoluteFill} onPress={no} />
        <View style={[styles.dialog, { backgroundColor: theme.color.paper }]}>
          <Text accessibilityRole="header" style={[styles.dialogTitle, { color: theme.color.ink, fontFamily: theme.font.round }]}>{ask.title}</Text>
          {ask.name ? <Text style={[styles.sub, { color: theme.color.secondary, fontFamily: theme.font.body }]}>{ask.name}</Text> : null}
          <View style={styles.askRow}>
            <Chip size="swap" label={ask.no} main={false} onPress={no} />
            <Chip size="swap" label={ask.yes} main onPress={yes} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

// 위치 공유 단추(2026-12-05 사용자 확정 — 웹 components/ride_share.tsx 와 같게): 끝내기 단추와 같은 판에 일반 공유 그림.
// 공유 중이어도 모양 그대로(노란 바탕 · 빨간 점 없음 — 사용자 「꼭 공유중이라는건 표시 안해도 될듯」) · 누르면 묻는 승차표 창(공유 중이면 남는 표 — 다시 보내기 · 끄기)
// 상태 · 요청은 map/rideShare(웹 ui/ride_share_send 그대로) — 길 · 지금 자리가 있고 서버 기능이 켜졌을 때만 보인다
function ShareButton({ top, right }: { top: number; right: number }) {
  const theme = useTheme();
  const state = useRideShare();
  if (!state.shown) return null;
  const label = state.stage === 'on' ? t('ride.shareOnAria', { label: SHARE_LABEL, on: SHARE_ON_LABEL }) : SHARE_LABEL;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => rideShare.press()} hitSlop={4}
      style={({ pressed }) => [styles.end, { top, right, backgroundColor: glassOf(theme).fill, borderColor: glassOf(theme).edge }, pressed && styles.pressed]}>
      <ShareIcon size={20} color={theme.color.ink} />
    </Pressable>
  );
}

// 표 가운데 뜯는 줄의 양쪽 반원 홈(웹 .rgc-tear mask — 반지름 12) — 종이색 칸에서 반원을 뺀 모양
const TEAR = 24;
function TearEdge({ side, color }: { side: 'left' | 'right'; color: string }) {
  const path = side === 'left' ? 'M0 0H12V24H0A12 12 0 0 0 0 0Z' : 'M12 0H0V24H12A12 12 0 0 1 12 0Z';
  return <Svg width={TEAR / 2} height={TEAR}><Path d={path} fill={color} /></Svg>;
}

// 위치 공유 창(웹 RideShareTicket · 2026-12-09 사용자 확정 「새 안」): 늘 승차표 하나 — 노란 띠 「슝 · 같이 보기 표」 · 출발 → 도착 · 제목 · 뜯는 줄 · 단추.
// 묻기 = 안내 세 줄 + [취소] [표 끊고 공유] → 링크를 만들면 바로 휴대폰 공유 창 · 닫으면 남는 표(공유 중 = 끝나는 때 + [공유 끄기] [다시 보내기]).
// 로그인 안 함(서버 401) = 「로그인하면 공유할 수 있어요」 + [취소] [로그인] → 회원 화면 · 로그인하고 지도로 돌아오면 묻는 표를 다시 연다.
// 끈 뒤(만들기 실패 안내) = [확인]. 아래에서 올라온다(움직임 줄이기면 바로) · 바깥을 누르거나 뒤로가기면 닫는다
function ShareTicket() {
  const theme = useTheme();
  usePlaceNames();   // 번역된 이름이 늦게 오면 출발 · 도착을 다시 그린다
  const state = useRideShare();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const still = useReducedMotion();
  const [rise] = useState(() => new Animated.Value(1));
  // 지도로 돌아옴: [로그인] 으로 나갔다가(웹 모듈이 기기에 표시 · 10분 안) 로그인했으면 묻는 표를 다시 연다(웹은 syung:login 때 같은 back())
  useFocusEffect(useCallback(() => { if (sessionNow().status === 'in') rideShare.back(); }, []));
  useEffect(() => {
    if (!state.open) { rise.setValue(1); return undefined; }
    if (still) { rise.setValue(0); return undefined; }
    const slide = Animated.timing(rise, { toValue: 0, duration: 280, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true });
    slide.start();
    return () => slide.stop();
  }, [rise, state.open, still]);
  if (!state.open) return null;
  const close = () => rideShare.close();
  const slideUp = { transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [0, 600] }) }] };
  const sharing = state.stage === 'on';
  const shared = state.route;   // 웹 shareRoute — 검색한 출발 이름 → 첫 지하철 · 버스 탄 곳 → 「출발」 · 역이면 보일 때만 역 이름 표로
  const route = shared ? { from: endLabel(shared.from), to: endLabel(shared.to) } : { from: t('place.from'), to: t('place.to') };
  const ink = { color: theme.color.ink, fontFamily: theme.font.round };
  const quiet = { color: theme.color.secondary, fontFamily: theme.font.body };
  const paper = { backgroundColor: theme.color.paper };
  return (
    <Modal transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={styles.ticketWrap}>
        <Pressable accessibilityLabel={t('common.close')} style={StyleSheet.absoluteFill} onPress={close} />
        <Animated.View accessibilityViewIsModal style={[{ width: Math.min(520, width - 24), marginBottom: 16 + insets.bottom }, slideUp]}>
          <View style={[styles.ticketFront, paper]}>
            <View style={[styles.ticketKind, { backgroundColor: theme.color.syung }]}>
              <Text style={[styles.ticketKindText, { color: theme.color.syungInk, fontFamily: theme.font.round }]}>{SHARE_TICKET.kind}</Text>
            </View>
            <View accessibilityLabel={t('place.fromTo', { from: route.from, to: route.to })} style={styles.ticketRoute}>
              <Text style={[styles.ticketPlace, ink]}>{route.from}</Text>
              <Text style={[styles.ticketPlace, { color: theme.color.secondary, fontFamily: theme.font.round }]}>→</Text>
              <Text style={[styles.ticketPlace, ink]}>{route.to}</Text>
            </View>
            <View style={styles.ticketHead}><Text accessibilityRole="header" style={[styles.ticketTitle, ink]}>{ticketTitle(state.stage)}</Text></View>
            {sharing && state.expiresAt !== null ? <Text style={[styles.sharePointText, quiet]}>{shareUntil(state.expiresAt)}</Text> : null}
            {state.login ? <Text style={[styles.sharePointText, quiet]}>{SHARE_LOGIN.text}</Text> : null}
            {state.stage === 'ask' || state.stage === 'making' ? (
              <View style={styles.sharePoints}>
                {SHARE_ASK.points.map((point) => (
                  <View key={point} style={styles.sharePoint}>
                    <Text style={[styles.sharePointText, quiet]}>•</Text>
                    <Text style={[styles.sharePointText, styles.grow, quiet]}>{point}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {state.note ? <Text accessibilityLiveRegion="polite" style={[styles.shareNote, quiet]}>{state.note}</Text> : null}
          </View>
          <View style={styles.tear} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <TearEdge side="left" color={theme.color.paper} />
            <View style={[styles.grow, paper]}>
              <Svg style={StyleSheet.absoluteFill}><Line x1={6} x2="100%" y1={TEAR / 2} y2={TEAR / 2} stroke={theme.color.rule} strokeWidth={2} strokeDasharray="6 4" /></Svg>
            </View>
            <TearEdge side="right" color={theme.color.paper} />
          </View>
          <View style={[styles.ticketDo, paper]}><TicketButtons stage={state.stage} login={state.login} onClose={close} /></View>
        </Animated.View>
      </View>
    </Modal>
  );
}

// 승차표 제목: 공유 중 · 끈 뒤 · 묻기(만드는 중 포함)
function ticketTitle(stage: ShareState['stage']): string {
  if (stage === 'on') return SHARE_ON_TICKET.title;
  if (stage === 'off') return SHARE_LABEL;
  return SHARE_ASK.title;
}

// 승차표 아래 단추: 공유 중 = [공유 끄기](보조) [다시 보내기](주) · 로그인 안 함 = [취소] [로그인] · 끈 뒤 = [확인] · 묻기 = [취소] [표 끊고 공유]
function TicketButtons({ stage, login, onClose }: { stage: ShareState['stage']; login: boolean; onClose(): void }) {
  if (login) {
    return (
      <>
        <Chip size="ticket" label={SHARE_LOGIN.no} main={false} onPress={onClose} />
        <Chip size="ticket" label={SHARE_LOGIN.go} main onPress={() => rideShare.login()} />
      </>
    );
  }
  if (stage === 'on') {
    return (
      <>
        <Chip size="ticket" label={SHARE_ON_TICKET.off} main={false} onPress={() => void rideShare.stop()} />
        <Chip size="ticket" label={SHARE_ON_TICKET.again} main onPress={() => void rideShare.send()} />
      </>
    );
  }
  if (stage === 'off') return <Chip size="ticket" label={t('common.ok')} main onPress={onClose} />;
  const making = stage === 'making';
  return (
    <>
      <Chip size="ticket" label={SHARE_ASK.no} main={false} onPress={onClose} />
      <Chip size="ticket" label={making ? SHARE_TICKET.making : SHARE_TICKET.yes} main busy={making} onPress={() => void startAndSend()} />
    </>
  );
}

// 「표 끊고 공유」: 링크를 만들면 바로 휴대폰 공유 창(RN Share — 승차표 창 위에 뜬다). 공유 창을 닫으면 남는 표가 그대로 있다
// (웹 모듈 start · send 를 부르는 쪽에서 잇는다 — 만들기 실패 · 로그인 · 끝남이면 stage 가 on 이 아니라 띄우지 않는다)
async function startAndSend() {
  await rideShare.start();
  if (rideShare.state.stage === 'on') await rideShare.send();
}

const styles = StyleSheet.create({
  info: { ...StyleSheet.absoluteFill, zIndex: 18 },
  stack: { position: 'absolute', zIndex: 20, left: 12, right: 12 },
  follow: { alignSelf: 'center', height: 42, paddingHorizontal: tokens.space[4], marginBottom: 8, justifyContent: 'center', borderRadius: tokens.radius.pill },
  // 웹 .rg-end: 지도 내 위치 단추와 같은 판 — 44×44 · 둥글기 16 · 글자 없이 아이콘(이름은 accessibilityLabel)
  end: { position: 'absolute', zIndex: 22, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: tokens.radius[16] },
  followText: { fontSize: tokens.text[16] },
  talk: { paddingTop: 16, paddingBottom: 18, paddingLeft: 16, paddingRight: 52, borderRadius: 22 },
  askTalk: { paddingRight: 16 },   // 묻는 말풍선엔 ✕ 가 없다
  title: { fontSize: 22, lineHeight: 27.5 },
  sayBox: { alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 4 },
  sayPen: { position: 'absolute', left: 0, right: 0, top: 6, height: 16, opacity: 0.62 },
  turn: { marginTop: 8 },
  turnText: { fontWeight: tokens.weight.bold },
  say: { fontSize: 15, lineHeight: 25.5 },
  sub: { marginTop: 6, fontSize: tokens.text[14], fontWeight: tokens.weight.bold, lineHeight: 21 },
  link: { textDecorationLine: 'underline' },
  more: { marginTop: 6, fontSize: tokens.text[14], fontWeight: tokens.weight.bold, lineHeight: 22 },
  bold: { fontWeight: tokens.weight.extrabold },
  underline: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 7 },
  starRow: { flexDirection: 'row', alignItems: 'center' },
  skyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  skyText: { flex: 1, marginTop: 0 },
  x: { position: 'absolute', top: 6, right: 6, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  // 접힌 작은 말풍선: 새싹(오른쪽 -6 · 너비 92 — 가운데가 오른쪽 40) 바로 위 가운데 · 꼬리는 큰 말풍선과 같은 모양을 작게
  mini: { alignSelf: 'flex-end', marginRight: 40 - 28, width: 56, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  miniText: { fontSize: 20, lineHeight: 22, marginTop: -6 },
  miniTail: { position: 'absolute', left: 22, bottom: -5, width: 12, height: 12, borderBottomRightRadius: 3, transform: [{ rotate: '45deg' }], boxShadow: '2px 2px 0 rgba(0,0,0,.1)' },
  xDisc: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tail: { position: 'absolute', right: 40, bottom: -11, width: 24, height: 24, borderBottomRightRadius: 6, transform: [{ rotate: '45deg' }], boxShadow: '3px 3px 0 rgba(0,0,0,.1)' },
  askRow: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space[2], marginTop: 10 },
  chip: { paddingVertical: 3, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.pill },
  chipText: { lineHeight: 17 },
  pressed: { transform: [{ scale: 0.94 }] },
  sprout: { position: 'absolute', right: -6, bottom: -110, width: 92, height: 92 },
  sproutArt: { width: '100%', height: '100%' },
  flip: { transform: [{ scaleX: -1 }] },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: tokens.space[6], backgroundColor: 'rgba(20,20,20,.5)' },
  dialog: { width: '100%', maxWidth: 320, gap: tokens.space[2], padding: tokens.space[5], borderRadius: tokens.radius[27] },
  dialogTitle: { fontSize: tokens.text[18] },
  busy: { opacity: 0.6 },
  grow: { flex: 1 },
  // 승차표 창 .rgc-*(앞면 · 노란 띠 · 출발 → 도착 · 뜯는 줄 24 · 단추 칸)
  ticketWrap: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,.42)' },
  ticketFront: { paddingHorizontal: 20, paddingBottom: 14, borderTopLeftRadius: 8, borderTopRightRadius: 8, overflow: 'hidden' },
  ticketKind: { marginHorizontal: -20, marginBottom: 14, paddingVertical: 8, paddingHorizontal: 20 },
  ticketKindText: { fontSize: 12, lineHeight: 14, fontWeight: tokens.weight.bold, letterSpacing: 12 * 0.18 },
  ticketRoute: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 10, marginBottom: 10 },
  ticketPlace: { fontSize: 26, lineHeight: 30 },
  ticketHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  ticketTitle: { fontSize: tokens.text[16], fontWeight: tokens.weight.bold, lineHeight: 21 },
  tear: { flexDirection: 'row', height: TEAR },
  ticketDo: { flexDirection: 'row', gap: tokens.space[2], paddingTop: 10, paddingHorizontal: 20, paddingBottom: 20, borderBottomLeftRadius: 8, borderBottomRightRadius: 8 },
  sharePoints: { gap: tokens.space[1], marginBottom: tokens.space[1] },
  sharePoint: { flexDirection: 'row', gap: 6 },
  sharePointText: { fontSize: tokens.text[14], lineHeight: 21 },
  shareNote: { marginTop: tokens.space[2], fontSize: tokens.text[14], fontWeight: tokens.weight.bold, textAlign: 'center' },
});
