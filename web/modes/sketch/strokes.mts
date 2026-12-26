// 수채화 그림체를 지하철 · 출구 · 버스 셰이더에 입힌다: 도형 · 자리 · 움직임은 그대로, 마지막 색만 다시 칠한다.
// paint(시안 A): 물감이 번진 얼룩 · 마르며 고인 가장자리. pen(시안 B): 옅은 칠 · 빗금 · 흔들리는 펜 선. 호선 색상(색조)은 지킨다.
import type { ShaderKind, ShaderLook, ShaderPair } from '../../lib/shader_look.mts';

export type Stroke = 'paint' | 'pen';
// 값 잡음 하나뿐 — 화소마다 두세 번만 읽는다
const COMMON = `
float skHash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float skNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(skHash(i),skHash(i+vec2(1,0)),f.x),mix(skHash(i+vec2(0,1)),skHash(i+vec2(1,1)),f.x),f.y);}
vec3 skPaper(float night){return mix(vec3(.985,.972,.935),vec3(.27,.30,.34),night);}
vec3 skInk(float night){return mix(vec3(.25,.24,.25),vec3(.80,.82,.83),night);}
// p 무늬 자리(그림 단위) · keep 색을 지키는 몫(1 이면 노선색처럼 진하게)
vec3 skFill(vec3 c,vec2 p,float keep,float night){
  float wide=skNoise(p*.21),fine=skNoise(p*.9+17.);
#ifdef SK_PEN
  // 빗금: 곧고 가는 선(가까워도 한 화소 남짓), 손을 뗀 자리처럼 군데군데 옅다. 무늬 폭보다 선이 촘촘해지면(멀면) 사라진다
  float slant=(p.x+p.y)*.62+wide*.35,wide_px=max(fwidth(slant),1e-4),hatch=(1.-smoothstep(.5,1.5,abs(fract(slant)-.5)/wide_px))*(1.-smoothstep(.12,.3,wide_px))*smoothstep(.2,.55,skNoise(p*vec2(.33,.41)+5.));
  c=mix(c,skPaper(night),mix(.62,.22,keep)+.16*(wide-.5));
  return mix(c,c*mix(.72,.8,night),hatch*.55);
#else
  float spread=wide*.65+fine*.35;
  c=mix(c,skPaper(night),clamp(mix(.42,.12,keep)+(spread-.5)*.62,0.,.8));
  return c*(1.-.16*smoothstep(.52,.6,wide)*(1.-smoothstep(.6,.72,wide)));   // 물자국 테
#endif
}
// 가장자리: edge 는 가장자리까지 거리, unit 은 한 화소의 길이(같은 단위), along 은 가장자리를 따라간 자리, size 는 그림의 짧은 변(화소 — 작을수록 선이 가늘고 옅다)
vec3 skEdge(vec3 c,vec3 deep,float edge,float unit,float along,float size,float night){
  float shake=skNoise(vec2(along*.35,3.))-.5,press=.6+.4*skNoise(vec2(along*.17,9.)),px=edge/max(unit,1e-5),fit=smoothstep(5.,38.,size);
#ifdef SK_PEN
  return mix(c,skInk(night),(1.-smoothstep(mix(.2,.5,fit),mix(1.,1.7,fit),abs(px-mix(.5,1.,fit)+shake*1.4*fit)))*press*mix(.34,.9,fit));
#else
  return mix(c,deep*mix(.74,1.12,night),(1.-smoothstep(.4,mix(1.8,3.6,fit),px+shake*3.*fit))*press*mix(.45,.7,fit));
#endif
}
#ifndef SK_PEN
// 아래 셋은 물감(수채화) 전용 — 선로 · 열차 · 버스만 부른다(출구 · 승강장 띠는 위의 skFill · skEdge 그대로)
// 색을 종이 쪽으로 풀고 채도를 조금 낮춘다: 색조(호선 구분)는 그대로
vec3 skTone(vec3 c,float night){return mix(mix(c,vec3(dot(c,vec3(.3,.59,.11))),.14),skPaper(night),.16);}
// 물감 농담: 넓은 얼룩으로 진해졌다 옅어지고(keep 이 작을수록 종이가 더 비친다) 종이 결이 얹힌다. 결은 무늬가 화소보다 촘촘해지면(멀면) 뺀다 — 밀 때 자글거리지 않게
vec3 skWash(vec3 c,vec2 p,float keep,float night){
  float wide=skNoise(p*.16+3.),mid=skNoise(p*.55+11.),grain=skNoise(p*3.1+29.),far=smoothstep(.12,.4,(fwidth(p.x)+fwidth(p.y))*3.1);
  c=mix(skTone(c,night),skPaper(night),clamp(mix(.5,.08,keep)+(wide*.6+mid*.4-.5)*.7,0.,.85));
  c*=1.-.06*smoothstep(.46,.58,mid)*(1.-smoothstep(.58,.74,mid));   // 물자국 테
  return c*mix(.95+.1*grain,1.,far);
}
// 번진 가장자리: 가는 선 대신 넓게 고인 테 — 가장자리로 갈수록 진하고 굵기 · 세기가 흔들린다(인자는 skEdge 와 같다)
vec3 skPool(vec3 c,vec3 deep,float edge,float unit,float along,float size,float night){
  float shake=skNoise(vec2(along*.3,5.))-.5,press=.5+.5*skNoise(vec2(along*.13,9.)),px=edge/max(unit,1e-5),fit=smoothstep(5.,38.,size);
  return mix(c,mix(c,skTone(deep,night),.7)*mix(.86,1.08,night),(1.-smoothstep(0.,mix(2.2,7.,fit),px+shake*4.*fit))*press*mix(.4,.6,fit));
}
#endif
`;
const swap = (source:string, from:string, to:string) => { if (!source.includes(from)) throw new Error('수채화 셰이더: 바꿀 자리를 못 찾음 — ' + from.slice(0, 40)); return source.replace(from, to) };
const FINISH:Record<ShaderKind, string> = {
  // 선로 · 역: 상판은 노선색으로 칠한 띠(v_q 는 길이 · 폭 −1~1), 레일은 가는 선, 난간 · 옆은 진한 노선색, 나머지는 종이에 옅은 칠
  track: `void main(){skBase();if(v_sk<-.5)return;
  vec3 c=o.rgb/max(o.a,1e-4);int m=int(v_sk+.5);float night=v_skNight;vec2 p=m==0?vec2(v_q.x,v_q.y*4.):v_q.xy;
  if(v_wat>.5||v_wood>.5)return;
  if(m==0){float gap=fwidth(v_q.y),edge=1.-abs(v_q.y);
#ifdef SK_PEN
    c=skFill(mix(skPaper(night),v_skLine,SK_DECK),p*.55,.62,night);
    c=skEdge(c,v_skLine,edge,gap,v_q.x,2./max(gap,1e-4),night);}
  else if(m==1||m==3||m==11)c=skFill(v_skLine,p*.7,.95,night);
#else
    c=skWash(mix(skPaper(night),v_skLine,SK_DECK),p*.55,.6,night);
    c=skPool(c,v_skLine,edge,gap,v_q.x,2./max(gap,1e-4),night);}
  else if(m==1||m==3||m==11)c=skWash(v_skLine,p*.7,.62,night);   // 옆 · 난간: 원색 줄 대신 농담이 있는 붓 길
#endif
  else if(m==5)c=skFill(mix(skPaper(night),v_skLine,SK_DECK*1.35),p*.8,.7,night);
  else if(m==6)c=mix(skInk(night),v_skLine,.25);
  else if(m==7||m==8)c=skFill(mix(mix(c,skPaper(night),m==8?.72:.6),v_skLine,.07),p*.45,.5,night);   // 승강장 바닥 · 지붕: 종이색에 노선색을 아주 옅게
  else c=skFill(mix(c,skPaper(night),.3),p*.6,.35,night);
  o=vec4(clamp(c,0.,1.)*o.a,o.a);}`,
  // 열차: 칸(v_local px) 위에 칠. 노선색 선로에 묻히지 않게 지붕은 종이색 몸에 노선색 띠 둘 + 먹에 가까운 테두리(멀어서 작아도 한 화소 남짓은 남긴다)
  train: `void main(){shade();float a=outColor.a;
  if(u_shadow<.5&&a>.01&&v_face<5.5){
    vec3 c=outColor.rgb/a;float L=v_info.x,W=v_info.y,H=W*.68,night=clamp(u_glow,0.,1.);vec2 p=v_local/max(W,1.)*7.;
#ifdef SK_PEN
    vec3 deep=mix(skInk(0.),v_color,.22);
#else
    vec3 deep=skTone(v_color,0.)*.7;   // 물감: 먹 테두리 대신 같은 색이 고인 테
#endif
    if(v_face<.5){float soft=max(fwidth(v_local.y),1e-4)/max(W,1.);
      c=mix(c,skPaper(0.),.86);
      c=mix(c,v_color,1.-smoothstep(.065-soft,.065+soft,abs(abs(v_local.y)/max(W,1.)-.33)));}
#ifdef SK_PEN
    c=skFill(c,p,.92,0.);
#else
    c=skWash(c,p,.72,0.);
#endif
    float unit=max(max(fwidth(v_local.x),fwidth(v_local.y)),1e-4),edge=1e4,along=v_local.x;
    if(v_face<.5)edge=min(min(v_local.x,L-v_local.x),W*.5-abs(v_local.y));
    else if(v_face<1.5)edge=min(min(v_local.x,L-v_local.x),min(v_local.y,H-v_local.y));
    else if(v_face<3.5){edge=min(W*.5-abs(v_local.x),min(v_local.y,H-v_local.y));}
#ifdef SK_PEN
    c=skEdge(c,deep,max(edge,0.),unit,along/max(W,1.)*9.,W/unit,0.);
    if(v_face<1.5)c=mix(c,deep,(1.-smoothstep(.7,1.7,max(edge,0.)/unit))*.85);
#else
    c=skPool(c,deep,max(edge,0.),unit,along/max(W,1.)*9.,W/unit,0.);
    if(v_face<1.5)c=mix(c,deep,(1.-smoothstep(.6,2.6,max(edge,0.)/unit))*.6);   // 칸이 갈리는 윤곽: 옅고 번지게
#endif
    if(v_info.w>0.&&v_face<1.5)c=skEdge(c,deep,min(v_local.x,v_info.w-v_local.x),unit,v_local.y,W/unit*.6,0.);
    outColor=vec4(clamp(c*mix(1.,.86,night),0.,1.)*a,a);
  }
  outColor*=u_alpha;}`,
  // 승강장 바닥 띠 · 출구 통로
  platform: `void main(){skBase();if(v_tw.x>0.||(v_tw.x<-1.5&&v_tw.x>-2.5)||o.a<=.001)return;
  float a=o.a;vec3 c=o.rgb/a;float unit=max(fwidth(v_local.x),fwidth(v_local.y));vec2 q=v_size*.5-abs(v_local),p=v_local/max(unit*7.,1e-4);
  c=skFill(c,p,.75,u_dark);c=skEdge(c,v_color,max(min(q.x,q.y),0.),unit,(v_local.x+v_local.y)/max(unit*5.,1e-4),min(v_size.x,v_size.y)/max(unit,1e-4),u_dark);
  o=vec4(clamp(c,0.,1.)*a,a);}`,
  // 출구 기둥: 면마다 v_local 0~1
  pillar: `void main(){skBase();if(v_mode<.5||v_mode>2.5)return;
  vec2 unit=max(fwidth(v_local),vec2(1e-4)),px=v_local/unit,rest=(1.-v_local)/unit;vec3 c=o.rgb;
  c=skFill(c,px*.32,.82,0.);
  if(v_mode>1.5){vec2 q=(v_local-v_glyph.xy)/(v_glyph.zw-v_glyph.xy);if(all(greaterThanEqual(q,vec2(0.)))&&all(lessThanEqual(q,vec2(1.)))){
    float a=texture(u_tex,mix(v_guv.xy,v_guv.zw,vec2(q.x,1.-q.y))).a;c=mix(c,v_ink,a);}}   // 번호는 칠 위에 다시 또렷하게
  c=skEdge(c,v_col,min(min(px.x,rest.x),min(px.y,rest.y)),1.,(px.x+px.y)*.25,min(1./unit.x,1./unit.y),0.);
  o=vec4(clamp(c,0.,1.),1.);}`,
  // 버스 · 정류장: 유리 · 번호판 글자는 읽혀야 하니 옅게만
  bus: `void main(){skBase();float m=v_material,a=outColor.a;if(a<=.004||(m>10.5&&m<15.5&&abs(m-12.)>.2)||(m>35.5&&m<37.5))return;
  vec3 c=outColor.rgb/a;vec2 unit=max(fwidth(v_uv),vec2(1e-4));
  if(abs(m-8.)<.2){float d=1.-length((v_uv-.5)*2.);c=skFill(c,v_uv*9.,.8,0.);c=skEdge(c,vec3(.62,.44,.10),max(d,0.),max(unit.x,unit.y)*2.,atan(v_uv.y-.5,v_uv.x-.5)*9.,1./max(unit.x,unit.y),0.);}
  else if(abs(m-12.)<.2)c=skFill(c,v_uv*vec2(8.,3.),1.,0.);
  else{vec2 px=v_uv/unit,rest=(1.-v_uv)/unit;
#ifdef SK_PEN
    c=skFill(c,v_uv*8.+v_normal.xy*3.,.8,0.);
    if(all(greaterThanEqual(v_uv,vec2(0.)))&&all(lessThanEqual(v_uv,vec2(1.)))&&max(unit.x,unit.y)>1e-3)c=skEdge(c,c,min(min(px.x,rest.x),min(px.y,rest.y)),1.,(px.x+px.y)*.25,min(1./unit.x,1./unit.y),0.);}
#else
    c=skWash(c,v_uv*8.+v_normal.xy*3.,.66,0.);
    if(all(greaterThanEqual(v_uv,vec2(0.)))&&all(lessThanEqual(v_uv,vec2(1.)))&&max(unit.x,unit.y)>1e-3)c=skPool(c,c*.8,min(min(px.x,rest.x),min(px.y,rest.y)),1.,(px.x+px.y)*.25,min(1./unit.x,1./unit.y),0.);}
#endif
  outColor=vec4(clamp(c,0.,1.)*a,a);}`,
};
export function restyle(stroke:Stroke, kind:ShaderKind, { vs, fs }:ShaderPair):ShaderPair {
  const defs = `#define SK_DECK ${stroke === 'pen' ? '.2' : '.3'}\n${stroke === 'pen' ? '#define SK_PEN 1\n' : ''}`;
  let vertex = vs, body = fs;
  if (kind === 'track') {   // 재질 번호 · 노선색 · 밤을 조각 셰이더까지 넘긴다(그림자는 −1: 손대지 않는다)
    vertex = swap(vertex, 'out vec3 v_col;', 'flat out float v_sk,v_skNight; flat out vec3 v_skLine; out vec3 v_col;');
    vertex = swap(vertex, 'void main(){', 'void main(){ v_sk = -1.; v_skNight = u_night; v_skLine = u_line;');
    vertex = swap(vertex, 'v_col = c; v_a = u_alpha;', 'v_sk = u_route > 1.5 ? -1. : float(m); v_col = c; v_a = u_alpha;');
    vertex = swap(vertex, 'v_q = m == 0 ?', 'v_q = m != 0 && (a_n == 0. || a_n == 3.) ? vec3(v_w, 0.) : m == 0 ?');   // 눕힌 면은 원래 무늬 자리가 한 점뿐이라(단색으로 칠해졌다) 땅 위 자리로
    body = swap(body, 'in vec3 v_col;', 'flat in float v_sk,v_skNight; flat in vec3 v_skLine; in vec3 v_col;');
  }
  if (kind === 'train') body = swap(body, 'void main(){shade();outColor*=u_alpha;}', defs + COMMON + FINISH.train);
  else body = swap(body, 'void main(){', 'void skBase(){') + '\n' + defs + COMMON + FINISH[kind];
  return { vs: vertex, fs: body };
}
// font 가 없으면(손글씨가 아직 안 왔으면) 기본 글꼴 — 오면 열쇠가 달라져 글자판까지 다시 짓는다
export const strokeLook = (stroke:Stroke, font?:string):ShaderLook => ({ key: `watercolor-${stroke}${font ? '-font' : ''}`, ...(font ? { font } : {}), restyle: (kind, pair) => restyle(stroke, kind, pair) });
