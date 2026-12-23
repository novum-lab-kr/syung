// 출근길(출발 전) 알림(Android) — JS(src/account/commuteAlert.ts)가 부르는 창구. 권한 · FCM 토큰은 StopAlarmModule 것을 같이 쓴다.
// 누른 승차권: 앱을 연 intent(닫혀 있다 켜짐) · 새 intent(떠 있음 · 뒤에 있음)에서 읽어 들고 있다가 JS 가 takeOpened 로 한 번 가져간다.
package com.novumlab.syung.stopalarm

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CommuteAlertModule : Module() {
  private var opened: Long? = null

  override fun definition() = ModuleDefinition {
    Name("CommuteAlert")
    Events("opened")

    OnNewIntent { intent ->
      if (read(intent)) sendEvent("opened")
    }

    AsyncFunction("takeOpened") {
      appContext.currentActivity?.intent?.let(::read)
      opened.also { opened = null }
    }

    AsyncFunction("accept") {
      appContext.reactContext?.applicationContext?.let(CommuteAlertNotifier::accept)
      Unit
    }

    AsyncFunction("signedOut") {
      opened = null
      appContext.reactContext?.applicationContext?.let(CommuteAlertNotifier::signedOut)
      Unit
    }

    Function("setChannelName") { name: String ->
      appContext.reactContext?.applicationContext?.let { CommuteAlertNotifier.setChannelName(it, name) }
      Unit
    }
  }

  // 읽은 번호는 intent 에서 지운다 — 화면이 다시 만들어질 때 같은 알림을 또 연 것으로 보지 않게
  private fun read(intent: Intent): Boolean {
    val ticketId = intent.getLongExtra(CommuteAlertNotifier.EXTRA_TICKET, 0L)
    if (ticketId <= 0L) return false
    intent.removeExtra(CommuteAlertNotifier.EXTRA_TICKET)
    // 최근 앱 목록에서 다시 연 것은 누른 것이 아니다(시스템이 처음 intent 를 다시 준다)
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return false
    opened = ticketId
    return true
  }
}
