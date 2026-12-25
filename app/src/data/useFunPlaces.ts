// 지도 「즐길 곳」 층의 앱 몫: 켜지면 목록(번역 · 출처)을 받고, 핀을 누르면 창에 그릴 것을 만든다. 핀은 웹 지도가 따로 받아 그린다.
// 켜짐 · 꺼짐은 지도가 알려 준 값(다리 prefs.funPlaces)만 따른다 — 기기에 기억하지 않는다(웹과 같음).
import { useCallback, useRef, useState } from 'react';
import { learnPlaces } from '../../../web/lib/place-name.mts';
import { SERVER_ORIGIN } from '../config';
import { LANG, LANG_HEADERS, t } from '../i18n/t';
import type { FunPlaceInfo } from '../map/bridge';
import { funPlaceRouteName, funPlaceView, readFunPlaceDetail, readFunPlaces, type FunPlace, type FunPlaceDetail, type FunPlaceList } from './funPlaceRead';

const REFRESH_MS = 6 * 60 * 60 * 1000;   // 서버가 나루에서 새로 받는 간격(웹 층과 같게)
const EMPTY: FunPlaceList = { places: [], attribution: [] };

async function getJson(path: string): Promise<unknown> {
  const response = await fetch(`${SERVER_ORIGIN}${path}`, { cache: 'no-store', headers: LANG_HEADERS });
  return response.ok ? response.json() : null;
}

// 출처: 서버는 한국어 이름으로 준다 — 아는 이름만 화면 언어로, 나머지는 그대로(웹 sourceName)
const sourceNames = (names: string[]): string[] => names.map((name) => (name === '한국관광공사 TourAPI' ? t('funPlaces.tourApi') : name));

interface Opened { place: FunPlace; others: FunPlace[]; detail: FunPlaceDetail | null | 'failed' }

export function useFunPlaces() {
  const [list, setList] = useState(EMPTY);
  const [failed, setFailed] = useState(false);   // 다 받았는데 보일 곳이 없다(못 받음 · 서버가 아직 빈 목록)
  const [opened, setOpened] = useState<Opened | null>(null);
  const listNow = useRef(EMPTY);
  const fetchedAt = useRef(0);
  const loading = useRef(false);
  const wasOn = useRef(false);

  const load = useCallback(() => {
    if (loading.current || (listNow.current.places.length && Date.now() - fetchedAt.current <= REFRESH_MS)) return;
    loading.current = true;
    setFailed(false);
    getJson('/api/fun-places').then(readFunPlaces).catch(() => null).then((next) => {
      loading.current = false;
      if (next?.places.length) { learnPlaces('sights', next.places); listNow.current = { ...next, attribution: sourceNames(next.attribution) }; fetchedAt.current = Date.now(); setList(listNow.current); }
      setFailed(!listNow.current.places.length);   // 새로 받기에 실패해도 있던 목록은 그대로 쓴다
    });
  }, []);

  // 지도가 알린 켜짐이 바뀐 순간만: 켜지면 받고, 꺼지면 창을 닫는다. 막 켜졌으면 true
  const follow = useCallback((on: boolean): boolean => {
    if (on === wasOn.current) return false;
    wasOn.current = on;
    if (on) load(); else setOpened(null);
    return on;
  }, [load]);

  const open = useCallback((place: FunPlace, others: FunPlace[]) => {
    const next: Opened = { place, others, detail: null };
    setOpened(next);
    // 받는 사이 창을 닫았거나 다른 곳을 열었으면 버린다
    getJson(`/api/fun-places/detail?id=${encodeURIComponent(place.id)}`).then(readFunPlaceDetail).catch(() => null)
      .then((detail) => setOpened((current) => (current === next ? { ...next, detail: detail ? { ...detail, attribution: sourceNames(detail.attribution) } : 'failed' } : current)));
  }, []);

  // 지도 핀을 누름: 번역은 앱 목록에서 id 로 찾고, 목록이 아직이면 지도가 준 값(한국어) 그대로
  const tap = useCallback((place: FunPlaceInfo, others: FunPlaceInfo[]) => {
    const known = (info: FunPlaceInfo): FunPlace => listNow.current.places.find((item) => item.id === info.id) ?? info;
    open(known(place), others.map(known));
  }, [open]);

  const openOther = (id: string) => {
    const next = opened?.others.find((other) => other.id === id);
    if (opened && next) open(next, [opened.place, ...opened.others.filter((other) => other !== next)]);
  };

  const shown = opened ? {
    id: opened.place.id,
    view: funPlaceView(opened.place, opened.detail, list.attribution, LANG),
    others: opened.others.map((other) => ({ id: other.id, kind: other.kind, name: funPlaceView(other, null, [], LANG).name })),
    routeName: funPlaceRouteName(opened.place, LANG), lat: opened.place.lat, lng: opened.place.lng,
  } : null;
  return { places: list.places, failed, shown, load, follow, tap, open, openOther, close: useCallback(() => setOpened(null), []) };
}
