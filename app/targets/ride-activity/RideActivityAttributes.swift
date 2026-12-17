// 앱(modules/live-activity)과 위젯이 같이 쓰는 Live Activity 모양 — 두 곳의 이름 · 칸이 같아야 시스템이 이어 준다.
// 고치면 modules/live-activity/ios/RideActivityAttributes.swift 도 똑같이 고친다.
// ContentState 는 서버 APNs 푸시의 content-state JSON 과 같은 키다(syung-be server/services/ride_activity.py _content —
// 모든 키가 늘 오고 없으면 null). 앱도 같은 JSON 을 만들어 넘긴다(src/map/liveActivity.ts).
import ActivityKit
import Foundation

struct RideActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    // 지금 단계 한 줄(타고 가기 카드 제목 · 서버도 웹과 같은 셈으로 만든다)
    var title: String
    // 단계: walk · wait · ride · done(도착)
    var step: String
    // 지금 구간 차례(길찾기 plan.legs 의 번호)
    var leg: Int
    // 지금 구간 노선(걷기면 null)
    var line: String?
    // 이번 역 · 다음 역(타는 중 열차를 찾았을 때만 · 기다리기는 now 만)
    var now: String?
    var next: String?
    // 도착 예정 시각(유닉스 초) — 타는 중이면 지금 구간의 내릴 역, 그 밖은 목적지
    var arrivalAt: Double
    // arrivalAt 옆에 그대로 보일 이름(타는 중이면 내릴 역 「교대역」) · nil 이면 목적지 이름. 옛 서버 · 옛 상태엔 없어도 된다
    var arrivalName: String? = nil
    // 탄 열차를 3분 넘게 못 보면 false — 이번 역 · 다음 역은 마지막 값 그대로다
    var live: Bool
    // 마지막으로 보낸 내리기 전 알림의 열쇠 "<구간>:<내릴 역 번호>" · 그 글(없으면 null — 앱이 처음 보는 열쇠면 알람을 울린다 · src/map/stopAlarm.ts).
    // 옛 서버 · 앱이 만든 상태엔 없어도 된다(옵셔널 — 키가 없으면 nil)
    var alarm: String? = nil
    var alarmTitle: String? = nil
    var alarmBody: String? = nil
  }

  // 목적지 이름(펼친 아일랜드 · 잠금 화면 아래 줄)
  var destination: String
  // 카드에 박힌 낱말 언어(앱이 정한 LANG — 설정에서 고른 값 · 없으면 폰 언어). 옛 활동엔 없어 nil 이면 위젯이 폰 언어로 고른다
  var lang: String? = nil
}
