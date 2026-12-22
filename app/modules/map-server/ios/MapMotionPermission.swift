// 앱 안 지도의 동작 센서(devicemotion) 요청에 앱이 답한다 — 개발자 타고 가기 기록(web/user/dev_ride_log.mts)이 「이 길로 출발」 때 켠다.
// react-native-webview 14.0.1 은 카메라 · 마이크 요청에만 답해서, 두면 WebKit 이 「'127.0.0.1'이(가) '동작 및 방향'에 접근하려고 합니다」 창을 띄운다.
// 앱이 직접 싣고 내주는 지도 출처만 허용하고, 다른 출처는 WebKit 기본(묻기)대로 둔다.
import ObjectiveC
import WebKit

enum MapMotionPermission {
  // 지도 서버를 띄울 때 받은 포트. 메인 스레드 밖(모듈 큐)에서 적고 WebKit 이 메인에서 읽지만, 지도 페이지가 열리기 전에 적힌다
  static var mapPort: Int?

  private typealias Decide = @convention(block) (Int) -> Void
  private typealias Answer = @convention(block) (AnyObject, WKWebView, WKSecurityOrigin, WKFrameInfo, Decide) -> Void

  // 웹뷰의 WKUIDelegate(RNCWebViewImpl)에 빠진 답을 더한다. 라이브러리가 나중에 스스로 답하면 그쪽이 그대로 쓰인다(class_addMethod 는 덮지 않는다)
  static func install() {
    guard let webViewClass = NSClassFromString("RNCWebViewImpl") else { return }
    let selector = NSSelectorFromString("webView:requestDeviceOrientationAndMotionPermissionForOrigin:initiatedByFrame:decisionHandler:")
    let answer: Answer = { _, _, origin, _, decide in
      let decision: WKPermissionDecision = isMap(origin) ? .grant : .prompt
      decide(decision.rawValue)
    }
    class_addMethod(webViewClass, selector, imp_implementationWithBlock(answer), "v@:@@@@?")
  }

  private static func isMap(_ origin: WKSecurityOrigin) -> Bool {
    origin.protocol == "http" && origin.host == "127.0.0.1" && origin.port == mapPort
  }
}
