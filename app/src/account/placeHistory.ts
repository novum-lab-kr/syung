// 지난 장소: 「어디로 갈까요?」 검색에서 고른 장소를 이 기기에만 다섯 곳까지 남긴다(서버로 보내지 않는다). 무엇을 남기고 누구에게 보이는지는 웹과 같은 web/lib/place-history.mts.
// 주인 맞추기는 쓸 때마다 지금 세션으로 한다 — 앱을 켤 때 로그인이 이미 끝나 있으면 whenSignedOut 이 불리지 않는다.
import * as SecureStore from 'expo-secure-store';
import { createPlaceHistory, type PlaceHistory } from '../../../web/lib/place-history.mts';
import type { PlaceHit } from '../../../web/lib/place-search.mts';
import { sessionNow, whenSignedOut } from './session';

const KEY = 'syung.placeHistory';   // 보안 저장소 키에는 영문 · 숫자 · . - _ 만 쓴다

let history: PlaceHistory | null = null;
let member: number | null | undefined;   // 공용 모듈에 마지막으로 알린 회원(undefined: 아직)
function opened(): PlaceHistory {
  // 지우기도 덮어쓰기로 한다 — 비동기 지우기(deleteItemAsync)는 바로 이어 남긴 것까지 지울 수 있다
  history ??= createPlaceHistory({
    getItem: () => SecureStore.getItem(KEY),
    setItem: (_key, value) => SecureStore.setItem(KEY, value),
    removeItem: () => SecureStore.setItem(KEY, 'null'),
  });
  const session = sessionNow();
  if (session.status === 'in' || session.status === 'out') {
    const now = session.status === 'in' ? session.me.id : null;
    if (member !== now) { member = now; history.setMember(now); }
  }
  return history;
}

export const pastPlaces = (): readonly PlaceHit[] => opened().list();
export const keepPlace = (hit: PlaceHit) => opened().add(hit);

whenSignedOut(() => opened().clear());   // 로그아웃 · 탈퇴 · 로그인 만료
