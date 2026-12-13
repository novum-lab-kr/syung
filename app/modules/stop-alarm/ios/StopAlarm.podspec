Pod::Spec.new do |s|
  s.name           = 'StopAlarm'
  s.version        = '1.0.0'
  s.summary        = '내리기 전 알림을 알람으로 울린다(iOS 26+ AlarmKit)'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'novum-lab'
  s.homepage       = 'https://map.syung.novum-lab.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # 배포 대상은 16.4 그대로 — iOS 26 미만 기기에서도 앱이 뜨게 약하게 잇는다(쓰는 곳은 @available 로 막는다)
  s.weak_frameworks = 'AlarmKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }

  s.source_files = '**/*.swift'
end
