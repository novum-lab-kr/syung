// 화면 · 시트 · 모달이 열리고 닫힘(계획서 20261222 「공통 스펙」 1절 screen) — 이름은 코드의 화면 이름만(글 내용 아님).
// name 이 null 이면 닫힌 것. 이름이 바뀌면 앞 이름을 닫고 새 이름을 연다
import { useEffect } from 'react';
import { diag } from './store';

export function useDiagScreen(name: string | null): void {
  useEffect(() => {
    if (!name) return undefined;
    diag({ k: 'screen', name, op: 'open' });
    return () => diag({ k: 'screen', name, op: 'close' });
  }, [name]);
}
