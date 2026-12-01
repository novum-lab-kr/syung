// 타고 가기 Live Activity(잠금 화면 · 다이내믹 아일랜드) 위젯 대상 — @bacons/apple-targets 가 prebuild 때 Xcode 대상으로 붙인다.
// 이 폴더의 Swift 가 그 대상의 원본이다(ios/ 는 prebuild 가 새로 만든다). 시작 · 갱신 · 끝은 앱 쪽 modules/live-activity 가 한다.
/** @type {import('@bacons/apple-targets/app.plugin').Config} */
module.exports = {
  type: 'widget',
  name: 'RideActivity',
  displayName: '슝 타고 가기',
  bundleIdentifier: '.ride',
  // ActivityKit 잠금 화면 표시는 16.1 부터 · 앱 모듈(map-server)과 같은 16.4 로 맞춘다
  deploymentTarget: '16.4',
  frameworks: ['SwiftUI', 'WidgetKit', 'ActivityKit'],
  images: {
    sprout: '../../assets/sprout-84.png',
  },
};
