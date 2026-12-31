// 개발자 줌 칸(ZoomChip)의 윗변: 그때 오른쪽 위에 실제로 서 있는 단추 · 막대 바로 아래 8. 웹 syung.css .dev-zoom 규칙과 같이 고친다
const STEP = 44 + 8;   // 단추 한 칸

export interface ZoomPlace {
  firstRow: number;                 // 첫 줄 윗변(topRowOf)
  heading: boolean;                 // 방향 단추가 보이는가(셋째 칸 · 걷는 중은 넷째 칸)
  coasterBarBottom: number | null;  // 롤코 탑승 중 위쪽 막대의 아랫변 · 안 타면 null
  ride: 'none' | 'walking' | 'arrived';   // 타고 가기: 걷는 중 · 도착 카드(탄 동안은 정보 화면이 지도째 덮어 따지지 않는다)
  share: boolean;                   // 위치 공유 단추가 있는가(걷는 중 셋째 칸)
  twoRows: boolean;                 // 작은 화면: 위치 공유가 끝내기 왼쪽에 서서 셋째 칸을 안 쓴다(edges.ts rideTwoRowsOf)
}

export function zoomChipTop({ firstRow, heading, coasterBarBottom, ride, share, twoRows }: ZoomPlace): number {
  if (coasterBarBottom !== null) return coasterBarBottom + 8;
  if (heading) return firstRow + (ride === 'walking' && !twoRows ? 4 : 3) * STEP;
  if (ride === 'arrived') return firstRow + STEP;   // 메뉴만 있다(끝내기 · 내 위치 단추는 없다)
  if (ride === 'walking') return firstRow + (share && !twoRows ? 3 : 2) * STEP;   // 메뉴 · 끝내기 · 위치 공유. 끝낼지 묻는 동안 이 둘이 잠깐 숨어도 그 아래를 지킨다
  return firstRow + 2 * STEP;   // 평소: 메뉴 · 내 위치(웹) 아래
}
