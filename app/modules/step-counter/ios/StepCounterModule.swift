// 폰이 늘 세어 두는 걸음 기록(CoreMotion · 최근 7일)을 날짜별로 읽는다. 값은 화면(JS)에만 돌려주고 저장하거나 보내지 않는다.
// 권한(동작 및 피트니스)을 묻는 API 가 따로 없어 한 번 읽는 것으로 창을 띄운다.
import CoreMotion
import ExpoModulesCore
import Foundation

public class StepCounterModule: Module {
  private let pedometer = CMPedometer()

  public func definition() -> ModuleDefinition {
    Name("StepCounter")

    // 'unavailable'(시뮬레이터 · 걸음을 못 세는 기기) · 'ask' · 'denied' · 'granted'
    AsyncFunction("access") { () -> String in self.access() }

    AsyncFunction("request") { (promise: Promise) in
      guard self.access() == "ask" else { promise.resolve(self.access()); return }
      let now = Date()
      self.pedometer.queryPedometerData(from: now.addingTimeInterval(-60), to: now) { _, _ in
        promise.resolve(self.access())
      }
    }

    // edges: 날마다의 0시와 마지막 끝(유닉스 ms · n+1개) → 하루 걸음 n개. 하나라도 못 읽으면 실패로 알린다
    AsyncFunction("read") { (edges: [Double], promise: Promise) in
      self.read(edges.map { Date(timeIntervalSince1970: $0 / 1000) }, done: [], promise: promise)
    }
  }

  private func access() -> String {
    guard CMPedometer.isStepCountingAvailable() else { return "unavailable" }
    switch CMPedometer.authorizationStatus() {
    case .authorized: return "granted"
    case .notDetermined: return "ask"
    default: return "denied"
    }
  }

  // 하루씩 차례로 읽는다
  private func read(_ edges: [Date], done: [Int], promise: Promise) {
    guard done.count + 1 < edges.count else { promise.resolve(done); return }
    pedometer.queryPedometerData(from: edges[done.count], to: edges[done.count + 1]) { data, error in
      guard let data else {
        promise.reject("ERR_STEPS", error?.localizedDescription ?? "걸음 기록 없음")
        return
      }
      self.read(edges, done: done + [data.numberOfSteps.intValue], promise: promise)
    }
  }
}
