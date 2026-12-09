// 설정의 언어 고르기(2026-12-09 추가 요청 · 계획서 Progress 13:30) — 고른 값을 기기에 적고 앱을 다시 띄운다.
// 다시 띄우는 까닭: 앱 글 상당수가 모듈 맨 위에서 t() 로 정해지고(웹 모듈 상수도 처음 읽을 때 정해짐) 지도 주소 ?lang 도 처음 열 때 붙는다.
import { reloadAppAsync } from 'expo';
import * as SecureStore from 'expo-secure-store';
import { LANG_CHOICE_KEY, type Lang } from './lang';
import { LANG_CHOICE } from './t';

// choice: 고른 언어 · null 은 자동(폰 언어 — 저장값을 지워 처음과 똑같이)
export async function chooseLang(choice: Lang | null): Promise<void> {
  if (choice === LANG_CHOICE) return;
  try {
    if (choice) await SecureStore.setItemAsync(LANG_CHOICE_KEY, choice);
    else await SecureStore.deleteItemAsync(LANG_CHOICE_KEY);
  } catch { return; }   // 못 적었으면 다시 띄워도 그대로라 띄우지 않는다
  await reloadAppAsync('language changed');
}
