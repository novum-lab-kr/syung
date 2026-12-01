Pod::Spec.new do |s|
  s.name           = 'LiveActivity'
  s.version        = '1.0.0'
  s.summary        = '타고 가기 Live Activity(잠금 화면 · 다이내믹 아일랜드) 시작 · 갱신 · 끝'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'novum-lab'
  s.homepage       = 'https://map.syung.novum-lab.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'ActivityKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }

  s.source_files = '**/*.swift'
end
