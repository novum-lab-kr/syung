// 내리기 전 알림(Android) — JS(src/map/stopAlarm.ts · androidRide.ts)가 부르는 창구. 띄우기는 StopAlarmRinger, FCM 받기는 StopAlarmMessagingService.
// 서버 → 앱 알림은 FCM(사용자 결정 2026-12-13). Firebase 프로젝트 파일(google-services.json)이 없는 빌드는 Firebase 가 없어 pushToken 이 null — 앱은 맡기지 않는다.
package com.novumlab.syung.stopalarm

import android.Manifest
import android.content.Context
import android.os.Build
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import expo.modules.interfaces.permissions.PermissionsStatus
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class StopAlarmModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("StopAlarm")

    // 알림 채널은 Android 어디서나 된다(iOS 는 26+ 만)
    Function("isSupported") { true }

    // granted · denied(13+ 에서 알림을 막았거나 아직 안 물음 — 13 미만은 알림을 꺼 둔 것)
    Function("permission") { if (context()?.let(StopAlarmRinger::notificationsAllowed) == true) "granted" else "denied" }

    // Android 13+ 는 알림 권한을 묻는다 → 허락됐나
    AsyncFunction("requestPermission") { promise: Promise ->
      val allowed = context()?.let(StopAlarmRinger::notificationsAllowed) == true
      val permissions = appContext.permissions
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || permissions == null || allowed) {
        promise.resolve(allowed)
        return@AsyncFunction
      }
      permissions.askForPermissions({ result ->
        promise.resolve(result[Manifest.permission.POST_NOTIFICATIONS]?.status == PermissionsStatus.GRANTED)
      }, Manifest.permission.POST_NOTIFICATIONS)
    }

    // channel: 채널 이름(설정 화면에 보인다 · 앱 언어 — 처음 만들 때만 쓰인다)
    AsyncFunction("ring") { title: String, body: String, alarm: Boolean, channel: String ->
      context()?.let { StopAlarmRinger.ring(it, title, body, alarm, channel) } == true
    }

    // 앱이 꺼져 있어도 FCM 받기가 읽을 설정(켜짐 · 알람으로 · 채널 이름 — 앱 언어)
    Function("setPrefs") { on: Boolean, alarm: Boolean, alertName: String, alarmName: String ->
      context()?.let {
        StopAlarmRinger.prefs(it).edit()
          .putBoolean(StopAlarmRinger.KEY_ON, on)
          .putBoolean(StopAlarmRinger.KEY_ALARM, alarm)
          .putString(StopAlarmRinger.KEY_ALERT_NAME, alertName)
          .putString(StopAlarmRinger.KEY_ALARM_NAME, alarmName)
          .apply()
      }
      Unit
    }

    // 지금 서버에 맡긴 길(activityId · 끝나면 null) — FCM 받기가 이 길의 알림만 울린다
    Function("setRide") { activityId: String? ->
      context()?.let {
        val edit = StopAlarmRinger.prefs(it).edit()
        if (activityId == null) edit.remove(StopAlarmRinger.KEY_RIDE) else edit.putString(StopAlarmRinger.KEY_RIDE, activityId)
        edit.apply()
      }
      Unit
    }

    // FCM 등록 토큰 — Firebase 가 없는 빌드(google-services.json 없음) · 받기 실패면 null
    AsyncFunction("pushToken") { promise: Promise ->
      val context = context()
      if (context == null || FirebaseApp.getApps(context).isEmpty()) {
        promise.resolve(null)
        return@AsyncFunction
      }
      FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
        promise.resolve(if (task.isSuccessful) task.result else null)
      }
    }

    Function("stop") {
      context()?.let(StopAlarmRinger::stop)
      Unit
    }
  }

  private fun context(): Context? = appContext.reactContext?.applicationContext
}
