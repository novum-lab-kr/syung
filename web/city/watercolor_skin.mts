// 수채화 모드의 건물 칠(팩 watercolor): 도형은 그대로, 색만 — 번진 얼룩 · 발치의 이끼빛 · 흔들리는 펜 선. buildings.mts 의 shade() 끝에서 부른다.
export interface WatercolorSpec {
  blotch:number; pale:number; moss:number;   // 벽 · 지붕 얼룩 세기, 종이색으로 바래는 몫, 발치가 땅색으로 물드는 몫
  ink:number; inkWidth:number;               // 펜 선 진하기 · 굵기(px)
  windows:number;                            // 남기는 창의 몫(0~1) — 손그림은 창을 다 그리지 않는다
  wash:number; grain:number;                 // 땅 번짐 · 종이결 세기(web/modes/sketch/ground.mts)
  plot:{ light:string; dark:string };        // 낮은 집의 바닥 도형 색
  road:'brush' | 'pen';                      // 길: 거친 붓 · 펜 테두리
  pool?:number; rim?:number;                 // 물감 모드: 마르며 가장자리에 고인 물감 몫(없으면 .5) · 펜 선 자리에 긋는 같은 색 진한 테(없으면 0)
  glaze?:number;                             // 땅: 겹쳐 칠한 붓질(마른 위에 한 번 더 — 경계가 또렷한 옅은 겹) 세기(없으면 0)
}
// col 은 선형 색이라 화면 색으로 바꿔 칠하고 되돌린다. 얼룩은 화소마다 값 잡음 두 겹뿐
export const WATERCOLOR_GLSL = `
float wcCell(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(hash(vec3(i,7.0)),hash(vec3(i+vec2(1.0,0.0),7.0)),f.x),mix(hash(vec3(i+vec2(0.0,1.0),7.0)),hash(vec3(i+vec2(1.0,1.0),7.0)),f.x),f.y);}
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
`;
const num = (value:number) => value.toFixed(3);
export function watercolorShader(source:string, spec:WatercolorSpec):string {
  const defs = { WATERCOLOR: '1', WC_BLOTCH: num(spec.blotch), WC_PALE: num(spec.pale), WC_MOSS: num(spec.moss), WC_INK: num(spec.ink), WC_INKW: num(spec.inkWidth), WC_WIN: num(spec.windows), WC_POOL: num(spec.pool ?? .5), WC_RIM: num(spec.rim ?? 0) };
  return source.replace('\n', '\n' + Object.entries(defs).map(([name, value]) => `#define ${name} ${value}\n`).join(''));
}
