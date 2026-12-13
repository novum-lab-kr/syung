// 내리기 전 알림(Android) — Android 에는 Live Activity 푸시가 없어 앱이 서버에 물어(src/map/androidRide.ts) 새 알림이면 여기서 띄운다.
//  보통(alarm false): 알림 채널 stop-alert — 기본 알림 소리 한 번.
//  알람(alarm true): 알림 채널 stop-alarm — 알람 소리 · 알람 음량(USAGE_ALARM — 무음 모드에서도) · 끌 때까지 되풀이(FLAG_INSISTENT) ·
//   잠금 화면이면 크게(fullScreenIntent — Android 14+ 는 사용자가 허락했을 때만 · 아니면 위에 뜨는 알림).
// 지금 울리는 것이라 정확 알람(AlarmManager) 권한은 쓰지 않는다. 알림을 누르면 앱이 열리고, 앱이 앞에 오면 JS 가 stop 을 부른다.
package com.novumlab.syung.stopalarm

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import expo.modules.interfaces.permissions.PermissionsStatus
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val CHANNEL_ALERT = "stop-alert"
private const val CHANNEL_ALARM = "stop-alarm"
// 한 번에 하나 — 새 알림이 앞 것을 갈아 끼운다
private const val NOTIFICATION_ID = 4201

class StopAlarmModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("StopAlarm")

    // 알림 채널은 Android 어디서나 된다(iOS 는 26+ 만)
    Function("isSupported") { true }

    // granted · denied(13+ 에서 알림을 막았거나 아직 안 물음 — 13 미만은 알림을 꺼 둔 것)
    Function("permission") { if (notificationsAllowed()) "granted" else "denied" }

    // Android 13+ 는 알림 권한을 묻는다 → 허락됐나
    AsyncFunction("requestPermission") { promise: Promise ->
      val permissions = appContext.permissions
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || permissions == null || notificationsAllowed()) {
        promise.resolve(notificationsAllowed())
        return@AsyncFunction
      }
      permissions.askForPermissions({ result ->
        promise.resolve(result[Manifest.permission.POST_NOTIFICATIONS]?.status == PermissionsStatus.GRANTED)
      }, Manifest.permission.POST_NOTIFICATIONS)
    }

    // channel: 채널 이름(설정 화면에 보인다 · 앱 언어 — 처음 만들 때만 쓰인다)
    AsyncFunction("ring") { title: String, body: String, alarm: Boolean, channel: String -> ring(title, body, alarm, channel) }

    Function("stop") {
      manager()?.cancel(NOTIFICATION_ID)
      Unit
    }
  }

  private fun context(): Context? = appContext.reactContext?.applicationContext

  private fun manager(): NotificationManager? = context()?.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager

  private fun notificationsAllowed(): Boolean {
    val context = context() ?: return false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false
    return manager()?.areNotificationsEnabled() == true
  }

  private fun ring(title: String, body: String, alarm: Boolean, channelName: String): Boolean {
    val context = context() ?: return false
    val manager = manager() ?: return false
    if (!notificationsAllowed()) return false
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
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setAutoCancel(true)
    open?.let { builder.setContentIntent(it) }
    if (alarm && open != null && canFullScreen(manager)) builder.setFullScreenIntent(open, true)
    val notification = builder.build()
    if (alarm) notification.flags = notification.flags or Notification.FLAG_INSISTENT
    manager.notify(NOTIFICATION_ID, notification)
    return true
  }

  private fun canFullScreen(manager: NotificationManager): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE || manager.canUseFullScreenIntent()

  // 채널은 처음 한 번 만들면 소리 · 중요도를 앱이 못 바꾼다(사용자 몫) — 있으면 그대로 둔다
  private fun ensureChannel(manager: NotificationManager, id: String, name: String, sound: android.net.Uri?, audio: AudioAttributes) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || manager.getNotificationChannel(id) != null) return
    val channel = NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH).apply {
      setSound(sound, audio)
      enableVibration(true)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    manager.createNotificationChannel(channel)
  }
}
