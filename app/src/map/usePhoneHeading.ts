// 지도 화면에서 한 번 쓴다: wanted 이고 앱이 앞에 있는 동안만 폰 방향을 받아 지도에 보낸다.
// 돌려주는 값 = 지금 향한 8방위(지도 돌리기 단추 글자 · null = 방향 모름 → 단추를 숨긴다). 방위가 바뀔 때만 다시 그린다(방향은 초에 몇 번씩 온다)
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { compassPoint } from '../../../web/lib/heading.mts';
import type { AppCommand } from './bridge';
import { useLocationConsent } from './locationConsent';
import { followPhoneHeading } from './phoneHeading';

// 8방위 이름(한국어 키 — 북 · 북동 …)
export type CompassPoint = ReturnType<typeof compassPoint>;

export function usePhoneHeading(wanted: boolean, send: (command: AppCommand) => void): CompassPoint | null {
  const consented = useLocationConsent();
  const [front, setFront] = useState(AppState.currentState !== 'background');
  const [point, setPoint] = useState<CompassPoint | null>(null);
  useEffect(() => {
    // iOS 알림 센터 등으로 잠깐 가린 것(inactive)은 그대로 둔다
    const subscription = AppState.addEventListener('change', (state) => { if (state !== 'inactive') setFront(state === 'active'); });
    return () => subscription.remove();
  }, []);
  const listening = wanted && consented && front;
  useEffect(() => {
    if (!listening) return;
    return followPhoneHeading((reading) => {
      setPoint(reading ? compassPoint(reading.heading) : null);
      send({ type: 'heading', heading: reading?.heading ?? null, accuracy: reading?.accuracy ?? null });
    });
  }, [listening, send]);
  return point;
}
