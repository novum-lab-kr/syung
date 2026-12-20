// iOS 폰 앞뒤 기울기 — 2026-12-18 7단계 「폰 위아래로 감지해서 지도 y축(3D 기울기)도 바꿔 줘」.
// 방향(나침반)은 iOS 에서 expo-location 그대로 쓴다(사용자 「아이폰은 완전 굿굿」) — 여기는 기울기만.
// CoreMotion deviceMotion 의 중력(자이로 + 가속도로 걸러 걸을 때 흔들림이 적다)에서 셈한다. 자기장을 안 쓰는 기준틀이라 나침반 맞추기 창이 안 뜨고, 권한도 묻지 않는다.
// 기울기(pitch) = 0 바닥에 평평(화면이 하늘) · 90 똑바로 세움 · 90 넘음 나 쪽으로 젖힘 · 앞으로 숙인 것은 0(계획서 「계약 정본」 heading.pitch — 안드로이드 모듈과 같은 식)
import CoreMotion
import ExpoModulesCore
import Foundation
import UIKit

private let tiltEvent = "onTilt"
private let minGap: TimeInterval = 0.033   // JS 로 보내는 것은 초당 30번까지
private let minTilt = 0.5                  // 이만큼도 안 바뀌었으면 보내지 않는다(잔떨림)
private let quiet: TimeInterval = 1.0      // 안 바뀌어도 이만큼 지나면 한 번 보낸다

public class DeviceHeadingModule: Module {
  private let motion = CMMotionManager()
  private var sentAt: TimeInterval = 0
  private var sentPitch = Double.nan

  public func definition() -> ModuleDefinition {
    Name("DeviceHeading")
    Events(tiltEvent)

    // 방향은 iOS 에서 이 모듈이 주지 않는다(expo-location)
    Function("isAvailable") { false }
    // 기울기를 잴 수 있는지(시뮬레이터 · 센서 없는 기기는 false)
    Function("canTilt") { self.motion.isDeviceMotionAvailable }
    // 10단계 측정 상자: 화면 최대 주사율(Hz — 프로모션 화면이면 120). UIScreen 은 메인 스레드에서만 읽는다
    AsyncFunction("refreshRate") { () -> Int in
      UIScreen.main.maximumFramesPerSecond
    }.runOnQueue(.main)

    OnStartObserving(tiltEvent) { self.start() }
    OnStopObserving(tiltEvent) { self.stop() }
    OnDestroy { self.stop() }
  }

  private func start() {
    guard motion.isDeviceMotionAvailable, !motion.isDeviceMotionActive else { return }
    sentAt = 0
    sentPitch = .nan
    motion.deviceMotionUpdateInterval = 1.0 / 50.0
    motion.startDeviceMotionUpdates(using: .xArbitraryZVertical, to: OperationQueue.main) { [weak self] data, _ in
      guard let self, let gravity = data?.gravity else { return }
      self.offer(gravity)
    }
  }

  private func stop() {
    if motion.isDeviceMotionActive { motion.stopDeviceMotionUpdates() }
  }

  private func offer(_ gravity: CMAcceleration) {
    // 중력(아래쪽)을 뒤집은 것이 위쪽 = (-x, -y, -z). 평평 (0,0,1) → 0 · 세움 (0,1,0) → 90 · 화면이 아래 → 180
    let pitch = max(0, atan2(-gravity.y, -gravity.z) * 180 / .pi)
    let now = ProcessInfo.processInfo.systemUptime
    if now - sentAt < minGap { return }
    let still = !sentPitch.isNaN && abs(pitch - sentPitch) < minTilt
    if still && now - sentAt < quiet { return }
    sentAt = now
    sentPitch = pitch
    sendEvent(tiltEvent, ["pitch": pitch])
  }
}
