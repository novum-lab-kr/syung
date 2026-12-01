// 지도에 보기 쪽: web/components/settings.tsx MapLayerSettings(문구 그대로). 눌림은 지도가 알려 준 값(다리 prefs.events · prefs.crowd)을 따른다.
// 칸을 모르는 옛 지도면(undefined) 그 스위치를 숨긴다.
import type { PrefsState } from '../../map/bridge';
import { useTheme } from '../../theme/useTheme';
import { CrowdIcon, EventsIcon } from '../Icons';
import { Switch } from './Switch';

export function MapLayers({ prefs, onPref }: { prefs: PrefsState | null; onPref(key: 'events' | 'crowd', value: boolean): void }) {
  const theme = useTheme();
  return (
    <>
      {prefs?.events === undefined ? null : (
        <Switch plain name="문화행사" description="오늘 하는 서울 공연 · 전시 · 축제를 지도에" icon={<EventsIcon size={18} color={theme.color.secondary} />} pressed={prefs.events} onPress={() => onPref('events', !prefs.events)} />
      )}
      {prefs?.crowd === undefined ? null : (
        <Switch plain name="혼잡도" description="붐비는 서울 장소를 지도에 색으로" icon={<CrowdIcon size={18} color={theme.color.secondary} />} pressed={prefs.crowd} onPress={() => onPref('crowd', !prefs.crowd)} />
      )}
    </>
  );
}
