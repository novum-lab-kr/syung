Pod::Spec.new do |s|
  s.name           = 'DeviceHeading'
  s.version        = '1.0.0'
  s.summary        = '폰 앞뒤 기울기(CoreMotion 중력)를 앱 JS 에 알려 주는 작은 모듈 — 안드로이드는 방향도'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'novum-lab'
  s.homepage       = 'https://map.syung.novum-lab.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }

  s.frameworks     = 'CoreMotion'
  s.source_files = '**/*.swift'
end
