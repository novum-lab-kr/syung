// 폰 발열 단계(개발자 타고 가기 기록 — 2026-12-10 계획서 「배터리 잔량 · 절전 모드 · 발열 단계」).
// Android PowerManager 발열 상태(API 29+ · 일곱 단계)를 iOS 네 단계 이름(server/services/debug.py THERMAL)으로 맞춘다 — 공식 문서의 뜻대로:
//  NONE → nominal · LIGHT · MODERATE(조금 줄임 · 쓰는 데 거의 지장 없음) → fair · SEVERE(크게 줄임 · 쓰는 데 지장) → serious ·
//  CRITICAL · EMERGENCY · SHUTDOWN(식혀야 함) → critical. API 28 이하 · 모르는 값은 null(칸을 싣지 않는다).
package com.novumlab.syung.devicethermal

import android.content.Context
import android.os.Build
import android.os.PowerManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class DeviceThermalModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DeviceThermal")

    Function("thermalState") { currentState() }
  }

  private fun currentState(): String? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null
    val power = appContext.reactContext?.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return null
    return when (power.currentThermalStatus) {
      PowerManager.THERMAL_STATUS_NONE -> "nominal"
      PowerManager.THERMAL_STATUS_LIGHT, PowerManager.THERMAL_STATUS_MODERATE -> "fair"
      PowerManager.THERMAL_STATUS_SEVERE -> "serious"
      PowerManager.THERMAL_STATUS_CRITICAL, PowerManager.THERMAL_STATUS_EMERGENCY, PowerManager.THERMAL_STATUS_SHUTDOWN -> "critical"
      else -> null
    }
  }
}
