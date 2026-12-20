// 지도 화면에서 한 번 쓴다: wanted 이고 앱이 앞에 있는 동안만 폰 방향을 받아 지도에 보낸다.
// 돌려주는 값 = 지금 향한 8방위(지도 돌리기 단추 글자 · null = 방향 모름 → 단추를 숨긴다). 방위가 바뀔 때만 다시 그린다(방향은 초에 몇 번씩 온다)
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { steadyCompassPoint, type CompassPoint } from '../../../web/lib/heading.mts';
import type { AppCommand } from './bridge';
import { useLocationConsent } from './locationConsent';
import { followPhoneHeading } from './phoneHeading';

// 8방위 이름(한국어 키 — 북 · 북동 …)
export type { CompassPoint };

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
    return followPhoneHeading((reading, delivered) => {
      setPoint((shown) => (reading ? steadyCompassPoint(reading.heading, shown) : null));   // 경계에서 손 떨림으로 글자가 깜빡이지 않게(웹과 같은 문턱)
      if (delivered) return;   // 안드로이드 모듈이 지도 웹뷰에 바로 넣었다
      // at: 측정 상자를 켠 동안만 실린다(headingMeasure)
      send(reading ? { type: 'heading', heading: reading.heading, accuracy: reading.accuracy, pitch: reading.pitch ?? null, ...(reading.at === undefined ? {} : { at: reading.at }) } : { type: 'heading', heading: null, accuracy: null });
    });
  }, [listening, send]);
  return point;
}
