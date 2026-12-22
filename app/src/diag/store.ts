// 폰 진단 기록 쌓기(계획서 20261222 「공통 스펙」 2절): 하루 파일 하나(앱 캐시 폴더 diag/YYYYMMDD.jsonl · 폰 날짜)에 덧붙인다.
// 캐시 폴더인 까닭: 좌표가 든 기록이 기기 백업에 실리지 않게 — iOS Library/Caches · Android cacheDir 는 백업 대상이 아니다(expo-file-system 58 에는 백업 제외 표시가 없다).
// 저장 공간이 모자라면 OS 가 지울 수 있지만 진단 기록이라 괜찮다.
// 7일 지난 날은 앱 켤 때 · 날짜 바뀔 때 지우고, 하루 512 KB · 전체 3 MB 를 넘지 않게 한다(규칙 rules.ts). 기록은 사용자가 보낼 때만 나간다 — 여기는 쌓고 읽기만.
// 파일은 expo-file-system(SDK 58 짝 · writeSync append). 모듈이 없는 옛 빌드도 Metro 로 새 JS 를 받으니 정적 import 하면 앱이 죽는다(phoneState.ts 와 같은 까닭)
// — 있는지 보고 나서 불러오고, 없으면 메모리에만 쌓는다(앱을 끄면 사라진다).
// 쓰기는 몇 초마다 모아서(diagFlush) — 사건마다 파일을 열지 않는다. 오류로 앱이 죽기 직전에는 그 자리에서 바로 쓴다(동기 쓰기라 끝까지 간다).
import { requireOptionalNativeModule } from 'expo';
import { DAY_BYTES, SAME_MS, SEND_MAX, TOTAL_BYTES, cleanEvent, dayKey, dayOfFile, daysToDrop, fileOfDay, mergeInto, parseLines, utf8Bytes, withoutPlace, type DiagEvent, type DiagValue } from './rules';

type FileSystem = typeof import('expo-file-system');
type Folder = InstanceType<FileSystem['Directory']>;

let fileSystem: FileSystem | null | undefined;   // undefined = 아직 안 불러옴 · null = 없는 빌드
let folder: Folder | null = null;
let today = '';          // 지금 쓰는 날
let todayBytes = 0;      // 그 날 파일 크기(쓴 만큼 더한다)
let otherBytes = 0;      // 오늘 아닌 날 파일 크기 합(지운 뒤)
let pending: DiagEvent[] = [];   // 아직 파일에 안 쓴 것(파일이 없으면 이것이 기록 전부)
const OWNER_FILE = 'owner';      // 기록 주인(회원 번호 · 비회원 null) — 날짜 파일이 아니라 지우기 · 읽기에 안 섞인다
let owner: number | null | 'unknown' | undefined;   // undefined = 아직 안 읽음 · unknown = 적힌 주인이 없음(이 규칙 전 기록)

async function loadFileSystem(): Promise<FileSystem | null> {
  if (fileSystem !== undefined) return fileSystem;
  fileSystem = requireOptionalNativeModule('FileSystem') ? await import('expo-file-system') : null;
  return fileSystem;
}

function dayFiles(): { day: string; bytes: number; remove(): void }[] {
  if (!folder || !fileSystem) return [];
  const { File } = fileSystem;
  return folder.list().flatMap((entry) => {
    const day = entry instanceof File ? dayOfFile(entry.name) : null;
    return day ? [{ day, bytes: entry.size ?? 0, remove: () => entry.delete() }] : [];
  });
}

// 7일 지난 날 · 전체 상한 넘친 오래된 날을 지우고 오늘 파일 크기를 다시 잰다
function prune(now: number): void {
  today = dayKey(now);
  const files = dayFiles();
  const drop = new Set(daysToDrop(files, today));
  for (const file of files) {
    if (drop.has(file.day)) {
      try { file.remove(); } catch { /* 다음 차례에 다시 */ }
    }
  }
  const kept = files.filter(file => !drop.has(file.day));
  todayBytes = kept.find(file => file.day === today)?.bytes ?? 0;
  otherBytes = kept.reduce((sum, file) => sum + file.bytes, 0) - todayBytes;
}

// 기록 시작(앱 켤 때 한 번). 파일을 못 쓰는 빌드면 메모리만 쓴다
export async function openDiagStore(now: number = Date.now()): Promise<void> {
  const system = await loadFileSystem();
  if (!system || folder) return;
  try {
    const place = new system.Directory(system.Paths.cache, 'diag');
    if (!place.exists) place.create({ intermediates: true });
    const old = new system.Directory(system.Paths.document, 'diag');   // 처음 개발 빌드가 쓰던 자리(백업 대상) — 남아 있으면 지운다
    if (old.exists) old.delete();
    folder = place;
    prune(now);
  } catch {
    folder = null;   // 폴더를 못 만듦 — 메모리만
  }
}

// 사건 하나를 적는다(시각은 지금). 모르는 종류 · 칸은 버리고, 1초 안의 같은 사건은 앞 줄의 수 n 만 올린다
export function diag(fields: { k: string; [field: string]: DiagValue | undefined }, now: number = Date.now()): void {
  const event = cleanEvent({ ...fields, t: now });
  if (!event || mergeInto(pending.at(-1), event)) return;
  pending.push(event);
  if (pending.length > SEND_MAX) pending = pending.slice(-SEND_MAX);   // 파일이 없거나 오래 못 썼을 때 메모리가 끝없이 늘지 않게
}

// 모아 둔 것을 파일에 덧붙인다. all 이 아니면 막 적은(1초 안) 마지막 줄은 남겨 두어 되풀이를 더 셀 수 있게 한다
export function diagFlush(now: number = Date.now(), all = false): void {
  if (!folder || !fileSystem) return;
  const last = pending.at(-1);
  const hold = !all && last && now - last.t < SAME_MS ? 1 : 0;
  const ready = pending.slice(0, pending.length - hold);
  if (!ready.length) return;
  pending = pending.slice(ready.length);
  if (dayKey(now) !== today) {
    try { prune(now); } catch { today = dayKey(now); }   // 날짜가 바뀌었다 — 7일 지난 날 지우기(못 지우면 다음 앱 켤 때)
  }
  let lines = '';
  let bytes = 0;
  for (const event of ready) {
    if (dayKey(event.t) !== today) continue;   // 어제 사건이 자정 넘어 쓰이는 경우 — 버린다(몇 초 치)
    const line = `${JSON.stringify(event)}\n`;
    const size = utf8Bytes(line);
    if (todayBytes + bytes + size > DAY_BYTES) break;   // 하루 상한 — 오늘은 더 안 쓴다
    lines += line;
    bytes += size;
  }
  if (!lines) return;
  try {
    const file = new fileSystem.File(folder, fileOfDay(today));
    if (!file.exists) file.create();
    file.writeSync(lines, { append: true });
    todayBytes += bytes;
    if (otherBytes + todayBytes > TOTAL_BYTES) prune(now);   // 전체 상한 — 가장 오래된 날부터 지운다
  } catch { /* 이번 몫은 버린다 — 기록 때문에 앱이 멈추지 않게 */ }
}

// 쌓인 기록 전부(오래된 날부터 · 마지막 SEND_MAX 개). 보내기 화면이 읽는다
export async function readDiag(now: number = Date.now()): Promise<DiagEvent[]> {
  diagFlush(now, true);
  if (!folder) return pending.slice(-SEND_MAX);
  let files: ReturnType<typeof dayFiles> = [];
  try {
    files = dayFiles().sort((left, right) => left.day.localeCompare(right.day));
  } catch { /* 폴더를 못 읽음 — 메모리에 남은 것만 */ }
  const events: DiagEvent[] = [];
  for (const file of files) {
    try {
      events.push(...parseLines(new (fileSystem as FileSystem).File(folder, fileOfDay(file.day)).textSync()));
    } catch { /* 못 읽은 날은 건너뛴다 */ }
  }
  events.push(...pending);
  return events.slice(-SEND_MAX);
}

function readOwner(): number | null | 'unknown' {
  if (!folder || !fileSystem) return null;   // 메모리만 — 이번에 켠 뒤 것뿐이다
  try {
    const file = new fileSystem.File(folder, OWNER_FILE);
    if (!file.exists) return 'unknown';
    const value: unknown = JSON.parse(file.textSync());
    return typeof value === 'number' ? value : null;
  } catch {
    return 'unknown';
  }
}

// 기록 주인 맞추기(지난 장소 placeHistory.ts 와 같은 규칙): 회원 기록이 다른 회원 · 비회원에게 넘어가면 비운다(비회원 기록은 로그인한 회원이 이어 갖는다).
// 로그아웃 알림만으로는 모자라다 — 저장된 토큰이 이미 만료된 채 켜면 loading → out 이라 whenSignedOut 이 불리지 않는다. 비웠으면 true
export function setDiagOwner(member: number | null, now: number = Date.now()): boolean {
  if (fileSystem === undefined) return false;   // 아직 저장소를 안 열었다 — 연 뒤 다시 부른다
  owner ??= readOwner();
  if (owner === member) return false;
  const cleared = owner !== null;   // 다른 회원 · 주인 모르는 기록
  if (cleared) clearDiag(now);
  owner = member;
  if (folder && fileSystem) {
    try {
      const file = new fileSystem.File(folder, OWNER_FILE);
      if (!file.exists) file.create();
      file.writeSync(JSON.stringify(member));
    } catch { /* 못 적으면 다음에 켤 때 한 번 더 비운다 */ }
  }
  return cleared;
}

// 위치 동의를 거둠 — 쌓인 기록에서 좌표 칸과 gps 줄을 지운다(파일은 고쳐 다시 쓴다)
export function forgetDiagPlaces(now: number = Date.now()): void {
  pending = withoutPlace(pending);
  diagFlush(now, true);
  if (!folder || !fileSystem) return;
  try {
    for (const file of dayFiles()) {
      const target = new fileSystem.File(folder, fileOfDay(file.day));
      const events = parseLines(target.textSync());
      const kept = withoutPlace(events);
      const changed = kept.length !== events.length || kept.some((event, index) => event !== events[index]);
      if (changed) target.writeSync(kept.map(event => `${JSON.stringify(event)}\n`).join(''));
    }
    prune(now);   // 줄어든 크기를 다시 잰다
  } catch { /* 못 고친 날은 7일 뒤 지워진다 */ }
}

// 로그아웃 · 탈퇴 · 로그인 만료 — 쌓인 기록을 모두 비운다(뒤에 이 폰을 쓰는 사람의 신고에 앞 사람 기록이 실리지 않게)
export function clearDiag(now: number = Date.now()): void {
  pending = [];
  if (!folder || !fileSystem) return;
  try {
    for (const file of dayFiles()) file.remove();
  } catch { /* 남은 날은 7일 뒤 지워진다 */ }
  today = dayKey(now);
  todayBytes = 0;
  otherBytes = 0;
}
