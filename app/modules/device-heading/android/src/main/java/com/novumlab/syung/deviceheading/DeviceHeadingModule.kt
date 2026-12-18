// 안드로이드 폰 방향(나침반) — 2026-12-18 6단계 「안드로이드는 좀 더 안 부드러워 · 제대로 못 잡는 느낌」.
// expo-location 은 가속도 + 자기장 날값을 SENSOR_DELAY_NORMAL(약 200ms)로 셈해 초당 5번뿐이고, 걸을 때 흔들림이 기울기로 들어가 방향이 틀어진다.
// 여기서는 회전 벡터(가속도 · 자기장 · 자이로를 OS 가 합친 값)를 SENSOR_DELAY_GAME(약 20ms)로 읽는다. 없으면 자기장 회전 벡터, 그것도 없으면 JS 가 expo-location 으로 돌아간다.
// 방향 = 폰 위쪽이 향한 곳(자북 · 도). 세워 들수록 폰 뒤쪽을 섞는다(웹 lib/heading readOrientation 과 같은 식 — 세웠을 때 튀지 않게). 앱은 세로 고정이라 화면 회전은 보지 않는다.
package com.novumlab.syung.deviceheading

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.SystemClock
import androidx.core.os.bundleOf
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.hypot
import kotlin.math.max

private const val EVENT = "onHeading"
private const val MIN_GAP_MS = 33L      // JS 로 보내는 것은 초당 30번까지(센서는 더 자주 온다 · 다리 부하)
private const val MIN_TURN_DEG = 0.5    // 이만큼도 안 돌았으면 보내지 않는다(서 있을 때 잔떨림)
private const val QUIET_MS = 1000L      // 안 돌아도 이만큼 지나면 한 번 보낸다(정확도 추정이 바뀐 것 · 앱의 「방향 모름」 시계가 알게)

class DeviceHeadingModule : Module(), SensorEventListener {
  private var manager: SensorManager? = null
  private var sensor: Sensor? = null
  private var sentAt = 0L
  private var sentHeading = Double.NaN
  private var sentLevel = -1
  private val matrix = FloatArray(9)

  override fun definition() = ModuleDefinition {
    Name("DeviceHeading")
    Events(EVENT)

    // 쓸 센서가 있는지(없으면 JS 가 expo-location 을 쓴다)
    Function("isAvailable") { pick() != null }

    OnStartObserving(EVENT) { start() }
    OnStopObserving(EVENT) { stop() }
    OnDestroy { stop() }
  }

  private fun sensorManager(): SensorManager? {
    if (manager == null) manager = appContext.reactContext?.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    return manager
  }

  private fun pick(): Sensor? {
    val sensors = sensorManager() ?: return null
    return sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) ?: sensors.getDefaultSensor(Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR)
  }

  private fun start() {
    if (sensor != null) return
    val chosen = pick() ?: return
    sensor = chosen
    sentAt = 0L
    sentHeading = Double.NaN
    sentLevel = -1
    sensorManager()?.registerListener(this, chosen, SensorManager.SENSOR_DELAY_GAME)
  }

  private fun stop() {
    if (sensor == null) return
    sensorManager()?.unregisterListener(this)
    sensor = null
  }

  // 정확도는 이벤트마다 오는 event.accuracy 를 쓴다(expo-location 은 가속도 · 자기장 중 나중에 바뀐 쪽 등급 하나라 자기장이 덜 맞춰져도 「높음」으로 보일 수 있다)
  override fun onAccuracyChanged(changed: Sensor?, accuracy: Int) = Unit

  override fun onSensorChanged(event: SensorEvent?) {
    event ?: return
    val now = SystemClock.elapsedRealtime()
    if (now - sentAt < MIN_GAP_MS) return
    SensorManager.getRotationMatrixFromVector(matrix, event.values)
    // 행렬 열 = 기기 축의 세계 좌표(동 · 북 · 위). 위쪽 y = (m1, m4, m7) · 뒤쪽 -z = (-m2, -m5, -m8)
    val upright = max(0f, matrix[7]).toDouble()
    val east = matrix[1] - upright * matrix[2]
    val north = matrix[4] - upright * matrix[5]
    if (hypot(east, north) < 0.1) return   // 거의 똑바로 세워 위나 아래를 본다 — 방향을 모른다
    val heading = (Math.toDegrees(atan2(east, north)) + 360.0) % 360.0
    // 정확도 등급이 바뀌었거나 오래 조용했으면 덜 돌았어도 보낸다(가만히 들고 있을 때 흐림 · 숨김 · 복귀가 반영되게)
    val still = !sentHeading.isNaN() && abs(((heading - sentHeading + 540.0) % 360.0) - 180.0) < MIN_TURN_DEG
    if (still && event.accuracy == sentLevel && now - sentAt < QUIET_MS) return
    sentAt = now
    sentHeading = heading
    sentLevel = event.accuracy
    // 회전 벡터의 다섯째 값 = 방향 오차 추정(라디안 · 모르면 -1 · 일부 폰만). 0 은 에뮬레이터처럼 안 채운 값이라 모름으로 친다
    val estimate = if (event.values.size > 4 && event.values[4] > 0f) Math.toDegrees(event.values[4].toDouble()) else null
    sendEvent(EVENT, bundleOf("magHeading" to heading, "level" to event.accuracy, "estimate" to estimate))
  }
}
