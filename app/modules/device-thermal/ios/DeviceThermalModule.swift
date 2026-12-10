// 폰 발열 단계(개발자 타고 가기 기록 — 2026-12-10 계획서 「배터리 잔량 · 절전 모드 · 발열 단계」).
// iOS ProcessInfo.thermalState 네 단계를 서버 이름(server/services/debug.py THERMAL)으로 그대로 옮긴다.
import ExpoModulesCore
import Foundation

public class DeviceThermalModule: Module {
  public func definition() -> ModuleDefinition {
    Name("DeviceThermal")

    // 지금 발열 단계 — 모르는 값(앞으로 OS 가 더할 단계)은 nil
    Function("thermalState") { () -> String? in
      switch ProcessInfo.processInfo.thermalState {
      case .nominal: return "nominal"
      case .fair: return "fair"
      case .serious: return "serious"
      case .critical: return "critical"
      @unknown default: return nil
      }
    }
  }
}
