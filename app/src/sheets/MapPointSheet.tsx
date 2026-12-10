// 지도 빈 자리를 길게 누른 뒤 작은 시트(계획서 20261210 지도 길게 눌러 출발 · 도착): 누른 자리에 새싹이를 찍고 주소를 받아
// 「여기서 출발 · 여기로 도착」을 묻는다 — 길찾기 검색의 「고른 장소」 시트(PlacePickedSheet)와 같은 모양.
// 시트는 바로 「주소 찾는 중…」으로 뜨고 주소가 오면 이름을 바꾼다(계획서 D4). 못 받으면(주소 없는 자리 · 서버 실패 · 기다림 넘음) 「지도에서 고른 곳」 — 길찾기는 좌표로 그대로.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PlaceHit } from '../../../web/lib/place-search.mts';
import { Sheet } from '../components/Sheet';
import { fetchAddressSoon } from '../data/reverse';
import { t } from '../i18n/t';
import type { EndKind, JourneyEnd } from './JourneySheet';
import { PlacePickedSheet } from './PlaceSearchParts';

export interface MapPoint { lat: number; lng: number }
interface Props {
  at: MapPoint;
  onClose(): void;
  onMarker(at: MapPoint | null): void;
  onPick(end: EndKind, place: JourneyEnd & { name: string }): void;
}

export function MapPointSheet({ at, onClose, onMarker, onPick }: Props) {
  const { lat, lng } = at;
  const [address, setAddress] = useState<{ name: string } | null>(null);
  // 주소 답(최대 3초 · 못 받으면 null): 시트는 바로 「주소 찾는 중…」으로 뜨고, 단추를 먼저 누르면 이 답을 기다렸다 넣는다(계획서 D4)
  const ask = useMemo(() => fetchAddressSoon(lat, lng), [lat, lng]);
  const pending = useRef(false);
  // 닫힘 표시: 주소를 기다리던 중 시트가 닫히면 뒤늦게 길찾기를 열지 않는다
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => { closed.current = true; };
  }, []);

  useEffect(() => {
    let stale = false;
    void ask.then((found) => { if (!stale) setAddress({ name: found ?? t('mapPick.place') }); });
    return () => { stale = true; };
  }, [ask]);

  // 새싹이: 시트가 있는 동안만(길찾기로 넘어가면 길찾기 시트가 제 새싹이를 맡는다)
  useEffect(() => {
    onMarker({ lat, lng });
    return () => onMarker(null);
  }, [lat, lng, onMarker]);

  async function pick(end: EndKind) {
    if (pending.current) return;   // 기다리는 동안 다시 눌러도 한 번만
    pending.current = true;
    const name = address?.name ?? (await ask) ?? t('mapPick.place');
    if (closed.current) return;
    // kind 'address'(길찾기 끝에도 같이): 주소는 집일 수 있어 위치 공유 「…에서 출발」 이름에 싣지 않는다(sharedFromName 은 'place' 만)
    onPick(end, { lat, lng, name, kind: 'address' });
  }

  const hit: PlaceHit = { name: address?.name ?? t('mapPick.finding'), lat, lng, kind: 'address' };
  return (
    <Sheet onClose={onClose}>
      <PlacePickedSheet hit={hit} notice="" onEnd={(end) => void pick(end)} onArrivals={() => undefined} />
    </Sheet>
  );
}
