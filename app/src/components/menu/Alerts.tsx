// 알림 쪽(앱만 · iOS): 「내리기 전 알림」 — 타고 가는 동안 서버가 Live Activity 를 갈아탈 역 · 내릴 역 한 역 전에 소리로 알린다.
// 웹 메뉴에는 없는 칸이라 모양만 Device 와 같은 plain 스위치를 쓴다. 값은 기기에 적는다(map/stopAlert.ts).
import { t } from '../../i18n/t';
import { setStopAlert, useStopAlert } from '../../map/stopAlert';
import { useTheme } from '../../theme/useTheme';
import { BellIcon } from '../Icons';
import { Switch } from './Switch';

export function Alerts() {
  const theme = useTheme();
  const on = useStopAlert();
  return (
    <Switch plain name={t('menu.stopAlert')} description={t('menu.stopAlertNote')} icon={<BellIcon size={18} color={theme.color.secondary} />} pressed={on} onPress={() => setStopAlert(!on)} />
  );
}
