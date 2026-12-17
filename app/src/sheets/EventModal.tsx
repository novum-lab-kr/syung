// 행사 자세히 보기 창: 웹 components/event_modal.tsx + syung.css .event-modal. 화면 가운데 카드(RN Modal).
// 그림은 정사각 틀 안에 contain(잘리지 않게) + 같은 그림을 흐리게 깐 바탕, 없거나 못 받으면 새싹 얼굴. 그림을 누르면 크게 보기. 글자는 모두 텍스트로만.
import { liveText } from '../i18n/names';
import { ONE_LINE, t } from '../i18n/t';
import { useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CloseIcon, ExternalIcon, RouteIcon, ZoomIcon } from '../components/Icons';
import { EventKindMark } from '../components/EventKindMark';
import { eventKind, eventKindColor } from './eventKinds';
import type { EventModalView } from '../data/events';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';

// 앱 안 브라우저로 열고 못 열면 시스템 브라우저로(MapWebView 와 같은 길)
export function openLink(url: string): void {
  WebBrowser.openBrowserAsync(url).catch(() => { Linking.openURL(url).catch(() => undefined); });
}

const FACE = require('../../assets/sprout-84.png') as number;

export interface EventModalProps { view: EventModalView; onRoute(): void; onClose(): void }

export function EventModal({ view, onRoute, onClose }: EventModalProps) {
  const theme = useTheme();
  const body = { fontFamily: theme.font.body };
  const [broken, setBroken] = useState(false);
  const [zoom, setZoom] = useState(false);
  const picture = view.image && !broken ? view.image : '';
  const facts: { label: string; value: string }[] = [
    { label: t('events.venue'), value: view.venue }, { label: t('events.date'), value: view.date }, { label: t('events.fee'), value: view.fee },
  ].filter((fact) => fact.value);
  return (
    <Modal transparent animationType="fade" onRequestClose={zoom ? () => setZoom(false) : onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel={t('common.close')} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.card, { backgroundColor: theme.color.paper }]}>
          <ScrollView bounces={false} contentContainerStyle={styles.content}>
            <View style={[styles.frame, { backgroundColor: theme.color.selected }]}>
              {picture ? (
                <>
                  <Image source={{ uri: picture }} blurRadius={24} resizeMode="cover" style={[StyleSheet.absoluteFill, styles.blur]} accessible={false} />
                  <Pressable accessibilityRole="imagebutton" accessibilityLabel={t('events.zoomNamed', { name: view.name })} style={StyleSheet.absoluteFill} onPress={() => setZoom(true)}>
                    <Image source={{ uri: picture }} resizeMode="contain" onError={() => setBroken(true)} style={StyleSheet.absoluteFill} />
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={t('events.zoom')} onPress={() => setZoom(true)} style={[styles.zoomButton, { backgroundColor: theme.color.paper, boxShadow: '0 1px 4px rgba(0,0,0,.18)' }]}>
                    <ZoomIcon size={18} color={theme.color.ink} />
                  </Pressable>
                </>
              ) : (
                <Image source={FACE} resizeMode="contain" style={styles.face} accessibilityLabel={t('events.face')} />
              )}
            </View>
            <Text accessibilityRole="header" style={[styles.name, { color: theme.color.ink, fontFamily: theme.font.round }]}>{view.name}</Text>
            {view.kind ? (
              <View style={[styles.chip, { backgroundColor: eventKindColor(view.kind) }]}>
                <EventKindMark kind={eventKind(view.kind)} size={14} />
                <Text style={[styles.chipText, body]}>{liveText(view.kind)}</Text>
              </View>
            ) : null}
            {facts.map((fact) => (
              <View key={fact.label} style={styles.fact}>
                <Text style={[styles.factLabel, body, { color: theme.color.muted }]}>{fact.label}</Text>
                <Text style={[styles.factValue, body, { color: theme.color.ink }]}>{fact.value}</Text>
              </View>
            ))}
            <View style={styles.buttons}>
              <Pressable accessibilityRole="button" onPress={onRoute} style={[styles.button, { backgroundColor: theme.color.syung }]}>
                <RouteIcon size={18} color={theme.color.syungInk} />
                <Text {...ONE_LINE} style={[styles.buttonText, { color: theme.color.syungInk, fontFamily: theme.font.round }]}>{t('events.directions')}</Text>
              </Pressable>
              {view.link ? (
                <Pressable accessibilityRole="link" onPress={() => openLink(view.link)} style={[styles.button, { backgroundColor: theme.color.control }]}>
                  <ExternalIcon size={18} color={theme.color.ink} />
                  <Text {...ONE_LINE} style={[styles.buttonText, { color: theme.color.ink, fontFamily: theme.font.round }]}>{t('events.homepage')}</Text>
                </Pressable>
              ) : null}
            </View>
          </ScrollView>
          <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={onClose} hitSlop={8} style={styles.x}><View style={styles.xShadow}><CloseIcon size={24} color="#000000" /></View><CloseIcon size={24} color="#ffffff" /></Pressable>
        </View>
      </View>
      {zoom && picture ? (
        <Modal transparent animationType="fade" onRequestClose={() => setZoom(false)} statusBarTranslucent>
          <Pressable accessibilityLabel={t('common.close')} style={styles.zoom} onPress={() => setZoom(false)}>
            <Image source={{ uri: picture }} resizeMode="contain" style={StyleSheet.absoluteFill} accessibilityLabel={view.name} />
            <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={() => setZoom(false)} hitSlop={8} style={styles.zoomX}><View style={styles.xShadow}><CloseIcon size={24} color="#000000" /></View><CloseIcon size={24} color="#ffffff" /></Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: tokens.space[6], backgroundColor: 'rgba(20,20,20,.5)' },
  card: { width: '100%', maxWidth: 360, maxHeight: '90%', overflow: 'hidden', borderRadius: tokens.radius[27], boxShadow: '0 18px 50px rgba(23,30,24,.22)' },
  content: { padding: tokens.space[5], paddingTop: tokens.space[3], gap: tokens.space[2] },
  frame: { width: '100%', aspectRatio: 1, borderRadius: tokens.radius[16], overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  blur: { opacity: 0.55 },
  face: { width: '45%', height: '45%' },
  name: { marginTop: tokens.space[1], fontSize: tokens.text[21], lineHeight: 27 },
  chip: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 3, paddingHorizontal: 10, borderRadius: tokens.radius.pill },
  chipText: { color: '#ffffff', fontSize: tokens.text['12.5'], fontWeight: tokens.weight.bold },
  fact: { flexDirection: 'row', gap: tokens.space[3] },
  factLabel: { width: 36, fontSize: tokens.text[13], lineHeight: 19 },
  factValue: { flex: 1, fontSize: tokens.text[14], lineHeight: 19 },
  buttons: { flexDirection: 'row', gap: tokens.space[2], marginTop: tokens.space[3] },
  button: { flex: 1, minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderRadius: tokens.radius.pill },
  buttonText: { flexShrink: 1, fontSize: tokens.text[15], fontWeight: tokens.weight.bold },
  x: { position: 'absolute', top: 6, right: 6, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  xShadow: { position: 'absolute', top: 7, left: 6, opacity: 0.35 },   // 웹 drop-shadow(0 1px 2px) 대신 — RN 은 아이콘 그림자가 없어 까만 사본을 1px 아래에
  zoomButton: { position: 'absolute', right: 8, bottom: 8, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', opacity: 0.92 },
  zoom: { flex: 1, backgroundColor: '#000000' },
  zoomX: { position: 'absolute', top: 54, right: 12, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});
