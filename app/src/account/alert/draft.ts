// 발권 화면에서 고르는 중인 새 승차권의 알림(아직 번호가 없다) — 시트가 읽고 고치고, [발권하기] 때 승차권과 함께 저장한다. 화면을 열고 나갈 때 비운다.
import { useSyncExternalStore } from 'react';
import type { Ticket } from '../api';

export type AlertDraft = Pick<Ticket, 'name' | 'depart' | 'route' | 'alert'>;
const EMPTY: AlertDraft = { name: '', depart: '08:00', route: null, alert: null };
let draft = EMPTY;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const setAlertDraft = (next: Partial<AlertDraft>) => { draft = { ...draft, ...next }; listeners.forEach(listener => listener()); };
export const clearAlertDraft = () => setAlertDraft(EMPTY);
export const alertDraft = () => draft;
export const useAlertDraft = () => useSyncExternalStore(subscribe, () => draft);
