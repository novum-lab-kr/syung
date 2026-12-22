// 지도 위 정보 쪽: web/components/settings.tsx MapLayerSettings(문구 그대로). 눌림은 지도가 알려 준 값(다리 prefs.events · prefs.funPlaces · prefs.crowd · prefs.shadows)을 따른다.
// 칸을 모르는 옛 지도면(undefined) 그 스위치를 숨긴다.
import { t } from '../../i18n/t';
import type { PrefsState } from '../../map/bridge';
import { useTheme } from '../../theme/useTheme';
import { CrowdIcon, EventsIcon, FunPlacesIcon, ShadowIcon } from '../Icons';
import { Switch } from './Switch';

export function MapLayers({ prefs, onPref }: { prefs: PrefsState | null; onPref(key: 'events' | 'funPlaces' | 'crowd' | 'shadows', value: boolean): void }) {
  const theme = useTheme();
  return (
    <>
      {prefs?.events === undefined ? null : (
        <Switch plain name={t('menu.events')} description={t('menu.eventsNote')} icon={<EventsIcon size={18} color={theme.color.secondary} />} pressed={prefs.events} onPress={() => onPref('events', !prefs.events)} />
      )}
      {prefs?.funPlaces === undefined ? null : (
        <Switch plain name={t('funPlaces.name')} description={t('funPlaces.note')} icon={<FunPlacesIcon size={18} color={theme.color.secondary} />} pressed={prefs.funPlaces} onPress={() => onPref('funPlaces', !prefs.funPlaces)} />
      )}
      {prefs?.crowd === undefined ? null : (
        <Switch plain name={t('menu.crowd')} description={t('menu.crowdNote')} icon={<CrowdIcon size={18} color={theme.color.secondary} />} pressed={prefs.crowd} onPress={() => onPref('crowd', !prefs.crowd)} />
      )}
      {prefs?.shadows === undefined ? null : (
        <Switch plain name={t('menu.shadows')} description={t('menu.shadowsNote')} icon={<ShadowIcon size={18} color={theme.color.secondary} />} pressed={prefs.shadows} onPress={() => onPref('shadows', !prefs.shadows)} />
      )}
    </>
  );
}
