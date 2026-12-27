// 펜 줄(빗금 · 물결)의 셰이더 조각: 줄은 땅이나 벽에 붙어 있고(지도를 밀면 같이 간다), 화면에서의 간격은 어느 거리에서나 비슷하다.
// 간격은 2의 거듭제곱으로만 바뀌고 그 사이는 한 줄 건너 하나씩 서서히 옅어진다 — 멀리서 줄이 뭉개져 어른거리거나 줌 도중 툭 바뀌지 않는다.
export const PEN_LINES_GLSL = `
// way 줄을 가로지르는 자리 · slope 한 화소에 way 가 바뀌는 양 · gap 가장 넓은 간격(화소) · wide 선 굵기(화소)
float penLines(float way,float slope,float gap,float wide){
  float unit=max(slope,1e-6),level=log2(unit*gap),base=floor(level),size=exp2(base),turn=way/size+0.5;
  float away=abs(fract(turn)-0.5)*size/unit,odd=mod(floor(turn),2.0);
  return (1.0-smoothstep(wide*0.5-0.5,wide*0.5+0.7,away))*mix(1.0,1.0-smoothstep(0.1,0.9,level-base),odd);
}
`;
// 화면 → 땅: 지도 가운데를 원점으로 한 자리를 화소마다 되짚는다(바닥에 붙는 빗금). WORLD 한 칸 ≈ 30 m
export const PEN_WORLD = 2 ** 20;
// 지도 가운데의 자리는 수도권 한가운데(동경 127 · 북위 37.5)와의 차이로 넘긴다 — 셰이더 소수 자리를 아끼면서, 접는 경계가 없어 지도를 밀어도 줄이 튀지 않는다
const PEN_ORIGIN = [127 / 360 + .5, 0.38748523] as const;
export const penPhase = (x:number, y:number):[number, number] => [(x - PEN_ORIGIN[0]) * PEN_WORLD, (y - PEN_ORIGIN[1]) * PEN_WORLD];
// 가운데(메르카토르 x · y)로 옮긴 행렬의 땅 평면 3×3 역행렬 — [ndc x, ndc y, 1] 을 곱하면 [x, y, 1]·w 가 나온다
export function groundFromScreen(main:ArrayLike<number>, x:number, y:number):Float32Array {
  const at = (row:number) => main[row]! * x + main[4 + row]! * y + main[12 + row]!;
  const a = main[0]!, b = main[4]!, c = at(0), d = main[1]!, e = main[5]!, f = at(1), g = main[3]!, h = main[7]!, i = at(3);
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
  return Float32Array.from([A * PEN_WORLD, B * PEN_WORLD, C, (c * h - b * i) * PEN_WORLD, (a * i - c * g) * PEN_WORLD, b * g - a * h, (b * f - c * e) * PEN_WORLD, (c * d - a * f) * PEN_WORLD, a * e - b * d].map(value => value / det));
}
