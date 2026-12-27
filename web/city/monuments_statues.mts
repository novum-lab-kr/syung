// 광화문광장 동상 둘(이순신 장군 · 세종대왕)을 곡면 메시로 짓는다(monument_curves.mts). 구역 파일 monuments_gyeongbok.mts 가 부른다(지연 로드).
// 방향 · 규칙: 모델 좌표는 동(+x) · 북(+y), 두 동상 모두 남쪽(−y)을 본다(OSM direction 180°). 높이는 받침 윗면을 0 으로 쓰다 w.dz 로 올린다.
// 모양은 사진(Wikimedia Commons)으로 맞췄다(2026-12-27 사진을 나란히 놓고 윤곽 · 자세를 다시 맞춤) — 얼굴 · 갑옷 문양 · 의자 조각 · 새김 글자 · 사진에 안 보이는 뒷면은 단순하게 둔다. 값마다 "근사"는 사진 비례로 맞춘 값이다.
import { MeshWriter, K } from './monument_parts.mts';
import type { V3 } from './monument_parts.mts';
import { body, ellipsoid, tube, loft, rotate, torus, bowl, cup } from './monument_curves.mts';
import type { Knot, Pose } from './monument_curves.mts';

// 자세가 든 상자(책 · 판): 가운데 · 반크기 · 자세 — 곡면이 아닌 판은 이 상자로
function slab(w:MeshWriter, center:V3, half:V3, kind:number, pose:Pose):void {
  const P = (x:number, y:number, z:number):V3 => { const p = rotate([x * half[0], y * half[1], z * half[2]], pose); return [center[0] + p[0], center[1] + p[1], center[2] + p[2]] };
  const N = (x:number, y:number, z:number):V3 => rotate([x, y, z], pose);
  for (const [axis, sign] of [[0, -1], [0, 1], [1, -1], [1, 1], [2, -1], [2, 1]] as const) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3, at = (a:number, b:number):V3 => { const c = [0, 0, 0]; c[axis] = sign; c[u] = a; c[v] = b; return P(c[0]!, c[1]!, c[2]!) };
    const n = [0, 0, 0]; n[axis] = sign;
    w.quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), kind, N(n[0]!, n[1]!, n[2]!));
  }
}

// ── 이순신 장군 동상 ──────────────────────────────────────────────────────────────────────────────────────────
// 근거: 동상 6.5 m · 받침 10.5 m, 오른손에 칼, 앞에 거북선 모형과 군용 북 모형 둘, 2010 보수로 청동색과 녹색을 섞은 색, 1968 김세중 작(위키백과 「Statue of Admiral Yi Sun-sin」 — 거북선 모형 · 북 모형 둘을 적은 문장). 방향 남쪽(OSM node 2653074012).
// 옆의 12·23 분수는 물이라 그리지 않는다. 모습: Commons 「Statuo de Yi Sunshin」(CC BY-SA 4.0 — 남서쪽 앞) · 「Yi Sun-sin 4」(CC0 — 정면) · 「Seoul centre 076」(CC BY-SA 3.0 — 북서쪽 뒤) —
// 오른손(서쪽)이 가슴 높이에서 쥔 비스듬한 긴 칼(위 끝은 투구 옆 바깥 · 아래 끝은 오른발 옆 받침) · 허리를 짚어 팔꿈치가 밖으로 나온 왼팔 · 아래로 퍼지는 긴 갑옷 자락과 벌린 두 발 · 등 뒤 긴 자락 ·
// 투구 꼭대기의 세 갈래 장식 · 어깨까지 덮는 목가리개. 받침은 땅에서 꼭대기까지 한 덩어리로 위로 살짝 좁아지는 돌기둥이고 옆 · 뒤는 곧은 면, 앞(남쪽)만 아래에서 곡선으로 벌어져 기둥 폭의 앞 턱이 된다(「Seoul centre 076」 · 「Seoul centere 02」). 거북선은 그 앞 턱 위 · 북 둘은 양옆 땅에 놓인다.
// 받침 · 대 · 거북선 · 북의 가로 · 세로와 자리는 사진 비례로 맞춘 값(근사) — 새김 글자 · 부조 · 얼굴 세부 · 갑옷 문양은 그리지 않는다.
const YI = { shaftTop: 10.5, plinth: .5, block: 2.2 };
export function buildYiSunsin(w:MeshWriter):void {
  const z0 = YI.shaftTop, zk = YI.block;
  // 받침: 낮은 두 단 + 석주(옆 · 뒤는 곧게 좁아지고 앞만 아래에서 곡선으로 벌어져 앞 턱이 된다) + 머리 판석
  w.box(-5.2, 5.2, -5.2, 5.2, 0, .3, K.stone, { bottom: true });
  w.box(-4.2, 4.2, -4.2, 4.2, .3, YI.plinth, K.stone, { bottom: true });
  // 석주 토막: [높이, 앞면 y] — 옆 반폭(1.9 → 1.6) · 뒷면(1.55 → 1.35)은 높이에 따라 곧게 좁아진다. 앞 턱(y −3.7)에서 세 토막으로 곡선을 흉내 낸다(근사)
  const shaftZ0 = YI.plinth, shaftZ1 = z0 - .3;
  const ring = (z:number, front:number):V3[] => { const t = (z - shaftZ0) / (shaftZ1 - shaftZ0), hx = 1.9 - .3 * t, back = 1.55 - .2 * t; return [[-hx, front, z], [hx, front, z], [hx, back, z], [-hx, back, z]] };
  const courses:[number, number, number, number][] = [[shaftZ0, -3.7, zk, -3.7], [zk, -2.3, zk + .5, -1.85], [zk + .5, -1.85, zk + 1.3, -1.6], [zk + 1.3, -1.6, shaftZ1, -1.35]];
  // 앞면 법선: 그 높이에 닿는 벌어지는 토막들의 기울기(앞으로 나온 길이 ÷ 높이) 평균 × FLARE_TILT 만큼만 위로 눕힌다. 앞 턱의 곧은 면은 눕히지 않는다
  const FLARE_TILT = .3;
  const frontNormal = (z:number, front:number):V3 => {
    if (front === -3.7) return [0, -1, 0];
    const slopes = courses.filter(([lowZ, lowFront, highZ]) => lowFront !== -3.7 && (lowZ === z || highZ === z)).map(([lowZ, lowFront, highZ, highFront]) => (highFront - lowFront) / (highZ - lowZ));
    const lean = FLARE_TILT * slopes.reduce((sum, slope) => sum + slope, 0) / slopes.length, len = Math.hypot(1, lean);
    return [0, -1 / len, lean / len];
  };
  for (const [za, fa, zb, fb] of courses) {
    const low = ring(za, fa), high = ring(zb, fb);
    // 앞면: 벌어지는 토막은 면 법선이 위로 누워 해를 정면으로 받아 흰 띠처럼 튄다 — 토막 경계마다 법선을 주어 매끈하게 잇고, 누운 정도는 줄여(FLARE_TILT) 곧은 석주 면의 밝기로 이어지게 한다
    const na = frontNormal(za, fa), nb = frontNormal(zb, fb);
    w.triN(low[0]!, low[1]!, high[1]!, na, na, nb, K.stone); w.triN(low[0]!, high[1]!, high[0]!, na, nb, nb, K.stone);
    w.quad(low[2]!, low[3]!, high[3]!, high[2]!, K.stone, [0, 1, 0]);
    w.quad(low[3]!, low[0]!, high[0]!, high[3]!, K.stone, [-1, 0, 0]); w.quad(low[1]!, low[2]!, high[2]!, high[1]!, K.stone, [1, 0, 0]);
    if (za === shaftZ0) w.quad(high[0]!, high[1]!, high[2]!, high[3]!, K.stone, [0, 0, 1]);   // 앞 턱 윗면
  }
  w.box(-1.8, 1.8, -1.5, 1.5, z0 - .3, z0, K.stone, { bottom: true });
  // 대의 앞 턱 위: 거북선 모형(선체 + 둥근 등판 + 용머리 + 등판 위 장대) — 크기 · 자리는 근사
  const sy = -3.0, sz = zk;
  w.frustum(0, sy, .34, .8, sz, .52, .98, sz + .32, K.bronze, { bottom: true });   // 선체: 아래가 좁고 위가 벌어진 배
  w.frustum(0, sy, .5, .92, sz + .32, .3, .6, sz + .68, K.bronze, { bottom: true });   // 등판: 낮게 덮은 거북 등딱지
  tube(w, [[0, sy, sz + .66, .04, .04], [0, sy, sz + 1.0, .03, .03]], K.bronze, { sides: 6, steps: 2, cap: 1 });   // 등판 위 장대
  tube(w, [[0, sy - .95, sz + .3, .09, .09], [0, sy - 1.12, sz + .46, .09, .09], [0, sy - 1.24, sz + .6, .1, .12]], K.bronze, { sides: 8, cap: 2 });   // 뱃머리 용머리
  // 양옆 땅: 군용 북 모형 둘(가로 통 + 가죽 면 + 받침)
  for (const x of [-3.4, 3.4]) {
    const dy = -3.0, dz = YI.plinth;
    w.box(x - .5, x + .5, dy - .18, dy + .18, dz, dz + .22, K.stone, { bottom: true });   // 북 받침
    tube(w, [[x - .42, dy, dz + .72, .34, .34], [x, dy, dz + .72, .46, .46], [x + .42, dy, dz + .72, .34, .34]], K.bronze, { sides: 16, steps: 8, cap: 0 });   // 가로 통
    for (const side of [-1, 1]) tube(w, [[x + side * .44, dy, dz + .72, .35, .35], [x + side * .48, dy, dz + .72, .35, .35]], K.trim, { sides: 16, steps: 1, cap: 0 });   // 가죽 면
  }
  w.dz = z0;
  // 긴 갑옷: 아래로 크게 퍼지는 자락(세로 가닥 · 가로 단 · 앞 트임) → 허리 → 가슴 → 어깨 → 목
  const fold = (v:number, u:number) => {
    const tier = ((v * 4) % 1) * .07 * (1 - v), groove = -.09 * Math.exp(-(((u - .75) / .028) ** 2)) * (1 - v * .6), panel = .035 * Math.sin(u * Math.PI * 2 * 5) * (1 - v) ** 1.2;
    return v < .62 ? tier + groove + panel : 0;
  };
  body(w, [[0, 0, .22, 1.4, .98], [0, 0, 1.0, 1.22, .86], [0, 0, 2.0, .94, .66], [0, 0, 2.75, .68, .52], [0, 0, 3.08, .62, .48], [0, 0, 3.6, .8, .52], [0, 0, 4.15, .98, .55], [0, 0, 4.5, .8, .46], [0, 0, 4.72, .3, .28]], K.bronze, { cols: 32, rows: 36, fold });
  body(w, [[0, 0, 2.9, .7, .56], [0, 0, 3.1, .7, .56]], K.bronze, { cols: 28, rows: 2 });   // 허리띠
  body(w, [[0, .42, 2.0, .6, .32], [0, .38, 3.0, .66, .4], [0, .2, 4.2, .76, .42]], K.bronze, { cols: 20, rows: 8 });   // 등 뒤 자락: 어깨에서 엉덩이 높이까지만 — 그 아래로는 갑옷 자락이 보인다(뒤 사진)
  for (const x of [-.62, .62]) ellipsoid(w, [x, -.72, .13], [.3, .62, .18], K.bronze, { yaw: x * .35 }, [6, 10]);   // 벌려 선 두 발(앞코가 나온다)
  // 어깨 갑(넓게 덮고 끝이 아래로 처진다) · 옷깃
  for (const side of [-1, 1]) ellipsoid(w, [side * 1.04, 0, 4.4], [.56, .46, .28], K.bronze, { roll: side * .45 }, [8, 14]);
  ellipsoid(w, [0, -.04, 4.66], [.44, .36, .13], K.bronze, {}, [6, 12]);
  // 장검: 아래 끝은 오른발 옆 받침, 위 끝은 투구 옆 바깥 — 비스듬히 세워 오른손이 가슴 높이에서 쥔다. 납작하고 굵은 칼집 · 코등이 · 자루 · 자루 머리
  const tip:V3 = [-.98, -.72, .08], pommel:V3 = [-1.8, -.86, 5.34];
  const on = (t:number, rx:number, ry:number):Knot => [tip[0] + (pommel[0] - tip[0]) * t, tip[1] + (pommel[1] - tip[1]) * t, tip[2] + (pommel[2] - tip[2]) * t, rx, ry];
  tube(w, [on(0, .07, .12), on(.08, .085, .15), on(.6, .09, .16), on(.8, .085, .14)], K.bronze, { sides: 10, steps: 10, cap: 1 });   // 칼집
  tube(w, [on(.83, .07, .07), on(.92, .085, .085), on(.985, .075, .075)], K.bronze, { sides: 10, steps: 4, cap: 2 });   // 자루
  ellipsoid(w, [on(.815, 0, 0)[0], on(.815, 0, 0)[1], on(.815, 0, 0)[2]], [.34, .14, .07], K.bronze, { roll: -.15 }, [6, 12]);   // 큰 코등이
  ellipsoid(w, [pommel[0], pommel[1], pommel[2]], [.1, .1, .09], K.bronze, {}, [6, 8]);   // 자루 머리
  // 오른팔(서쪽): 팔꿈치가 밖 · 아래로 내려갔다가 아래팔이 앞으로 올라 칼집을 쥔다
  const grip = on(.715, 0, 0);
  tube(w, [[-1.0, 0, 4.28, .34, .34], [-1.48, .02, 3.82, .32, .32], [-1.66, -.12, 3.5, .3, .29], [-1.62, -.5, 3.68, .23, .22], [grip[0], grip[1] + .1, grip[2], .17, .17]], K.bronze, { sides: 12 });
  ellipsoid(w, [grip[0], grip[1], grip[2]], [.22, .21, .2], K.bronze, {}, [6, 10]);   // 칼 쥔 주먹
  // 왼팔(동쪽): 팔꿈치를 크게 밖으로 내밀고 손은 허리를 짚는다
  tube(w, [[1.0, 0, 4.28, .34, .34], [1.55, .04, 4.02, .32, .32], [1.86, .04, 3.72, .3, .3], [1.45, -.16, 3.38, .24, .23], [.88, -.3, 3.2, .17, .17]], K.bronze, { sides: 12 });
  ellipsoid(w, [.8, -.32, 3.18], [.2, .18, .17], K.bronze, {}, [6, 10]);
  // 머리: 얼굴(단순한 타원) · 수염 · 투구(둥근 본체 + 챙 + 세 갈래 꼭지) · 어깨까지 벌어지는 목가리개
  ellipsoid(w, [0, -.1, 5.1], [.33, .32, .4], K.bronze, {}, [10, 14]);
  ellipsoid(w, [0, -.4, 5.1], [.05, .07, .11], K.bronze, { pitch: .15 }, [5, 8]);   // 코
  tube(w, [[0, -.3, 4.86, .17, .07], [0, -.38, 4.66, .11, .05], [0, -.42, 4.5, .04, .03]], K.bronze, { sides: 8, steps: 6, cap: 1 });   // 가슴으로 내려오는 수염
  body(w, [[0, .02, 5.3, .5, .5], [0, .02, 5.4, .44, .46], [0, .02, 5.68, .39, .41], [0, .02, 5.9, .26, .28], [0, .02, 6.04, .1, .1]], K.bronze, { cols: 20, rows: 14 });   // 본체(챙에서 위로 둥글게 모인다)
  ellipsoid(w, [0, .02, 6.05], [.1, .1, .07], K.bronze, {}, [4, 8]);   // 꼭지 밑동
  tube(w, [[0, .02, 6.02, .045, .045], [0, .02, 6.26, .035, .035], [0, .02, 6.47, .02, .02]], K.bronze, { sides: 6, steps: 4, cap: 1 });   // 가운데 갈래
  for (const side of [-1, 1]) tube(w, [[0, .02, 6.12, .03, .03], [side * .12, .02, 6.2, .028, .028], [side * .13, .02, 6.38, .018, .018]], K.bronze, { sides: 6, steps: 4, cap: 1 });   // 옆 갈래 둘(밖으로 벌어졌다 위로)
  // 목가리개: 뒤와 옆을 덮으며 어깨까지 벌어지는 부채꼴(열린 면 — 뒤쪽 반원)
  loft(w, 6, 12, (v, u) => { const theta = u * Math.PI, flare = 1 + (1 - v) ** 1.4 * .85; return [Math.cos(theta) * .46 * flare, Math.sin(theta) * .44 * (1 + (1 - v) * .45) + .02, 4.62 + v * .74] }, K.bronze, { closed: false });
  w.dz = 0;
}

// ── 세종대왕 동상 ─────────────────────────────────────────────────────────────────────────────────────────────
// 근거(공식): 서울미래유산 「세종로 세종대왕 동상」(futureheritage.seoul.go.kr htNo=393) — 동상 높이 6.2 m · 폭 4.3 m · 기단 높이 4.2 m · 총 10.4 m, 남쪽을 향한 좌상, 앞에 혼천의 · 측우기 · 해시계(앙부일구), 뒤에 집현전학사도 부조. 2009-10 건립, 김영원 작.
// 모습: Commons 「Statue of King Sejong」(CC BY-SA 2.0 — 정면) · 「King sejong the great gwanghwamun square police-859145」(CC0 — 밤 · 남서쪽 아래 · 받침) —
// 오른손(서쪽)은 가슴~턱 높이에서 앞 · 바깥으로 내민 편 손이고 손목에서 큰 소매가 늘어진다 · 왼손(동쪽)은 허리 높이에서 크게 펼친 책을 받친다(안쪽이 낮고 책등이 높다) ·
// 무릎에서 발판까지 곤룡포가 한 덩어리로 넓게 내려오고 밑단에서 두 발끝만 나온다 · 의자는 아래 몸 + 가로 띠 + 팔걸이 벽이고 팔걸이 앞 끝에서 용머리가 바깥 · 앞으로 나온다 · 등받이는 팔걸이보다 조금 높다 ·
// 익선관은 앞이 낮고 뒤가 높은 두 단 + 꼭대기 뒤의 작은 두 날개 · 수염은 아래로 뾰족 · 머리는 턱 ~ 관 끝 약 1.4 m(정면 사진에서 전체 높이의 약 23%).
// 의자 조각 · 곤룡포 용 무늬 · 얼굴 세부 · 한글 새김 · 뒤 부조 · 사진에 안 보이는 뒷면은 그리지 않는다. 기단의 가로 · 세로(아래 8.5 × 6.2 → 위 5.4 × 4.2 m)와 앞 모형의 크기는 사진 비례(근사).
const SEJONG = { baseTop: 4.2, total: 10.4 };
export function buildSejong(w:MeshWriter):void {
  const zb = SEJONG.baseTop, G = K.gilt;
  w.frustum(0, 0, 4.25, 3.1, 0, 2.7, 2.1, zb, K.stone, { bottom: true });
  // 앞 땅의 모형 셋(받침 위): 앙부일구(오목한 그릇 + 비스듬한 바늘) · 측우기(속 빈 원통) · 혼천의(열린 고리 셋 + 가운데 공) — 크기 · 자리는 근사
  for (const [x, kind] of [[-3.2, 0], [0, 1], [3.2, 2]] as const) {
    const y = -5.4;
    w.box(x - .55, x + .55, y - .55, y + .55, 0, .85, K.stone, { bottom: true });
    if (kind === 0) {
      bowl(w, [x, y, 1.45], .55, .07, G, [6, 20]);   // 오목한 그릇(가장자리 높이 1.45)
      tube(w, [[x - .02, y + .3, 1.42, .025, .025], [x - .02, y - .02, 1.07, .025, .025], [x - .02, y - .3, 1.0, .025, .025]], G, { sides: 6, steps: 4, cap: 1 });   // 그릇 안을 가로지르는 바늘(근사)
    } else if (kind === 1) {
      cup(w, [x, y, .85], .27, .045, .7, G, 20);   // 위가 뚫린 통(마개 없음 · 안쪽 바닥이 보인다)
    } else {
      ellipsoid(w, [x, y, 1.5], [.14, .14, .14], G, {}, [6, 10]);
      torus(w, [x, y, 1.5], .46, .028, G, {}, [4, 24]);   // 적도 고리
      torus(w, [x, y, 1.5], .42, .028, G, { pitch: Math.PI / 2 }, [4, 24]);   // 자오 고리
      torus(w, [x, y, 1.5], .38, .028, G, { pitch: Math.PI / 2, yaw: Math.PI / 2 }, [4, 24]);   // 또 하나의 자오 고리
      torus(w, [x, y, 1.5], .5, .03, G, { roll: .6 }, [4, 24]);   // 기운 고리
    }
  }
  w.dz = zb;
  // 의자: 발판(앞에 무늬 판 넷) · 아래 몸 · 가로 띠 · 팔걸이 벽(앞 끝에 바깥으로 나온 용머리) · 등받이 — 조각은 그리지 않고 판 형태로 단순화한다
  w.box(-1.45, 1.45, -2.25, -1.1, 0, .8, G, { bottom: true });
  for (const x of [-1.05, -.35, .35, 1.05]) w.box(x - .29, x + .29, -2.3, -2.25, .12, .68, G, {});
  w.box(-2.15, 2.15, -1.1, 1.4, 0, 2.15, G, { bottom: true });
  w.box(-2.2, 2.2, -1.15, 1.4, 2.15, 2.3, G, { bottom: true });   // 가로 띠
  for (const side of [-1, 1]) {
    w.box(Math.min(side * 1.72, side * 2.1), Math.max(side * 1.72, side * 2.1), -1.05, 1.4, 2.3, 3.4, G, {});   // 팔걸이 벽
    w.box(Math.min(side * 1.66, side * 2.16), Math.max(side * 1.66, side * 2.16), -1.12, 1.4, 3.4, 3.55, G, { bottom: true });   // 팔걸이
    tube(w, [[side * 1.98, -1.05, 3.5, .1, .1], [side * 2.12, -1.3, 3.54, .1, .1], [side * 2.2, -1.46, 3.5, .12, .12]], G, { sides: 8, cap: 2 });   // 용머리 목(바깥 · 앞으로)
    ellipsoid(w, [side * 2.21, -1.56, 3.5], [.15, .21, .14], G, { yaw: side * .4 }, [6, 10]);   // 용머리(근사: 둥근 머리)
  }
  w.box(-2.1, 2.1, 1.0, 1.4, 2.3, 3.55, G, {});   // 등받이
  w.frustum(0, 1.2, 2.1, .2, 3.55, 1.5, .2, 3.82, G, {});   // 등받이 머리(양 모서리가 깎였다)
  // 곤룡포: 무릎에서 발판 위까지 한 덩어리로 넓게 내려와 밑단이 퍼진다(세로 주름 · 가운데 여밈) → 몸통은 허리띠에서 조이고 어깨에서 넓어진다
  const drape = (v:number, u:number) => .04 * Math.sin(u * Math.PI * 2 * 11 + v * 1.5) * (1 - v) ** 1.2 - .05 * Math.exp(-(((u - .75) / .02) ** 2)) * (1 - v);
  body(w, [[0, -1.08, .8, 1.7, 1.14], [0, -1.08, 1.5, 1.64, 1.1], [0, -1.02, 2.3, 1.45, 1.02], [0, -.9, 2.8, 1.28, .95], [0, -.78, 3.02, 1.0, .8]], G, { cols: 40, rows: 20, fold: drape });   // 무릎 · 앞으로 흘러내린 자락
  for (const x of [-.95, .95]) ellipsoid(w, [x, -2.02, .92], [.24, .3, .15], G, {}, [5, 10]);   // 밑단에서 나온 두 발끝
  body(w, [[0, .05, 2.3, 1.3, .9], [0, .05, 2.9, 1.08, .76], [0, .05, 3.36, .98, .66], [0, .05, 3.9, 1.06, .62], [0, .05, 4.36, 1.02, .52], [0, .05, 4.6, .6, .4], [0, .05, 4.74, .3, .28]], G, { cols: 36, rows: 22 });   // 몸통
  body(w, [[0, .03, 3.28, 1.03, .7], [0, .03, 3.46, 1.03, .7]], G, { cols: 32, rows: 2 });   // 허리띠
  ellipsoid(w, [0, -.25, 4.62], [.5, .22, .16], G, {}, [6, 14]);   // 옷깃(둥근 깃)
  // 오른팔(서쪽): 위팔이 밖 · 앞으로 내려가고 아래팔은 앞으로 뻗어 오른다 — 아래팔 밑으로 큰 소매가 늘어진다(단면이 세로로 긴 관)
  tube(w, [[-.9, .02, 4.22, .32, .33], [-1.4, -.22, 3.9, .35, .4], [-1.56, -.62, 3.66, .34, .44]], G, { sides: 14 });
  tube(w, [[-1.56, -.55, 3.52, .3, .52], [-1.5, -1.15, 3.66, .25, .54], [-1.44, -1.62, 3.9, .17, .46]], G, { sides: 12, steps: 8 });   // 아래팔 + 늘어진 소매
  tube(w, [[-1.44, -1.6, 4.2, .13, .13], [-1.4, -1.86, 4.36, .11, .11]], G, { sides: 8, steps: 2, cap: 1 });   // 손목
  ellipsoid(w, [-1.38, -1.97, 4.5], [.21, .08, .22], G, { pitch: -.45 }, [6, 12]);   // 편 손바닥(위 · 앞을 본다)
  for (const fx of [-.15, -.05, .05, .15]) tube(w, [[-1.38 + fx, -2.05, 4.64, .045, .045], [-1.38 + fx * 1.25, -2.14, 4.84 - Math.abs(fx) * .3, .035, .035]], G, { sides: 6, steps: 2, cap: 1 });   // 편 손가락(짧고 굵게 — 근사)
  tube(w, [[-1.56, -1.95, 4.46, .05, .05], [-1.68, -2.02, 4.6, .04, .04]], G, { sides: 6, steps: 2, cap: 1 });   // 엄지
  // 왼팔(동쪽): 위팔이 밖으로 내려가고 아래팔이 허리 높이에서 앞으로 나와 책을 받친다 — 책 아래로 소매가 처진다
  tube(w, [[.9, .02, 4.22, .32, .33], [1.43, -.15, 3.85, .35, .4], [1.58, -.5, 3.4, .34, .42], [1.4, -.95, 3.22, .22, .3]], G, { sides: 14 });
  ellipsoid(w, [1.52, -.62, 2.92], [.34, .4, .5], G, { roll: .1 }, [8, 12]);   // 처진 소매
  ellipsoid(w, [1.2, -1.12, 3.24], [.2, .16, .1], G, {}, [5, 10]);   // 책을 받친 손
  // 책: 크게 펼친 두 쪽 — 안쪽(몸 가운데 쪽) 끝이 낮고 책등이 높으며 바깥 쪽은 팔걸이 위로 넘어간다. 크기 · 기울기는 근사
  // 지도 거리에서 책이 몸의 금빛에 묻히지 않게 두툼하게 짓고, 펼친 면에만 밝은 종이 판을 얹는다(실제는 책도 금빛 — 알아보기 위한 색)
  for (const [center, half, pose] of [[[.9, -1.34, 3.36], [.68, .6, .11], { roll: -.5, yaw: .08 }], [[1.82, -1.3, 3.66], [.4, .6, .09], { roll: .16, yaw: .08 }]] as [V3, V3, Pose][]) {
    slab(w, center, half, G, pose);
    const lift = rotate([0, 0, half[2] + .015], pose);
    slab(w, [center[0] + lift[0], center[1] + lift[1], center[2] + lift[2]], [half[0] - .05, half[1] - .05, .015], K.cream, pose);
  }
  // 머리(턱 ~ 관 끝 약 1.4 m): 목 · 얼굴(눈썹 · 눈 · 코 · 콧수염 · 귀) · 뾰족한 수염 · 익선관(앞 낮은 단 + 뒤 높은 단 + 꼭대기 뒤 작은 두 날개)
  tube(w, [[0, .02, 4.6, .26, .25], [0, 0, 4.86, .25, .24]], G, { sides: 12, cap: 1 });   // 목
  ellipsoid(w, [0, -.05, 5.2], [.39, .41, .43], G, {}, [10, 16]);   // 얼굴(턱 ~ 관 아래 약 .7 m — 정면 사진 비례)
  ellipsoid(w, [0, -.45, 5.2], [.07, .1, .14], G, { pitch: .15 }, [5, 8]);   // 코
  for (const side of [-1, 1]) {
    ellipsoid(w, [side * .17, -.39, 5.37], [.12, .05, .035], G, {}, [4, 6]);   // 눈썹 뼈
    ellipsoid(w, [side * .17, -.4, 5.29], [.075, .04, .03], G, {}, [4, 6]);   // 눈두덩
    tube(w, [[side * .03, -.45, 5.06, .04, .03], [side * .21, -.38, 4.99, .025, .02]], G, { sides: 6, steps: 2, cap: 1 });   // 콧수염
    ellipsoid(w, [side * .39, 0, 5.2], [.05, .08, .14], G, {}, [5, 8]);   // 귀
  }
  tube(w, [[0, -.33, 4.93, .2, .1], [0, -.4, 4.78, .14, .08], [0, -.44, 4.55, .04, .03]], G, { sides: 8, steps: 6, cap: 1 });   // 턱에서 옷깃 위로 내려오는 뾰족한 수염
  body(w, [[0, -.02, 5.46, .41, .45], [0, -.02, 5.7, .4, .44], [0, 0, 5.86, .32, .36], [0, .02, 5.95, .16, .2]], G, { cols: 22, rows: 8 });   // 앞 낮은 단
  body(w, [[0, .16, 5.6, .36, .3], [0, .16, 5.92, .34, .28], [0, .16, 6.06, .26, .2], [0, .16, 6.1, .12, .1]], G, { cols: 18, rows: 8 });   // 뒤 높은 단
  for (const side of [-1, 1]) ellipsoid(w, [side * .11, .3, 6.07], [.075, .04, .13], G, { pitch: .2 }, [6, 8]);   // 꼭대기 뒤 작은 두 날개(정면에서 두 봉우리)
  w.dz = 0;
}
