// web/lib/pen_lines.mts
var PEN_LINES_GLSL = `
// way 줄을 가로지르는 자리 · slope 한 화소에 way 가 바뀌는 양 · gap 가장 넓은 간격(화소) · wide 선 굵기(화소)
float penLines(float way,float slope,float gap,float wide){
  float unit=max(slope,1e-6),level=log2(unit*gap),base=floor(level),size=exp2(base),turn=way/size+0.5;
  float away=abs(fract(turn)-0.5)*size/unit,odd=mod(floor(turn),2.0);
  return (1.0-smoothstep(wide*0.5-0.5,wide*0.5+0.7,away))*mix(1.0,1.0-smoothstep(0.1,0.9,level-base),odd);
}
`;
var PEN_WORLD = 2 ** 20;
var PEN_ORIGIN = [127 / 360 + .5, .38748523];
var penPhase = (x, y) => [(x - PEN_ORIGIN[0]) * PEN_WORLD, (y - PEN_ORIGIN[1]) * PEN_WORLD];
function groundFromScreen(main, x, y) {
	const at = (row) => main[row] * x + main[4 + row] * y + main[12 + row];
	const a = main[0], b = main[4], c = at(0), d = main[1], e = main[5], f = at(1), g = main[3], h = main[7], i = at(3);
	const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
	return Float32Array.from([
		A * PEN_WORLD,
		B * PEN_WORLD,
		C,
		(c * h - b * i) * PEN_WORLD,
		(a * i - c * g) * PEN_WORLD,
		b * g - a * h,
		(b * f - c * e) * PEN_WORLD,
		(c * d - a * f) * PEN_WORLD,
		a * e - b * d
	].map((value) => value / det));
}
export { PEN_LINES_GLSL, PEN_WORLD, groundFromScreen, penPhase };
