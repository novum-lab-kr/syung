// 카카오톡 공유(앱) — 웹 모듈 ui/ride_share_send 의 kakao 칸(KakaoShare)에 끼우는 앱 창구.
// 웹은 카카오 JavaScript SDK(sendDefault) · 앱은 카카오 네이티브 SDK(@react-native-kakao/share shareFeedTemplate)로 같은 카드(lib shareKakaoContent)를 보낸다.
// 네이티브 앱 키는 빌드 때 app.config.ts 가 extra.kakaoNativeAppKey 로 넣는다 — 없으면(키 없이 만든 빌드) kakaoShareLoader 가 null 이고 단추가 안 나온다.
// 네이티브 모듈은 키가 있을 때 처음 누를 · 창을 열 때 읽는다(getEnforcing 이라 모듈이 없는 빌드에서 미리 읽으면 앱이 죽는다).
import Constants from 'expo-constants';
import type { KakaoShare } from '../../../web/ui/ride_share_send.mts';
import { showToast } from '../account/toast';

const extraKey: unknown = Constants.expoConfig?.extra?.kakaoNativeAppKey;
const nativeKey = typeof extraKey === 'string' && extraKey ? extraKey : null;
const KAKAO_FAILED = '카카오톡을 열지 못했어요. 다른 앱으로 보내 주세요.';   // 웹 sendKakao 와 같은 글

let loading: Promise<KakaoShare> | null = null;
// 웹 모듈은 서버가 준 JavaScript 키를 넘기지만 앱은 쓰지 않는다(네이티브 SDK 는 빌드에 든 네이티브 앱 키로만 init)
function loadKakaoShare(): Promise<KakaoShare> {
  loading ??= (async (): Promise<KakaoShare> => {
    if (!nativeKey) throw Error('카카오 네이티브 앱 키 없음');
    const [core, share] = await Promise.all([import('@react-native-kakao/core'), import('@react-native-kakao/share')]);
    await core.initializeKakaoSDK(nativeKey);
    return {
      Share: {
        // 카카오톡이 없으면 웹 공유 화면(SDK 기본) · 열지 못하면 웹과 같은 안내(웹 모듈은 동기 호출이라 여기서 받는다)
        sendDefault: ({ content }) => {
          share.shareFeedTemplate({ template: { content } }).catch((error: unknown) => {
            console.warn('카카오톡 공유', error);
            showToast(KAKAO_FAILED);
          });
        },
      },
    };
  })().catch((error: unknown) => { loading = null; throw error; });
  return loading;
}

export const kakaoShareLoader = nativeKey ? loadKakaoShare : undefined;
