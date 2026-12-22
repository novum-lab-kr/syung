// 내 통계 걸음 수의 상태: 권한 보기 → 폰에서 읽기. 화면을 여는 동안만 메모리에 들고 저장하거나 서버로 보내지 않는다.
// 권한은 「걸음 수 보기」를 누를 때만 묻고, 폰 설정에서 켜고 돌아오면 다시 읽는다.
import { requireOptionalNativeModule } from 'expo';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { readSteps, type StepCounterModule, type StepsState } from './steps';

// 모듈이 없는 옛 빌드에서는 걸음 칸을 숨긴다
const counter = requireOptionalNativeModule<StepCounterModule>('StepCounter');

export function useSteps(): { steps: StepsState; ask(): void } {
  const [steps, setSteps] = useState<StepsState>({ status: 'loading' });
  const busy = useRef(false);   // 한 번에 하나만 — 권한 창이 닫히며 앞으로 돌아온 신호가 물어본 답과 엇갈리지 않게
  const load = useCallback((asking: boolean) => {
    if (busy.current) return;
    busy.current = true;
    void readSteps(counter, asking, new Date()).then(next => { busy.current = false; setSteps(next); });
  }, []);
  useEffect(() => {
    load(false);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') load(false); });
    return () => subscription.remove();
  }, [load]);
  return { steps, ask: useCallback(() => load(true), [load]) };
}
