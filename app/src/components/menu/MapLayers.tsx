// 지도에 보기 쪽: web/components/settings.tsx MapLayerSettings(문구 그대로). 눌림은 지도가 알려 준 값(다리 prefs.events)을 따른다.
import type { PrefsState } from '../../map/bridge';
import { useTheme } from '../../theme/useTheme';
import { EventsIcon } from '../Icons';
import { Switch } from './Switch';

export function MapLayers({ prefs, onPref }: { prefs: PrefsState | null; onPref(key: 'events', value: boolean): void }) {
  const theme = useTheme();
  return (
    <Switch plain name="문화행사" description="오늘 하는 서울 공연 · 전시 · 축제를 지도에" icon={<EventsIcon size={18} color={theme.color.secondary} />} pressed={prefs?.events ?? false} onPress={() => onPref('events', !prefs?.events)} />
  );
}
