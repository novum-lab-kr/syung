import { wirePaper } from "../lib/paper_grain.mjs";
import { shaderLook, styledShaders } from "../lib/shader_look.mjs";
// web/bus/mesh.mts
var RAD = Math.PI / 180;
function busMercator([lng, lat]) {
	return [lng / 360 + .5, .5 - Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2)) / (2 * Math.PI)];
}
function projectBusPoint(matrix, x, y, z, width, height) {
	const w = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
	if (w <= 0) return null;
	return {
		x: (1 + (matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]) / w) * width / 2,
		y: (1 - (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / w) * height / 2
	};
}
function busModelScale(zoom) {
	return zoom < 15 ? 6 : 12 + Math.max(0, Math.min(3, zoom - 15)) * 1.5;
}
function busPostScale(zoom) {
	return .8 + Math.max(0, Math.min(3, zoom - 15)) * .1;
}
function meshBuilder() {
	const data = [];
	const quad = (a, b, c, d, n, material, uv = [
		[0, 0],
		[1, 0],
		[1, 1],
		[0, 1]
	]) => {
		const p = [
			a,
			b,
			c,
			d
		];
		for (const i of [
			0,
			1,
			2,
			0,
			2,
			3
		]) data.push(...p[i], ...n, ...uv[i], material);
	};
	const box = (x0, y0, z0, x1, y1, z1, material, roof = material) => {
		quad([
			x0,
			y0,
			z0
		], [
			x1,
			y0,
			z0
		], [
			x1,
			y0,
			z1
		], [
			x0,
			y0,
			z1
		], [
			0,
			-1,
			0
		], material);
		quad([
			x1,
			y1,
			z0
		], [
			x0,
			y1,
			z0
		], [
			x0,
			y1,
			z1
		], [
			x1,
			y1,
			z1
		], [
			0,
			1,
			0
		], material);
		quad([
			x1,
			y0,
			z0
		], [
			x1,
			y1,
			z0
		], [
			x1,
			y1,
			z1
		], [
			x1,
			y0,
			z1
		], [
			1,
			0,
			0
		], material);
		quad([
			x0,
			y1,
			z0
		], [
			x0,
			y0,
			z0
		], [
			x0,
			y0,
			z1
		], [
			x0,
			y1,
			z1
		], [
			-1,
			0,
			0
		], material);
		quad([
			x0,
			y1,
			z1
		], [
			x1,
			y1,
			z1
		], [
			x1,
			y0,
			z1
		], [
			x0,
			y0,
			z1
		], [
			0,
			0,
			1
		], roof);
		quad([
			x0,
			y0,
			z0
		], [
			x1,
			y0,
			z0
		], [
			x1,
			y1,
			z0
		], [
			x0,
			y1,
			z0
		], [
			0,
			0,
			-1
		], material);
	};
	return {
		data,
		quad,
		box
	};
}
function buildBusMesh() {
	const { data, quad, box } = meshBuilder();
	const rim = [
		[-1.5, -.39],
		[-1.39, -.5],
		[1.37, -.5],
		[1.55, -.34],
		[1.55, .34],
		[1.37, .5],
		[-1.39, .5],
		[-1.5, .39]
	];
	for (let i = 0; i < rim.length; i++) {
		const a = rim[i], b = rim[(i + 1) % rim.length], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
		quad([...a, .24], [...b, .24], [...b, 1.12], [...a, 1.12], [
			dy / len,
			-dx / len,
			0
		], 0);
		quad([...a, 1.12], [...b, 1.12], [
			b[0] * .97,
			b[1] * .9,
			1.22
		], [
			a[0] * .97,
			a[1] * .9,
			1.22
		], [
			dy / len,
			-dx / len,
			.7
		], 1);
		const top = [
			a[0] * .97,
			a[1] * .9,
			1.22
		], next = [
			b[0] * .97,
			b[1] * .9,
			1.22
		];
		quad([
			0,
			0,
			1.22
		], top, next, next, [
			0,
			0,
			1
		], 1);
	}
	for (const side of [-1, 1]) {
		for (let i = 0; i < 5; i++) {
			const x = -1.28 + i * .52;
			quad([
				x,
				side * .503,
				.64
			], [
				x + .43,
				side * .503,
				.64
			], [
				x + .43,
				side * .503,
				1.07
			], [
				x,
				side * .503,
				1.07
			], [
				0,
				side,
				0
			], 4);
		}
		quad([
			-1.33,
			side * .504,
			.55
		], [
			1.3,
			side * .504,
			.55
		], [
			1.3,
			side * .504,
			.6
		], [
			-1.33,
			side * .504,
			.6
		], [
			0,
			side,
			0
		], 7);
		if (side === 1) box(.92, .505, .28, 1.28, .512, 1.08, 4);
	}
	quad([
		1.556,
		-.33,
		.61
	], [
		1.556,
		.33,
		.61
	], [
		1.556,
		.33,
		1.07
	], [
		1.556,
		-.33,
		1.07
	], [
		1,
		0,
		0
	], 4);
	quad([
		-1.506,
		.32,
		.68
	], [
		-1.506,
		-.32,
		.68
	], [
		-1.506,
		-.32,
		1.02
	], [
		-1.506,
		.32,
		1.02
	], [
		-1,
		0,
		0
	], 4);
	for (const y of [-.25, .25]) {
		box(1.552, y - .065, .38, 1.567, y + .065, .47, 5);
		box(-1.516, y - .055, .35, -1.505, y + .055, .51, 6);
	}
	box(-.7, -.25, 1.22, -.12, .25, 1.32, 1);
	quad([
		0,
		.36,
		1.226
	], [
		1.27,
		.36,
		1.226
	], [
		1.27,
		-.36,
		1.226
	], [
		0,
		-.36,
		1.226
	], [
		0,
		0,
		1
	], 12);
	for (const x of [-1.01, .99]) for (const side of [-1, 1]) {
		const outer = side * .56, inner = side * .43, z = .25, radius = .24;
		for (let i = 0; i < 12; i++) {
			const a = i / 12 * Math.PI * 2, b = (i + 1) / 12 * Math.PI * 2;
			const A = [
				x + Math.cos(a) * radius,
				outer,
				z + Math.sin(a) * radius
			], B = [
				x + Math.cos(b) * radius,
				outer,
				z + Math.sin(b) * radius
			];
			quad([
				x,
				outer,
				z
			], A, B, B, [
				0,
				side,
				0
			], 2);
			quad(A, [
				A[0],
				inner,
				A[2]
			], [
				B[0],
				inner,
				B[2]
			], B, [
				Math.cos((a + b) / 2),
				0,
				Math.sin((a + b) / 2)
			], 2);
			const h = .095;
			quad([
				x,
				outer + side * .002,
				z
			], [
				x + Math.cos(a) * h,
				outer + side * .002,
				z + Math.sin(a) * h
			], [
				x + Math.cos(b) * h,
				outer + side * .002,
				z + Math.sin(b) * h
			], [
				x + Math.cos(b) * h,
				outer + side * .002,
				z + Math.sin(b) * h
			], [
				0,
				side,
				0
			], 3);
		}
	}
	return new Float32Array(data);
}
function buildBusPostMesh() {
	const { data, quad, box } = meshBuilder();
	box(-.75, -.75, .8, .75, .75, 18, 9);
	for (let i = 0; i < 32; i++) {
		const a = i * Math.PI / 16, b = (i + 1) * Math.PI / 16, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
		quad([
			ca * 2.7,
			sa * 2.7,
			.08
		], [
			cb * 2.7,
			sb * 2.7,
			.08
		], [
			cb * 2.3,
			sb * 2.3,
			1
		], [
			ca * 2.3,
			sa * 2.3,
			1
		], [
			ca,
			sa,
			.4
		], 9);
		quad([
			0,
			0,
			1
		], [
			ca * 2.3,
			sa * 2.3,
			1
		], [
			cb * 2.3,
			sb * 2.3,
			1
		], [
			cb * 2.3,
			sb * 2.3,
			1
		], [
			0,
			0,
			1
		], 9);
		const A = [
			ca * 7.5,
			.42,
			18 + sa * 7.5
		], B = [
			cb * 7.5,
			.42,
			18 + sb * 7.5
		];
		quad([
			0,
			.42,
			18
		], A, B, B, [
			0,
			1,
			0
		], 8, [
			[.5, .5],
			[(ca + 1) / 2, (sa + 1) / 2],
			[(cb + 1) / 2, (sb + 1) / 2],
			[(cb + 1) / 2, (sb + 1) / 2]
		]);
		quad([
			A[0],
			-.42,
			A[2]
		], [
			B[0],
			-.42,
			B[2]
		], B, A, [
			ca,
			0,
			sa
		], 10);
	}
	return new Float32Array(data);
}
var VS = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_normal;
layout(location=2) in vec2 a_uv; layout(location=3) in float a_material;
layout(location=4) in vec4 i_pose; layout(location=5) in vec4 i_color; layout(location=6) in vec4 i_info;
uniform mat4 u_matrix; uniform float u_unit,u_pitch,u_time;
out vec3 v_normal; out vec2 v_uv; out vec4 v_color; flat out float v_material; flat out vec2 v_info;
void main(){float c=cos(i_pose.z),s=sin(i_pose.z);vec3 pos=a_pos,normal=a_normal;
  // The raised disc faces the camera, like the exit signs. The post stays upright.
  // This also keeps the pictogram legible in journey's flat-camera fit.
  if(abs(a_material-8.)<.2||abs(a_material-10.)<.2||abs(a_material-36.)<.2){float y=pos.y,z=pos.z-18.;
    pos.y=sin(u_pitch)*y-cos(u_pitch)*z;pos.z=18.+cos(u_pitch)*y+sin(u_pitch)*z;
    normal.y=sin(u_pitch)*a_normal.y-cos(u_pitch)*a_normal.z;normal.z=cos(u_pitch)*a_normal.y+sin(u_pitch)*a_normal.z;}
  // 가마꾼(조선 모드): 달리는 동안(i_info.w) 다리가 엉덩이를 축으로 흔들리고, 가마와 사람이 걸음마다 살짝 들썩인다
  float run=i_info.w,ph=6.2832*(u_time*1.7+i_info.z),mat=a_material;
  // 스타크래프트 유닛(web/modes/starcraft/units.mjs): 다리는 재료 + 100, 축 = (uv.x, |uv.y|), uv.y 부호가 박자(A · B 반대)
  // 기어가는 마디(재료 + 200, 리버): 가는 동안 마디 축 x(uv.x)에 따라 앞에서 뒤로 물결치며 들썩인다(굼벵이 — 행님 2026-10-22)
  if(mat>199.5){mat-=200.;pos.z+=run*.07*(.5+.5*sin(ph*1.4-a_uv.x*2.4));}
  else if(mat>99.5){mat-=100.;float a=run*.5*sin(ph)*sign(a_uv.y),ca=cos(a),sa=sin(a),hz=abs(a_uv.y);
    vec2 d=vec2(pos.x-a_uv.x,pos.z-hz);pos.x=a_uv.x+ca*d.x-sa*d.y;pos.z=hz+sa*d.x+ca*d.y;}
  if(a_material>19.5&&a_material<20.5){float k=abs(a_uv.y)-1.,a=run*.5*sin(ph+6.2832*k)*sign(a_uv.y),ca=cos(a),sa=sin(a);
    vec2 d=vec2(pos.x-a_uv.x,pos.z-.45);pos.x=a_uv.x+ca*d.x-sa*d.y;pos.z=.45+sa*d.x+ca*d.y;}
  pos.z+=run*.03*abs(sin(ph));
  // 노선 전체(i_info.y 2 · 곧 올 버스 3): 그림자 원반을 노선 선과 버스를 떼어 놓는 밝은 타원 바탕으로 — 몸 길이의 1.18 · 폭의 2배(곧 올 버스 1.22 · 2.2배)
  if(abs(a_material-11.)<.2&&i_info.y>1.5)pos.xy*=vec2(1.076,1.6);
  // 파장(material 14): 고른 · 따라가는 · 곧 올 버스(i_info.y 1 · 3)에만 — 나머지는 화면 밖으로 접는다
  if(abs(a_material-14.)<.2&&!(abs(i_info.y-1.)<.2||abs(i_info.y-3.)<.2)){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 p=pos*i_pose.w*u_unit;
  p.xy=vec2(c*p.x-s*p.y,s*p.x+c*p.y)+i_pose.xy;
  gl_Position=u_matrix*vec4(p,1.); v_normal=vec3(c*normal.x-s*normal.y,s*normal.x+c*normal.y,normal.z);
  v_uv=a_uv;v_color=i_color;v_material=mat;v_info=i_info.xy;}`;
var FS = `#version 300 es
precision highp float; in vec3 v_normal; in vec2 v_uv; in vec4 v_color; flat in float v_material; flat in vec2 v_info;
uniform float u_dark,u_rows,u_fade,u_time; uniform sampler2D u_atlas; uniform vec3 u_unitPal[16]; out vec4 outColor;
float roundedBox(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float shape(float d){return 1.-smoothstep(-fwidth(d),fwidth(d),d);}
void main(){vec3 col=v_color.rgb; float alpha=v_color.a;float m=v_material;
  if(m>35.5&&m<36.5){   // 청사초롱 밤 불빛(조선 정류장): 가운데가 짙은 둥근 빛, 비단 종류 색이 살짝 섞인 따뜻한 빛
    float d=length((v_uv-.5)*2.),g=1.-smoothstep(0.,1.,d);col=mix(vec3(1.,.8,.5),v_color.rgb,.22);alpha*=.8*g*g;}
  else if(m>36.5&&m<37.5){   // 평면 모드 점(buses.look dot): 버스 종류 색 원(가운데가 조금 밝다) + 흰 테 + 옅은 먹 테 + 가는 쪽(+x) 흰 화살표 — 열차 점과 같은 그림
    vec2 q=(v_uv-.5)*2.;float d=length(q),tri=max(-.33-q.x,abs(q.y)-.40*(.48-q.x)/.81);
    col=mix(vec3(.10,.13,.16),vec3(1.),shape(d-.86));col=mix(col,mix(v_color.rgb*1.08,v_color.rgb*.82,d/.86),shape(d-.72));
    col=min(mix(col,vec3(1.),shape(tri)),vec3(1.));alpha*=shape(d-.95);}
  else if(m>10.5&&m<11.5){float d=length((v_uv-.5)*2.);
    if(v_info.y>1.5){alpha*=.9*(1.-smoothstep(.88,1.,d));col=vec3(1.,.992,.965);}   // 노선 전체: #FFFDF6 바탕, 가장자리 12 % 만 흐리게(Codex 2026-10-20) — 곧 올 버스도 같은 크기(덕배: 다 같은 크기로)
    else{alpha*=.22*(1.-smoothstep(.35,1.,d));col=vec3(.08,.10,.10);}}
  else if(m>13.5&&m<14.5){   // 고른 버스 파장: 지하철 고른 열차와 같은 잔잔한 고리(2.4초마다 몸 폭 0.7 → 3.4배로 퍼지며 옅어짐), 노선 색(2026-10-20 덕배)
    float d=length((v_uv-.5)*2.),k=clamp(fract(u_time/2.4)/.75,0.,1.),r=mix(.2,1.,1.-(1.-k)*(1.-k)),fade=1.-k,w=fwidth(d);
    alpha*=(1.-smoothstep(r-w*1.5,r+w*.5,d))*fade*.36+(1.-smoothstep(0.,w*1.5,abs(d-r)-.015))*fade*.22;col=v_color.rgb;}
  else if(m>12.5&&m<13.5){float t=v_uv.x;alpha*=u_dark*.42*(1.-t)*(1.-t)*(1.-abs(v_uv.y*2.-1.));col=vec3(1.,.94,.68);}
  else {
    if(m>.5&&m<1.5)col=mix(v_color.rgb,vec3(.94,.95,.91),.18);
    else if(m<2.5&&m>1.5)col=vec3(.075,.09,.095);
    else if(m<3.5&&m>2.5)col=vec3(.53,.57,.57);
    else if(m<4.5&&m>3.5)col=mix(vec3(.14,.29,.35),vec3(.18,.29,.32),u_dark)+vec3(.09)*smoothstep(.30,.90,v_uv.y);
    else if(m<5.5&&m>4.5)col=mix(vec3(.78,.82,.76),vec3(1.,.98,.78),u_dark);
    else if(m<6.5&&m>5.5)col=vec3(.89,.15,.10);
    else if(m<7.5&&m>6.5)col=vec3(.9,.92,.86);
    else if(m<9.5&&m>8.5)col=mix(vec3(.22,.24,.25),vec3(.30,.32,.33),u_dark);
    else if(m<10.5&&m>9.5)col=vec3(.75,.59,.10);
    else if(m>38.5&&m<39.5)col=v_color.rgb;   // 스타크래프트 유닛: 'line' 은 버스 종류 색, 40~55 는 그 모양의 palette(u_unitPal)
    else if(m>39.5&&m<55.5)col=u_unitPal[int(m-39.5)];
    else if(m>19.5&&m<20.5)col=vec3(.843,.796,.698);   // 가마꾼: 바지 #D7CBB2, 저고리 #F1E7D3, 얼굴 #C99372, 패랭이 #C5AC79
    else if(m>20.5&&m<21.5)col=vec3(.945,.906,.827);
    else if(m>21.5&&m<22.5)col=vec3(.788,.576,.447);
    else if(m>22.5&&m<23.5)col=vec3(.773,.675,.475);
    else if(m>23.5&&m<24.5)col=mix(vec3(.537,.243,.196),vec3(.439,.255,.224),u_dark);   // 가마: 붉은 칠 #893E32 · 밤 #704139, 발 #D9C6A3, 노선 색 지붕, 채 #594331 · 밤 #8A7050
    else if(m>24.5&&m<25.5)col=vec3(.851,.776,.639)*(.93+.07*step(.5,fract(v_uv.y*9.)));
    else if(m>25.5&&m<26.5)col=v_color.rgb*.95;
    else if(m>26.5&&m<27.5)col=mix(vec3(.349,.263,.192),vec3(.541,.439,.314),u_dark);
    else if(m>28.5&&m<29.5)col=mix(vec3(.80,.32,.20),vec3(1.,.827,.604),u_dark);   // 초롱 #FFD39A: 밤에는 스스로 빛난다
    // 청사초롱 장대(조선 정류장, palanquin.mjs): 나무 #887054 · 밤 #71624F, 걸이 끈 #6C5941, 받침돌 #A69B87 · 밤 #817C6C, 술 = 종류 색 × .66
    else if(m>29.5&&m<30.5)col=mix(vec3(.533,.439,.329),vec3(.443,.384,.310),u_dark);
    else if(m>32.5&&m<33.5)col=vec3(.424,.349,.255);
    else if(m>33.5&&m<34.5)col=mix(vec3(.651,.608,.529),vec3(.506,.486,.424),u_dark);
    else if(m>34.5&&m<35.5)col=v_color.rgb*.66;
    else if(m>30.5&&m<32.5){   // 비단 = 버스 종류 색(아래 두 단은 × .91). 팔각 면 사이에 살
      float f=fract(v_uv.x),rib=smoothstep(0.,.1,min(f,1.-f));col=v_color.rgb*(m>31.5?.91:1.);
      // 밤: 안에 불을 켠 것처럼 — 따뜻한 빛이 비단을 지나 가운데가 가장 밝고 위아래 · 면 가장자리로 갈수록 어둡다, 살은 그림자로 비친다
      float k=1.-abs(v_uv.y-.5)*2.,panel=sin(3.1416*f),glow=(1.05+.6*k*k)*(.86+.14*panel);   // 덕배 2026-10-11: 더 밝게
      col=mix(col*mix(.84,1.,rib),mix(col,vec3(1.,.88,.64),.5)*glow*mix(.62,1.,rib),u_dark);
    }
    if(abs(m-8.)<.2){
      vec2 p=(v_uv-.5)*2.;float r=length(p);
      float ring=shape(abs(r-.82)-.025);
      float body=shape(roundedBox(p-vec2(0.,.015),vec2(.38,.41),.11));
      float tyres=shape(roundedBox(vec2(abs(p.x)-.25,p.y+.43),vec2(.07,.09),.02));
      float bumper=shape(roundedBox(p+vec2(0.,.28),vec2(.43,.065),.04));
      float window=shape(roundedBox(p-vec2(0.,.15),vec2(.28,.18),.025));
      float lamps=shape(length(vec2(abs(p.x)-.245,p.y+.20))-.048);
      float ink=max(ring,max(max(body,tyres),bumper)*(1.-max(window,lamps)));
      col=mix(mix(vec3(1.,.83,.08),vec3(.89,.773,.31),u_dark),vec3(.07,.08,.08),ink);   // 정류장 판 노랑: 다크는 #e3c54f(시트 · 단추와 같다)
    }
    if(abs(m-28.)<.2){   // 가마 지붕 위 현판: 한지 #F2E6CE 에 먹색 #282A26 번호, 가장자리는 노선 색
      float index=v_info.x;vec2 cell=vec2(mod(index,4.),floor(index/4.));
      float ink=texture(u_atlas,(cell+vec2(v_uv.x,1.-v_uv.y))/vec2(4.,u_rows)).a,e=min(min(v_uv.x,1.-v_uv.x)*2.3,min(v_uv.y,1.-v_uv.y));
      col=e<.09?v_color.rgb:mix(vec3(.949,.902,.808),vec3(.157,.165,.149),ink);
    }
    if(abs(m-12.)<.2){
      float index=v_info.x;vec2 cell=vec2(mod(index,4.),floor(index/4.));
      vec2 uv=(cell+vec2(v_uv.x,1.-v_uv.y))/vec2(4.,u_rows);
      float ink=texture(u_atlas,uv).a;
      col=mix(v_color.rgb*.92,vec3(1.),ink);
    }
    float lit=.74+.26*max(dot(normalize(v_normal),normalize(vec3(-.5,.65,1.))),0.);
    if(abs(m-5.)>.2&&abs(m-6.)>.2&&abs(m-8.)>.2&&!((abs(m-29.)<.2||m>30.5&&m<32.5)&&u_dark>.5))col*=lit;
    if(v_info.y>.5&&v_info.y<1.5&&(m<.5||abs(m-24.)<.2))col=mix(col,vec3(1.),.2);   // 고른 버스(노선 전체의 2 · 3 은 바탕으로 강조)
  }
  alpha*=u_fade;if(alpha<.005)discard;outColor=vec4(col*alpha,alpha);
}`;
function program(gl) {
	const { vs, fs } = styledShaders("bus", VS, FS);
	const shaders = [];
	const p = gl.createProgram();
	for (const [kind, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
		const s = gl.createShader(kind);
		gl.shaderSource(s, src);
		gl.compileShader(s);
		if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
		gl.attachShader(p, s);
		shaders.push(s);
	}
	gl.linkProgram(p);
	for (const s of shaders) gl.deleteShader(s);
	if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
	wirePaper(gl, p);
	return p;
}
function effectMesh(beam) {
	const { data, quad } = meshBuilder();
	if (beam) quad([
		1.56,
		-.4,
		.04
	], [
		5.2,
		-1.25,
		.04
	], [
		5.2,
		1.25,
		.04
	], [
		1.56,
		.4,
		.04
	], [
		0,
		0,
		1
	], 13);
	else {
		quad([
			-3.8,
			-3.8,
			.01
		], [
			3.8,
			-3.8,
			.01
		], [
			3.8,
			3.8,
			.01
		], [
			-3.8,
			3.8,
			.01
		], [
			0,
			0,
			1
		], 14);
		quad([
			-1.7,
			-.7,
			.02
		], [
			1.7,
			-.7,
			.02
		], [
			1.7,
			.7,
			.02
		], [
			-1.7,
			.7,
			.02
		], [
			0,
			0,
			1
		], 11);
	}
	return new Float32Array(data);
}
function buildBusDotMesh() {
	const data = [], c = [
		[
			-.6,
			-.6,
			0,
			0
		],
		[
			.6,
			-.6,
			1,
			0
		],
		[
			.6,
			.6,
			1,
			1
		],
		[
			-.6,
			.6,
			0,
			1
		]
	];
	for (const i of [
		0,
		1,
		2,
		0,
		2,
		3
	]) {
		const [x, y, u, v] = c[i];
		data.push(x, y, .05, 0, 0, 1, u, v, 37);
	}
	return new Float32Array(data);
}
var BUS_LOOKS = /* @__PURE__ */ new Map([["bus", {
	build: buildBusMesh,
	carriers: false,
	headlights: true
}]]);
function registerBusLook(name, { build, carriers = false, headlights = false, stop = null, stopGlow = null, stopGrowFrom = null, palette = null, effects = true }) {
	BUS_LOOKS.set(name, {
		build,
		carriers,
		headlights,
		stop,
		stopGlow,
		stopGrowFrom,
		palette,
		effects
	});
}
function busStopGrowFrom(look) {
	return BUS_LOOKS.get(look)?.stopGrowFrom ?? null;
}
function labelLines(label) {
	const words = label.split(" ");
	if (words.length < 2) return [label];
	const splits = words.slice(1).map((_, at) => [words.slice(0, at + 1).join(" "), words.slice(at + 1).join(" ")]);
	const longest = (lines) => Math.max(...lines.map((line) => line.length));
	return splits.reduce((best, lines) => longest(lines) < longest(best) ? lines : best);
}
var BusRenderer = class {
	constructor() {
		this.matrix = /* @__PURE__ */ new Float32Array(16);
		this.stats = {
			vehicles: 0,
			stops: 0,
			drawCalls: 0
		};
	}
	programs(gl) {
		this.look = shaderLook();
		this.p = program(gl);
		this.u = Object.fromEntries([
			"matrix",
			"unit",
			"pitch",
			"dark",
			"rows",
			"atlas",
			"fade",
			"time",
			"unitPal"
		].map((k) => [k, gl.getUniformLocation(this.p, "u_" + k)]));
	}
	init(gl) {
		if (this.gl === gl && this.p) {
			if (this.look !== shaderLook()) {
				gl.deleteProgram(this.p);
				this.programs(gl);
			}
			return;
		}
		this.gl = gl;
		this.programs(gl);
		this.texture = gl.createTexture();
		this.atlasKey = null;
		const meshes = [
			buildBusMesh(),
			buildBusPostMesh(),
			effectMesh(false),
			effectMesh(true)
		], slot = (build) => build ? meshes.push(build()) - 1 : null;
		this.looks = new Map([...BUS_LOOKS].map(([name, L]) => [name, name === "bus" ? {
			...L,
			batch: 0,
			stopBatch: 1,
			glowBatch: null
		} : {
			...L,
			batch: slot(L.build),
			stopBatch: slot(L.stop) ?? 1,
			glowBatch: slot(L.stopGlow)
		}]));
		this.batches = meshes.map((data) => {
			const vao = gl.createVertexArray(), mesh = gl.createBuffer(), instances = gl.createBuffer();
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
			for (const [loc, n, offset] of [
				[
					0,
					3,
					0
				],
				[
					1,
					3,
					3
				],
				[
					2,
					2,
					6
				],
				[
					3,
					1,
					8
				]
			]) {
				gl.enableVertexAttribArray(loc);
				gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 36, offset * 4);
			}
			gl.bindBuffer(gl.ARRAY_BUFFER, instances);
			for (const [loc, n, offset] of [
				[
					4,
					4,
					0
				],
				[
					5,
					4,
					4
				],
				[
					6,
					4,
					8
				]
			]) {
				gl.enableVertexAttribArray(loc);
				gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 48, offset * 4);
				gl.vertexAttribDivisor(loc, 1);
			}
			return {
				vao,
				mesh,
				instances,
				count: data.length / 9,
				capacity: 0,
				staging: /* @__PURE__ */ new Float32Array(0)
			};
		});
		gl.bindVertexArray(null);
	}
	atlas(names) {
		const labels = [...new Set(names)].sort(), key = labels.join("|");
		if (key === this.atlasKey) return;
		this.atlasKey = key;
		this.labels = new Map(labels.map((s, i) => [s, i]));
		this.rows = Math.max(1, Math.ceil(labels.length / 4));
		const canvas = document.createElement("canvas");
		canvas.width = 768;
		canvas.height = this.rows * 64;
		const ctx = canvas.getContext("2d");
		ctx.font = "800 48px \"Noto Sans KR\",sans-serif";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillStyle = "#fff";
		labels.forEach((label, i) => {
			const x = (i % 4 + .5) * 192, y = (Math.floor(i / 4) + .5) * 64, lines = labelLines(label);
			ctx.font = `800 ${lines.length > 1 ? 31 : 48}px "Noto Sans KR",sans-serif`;
			lines.forEach((line, at) => ctx.fillText(line, x, y + (at - (lines.length - 1) / 2) * 30, 178));
		});
		const gl = this.gl;
		gl.bindTexture(gl.TEXTURE_2D, this.texture);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	}
	render(gl, matrix, { origin, unit, pitch = Math.PI / 4, dark, vehicles: fleet, stops: signs, occlude = 0, look = "bus", time = 0, only }) {
		if (only !== "stops") this.stats = {
			vehicles: fleet.length,
			stops: signs.length,
			drawCalls: 0
		};
		if (!fleet.length && !signs.length) return;
		this.init(gl);
		this.atlas(fleet.map((v) => v.label));
		const vehicles = only === "stops" ? [] : fleet, stops = only === "vehicles" ? [] : signs;
		const L = this.looks.get(look) || this.looks.get("bus");
		this.matrix.set(matrix);
		for (let i = 0; i < 4; i++) this.matrix[12 + i] = matrix[i] * origin[0] + matrix[4 + i] * origin[1] + matrix[12 + i];
		gl.useProgram(this.p);
		gl.uniformMatrix4fv(this.u.matrix, false, this.matrix);
		gl.uniform1f(this.u.unit, unit);
		gl.uniform1f(this.u.dark, dark ? 1 : 0);
		gl.uniform1f(this.u.pitch, pitch);
		gl.uniform1f(this.u.time, time);
		if (L.palette) {
			L.pal ??= /* @__PURE__ */ new Float32Array(48);
			L.palette.slice(0, 16).forEach((h, i) => L.pal.set([
				1,
				3,
				5
			].map((k) => parseInt(h.slice(k, k + 2), 16) / 255), i * 3));
			gl.uniform3fv(this.u.unitPal, L.pal);
		}
		gl.uniform1f(this.u.rows, this.rows);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.texture);
		gl.uniform1i(this.u.atlas, 0);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(gl.LEQUAL);
		gl.disable(gl.CULL_FACE);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.uniform1f(this.u.fade, 1);
		const draw = (batch, items, writeDepth) => {
			if (!items.length) return;
			if (batch.staging.length < items.length * 12) batch.staging = new Float32Array(2 ** Math.ceil(Math.log2(items.length * 12)));
			const data = batch.staging;
			items.forEach((v, i) => data.set([
				v.world[0] - origin[0],
				v.world[1] - origin[1],
				v.yaw,
				v.scale,
				...v.rgb,
				v.alpha ?? 1,
				this.labels.get(v.label) || 0,
				typeof v.selected === "number" ? v.selected : v.selected ? 1 : 0,
				v.phase || 0,
				L.carriers && v.moving ? 1 : 0
			], i * 12));
			gl.bindVertexArray(batch.vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, batch.instances);
			if (batch.capacity !== data.length) {
				gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
				batch.capacity = data.length;
			}
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, items.length * 12);
			gl.depthMask(writeDepth);
			gl.drawArraysInstanced(gl.TRIANGLES, 0, batch.count, items.length);
			this.stats.drawCalls++;
		};
		const body = this.batches[L.batch], post = this.batches[L.stopBatch ?? 1];
		if (occlude > 0) {
			gl.depthFunc(gl.GREATER);
			gl.uniform1f(this.u.fade, occlude);
			draw(body, vehicles, false);
			draw(post, stops, false);
			gl.depthFunc(gl.LEQUAL);
			gl.uniform1f(this.u.fade, 1);
		}
		draw(this.batches[2], L.effects === false ? vehicles.filter((v) => v.selected === 1 || v.selected === 3 || v.selected === true) : vehicles, false);
		draw(body, vehicles, true);
		draw(post, stops, true);
		if (dark && L.headlights) draw(this.batches[3], vehicles, false);
		if (dark && L.glowBatch != null) draw(this.batches[L.glowBatch], stops, false);
		gl.bindVertexArray(null);
		gl.depthMask(false);
		gl.depthFunc(gl.LEQUAL);
	}
	dispose() {
		if (!this.gl) return;
		const gl = this.gl;
		for (const b of this.batches || []) {
			gl.deleteBuffer(b.mesh);
			gl.deleteBuffer(b.instances);
			gl.deleteVertexArray(b.vao);
		}
		gl.deleteTexture(this.texture);
		gl.deleteProgram(this.p);
		this.p = null;
		this.gl = null;
	}
};
export { BusRenderer, buildBusDotMesh, buildBusMesh, buildBusPostMesh, busMercator, busModelScale, busPostScale, busStopGrowFrom, labelLines, meshBuilder, projectBusPoint, registerBusLook };
