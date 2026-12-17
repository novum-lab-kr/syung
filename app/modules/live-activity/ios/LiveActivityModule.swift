// 타고 가기 Live Activity 를 앱에서 시작 · 갱신 · 끝낸다(모양은 targets/ride-activity 위젯 대상).
// 한 번에 하나만 둔다 — 새로 시작하면 남아 있던 것은 끝낸다. 앱이 뒤에 있는 동안은 서버가 APNs 로 갱신한다(계획서 D1 B):
// 시작할 때 푸시 토큰을 받아 onPushToken 으로 JS 에 넘기면 JS 가 서버에 맡긴다(src/map/liveActivity.ts).
// 상태(ContentState)는 서버 content-state 와 같은 JSON 글로 주고받는다 — 디코딩이 APNs 와 같은 길을 탄다.
import ActivityKit
import ExpoModulesCore
import Foundation

public class LiveActivityModule: Module {
  // 마지막으로 시작한 활동 — 잠금 화면에서 치워져(dismissed) activities 에서 빠진 뒤에도 마지막 상태를 읽는다(status)
  private var last: Activity<RideActivityAttributes>?
  // 앱이 방금 고친 상태 — activity.update 가 끝나도 content 에는 조금 늦게 반영된다(잇달아 고치면 옛 상태를 읽어 앞에 고친 칸을 되돌렸다 · 2026-12-17 시뮬레이터)
  private var written: (id: String, before: RideActivityAttributes.ContentState, after: RideActivityAttributes.ContentState)?
  private let lock = NSLock()

  public func definition() -> ModuleDefinition {
    Name("LiveActivity")

    // 푸시 토큰이 처음 나오거나 바뀔 때 { activityId, token(hex) }
    // 서버 푸시로 상태가 바뀔 때(앱이 깨어 있을 때만 온다) { activityId, step, leg, alarm, alarmTitle, alarmBody } — 내리기 전 알람(src/map/stopAlarm.ts)
    Events("onPushToken", "onContent")

    // 사용자가 설정에서 Live Activity 를 껐거나 기기가 못 하면 false
    Function("isEnabled") { () -> Bool in
      return ActivityAuthorizationInfo().areActivitiesEnabled
    }

    // state: ContentState JSON 글. 돌려줌: 새 활동 id · 이번에 끝낸 옛 활동 id 들(서버 장부에서 지우게)
    AsyncFunction("start") { (destination: String, state: String, lang: String) async throws -> [String: Any] in
      guard ActivityAuthorizationInfo().areActivitiesEnabled else { return ["id": NSNull(), "ended": [String]()] }
      let ended = await self.endAll(nil, dismissAfter: 0)
      let content = ActivityContent(state: try Self.decode(state), staleDate: nil)
      let attributes = RideActivityAttributes(destination: destination, lang: lang)
      let activity: Activity<RideActivityAttributes>
      do {
        activity = try Activity.request(attributes: attributes, content: content, pushType: .token)
      } catch {
        // 푸시를 못 받는 서명(aps-environment 없음) 등 — 푸시 없이라도 띄운다(카운트다운 · 앱이 앞에 있을 때 갱신은 된다)
        activity = try Activity.request(attributes: attributes, content: content, pushType: nil)
      }
      self.last = activity
      Task { [weak self] in
        for await data in activity.pushTokenUpdates {
          let token = data.map { String(format: "%02x", $0) }.joined()
          self?.sendEvent("onPushToken", ["activityId": activity.id, "token": token])
        }
      }
      Task { [weak self] in
        for await content in activity.contentUpdates {
          self?.sendEvent("onContent", Self.alarmFields(content.state).merging(["activityId": activity.id]) { first, _ in first })
        }
      }
      return ["id": activity.id, "ended": ended]
    }

    // 지금 단계 글 · 도착 시각만 바꾼다(앱이 앞에 있을 때 · 나머지 칸은 서버가 보낸 값 그대로)
    // title 이 nil 이면 글은 그대로 · arrivalAt 이 nil 이면 시각 · 이름 둘 다 그대로(arrivalName 만 nil 이면 목적지 이름으로)
    AsyncFunction("update") { (title: String?, arrivalAt: Double?, arrivalName: String?) async in
      // 끝난 것(서버가 「슝 도착!」으로 끝냈을 수 있다)은 건드리지 않는다
      for activity in Activity<RideActivityAttributes>.activities where activity.activityState == .active {
        let before = self.current(activity)
        var state = before
        if let title { state.title = title }
        if let arrivalAt {
          state.arrivalAt = arrivalAt
          state.arrivalName = arrivalName
        }
        if state == before { continue }
        self.remember(activity, state)
        await activity.update(ActivityContent(state: state, staleDate: nil))
      }
    }

    // 활동 하나의 지금 상태(id 가 null 이면 남아 있는 아무 활동 — 한 번에 하나만 둔다). 없으면 null.
    // 돌려줌: state(active · ended · dismissed · stale · pending) · step(마지막 content-state — 서버가 도착으로 끝냈으면 done) · destination ·
    //  arrivalAt · arrivalName · leg · alarm · alarmTitle · alarmBody(마지막 content-state — 잠금 중 깨어날 때 내리기 전 알람을 보려고)
    Function("status") { (id: String?) -> [String: Any]? in
      let listed = Activity<RideActivityAttributes>.activities
      let found = id.map { wanted in listed.first { $0.id == wanted } ?? (self.last?.id == wanted ? self.last : nil) } ?? listed.first
      guard let activity = found else { return nil }
      let state = self.current(activity)
      let fields: [String: Any] = ["state": Self.stateName(activity.activityState), "destination": activity.attributes.destination,
                                   "arrivalAt": state.arrivalAt, "arrivalName": state.arrivalName ?? NSNull()]
      return fields.merging(Self.alarmFields(state)) { first, _ in first }
    }

    // state: 마지막 모양(도착 — null 이면 그대로) · dismissAfter: 잠금 화면에 남길 초(0 이면 바로 치움)
    // 돌려줌: 끝낸 활동 id 들
    AsyncFunction("end") { (state: String?, dismissAfter: Double) async throws -> [String] in
      let final = try state.map { try Self.decode($0) }
      return await self.endAll(final, dismissAfter: dismissAfter)
    }
  }

  // 지금 상태 — 방금 고친 것이 아직 content 에 안 보이면(고치기 전 그대로면) 고친 것을 쓴다. 바뀐 것이 보이면(반영됨 · 서버 푸시) content 를 믿는다
  private func current(_ activity: Activity<RideActivityAttributes>) -> RideActivityAttributes.ContentState {
    lock.lock()
    defer { lock.unlock() }
    let seen = activity.content.state
    guard let written, written.id == activity.id else { return seen }
    if seen == written.before { return written.after }
    self.written = nil
    return seen
  }

  // before 는 content 에 실제로 보이는 것 — 반영 전에 또 고쳐도 처음 보이던 상태와 견준다
  private func remember(_ activity: Activity<RideActivityAttributes>, _ after: RideActivityAttributes.ContentState) {
    lock.lock()
    defer { lock.unlock() }
    written = (activity.id, activity.content.state, after)
  }

  // 내리기 전 알람을 가를 칸(없으면 NSNull — JS 에는 null)
  private static func alarmFields(_ state: RideActivityAttributes.ContentState) -> [String: Any] {
    return [
      "step": state.step,
      "leg": state.leg,
      "alarm": state.alarm ?? NSNull(),
      "alarmTitle": state.alarmTitle ?? NSNull(),
      "alarmBody": state.alarmBody ?? NSNull(),
    ]
  }

  private static func stateName(_ state: ActivityState) -> String {
    switch state {
    case .active: return "active"
    case .ended: return "ended"
    case .dismissed: return "dismissed"
    case .stale: return "stale"
    case .pending: return "pending"
    @unknown default: return "unknown"
    }
  }

  private static func decode(_ text: String) throws -> RideActivityAttributes.ContentState {
    return try JSONDecoder().decode(RideActivityAttributes.ContentState.self, from: Data(text.utf8))
  }

  private func endAll(_ final: RideActivityAttributes.ContentState?, dismissAfter: Double) async -> [String] {
    var ended: [String] = []
    let policy: ActivityUIDismissalPolicy = dismissAfter > 0 ? .after(Date().addingTimeInterval(dismissAfter)) : .immediate
    for activity in Activity<RideActivityAttributes>.activities {
      ended.append(activity.id)
      let content = final.map { ActivityContent(state: $0, staleDate: nil) }
      await activity.end(content, dismissalPolicy: policy)
    }
    return ended
  }
}
