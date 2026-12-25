// 장소 검색 화면 조각: 웹 components/place_search.tsx + syung.css .ps-* · .jstep 와 같은 구조 · 문구 · 크기. 상태 · 찾기는 JourneySheet 가 들고 여기는 그리기만.
import { lineName } from '../i18n/names';
import { endLabel, endWords } from '../i18n/placeName';
import { ONE_LINE, t } from '../i18n/t';
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle } from 'react-native';
import { useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { addressLabel, spotWords } from '../../../web/lib/place-name.mts';
import { distanceText, inkOn, type PlaceHit } from '../../../web/lib/place-search.mts';
import { BackIcon, CloseIcon, SearchIcon } from '../components/Icons';
import type { Ticket } from '../account/api';
import { BrandLogo } from '../account/icons';
import { LoginLogo } from '../account/LoginMotion';
import { KoName } from '../components/KoName';
import { SheetScrollContext } from '../components/Sheet';
import { EventKindMark } from '../components/EventKindMark';
import { eventKind, eventKindLabel } from './eventKinds';
import { PastMark, TicketMark } from './icons';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';


export const PLACE_SEARCH_LABEL = t('search.label');
const MIN_ASK = 2;
// 외국어 화면은 읽을 이름 + 흐린 한국어 원문(웹 place_search wordsOf 와 같다 · 행사 제목은 장소 이름이 아니라 그대로) — 고른 값 · 찾기 맞춤은 한국어 원문(hit.name) 그대로
const wordsOf = (hit: PlaceHit) => (hit.event ? { main: hit.name, ko: '' } : spotWords(hit.name, hit, Boolean(hit.lines)));

// 웹 .jstep: 시트 맨 위 모서리 44 단추(손잡이 줄에 얹는다 — Sheet corner 로 넘겨 시트 기준 top 0 · 옆 6) — 돌아갈 곳이 있으면 왼쪽 「뒤로」, 없으면 오른쪽 「닫기」
export function JourneyStep({ canBack, onPress }: { canBack: boolean; onPress(): void }) {
  const theme = useTheme();
  const Icon = canBack ? BackIcon : CloseIcon;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={canBack ? t('common.back') : t('common.close')} onPress={onPress}
      style={[styles.step, canBack ? styles.stepBack : styles.stepClose]}>
      <Icon size={24} color={canBack ? theme.color.ink : theme.color.secondary} />
    </Pressable>
  );
}

interface FieldProps { value: string; label?: string; onChange(text: string): void; onEnter?(): void; onFocus?(): void; onBlur?(): void; inputRef?: Ref<ComponentRef<typeof TextInput>>; bare?: boolean }
// 웹 .ps-field(둥근 칸 · 노란 테두리 · 돋보기 · 지우기)
export function PlaceSearchField({ value, label = PLACE_SEARCH_LABEL, onChange, onEnter, onFocus, onBlur, inputRef, bare = false }: FieldProps) {
  const theme = useTheme();
  return (
    <View style={[styles.field, bare ? null : { borderColor: theme.color.syung, backgroundColor: theme.color.syungSoft }]}>
      <SearchIcon size={20} color={theme.color.syungInk} />
      <TextInput ref={inputRef} value={value} onChangeText={onChange} accessibilityLabel={label} placeholder={PLACE_SEARCH_LABEL} placeholderTextColor={theme.color.secondary}
        autoComplete="off" autoCorrect={false} returnKeyType="go" onSubmitEditing={onEnter} onFocus={onFocus} onBlur={onBlur}
        style={[styles.input, { color: theme.color.syungInk, fontFamily: theme.font.body }]} />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('search.clear')} onPress={() => onChange('')} style={styles.clear}>
          <CloseIcon size={18} color={theme.color.secondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

export interface SearchPicks { tickets: readonly Ticket[]; places: readonly PlaceHit[]; onTicket(index: number): void }
const PICK_ROW = 44;
const PICK_GAP = 6;        // 입력칸과 목록 사이
const PICK_END = 10;       // 목록 끝과 시트 아래 사이
const PICK_MIN = 92;       // 작은 화면에서도 두 줄은 보이게
// 웹 ticket_picks.tsx SearchCombo: 빈 입력칸에 초점이 가면 저장한 승차권 · 지난 장소를 아래 내용 위에 겹쳐 펼친다. 넘치면 목록 안에서만 민다
function SearchCombo({ open, picks, onPast, children }: { open: boolean; picks: SearchPicks; onPast(hit: PlaceHit): void; children: ReactNode }) {
  const theme = useTheme();
  const dark = theme.name === 'dark';
  const scroll = useContext(SheetScrollContext);
  const [comboTop, setComboTop] = useState(0);
  const [fieldHeight, setFieldHeight] = useState(56);
  const count = picks.tickets.length + picks.places.length;
  const [listHeight, setListHeight] = useState(0);
  const shown = open && count > 0;
  const sizes = useRef({ view: 0, content: 0 });
  const innerFull = scroll?.innerFull;
  const fit = (next: Partial<{ view: number; content: number }>) => {
    sizes.current = { ...sizes.current, ...next };
    innerFull?.set(sizes.current.content > sizes.current.view + 1);
  };
  useEffect(() => () => { innerFull?.set(false); }, [innerFull, shown]);
  // 안드로이드: 시스템 버튼 막대가 마지막 줄을 가리고, 본문보다 길어진 끝에는 터치가 안 닿는다 — 본문 끝 여백 위에서 끝낸다
  const end = Platform.OS === 'android' ? Math.max(PICK_END, scroll?.endPad ?? 0) : PICK_END;
  const viewport = scroll?.viewport;   // 보이는 몸통 높이(시트를 끄는 동안에도 따라간다)
  const room = useAnimatedStyle(() => ({ maxHeight: Math.max(PICK_MIN, (viewport?.get() ?? 0) - comboTop - fieldHeight - PICK_GAP - end) }));
  const row = (key: string, label: string, icon: (rowColor: string) => ReactNode, name: ReactNode, pick: () => void) => (
    <Pressable key={key} accessibilityRole="button" accessibilityLabel={label} onPress={() => { Keyboard.dismiss(); pick(); }}
      style={({ pressed }) => [styles.pickRow, pressed ? { backgroundColor: theme.color.control } : null]}>
      {({ pressed }) => (
        <>
          <View style={styles.pickIcon}>{icon(pressed ? theme.color.control : theme.color.paper)}</View>
          <Text numberOfLines={1} style={[styles.pickName, { color: theme.color.ink, fontFamily: theme.font.body }]}>{name}</Text>
        </>
      )}
    </Pressable>
  );
  return (
    // 안드로이드는 부모 칸 밖으로 나온 목록에 네이티브 스크롤 터치를 안 준다 — 칸을 목록 끝까지 늘리고 그만큼 음수 여백으로 아래 내용은 제자리에 둔다
    <View pointerEvents="box-none" onLayout={({ nativeEvent: { layout } }) => setComboTop(layout.y)} style={[styles.combo, shown ? { paddingBottom: PICK_GAP + listHeight, marginBottom: -(PICK_GAP + listHeight) } : null]}>
      <View onLayout={({ nativeEvent: { layout } }) => { setFieldHeight(layout.height); }}>{children}</View>
      {shown ? (
        <Animated.View onLayout={({ nativeEvent: { layout } }) => setListHeight(layout.height)} accessibilityLabel={t('picks.label')} style={[styles.picks, room, { top: fieldHeight + PICK_GAP, borderColor: theme.color.rule, backgroundColor: theme.color.paper, boxShadow: dark ? '0 6px 18px rgba(0,0,0,.45)' : '0 6px 18px rgba(20,20,20,.12)' }]}>
          <Animated.ScrollView ref={scroll?.innerList} onLayout={({ nativeEvent: { layout } }) => fit({ view: layout.height })} onContentSizeChange={(_width, content) => fit({ content })}
            nestedScrollEnabled bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.picksBody}>
            {picks.tickets.map((ticket, index) => row(`ticket-${ticket.id}`, `${ticket.name}, ${endLabel(ticket.from.name, ticket.from)} → ${endLabel(ticket.to.name, ticket.to)}`,
              (rowColor) => <TicketMark dark={dark} gap={rowColor} />, ticket.name, () => picks.onTicket(index)))}
            {picks.places.map((hit) => {
              const { main, ko } = wordsOf(hit);
              return row(`place-${hit.name}|${hit.lat}|${hit.lng}`, t('picks.past', { name: main }), () => <PastMark dark={dark} />, <>{main}<KoName ko={ko} size={styles.pickName.fontSize} /></>, () => onPast(hit));
            })}
          </Animated.ScrollView>
        </Animated.View>
      ) : null}
    </View>
  );
}

const TrainTile = ({ color }: { color: string }) => (
  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <Rect x={5} y={3.5} width={14} height={13} rx={3} /><Path d="M5 11h14M9 20l-1.5 1.5M15 20l1.5 1.5" /><Circle cx={9} cy={14} r={0.6} /><Circle cx={15} cy={14} r={0.6} />
  </Svg>
);
const PinTile = ({ color }: { color: string }) => (
  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round"><Path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" /><Circle cx={12} cy={9.5} r={2.4} /></Svg>
);
const HereTile = ({ color }: { color: string }) => (
  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round"><Circle cx={12} cy={12} r={6.5} /><Circle cx={12} cy={12} r={1.6} /><Path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></Svg>
);

// 찾은 글자에 형광펜(「강남역」으로 찾아도 「강남」에)
function Marked({ text, query, style, color, children }: { text: string; query: string; style: StyleProp<TextStyle>; color: string; children?: ReactNode }) {
  const theme = useTheme();
  const wanted = text.includes(query) ? query : query.replace(/역$/, '');
  const at = wanted ? text.indexOf(wanted) : -1;
  if (at < 0) return <Text style={[style, { color }]}>{text}{children}</Text>;
  return (
    <Text style={[style, { color }]}>
      {text.slice(0, at)}<Text style={{ backgroundColor: theme.color.syungSoft, color: theme.color.syungInk }}>{wanted}</Text>{text.slice(at + wanted.length)}{children}
    </Text>
  );
}

function Chips({ hit }: { hit: PlaceHit }) {
  return (
    <View style={styles.chips}>
      {(hit.lines ?? []).map((line) => (
        <View key={line.name} style={[styles.chip, { backgroundColor: line.color }]}><Text style={[styles.chipText, { color: inkOn(line.color) }]}>{lineName(line.name)}</Text></View>
      ))}
    </View>
  );
}

function SubLine({ hit, query }: { hit: PlaceHit; query: string }) {
  const theme = useTheme();
  const body = { fontFamily: theme.font.body };
  if (hit.lines) return <Chips hit={hit} />;
  const metres = hit.metres === undefined ? '' : distanceText(hit.metres);
  if (!hit.event) return <Text style={[styles.sub, body, { color: theme.color.secondary }]}>{[hit.address && addressLabel(hit.address), metres].filter(Boolean).join(' · ')}</Text>;
  return <Text style={[styles.sub, body, { color: theme.color.secondary }]}>{[eventKindLabel(hit.event.kind), hit.event.venue, metres].filter(Boolean).join(' · ')}</Text>;
}

function Tile({ hit, here }: { hit: PlaceHit; here?: boolean }) {
  const theme = useTheme();
  if (here) return <View style={[styles.tile, { backgroundColor: theme.color.control }]}><HereTile color={theme.color.secondary} /></View>;
  if (hit.lines) return <View style={[styles.tile, { backgroundColor: theme.color.syung }]}><TrainTile color={theme.color.syungInk} /></View>;
  if (hit.event) return <EventKindMark kind={eventKind(hit.event.kind)} size={40} />;
  return <View style={[styles.tile, { backgroundColor: theme.color.control }]}><PinTile color={theme.color.secondary} /></View>;
}

export function PlaceRow({ hit, query, onPick, last }: { hit: PlaceHit; query: string; onPick(hit: PlaceHit): void; last: boolean }) {
  const theme = useTheme();
  const { main, ko } = wordsOf(hit);
  return (
    <Pressable accessibilityRole="button" onPress={() => onPick(hit)} style={({ pressed }) => [styles.row, { borderBottomColor: last ? 'transparent' : theme.color.rule }, pressed ? { backgroundColor: theme.color.control } : null]}>
      <Tile hit={hit} />
      <View style={styles.text}>
        <Marked text={main} query={query} style={styles.name} color={theme.color.ink}>
          {ko ? <Marked text={` ${ko}`} query={query} style={styles.koName} color={theme.color.secondary} /> : null}
        </Marked>
        <SubLine hit={hit} query={query} />
      </View>
    </Pressable>
  );
}

// 출발을 찾을 때 맨 위 한 줄: 내 위치로 되돌리기
export function PlaceHereRow({ onPick }: { onPick(): void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPick} style={({ pressed }) => [styles.row, { borderBottomColor: theme.color.rule }, pressed ? { backgroundColor: theme.color.control } : null]}>
      <View style={[styles.tile, { backgroundColor: theme.color.control }]}><HereTile color={theme.color.secondary} /></View>
      <View style={styles.text}><Text style={[styles.name, { color: theme.color.ink, fontFamily: theme.font.body }]}>{t('location.mine')}</Text></View>
    </Pressable>
  );
}

// 검색어가 비었을 때 한 줄: 「지도에서 고르기」 — 검색 시트를 내리고 지도 가운데 핀으로 고른다(계획서 20261210)
export function PlaceMapRow({ onPick, last }: { onPick(): void; last: boolean }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPick} style={({ pressed }) => [styles.row, { borderBottomColor: last ? 'transparent' : theme.color.rule }, pressed ? { backgroundColor: theme.color.control } : null]}>
      <View style={[styles.tile, { backgroundColor: theme.color.control }]}><PinTile color={theme.color.secondary} /></View>
      <View style={styles.text}><Text style={[styles.name, { color: theme.color.ink, fontFamily: theme.font.body }]}>{t('mapPick.open')}</Text></View>
    </Pressable>
  );
}

// 「지도에서 고르기」 동안의 작은 시트: 지도를 움직여 가운데 핀을 맞추고 「이 자리로」(주소를 받는 동안은 단추를 잠근다)
export function PlaceMapPickBar({ busy, notice, onConfirm }: { busy: boolean; notice: string; onConfirm(): void }) {
  const theme = useTheme();
  const body = { fontFamily: theme.font.body };
  const round = { fontFamily: theme.font.round };
  return (
    <View style={styles.picked}>
      <Text accessibilityRole="header" style={[styles.pickedName, round, { color: theme.color.ink }]}>{t('mapPick.open')}</Text>
      <Text style={[styles.pickedAddress, body, { color: theme.color.secondary }]}>{t('mapPick.hint')}</Text>
      {notice ? <Text accessibilityRole="alert" style={[styles.note, body, { color: theme.color.ink }]}>{notice}</Text> : null}
      <View style={styles.ends}>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={onConfirm}
          style={({ pressed }) => [styles.endButton, { backgroundColor: theme.color.syung, boxShadow: theme.shadow.edgeBrand }, pressed && styles.endPressed, busy && styles.busy]}><Text {...ONE_LINE} style={[styles.endText, round, { color: theme.color.syungInk }]}>{t('mapPick.confirm')}</Text></Pressable>
      </View>
    </View>
  );
}

// 빈 상태: 아직 안 적음 · 못 찾음 · 찾기 실패
export function PlaceEmpty({ query, failed, onRetry }: { query: string; failed: boolean; onRetry(): void }) {
  const theme = useTheme();
  const round = { fontFamily: theme.font.round };
  const body = { fontFamily: theme.font.body };
  return (
    <View style={styles.empty}>
      {!failed && !query ? <LoginLogo panel /> : <View style={styles.logo}><BrandLogo /></View>}
      {failed ? (
        <>
          <Text style={[styles.emptyTitle, round, { color: theme.color.ink }]}>{t('search.failed')}</Text>
          <Text style={[styles.emptySub, body, { color: theme.color.muted }]}>{t('search.tryLater')}</Text>
          <Pressable accessibilityRole="button" onPress={onRetry} style={[styles.retry, { backgroundColor: theme.color.control }]}><Text style={[styles.retryText, body, { color: theme.color.ink }]}>{t('search.retry')}</Text></Pressable>
        </>
      ) : null}
      {!failed && query ? (
        <>
          <Text style={[styles.emptyTitle, round, { color: theme.color.ink }]}>{t('search.none')}</Text>
          <Text style={[styles.emptySub, body, { color: theme.color.muted }]}>{t('search.tryOther', { query })}</Text>
        </>
      ) : null}
      {!failed && !query ? (
        <>
          <Text style={[styles.emptyTitle, round, { color: theme.color.ink }]}>{t('search.idleTitle')}</Text>
          <Text style={[styles.emptySub, body, { color: theme.color.muted }]}>{t('search.idleSub')}</Text>
        </>
      ) : null}
    </View>
  );
}

interface SearchProps {
  picks?: SearchPicks | null;
  title: string; query: string; hits: PlaceHit[]; failed: boolean; pending: boolean; notice: string; here: boolean;
  fixed: { end: 'from' | 'to'; name: string } | null;
  inputRef: Ref<ComponentRef<typeof TextInput>>;
  onQuery(text: string): void; onPick(hit: PlaceHit): void; onHere(): void; onMap(): void; onRetry(): void;
}
// 웹 PlaceSearch(+ 한쪽이 정해졌으면 PlaceEndsCard)
export function PlaceSearch({ title, query, hits, failed, pending, notice, here, fixed, picks = null, inputRef, onQuery, onPick, onHere, onMap, onRetry }: SearchProps) {
  const theme = useTheme();
  const body = { fontFamily: theme.font.body };
  const [focused, setFocused] = useState(false);
  const wanted = query.trim();
  const listed = hits.length > 0 || here;
  const mapRow = wanted ? null : <PlaceMapRow onPick={onMap} last={hits.length === 0} />;
  const field = <PlaceSearchField value={query} label={fixed ? (fixed.end === 'from' ? t('place.toPlace') : t('place.fromPlace')) : PLACE_SEARCH_LABEL} onChange={onQuery} inputRef={inputRef} bare={fixed !== null} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />;
  const combo = fixed === null && picks ? <SearchCombo open={focused && !query} picks={picks} onPast={onPick}>{field}</SearchCombo> : field;
  const fixedRow = fixed ? (
    <View style={styles.endRow}>
      <View style={[styles.endDot, { backgroundColor: fixed.end === 'from' ? theme.color.syung : theme.color.syungInk, borderColor: theme.color.syungInk }]} />
      <View>
        <Text style={[styles.endSmall, body, { color: theme.color.secondary }]}>{fixed.end === 'from' ? t('place.from') : t('place.to')}</Text>
        <Text style={[styles.endName, body, { color: theme.color.syungInk }]} numberOfLines={1}>{endLabel(fixed.name)}<KoName ko={endWords(fixed.name).ko} size={styles.endName.fontSize} /></Text>
      </View>
    </View>
  ) : null;
  return (
    <View style={styles.ps}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.color.ink, fontFamily: theme.font.round }]}>{title}</Text>
      {fixed ? (
        <View style={[styles.route, { borderColor: theme.color.syung, backgroundColor: theme.color.syungSoft }]}>
          {fixed.end === 'from' ? <>{fixedRow}<View style={styles.dashClip}><View style={[styles.dash, { borderColor: theme.color.syungDeep }]} /></View>{field}</> : <>{field}<View style={styles.dashClip}><View style={[styles.dash, { borderColor: theme.color.syungDeep }]} /></View>{fixedRow}</>}
        </View>
      ) : combo}
      {notice ? <Text accessibilityRole="alert" style={[styles.note, body, { color: theme.color.ink }]}>{notice}</Text> : null}
      {listed ? (
        <View accessibilityLabel={t('search.results')}>
          {here ? <PlaceHereRow onPick={onHere} /> : null}
          {mapRow}
          {hits.map((hit, index) => <PlaceRow key={`${hit.name}|${hit.lat}|${hit.lng}|${hit.event?.i ?? ''}`} hit={hit} query={wanted} onPick={onPick} last={index === hits.length - 1} />)}
        </View>
      ) : null}
      {pending ? <Text accessibilityRole="text" style={[styles.note, body, { color: theme.color.secondary }]}>{t('search.searching')}</Text> : null}
      {listed && failed ? (
        <View style={styles.failed}>
          <Text style={[styles.note, body, { color: theme.color.secondary, flex: 1 }]}>{t('search.placeFailed')}</Text>
          <Pressable accessibilityRole="button" onPress={onRetry} style={[styles.retry, { backgroundColor: theme.color.control }]}><Text style={[styles.retryText, body, { color: theme.color.ink }]}>{t('search.retry')}</Text></Pressable>
        </View>
      ) : null}
      {!listed && !pending ? <>{mapRow}<PlaceEmpty query={wanted.length >= MIN_ASK ? wanted : ''} failed={failed} onRetry={onRetry} /></> : null}
    </View>
  );
}

// 고른 뒤 작은 시트: 역이든 장소든 같은 모양. 역은 주소 없이 노선 칩과 「곧 오는 열차」
// only: 그 단추 하나만(한쪽이 정해진 길찾기 검색에서 지도를 길게 누름 — 웹 place_search PlacePickedSheet only 와 같다 · 단추는 flex 1 이라 혼자면 한 줄을 다 채운다)
export function PlacePickedSheet({ hit, notice, only = null, onEnd, onArrivals }: { hit: PlaceHit; notice: string; only?: 'from' | 'to' | null; onEnd(which: 'from' | 'to'): void; onArrivals(): void }) {
  const theme = useTheme();
  const body = { fontFamily: theme.font.body };
  const round = { fontFamily: theme.font.round };
  const { main, ko } = wordsOf(hit);
  return (
    <View style={styles.picked}>
      <Text accessibilityRole="header" style={[styles.pickedName, round, { color: theme.color.ink }]}>{main}<KoName ko={ko} size={styles.pickedName.fontSize} /></Text>
      {hit.lines ? <Chips hit={hit} /> : hit.address ? <Text style={[styles.pickedAddress, body, { color: theme.color.secondary }]}>{addressLabel(hit.address)}</Text> : null}
      {notice ? <Text accessibilityRole="alert" style={[styles.note, body, { color: theme.color.ink }]}>{notice}</Text> : null}
      {hit.lines && hit.stationId !== undefined ? (
        <Pressable accessibilityRole="button" onPress={onArrivals} style={[styles.arrivals, { backgroundColor: theme.color.control }]}><Text style={[styles.arrivalsText, round, { color: theme.color.ink }]}>{t('station.coming')}</Text></Pressable>
      ) : null}
      <View style={styles.ends}>
        {/* 웹 .ps-ends button: 출발 --shadow-edge · 도착 --shadow-edge-brand(또렷한 아래 띠) · 누르면 2px 내려가며 그림자를 없앤다 */}
        {only !== 'to' ? (
          <Pressable accessibilityRole="button" onPress={() => onEnd('from')}
            style={({ pressed }) => [styles.endButton, { backgroundColor: theme.color.control, boxShadow: theme.shadow.edge }, pressed && styles.endPressed]}><Text {...ONE_LINE} style={[styles.endText, round, { color: theme.color.ink }]}>{t('station.departHere')}</Text></Pressable>
        ) : null}
        {only !== 'from' ? (
          <Pressable accessibilityRole="button" onPress={() => onEnd('to')}
            style={({ pressed }) => [styles.endButton, { backgroundColor: theme.color.syung, boxShadow: theme.shadow.edgeBrand }, pressed && styles.endPressed]}><Text {...ONE_LINE} style={[styles.endText, round, { color: theme.color.syungInk }]}>{t('station.arriveHere')}</Text></Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  step: { position: 'absolute', zIndex: 3, top: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  stepClose: { right: 6 },
  stepBack: { left: 6 },
  ps: { gap: tokens.space[3] },
  combo: { zIndex: 3 },
  picks: { position: 'absolute', left: 0, right: 0, borderWidth: 1, borderRadius: tokens.radius[12] },
  picksBody: { paddingVertical: tokens.space[1] },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 10, height: PICK_ROW, paddingHorizontal: 14 },
  pickIcon: { marginHorizontal: -3 },
  pickName: { flexShrink: 1, fontSize: tokens.text[16] },
  // 줄 높이 28 · 글자 22 라 글자 위에 빈칸 3 — 그만큼 당겨 ‹ 아래~제목 글자를 ‹ 위 10 과 맞춘다(2026-12-04 사용자). 웹 .ps-title 은 -4 — 앱 글꼴은 글자 위 빈칸이 4 라 -4 면 글자가 스크롤 칸 위 끝에 닿아 3 으로 둔다(잰 값 10.9)
  title: { marginTop: -3, marginHorizontal: 2, fontSize: tokens.text[22], lineHeight: 28 },
  field: { zIndex: 1, flexDirection: 'row', alignItems: 'center', gap: tokens.space[2], minHeight: 56, paddingLeft: 14, paddingRight: 6, borderWidth: 2, borderColor: 'transparent', borderRadius: tokens.radius[16] },
  input: { flex: 1, minWidth: 0, height: 44, padding: 0, fontSize: tokens.text[16], fontWeight: tokens.weight.bold },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  route: { borderWidth: 2, borderRadius: tokens.radius[16], overflow: 'hidden' },
  dashClip: { height: 2, overflow: 'hidden', marginHorizontal: 14 },   // iOS 는 한 변만 점선을 못 그려 네 변 점선의 윗줄만 보이게 자른다
  dash: { height: 6, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 1 },
  endRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[3], minHeight: 56, paddingHorizontal: 14 },
  endDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  endSmall: { fontSize: tokens.text[12], fontWeight: tokens.weight.bold },
  endName: { fontSize: tokens.text[16], fontWeight: tokens.weight.bold },
  note: { paddingHorizontal: tokens.space[1], paddingVertical: tokens.space[2], fontSize: tokens.text[14], fontWeight: tokens.weight.semibold },
  failed: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[2] },
  retry: { height: 44, paddingHorizontal: tokens.space[3], justifyContent: 'center', borderRadius: tokens.radius.pill },
  retryText: { fontSize: tokens.text[13], fontWeight: tokens.weight.bold },
  row: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[3], minHeight: 64, paddingVertical: tokens.space[2], paddingHorizontal: tokens.space[1], borderBottomWidth: 1 },
  tile: { width: 40, height: 40, borderRadius: tokens.radius[12], alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0, gap: 3 },
  name: { fontSize: tokens.text[16], fontWeight: tokens.weight.bold },
  koName: { fontSize: tokens.text[16] * 0.8, fontWeight: tokens.weight.regular },
  sub: { fontSize: tokens.text[13] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space[1] },
  chip: { paddingVertical: 2, paddingHorizontal: tokens.space[2], borderRadius: tokens.radius.pill },
  chipText: { fontSize: tokens.text[11], fontWeight: tokens.weight.bold },
  empty: { zIndex: 0, alignItems: 'center', gap: tokens.space[2], paddingVertical: tokens.space[6], paddingHorizontal: tokens.space[4] },
  logo: { width: 47, height: 47, borderRadius: tokens.radius[15] },
  emptyTitle: { fontSize: tokens.text[18] },
  emptySub: { fontSize: tokens.text[13] },
  picked: { gap: 6, paddingTop: 2, paddingHorizontal: 2, paddingBottom: tokens.space[1] },   // 웹 .ps-picked padding 2px 2px 4px
  pickedName: { fontSize: tokens.text[26], lineHeight: 32 },
  pickedAddress: { fontSize: tokens.text[14] },
  arrivals: { height: 44, marginTop: tokens.space[2], alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.pill },
  arrivalsText: { fontSize: tokens.text[15] },
  ends: { flexDirection: 'row', gap: tokens.space[2], marginTop: tokens.space[3] },
  endButton: { flex: 1, height: 50, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.pill },
  busy: { opacity: 0.55 },
  endPressed: { transform: [{ translateY: 2 }], boxShadow: 'none' },
  endText: { fontSize: tokens.text[17] },
});
