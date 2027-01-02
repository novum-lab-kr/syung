// 메뉴 「평가하기」: 그 기기의 스토어 평가 화면을 연다. 앱 안 별점 팝업은 횟수 제한으로 안 뜰 수 있어 단추에 쓰지 않는다.
// 주소 형식 — iOS: Apple 「Requesting App Store reviews」(리뷰 쓰기 화면) · Android: Google 「Linking to Google Play」(앱 상세, 별점은 그 화면에서).
import { Linking, Platform } from 'react-native';
import { showToast } from '../../account/toast';
import { t } from '../../i18n/t';

const IOS_REVIEW_URL = 'https://apps.apple.com/app/id6854938444?action=write-review';   // 앱 번호 = eas.json ascAppId
const ANDROID_STORE_URL = 'https://play.google.com/store/apps/details?id=com.novumlab.syung';   // 패키지 = app.json android.package

export async function openStoreReview(): Promise<void> {
  try {
    await Linking.openURL(Platform.OS === 'ios' ? IOS_REVIEW_URL : ANDROID_STORE_URL);
  } catch {
    showToast(t('menu.rateFailed'), true);
  }
}
