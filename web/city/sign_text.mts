import { PUBLIC_KIND, PUBLIC_MARK_PX } from '../map/building_use.mts';   // 공공 시설 간판 종류 · 왼쪽 표시 칸 폭
// 간판 글자: 한국 상가 간판처럼 업종 이름을 굵은 고딕으로 쓴 글자 묶음 그림(1024 × 1024, 한 채널). 도시 건물 셰이더(buildings.mjs kind 7)가
// 간판마다 낱말 하나를 골라 간판 크기에 맞춰 가운데에 쓴다. 상호(브랜드)는 넣지 않고 업종 이름만(행님 2026-10-22: 한국 간판처럼).
// 칸: 가로 낱말 64개(256 × 40 px, 4열 × 16줄 — 0~39 1층 가로 간판, 40~63 2층 창 간판), 세로 낱말 24개(40 × 256 px, y 656 부터).
// 메인 스레드에서만 만든다(캔버스). 캔버스가 없으면 null — 셰이더는 그때 예전 획 무늬로 쓴다.
export const SIGN_WORDS = {
  fascia: ['치킨', '편의점', '약국', '부동산', '미용실', '노래방', 'PC방', '김밥', '분식', '세탁소', '안경원', '카페', '커피', '떡볶이', '국밥', '순대국', '삼겹살', '갈비', '횟집', '반점',
    '정육점', '마트', '슈퍼마켓', '꽃집', '빵집', '베이커리', '휴대폰', '철물점', '감자탕', '호프', '당구장', '사진관', '문구', '서점', '헤어', '네일', '족발 · 보쌈', '냉면', '칼국수', '부대찌개'],
  upper: ['수학학원', '영어학원', '태권도', '피아노', '치과', '내과', '소아과', '한의원', '정형외과', '피부과', '이비인후과', '공인중개사', '세무회계', '법무사', '필라테스', '헬스',
    '스터디카페', '독서실', '미술학원', '교회', '노래연습장', '당구클럽', '보습학원', '안과'],
  blade: ['치킨', '약국', '노래방', '호프', '당구장', 'PC방', '미용실', '한의원', '치과', '내과', '학원', '태권도', '사우나', '감자탕', '국밥', '카페', '노래연습장', '부동산', '피아노', '헬스', '교회', '안경', '세탁', '분식'],
};
export const SIGN_ATLAS = { size: 1024, hW: 256, hH: 40, hCols: 4, vW: 40, vH: 256, vY: 656 };
const FONT = '"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic","Nanum Gothic",sans-serif';

// → { data: Uint8Array(size²) 글자 진하기, hWidth: Float32Array(64) 가로 낱말 폭(칸 폭 비), vLen: Float32Array(24) 세로 낱말 길이(칸 높이 비) } 또는 null
export function buildSignAtlas():{ data:Uint8Array; hWidth:Float32Array; vLen:Float32Array } | null {
  const A = SIGN_ATLAS, doc = globalThis.document; if (!doc?.createElement) return null;
  const c = doc.createElement('canvas'); c.width = c.height = A.size; const g = c.getContext('2d', { willReadFrequently: true }); if (!g) return null;
  g.fillStyle = '#000'; g.fillRect(0, 0, A.size, A.size); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left';
  const hWidth = new Float32Array(64), vLen = new Float32Array(24), horiz = [...SIGN_WORDS.fascia, ...SIGN_WORDS.upper];
  horiz.forEach((w, i) => {   // 가로: 칸 높이의 80 % 글자, 넘치면 가로로만 줄인다(간판 글씨처럼 장평)
    const x0 = (i % A.hCols) * A.hW, y0 = Math.floor(i / A.hCols) * A.hH, fs = Math.round(A.hH * .8);
    g.font = `900 ${fs}px ${FONT}`; const m = g.measureText(w).width, k = Math.min(1, (A.hW - 8) / m);
    g.save(); g.translate(x0 + 4, y0 + A.hH / 2 + 1); g.scale(k, 1); g.fillText(w, 0, 0); g.restore();
    hWidth[i] = (Math.min(m, A.hW - 8) + 8) / A.hW;
  });
  SIGN_WORDS.blade.forEach((w, i) => {   // 세로: 글자를 위에서 아래로 한 자씩(영문 · 숫자 묶음은 한 자로)
    const chars = w.match(/[A-Za-z0-9]+|./g)!, x0 = i * A.vW, fs = Math.round(A.vW * .8), step = Math.min(fs * 1.08, (A.vH - 8) / chars.length);
    g.font = `900 ${fs}px ${FONT}`; g.textAlign = 'center';
    chars.forEach((ch, j) => { const m = g.measureText(ch).width, k = Math.min(1, (A.vW - 4) / m); g.save(); g.translate(x0 + A.vW / 2, A.vY + 4 + step * (j + .5)); g.scale(k, Math.min(1, step / fs)); g.fillText(ch, 0, 0); g.restore() });
    g.textAlign = 'left'; vLen[i] = (step * chars.length + 8) / A.vH;
  });
  const px = g.getImageData(0, 0, A.size, A.size).data, data = new Uint8Array(A.size * A.size);
  for (let i = 0; i < data.length; i++) data[i] = px[i * 4]!;
  return { data, hWidth, vLen };
}

// 공공 시설 이름 간판 글자(2026-12-13): 낱말 묶음에 없는 이름(「먹골파출소」)을 칸 하나에 그때그때 쓴다. 칸 512 × 40 px, 2열 × 51줄 = 102칸
// (1024 × 2048 한 채널 — buildings.mts 가 GL 마다 텍스처 한 장으로 두고 바뀐 칸만 올린다. 50칸일 때는 한 화면 이름이 최대 110개라 넘칠 때마다 매 프레임 다시 써서 1분에 3.7만 번 · 임시 배열 750 MB 였다 · 2026-12-27). 글자 크기는 가로 간판과 같은 꼴(칸 높이의 80 %)
export const NAME_ATLAS = { size: 1024, height: 2048, W: 512, H: 40, cols: 2, slots: 102 };
export const NAME_KIND = 128;   // u_name 한 칸 = (칸 번호 + 1) + 간판 종류 × 이 값 — 칸 수 + 1 보다 큰 2의 거듭제곱(셰이더가 비트로 나눈다)
// 공공 시설 간판 모습(publicKind 1 경찰 · 2 우체국 · 3 소방 차례): 바탕 · 글자 · 왼쪽 표시 칸 바탕 · 표시 그림 색.
// 근거(2026-12-13 — 위키미디어 공용 간판 사진 · 기관 상징 SVG 색 값):
//  경찰 — 파랑 판 · 흰 글자 · 금색 상징(「Seoul Mapo Police Station Yeonnam Police Box.jpg」 · 「중곡2파출소.jpg」), 색 값은 경찰청 상징 파랑 #0054A6 · 노랑 #FFCB05
//  우체국 — 빨강 판 · 흰 글자 · 왼쪽 흰 칸에 빨강 상징(「서울 시흥동 우체국.jpg」), 색 값은 Korea Post 글자 상징 빨강 #EE2722
//  소방 — 흰 판 · 짙은 글자 · 왼쪽에 빨강 「119」(「Seoul Mapo Fire Station Gongdeok Fire House.jpg」), 짙은 색은 소방청 상징 #3E3A39 · 빨강은 상징 값을 못 찾아 간판 팔레트 기본 빨강 #C8372D
// 표시 그림은 기관 로고를 옮기지 않고 직접 그린 단순 모양(방패와 별 · 봉투 · 「119」 글자)
export const PUBLIC_LOOK = [
  { body: '#0054A6', ink: '#F7F5EE', panel: '#0054A6', mark: '#FFCB05' },
  { body: '#EE2722', ink: '#F7F5EE', panel: '#F7F5EE', mark: '#EE2722' },
  { body: '#F7F5EE', ink: '#3E3A39', panel: '#F7F5EE', mark: '#C8372D' },
];
let nameCanvas:{ g:CanvasRenderingContext2D } | null | undefined;
// 표시 그림(흰색 = 진하기 1) — 칸 x0..x0+w, 높이 H. 셰이더가 표시 칸 안의 진하기를 mark 색으로 칠한다
function drawMark(g:CanvasRenderingContext2D, kind:number, x0:number, w:number, H:number) {
  const cx = x0 + w / 2, cy = H / 2;
  g.save(); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineJoin = 'round';
  if (kind === PUBLIC_KIND.police) {   // 방패 안에 별(빈 칸)
    g.beginPath(); g.moveTo(cx - 13, cy - 15); g.lineTo(cx + 13, cy - 15); g.lineTo(cx + 13, cy - 2); g.quadraticCurveTo(cx + 12, cy + 11, cx, cy + 17); g.quadraticCurveTo(cx - 12, cy + 11, cx - 13, cy - 2); g.closePath(); g.fill();
    g.fillStyle = '#000'; g.beginPath();
    for (let point = 0; point < 10; point++) { const radius = point % 2 ? 3.6 : 8.5, angle = -Math.PI / 2 + point * Math.PI / 5; g.lineTo(cx + radius * Math.cos(angle), cy - 1 + radius * Math.sin(angle)) }
    g.closePath(); g.fill();
  } else if (kind === PUBLIC_KIND.post) {   // 봉투: 테두리 + 접힌 덮개
    g.lineWidth = 3.4; g.strokeRect(cx - 17, cy - 11, 34, 22);
    g.beginPath(); g.moveTo(cx - 16, cy - 10); g.lineTo(cx, cy + 3); g.lineTo(cx + 16, cy - 10); g.stroke();
  } else if (kind === PUBLIC_KIND.fire) {   // 「119」 굵은 글자
    g.font = `900 ${Math.round(H * .8)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const m = g.measureText('119').width, k = Math.min(1, (w - 6) / m); g.translate(cx, cy + 1); g.scale(k, 1); g.fillText('119', 0, 0);
  }
  g.restore();
}
// 이름 하나 → { data: 칸 크기 글자 진하기, width: 쓴 폭(칸 폭 비) } 또는 null(캔버스 없음). kind 가 있으면 왼쪽 PUBLIC_MARK_PX 칸에 표시 그림, 글자는 그 뒤에.
// tracking(글자 높이 비)이 있으면 글자를 하나씩 그만큼 띄워 쓴다(학교 옥상 글자 — SCHOOL_TRACKING)
export function drawNameCell(name:string, kind = 0, tracking = 0):{ data:Uint8Array; width:number } | null {
  const A = NAME_ATLAS;
  if (nameCanvas === undefined) {
    const doc = globalThis.document, c = doc?.createElement ? doc.createElement('canvas') : null; if (c) { c.width = A.W; c.height = A.H }
    const g = c ? c.getContext('2d', { willReadFrequently: true }) : null; nameCanvas = g ? { g } : null;
  }
  if (!nameCanvas) return null;
  const g = nameCanvas.g, fs = Math.round(A.H * .8), mark = PUBLIC_MARK_PX[kind] ?? 0, x0 = mark ? mark + 6 : 4;
  g.fillStyle = '#000'; g.fillRect(0, 0, A.W, A.H);
  if (mark) drawMark(g, kind, 0, mark, A.H);
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = `900 ${fs}px ${FONT}`;
  const chars = [...name], gap = tracking * fs, m = g.measureText(name).width + gap * Math.max(0, chars.length - 1), k = Math.min(1, (A.W - x0 - 4) / m);   // 넘치면 가로로만 줄인다(간판 글씨처럼 장평)
  g.save(); g.translate(x0, A.H / 2 + 1); g.scale(k, 1);
  if (gap) { let at = 0; for (const ch of chars) { g.fillText(ch, at, 0); at += g.measureText(ch).width + gap } } else g.fillText(name, 0, 0);
  g.restore();
  const px = g.getImageData(0, 0, A.W, A.H).data, data = new Uint8Array(A.W * A.H);
  for (let i = 0; i < data.length; i++) data[i] = px[i * 4]!;
  return { data, width: (Math.min(m, A.W - x0 - 4) + x0 + 4) / A.W };
}

// 이름 → 글자 그림 칸 나눠 주기(그리기와 떼어 시험한다). 타일 하나를 그릴 때마다 차례(turn)를 하나 올리고, 그 차례에 쓴 칸은 비우지 않는다.
// 칸이 차면 지금 차례에 안 쓴 칸 중 가장 오래 안 쓴 것을 다시 쓴다 — 앞 타일의 그리기 명령은 이미 냈으니(GL 명령 차례) 바꿔 올려도 그 타일은 옛 글자로
// 그려진다. 그래서 한 장에 보이는 이름이 칸 수보다 많아도 타일 하나(이름 31개까지)만 칸 안에 들면 모두 글자가 나온다
export class NameSlots {
  slot = new Map<string, number>(); name:(string | null)[]; used:Int32Array; turn = 0;
  constructor(count:number) { this.name = new Array<string | null>(count).fill(null); this.used = new Int32Array(count).fill(-1) }
  next() { this.turn++ }
  // 칸 번호(-1 = 이번 차례에 칸이 다 쓰임)와 새로 받은 칸인가(새 칸이면 글자를 다시 그려 올린다)
  take(name:string):{ slot:number; fresh:boolean } {
    const had = this.slot.get(name);
    if (had !== undefined) { this.used[had] = this.turn; return { slot: had, fresh: false } }
    let best = -1; for (let i = 0; i < this.used.length; i++) if (this.used[i]! < this.turn && (best < 0 || this.used[i]! < this.used[best]!)) best = i;
    if (best < 0) return { slot: -1, fresh: false };
    const old = this.name[best]; if (old != null) this.slot.delete(old);
    this.name[best] = name; this.slot.set(name, best); this.used[best] = this.turn;
    return { slot: best, fresh: true };
  }
}
