// 지도에서 길게 누른 자리 → 주소: GET /api/place/reverse(server/routes/journey.py reverse · 계약 정본 계획서 20261210 「계약 정본」).
// 응답 200 {address: 글 | null, kind} · 400 · 503. 주소가 없거나(바다 등) 못 받으면 null — 화면은 「지도에서 고른 곳」으로 내려앉고 길찾기는 좌표로 그대로.
// 외국어 화면은 Accept-Language(LANG_HEADERS)로 서버가 영문 주소를 준다. 주소는 집일 수 있어 기록 · 로그에 남기지 않는다.
import { SERVER_ORIGIN } from '../config';
import { LANG_HEADERS } from '../i18n/t';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

export function addressOf(answer: unknown): string | null {
  if (!isRecord(answer) || typeof answer.address !== 'string') return null;
  const address = answer.address.trim();
  return address || null;
}

// 서버가 같은 자리를 소수 5자리로 담아 두니 그 자리수로 묻는다(약 1 m)
export async function fetchAddress(lat: number, lng: number, signal: AbortSignal): Promise<string | null> {
  try {
    const response = await fetch(`${SERVER_ORIGIN}/api/place/reverse?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}`, { signal, headers: LANG_HEADERS });
    if (!response.ok) return null;
    return addressOf(await response.json());
  } catch {
    return null;
  }
}

// 주소를 이만큼만 기다린다(서버는 카카오를 부르고 같은 자리는 하루 담아 둔다) — 넘으면 null(화면은 「지도에서 고른 곳」)
const ADDRESS_WAIT_MS = 3000;
export async function fetchAddressSoon(lat: number, lng: number): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ADDRESS_WAIT_MS);
  try {
    return await fetchAddress(lat, lng, controller.signal);
  } finally {
    clearTimeout(timer);
  }
}
