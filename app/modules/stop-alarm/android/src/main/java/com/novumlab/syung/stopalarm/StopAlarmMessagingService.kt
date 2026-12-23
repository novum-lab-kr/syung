// 서버가 FCM data 메시지로 보낸 내리기 전 알림을 받는다(앱이 꺼져 있어도 · JS 를 거치지 않는다).
// 계약(syung-be 2026-12-13 FCM 전환 · 계획서 plans/task/20261213-syung-app-슝-앱-내리기-전-알림을-알람처럼-울리게-설정.md):
//  data(모두 글자) type "stop-alarm" · activityId · alarm "<구간 차례>:<내릴 역 번호>" · title · body · sentAt(유닉스 초) — notification 칸 없음 · HIGH · ttl 120초.
// 지금 맡긴 길(앱이 setRide 로 적은 activityId)의 알림만 · 같은 열쇠(activityId|alarm)는 한 번만 울린다. 늦게 온 것(보낸 지 LATE_AFTER_S 넘음)은 울리지 않는다 — 이미 내렸을 수 있다.
// 새 토큰은 따로 적지 않는다 — 앱이 맡길 때마다 토큰을 새로 읽어 보낸다(src/map/androidRide.ts).
package com.novumlab.syung.stopalarm

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

// 서버 ttl 120초 + 기기 시계 어긋남 여유 60초
private const val LATE_AFTER_S = 180L

class StopAlarmMessagingService : FirebaseMessagingService() {
  override fun onMessageReceived(message: RemoteMessage) {
    val data = message.data
    // 출근길 알림도 이 서비스로 온다(FCM 받기는 앱에 하나)
    if (data["type"] == "commute") return CommuteAlertNotifier.show(applicationContext, data)
    if (data["type"] != "stop-alarm") return
    val activityId = data["activityId"] ?: return
    val alarm = data["alarm"] ?: return
    val title = data["title"] ?: return
    val sentAt = data["sentAt"]?.toLongOrNull()
    if (sentAt != null && System.currentTimeMillis() / 1000 - sentAt > LATE_AFTER_S) return
    StopAlarmRinger.ringOnce(applicationContext, activityId, alarm, title, data["body"] ?: "")
  }

  override fun onNewToken(token: String) {
    // 다음 맡기기(바로잡기 PUT)가 FirebaseMessaging.token 으로 새 토큰을 읽어 보낸다
  }
}
