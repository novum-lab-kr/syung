// 안드로이드 폰 방향(나침반) · 앞뒤 기울기 — 2026-12-18 6단계 「안드로이드는 좀 더 안 부드러워」 · 7단계 「아직 끊김 · 늦게 따라옴 · 방향이 틀림 / 폰 위아래로 지도 기울이기」.
// expo-location 은 가속도 + 자기장 날값을 SENSOR_DELAY_NORMAL(약 200ms)로 셈해 초당 5번뿐이고, 걸을 때 흔들림이 기울기로 들어가 방향이 틀어진다.
// 6단계: 회전 벡터(가속도 · 자기장 · 자이로를 OS 가 합친 값)를 SENSOR_DELAY_GAME(약 20ms)로 읽었다. 그래도 회전 벡터는 자기장 보정을 계속 섞어
//   자기장이 흔들리면(폰 속 부품 · 건물 철골) 방향이 출렁이고, 자이로 없는 폰은 OS 가 무겁게 걸러 늦다.
// 7단계: 움직임은 게임 회전 벡터(자이로 + 가속도 · 자기장 안 섞음 — 바로 · 매끄럽게)로 따라가고, 북쪽은 회전 벡터와의 차이를 천천히(OFFSET_TAU_MS) 맞춘다.
//   처음이거나 크게(SNAP_DEG) 어긋나면 바로 맞춘다. 게임 회전 벡터가 없는 폰은 회전 벡터 하나(6단계 그대로), 그것도 없으면 JS 가 expo-location 으로 돌아간다.
// 방향 = 폰 위쪽이 향한 곳(자북 · 도). 세워 들수록 폰 뒤쪽을 섞는다(웹 lib/heading readOrientation 과 같은 식 — 세웠을 때 튀지 않게). 앱은 세로 고정이라 화면 회전은 보지 않는다.
// 기울기(pitch) = 폰 앞뒤로 세운 정도(도) — 0 바닥에 평평(화면이 하늘) · 90 똑바로 세움 · 90 넘음 나 쪽으로 젖힘 · 앞으로 숙인 것은 0(계획서 「계약 정본」 heading.pitch).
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
private const val MIN_TURN_DEG = 0.5    // 방향 · 기울기가 이만큼도 안 바뀌었으면 보내지 않는다(서 있을 때 잔떨림)
private const val QUIET_MS = 1000L      // 안 바뀌어도 이만큼 지나면 한 번 보낸다(정확도 추정이 바뀐 것 · 앱의 「방향 모름」 시계가 알게)
private const val OFFSET_TAU_MS = 2000.0 // 북쪽 맞추기 시간 상수 — 자기장 출렁임(초당 몇 번)은 걸러지고, 자이로가 조금씩 밀리는 것(분 단위)은 따라잡는다
private const val SNAP_DEG = 30.0       // 회전 벡터와 이만큼 넘게 어긋나면 천천히 말고 바로 맞춘다(처음 켰을 때 · 자기장 다시 맞춤 뒤)

// 각도 차이 -180~180
private fun turn(from: Double, to: Double) = ((to - from + 540.0) % 360.0) - 180.0
private fun wrap(degrees: Double) = ((degrees % 360.0) + 360.0) % 360.0

// 회전 행렬(행 = 동 · 북 · 위, 열 = 기기 x · y · z) → 방향(도) · 기울기(도). 방향을 모르면(거의 똑바로 위 · 아래를 봄) 방향은 NaN
private class Pose(val heading: Double, val pitch: Double)
private fun pose(matrix: FloatArray): Pose {
  // 위쪽 y = (m1, m4, m7) · 뒤쪽 -z = (-m2, -m5, -m8)
  val upright = max(0f, matrix[7]).toDouble()
  val east = matrix[1] - upright * matrix[2]
  val north = matrix[4] - upright * matrix[5]
  val heading = if (hypot(east, north) < 0.1) Double.NaN else wrap(Math.toDegrees(atan2(east, north)))
  // 세계 위쪽을 기기 좌표로 = (m6, m7, m8). 평평 (0,0,1) → 0 · 세움 (0,1,0) → 90 · 화면이 아래 → 180. 앞으로 숙임(음수)은 평평으로 친다
  val pitch = max(0.0, Math.toDegrees(atan2(matrix[7].toDouble(), matrix[8].toDouble())))
  return Pose(heading, pitch)
}

class DeviceHeadingModule : Module(), SensorEventListener {
  private var manager: SensorManager? = null
  private var absolute: Sensor? = null   // 북쪽을 아는 센서(회전 벡터 · 없으면 자기장 회전 벡터)
  private var motion: Sensor? = null     // 움직임만 아는 센서(게임 회전 벡터 · 없으면 null — 회전 벡터만 쓴다)
  private var sentAt = 0L
  private var sentHeading = Double.NaN
  private var sentPitch = Double.NaN
  private var sentLevel = -1
  // 회전 벡터에서 온 정확도(게임 회전 벡터는 자기장을 안 써서 정확도가 없다)
  private var level = -1
  private var estimate: Double? = null
  // 북쪽 맞추기: 방향 = 게임 회전 벡터 방향 + offset
  private var offset = Double.NaN
  private var offsetAt = 0L
  private var motionHeading = Double.NaN
  private val matrix = FloatArray(9)

  override fun definition() = ModuleDefinition {
    Name("DeviceHeading")
    Events(EVENT)

    // 쓸 센서가 있는지(없으면 JS 가 expo-location 을 쓴다)
    Function("isAvailable") { pickAbsolute() != null }

    OnStartObserving(EVENT) { start() }
    OnStopObserving(EVENT) { stop() }
    OnDestroy { stop() }
  }

  private fun sensorManager(): SensorManager? {
    if (manager == null) manager = appContext.reactContext?.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    return manager
  }

  private fun pickAbsolute(): Sensor? {
    val sensors = sensorManager() ?: return null
    return sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) ?: sensors.getDefaultSensor(Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR)
  }

  private fun start() {
    if (absolute != null) return
    val sensors = sensorManager() ?: return
    val north = pickAbsolute() ?: return
    absolute = north
    // 자기장 회전 벡터(자이로 없는 폰)일 때 게임 회전 벡터도 자이로가 없어 쓸모없다 — 회전 벡터일 때만 같이 쓴다
    motion = if (north.type == Sensor.TYPE_ROTATION_VECTOR) sensors.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR) else null
    sentAt = 0L
    sentHeading = Double.NaN
    sentPitch = Double.NaN
    sentLevel = -1
    level = -1
    estimate = null
    offset = Double.NaN
    offsetAt = 0L
    motionHeading = Double.NaN
    sensors.registerListener(this, north, SensorManager.SENSOR_DELAY_GAME)
    motion?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME) }
  }

  private fun stop() {
    if (absolute == null) return
    sensorManager()?.unregisterListener(this)
    absolute = null
    motion = null
  }

  // 정확도는 이벤트마다 오는 event.accuracy 를 쓴다(expo-location 은 가속도 · 자기장 중 나중에 바뀐 쪽 등급 하나라 자기장이 덜 맞춰져도 「높음」으로 보일 수 있다)
  override fun onAccuracyChanged(changed: Sensor?, accuracy: Int) = Unit

  override fun onSensorChanged(event: SensorEvent?) {
    event ?: return
    // 종류로 가른다(Sensor 객체가 같은 것으로 오는지는 문서에 없다)
    when (event.sensor.type) {
      absolute?.type -> onAbsolute(event)
      motion?.type -> onMotion(event)
    }
  }

  // 회전 벡터: 정확도를 기억하고, 게임 회전 벡터가 있으면 북쪽 맞추기만 · 없으면 그대로 보낸다
  private fun onAbsolute(event: SensorEvent) {
    level = event.accuracy
    // 회전 벡터의 다섯째 값 = 방향 오차 추정(라디안 · 모르면 -1 · 일부 폰만). 0 은 에뮬레이터처럼 안 채운 값이라 모름으로 친다
    estimate = if (event.values.size > 4 && event.values[4] > 0f) Math.toDegrees(event.values[4].toDouble()) else null
    SensorManager.getRotationMatrixFromVector(matrix, event.values)
    val now = pose(matrix)
    if (motion == null) { offer(now.heading, now.pitch); return }
    if (now.heading.isNaN() || motionHeading.isNaN()) return
    val time = SystemClock.elapsedRealtime()
    val miss = turn(motionHeading + offset, now.heading)
    if (offset.isNaN()) {
      offset = turn(motionHeading, now.heading)
    } else if (abs(miss) > SNAP_DEG) {
      offset += miss
    } else {
      val gap = (time - offsetAt).coerceIn(0L, 500L).toDouble()
      offset += miss * gap / (OFFSET_TAU_MS + gap)
    }
    offset = wrap(offset)
    offsetAt = time
  }

  // 게임 회전 벡터: 움직임 그대로 + 맞춘 북쪽
  private fun onMotion(event: SensorEvent) {
    SensorManager.getRotationMatrixFromVector(matrix, event.values)
    val now = pose(matrix)
    motionHeading = now.heading
    if (offset.isNaN()) return   // 아직 북쪽을 모른다 — 회전 벡터가 한 번 오면 시작
    offer(if (now.heading.isNaN()) Double.NaN else wrap(now.heading + offset), now.pitch)
  }

  private fun offer(heading: Double, pitch: Double) {
    if (heading.isNaN()) return   // 거의 똑바로 세워 위나 아래를 본다 — 방향을 모른다
    val time = SystemClock.elapsedRealtime()
    if (time - sentAt < MIN_GAP_MS) return
    // 정확도 등급이 바뀌었거나 오래 조용했으면 덜 바뀌었어도 보낸다(가만히 들고 있을 때 흐림 · 숨김 · 복귀가 반영되게)
    val still = !sentHeading.isNaN() && abs(turn(sentHeading, heading)) < MIN_TURN_DEG && abs(pitch - sentPitch) < MIN_TURN_DEG
    if (still && level == sentLevel && time - sentAt < QUIET_MS) return
    sentAt = time
    sentHeading = heading
    sentPitch = pitch
    sentLevel = level
    sendEvent(EVENT, bundleOf("magHeading" to heading, "pitch" to pitch, "level" to level, "estimate" to estimate))
  }
}
