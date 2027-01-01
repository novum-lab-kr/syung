// 프로필 캐릭터(웹 web/components/profile_form.tsx CHARACTERS 와 같은 차례 · 이름). 첫째(새싹)가 기본
import type { Avatar } from './api';

// 스타크래프트 캐릭터는 첫 심사판에서 숨긴다(사용자 결정 2027-01-01 · 개발자에게도). 번역 · 서버 값은 그대로 — 다시 보이려면 true
const SHOW_STARCRAFT: boolean = false;
const BASE = [['sprout', 'character.sprout'], ['builder', 'character.builder'], ['seonbi', 'character.seonbi'], ['visitor', 'character.visitor']] as const;
const STARCRAFT = [['scv', 'character.scv'], ['drone', 'character.drone'], ['probe', 'character.probe']] as const;
export const CHARACTERS: readonly (typeof BASE[number] | typeof STARCRAFT[number])[] = SHOW_STARCRAFT ? [...BASE, ...STARCRAFT] : BASE;

// 회원이 저장한 프로필에서 그릴 캐릭터. 숨긴 캐릭터 · 모르는 값은 새싹(서버 값은 안 바꾼다)
export function characterOf(avatar: Avatar | null | undefined): string {
  return avatar?.type === 'character' && CHARACTERS.some(([id]) => id === avatar.id) ? avatar.id : 'sprout';
}

// 프로필 수정에서 지금 고른 것으로 보일 칸: 캐릭터 id · 올린 사진 'photo'(웹 currentChoice)
export const currentChoice = (avatar: Avatar | null | undefined): string => (avatar?.type === 'photo' ? 'photo' : characterOf(avatar));
