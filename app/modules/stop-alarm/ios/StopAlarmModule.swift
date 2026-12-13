// 내리기 전 알림을 알람으로 울린다 — iOS 26+ AlarmKit(무음 · 집중 모드에서도 끌 때까지 울리는 시스템 알람 화면).
// 언제 울릴지는 JS 가 정한다(src/map/stopAlarm.ts — 서버 content-state 의 alarm 열쇠가 새로 오면). 여기서는 바로 울리기만:
// 정해진 시각 알람(.fixed — 지금 + 1초)을 하나 건다. 카운트다운을 쓰지 않으니 위젯 쪽 AlarmAttributes 화면은 필요 없다.
// 배포 대상은 16.4 그대로 — iOS 26 미만이면 isSupported false 이고 나머지는 아무것도 안 한다(podspec weak_frameworks).
import ExpoModulesCore
import Foundation
#if canImport(AlarmKit)
import AlarmKit
import SwiftUI
#endif

public class StopAlarmModule: Module {
  // 이 앱이 건 알람(끌 때 — 앱이 앞에 오면 JS 가 stop 을 부른다)
  private var rung: [UUID] = []

  public func definition() -> ModuleDefinition {
    Name("StopAlarm")

    Function("isSupported") { () -> Bool in
      if #available(iOS 26.0, *) { return true }
      return false
    }

    // granted · denied · undetermined · unsupported(iOS 26 미만)
    Function("permission") { () -> String in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { return Self.permissionName(AlarmManager.shared.authorizationState) }
      #endif
      return "unsupported"
    }

    // 아직 안 물었으면 묻는다 → 허락됐나
    AsyncFunction("requestPermission") { () async -> Bool in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        let state = (try? await AlarmManager.shared.requestAuthorization()) ?? AlarmManager.shared.authorizationState
        return state == .authorized
      }
      #endif
      return false
    }

    // alarm false 면 아무것도 안 한다 — iOS 의 보통 알림은 서버 Live Activity 푸시 소리 알림(aps.alert)이 맡는다.
    // body · channel 은 Android 몫(AlarmKit 알람 화면은 제목 한 줄뿐)
    AsyncFunction("ring") { (title: String, body: String, alarm: Bool, channel: String) async throws -> Bool in
      _ = (body, channel)
      guard alarm else { return false }
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        guard AlarmManager.shared.authorizationState == .authorized else { return false }
        let id = UUID()
        _ = try await AlarmManager.shared.schedule(id: id, configuration: Self.configuration(title))
        self.rung.append(id)
        return true
      }
      #endif
      return false
    }

    // 이 앱이 건 알람을 모두 끈다(울리는 중이면 멈추고 · 아직이면 지운다)
    Function("stop") { () in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        for id in self.rung { try? AlarmManager.shared.cancel(id: id) }
      }
      #endif
      self.rung.removeAll()
    }
  }

  #if canImport(AlarmKit)
  @available(iOS 26.0, *)
  private struct StopMetadata: AlarmMetadata {}

  @available(iOS 26.0, *)
  private static func permissionName(_ state: AlarmManager.AuthorizationState) -> String {
    switch state {
    case .authorized: return "granted"
    case .denied: return "denied"
    case .notDetermined: return "undetermined"
    @unknown default: return "denied"
    }
  }

  @available(iOS 26.0, *)
  private static func configuration(_ title: String) -> AlarmManager.AlarmConfiguration<StopMetadata> {
    let text = LocalizedStringResource(String.LocalizationValue(title))
    let alert: AlarmPresentation.Alert
    if #available(iOS 26.1, *) {
      alert = AlarmPresentation.Alert(title: text)
    } else {
      // 26.0 은 끄기 단추를 직접 준다(26.1 부터는 시스템이 그린다)
      alert = AlarmPresentation.Alert(title: text, stopButton: AlarmButton(text: "OK", textColor: .black, systemImageName: "stop.circle"))
    }
    // 슝 노랑(#FFD400 — 앱 아이콘 바탕)
    let attributes = AlarmAttributes<StopMetadata>(presentation: AlarmPresentation(alert: alert), tintColor: Color(red: 1, green: 0.831, blue: 0))
    return .alarm(schedule: .fixed(Date().addingTimeInterval(1)), attributes: attributes)
  }
  #endif
}
