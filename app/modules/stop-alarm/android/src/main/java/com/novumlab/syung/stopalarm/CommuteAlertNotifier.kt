// 출근길(출발 전) 알림을 띄우는 곳(Android) — FCM 받기(StopAlarmMessagingService · 앱이 꺼져 있어도)가 부른다. 내리기 전 알림(StopAlarmRinger)과 채널 · 번호를 나눈다.
// 계약(data · 모두 글자): type "commute" · ticketId · title · body · departAt · sentAt(유닉스 초).
// 같은 승차권(tag)의 알림은 하나만 — 같은 출발(departAt)이 다시 오면 소리 없이 글만 바꾼다. 출발 시각이 지났으면 버린다.
// 누르면 앱을 열며 승차권 번호를 싣고(EXTRA_TICKET), CommuteAlertModule 이 읽어 JS 에 준다.
package com.novumlab.syung.stopalarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build

object CommuteAlertNotifier {
  const val EXTRA_TICKET = "syung.commute.ticketId"
  private const val CHANNEL = "commute-alert"
  private const val NOTIFICATION_ID = 4202
  private const val PREFS = "syung.commute-alert"
  private const val KEY_CHANNEL_NAME = "channelName"
  private const val KEY_ACCEPT = "accept"

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  // 채널 이름(설정 화면에 보인다 · 앱 언어) — 앱이 꺼져 있어도 받기가 읽게 JS 가 적어 둔다
  fun setChannelName(context: Context, name: String) = prefs(context).edit().putString(KEY_CHANNEL_NAME, name).apply()

  // 이 기기가 지금 로그인으로 등록됐다 — 오는 알림을 띄운다
  fun accept(context: Context) = prefs(context).edit().putBoolean(KEY_ACCEPT, true).apply()

  // 로그인이 끝남: 떠 있는 알림을 지우고 다시 등록할 때까지 오는 것을 버린다(연결 없이 로그아웃하면 서버 등록이 남아 계속 온다)
  fun signedOut(context: Context) {
    prefs(context).edit().putBoolean(KEY_ACCEPT, false).apply()
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    manager.activeNotifications.filter { it.id == NOTIFICATION_ID }.forEach { manager.cancel(it.tag, it.id) }
  }

  fun show(context: Context, data: Map<String, String>) {
    val ticketId = data["ticketId"]?.toLongOrNull() ?: return
    val departAt = data["departAt"]?.toLongOrNull() ?: return
    val title = data["title"] ?: return
    val body = data["body"] ?: ""
    if (System.currentTimeMillis() / 1000 >= departAt) return
    if (!StopAlarmRinger.notificationsAllowed(context)) return
    if (!prefs(context).getBoolean(KEY_ACCEPT, false)) return
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    val prefs = prefs(context)
    val seenKey = "depart.$ticketId"
    val again = prefs.getLong(seenKey, 0L) == departAt
    // 이미 치운 알림을 다시 올리지 않는다
    if (again && manager.activeNotifications.none { it.id == NOTIFICATION_ID && it.tag == ticketId.toString() }) return

    val sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
    val audio = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_NOTIFICATION)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      if (manager.getNotificationChannel(CHANNEL) == null) {
        manager.createNotificationChannel(NotificationChannel(CHANNEL, prefs.getString(KEY_CHANNEL_NAME, null) ?: title, NotificationManager.IMPORTANCE_HIGH).apply {
          setSound(sound, audio)
          enableVibration(true)
          lockscreenVisibility = Notification.VISIBILITY_PRIVATE
        })
      }
      Notification.Builder(context, CHANNEL)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(context).setPriority(Notification.PRIORITY_HIGH).setSound(sound, audio)
    }
    // 승차권마다 다른 요청이 되게 action 에 번호를 넣는다(extra 만 다르면 같은 PendingIntent 로 본다)
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
      ?.setAction("$EXTRA_TICKET.$ticketId")?.putExtra(EXTRA_TICKET, ticketId)
    launch?.let { builder.setContentIntent(PendingIntent.getActivity(context, NOTIFICATION_ID, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)) }
    val notification = builder
      .setSmallIcon(context.applicationInfo.icon)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(Notification.BigTextStyle().bigText(body))
      .setCategory(Notification.CATEGORY_REMINDER)
      // 역 이름이 든 글 — 보안 잠금 화면에서 내용을 숨기도록 한 사용자 설정을 따른다
      .setVisibility(Notification.VISIBILITY_PRIVATE)
      .setAutoCancel(true)
      .setOnlyAlertOnce(again)
      .build()
    manager.notify(ticketId.toString(), NOTIFICATION_ID, notification)
    prefs.edit().putLong(seenKey, departAt).apply()
  }
}
