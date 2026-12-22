// 즐길 곳 종류 표: 지도 핀 머리와 같은 색 동그라미 + 흰 그림. 상단 「즐길 곳」 칸은 랜드마크 그림을 쓴다(웹 kind_bar.tsx 와 같게).
import { FUN_PLACE_LOOK, funPlaceLookId } from '../sheets/funPlaceKinds';
import { Mark } from './EventKindMark';

export function FunPlaceMark({ kind, size = 16 }: { kind: string; size?: number }) {
  const look = FUN_PLACE_LOOK[funPlaceLookId(kind)];
  return <Mark color={look.color} icon={look.icon} size={size} />;
}
