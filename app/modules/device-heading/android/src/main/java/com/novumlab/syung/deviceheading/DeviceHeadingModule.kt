// 안드로이드 폰 방향(나침반) · 앞뒤 기울기 — 2026-12-18 6단계 「안드로이드는 좀 더 안 부드러워」 · 7단계 「아직 끊김 · 늦게 따라옴 · 방향이 틀림 / 폰 위아래로 지도 기울이기」.
// expo-location 은 가속도 + 자기장 날값을 SENSOR_DELAY_NORMAL(약 200ms)로 셈해 초당 5번뿐이고, 걸을 때 흔들림이 기울기로 들어가 방향이 틀어진다.
// 6단계: 회전 벡터(가속도 · 자기장 · 자이로를 OS 가 합친 값)를 SENSOR_DELAY_GAME(약 20ms)로 읽었다. 그래도 회전 벡터는 자기장 보정을 계속 섞어
//   자기장이 흔들리면(폰 속 부품 · 건물 철골) 방향이 출렁이고, 자이로 없는 폰은 OS 가 무겁게 걸러 늦다.
// 7단계: 움직임은 게임 회전 벡터(자이로 + 가속도 · 자기장 안 섞음 — 바로 · 매끄럽게)로 따라가고, 북쪽은 회전 벡터와의 차이를 천천히(OFFSET_TAU_MS) 맞춘다.
//   처음이거나 크게(SNAP_DEG) 어긋나면 바로 맞춘다. 게임 회전 벡터가 없는 폰은 회전 벡터 하나(6단계 그대로), 그것도 없으면 JS 가 expo-location 으로 돌아간다.
// 8단계(「안드는 아직 돌릴 때 살짝 늦게 따라온다 · 기울기는 괜찮다」): 기울기는 게임 회전 벡터 그대로라 괜찮고, 방향만 북쪽 맞추기를 거친다.
//   회전 벡터가 돌 때 늦게 따라오는 폰이면 돌던 사이에 맞추기가 늦은 값 쪽으로 끌려가 멈춘 뒤 몇 초 동안 지도가 더 돌았다(휙 돌리면 SNAP 으로 뒤로 튐).
//   그래서 폰이 도는 동안과 멈춘 뒤 SETTLE_MS 동안은 북쪽을 맞추지 않는다 — 흉내(회전 벡터 늦음 τ 100 · 300ms): 멈춘 뒤 0.5초 지나 더 돈 각 3.0 · 8.2°(휙 29.7°) → 1.5 · 2.0°(휙 2.1°).
// 방향 = 폰 위쪽이 향한 곳(자북 · 도). 세워 들수록 폰 뒤쪽을 섞는다(웹 lib/heading readOrientation 과 같은 식 — 세웠을 때 튀지 않게). 앱은 세로 고정이라 화면 회전은 보지 않는다.
// 기울기(pitch) = 폰 앞뒤로 세운 정도(도) — 0 바닥에 평평(화면이 하늘) · 90 똑바로 세움 · 90 넘음 나 쪽으로 젖힘 · 앞으로 숙인 것은 0(계획서 「계약 정본」 heading.pitch).
// 9단계(「여전히 회전할 때 끊긴다 · 아이폰처럼 부드럽지 않다」 · 같은 폰 Chrome 보다 앱이 더 끊김): 값이 지도에 닿는 길이 고르지 않았다.
//   ① 센서를 UI 스레드에서 받아(Handler 없이 등록) 웹뷰 · 화면 그리기로 바쁘면 몰려 왔고, 간격을 받은 시각으로 재서 몰린 것 중 오래된 값을 보냈다
//   ② JS → 웹뷰 postMessage 는 Fabric 화면 명령이라 다음 UI 프레임까지 기다렸다 넣는다(에뮬레이터 5~18ms 들쭉날쭉) + RN JS 스레드를 거친다
//   그래서 센서는 전용 스레드에서 받고 간격은 센서 시각으로 재며, JS 가 aim 으로 지도 출처를 알려 주면 지도 웹뷰에 바로(메인 스레드 · 가장 새 값 하나만) 넣는다.
//   메시지 모양은 다리 그대로({type:'heading', heading 진북, accuracy, pitch} 를 document 의 message 로 — react-native-webview postMessage 와 같다).
//   JS 는 단추 글자와 「방향 모름(null)」을 계속 맡고, 웹뷰를 못 찾으면 이벤트의 direct=false 를 보고 예전처럼 postMessage 로 보낸다.
// 10단계(「아직도 iOS 랑 안드 차이가 많이 나」 — 실기기 숫자 상자): measure(true) 인 동안 방향을 내는 센서 이벤트 간격(센서 시각 ms)을 모으고(sensorGaps 가 가져가며 비운다),
//   지도에 넣는 · JS 로 보내는 값에 센서가 잰 시각 at(유닉스 ms — 웹 Date.now 와 같은 시계)을 싣는다. 끄면 둘 다 안 한다(계획서 「계약 정본」 측정 상자).
// 11단계(실기기 측정 — 센서는 20ms 로 고른데 웹 도착은 최장 235ms · 센서→웹 p90 96ms): evaluateJavascript 는 넣자마자 돌아오고 웹이 바쁘면
//   웹뷰 안에서 줄을 선다(바쁜 동안 들어간 값이 한꺼번에 · 늦게 돈다). 그래서 앞 값이 웹에서 다 돌았다는 답(콜백)이 오기 전에는 다음 값을 넣지 않고
//   pending 을 가장 새 값으로 덮어 둔다 — 답이 오면 그때 가장 새 값 하나를 넣는다. 답이 끝내 안 오면(페이지 바뀜 등) STUCK_MS 뒤 다시 넣는다.
package com.novumlab.syung.deviceheading

import android.content.Context
import android.hardware.display.DisplayManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.SystemClock
import android.view.Display
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.core.os.bundleOf
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.hypot
import java.lang.ref.WeakReference
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.max
import org.json.JSONObject

private const val EVENT = "onHeading"
private const val MIN_GAP_NS = 33_000_000L     // JS 로 보내는 것은 초당 30번까지(단추 글자 · 웹뷰를 못 찾았을 때 다리 — 센서는 더 자주 온다)
private const val DIRECT_GAP_NS = 16_000_000L  // 웹뷰에 바로 넣는 것은 초당 60번까지(게임 회전 벡터는 약 50번 — 오는 값을 거의 다 넣는다 · Chrome 도 방향 이벤트를 이만큼 준다)
// 정확도 등급 → ± 도(JS phoneHeading ACCURACY_DEG 와 같은 표) · 이보다 나쁘면 지도에 안 넣는다(web/lib/heading USELESS_DEG)
private val ACCURACY_DEG = mapOf(3 to 20.0, 2 to 35.0, 1 to 50.0)
private const val USELESS_DEG = 50.0
private const val MIN_TURN_DEG = 0.5    // 방향 · 기울기가 이만큼도 안 바뀌었으면 보내지 않는다(서 있을 때 잔떨림)
private const val QUIET_MS = 1000L      // 안 바뀌어도 이만큼 지나면 한 번 보낸다(정확도 추정이 바뀐 것 · 앱의 「방향 모름」 시계가 알게)
private const val OFFSET_TAU_MS = 2000.0 // 북쪽 맞추기 시간 상수 — 자기장 출렁임(초당 몇 번)은 걸러지고, 자이로가 조금씩 밀리는 것(분 단위)은 따라잡는다
private const val SNAP_DEG = 30.0       // 회전 벡터와 이만큼 넘게 어긋나면 천천히 말고 바로 맞춘다(처음 켰을 때 · 자기장 다시 맞춤 뒤)
private const val TURNING_DEG_S = 20.0  // 게임 회전 벡터가 한 초에 이만큼 넘게 돌면 「도는 중」 — 북쪽 맞추기를 쉰다(걸으며 천천히 꺾는 것은 맞춘다)
private const val SETTLE_MS = 1000L     // 멈춘 뒤 이만큼은 더 쉰다(늦는 회전 벡터가 따라올 때까지)
private const val STUCK_MS = 300L       // 웹에 넣은 값의 답(콜백)을 이만큼 못 받으면 잃은 것으로 치고 다음 값을 넣는다(실기기 최장 도착 간격 235ms 보다 길게)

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
  private var sentAt = 0L               // 마지막으로 JS 에 보낸 센서 시각(ns)
  private var directAt = 0L             // 마지막으로 웹뷰에 넣은 센서 시각(ns)
  private var directHeading = Double.NaN
  private var directPitch = Double.NaN
  private var directAccuracy = Double.NaN
  // 센서를 받는 전용 스레드(UI 스레드가 바빠도 몰리지 않게)
  private var thread: HandlerThread? = null
  // 지도 웹뷰에 바로 넣기: JS 가 aim 으로 출처 · 편각을 준다(null = 안 넣음). 웹뷰 찾기 · 넣기는 메인 스레드에서만
  @Volatile private var aimOrigin: String? = null
  @Volatile private var declination = 0.0
  @Volatile private var target: WeakReference<WebView>? = null
  private var finding = false           // 메인 스레드에 웹뷰 찾기를 걸어 둠(메인에서만 읽고 씀)
  private val main = Handler(Looper.getMainLooper())
  private val pending = AtomicReference<String?>(null)   // 아직 못 넣은 가장 새 메시지 — 메인이 바쁘거나 앞 값이 웹에서 안 돌았으면 쌓지 않고 바꿔 끼운다
  private var flight = 0L               // 웹에서 아직 안 돈 값의 번호(0 = 없음 · 메인에서만 읽고 씀)
  private var flightSeq = 0L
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
  private var motionAt = 0L              // 마지막 게임 회전 벡터 시각(센서 시각 ns)
  private var turnRate = 0.0             // 게임 회전 벡터 방향이 도는 빠르기(도/초 · 고르게)
  private var turnedAt = 0L              // 마지막으로 「도는 중」이던 때(elapsedRealtime ms · 0 = 아직 안 돎 — 부팅 뒤 시각이라 늘 SETTLE_MS 보다 크다)
  private val matrix = FloatArray(9)
  // 10단계 측정: 켜진 동안만 센서 간격을 모은다(센서 스레드가 넣고 JS 스레드가 가져간다 — gaps 로 잠근다)
  @Volatile private var measuring = false
  private val gaps = ArrayList<Double>()
  private var gapAt = 0L                 // 앞 센서 이벤트 시각(ns · 0 = 아직 없음) — gaps 로 잠근다

  override fun definition() = ModuleDefinition {
    Name("DeviceHeading")
    Events(EVENT)

    // 쓸 센서가 있는지(없으면 JS 가 expo-location 을 쓴다)
    Function("isAvailable") { pickAbsolute() != null }

    // 지도 웹뷰에 바로 넣기 — origin = 지도 출처(이 주소로 시작하는 웹뷰) · declination = 편각(도, 자북 → 진북). origin 이 null 이면 그만 넣는다
    Function("aim") { origin: String?, degrees: Double ->
      declination = degrees
      aimOrigin = origin
      if (origin == null) dropTarget()
      true
    }

    // 10단계 측정 켜기 · 끄기 — 모아 둔 간격은 버린다
    Function("measure") { on: Boolean ->
      synchronized(gaps) { gaps.clear(); gapAt = 0L }
      measuring = on
      true
    }

    // 지난번 뒤 센서 이벤트 간격(ms)들 — 가져가며 비운다
    Function("sensorGaps") {
      synchronized(gaps) { gaps.toList().also { gaps.clear() } }
    }

    // 지금 화면 주사율(Hz · 모르면 0) — 바뀌는 화면(60 · 120)이 있어 잴 때마다 묻는다
    Function("refreshRate") {
      val displays = appContext.reactContext?.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager
      (displays?.getDisplay(Display.DEFAULT_DISPLAY)?.refreshRate ?: 0f).toDouble()
    }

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
    directAt = 0L
    directHeading = Double.NaN
    directPitch = Double.NaN
    directAccuracy = Double.NaN
    sentHeading = Double.NaN
    sentPitch = Double.NaN
    sentLevel = -1
    level = -1
    estimate = null
    offset = Double.NaN
    offsetAt = 0L
    motionHeading = Double.NaN
    motionAt = 0L
    turnRate = 0.0
    turnedAt = 0L
    synchronized(gaps) { gaps.clear(); gapAt = 0L }   // 쉬던 사이가 간격으로 잡히지 않게
    val worker = HandlerThread("DeviceHeading").also { it.start() }
    thread = worker
    val handler = Handler(worker.looper)
    sensors.registerListener(this, north, SensorManager.SENSOR_DELAY_GAME, handler)
    motion?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME, handler) }
  }

  private fun stop() {
    if (absolute == null) return
    sensorManager()?.unregisterListener(this)
    thread?.quitSafely()
    thread = null
    absolute = null
    motion = null
    dropTarget()
  }

  // 웹뷰에 넣던 것을 멈춘다 — 아직 안 넣은 값도 버린다(JS 가 뒤이어 보내는 「모름」보다 늦게 닿지 않게)
  private fun dropTarget() {
    pending.set(null)
    main.post { target = null; finding = false; flight = 0L }
  }

  // 정확도는 이벤트마다 오는 event.accuracy 를 쓴다(expo-location 은 가속도 · 자기장 중 나중에 바뀐 쪽 등급 하나라 자기장이 덜 맞춰져도 「높음」으로 보일 수 있다)
  override fun onAccuracyChanged(changed: Sensor?, accuracy: Int) = Unit

  override fun onSensorChanged(event: SensorEvent?) {
    event ?: return
    // 측정: 방향을 내는 센서(게임 회전 벡터 · 없으면 회전 벡터)의 간격만 센다
    if (measuring && event.sensor.type == (motion ?: absolute)?.type) noteGap(event.timestamp)
    // 종류로 가른다(Sensor 객체가 같은 것으로 오는지는 문서에 없다)
    when (event.sensor.type) {
      absolute?.type -> onAbsolute(event)
      motion?.type -> onMotion(event)
    }
  }

  private fun noteGap(time: Long) {
    synchronized(gaps) {
      if (gapAt in 1 until time) gaps.add((time - gapAt) / 1e6)
      gapAt = time
      if (gaps.size > 1000) gaps.removeAt(0)   // 아무도 안 가져가도 끝없이 늘지 않게
    }
  }

  // 센서 시각(elapsedRealtimeNanos 기준 ns) → 유닉스 ms
  private fun wallMs(time: Long) = System.currentTimeMillis() - (SystemClock.elapsedRealtimeNanos() - time) / 1e6

  // 회전 벡터: 정확도를 기억하고, 게임 회전 벡터가 있으면 북쪽 맞추기만 · 없으면 그대로 보낸다
  private fun onAbsolute(event: SensorEvent) {
    level = event.accuracy
    // 회전 벡터의 다섯째 값 = 방향 오차 추정(라디안 · 모르면 -1 · 일부 폰만). 0 은 에뮬레이터처럼 안 채운 값이라 모름으로 친다
    estimate = if (event.values.size > 4 && event.values[4] > 0f) Math.toDegrees(event.values[4].toDouble()) else null
    SensorManager.getRotationMatrixFromVector(matrix, event.values)
    val now = pose(matrix)
    if (motion == null) { offer(now.heading, now.pitch, event.timestamp); return }
    if (now.heading.isNaN() || motionHeading.isNaN()) return
    val time = SystemClock.elapsedRealtime()
    val miss = turn(motionHeading + offset, now.heading)
    if (offset.isNaN()) {
      offset = turn(motionHeading, now.heading)
    } else if (time - turnedAt < SETTLE_MS) {
      // 돌고 있거나 막 멈췄다 — 회전 벡터가 늦게 따라오는 중일 수 있어 맞추지 않는다(쉰 동안은 맞춤 몫에 안 넣는다)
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
    if (!now.heading.isNaN() && !motionHeading.isNaN() && event.timestamp > motionAt) {
      val rate = abs(turn(motionHeading, now.heading)) * 1e9 / (event.timestamp - motionAt)
      turnRate = turnRate * 0.5 + rate * 0.5
      if (turnRate > TURNING_DEG_S) turnedAt = SystemClock.elapsedRealtime()
    }
    motionHeading = now.heading
    motionAt = event.timestamp
    if (offset.isNaN()) return   // 아직 북쪽을 모른다 — 회전 벡터가 한 번 오면 시작
    offer(if (now.heading.isNaN()) Double.NaN else wrap(now.heading + offset), now.pitch, event.timestamp)
  }

  // time = 센서 시각(ns) — 간격을 받은 때가 아니라 잰 때로 재야 고르다
  private fun offer(heading: Double, pitch: Double, time: Long) {
    if (heading.isNaN()) return   // 거의 똑바로 세워 위나 아래를 본다 — 방향을 모른다
    val direct = offerDirect(heading, pitch, time)
    if (time - sentAt < MIN_GAP_NS) return
    // 정확도 등급이 바뀌었거나 오래 조용했으면 덜 바뀌었어도 보낸다(가만히 들고 있을 때 흐림 · 숨김 · 복귀가 반영되게)
    val still = !sentHeading.isNaN() && abs(turn(sentHeading, heading)) < MIN_TURN_DEG && abs(pitch - sentPitch) < MIN_TURN_DEG
    if (still && level == sentLevel && time - sentAt < QUIET_MS * 1_000_000L) return
    sentAt = time
    sentHeading = heading
    sentPitch = pitch
    sentLevel = level
    sendEvent(EVENT, bundleOf("magHeading" to heading, "pitch" to pitch, "level" to level, "estimate" to estimate, "direct" to direct, "at" to (if (measuring) wallMs(time) else null)))
  }

  // 지도 웹뷰에 바로 넣는다. 돌려주는 값 = 지금 바로 넣는 중인가(아니면 JS 가 다리로 보낸다)
  private fun offerDirect(heading: Double, pitch: Double, time: Long): Boolean {
    val origin = aimOrigin ?: return false
    if (target?.get() == null) { findTarget(origin); return false }
    val accuracy = (estimate ?: ACCURACY_DEG[level])?.takeIf { it <= USELESS_DEG }
    if (accuracy == null) {
      // 못 믿는 값 — 넣지 않는다(「모름」은 JS 가 1초 뒤 알린다). 지난 값을 잊어 되살아난 첫 값은 잔떨림 거르기에 걸리지 않고 꼭 들어가게
      directHeading = Double.NaN
      return true
    }
    if (time - directAt < DIRECT_GAP_NS) return true
    // 서 있을 때 잔떨림은 넣지 않는다(지도는 2° 안 떨림에 쉬지만 넣는 일 자체를 줄인다) — 정확도가 바뀌면 넣는다(흐림 · 또렷)
    val still = !directHeading.isNaN() && abs(turn(directHeading, heading)) < MIN_TURN_DEG / 5 && abs(pitch - directPitch) < MIN_TURN_DEG / 5
    if (still && accuracy == directAccuracy) return true
    directAt = time
    directAccuracy = accuracy
    directHeading = heading
    directPitch = pitch
    val command = JSONObject()
      .put("type", "heading")
      .put("heading", wrap(heading + declination))
      .put("accuracy", accuracy)
      .put("pitch", if (pitch.isNaN()) JSONObject.NULL else pitch.coerceIn(0.0, 180.0))
    if (measuring) command.put("at", wallMs(time))
    // react-native-webview postMessage 와 같은 모양(document 의 message · data 는 JSON 글자)
    val script = "(function(){document.dispatchEvent(new MessageEvent('message',{data:" + JSONObject.quote(command.toString()) + "}));})();"
    if (pending.getAndSet(script) == null) main.post { deliver() }
    return true
  }

  // 메인 스레드: 가장 새 값 하나를 넣는다. 웹뷰가 사라졌거나 다른 주소면 놓는다(다음 값부터 JS 다리로)
  // 앞 값이 아직 웹에서 안 돌았으면 넣지 않는다 — pending 은 그대로 두어 뒤에 오는 값이 덮고, 답(land)이 오면 가장 새 것을 넣는다
  private fun deliver() {
    if (flight != 0L) return
    val script = pending.getAndSet(null) ?: return
    val webView = target?.get()
    val origin = aimOrigin
    if (webView == null || origin == null || webView.url?.startsWith(origin) != true) { target = null; return }
    val id = ++flightSeq
    flight = id
    webView.evaluateJavascript(script) { land(id) }
    main.postDelayed({ land(id) }, STUCK_MS)
  }

  // 메인 스레드: 넣은 값이 웹에서 다 돌았다(또는 답을 기다리다 지쳤다) — 그동안 온 가장 새 값을 넣는다. 이미 지난 번호면 아무것도 안 한다
  private fun land(id: Long) {
    if (flight != id) return
    flight = 0L
    deliver()
  }

  // 메인 스레드에서 지도 웹뷰를 찾는다(한 번에 하나만 걸어 둔다)
  private fun findTarget(origin: String) {
    main.post {
      if (finding || target?.get() != null || aimOrigin != origin) return@post
      finding = true
      val root = appContext.currentActivity?.window?.decorView
      target = root?.let { findWebView(it, origin) }?.let { WeakReference(it) }
      // 못 찾았으면 잠시 뒤 다시(지도가 막 뜨는 중일 수 있다)
      if (target == null) main.postDelayed({ finding = false }, 1000L) else finding = false
    }
  }

  private fun findWebView(view: View, origin: String): WebView? {
    if (view is WebView) return if (view.url?.startsWith(origin) == true) view else null
    if (view !is ViewGroup) return null
    for (index in 0 until view.childCount) findWebView(view.getChildAt(index), origin)?.let { return it }
    return null
  }
}
