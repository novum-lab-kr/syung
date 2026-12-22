// 안드로이드 하루하루 걸음 수(Google Play 서비스 Recording API). 값은 화면(JS)에만 돌려주고 앱이 저장하거나 보내지 않는다.
// 허용한 뒤 구독해야 Play 서비스가 폰 안에 쌓기 시작한다(최대 10일) — 그 앞날은 기록이 없다. 구독은 이미 있으면 아무 일도 안 하고, 권한을 끄면 저절로 지워진다(공식 참조 LocalRecordingClient).
package com.novumlab.syung.stepcounter

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.fitness.FitnessLocal
import com.google.android.gms.fitness.LocalRecordingClient
import com.google.android.gms.fitness.data.LocalDataType
import com.google.android.gms.fitness.data.LocalField
import com.google.android.gms.fitness.request.LocalDataReadRequest
import com.google.android.gms.fitness.result.LocalDataReadResponse
import expo.modules.interfaces.permissions.PermissionsResponse
import expo.modules.interfaces.permissions.PermissionsResponseListener
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.TimeUnit

private const val PERMISSION = Manifest.permission.ACTIVITY_RECOGNITION

class StepCounterModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private val permissions
    get() = appContext.permissions ?: throw Exceptions.PermissionsModuleNotFound()

  override fun definition() = ModuleDefinition {
    Name("StepCounter")

    // 'unavailable'(Android 9 이하 · 걸음 센서 · Play 서비스 없음) · 'ask' · 'denied'(설정에서만 켤 수 있음) · 'granted'
    AsyncFunction("access") { promise: Promise ->
      settled(promise) { permissions.getPermissions(it, PERMISSION) }
    }

    AsyncFunction("request") { promise: Promise ->
      settled(promise) { permissions.askForPermissions(it, PERMISSION) }
    }

    // edges: 날마다의 0시와 마지막 끝(유닉스 ms · n+1개) → 하루 걸음 n개(기록 없음은 null)
    AsyncFunction("read") { edges: List<Double>, promise: Promise ->
      read(edges.map { it.toLong() }, promise)
    }
  }

  private fun settled(promise: Promise, look: (PermissionsResponseListener) -> Unit) {
    // Android 9 까지는 실행 중에 묻는 권한이 없어 누르기 전에도 읽게 된다 — 걸음 칸을 숨긴다(처리방침: 「걸음 수 보기」를 눌러 허용할 때만 읽음)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !canCount()) { promise.resolve("unavailable"); return }
    look(PermissionsResponseListener { answers -> promise.resolve(accessOf(answers[PERMISSION])) })
  }

  private fun accessOf(answer: PermissionsResponse?): String = when {
    answer == null -> "ask"
    answer.status.status == "granted" -> "granted"
    answer.canAskAgain -> "ask"
    else -> "denied"
  }

  private fun canCount(): Boolean =
    context.packageManager.hasSystemFeature(PackageManager.FEATURE_SENSOR_STEP_COUNTER) &&
      GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(
        context, LocalRecordingClient.LOCAL_RECORDING_CLIENT_STEPS_MIN_VERSION_CODE
      ) == ConnectionResult.SUCCESS

  // 권한은 JS 가 access() 로 먼저 본다 — 그사이 꺼졌으면 구독이 실패로 돌아온다
  @SuppressLint("MissingPermission")
  private fun read(edges: List<Long>, promise: Promise) {
    val client = FitnessLocal.getLocalRecordingClient(context)
    val request = LocalDataReadRequest.Builder()
      .aggregate(LocalDataType.TYPE_STEP_COUNT_DELTA)
      .bucketByTime(1, TimeUnit.HOURS)
      .setTimeRange(edges.first(), edges.last(), TimeUnit.MILLISECONDS)
      .build()
    client.subscribe(LocalDataType.TYPE_STEP_COUNT_DELTA)
      .onSuccessTask { client.readData(request) }
      .addOnSuccessListener { promise.resolve(daily(it, edges)) }
      .addOnFailureListener { promise.reject("ERR_STEPS", it.message, it) }
  }

  // 한 시간 묶음을 날마다 더한다. 첫 기록보다 앞날은 null, 그 뒤로 걸음이 없는 날은 0(오늘은 늘 숫자)
  private fun daily(response: LocalDataReadResponse, edges: List<Long>): List<Int?> {
    val sums = arrayOfNulls<Int>(edges.size - 1)
    for (bucket in response.buckets) {
      val start = bucket.getStartTime(TimeUnit.MILLISECONDS)
      val day = edges.indexOfLast { it <= start }
      if (day !in sums.indices) continue
      for (point in bucket.dataSets.flatMap { it.dataPoints }) {
        sums[day] = (sums[day] ?: 0) + point.getValue(LocalField.FIELD_STEPS).asInt()
      }
    }
    val first = sums.indexOfFirst { it != null }.let { if (it < 0) sums.lastIndex else it }
    return sums.mapIndexed { day, sum -> if (day < first) null else sum ?: 0 }
  }
}
