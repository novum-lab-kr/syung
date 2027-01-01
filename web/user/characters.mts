// 프로필 캐릭터 고르기의 셈(그리기는 components/profile_form.tsx · account_view.tsx).
// 스타크래프트 일꾼은 개발자 회원에게도 숨긴다(2027-01-01 — 그림 · 이름은 그대로, 다시 보이려면 목록을 비운다). 이미 고른 회원은 새싹으로 보이고 서버 값은 건드리지 않는다.
export const HIDDEN_CHARACTERS:readonly string[] = ['scv', 'drone', 'probe'];

// 지금 고른 프로필로 보일 것: 사진 · 캐릭터 이름 · 기본 새싹(고르지 않았거나 숨긴 캐릭터)
export function currentChoice(avatar:{ type:string; id?:string } | null | undefined):string {
  if (avatar?.type === 'photo') return 'photo';
  return avatar?.type === 'character' && avatar.id && !HIDDEN_CHARACTERS.includes(avatar.id) ? avatar.id : 'sprout';
}
