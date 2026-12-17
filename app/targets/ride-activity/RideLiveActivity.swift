// 타고 가기 Live Activity 모양(계획서 D2 A · D3 — 2026-12-01 「이번 역 · 다음 역」):
// - 잠금 화면: 새싹 · 지금 단계 한 줄 · (타는 중) 「이번 역 ○ · 다음 역 ○」 · 「HH:mm 도착」 · 남은 분
// - 아일랜드 접힘: 새싹 · (타는 중) 다음 역 / 아니면 남은 시간 · 가장 작은 모양: 남은 시간 · 펼침: 잠금 화면과 같은 내용
// 단계 · 이번 역 · 다음 역은 서버 APNs 푸시가 바꾼다(D1 B). 남은 시간은 시스템 시계가 줄인다(Text(timerInterval:)).
import ActivityKit
import SwiftUI
import WidgetKit

private let brand = Color(red: 1.0, green: 0.831, blue: 0.0)   // 슝 노랑 #FFD400(앱 아이콘 바탕)

// 카드 글 언어 — 앱이 활동을 띄울 때 attributes.lang 으로 넘긴 값(설정에서 고른 언어 포함)이 먼저.
// 없으면(옛 활동) 앱과 같은 규칙(app/src/i18n/lang.ts pickLang · 계획서 계약 「언어 코드」): 기기 선호 언어 중 처음 맞는 것 · 없으면 영어.
// 역 이름 · 단계 글은 서버가 맡기기 본문 lang 으로 바꿔 보낸다 — 여기는 카드에 박힌 세 낱말만
private enum Words {
  private static let known: Set<String> = ["ko", "en", "ja", "zh-Hans", "zh-Hant"]
  static func resolve(_ chosen: String?) -> String {
    if let chosen, known.contains(chosen) { return chosen }
    return deviceLang
  }
  private static let deviceLang: String = {
    for tag in Locale.preferredLanguages {
      let parts = tag.lowercased().split(whereSeparator: { $0 == "-" || $0 == "_" }).map(String.init)
      guard let code = parts.first else { continue }
      if code == "ko" || code == "en" || code == "ja" { return code }
      if code != "zh" { continue }
      if parts.contains("hant") { return "zh-Hant" }
      if parts.contains("hans") { return "zh-Hans" }
      return parts.contains(where: { ["tw", "hk", "mo"].contains($0) }) ? "zh-Hant" : "zh-Hans"
    }
    return "en"
  }()
  private static func pick(_ lang: String, _ ko: String, _ en: String, _ ja: String, _ hans: String, _ hant: String) -> String {
    switch lang {
    case "ko": return ko
    case "ja": return ja
    case "zh-Hans": return hans
    case "zh-Hant": return hant
    default: return en
    }
  }
  static func thisStop(_ name: String, _ lang: String) -> String { pick(lang, "이번 역 \(name)", "Now \(name)", "この駅 \(name)", "本站 \(name)", "本站 \(name)") }
  static func nextStop(_ name: String, _ lang: String) -> String { pick(lang, "다음 역 \(name)", "Next \(name)", "次の駅 \(name)", "下一站 \(name)", "下一站 \(name)") }
  static func arrive(_ clock: String, _ lang: String) -> String { pick(lang, "\(clock) 도착", "Arrive \(clock)", "\(clock) 到着", "\(clock) 到达", "\(clock) 到達") }
}

// 도착까지 남은 시간(시계가 줄인다 · 도착 시각이 지나면 0 에 멈춘다)
private func remaining(_ arrival: Date) -> ClosedRange<Date> {
  let now = Date()
  return now...max(now, arrival)
}

private extension RideActivityAttributes.ContentState {
  var arrival: Date { Date(timeIntervalSince1970: arrivalAt) }
  // 타는 중이고 이번 역을 안다
  var riding: Bool { step == "ride" && now != nil }
}

// 「이번 역 역삼 · 다음 역 강남」 — 탄 열차를 놓쳤으면(live false) 마지막 값을 흐리게
private struct StationLine: View {
  var state: RideActivityAttributes.ContentState
  var lang: String
  var body: some View {
    HStack(spacing: 6) {
      if let now = state.now { Text(Words.thisStop(now, lang)) }
      if let next = state.next {
        Text("·")
        Text(Words.nextStop(next, lang))
      }
    }
    .lineLimit(1)
    .minimumScaleFactor(0.8)
    .opacity(state.live ? 1 : 0.5)
  }
}

private struct Sprout: View {
  var size: CGFloat
  var body: some View {
    Image("sprout").resizable().scaledToFit().frame(width: size, height: size)
  }
}

// 「13:01 도착」 — 앱 경로 막대와 같은 24시간 꼴. 경로 시각이 서울 시각이라 서울 기준으로 적는다
// (.dateTime.hour(.twoDigits(amPM: .omitted)) 는 12시간 꼴이라 13:01 이 01:01 로 나왔다)
private let arrivalFormat: DateFormatter = {
  let formatter = DateFormatter()
  formatter.locale = Locale(identifier: "en_US_POSIX")
  formatter.timeZone = TimeZone(identifier: "Asia/Seoul")
  formatter.dateFormat = "HH:mm"
  return formatter
}()

private struct ArrivalLine: View {
  var arrival: Date
  var lang: String
  var body: some View {
    Text(Words.arrive(arrivalFormat.string(from: arrival), lang))
  }
}

private struct Countdown: View {
  var arrival: Date
  var body: some View {
    // 한 줄로 — 좁은 칸에서 「39:41」 이 두 줄로 꺾였다
    Text(timerInterval: remaining(arrival), countsDown: true, showsHours: false)
      .monospacedDigit()
      .lineLimit(1)
      .minimumScaleFactor(0.6)
  }
}

private struct LockScreenView: View {
  let context: ActivityViewContext<RideActivityAttributes>
  var body: some View {
    HStack(spacing: 12) {
      Sprout(size: 44)
      VStack(alignment: .leading, spacing: 4) {
        Text(context.state.title)
          .font(.headline)
          .lineLimit(2)
        if context.state.riding {
          StationLine(state: context.state, lang: Words.resolve(context.attributes.lang)).font(.subheadline.weight(.semibold))
        }
        HStack(spacing: 6) {
          ArrivalLine(arrival: context.state.arrival, lang: Words.resolve(context.attributes.lang))
          Text("·")
          Text(context.state.arrivalName ?? context.attributes.destination).lineLimit(1)
        }
        .font(.subheadline)
        .foregroundStyle(.secondary)
      }
      Spacer(minLength: 8)
      Countdown(arrival: context.state.arrival)
        .font(.title2.weight(.semibold))
        .multilineTextAlignment(.trailing)
        .frame(width: 84, alignment: .trailing)
    }
    .padding(16)
  }
}

struct RideLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: RideActivityAttributes.self) { context in
      LockScreenView(context: context)
        .activitySystemActionForegroundColor(.primary)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Sprout(size: 36).padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          // 오른쪽 둥근 모서리에 글자 끝이 잘리지 않게 안쪽으로 띄운다
          Countdown(arrival: context.state.arrival)
            .font(.title3.weight(.semibold))
            .foregroundStyle(brand)
            .multilineTextAlignment(.trailing)
            .frame(width: 72, alignment: .trailing)
            .padding(.trailing, 10)
        }
        DynamicIslandExpandedRegion(.center) {
          VStack(spacing: 2) {
            Text(context.state.title)
              .font(.headline)
              .lineLimit(2)
            if context.state.riding {
              StationLine(state: context.state, lang: Words.resolve(context.attributes.lang)).font(.subheadline)
            }
          }
        }
        DynamicIslandExpandedRegion(.bottom) {
          HStack(spacing: 6) {
            ArrivalLine(arrival: context.state.arrival, lang: Words.resolve(context.attributes.lang))
            Text("·")
            Text(context.state.arrivalName ?? context.attributes.destination).lineLimit(1)
          }
          .font(.subheadline)
          .foregroundStyle(.secondary)
        }
      } compactLeading: {
        Sprout(size: 22)
      } compactTrailing: {
        if context.state.riding, let next = context.state.next {
          Text(next)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .foregroundStyle(brand)
            .opacity(context.state.live ? 1 : 0.5)
            .frame(maxWidth: 64)
        } else {
          Countdown(arrival: context.state.arrival)
            .foregroundStyle(brand)
            .frame(maxWidth: 52)
        }
      } minimal: {
        Countdown(arrival: context.state.arrival)
          .font(.caption2)
          .foregroundStyle(brand)
      }
      .widgetURL(URL(string: "syung://"))
    }
  }
}
