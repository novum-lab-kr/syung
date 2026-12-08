// 타고 가기 카드: 웹 components/ride_card.tsx + syung.css .rg-*. 엔진은 지도(웹)가 돌리고 글(RideCardView)만 받아 그린다 — 단추는 rideAct 로 돌려보낸다.
// 말풍선(큰 글 · 한마디 · 작은 글 · 바로잡기 · ✕ 접기) + 캐릭터 + 오른쪽 위 「안내 종료」 아이콘 단추(누르면 말풍선이 「끝낼까요?」로 묻는다). 지하철 · 버스를 탄 동안엔 지도 대신 여정 전체 역 목록(정보 화면)이 깔린다.
// 색연필 질감 · 풍경 · 승강장 · 목록 그림은 Crayon.tsx · RideArt.tsx · RideList.tsx · RideScenery.tsx 가 웹 그대로 그린다.
import { useEffect, useState, type ReactNode } from 'react';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Animated, Easing, Image, Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType, type LayoutChangeEvent, type StyleProp, type TextLayoutEvent, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RIDE_END_LABEL, rideEndAsk, rideSwapAsk, type RideCardView, type RideFixView, type RideMark, type RideSaid } from '../../../web/lib/ride-along.mts';
import { SHARE_ASK, SHARE_LABEL, SHARE_ON_LABEL, SHARE_TICKET, shareUntil } from '../../../web/lib/ride-share-send.mts';
import type { ShareState } from '../../../web/ui/ride_share_send.mts';
import { CloseIcon, RideEndIcon, ShareIcon, SmsIcon } from '../components/Icons';
import type { RideAct, WeatherTalk } from '../map/bridge';
import { rideShare, rideShareSms, useRideShare } from '../map/rideShare';
import { tokens } from '../theme/tokens';
import { CrayonSvg } from './Crayon';
import { PenLine, PlatformArt, SkyArt, StarArt, PLATFORM_H, PLATFORM_W } from './RideArt';
import { RideList } from './RideList';
import { RideScenery, sceneryHeight } from './RideScenery';
import { useReducedMotion, useTheme } from '../theme/useTheme';

const CHARACTERS: Record<string, ImageSourcePropType> = {
  'sprout-left.webp': require('../../assets/characters/sprout-left.webp') as number,
  'builder-right.webp': require('../../assets/characters/builder-right.webp') as number,
  'seonbi-right.webp': require('../../assets/characters/seonbi-right.webp') as number,
  'visitor-left.webp': require('../../assets/characters/visitor-left.webp') as number,
};
// 걷는 동안 = 지도 내 위치 단추 자리(앱 지도 카드 top 14 · 웹 .rg-end-map right 10) · 탄 동안 = 풍경 그림 바로 아래 12 · right 12(웹 .rg-end)
const END_TOP_MAP = 14, END_RIGHT_MAP = 10, END_BELOW_SCENERY = 12, END_RIGHT_RIDE = 12;
// 위치 공유 단추(2026-12-05 사용자 확정 — 계획서 「보내는 쪽 공유 단추 자리」): 탄 동안 = 풍경 그림 오른쪽 위(웹 d2 · 풍경 위 끝에서 12 · right 12 —
//  앱 카드는 머리 줄 아래에서 시작해 상태 표시줄 여백을 더하지 않는다. 더하면 풍경 가운데로 내려온다 · 2026-12-07 사용자),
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
  const sproutLabel = ending ? '계속 가기' : folded ? '말풍선 펼치기' : '말풍선 접기';
  const onStack = (event: LayoutChangeEvent) => setStackHeight(Math.round(event.nativeEvent.layout.height));
  const skyHere = info?.sky && sky?.talk && sky.at.join() === info.sky.at.join() ? { spot: info.sky, talk: sky.talk } : null;
  const platformRight = Math.max(6, (width - cardWidth) / 2 - 6 + 6) + 48 - 400;   // 웹 .rg-platform right: max(6px, 50% - 286px) + 48px - 400px
  const endTop = info ? sceneryHeight(width, screenHeight) + END_BELOW_SCENERY : END_TOP_MAP, endRight = info ? END_RIGHT_RIDE : END_RIGHT_MAP;

  return (
    <>
      {info ? (
        <View style={[styles.info, { backgroundColor: theme.color.board }]} accessibilityLabel="타고 가는 곳">
          <View pointerEvents="none" style={{ position: 'absolute', width: PLATFORM_W, height: PLATFORM_H, right: platformRight, bottom: 30 + insets.bottom - 200 }}><PlatformArt theme={theme} /></View>
          <RideScenery />
          <RideList list={info.list} bottomSpace={stackHeight + bottom + 22} onPick={(mark) => setAsking(mark)} />
        </View>
      ) : null}
      {/* 끝내기 단추: 오른쪽 위 구석(2026-12-03 사용자 캡처 빨간 표시) — 탄 동안은 풍경 그림 바로 아래 역 목록 오른쪽 위 빈칸,
          걷는 동안은 지도 단추(내 위치 · 문화행사) 자리(타고 가기 중엔 그 단추들을 숨긴다 — index.tsx · 웹). 말풍선을 접어도 남고, 묻는 동안만 감춘다 */}
      {!ending ? (
        <Pressable accessibilityRole="button" accessibilityLabel={RIDE_END_LABEL} onPress={() => onEnding(true)} hitSlop={4}
          style={({ pressed }) => [styles.end, { top: endTop, right: endRight }, { backgroundColor: theme.color.paper, boxShadow: theme.shadow.DEFAULT }, pressed && styles.pressed]}>
          <RideEndIcon size={20} color={theme.color.ink} gapColor={theme.color.paper} />
        </Pressable>
      ) : null}
      {!ending ? <ShareButton top={info ? SHARE_TOP_SCENERY : endTop + 44 + SHARE_BELOW_END} right={endRight} /> : null}
      <View pointerEvents="box-none" style={[styles.stack, { bottom }]} onLayout={onStack}>
        <View pointerEvents="box-none" style={{ width: cardWidth, alignSelf: 'center' }}>
          {!view.following ? (
            <Pressable accessibilityRole="button" onPress={() => onAct({ act: 'follow' })} style={[styles.follow, { backgroundColor: theme.color.syung, boxShadow: theme.shadow.DEFAULT }]}>
              <Text style={[styles.followText, { color: theme.color.syungInk, fontFamily: theme.font.round }]}>다시 따라가기</Text>
            </Pressable>
          ) : null}
          {ending ? <EndAsk onEnd={() => onAct({ act: 'close' })} onStay={() => onEnding(false)} /> : folded ? (
            <Pressable accessibilityRole="button" accessibilityLabel="말풍선 펼치기" onPress={() => setFolded(false)} hitSlop={8}
              style={({ pressed }) => [styles.mini, { backgroundColor: theme.color.paper, boxShadow: theme.shadow.DEFAULT }, pressed && styles.pressed]}>
              <Text style={[styles.miniText, { color: theme.color.ink, fontFamily: theme.font.round }]}>…</Text>
              <View pointerEvents="none" style={[styles.miniTail, { backgroundColor: theme.color.paper }]} />
            </Pressable>
          ) : (
          <View accessibilityRole="summary" accessibilityLiveRegion="polite" style={[styles.talk, { backgroundColor: theme.color.paper, boxShadow: `${theme.shadow.DEFAULT}` }]}>
            <Text style={[styles.title, { color: theme.color.ink, fontFamily: theme.font.round }]}>{talk ? said(talk.title, false, 22) : view.title}</Text>
            {view.say ? (
              <View style={styles.sayBox}>
                <View pointerEvents="none" style={styles.sayPen}><PenLine width="100%" height={16} /></View>
                <Text style={[styles.say, { color: theme.color.ink, fontFamily: theme.font.round }]}>{view.say}</Text>
              </View>
            ) : null}
            {view.detour ? (
              <Pressable accessibilityRole="link" onPress={onDetour} hitSlop={6}><Text style={[styles.sub, styles.link, body, { color: theme.color.secondary }]}>다른 길 찾기 ›</Text></Pressable>
            ) : (talk || view.sub) ? <Text style={[styles.sub, body, { color: theme.color.secondary }]}>{talk ? said(talk.sub) : view.sub}</Text> : <View style={{ height: 6 }} />}
            {talk?.todo ? <Text style={[styles.more, body, { color: theme.color.ink }]}>{said(talk.todo, true)}</Text> : null}
            {skyHere ? <SkyLine spot={skyHere.spot.name} talk={skyHere.talk} said={said} night={night} /> : null}
            {view.fix ? <FixAsk fix={view.fix} onFix={(value) => onAct({ act: 'fix', value })} /> : null}
            {view.dev ? (
              <View accessibilityLabel="개발자 기록 — 탔는지 표시" style={styles.askRow}>
                {([['rode', '탔음'], ['not_rode', '안 탔음']] as const).map(([value, label]) => (
                  <Chip size="dev" key={value} label={label} main={view.dev?.answered === value} onPress={() => onAct({ act: 'answer', value })} />
                ))}
              </View>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel="말풍선 접기" onPress={() => setFolded(true)} hitSlop={4} style={styles.x}>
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
      <Text style={[styles.chipText, { fontSize, color: main ? theme.color.paper : theme.color.ink, fontFamily: theme.font.round }]}>{label}</Text>
    </Pressable>
  );
}

// 바로잡기 창구: 슝이 헷갈려 묻는 단추 · 늘 보이는 글 링크(웹 FixAsk)
function FixAsk({ fix, onFix }: { fix: RideFixView; onFix(act: RideFixView['links'][number]['act']): void }) {
  const theme = useTheme();
  return (
    <>
      {fix.buttons.length ? (
        <View accessibilityLabel="열차에 탔는지 알려 주기" style={styles.askRow}>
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
        {`지금 ${spot}엔 `}{said(talk.said as readonly RideSaid[], true)}{talk.tip ? said([{ text: talk.tip, mark: 'star' }] as readonly RideSaid[], true) : null}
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
        <Pressable accessibilityLabel="닫기" style={StyleSheet.absoluteFill} onPress={no} />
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
// 공유 중이어도 모양 그대로(노란 바탕 · 빨간 점 없음 — 사용자 「꼭 공유중이라는건 표시 안해도 될듯」) · 누르면 묻는 승차표 창(공유 중이면 색연필 노트 창 — 보내기 · 끄기)
// 상태 · 요청은 map/rideShare(웹 ui/ride_share_send 그대로) — 길 · 지금 자리가 있고 서버 기능이 켜졌을 때만 보인다
function ShareButton({ top, right }: { top: number; right: number }) {
  const theme = useTheme();
  const state = useRideShare();
  if (!state.shown) return null;
  const label = state.stage === 'on' ? `${SHARE_LABEL} ${SHARE_ON_LABEL} — 보내기 · 끄기` : SHARE_LABEL;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => rideShare.press()} hitSlop={4}
      style={({ pressed }) => [styles.end, { top, right, backgroundColor: theme.color.paper, boxShadow: theme.shadow.DEFAULT }, pressed && styles.pressed]}>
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

// 위치 공유 창(웹 RideShareTicket): 묻기 · 끈 뒤는 승차표(사용자 고른 C 모양 — 노란 띠 「슝 · 같이 보기 표」 · 출발 → 도착 · 묻기(세 줄) · 뜯는 줄 · 단추),
// 공유 중은 색연필 노트(아래 ShareOnNote). 아래에서 올라온다(움직임 줄이기면 바로) · 바깥을 누르거나 뒤로가기면 닫는다
function ShareTicket() {
  const theme = useTheme();
  const state = useRideShare();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const still = useReducedMotion();
  const [rise] = useState(() => new Animated.Value(1));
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
  if (state.stage === 'on') {
    return (
      <Modal transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
        <View style={styles.ticketWrap}>
          <Pressable accessibilityLabel="닫기" style={StyleSheet.absoluteFill} onPress={close} />
          <Animated.View accessibilityViewIsModal style={[styles.noteBox, slideUp]}><ShareOnNote state={state} bottom={insets.bottom} /></Animated.View>
        </View>
      </Modal>
    );
  }
  const making = state.stage === 'making';
  const route = state.route ?? { from: '출발', to: '도착' };   // 웹 shareRoute — 검색한 출발 이름 → 첫 지하철 · 버스 탄 곳 → 「출발」
  const title: string = state.stage === 'off' ? SHARE_LABEL : SHARE_ASK.title;
  const ink = { color: theme.color.ink, fontFamily: theme.font.round };
  const quiet = { color: theme.color.secondary, fontFamily: theme.font.body };
  const paper = { backgroundColor: theme.color.paper };
  return (
    <Modal transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={styles.ticketWrap}>
        <Pressable accessibilityLabel="닫기" style={StyleSheet.absoluteFill} onPress={close} />
        <Animated.View accessibilityViewIsModal style={[{ width: Math.min(520, width - 24), marginBottom: 16 + insets.bottom }, slideUp]}>
          <View style={[styles.ticketFront, paper]}>
            <View style={[styles.ticketKind, { backgroundColor: theme.color.syung }]}>
              <Text style={[styles.ticketKindText, { color: theme.color.syungInk, fontFamily: theme.font.round }]}>{SHARE_TICKET.kind}</Text>
            </View>
            <View accessibilityLabel={`${route.from}에서 ${route.to}까지`} style={styles.ticketRoute}>
              <Text style={[styles.ticketPlace, ink]}>{route.from}</Text>
              <Text style={[styles.ticketPlace, { color: theme.color.secondary, fontFamily: theme.font.round }]}>→</Text>
              <Text style={[styles.ticketPlace, ink]}>{route.to}</Text>
            </View>
            <View style={styles.ticketHead}><Text accessibilityRole="header" style={[styles.ticketTitle, ink]}>{title}</Text></View>
            {state.stage !== 'off' ? (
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
          <View style={[styles.ticketDo, paper]}>
            {state.stage === 'off' ? <Chip size="ticket" label="확인" main onPress={close} /> : (
              <>
                <Chip size="ticket" label={SHARE_ASK.no} main={false} onPress={close} />
                <Chip size="ticket" label={making ? SHARE_TICKET.making : SHARE_TICKET.yes} main busy={making} onPress={() => void rideShare.start()} />
              </>
            )}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

// 공유 중 창(사용자 고른 B 「색연필 노트」 — 웹 components/ride_share.tsx ShareOnNote · .rg-note): 색연필 핀 줄 · 형광펜 제목 「지금 내 길 공유 중」 · 언제까지 ·
// 점선으로 나뉜 보내기 줄(카카오톡 — 이 빌드 · 서버가 켰을 때만 · 문자 · 다른 앱 = 휴대폰 공유 창) · 밑줄 글 단추 「공유 끄기」. 화면 아래에 붙는다
const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });
const KAKAO_YELLOW = '#fee500', KAKAO_INK = '#191919';   // 카카오 공유 단추 색(카카오 디자인 가이드 — 브랜드 색이라 테마와 상관없다)
function ShareOnNote({ state, bottom }: { state: ShareState; bottom: number }) {
  const theme = useTheme();
  const [titleWidth, setTitleWidth] = useState(0);   // 형광펜은 제목 글자 폭 + 12(웹 .rg-note-mark calc(100% + 12px))
  const route = state.route ?? { from: '출발', to: '도착' };
  const quiet = { color: theme.color.secondary, fontFamily: theme.font.body };
  const sends: { key: string; label: string; icon: ReactNode; go(): void }[] = [];
  if (state.url && state.kakao) sends.push({ key: 'kakao', label: '카카오톡으로 보내기', icon: <View style={[styles.noteIcon, styles.noteKakao]}><Svg width={22} height={22} viewBox="0 0 24 24"><Path d="M12 4C7 4 3 7.1 3 11c0 2.5 1.7 4.7 4.2 5.9l-.9 3.3c-.1.3.3.6.6.4l3.9-2.6c.4 0 .8.1 1.2.1 5 0 9-3.1 9-7S17 4 12 4z" fill={KAKAO_INK} /></Svg></View>, go: () => void rideShare.sendKakao() });
  if (state.url) sends.push({ key: 'sms', label: '문자로 보내기', icon: <View style={styles.noteIcon}><SmsIcon size={26} color={theme.color.ink} /></View>, go: () => void rideShareSms() });
  if (state.url) sends.push({ key: 'more', label: '다른 앱 · 링크 복사', icon: <View style={styles.noteIcon}><ShareIcon size={26} color={theme.color.ink} /></View>, go: () => void rideShare.send() });
  return (
    <View style={[styles.note, { backgroundColor: theme.color.paper, paddingBottom: 20 + bottom }]}>
      <DashRule color={theme.color.rule} width={2} />
      <View style={styles.noteHead}>
        <CrayonSvg width={28} height={86} viewBox="0 0 28 86">
          <Path d="M14 0V58" stroke={theme.color.syungDeep} strokeWidth={4.4} strokeLinecap="round" fill="none" />
          <Circle cx={14} cy={70} r={7} stroke={theme.color.syungDeep} strokeWidth={4} fill={theme.color.paper} />
        </CrayonSvg>
        <View style={styles.grow}>
          <Text accessibilityLabel={`${route.from}에서 ${route.to}까지`} style={[styles.noteSmall, quiet]}>{route.from} → {route.to}</Text>
          <View style={styles.noteTitleBox}>
            {titleWidth ? (
              <CrayonSvg width={titleWidth + 12} height={18} viewBox="0 0 200 24" aspect="none" style={styles.noteMark}>
                <Path d="M4 15C60 11 130 10 196 12" stroke={theme.color.syung} strokeWidth={13} strokeLinecap="round" fill="none" opacity={0.9} />
              </CrayonSvg>
            ) : null}
            <Text accessibilityRole="header" onLayout={(event: LayoutChangeEvent) => setTitleWidth(Math.round(event.nativeEvent.layout.width))} style={[styles.noteTitle, { color: theme.color.ink, fontFamily: theme.font.round }]}>지금 내 길 공유 중</Text>
          </View>
          {state.expiresAt !== null ? <Text style={[styles.noteSmall, quiet]}>{shareUntil(state.expiresAt)}</Text> : null}
        </View>
      </View>
      <View style={styles.noteList}>
        {sends.map((send) => (
          <View key={send.key}>
            <DashRule color={theme.color.rule} width={1.5} />
            <Pressable accessibilityRole="button" accessibilityLabel={send.label} onPress={send.go} style={({ pressed }) => [styles.noteRow, pressed ? styles.busy : null]}>
              {send.icon}
              <Text style={[styles.noteLabel, { color: theme.color.ink, fontFamily: theme.font.round }]}>{send.label}</Text>
              <Text style={[styles.noteArrow, { color: theme.color.muted }]}>→</Text>
            </Pressable>
          </View>
        ))}
        <DashRule color={theme.color.rule} width={1.5} />
      </View>
      {/* 링크 글(웹 .rg-note-url) — 앱엔 복사 단추가 없어 길게 눌러 복사한다 */}
      {state.url ? <Text selectable numberOfLines={1} accessibilityLabel="공유 링크" style={[styles.noteUrl, { color: theme.color.muted }]}>{state.url}</Text> : null}
      {state.note ? <Text accessibilityLiveRegion="polite" style={[styles.shareNote, quiet]}>{state.note}</Text> : null}
      <View style={styles.noteOff}>
        <Text style={[styles.noteSmall, quiet]}>그만 보여 주고 싶으면</Text>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => void rideShare.stop()}>
          <Text style={[styles.noteOffText, { color: theme.color.ink, fontFamily: theme.font.body }]}>공유 끄기</Text>
        </Pressable>
      </View>
    </View>
  );
}

// 점선 가로줄(RN 은 한 변만 점선 테두리가 iOS 에서 안 그려져 SVG 로 긋는다)
function DashRule({ color, width }: { color: string; width: number }) {
  return <Svg height={width} width="100%"><Line x1={0} x2="100%" y1={width / 2} y2={width / 2} stroke={color} strokeWidth={width} strokeDasharray="5 4" /></Svg>;
}

const styles = StyleSheet.create({
  info: { ...StyleSheet.absoluteFill, zIndex: 18 },
  stack: { position: 'absolute', zIndex: 20, left: 12, right: 12 },
  follow: { alignSelf: 'center', height: 42, paddingHorizontal: tokens.space[4], marginBottom: 8, justifyContent: 'center', borderRadius: tokens.radius.pill },
  // 웹 .rg-end: 지도 내 위치 단추와 같은 판 — 44×44 · 둥글기 16 · 글자 없이 아이콘(이름은 accessibilityLabel)
  end: { position: 'absolute', zIndex: 22, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius[16] },
  followText: { fontSize: tokens.text[16] },
  talk: { paddingTop: 16, paddingBottom: 18, paddingLeft: 16, paddingRight: 52, borderRadius: 22 },
  askTalk: { paddingRight: 16 },   // 묻는 말풍선엔 ✕ 가 없다
  title: { fontSize: 22, lineHeight: 27.5 },
  sayBox: { alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 4 },
  sayPen: { position: 'absolute', left: 0, right: 0, top: 6, height: 16, opacity: 0.62 },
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
  // 공유 중 노트(웹 .rg-note*): 화면 폭 · 위 점선 · 핀 28×86 · 제목 26 + 형광펜 18 · 보내기 줄 19 · 끄기 밑줄 14
  noteBox: { alignSelf: 'stretch' },
  note: { paddingHorizontal: 24 },
  noteHead: { flexDirection: 'row', gap: 12, marginTop: 16 },
  noteSmall: { fontSize: 13, lineHeight: 18 },
  noteTitleBox: { alignSelf: 'flex-start', marginTop: 6, marginBottom: 4 },
  noteMark: { position: 'absolute', left: -4, bottom: -3 },
  noteTitle: { fontSize: 26, lineHeight: 30 },
  noteList: { marginTop: 16 },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 2 },
  noteIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  noteKakao: { borderRadius: 9, backgroundColor: KAKAO_YELLOW },
  noteLabel: { flex: 1, fontSize: 19, lineHeight: 24 },
  noteArrow: { fontSize: 18 },
  noteUrl: { marginTop: tokens.space[2], paddingVertical: 6, paddingHorizontal: 2, fontSize: 12.5, lineHeight: 16, fontFamily: MONO },
  noteOff: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: tokens.space[2] },
  noteOffText: { paddingVertical: 8, fontSize: 14, fontWeight: tokens.weight.bold, textDecorationLine: 'underline' },
  sharePoints: { gap: tokens.space[1], marginBottom: tokens.space[1] },
  sharePoint: { flexDirection: 'row', gap: 6 },
  sharePointText: { fontSize: tokens.text[14], lineHeight: 21 },
  shareNote: { marginTop: tokens.space[2], fontSize: tokens.text[14], fontWeight: tokens.weight.bold, textAlign: 'center' },
});
