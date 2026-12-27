// 수채화 그림체를 지하철 · 출구 · 버스 · 문화유산 · 궁 나무 · 명소 셰이더에 입힌다: 도형 · 자리 · 움직임은 그대로, 마지막 색만 다시 칠한다.
// paint(시안 A): 물감이 번진 얼룩 · 마르며 고인 가장자리. pen(시안 B): 옅은 칠 · 빗금 · 흔들리는 펜 선. 호선 색상(색조)은 지킨다.
// ink(색 펜 모드): 면은 흰 종이, 노선 · 차의 자기 색 잉크로 그은 선과 빗금. 펜(SK_PEN) 갈래 위에 얹는다 — 문화유산 · 궁 나무 · 명소도 면 없이 검은 윤곽 + 자기 색 펜 선 · 빗금.
import { PAPER_GLSL } from '../../lib/paper_grain.mts';
import { PEN_LINES_GLSL } from '../../lib/pen_lines.mts';
import type { ShaderKind, ShaderLook, ShaderPair } from '../../lib/shader_look.mts';

export type Stroke = 'paint' | 'pen' | 'ink';
const LAY = 'in vec2 v_lay;\n';   // 색 펜 선로: 선로를 따라간 자리 · 가로지른 자리(m)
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
// 모델(문화유산 · 궁 나무 · 명소): 모양 · 무늬는 그대로 두고 칠만 옅게 + 무늬 경계(밝기가 뛰는 자리)에 가는 펜 선. 밤에는 등불이 죽지 않게 칠을 덜 바꾼다
vec3 skModel(vec3 c,vec2 p,float keep,float night){
  float jump=fwidth(dot(c,vec3(.3,.59,.11)));
  vec3 fill=skFill(c,p,keep,night);if(night>.5)fill=mix(c,fill,.45);
  return mix(fill,mix(skInk(night),c,.3),smoothstep(.035,.14,jump)*SK_DETAIL);
}
// 메시 모서리 펜 선: bary 는 삼각형 안 자리, mask 는 선을 그을 변(비트 i = 꼭짓점 i 맞은편 — city/monument_cells.mts edgeMasks). 화면에서 삼각형이 작으면(멀면) 옅어진다
vec3 skMesh(vec3 c,vec3 bary,float mask,vec2 p,float strength,float night){
  vec3 unit=max(fwidth(bary),vec3(1e-5)),px=bary/unit;int bits=int(mask+.5);float edge=1e4;
  if((bits&1)!=0)edge=min(edge,px.x);if((bits&2)!=0)edge=min(edge,px.y);if((bits&4)!=0)edge=min(edge,px.z);
  float shake=skNoise(p*1.9+3.)-.5,press=.55+.45*skNoise(p*.55+9.),fit=1.-smoothstep(.1,.42,max(unit.x,max(unit.y,unit.z)));
#ifdef SK_PEN
  return mix(c,skInk(night),(1.-smoothstep(.55,1.45,edge+shake*.9))*press*fit*strength);
#else
  return mix(c,c*mix(.6,1.25,night),(1.-smoothstep(.6,2.6,edge+shake*1.6))*press*fit*strength);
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
#ifdef SK_INK
// ── 색 펜: 흰 종이 · 먹 · 자기 색 잉크. 아래 #define 뒤로는(FINISH) 펜 갈래의 skFill · skEdge · skPaper · skInk 가 색 펜 것이다
vec3 inkPaper(float night){return mix(vec3(.995,.992,.982),vec3(.15,.165,.195),night);}
vec3 inkBlack(float night){return mix(vec3(.10,.10,.12),vec3(.84,.86,.88),night);}
// 칠 색을 잉크로 — 색이 있으면 또렷한 그 색(노란색처럼 밝으면 종이에서 읽히게 진하게), 무채색이면 먹
vec3 skPen(vec3 c,float night){
  float hi=max(max(c.r,c.g),c.b),low=min(min(c.r,c.g),c.b),lum=dot(c,vec3(.3,.59,.11));vec3 own=(c-low*.55)*min(1.,mix(.52,.8,night)/max(lum-low*.55,.08));
  return mix(inkBlack(night),clamp(own,0.,1.),smoothstep(.10,.30,(hi-low)/max(hi,.05)));}
// 빗금 한 겹: 겉면에 붙은 자리 p 로 긋는다
float skHatch(vec2 p,float gap,float wide){float way=p.x*.8+p.y*.6+.18*skNoise(p*.7);return penLines(way,length(vec2(dFdx(way),dFdy(way))),gap,wide);}
// 면은 종이로 비우고 그 색 펜의 빗금만: 진한 색일수록 또렷하게, 종이빛이면 비운다
vec3 inkFill(vec3 c,vec2 p,float keep,float night){
  float fine=skNoise(p*.9+17.),lum=dot(c,vec3(.3,.59,.11)),sat=max(max(c.r,c.g),c.b)-min(min(c.r,c.g),c.b),deep=clamp(mix(1.-lum,lum,night)*.9+sat*.7,0.,1.);
  return mix(inkPaper(night),skPen(c,night),skHatch(p,mix(6.,4.5,keep),1.15)*smoothstep(.10,.45,deep)*(.62+.38*fine));}
vec3 inkEdge(vec3 c,vec3 deep,float edge,float unit,float along,float size,float night){
  float shake=skNoise(vec2(along*.35,3.))-.5,press=.6+.4*skNoise(vec2(along*.17,9.)),px=edge/max(unit,1e-5),fit=smoothstep(5.,38.,size);
  return mix(c,skPen(deep,night),(1.-smoothstep(mix(.3,.7,fit),mix(1.1,1.8,fit),abs(px-mix(.5,1.,fit)+shake*1.4*fit)))*mix(press,1.,.5)*mix(.5,1.,fit));}
// 메시 모서리 선의 세기(0…1): skMesh 와 같은 자리 · 굵기
float inkMeshLine(vec3 bary,float mask,vec2 p){
  vec3 unit=max(fwidth(bary),vec3(1e-5)),px=bary/unit;int bits=int(mask+.5);float edge=1e4;
  if((bits&1)!=0)edge=min(edge,px.x);if((bits&2)!=0)edge=min(edge,px.y);if((bits&4)!=0)edge=min(edge,px.z);
  float shake=skNoise(p*1.9+3.)-.5,press=.7+.3*skNoise(p*.55+9.),fit=1.-smoothstep(.3,.8,max(unit.x,max(unit.y,unit.z)));
  return (1.-smoothstep(.8,1.8,edge+shake*.8))*press*fit;}
// 무늬 줄(기와골 · 줄눈 · 살): way 가 정수를 지나는 자리에 한 화소 남짓한 선, 줄이 화소보다 촘촘해지면(멀면) 사라진다
float inkRule(float way){float unit=max(fwidth(way),1e-5);return (1.-smoothstep(.45,1.3,abs(fract(way)-.5)/unit))*(1.-smoothstep(.16,.4,unit));}
#define skFill inkFill
#define skEdge inkEdge
#define skPaper inkPaper
#define skInk inkBlack
#endif
`;
// 면을 따라 잰 무늬 자리(미터): 벽은 가로 · 높이, 눕힌 면은 땅 위 자리
const FACE = 'vec3 skN=normalize(v_n);vec2 p=(abs(skN.z)<.5?vec2(abs(skN.y)>abs(skN.x)?v_p.x:v_p.y,v_p.z):v_p.xy)*2.2;';
const swap = (source:string, from:string, to:string) => { if (!source.includes(from)) throw new Error('수채화 셰이더: 바꿀 자리를 못 찾음 — ' + from.slice(0, 40)); return source.replace(from, to) };
const FINISH:Record<ShaderKind, string> = {
  // 선로 · 역: 상판은 노선색으로 칠한 띠(v_q 는 길이 · 폭 −1~1), 레일은 가는 선, 난간 · 옆은 진한 노선색, 나머지는 종이에 옅은 칠
  track: `void main(){skBase();
#ifdef SK_INK
  if(v_sk<-1.5){float a=min(1.,o.a*3.)*skHatch(v_w,6.,1.)*.8;o=vec4(skInk(v_skNight)*a,a);return;}   // 선로 밑 그늘: 면 대신 땅에 붙은 빗금
#endif
  if(v_sk<-.5)return;
  vec3 c=o.rgb/max(o.a,1e-4);int m=int(v_sk+.5);float night=v_skNight;vec2 p=m==0?vec2(v_q.x,v_q.y*4.):v_q.xy;
  if(v_wat>.5||v_wood>.5)return;
#ifdef SK_INK
  // 색 펜 선로: 종이 상판에 노선색 빗금, 양옆은 굵은 노선색 선, 레일은 가는 노선색 선. 멀어 띠가 가늘면 선 하나로 뭉친다
  vec3 pen=skPen(v_skLine,night);
  if(m==0||m==5){float gap=fwidth(v_q.y),size=2./max(gap,1e-4);
    c=skFill(v_skLine,v_lay*vec2(1.,1.35),.4,night);   // 길이 · 폭(m) 자리라 상판과 바닥 띠의 빗금이 한 줄로 이어진다
    if(m==0){c=skEdge(c,v_skLine,1.-abs(v_q.y),gap,v_q.x,size,night);c=mix(c,pen,1.-smoothstep(3.,8.,size));}}
  else if(m==1||m==3||m==11)c=mix(skPaper(night),pen,m==1?.35+.65*skHatch(v_q.xy,3.5,1.4):1.);
  else if(m==6)c=pen;
  else if(m==7||m==8)c=mix(skPaper(night),pen,skHatch(p*vec2(1.,-1.),9.,.9)*.55);
  else c=skFill(mix(c,v_skLine*.8,.5),p*.6,.35,night);
  c=paperOver(c,skPaper(night),m==0||m==5?v_lay:v_q.xy,night>.5);
  o=vec4(clamp(c,0.,1.)*o.a,o.a);return;
#endif
  if(m==0){float gap=fwidth(v_q.y),edge=1.-abs(v_q.y);
#ifdef SK_PEN
    c=skFill(mix(skPaper(night),v_skLine,SK_DECK),p*.55,.62,night);
    c=skEdge(c,v_skLine,edge,gap,v_q.x,2./max(gap,1e-4),night);}
  else if(m==1||m==3||m==11)c=skFill(v_skLine,p*.7,.36,night);   // 옆 · 난간: 원색 띠가 건물 · 나무보다 튀어서 종이가 비치는 옅은 칠 + 빗금으로(색조는 그대로 · 2026-12-27)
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
#ifdef SK_INK
  if(u_shadow>.5&&v_face<.5){float line=min(1.,a*4.5)*skHatch(v_local/max(v_info.y,1.)*7.,6.,1.)*.8;outColor=vec4(skInk(0.)*line,line)*u_alpha;return;}   // 땅 그림자: 면 대신 빗금
#endif
  if(u_shadow<.5&&a>.01&&v_face<5.5){
    vec3 c=outColor.rgb/a;float L=v_info.x,W=v_info.y,H=W*.68,night=clamp(u_glow,0.,1.);vec2 p=v_local/max(W,1.)*7.;
#ifdef SK_INK
    vec3 deep=skInk(0.);
#elif defined(SK_PEN)
    vec3 deep=mix(skInk(0.),v_color,.22);
#else
    vec3 deep=skTone(v_color,0.)*.7;   // 물감: 먹 테두리 대신 같은 색이 고인 테
#endif
    if(v_face<.5){float soft=max(fwidth(v_local.y),1e-4)/max(W,1.);
      c=mix(c,skPaper(0.),.86);
      c=mix(c,v_color,1.-smoothstep(.065-soft,.065+soft,abs(abs(v_local.y)/max(W,1.)-.33)));}
#ifdef SK_INK
    // 흰 종이 몸에 노선색 펜: 지붕은 양옆 두 띠, 옆 · 앞은 아래쪽 절반을 빗금으로. 창 · 문의 어두운 자리는 먹 빗금
    float across=v_face<.5?abs(v_local.y)/max(W,1.)*2.:v_local.y/max(H,1.),band=v_face<.5?smoothstep(.30,.36,across):1.-smoothstep(.42,.50,across),dim=1.-smoothstep(.25,.5,dot(c,vec3(.3,.59,.11)));
    c=mix(skPaper(0.),skPen(v_color,0.),band*max(skHatch(p,3.6,1.5),.10));
    if(v_face>.5)c=mix(c,skInk(0.),(1.-band)*dim*skHatch(p*vec2(1.,-1.),4.,1.)*.8);
#elif defined(SK_PEN)
    c=skFill(c,p,.45,0.);   // 건물처럼 종이가 비치게(노선 색조는 그대로 · 먹 테두리가 윤곽을 잡는다)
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
#ifdef SK_INK
    c=paperOver(c,skPaper(0.),p,false);
#endif
    outColor=vec4(clamp(c*mix(1.,.86,night),0.,1.)*a,a);
  }
  outColor*=u_alpha;}`,
  // 승강장 바닥 띠 · 출구 통로
  platform: `void main(){skBase();if(v_tw.x>0.||(v_tw.x<-1.5&&v_tw.x>-2.5)||o.a<=.001)return;
  float a=o.a;vec3 c=o.rgb/a;float unit=max(fwidth(v_local.x),fwidth(v_local.y));vec2 q=v_size*.5-abs(v_local),p=v_local/max(unit*7.,1e-4);
  c=skFill(c,p,.75,u_dark);c=skEdge(c,v_color,max(min(q.x,q.y),0.),unit,(v_local.x+v_local.y)/max(unit*5.,1e-4),min(v_size.x,v_size.y)/max(unit,1e-4),u_dark);
#ifdef SK_INK
  c=paperOver(c,skPaper(u_dark),v_local,u_dark>.5);
#endif
  o=vec4(clamp(c,0.,1.)*a,a);}`,
  // 출구 기둥: 면마다 v_local 0~1
  pillar: `void main(){skBase();if(v_mode<.5||v_mode>2.5)return;
  vec2 unit=max(fwidth(v_local),vec2(1e-4)),px=v_local/unit,rest=(1.-v_local)/unit;vec3 c=o.rgb;
#ifdef SK_INK
  c=v_mode>1.5?skPaper(0.):paperOver(skFill(v_col,px*.32,.82,0.),skPaper(0.),v_local,false);   // 번호가 있는 면은 종이로 비워 읽히게
#else
  c=skFill(c,px*.32,.82,0.);
#endif
  if(v_mode>1.5){vec2 q=(v_local-v_glyph.xy)/(v_glyph.zw-v_glyph.xy);if(all(greaterThanEqual(q,vec2(0.)))&&all(lessThanEqual(q,vec2(1.)))){
    float a=texture(u_tex,mix(v_guv.xy,v_guv.zw,vec2(q.x,1.-q.y))).a;
#ifdef SK_INK
    c=mix(c,skPen(v_col,0.)*.75,a);
#else
    c=mix(c,v_ink,a);
#endif
  }}   // 번호는 칠 위에 다시 또렷하게
  c=skEdge(c,v_col,min(min(px.x,rest.x),min(px.y,rest.y)),1.,(px.x+px.y)*.25,min(1./unit.x,1./unit.y),0.);
  o=vec4(clamp(c,0.,1.),1.);}`,
  // 버스 · 정류장: 유리 · 번호판 글자는 읽혀야 하니 옅게만
  bus: `void main(){skBase();float m=v_material,a=outColor.a;if(a<=.004||(m>10.5&&m<15.5&&abs(m-12.)>.2)||(m>35.5&&m<37.5))return;
  vec3 c=outColor.rgb/a;vec2 unit=max(fwidth(v_uv),vec2(1e-4));
  if(abs(m-8.)<.2){float d=1.-length((v_uv-.5)*2.);c=skFill(c,v_uv*9.,.8,0.);
#ifdef SK_INK
    c=dot(outColor.rgb/a,vec3(.3,.59,.11))<.4?skInk(0.):skPaper(0.);   // 정류장 표시: 종이 동그라미 + 먹 그림
#endif
    c=skEdge(c,vec3(.62,.44,.10),max(d,0.),max(unit.x,unit.y)*2.,atan(v_uv.y-.5,v_uv.x-.5)*9.,1./max(unit.x,unit.y),0.);}
  else if(abs(m-12.)<.2){
#ifndef SK_INK
    c=skFill(c,v_uv*vec2(8.,3.),1.,0.);
#endif
  }
  else{vec2 px=v_uv/unit,rest=(1.-v_uv)/unit;
#ifdef SK_PEN
#ifdef SK_INK
    c=paperOver(skFill(c,v_uv*8.+v_normal.xy*3.,.8,0.),skPaper(0.),v_uv*8.,false);
#else
    c=skFill(c,v_uv*8.+v_normal.xy*3.,.45,0.);
#endif
    if(all(greaterThanEqual(v_uv,vec2(0.)))&&all(lessThanEqual(v_uv,vec2(1.)))&&max(unit.x,unit.y)>1e-3)c=skEdge(c,c,min(min(px.x,rest.x),min(px.y,rest.y)),1.,(px.x+px.y)*.25,min(1./unit.x,1./unit.y),0.);}
#else
    c=skWash(c,v_uv*8.+v_normal.xy*3.,.66,0.);
    if(all(greaterThanEqual(v_uv,vec2(0.)))&&all(lessThanEqual(v_uv,vec2(1.)))&&max(unit.x,unit.y)>1e-3)c=skPool(c,c*.8,min(min(px.x,rest.x),min(px.y,rest.y)),1.,(px.x+px.y)*.25,min(1./unit.x,1./unit.y),0.);}
#endif
  outColor=vec4(clamp(c,0.,1.)*a,a);}`,
  // 문화유산(궁 · 문 · 동상 …): 재질 무늬(기와골 · 줄눈 · 단청)는 원래 셰이더가 그린 그대로, 그 위에 옅은 칠 · 무늬 경계 선 · 모서리 펜 선
  // 색 펜: 면은 종이로 비우고 선만 — 검은 윤곽(메시 모서리) · 재질 무늬 줄(기와골 · 돌 줄눈 · 벽돌 · 창살 · 단청 칸) · 그늘 빗금. 무늬 줄 · 빗금은 그 재질 색(u_col)의 펜, 무채색 재질은 먹
  monument: `void main(){skBase();${FACE}
#ifdef SK_INK
  int k=int(v_k.x+.5);float s=v_k.y,night=u_night,side=1.-abs(skN.z),along=abs(skN.y)>abs(skN.x)?v_p.x:v_p.y,rule=0.,shade=0.,tint=0.,gap=4.,rim=0.;
  vec3 mat=u_col[k],own=mat;float facing=max(dot(skN,u_light),0.);
  if(k==5){float way=s/.5;rule=penLines(way,fwidth(way),5.,1.1)*.9*step(1e-5,fwidth(way));own=vec3(.22,.36,.56);tint=.12;}   // 기와골: 쪽빛 펜(잿빛 기와를 먹으로 그으면 지붕이 까매진다)
  else if(k==21){float way=s/.5;rule=penLines(way,fwidth(way),5.,1.1)*.9*step(1e-5,fwidth(way));tint=.2;}   // 청기와: 제 색
  else if(k==0){float rows=v_p.z/.62;if(side>.5)rule=max(inkRule(rows),inkRule((along+floor(rows)*.83)/1.6)*.7)*.7;}   // 화강암 줄눈
  else if(k==14||k==25||k==32){float rows=v_p.z/.33;rule=max(inkRule(rows),inkRule((along+floor(rows)*.39)/.78)*.6)*.5;if(k==25)tint=.3;}   // 벽돌: 세 단에 한 줄(다 그으면 까매진다) · 붉은 벽돌은 붉은 빗금
  else if(k==11)rule=max(inkRule(v_p.x/1.8),inkRule(v_p.y/1.8))*.32;   // 월대 판석
  else if(k==20)rule=max(inkRule(along/.42),inkRule(v_p.z/.52))*.6;   // 창살
  else if(k==7){if(side>.5)rule=inkRule(along/.34)*.6;tint=.3;}   // 판문 널
  else if(k==3||k==15){rule=inkRule(along/1.55)*.8;own=o.rgb;tint=1.;}   // 단청 · 공포: 칸마다 붉고 푸르게(원래 셰이더가 칠한 칸 색)
  else if(k==8){rule=inkRule(s/.4)*.8;own=u_col[2];tint=.8;}   // 처마 끝 서까래
  else if(k==10){rule=inkRule(s/.36)*.6;own=u_col[2];tint=.5;}   // 처마 밑
  else if(k==2)tint=.9;   // 기둥
  else if(k==9){own=vec3(.85,.65,.24);rule=smoothstep(.3,.5,dot(o.rgb,vec3(.3,.59,.11)));shade=.5;}   // 현판: 금빛 테두리 · 글자는 선으로, 검은 바탕은 빗금
  else if(k==12)shade=.9;   // 문 안 · 홍예 속: 어둡게
  else if(k==4)shade=.6;
  else if(k==16||k==17){tint=.5;gap=8.;if(k==16)own=clamp(mix(vec3(dot(mat,vec3(.3,.59,.11))),mat,2.6),0.,1.);   // 동상: 금빛 펜 · 청동은 제 빛깔을 진하게 올린 펜(그대로면 먹과 안 갈린다). 빗금은 성기게
    if(night>.5)own/=max(max(own.r,own.g),max(own.b,.05));   // 밤 팔레트는 어두워 펜이 종이에 묻힌다 — 빛깔은 두고 밝기만 올린다
    float turn=abs(dot(skN,normalize(v_view)));rim=(1.-smoothstep(1.,2.4,turn/max(fwidth(turn),1e-5)))*.95;}   // 둥근 몸(머리 · 팔 · 옷자락)마다 보는 쪽에서 돌아 넘어가는 자리에 먹 윤곽선 — 모서리가 없는 곡면이라 메시 모서리 선이 안 생긴다
  else if(k==30||k==22||k==23||k==28||k==33)tint=.5;   // 풀 · 초가 · 나무 뼈대 · 청록 칠 · 동판: 제 색 빗금
  else if(k==18)rule=max(inkRule(v_p.z/2.6),inkRule(along/3.4))*.4;
  else if(k==24){rule=inkRule(s/.6)*.5;tint=.25;}
  else if(k==26||k==34||k==27){rule=max(inkRule(along/1.4),inkRule(v_p.z/1.4))*.5;tint=.2;}
  else if(k==31){float rows=v_p.z/.42;if(side>.5)rule=max(inkRule(rows),inkRule((along+floor(rows)*.37)/.8)*.7)*.6;}
  shade=max(shade,side*(1.-smoothstep(.05,.45,facing))*.55);   // 해를 등진 벽
  if(night>.5&&(k==12||k==20||k==27)){own=vec3(1.,.62,.28);tint=1.;shade=0.;}   // 밤: 문 안 · 창호 · 유리창의 등불은 주황 펜 빗금으로
  vec3 black=skInk(night),pen=skPen(own,night);
  float hatch=max(shade*skHatch(p,5.,1.),tint*.75*skHatch(p*vec2(1.,-1.)+3.,gap,1.2));
  vec3 drawn=mix(skPaper(night),pen,clamp(max(rule,hatch),0.,1.));
  drawn=mix(drawn,black,max(inkMeshLine(v_bary,v_edge,p)*.95,rim));
  drawn=paperOver(drawn,skPaper(night),p,night>.5);
  o=vec4(clamp(drawn,0.,1.),1.);return;
#endif
  vec3 c=skModel(o.rgb,p,.55,u_night);
  o=vec4(clamp(skMesh(c,v_bary,v_edge,p,.85,u_night),0.,1.),1.);}`,
  // 궁 안 나무: 수관은 면이 잘아 모서리 선을 옅게(철망처럼 보이지 않게)
  // 색 펜: 둘레 나무와 같은 초록 · 분홍 펜(modes/colorpen/style.mts props) — 종이 몸에 자기 색 윤곽 · 그늘 쪽 빗금. 줄기는 갈색, 감은 주황
  grove: `void main(){skBase();${FACE}
#ifdef SK_INK
  int k=int(v_k+.5);float night=u_night,facing=max(dot(skN,u_light),0.);
  vec3 pen=v_h>.74?vec3(.85,.34,.54):v_h>.37?vec3(.18,.55,.29):vec3(.12,.48,.33);
  if(k==1)pen=vec3(.12,.48,.33);else if(k==0||k==6)pen=vec3(.36,.27,.21);else if(k==5)pen=vec3(.85,.45,.12);
  pen=mix(pen,mix(pen,vec3(1.),.35),night);
  float hatch=skHatch(p,4.5,1.1)*mix(.2,.8,1.-smoothstep(.1,.6,facing));
  vec3 drawn=mix(skPaper(night),pen,max(hatch,inkMeshLine(v_bary,v_edge,p)*.9));
  drawn=paperOver(drawn,skPaper(night),p,night>.5);
  o=vec4(clamp(drawn,0.,1.),1.);return;
#endif
  vec3 c=skModel(o.rgb,p,.5,u_night);
  o=vec4(clamp(skMesh(c,v_bary,v_edge,p,.5,u_night),0.,1.),1.);}`,
  // 롯데월드타워: 둘레 몫 · 높이로 무늬 자리. 세로줄 · 층 줄 · 왕관 격자가 펜 선이 된다
  // 색 펜: 종이 몸에 유리 색(u_glass)의 펜으로 세로줄 · 층 줄 · 그늘 빗금, 솔기 · 왕관 격자 · 몸 가장자리는 먹. 밤엔 불 켠 칸만 창 빛(u_win) 펜. 조선 목탑(u_woodTower)은 펜 칠 그대로
  landmark: `void main(){skBase();
#ifdef SK_INK
  if(u_woodTower<.5){
    float s=v_m.x,kind=v_m.y,z=v_p.z,night=u_night,slope=max(fwidth(s),1e-6);vec3 skN=normalize(v_n);vec2 p=vec2(s*260.,z);
    vec3 black=skInk(night),glass=skPen(clamp(mix(vec3(dot(u_glass,vec3(.3,.59,.11))),u_glass,mix(3.,1.6,night)),0.,1.),night);
    float post=s*64.,level=z/4.3,ribs=penLines(post,fwidth(post),7.,1.1)*.85,floors=penLines(level,fwidth(level),9.,1.)*.45;
    float shade=(1.-smoothstep(.05,.5,max(dot(skN,u_light),0.)))*(1.-abs(skN.z))*.6*skHatch(p,5.,1.);
    vec3 drawn=mix(skPaper(night),glass,clamp(max(max(ribs,floors),shade),0.,1.));
    if(night>.5){vec2 cell=vec2(floor(s*128.),floor(level));if(skHash(cell)<.16)drawn=mix(drawn,skPen(u_win,night),skHatch(p*vec2(1.,-1.),3.,1.2)*.9);}
    float crown=smoothstep(u_lattice-60.,u_lattice+10.,z);
    if(crown>0.){float up=s*40.+z/9.,down=s*40.-z/9.;drawn=mix(drawn,black,max(inkRule(up),inkRule(down))*crown*.8);}
    if(kind>.5)drawn=mix(skPaper(night),black,kind>1.5?0.:skHatch(p,4.,1.)*.8);   // 윗면은 종이, 두 갈래 사이 안쪽 면은 먹 빗금
    float seam=min(min(abs(s),abs(s-.5)),abs(s-1.))/slope;
    drawn=mix(drawn,black,(1.-smoothstep(.6,1.8,seam))*.95);   // 솔기 모서리
    drawn=paperOver(drawn,skPaper(night),p,night>.5);
    o=vec4(clamp(drawn,0.,1.),1.);return;}
#endif
  o=vec4(clamp(skModel(o.rgb,vec2(v_m.x*90.,v_p.z*.35),.5,u_night),0.,1.),1.);}`,
  // 아래 셋은 색 펜에서만 쓴다(restyle 이 수채화 · 옛 펜은 원래 글자를 돌려준다)
  // 내 위치 캐릭터: 자기 색을 옅게 칠한 위에 같은 색 빗금, 상자 모서리는 먹 선(작은 면 — 볼 · 눈빛 — 은 선이 면을 덮지 않게 뺀다). 알파는 원래 것 그대로(가림 비침)
  avatar: `in vec2 v_quad,v_face;
void main(){skBase();float a=o.a,night=u_dark;
  if(v_part>4.5&&v_part<5.5){float d=length(v_disc)+.09*(skNoise(v_disc*3.+4.)-.5),wide=max(fwidth(d),1e-4);   // 발밑: 빗금 그늘 + 손으로 그린 고리
    float ring=1.-smoothstep(.7,1.5,abs(d-.84)/wide),core=skHatch(v_disc,3.6,1.2)*(1.-smoothstep(.5,.66,d));a=max(ring*.85,core*.7)*u_fade;if(a<.005)discard;o=vec4(skInk(night)*a,a);return;}
  vec3 c=v_color;float lum=dot(c,vec3(.3,.59,.11)),sat=max(max(c.r,c.g),c.b)-min(min(c.r,c.g),c.b),lit=o.g/max(a*max(c.g,.02),1e-4);
  vec3 deep=mix(c*.72,skPen(c,0.),.25);float dark=1.-smoothstep(.12,.3,lum);
  vec3 drawn=mix(mix(vec3(.995,.992,.982),c,sat>.2?.72:.5),deep,skHatch(v_face,4.2,1.3)*(.35+.6*(1.-smoothstep(.78,.98,lit)))*smoothstep(.02,.2,sat));
  drawn=mix(drawn,c,dark);
  vec2 unit=max(fwidth(v_quad),vec2(1e-5)),px=min(v_quad,1.-v_quad)/unit;float size=1./max(unit.x,unit.y),shake=skNoise(v_face*2.3+3.)-.5;
  drawn=mix(drawn,vec3(.08,.08,.10),(1.-smoothstep(.5,1.5,min(px.x,px.y)+shake*.8))*smoothstep(3.5,8.,size)*(1.-dark));
  drawn=paperOver(drawn,vec3(.995,.992,.982),v_face,false);
  o=vec4(clamp(drawn,0.,1.)*a,a);}`,
  // 폰이 향한 쪽 부채꼴: 발밑에서 퍼져 나가는 펜 줄
  beam: `void main(){skBase();float way=atan(v_at.y,v_at.x)*14.+.5*skNoise(v_at*5.),line=1.-smoothstep(.16,.3,abs(fract(way)-.5));o*=mix(.22,1.25,line);o=min(o,vec4(1.));}`,
  // 궁 횃불(밤에만 그린다): 기둥 · 불통은 자기 색 펜 선, 불꽃은 주황 · 노랑으로 겹쳐 그은 줄. 땅에 번지는 빛(3)은 그대로
  torch: `in vec3 v_bary;flat in float v_edge;
void main(){skBase();int k=int(v_k+.5);if(k==3)return;
  vec2 p=vec2(v_p.x+v_p.y,v_p.z)*9.;vec3 pen,drawn;
  if(k==2){float t=clamp((v_p.z-2.)/.72,0.,1.);pen=mix(vec3(1.,.50,.10),vec3(1.,.90,.46),t);
    float lick=skHatch(vec2(p.x*1.3+.5*sin(v_p.z*9.+u_time*5.+v_ph),p.y*.25),3.4,1.5);
    drawn=mix(mix(vec3(.95,.36,.06),vec3(1.,.72,.24),t),vec3(1.,.95,.66),max(lick,inkMeshLine(v_bary,v_edge,p)));o=vec4(drawn,1.);return;}
  pen=k==0?vec3(.86,.62,.42):vec3(.84,.86,.88);float near=exp(-max(1.9-v_p.z,0.)*1.4);
  drawn=mix(skPaper(1.),pen,max(skHatch(p,3.6,1.2)*.75,inkMeshLine(v_bary,v_edge,p)));drawn=mix(drawn,vec3(1.,.66,.32),near*.3);
  o=vec4(clamp(paperOver(drawn,skPaper(1.),p,true),0.,1.),1.);}`,
};
// 모서리 펜 선을 긋는 모델: 변 표시(a_edge)와 삼각형 안 자리를 조각 셰이더까지 넘긴다
const EDGE_OUT = ' flat out float v_edge; out vec3 v_bary;', EDGE_IN = ' flat in float v_edge; in vec3 v_bary;', EDGE_SET = ' v_edge = a_edge; v_bary = vec3(equal(ivec3(gl_VertexID % 3), ivec3(0, 1, 2)));';
export function restyle(stroke:Stroke, kind:ShaderKind, { vs, fs }:ShaderPair):ShaderPair {
  const ink = stroke === 'ink', pen = stroke !== 'paint';
  if (!ink && (kind === 'avatar' || kind === 'beam' || kind === 'torch')) return { vs, fs };
  const defs = `#define SK_DECK ${pen ? '.2' : '.3'}\n#define SK_DETAIL ${pen ? '.6' : '.35'}\n${pen ? '#define SK_PEN 1\n' : ''}${ink ? '#define SK_INK 1\n' + (kind === 'track' ? LAY : '') + PEN_LINES_GLSL + PAPER_GLSL : ''}`;
  let vertex = vs, body = fs;
  if (kind === 'track' && ink) {   // 선로 밑 그늘(−2)과 빗금 자리(길이 · 폭 m)를 넘긴다
    vertex = swap(vertex, 'v_col = u_shade; v_a = u_alpha; return;', 'v_sk = -2.; v_w = p.xy / u_mu; v_col = u_shade; v_a = u_alpha; return;');
    vertex = swap(vertex, 'gl_Position = u_matrix * vec4(p, 1.);\n', 'gl_Position = u_matrix * vec4(p, 1.); v_lay = vec2(a_s, lat / u_mu);\n');
    vertex = swap(vertex, 'void main(){', 'out vec2 v_lay;\nvoid main(){');
  }
  if (kind === 'track') {   // 재질 번호 · 노선색 · 밤을 조각 셰이더까지 넘긴다(그림자는 −1: 손대지 않는다)
    vertex = swap(vertex, 'out vec3 v_col;', 'flat out float v_sk,v_skNight; flat out vec3 v_skLine; out vec3 v_col;');
    vertex = swap(vertex, 'void main(){', 'void main(){ v_sk = -1.; v_skNight = u_night; v_skLine = u_line;');
    vertex = swap(vertex, 'v_col = c; v_a = u_alpha;', 'v_sk = u_route > 1.5 ? -1. : float(m); v_col = c; v_a = u_alpha;');
    vertex = swap(vertex, 'v_q = m == 0 ?', 'v_q = m != 0 && (a_n == 0. || a_n == 3.) ? vec3(v_w, 0.) : m == 0 ?');   // 눕힌 면은 원래 무늬 자리가 한 점뿐이라(단색으로 칠해졌다) 땅 위 자리로
    body = swap(body, 'in vec3 v_col;', 'flat in float v_sk,v_skNight; flat in vec3 v_skLine; in vec3 v_col;');
  }
  if (kind === 'monument') {
    vertex = swap(vertex, 'layout(location=2) in vec2 a_kind;', 'layout(location=2) in vec2 a_kind; layout(location=3) in float a_edge;');
    vertex = swap(vertex, 'out vec3 v_n, v_p; out vec2 v_k;', 'out vec3 v_n, v_p; out vec2 v_k;' + EDGE_OUT);
    vertex = swap(vertex, 'v_p = a_pos; v_k = a_kind;', 'v_p = a_pos; v_k = a_kind;' + EDGE_SET);
    body = swap(body, 'in vec3 v_n, v_p; in vec2 v_k;', 'in vec3 v_n, v_p; in vec2 v_k;' + EDGE_IN + (ink ? ' in vec3 v_view;' : ''));
    if (ink) {   // 보는 방향(지역 미터): 화면 자리가 안 바뀌는 쪽 = 두 평면(행 0 − x·행 3, 행 1 − y·행 3)이 만나는 선. 동상 윤곽선이 쓴다
      vertex = swap(vertex, 'out vec3 v_n, v_p; out vec2 v_k;', 'out vec3 v_n, v_p; out vec2 v_k; out vec3 v_view;');
      vertex = swap(vertex, 'gl_Position = u_matrix * vec4((u_at + q) * u_mu, a_pos.z * u_mu * u_grow, 1.);', 'gl_Position = u_matrix * vec4((u_at + q) * u_mu, a_pos.z * u_mu * u_grow, 1.);'
        + ' vec3 skDepth = vec3(u_matrix[0][3], u_matrix[1][3], u_matrix[2][3]); vec2 skAt = gl_Position.xy / gl_Position.w;'
        + ' vec3 skSee = cross(vec3(u_matrix[0][0], u_matrix[1][0], u_matrix[2][0]) - skAt.x * skDepth, vec3(u_matrix[0][1], u_matrix[1][1], u_matrix[2][1]) - skAt.y * skDepth); v_view = vec3(skSee.xy, skSee.z / max(u_grow, 1e-3));');
    }
  }
  if (kind === 'grove') {   // 나무는 무늬 자리(숲 기준 미터)도 넘긴다
    vertex = swap(vertex, 'in vec4 a_inst;', 'in vec4 a_inst; layout(location=4) in float a_edge;');
    vertex = swap(vertex, 'out vec3 v_n; out float v_k; out float v_h;', 'out vec3 v_n, v_p; out float v_k; out float v_h;' + EDGE_OUT);
    vertex = swap(vertex, 'v_k = a_kind;', 'v_k = a_kind; v_p = vec3(q, p.z);' + EDGE_SET);
    body = swap(body, 'in vec3 v_n; in float v_k; in float v_h;', 'in vec3 v_n, v_p; in float v_k; in float v_h;' + EDGE_IN);
  }
  if (kind === 'avatar') {   // 면마다 네모 안 자리(꼭짓점 여섯 = 0 1 2 · 0 2 3)와 몸에 붙은 무늬 자리
    vertex = swap(vertex, 'void main(){vec3 p=a_pos,n=a_normal;', 'out vec2 v_quad,v_face;\nvoid main(){int corner=gl_VertexID%6;v_quad=vec2(corner==1||corner==2||corner==4?1.:0.,corner==2||corner==4||corner==5?1.:0.);vec3 side=abs(a_normal);v_face=(side.z>.5?a_pos.xy:side.y>.5?a_pos.xz:a_pos.yz)*24.;vec3 p=a_pos,n=a_normal;');
  }
  if (kind === 'torch') {   // 삼각형 안 자리 · 그을 변(네모를 둘로 나눈 대각선은 뺀다 — 기둥 · 불통은 둘씩, 불꽃은 한 면이 셋: monument_torches.mts buildSolid)
    vertex = swap(vertex, 'void main(){', 'out vec3 v_bary; flat out float v_edge;\nvoid main(){ v_bary = vec3(equal(ivec3(gl_VertexID % 3), ivec3(0, 1, 2))); int face = gl_VertexID / 3; v_edge = (a_kind > 1.5 ? (face - 20) % 3 : face % 2) == 0 ? 5. : 3.;');
  }
  if (kind === 'train') body = swap(body, 'void main(){shade();outColor*=u_alpha;}', defs + COMMON + FINISH.train);
  else body = swap(body, 'void main(){', 'void skBase(){') + '\n' + defs + COMMON + FINISH[kind];
  return { vs: vertex, fs: body };
}
// font 가 없으면(손글씨가 아직 안 왔으면) 기본 글꼴 — 오면 열쇠가 달라져 글자판까지 다시 짓는다
export const strokeLook = (stroke:Stroke, font?:string):ShaderLook => ({ key: `watercolor-${stroke}${font ? '-font' : ''}`, ...(font ? { font } : {}), edges: true, restyle: (kind, pair) => restyle(stroke, kind, pair) });
