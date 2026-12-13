// 내리기 전 알림을 띄우는 곳(Android) — 모듈(StopAlarmModule · JS)과 FCM 받기(StopAlarmMessagingService · 앱이 꺼져 있어도)가 같이 쓴다.
//  보통(alarm false): 알림 채널 stop-alert — 기본 알림 소리 한 번.
//  알람(alarm true): 알림 채널 stop-alarm — 알람 소리 · 알람 음량(USAGE_ALARM — 무음 모드에서도) · 끌 때까지 되풀이(FLAG_INSISTENT) ·
//   잠금 화면이면 크게(fullScreenIntent — Android 14+ 는 사용자가 허락했을 때만 · 아니면 위에 뜨는 알림).
// 지금 울리는 것이라 정확 알람(AlarmManager) 권한은 쓰지 않는다. 알림을 누르면 앱이 열리고, 앱이 앞에 오면 JS 가 stop 을 부른다.
// 설정(켜짐 · 알람으로 · 채널 이름)은 JS 가 setPrefs 로 적어 둔다 — 앱이 꺼져 있어도 FCM 받기가 읽는다.
package com.novumlab.syung.stopalarm

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build

object StopAlarmRinger {
  private const val CHANNEL_ALERT = "stop-alert"
  private const val CHANNEL_ALARM = "stop-alarm"
  // 한 번에 하나 — 새 알림이 앞 것을 갈아 끼운다
  private const val NOTIFICATION_ID = 4201
  // 잠금 중 전체 화면 알림은 앱을 바로 열어 JS 가 stop 을 부른다 — 울린 뒤 이만큼은 끄지 않는다(실기기 T3 에서 확인)
  private const val STOP_GRACE_MS = 5_000L
  private const val PREFS = "syung.stop-alarm"
  const val KEY_ON = "on"
  const val KEY_ALARM = "alarm"
  const val KEY_ALERT_NAME = "alertName"
  const val KEY_ALARM_NAME = "alarmName"
  // 지금 서버에 맡긴 길(activityId) — 이 길의 알림만 울린다(끝났거나 바뀐 길의 늦은 FCM 은 버린다 · JS 가 setRide 로 적는다)
  const val KEY_RIDE = "ride"
  private const val KEY_RUNG = "rung"
  private const val KEY_RANG_AT = "rangAt"

  fun prefs(context: Context): SharedPreferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun manager(context: Context): NotificationManager? = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager

  fun notificationsAllowed(context: Context): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false
    return manager(context)?.areNotificationsEnabled() == true
  }

  // FCM 으로 온 알림 — 지금 맡긴 길이고 설정이 켜졌고 처음 보는 열쇠면 울린다(울렸을 때만 적는다 — 권한이 돌아오면 서버가 다시 보낸 것을 울린다)
  fun ringOnce(context: Context, activityId: String, alarmKey: String, title: String, body: String) {
    val prefs = prefs(context)
    val key = "$activityId|$alarmKey"
    if (prefs.getString(KEY_RIDE, null) != activityId) return
    if (!prefs.getBoolean(KEY_ON, true) || prefs.getString(KEY_RUNG, null) == key) return
    val alarm = prefs.getBoolean(KEY_ALARM, false)
    val channelName = prefs.getString(if (alarm) KEY_ALARM_NAME else KEY_ALERT_NAME, null) ?: title
    if (ring(context, title, body, alarm, channelName)) prefs.edit().putString(KEY_RUNG, key).apply()
  }

  fun ring(context: Context, title: String, body: String, alarm: Boolean, channelName: String): Boolean {
    val manager = manager(context) ?: return false
    if (!notificationsAllowed(context)) return false
    val sound = RingtoneManager.getDefaultUri(if (alarm) RingtoneManager.TYPE_ALARM else RingtoneManager.TYPE_NOTIFICATION)
    val audio = AudioAttributes.Builder()
      .setUsage(if (alarm) AudioAttributes.USAGE_ALARM else AudioAttributes.USAGE_NOTIFICATION)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    val channel = if (alarm) CHANNEL_ALARM else CHANNEL_ALERT
    // 누르면 앱을 연다(잠금 화면 크게 띄우기도 같은 화면)
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
    val open = launch?.let { PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE) }

    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      ensureChannel(manager, channel, channelName, sound, audio)
      Notification.Builder(context, channel)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(context)
        .setPriority(Notification.PRIORITY_MAX)
        .setSound(sound, audio)
    }
    builder
      .setSmallIcon(context.applicationInfo.icon)
      .setContentTitle(title)
      .setContentText(body)
      .setCategory(if (alarm) Notification.CATEGORY_ALARM else Notification.CATEGORY_REMINDER)
      // 역 이름이 든 글 — 보안 잠금 화면에서 내용을 숨기도록 한 사용자 설정을 따른다(PR #344 리뷰 권장)
      .setVisibility(Notification.VISIBILITY_PRIVATE)
      .setAutoCancel(true)
    open?.let { builder.setContentIntent(it) }
    if (alarm && open != null && canFullScreen(manager)) builder.setFullScreenIntent(open, true)
    val notification = builder.build()
    if (alarm) notification.flags = notification.flags or Notification.FLAG_INSISTENT
    prefs(context).edit().putLong(KEY_RANG_AT, System.currentTimeMillis()).apply()
    manager.notify(NOTIFICATION_ID, notification)
    return true
  }

  // 앱이 앞에 오면 끈다(눌러서 열었거나 돌아왔다) — 울린 직후의 앞 전환(전체 화면 알림이 연 것)은 끄지 않는다
  fun stop(context: Context) {
    if (System.currentTimeMillis() - prefs(context).getLong(KEY_RANG_AT, 0L) < STOP_GRACE_MS) return
    manager(context)?.cancel(NOTIFICATION_ID)
  }

  private fun canFullScreen(manager: NotificationManager): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE || manager.canUseFullScreenIntent()

  // 채널은 처음 한 번 만들면 소리 · 중요도를 앱이 못 바꾼다(사용자 몫) — 있으면 그대로 둔다
  private fun ensureChannel(manager: NotificationManager, id: String, name: String, sound: android.net.Uri?, audio: AudioAttributes) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || manager.getNotificationChannel(id) != null) return
    val channel = NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH).apply {
      setSound(sound, audio)
      enableVibration(true)
      lockscreenVisibility = Notification.VISIBILITY_PRIVATE
    }
    manager.createNotificationChannel(channel)
  }
}
