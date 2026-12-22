Pod::Spec.new do |s|
  s.name           = 'StepCounter'
  s.version        = '1.0.0'
  s.summary        = '폰이 센 하루하루 걸음 수를 읽는 작은 모듈(폰 안에서만)'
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
