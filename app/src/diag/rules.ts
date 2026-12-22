// 폰 진단 기록의 규칙(계획서 20261222 「공통 스펙」 1 · 2 · 6절) — 파일 · 네이티브 없이 셈만 하는 곳(시험이 그대로 돌린다).
// 사건 하나 = { t: 폰 시각 ms, k: 종류, …칸 } 한 줄. 칸 이름 · 글자 수는 서버 server/services/bug_reports.py KINDS 그대로 — 서버도 한 번 더 자른다.
// 기기에 남기 전에 앱이 먼저 자르는 까닭: 기록은 폰에 7일 남는다 — 입력 글자 · URL 쿼리(검색어 · 좌표)가 애초에 파일에 쓰이지 않게.

export type DiagValue = string | number;
export interface DiagEvent { t: number; k: string; n?: number; [field: string]: DiagValue | undefined }

// 종류 → 남기는 글자 칸(최대 글자 수)
const KINDS: Record<string, Record<string, number>> = {
  app: { state: 10 },
  screen: { name: 60, op: 10 },
  tap: { id: 60 },
  nav: { op: 10 },
  stall: { where: 10 },
  error: { src: 10, msg: 300, stack: 1000 },
  ride: { phase: 20, line: 40, station: 60 },
  gps: {},
  mem: {},
  net: { path: 200 },
  mode: { name: 30 },
};
const NUMBERS: Record<string, readonly string[]> = { stall: ['ms'], net: ['status', 'ms'] };
const PLACE_KINDS: readonly string[] = ['ride', 'gps'];   // 좌표 칸 lat · lng · acc 를 받는 종류(타고 가기 · 길 안내 중에만 적는다)
const PLACE_FIELDS: readonly string[] = ['lat', 'lng', 'acc'];
const STACK_LINES = 5;
const QUERY = /(?<=\S)[?#][^\s'"<>()]+/g;   // 서버 QUERY 와 같은 꼴 — 글 속 URL 의 쿼리 · 조각
// 경로 속 식별자: 위치 공유 번호(/api/ride/share/<번호> — 번호만 있으면 남의 타고 가기를 볼 수 있다) · 잠금 화면 기록 번호 · 그 밖의 긴 무작위 조각(16자 이상 · 숫자나 대문자가 든 것 — location-consent 같은 주소 이름은 그대로)
const ID_PATH = /(\/ride\/(?:share|activity)\/)[^/]+/g;
const LONG_ID = /\/(?=[\w-]*[0-9A-Z])[\w-]{16,}(?=\/|$)/g;
// 지도 타일 주소의 z/x/y(/api/buildings · roads · shops · sidewalks/<판>/{z}/{x}/{y}.pbf) — 위치를 안 보내도 보던 자리가 드러난다
const TILE_PATH = /\/\d+\/\d+\/\d+(?=(?:\.\w+)?$)/;   // 끝의 숫자 셋만 — 앞에 판 번호가 붙어도

export const KEEP_DAYS = 7;                   // 오늘이 1일째
export const DAY_BYTES = 512 * 1024;          // 하루 파일 상한
export const TOTAL_BYTES = 3 * 1024 * 1024;   // 전체 상한 — 넘으면 가장 오래된 날부터 지운다
export const SAME_MS = 1000;                  // 이 안에 같은 사건이 또 오면 줄을 늘리지 않고 n 만 센다
export const SEND_BYTES = 900 * 1024;         // 보낼 기록의 크기 상한 — 서버 본문 상한 1 MB 에서 글 · 앱 정보 몫을 남긴다(넘으면 413)
export const SEND_MAX = 5000;                 // 서버가 받는 사건 수 — 넘으면 마지막 것들만
export const GPS_EVERY_MS = 10000;            // gps 는 10초에 한 번까지

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const roundTo = (value: number, digits: number) => Number(value.toFixed(digits));

// 경로 · 주소에서 쿼리와 조각을 뗀다
export const stripQuery = (path: string) => path.split(/[?#]/, 1)[0] ?? '';

function shortText(field: string, value: string, most: number): string {
  let text = value;
  if (field === 'path') text = stripQuery(text).replace(ID_PATH, '$1:id').replace(TILE_PATH, '/:z/:x/:y').replace(LONG_ID, '/:id');
  else if (field === 'msg' || field === 'stack') text = text.replace(QUERY, '');
  if (field === 'stack') text = text.split('\n').slice(0, STACK_LINES).join('\n');
  return text.slice(0, most);
}

// 날 것 → 남길 모양. 모르는 종류 · 시각 없음은 null. 좌표는 ride · gps 에만, gps 는 좌표가 없으면 버린다
export function cleanEvent(raw: unknown): DiagEvent | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const fields = raw as Record<string, unknown>;
  const kind = fields.k;
  const texts = typeof kind === 'string' ? KINDS[kind] : undefined;
  if (typeof kind !== 'string' || !texts || !isNumber(fields.t)) return null;
  const event: DiagEvent = { t: Math.round(fields.t), k: kind };
  for (const [field, most] of Object.entries(texts)) {
    const value = fields[field];
    if (typeof value === 'string' && value) event[field] = shortText(field, value, most);
  }
  for (const field of NUMBERS[kind] ?? []) {
    const value = fields[field];
    if (isNumber(value)) event[field] = Math.round(value);
  }
  if (PLACE_KINDS.includes(kind)) {
    const { lat, lng, acc } = fields;
    if (isNumber(lat) && isNumber(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      event.lat = roundTo(lat, 5);
      event.lng = roundTo(lng, 5);
      if (isNumber(acc) && acc >= 0) event.acc = roundTo(acc, 1);
    } else if (kind === 'gps') {
      return null;
    }
  }
  return event;
}

// 시각 · 수를 뺀 나머지가 같으면 같은 사건
export function sameEvent(left: DiagEvent, right: DiagEvent): boolean {
  const own = (event: DiagEvent) => Object.keys(event).filter(field => field !== 't' && field !== 'n');
  const leftKeys = own(left);
  return leftKeys.length === own(right).length && leftKeys.every(field => left[field] === right[field]);
}

// 앞 줄에 합칠 수 있나(같은 사건이 그 줄의 첫 시각에서 1초 안) — 합치면 n 을 하나 올린다
export function mergeInto(last: DiagEvent | undefined, next: DiagEvent): boolean {
  if (!last || next.t - last.t >= SAME_MS || next.t < last.t || !sameEvent(last, next)) return false;
  last.n = (last.n ?? 1) + 1;
  return true;
}

const pad = (value: number) => String(value).padStart(2, '0');
// 폰 날짜 YYYYMMDD(기기 시간대)
export const dayKey = (ms: number) => {
  const date = new Date(ms);
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
};
export const fileOfDay = (day: string) => `${day}.jsonl`;
export const dayOfFile = (name: string) => (/^(\d{8})\.jsonl$/.exec(name)?.[1] ?? null);

// 날짜 글자 → 달력 날 번호(시간대 · 서머타임과 무관하게 하루씩 센다)
function dayNumber(day: string): number {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(4, 6));
  const date = Number(day.slice(6, 8));
  return Date.UTC(year, month - 1, date) / 86400000;
}

// 지울 날 — 7일 지난 날(오늘이 1일째 · 오늘보다 뒤인 날짜도 시계가 틀렸던 것이니 지운다) + 남은 것의 합이 전체 상한을 넘으면 가장 오래된 날부터. 오늘은 상한 셈으로 지우지 않는다
export function daysToDrop(files: readonly { day: string; bytes: number }[], today: string): string[] {
  const now = dayNumber(today);
  const drop: string[] = [];
  const kept: { day: string; bytes: number }[] = [];
  for (const file of files) {
    const age = now - dayNumber(file.day);
    if (age < 0 || age >= KEEP_DAYS) drop.push(file.day);
    else kept.push(file);
  }
  kept.sort((left, right) => left.day.localeCompare(right.day));
  let total = kept.reduce((sum, file) => sum + file.bytes, 0);
  for (const file of kept) {
    if (total <= TOTAL_BYTES || file.day === today) break;
    drop.push(file.day);
    total -= file.bytes;
  }
  return drop;
}

// 글자의 UTF-8 바이트 수(파일 크기 셈 — 한글은 3바이트)
export function utf8Bytes(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code < 0x10000) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}

// 파일 내용 → 사건 목록(깨진 줄은 건너뛴다 — 쓰다 앱이 꺼졌을 수 있다)
export function parseLines(text: string): DiagEvent[] {
  const events: DiagEvent[] = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    let raw: unknown;
    try { raw = JSON.parse(line); } catch { continue; }   // 깨진 줄
    const event = cleanEvent(raw);
    if (!event) continue;
    const count = (raw as { n?: unknown }).n;
    if (typeof count === 'number' && Number.isInteger(count) && count > 1) event.n = count;
    events.push(event);
  }
  return events;
}

// 좌표가 든 사건이 있나 — 없으면 보내기 화면의 위치 칸을 숨긴다
export const hasPlace = (events: readonly DiagEvent[]) => events.some(event => isNumber(event.lat) && isNumber(event.lng));

// 보낼 목록: 마지막 SEND_MAX 개 · 합쳐 SEND_BYTES 까지(넘으면 오래된 것부터 뺀다). 위치를 같이 보내지 않으면 좌표 칸과 gps 사건을 빼고 보낸다(서버도 한 번 더 버린다)
export function forSending(events: readonly DiagEvent[], location: boolean): DiagEvent[] {
  const picked = (location ? events : withoutPlace(events)).slice(-SEND_MAX);
  let bytes = 2;   // [ ]
  let first = picked.length;
  while (first > 0) {   // 새 것부터 세어 상한을 넘기 전까지 — 오래된 것부터 빠진다
    const size = utf8Bytes(JSON.stringify(picked[first - 1])) + 1;   // 쉼표
    if (bytes + size > SEND_BYTES) break;
    bytes += size;
    first -= 1;
  }
  return picked.slice(first);
}

// 좌표 칸과 gps 사건을 뺀 목록(보낼 때 위치를 고르지 않음 · 위치 동의를 거둠)
export function withoutPlace(events: readonly DiagEvent[]): DiagEvent[] {
  return events.filter(event => event.k !== 'gps').map((event) => {
    if (!PLACE_KINDS.includes(event.k)) return event;
    return Object.fromEntries(Object.entries(event).filter(([field]) => !PLACE_FIELDS.includes(field))) as DiagEvent;
  });
}
