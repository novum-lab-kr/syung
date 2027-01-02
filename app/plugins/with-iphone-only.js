// iPhone 전용 — 확장 대상(타고 가기 위젯 · Live Activity)의 기기 종류도 iPhone(1)만으로 맞춘다.
// 본체 앱은 app.json ios.supportsTablet: false 로 되지만, @bacons/apple-targets 는 위젯 대상에 TARGETED_DEVICE_FAMILY "1,2"(iPad 포함)를 늘 적는다.
// app.json plugins 에서 @bacons/apple-targets 보다 앞에 둔다 — 같은 mod 는 나중에 넣은 것이 먼저 돌아, 앞에 둬야 대상이 만들어진 뒤에 고친다.
const { withMod } = require('expo/config-plugins');

const IPHONE = '1';

const withIphoneOnly = (config) => withMod(config, {
  platform: 'ios',
  // @bacons/apple-targets 가 Xcode 프로젝트를 읽고 쓰는 mod(with-bacons-xcode.js)
  mod: 'xcodeProjectBeta2',
  action: (modConfig) => {
    const { targets } = modConfig.modResults.rootObject.props;
    for (const target of targets) {
      for (const { props } of target.props.buildConfigurationList.props.buildConfigurations) {
        if (props.buildSettings.TARGETED_DEVICE_FAMILY) props.buildSettings.TARGETED_DEVICE_FAMILY = IPHONE;
      }
    }
    return modConfig;
  },
});

module.exports = withIphoneOnly;
