// 지도 측정 상자(2026-12-20 10단계)를 지도 화면에서 켠다: 개발자 회원이 메뉴에서 켰고 지도가 떠 있으면 1초마다 measure 를 보낸다.
// 끄면 한 번 on:false 를 보내 상자를 숨긴다(지도가 다시 뜨면 상자도 없어지니 그때는 안 보낸다).
import { useEffect, useRef } from 'react';
import type { AppCommand } from './bridge';
import { useDevMode } from './devMode';
import { refreshRate, setMeasuring, takeSensorStats } from './headingMeasure';
import { useMeasureWanted } from './measureSetting';

const EVERY_MS = 1000;

export function useHeadingMeasure(ready: boolean, send: (command: AppCommand) => void) {
  const { allowed } = useDevMode();
  const wanted = useMeasureWanted();
  const on = ready && allowed && wanted;
  const shown = useRef(false);   // 지금 지도에 상자를 켜 두었나

  useEffect(() => {
    if (!ready) { shown.current = false; return; }
    if (!on && shown.current) { shown.current = false; send({ type: 'measure', on: false }); }
  }, [on, ready, send]);

  useEffect(() => {
    if (!on) return;
    setMeasuring(true);
    let alive = true;
    const tick = async () => {
      const hz = await refreshRate();
      if (!alive) return;
      shown.current = true;
      send({ type: 'measure', on: true, sensor: takeSensorStats(), hz });
    };
    void tick();
    const timer = setInterval(() => { void tick(); }, EVERY_MS);
    return () => { alive = false; clearInterval(timer); setMeasuring(false); };
  }, [on, send]);
}
