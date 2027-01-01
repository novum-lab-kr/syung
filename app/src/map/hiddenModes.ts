// 메뉴에서 숨긴 지도 모드는 개발자 회원에게만 보인다(사용자 결정 2027-01-01): 스타크래프트 종족 · 나라 · 옛 펜 스케치.
// 웹도 같은 규칙으로 막는다(web/modes/transition.mts createModeGate — 개발자인지는 다리 rideLogDeveloper 로 안다)
const HIDDEN_MODES = ['terran', 'zerg', 'protoss', 'greece', 'netherlands', 'paris', 'egypt', 'sketch'];

export const isHiddenMode = (mode: string): boolean => HIDDEN_MODES.includes(mode);
