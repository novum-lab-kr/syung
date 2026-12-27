// 수채화 모드의 건물 칠(팩 watercolor): 도형은 그대로, 색만 — 번진 얼룩 · 발치의 이끼빛 · 흔들리는 펜 선. buildings.mts 의 shade() 끝에서 부른다.
import { PAPER_GLSL, type PaperGrain } from '../lib/paper_grain.mts';
import { PEN_LINES_GLSL } from '../lib/pen_lines.mts';
export interface WatercolorSpec {
  lines?:boolean;                            // 선으로 그린 그림(색 펜): 물감 대신 흰 종이 + 빗금 + 끊기지 않는 윤곽선
  blotch:number; pale:number; moss:number;   // 벽 · 지붕 얼룩 세기, 종이색으로 바래는 몫, 발치가 땅색으로 물드는 몫
  ink:number; inkWidth:number;               // 펜 선 진하기 · 굵기(px)
  windows:number;                            // 남기는 창의 몫(0~1) — 손그림은 창을 다 그리지 않는다
  wash:number; grain:number;                 // 땅 번짐 · 종이결 세기(web/modes/sketch/ground.mts)
  paper?:Record<'light' | 'dark', PaperGrain>;   // 색 펜: 번짐 대신 도화지 결(lib/paper_grain.mts)
  plot:{ light:string; dark:string };        // 낮은 집의 바닥 도형 색
  road:'brush' | 'pen';                      // 길: 거친 붓 · 펜 테두리
  pool?:number; rim?:number;                 // 물감 모드: 마르며 가장자리에 고인 물감 몫(없으면 .5) · 펜 선 자리에 긋는 같은 색 진한 테(없으면 0)
  glaze?:number;                             // 땅: 겹쳐 칠한 붓질(마른 위에 한 번 더 — 경계가 또렷한 옅은 겹) 세기(없으면 0)
}
// col 은 선형 색이라 화면 색으로 바꿔 칠하고 되돌린다. 얼룩은 화소마다 값 잡음 두 겹뿐
export const WATERCOLOR_GLSL = PEN_LINES_GLSL + `
float wcCell(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(hash(vec3(i,7.0)),hash(vec3(i+vec2(1.0,0.0),7.0)),f.x),mix(hash(vec3(i+vec2(0.0,1.0),7.0)),hash(vec3(i+vec2(1.0,1.0),7.0)),f.x),f.y);}
#ifdef WC_LINES
${PAPER_GLSL}
// 펜으로 그린 건물: 면은 빈 종이, 명암은 빗금(더 어두운 면은 겹빗금), 모서리 · 처마 · 발치는 굵고 강약 있는 선, 창 · 층은 가는 선
flat in float v_back;   // 1 = 등진 벽의 윗변 띠(정점 셰이더가 접은 것): 통째로 펜 선
vec3 watercolor(vec3 col,int kind,float H,float seed,bool night){
  bool wall=kind==0||kind==2;vec3 c=toSrgb(col),n=normalize(v_n);
  vec3 paper=night?vec3(0.150,0.165,0.195):vec3(0.995,0.992,0.982),ink=night?vec3(0.86,0.88,0.90):vec3(0.085,0.085,0.105);
  if(v_back>0.5)return pow(mix(paper,ink,night?0.62:0.94),vec3(2.2));
  vec2 p=(wall?vec2(v_u,v_z):v_wm)+seed*3.7;
  float metre=wall?max(fwidth(v_u),fwidth(v_z)):max(fwidth(v_wm.x),fwidth(v_wm.y)),tone=dot(c,vec3(0.3,0.59,0.11)),jump=fwidth(tone);
  bool lamp=night&&tone>0.45;   // 밤에 켜진 창은 색을 남긴다
  c=lamp?c:mix(paper,c,WC_TINT);
  float line=0.0,shake=(wcCell(p*0.6+31.0)-0.5)*1.5*(1.0-smoothstep(0.35,1.1,metre));
  if(kind==0){
    float len=(v_wall.y+v_wall.z*256.0)*0.05,w=mod(floor(v_wall.w/64.0),2.0);bool absU=(int(v_bld.w+0.5)&1)!=0,sharpL=w>0.5,sharpR=v_wall.w>=128.0;   // 타일 가장자리에서 잘린 벽은 세로선 없음
    float uw=max(fwidth(v_u),1e-4),zw=max(fwidth(v_z),1e-4),left=!absU&&sharpL?v_u/uw:99.0,right=!absU&&sharpR?(len-v_u)/uw:99.0,top=(H-v_z)/zw,foot=v_z/zw;
    // 빛을 해에서 40도 비껴 받게 해, 보이는 두 면이 같은 밝기로 비지 않게 한다
    vec2 sun=normalize(u_sun.xy+vec2(1e-4));sun=vec2(sun.x*0.77-sun.y*0.64,sun.x*0.64+sun.y*0.77);
    float dark=1.0-smoothstep(0.05,0.55,dot(n.xy,sun)),face=smoothstep(5.0,16.0,len/uw);
    // 빗금 자리: 평평한 벽은 벽을 따라, 둥근 벽(모서리 없이 이어진 조각)은 땅 자리로 재어 조각 사이에서 줄이 끊기지 않게
    float walk=sharpL&&sharpR?v_u:v_wm.x*0.86+v_wm.y*0.5,bend=0.22*wcCell(p*0.30),lay=0.72+0.28*wcCell(p*0.17+9.0);
    float one=walk*0.80+v_z*0.60+bend+1.1*wcCell(p*0.06+4.0),two=walk*0.74-v_z*0.67+bend,room=mix(0.55,1.0,max(face,1.0-step(1.5,float(sharpL)+float(sharpR))));
    float s1=length(vec2(dFdx(one),dFdy(one))),s2=length(vec2(dFdx(two),dFdy(two)));
    line=penLines(one,s1,7.0,1.0)*smoothstep(0.15,0.5,dark)*0.66*room*lay;
    line=max(line,penLines(two,s2,7.0,0.9)*smoothstep(0.93,1.0,dark)*0.62*room*smoothstep(0.50,0.66,wcCell(vec2(v_u*0.05,v_z*0.035)+seed)*0.7+0.55*(1.0-v_z/max(H,1.0))));   // 겹빗금: 가장 어두운 면, 아래쪽일수록
    // 층 선: 밝은 면에 끊어 그은 가는 가로 획
    float floorSlope=length(vec2(dFdx(v_z),dFdy(v_z))),dash=smoothstep(0.44,0.56,wcCell(vec2(v_u*0.16+seed,floor(v_z/3.4)*3.1)));
    line=max(line,penLines(v_z+0.10*wcCell(p*0.4),floorSlope,8.0,0.7)*dash*0.40*face*(1.0-smoothstep(0.1,0.5,dark))*smoothstep(4.0,9.0,min(min(left,right),min(top,foot))));
    // 바깥 윤곽: 눌렀다 뗀 굵은 선 + 안쪽에 한 번 더 스친 가는 선
    float press=wcCell(p*0.16+53.0),wide=WC_INKW*(0.72+0.62*press)*mix(0.62,1.0,smoothstep(12.0,60.0,len/uw)),side=min(left,right)-0.6+shake*0.6,cap=min(top,foot+0.3)-0.6+shake*0.6;
    line=max(line,max((1.0-smoothstep(wide-0.5,wide+0.5,side))*face,1.0-smoothstep(wide-0.5,wide+0.5,cap))*(0.84+0.16*press)*WC_INK);
    float again=min(min(left,right),top)-4.2+shake*1.9;
    line=max(line,(1.0-smoothstep(0.2,1.0,abs(again)))*0.52*face*smoothstep(0.42,0.6,wcCell(p*0.12+77.0)));
  }else if(!wall){   // 옥상: 군데군데 스친 빗금
    float way=v_wm.x*0.6+v_wm.y*0.8,slope=length(vec2(dFdx(way),dFdy(way)));
    line=penLines(way+0.2*wcCell(p*0.3),slope,8.0,0.7)*0.30*smoothstep(0.60,0.70,wcCell(p*0.06+seed));
  }
  // 창 · 지붕 가장자리: 색이 뛰는 자리에 가는 선(가까울 때만)
  line=max(line,(wall?0.50:0.6)*smoothstep(0.04,0.13,jump)*(1.0-smoothstep(0.2,0.55,metre)));
  line*=1.0-0.35*smoothstep(1.0,3.0,metre);   // 아주 멀면 조금 옅게(까맣게 뭉치지 않게)
  c=mix(c,ink,line*(night?0.66:1.0));
  c=paperOver(c,lamp?c:paper,p,night);   // 땅과 같은 도화지 결 · 요철에 덜 묻은 잉크(불 켠 창은 색을 지킨다)
  return pow(max(c,0.0),vec3(2.2));
}
#else
vec3 watercolor(vec3 col,int kind,float H,float seed,bool night){
  bool wall=kind==0||kind==2;
  vec2 p=(wall?vec2(v_u,v_z):v_wm)+seed*3.7;
  // 붓이 지나간 결: 벽은 세로로 긴 얼룩(위에서 아래로 칠한 붓), 지붕은 한쪽으로 쓸린 얼룩. 넓은 농담 하나 + 결 하나 + 종이 알갱이
  float wide=wcCell(p*0.045+seed),streak=wcCell(wall?vec2(p.x*0.42,p.y*0.05):vec2((p.x+p.y)*0.3,(p.x-p.y)*0.04)),fine=wcCell(p*0.45+11.0);
  float metre=wall?max(fwidth(v_u),fwidth(v_z)):max(fwidth(v_wm.x),fwidth(v_wm.y));   // 한 화소가 몇 m 인가
  float away=smoothstep(0.3,1.0,metre),spread=mix(wide*0.62+streak*0.38,wide,0.8*away);   // 멀면 세로 붓결을 뺀다 — 높은 벽이 커튼 주름처럼 보인다
  float grain=(wcCell(p*2.6+5.0)-0.5)*(1.0-smoothstep(0.25,0.9,metre));
  vec3 c=toSrgb(col),paper=night?c*0.92:vec3(0.975,0.965,0.93);
  float edgeTone=dot(c,vec3(0.3,0.59,0.11));
  c=mix(c,paper,WC_PALE);
  float tone=dot(c,vec3(0.3,0.59,0.11));c=mix(vec3(tone),c,1.0+0.35*(spread-0.35));   // 물감이 진한 자리는 색도 진하다
  c*=1.0+WC_BLOTCH*((spread-0.42)*1.3+grain*0.3)*(night?0.7:1.0);
  if(wall)c*=1.0-WC_BLOTCH*0.3*(1.0-smoothstep(0.0,1.0,v_z/max(H,1.0)+0.35*(wide-0.5)));   // 아래로 고인 물감: 발치가 조금 진하다
  if(!night)c=mix(c,paper,smoothstep(0.66,0.86,wcCell(p*0.11+41.0)+0.25*streak)*0.55*WC_BLOTCH/0.28);   // 붓이 안 닿아 종이가 남은 자리
  c=mix(c,c*vec3(0.95,0.99,1.05),smoothstep(0.55,0.75,wide)*0.6);   // 물이 고인 자리는 조금 차갑게
  if(wall)c=mix(c,night?vec3(0.16,0.21,0.20):vec3(0.60,0.68,0.55),WC_MOSS*(1.0-smoothstep(0.0,min(7.0,H*0.5),v_z+2.0*fine)));
  // 손 선: 선은 가장자리에서 조금 안쪽을 흔들리며 가고(손떨림), 눌렀다 뗐다 하며 군데군데 끊긴다(필압)
  float wobble=((wcCell(p*0.7+31.0)-0.5)*2.4+(wcCell(p*0.19+17.0)-0.5)*2.2)*(1.0-0.85*away),press=smoothstep(0.16,0.5,wcCell(p*0.23+53.0))*(0.6+0.4*wcCell(p*1.1+7.0)),line=0.0,pool=0.0;
  float iw=WC_INKW*(0.45+0.85*wcCell(p*0.13+71.0)),close=1.0-smoothstep(0.12,0.35,metre),mid=0.5*(1.0-smoothstep(0.35,0.95,metre))*(1.0-close);   // 선 굵기의 강약(눌렀다 뗐다) · close: 가까울 때만 그리는 작은 묘사 · mid: 동네가 한눈에 드는 거리(휴대폰 역 둘레)에서는 성기고 옅게
  if(kind==0){
    float len=(v_wall.y+v_wall.z*256.0)*0.05,w=mod(floor(v_wall.w/64.0),2.0);
    bool absU=(int(v_bld.w+0.5)&1)!=0;   // 지도 타일 가장자리에서 잘린 벽: v_u 가 벽 끝에서 잰 값이 아니라(len 보다 크다) 세로선을 긋지 않는다 — 그대로 재면 벽 전체가 먹으로 찬다
    float left=!absU&&w>0.5?v_u/max(fwidth(v_u),1e-4):99.0,right=!absU&&v_wall.w>=128.0?(len-v_u)/max(fwidth(v_u),1e-4):99.0,top=(H-v_z)/max(fwidth(v_z),1e-4),foot=v_z/max(fwidth(v_z),1e-4);
    float room=smoothstep(5.0,14.0,len/max(fwidth(v_u),1e-4));   // 몇 화소뿐인 벽 조각(발코니 꺾임 · 비낀 옆벽)은 세로선을 긋지 않는다 — 먹이 뭉친다
    float side=min(left,right)-1.0+wobble,cap=min(top,foot+0.4)-1.0+wobble;
    line=max((1.0-smoothstep(iw-0.5,iw+0.6,abs(side)))*room,1.0-smoothstep(iw-0.5,iw+0.6,abs(cap)));
    pool=(1.0-smoothstep(0.0,7.0,min(min(left,right),min(top,foot))+wobble*1.5))*room;   // 마르며 가장자리에 고인 물감 테
  }
  c*=1.0-WC_POOL*WC_BLOTCH*pool*(1.0-0.7*away);
  if(kind==0)c*=1.0-0.15*(close+mid)*(1.0-smoothstep(0.2,0.65+1.2*mid,H-v_z+0.25*(fine-0.5)));   // 처마 밑 그늘: 지붕 바로 아래 가는 띠
  if(!wall&&!night&&WC_INK>0.0){   // 옥상 결: 한 방향으로 그은 가는 연필 선, 군데군데만(펜 선이 없는 물감 모드는 긋지 않는다)
    float way=hash(vec3(seed,3.0,5.0))<0.5?v_wm.x:v_wm.y,turn=way/1.7+0.12*wcCell(p*0.3),gap=abs(fract(turn)-0.5)/max(fwidth(turn),1e-4);
    c*=1.0-0.13*close*(1.0-smoothstep(0.3,1.1,gap))*smoothstep(0.4,0.62,wcCell(p*0.17+3.0));
    float far=way/4.6+0.1*wcCell(p*0.12),farGap=abs(fract(far)-0.5)/max(fwidth(far),1e-4);
    c*=1.0-0.2*mid*(1.0-smoothstep(0.2,0.9,farGap))*smoothstep(0.38,0.6,wcCell(p*0.07+3.0));}
  float jump=fwidth(edgeTone);   // 창 · 층 띠의 경계: 색이 뛰는 자리에 가는 선
  line=max(line,0.62*smoothstep(0.05,0.16,jump)*(1.0-smoothstep(0.2,0.5,metre)));
  line*=1.0-0.6*smoothstep(0.7,2.2,metre);   // 멀면 선이 뭉쳐 까매지지 않게 옅게
  c=mix(c,night?vec3(0.66,0.69,0.70):vec3(0.31,0.29,0.28),line*press*WC_INK*(night?0.55:1.0));
  c*=1.0-WC_RIM*line*(0.55+0.45*press)*(night?0.6:1.0);   // 물감 모드: 먹 선 대신 같은 색이 진하게 고인 테
  return pow(max(c,0.0),vec3(2.2));
}
#endif
`;
const num = (value:number) => value.toFixed(3);
export function watercolorShader(source:string, spec:WatercolorSpec):string {
  const defs = { ...(spec.lines ? { WC_LINES: '1', WC_FACING: '(-1.0)', WC_TINT: num(1 - spec.pale) } : {}), WATERCOLOR: '1', WC_BLOTCH: num(spec.blotch), WC_PALE: num(spec.pale), WC_MOSS: num(spec.moss), WC_INK: num(spec.ink), WC_INKW: num(spec.inkWidth), WC_WIN: num(spec.windows), WC_POOL: num(spec.pool ?? .5), WC_RIM: num(spec.rim ?? 0) };
  return source.replace('\n', '\n' + Object.entries(defs).map(([name, value]) => `#define ${name} ${value}\n`).join(''));
}
