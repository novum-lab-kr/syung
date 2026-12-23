// 출근길(출발 전) 알림(iOS) — JS(src/account/commuteAlert.ts)가 부르는 창구와 알림을 받는 곳.
// 서버 푸시: aps.alert · sound · thread-id "commute" + type "commute" · ticketId(숫자). 토큰은 앱의 일반 기기 토큰(hex · Live Activity 토큰과 다르다) — 로그에 찍지 않는다.
// 누른 승차권은 여기 들고 있다가 JS 가 takeOpened 로 한 번 가져간다(앱이 닫혀 있다 눌러 켜졌을 때는 JS 가 아직 없다).
import ExpoModulesCore
import UIKit
import UserNotifications

private let commuteType = "commute"
// Apple 이 답을 안 주는 때(연결 없음)에 끝없이 기다리지 않는다
private let tokenWait: TimeInterval = 15

// 모두 메인 스레드에서만 만진다
final class CommuteAlertCenter: NSObject, UNUserNotificationCenterDelegate {
  static let shared = CommuteAlertCenter()
  private var opened: Int?
  private var waiting: [Int: (String?) -> Void] = [:]
  private var waitTurn = 0
  var onOpened: (() -> Void)?
  // 앞서 걸린 받는 곳이 있으면 우리 것이 아닌 알림은 그쪽으로 넘긴다
  private weak var previous: UNUserNotificationCenterDelegate?

  func start() {
    let center = UNUserNotificationCenter.current()
    if center.delegate !== self { previous = center.delegate }
    center.delegate = self
  }

  func takeOpened() -> Int? {
    defer { opened = nil }
    return opened
  }

  func token(_ done: @escaping (String?) -> Void) {
    waitTurn += 1
    let turn = waitTurn
    waiting[turn] = done
    UIApplication.shared.registerForRemoteNotifications()
    DispatchQueue.main.asyncAfter(deadline: .now() + tokenWait) { [weak self] in
      self?.waiting.removeValue(forKey: turn)?(nil)
    }
  }

  func answer(_ token: String?) {
    let all = waiting.values
    waiting = [:]
    all.forEach { $0(token) }
  }

  // 로그인이 끝남: 앞 계정의 알림(떠 있는 것 · 아직 안 연 누름)을 남기지 않는다
  func signedOut() {
    opened = nil
    let center = UNUserNotificationCenter.current()
    center.getDeliveredNotifications { shown in
      center.removeDeliveredNotifications(withIdentifiers: shown.filter(self.isCommute).map(\.request.identifier))
    }
  }

  private func isCommute(_ notification: UNNotification) -> Bool {
    notification.request.content.userInfo["type"] as? String == commuteType
  }

  // 앱이 앞에 있어도 배너로 보인다
  func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                              withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
    if isCommute(notification) {
      completionHandler([.banner, .list, .sound])
    } else if previous?.userNotificationCenter?(center, willPresent: notification, withCompletionHandler: completionHandler) == nil {
      completionHandler([])
    }
  }

  func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                              withCompletionHandler completionHandler: @escaping () -> Void) {
    if isCommute(response.notification) {
      let ticketId = (response.notification.request.content.userInfo["ticketId"] as? NSNumber)?.intValue
      if response.actionIdentifier == UNNotificationDefaultActionIdentifier, let ticketId {
        DispatchQueue.main.async {
          self.opened = ticketId
          self.onOpened?()
        }
      }
      completionHandler()
    } else if previous?.userNotificationCenter?(center, didReceive: response, withCompletionHandler: completionHandler) == nil {
      completionHandler()
    }
  }
}

public class CommuteAlertAppDelegate: ExpoAppDelegateSubscriber {
  // 닫힌 앱을 알림으로 켰을 때도 누름을 받으려면 켜지는 동안 걸어야 한다
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    CommuteAlertCenter.shared.start()
    return true
  }

  public func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
    let token = deviceToken.map { String(format: "%02x", $0) }.joined()
    DispatchQueue.main.async { CommuteAlertCenter.shared.answer(token) }
  }

  public func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
    DispatchQueue.main.async { CommuteAlertCenter.shared.answer(nil) }
  }
}

public class CommuteAlertModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CommuteAlert")
    Events("opened")

    OnStartObserving {
      DispatchQueue.main.async { CommuteAlertCenter.shared.onOpened = { [weak self] in self?.sendEvent("opened", [:]) } }
    }
    OnStopObserving {
      DispatchQueue.main.async { CommuteAlertCenter.shared.onOpened = nil }
    }

    // granted · denied · undetermined
    AsyncFunction("permission") { (promise: Promise) in
      UNUserNotificationCenter.current().getNotificationSettings { settings in
        switch settings.authorizationStatus {
        case .authorized, .provisional, .ephemeral: promise.resolve("granted")
        case .notDetermined: promise.resolve("undetermined")
        default: promise.resolve("denied")
        }
      }
    }

    AsyncFunction("requestPermission") { (promise: Promise) in
      UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { granted, _ in promise.resolve(granted) }
    }

    // 못 받으면 null
    AsyncFunction("pushToken") { (promise: Promise) in
      CommuteAlertCenter.shared.token { promise.resolve($0) }
    }.runOnQueue(.main)

    AsyncFunction("signedOut") {
      CommuteAlertCenter.shared.signedOut()
    }.runOnQueue(.main)

    // 서버에 로그아웃을 알리지 못했을 때만 부른다 — 다음 pushToken 이 다시 등록한다
    AsyncFunction("unregister") {
      UIApplication.shared.unregisterForRemoteNotifications()
    }.runOnQueue(.main)

    // 누른 알림의 승차권 번호(한 번 가져가면 비운다 · 없으면 null)
    AsyncFunction("takeOpened") { () -> Int? in
      CommuteAlertCenter.shared.takeOpened()
    }.runOnQueue(.main)
  }
}
