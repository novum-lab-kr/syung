// 지도 화면에서 한 번 쓴다: wanted 이고 앱이 앞에 있는 동안만 폰 방향을 받아 지도에 보낸다. 돌려주는 값 = 지금 방향을 아는지(지도 돌리기 단추를 보일지)
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { AppCommand } from './bridge';
import { useLocationConsent } from './locationConsent';
import { followPhoneHeading } from './phoneHeading';

export function usePhoneHeading(wanted: boolean, send: (command: AppCommand) => void): boolean {
  const consented = useLocationConsent();
  const [front, setFront] = useState(AppState.currentState !== 'background');
  const [known, setKnown] = useState(false);
  useEffect(() => {
    // iOS 알림 센터 등으로 잠깐 가린 것(inactive)은 그대로 둔다
    const subscription = AppState.addEventListener('change', (state) => { if (state !== 'inactive') setFront(state === 'active'); });
    return () => subscription.remove();
  }, []);
  const listening = wanted && consented && front;
  useEffect(() => {
    if (!listening) return;
    return followPhoneHeading((reading) => {
      setKnown(reading !== null);
      send({ type: 'heading', heading: reading?.heading ?? null, accuracy: reading?.accuracy ?? null });
    });
  }, [listening, send]);
  return known;
}
