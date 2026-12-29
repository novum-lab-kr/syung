// 개발 도구 쪽(개발자 회원에게만 — 서버 me.developer · 여닫는 것은 Menu.tsx): 건물 미리 짓기 · 절전 · 개발자 모드 · 측정 표시.
// 미리 짓기 · 절전 눌림은 지도가 알려 준 값(다리 prefs)을 따르고, 지도가 개발자 값을 적용한 뒤(prefs.devTools)에만 그린다 — 그 전 값은 일반 사용자 값이라 잘못 보인다.
// 개발자 모드: 켜면 지도가 ?fakegps=1 로 다시 떠 웹 가짜 GPS 패널이 나온다(map/devMode.ts).
// 측정 표시(2026-12-20 10단계): 지도 구석 숫자 상자(웹 #fps 와 같은 상자 — fps · 방향 값 간격 · 센서 간격 · 지연) — 지도를 다시 띄우지 않는다(map/useHeadingMeasure.ts)
import { t } from '../../i18n/t';
import type { PrefsState } from '../../map/bridge';
import { setDevMode, useDevMode } from '../../map/devMode';
import { setMeasureWanted, useMeasureWanted } from '../../map/measureSetting';
import { useTheme } from '../../theme/useTheme';
import { DeviceIcon, PrebuildIcon, SaverIcon } from '../Icons';
import { Switch } from './Switch';

export function DevTools({ prefs, onPref }: { prefs: PrefsState | null; onPref(key: 'prebuild' | 'saver', value: boolean): void }) {
  const color = useTheme().color.secondary;
  const devMode = useDevMode();
  const measure = useMeasureWanted();
  return (
    <>
      {prefs?.devTools === true ? (
        <>
          <Switch plain name={t('menu.prebuild')} description={t('menu.prebuildNote')} icon={<PrebuildIcon size={18} color={color} />} pressed={prefs.prebuild} onPress={() => onPref('prebuild', !prefs.prebuild)} />
          <Switch plain name={t('menu.saver')} description={t('menu.saverNote')} icon={<SaverIcon size={18} color={color} />} pressed={prefs.saver} onPress={() => onPref('saver', !prefs.saver)} />
        </>
      ) : null}
      <Switch plain name={t('menu.devMode')} description={t('menu.devModeNote')} icon={<DeviceIcon size={18} color={color} />} pressed={devMode.on} onPress={() => setDevMode(!devMode.on)} />
      <Switch plain name={t('menu.measure')} description={t('menu.measureNote')} icon={<DeviceIcon size={18} color={color} />} pressed={measure} onPress={() => setMeasureWanted(!measure)} />
    </>
  );
}
