// 앱 진입점 — 웹 모듈 글 언어를 먼저 정한 뒤(i18n/webLang · 계약 「앱이 웹 모듈 언어 정하기」) expo-router 를 띄운다.
// 라우트 파일은 expo-router 가 처음 쓸 때 읽어 차례를 장담할 수 없다 — 웹 모듈 맨 위 상수가 한국어로 굳지 않게 여기서 먼저 부른다(Expo 문서 「진입 파일 바꾸기」 꼴).
import './src/i18n/webLang';
import 'expo-router/entry';
