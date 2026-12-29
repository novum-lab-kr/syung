// 표시 정보 쪽(2026-12-29 「지도 위 정보」에서 이름 바꿈 · 문화 · 명소는 지도 위 단추로만 켜고 끈다): web/components/settings.tsx MapLayerSettings(문구 그대로). 눌림은 지도가 알려 준 값(다리 prefs.crowd · prefs.shadows)을 따른다.
// 칸을 모르는 옛 지도면(undefined) 그 스위치를 숨긴다(둘 다 모르면 메뉴가 이 쪽으로 가는 줄을 숨긴다).
import { t } from '../../i18n/t';
import type { PrefsState } from '../../map/bridge';
import { useTheme } from '../../theme/useTheme';
import { CrowdIcon, ShadowIcon } from '../Icons';
import { Switch } from './Switch';

export function MapLayers({ prefs, onPref }: { prefs: PrefsState | null; onPref(key: 'crowd' | 'shadows', value: boolean): void }) {
  const theme = useTheme();
  return (
    <>
      {prefs?.crowd === undefined ? null : (
        <Switch plain name={t('menu.crowd')} description={t('menu.crowdNote')} icon={<CrowdIcon size={18} color={theme.color.secondary} />} pressed={prefs.crowd} onPress={() => onPref('crowd', !prefs.crowd)} />
      )}
      {prefs?.shadows === undefined ? null : (
        <Switch plain name={t('menu.shadows')} description={t('menu.shadowsNote')} icon={<ShadowIcon size={18} color={theme.color.secondary} />} pressed={prefs.shadows} onPress={() => onPref('shadows', !prefs.shadows)} />
      )}
    </>
  );
}
