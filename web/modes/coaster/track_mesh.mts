import { PARK_DEFAULTS as STYLE } from '../basic/park.mts';
import { distanceGrid } from './metrics.mts';
import type { ParkPack } from './metrics.mts';

// Existing 22-float track format. Negative red selects a uniform material:
// 1 supports, 2 ties, 3 spine, 4 V brackets, 5 concrete feet, 6 girder sides (green: the line colour packed 0xRRGGBB),
// 7 girder top. +16: 가까이서만 얹는 디테일(같은 재질 — 가로대 18 은 레일 색) — u_detail.z 줌과 화면 크기(u_fade)로 사라진다. Green holds stable tie ID. 레일(0)의 rgb 는 면 밝기만 — 색은 u_rail(고가 레일 색), 침목 · 거더 윗면은 u_bed.
export function coasterTrackVertexShader(heart:number) { return `#version 300 es
in vec4 a_pg;in vec2 a_r;in vec4 a_hs;in vec4 a_zc;in vec3 a_f;in vec3 a_u;in float a_off;
uniform mat4 u_matrix;uniform float u_unit,u_lane,u_body,u_girder,u_route,u_dim,u_far;uniform vec3 u_band;uniform vec3 u_post,u_spine,u_concrete,u_detail,u_rail,u_bed,u_veil;uniform vec4 u_size,u_fade;
out vec3 v_c;out float v_alpha;
void main(){
  vec4 a_p=vec4(a_pg.xyz,a_hs.x),a_o=vec4(a_off,a_hs.yzw),a_c=vec4(a_zc.z,a_pg.w,a_zc.zw);vec2 a_z=a_zc.xy;   // packCoasterTrack 이 줄여 담은 것을 풀어 쓴다
  float kind=max(0.,-a_c.r),fine=step(15.5,kind);kind-=16.*fine;
  // 축소 화면의 띠 하나(u_band.x 0~1): 두 차선 거더를 가운데로 모으고 안쪽 모서리는 0, 바깥 모서리는 역 상판 반폭(u_band.y px · 고가 deckWidths 와 같은 셈)에 놓고, 거더 깊이는 상판 두께(u_band.z px)로 줄여
  // 역 구간 띠와 같은 폭의 한 줄로 — 꼭짓점 수는 그대로, 줌을 당기면 서서히 두 거더로 돌아간다
  float band=kind>5.5?u_band.x:0.,inner=step(a_o.y*a_o.z,-1e-4);
  // 두 거더 사이 틈이 화면 점 하나보다 좁아지면(안쪽 모서리가 가운데에서 .5 px 안) 가운데에 붙인다 — 좁은 틈이 점선으로 찍히고 그 사이로 땅이 비쳤다
  float keep=band>0.&&inner>.5&&abs(a_o.y*u_lane+a_o.z*u_body)*(1.-band)<.5?0.:1.-band;
  // 레일 · 침목도 띠 몫만큼 제 거더 가운데로 모은다(gather): 역 상판 반폭(u_band.y)은 낮은 줌에서 코스 차선 간격보다 좁아, 제자리에 둔 레일이 띠 밖 회색 선으로 남았다(2026-12-25 줌 13.7~14.9)
  float deckTop=kind<.5||kind>1.5&&kind<2.5?1.:0.,gather=1.-deckTop*u_band.x;
  float lane=(a_o.x+a_o.y*u_lane*keep*gather)*u_unit;
  float width=kind<.5?u_size.x:kind<1.5?u_size.w:kind<2.5?1.:kind<3.5?u_size.y:1.;
  float across=kind>5.5?(a_o.z*u_body*keep+(1.-inner)*sign(a_o.z)*u_band.y*band)*u_unit:(a_o.z*u_body+a_o.w*width)*gather*u_unit;
  float along=a_z.x*(kind>1.5&&kind<2.5?(fine>.5?u_size.x:u_detail.x):kind>.5&&kind<1.5?u_size.w:1.);
  // 띠가 되어 갈수록 거더 윗면(a_z.y 0)을 레일 머리(.4 × 레일 굵기) 위로 올려 레일 · 침목을 덮는다 — 레일을 투명하게 빼면 먼저 그려진 레일이 깊이를 써서
  // 그 뒤에 그려지는 거더 윗면을 막아 레일 자리에 땅이 비쳤다(2026-12-25 줌 14.9: 띠가 세 가닥 + 점선으로 갈라져 보임)
  float up=a_z.y*(kind>5.5?mix(u_girder,u_band.z,band):kind<.5||kind>1.5&&kind<2.5?u_size.x:u_size.z)+(kind>5.5?(1.+a_z.y)*.8*u_size.x*smoothstep(0.,.4,band):0.);
  vec3 r=vec3(a_r,0.),p=r-dot(r,a_f)*a_f;float pl=length(p);vec3 U0=pl>1e-6?cross(a_f,p/pl):a_u;
  gl_Position=u_matrix*vec4(vec3(a_p.xy+a_r*lane,a_p.z*a_p.w)+cross(a_u,a_f)*across+(a_f*along+a_u*up)*u_unit+(U0-a_u)*(${heart}*u_body*u_unit),1.);
  float pk=a_c.g;vec3 line=vec3(floor(pk/65536.),mod(floor(pk/256.),256.),mod(pk,256.))/255.;
  // 레일 · 침목 · 거더 윗면은 심시티 고가와 같은 레일 · 자갈 바닥 색(2026-10-10 행님: 롤코 코스 레일도 기본 고가 레일로 통일)
  v_c=(kind<.5?u_rail*a_c.rgb:kind<1.5?u_post:kind<2.5?(fine>.5?u_rail:u_bed):kind<4.5?u_spine:kind<5.5?u_concrete:kind<6.5?line:u_bed)*a_c.a;
  // 길찾기(u_route 1 탄 구간): 거더 윗면 · 등뼈를 노선색 쪽으로(루프 · 코르크스크루도) — 레일은 고가 레일 색 그대로. (2 나머지): 흐린 막 색으로 u_dim 만큼 물러난다
  if(u_route>.5&&u_route<1.5){if(kind>6.5)v_c=mix(v_c,line*a_c.a,.75);else if(kind>2.5&&kind<4.5)v_c=mix(v_c,line*a_c.a,.5);}
  if(u_route>1.5)v_c=mix(v_c,u_veil,u_dim);
  // 축소 화면(u_far 0~1 · lod.lineTop): 길찾기가 없을 때도 거더 윗면 · 등뼈를 노선색 쪽으로 — 상판이 사라진 줌에서 역 쪽 노선 띠와 이어져 보이고 어느 노선인지 읽힌다
  if(u_route<.5&&u_far>0.){if(kind>6.5)v_c=mix(v_c,line*a_c.a,.75*u_far);else if(kind>2.5&&kind<4.5)v_c=mix(v_c,line*a_c.a,.5*u_far);}
  v_alpha=kind>3.5&&kind<5.5?u_detail.z:kind>1.5&&kind<2.5&&mod(a_c.g,2.)>.5?u_detail.y:1.;
  if(deckTop>.5&&u_band.x>.5)v_alpha=0.;   // 윗면에 덮인 뒤(띠 몫 .4 부터)에는 아예 안 그린다 — 반투명으로 빼지 않는다(위 up 줄의 까닭)
  // 디테일: 가로대는 선로 방향, 나머지는 위 방향으로 u_fade.x 만큼이 화면에서 몇 px 인지 재서 좁으면 사라진다(1인칭 먼 언덕의 촘촘한 무늬가 물결치지 않게)
  if(fine>.5){vec4 e=u_matrix*vec4((kind>1.5&&kind<2.5?a_f:vec3(0.,0.,1.))*(u_fade.x*u_unit),0.);
    v_alpha=u_detail.z*smoothstep(u_fade.w,u_fade.w*2.,length(e.xy*u_fade.yz)/max(gl_Position.w,1e-6));}
}`; }
export const COASTER_TRACK_FS = `#version 300 es
precision highp float;in vec3 v_c;in float v_alpha;uniform float u_alpha;out vec4 o;
void main(){float a=u_alpha*v_alpha;if(a<.005)discard;o=vec4(v_c*a,a);}`;

// 선로 위 한 점(롤코 선로 층 track.mts 가 만든다): 메르카토르 x · y · 높이 h, 옆 R · 앞 F · 위 U, 기둥은 땅 위 앞 G, 구간 안 거리 s(선로 층이 붙인다)
export interface TrackSample { x:number; y:number; h:number; R:readonly number[]; F:readonly number[]; U:readonly number[]; G:readonly number[]; s?:number }
export interface TrackMeshInput {
  points:TrackSample[]; at:(s:number)=>TrackSample; columns:number[]; s0:number; s1:number; mu:number; offset:number; lvl:number; color:number[]; pack?:ParkPack; fine?:boolean;
}
export function buildCoasterTrackMesh({points:P,at,columns,s0,s1,mu,offset,lvl,color,pack=STYLE,fine=false}:TrackMeshInput) {
  const T=pack.track,S=pack.supports,D=pack.fine, every=Math.max(1,Math.round(lvl*3/80));
  const cols=columns.filter((s,i)=>i%every===0&&s>=s0&&s<s1);
  // 가로대 자리: 구간 격자(이웃 조각과 한 번씩만). 곡선 위 제자리(at)가 아니라 그려진 거더 면(표본점 사이 직선) 위에 놓는다 —
  // 거더 윗면과 늘 같은 높이 차이로 얹히고, 가로대마다 선로 자리를 다시 셈하지 않는다
  const crossAt:TrackSample[]=[];
  if(fine){let seg=0;const mix=(a:readonly number[],b:readonly number[],t:number)=>a.map((c,k)=>c+(b[k]!-c)*t);
    for(const m of distanceGrid(s0/mu,s1/mu,D.crossEveryM)){const s=m*mu;
      while(seg<P.length-2&&P[seg+1]!.s!<=s)seg++;
      const A=P[seg],B=P[seg+1];if(!A||!B||A.s===undefined||B.s===undefined)break;
      const t=Math.max(0,Math.min(1,(s-A.s)/(B.s-A.s||1)));
      crossAt.push({x:A.x+(B.x-A.x)*t,y:A.y+(B.y-A.y)*t,h:A.h+(B.h-A.h)*t,R:mix(A.R,B.R,t),F:mix(A.F,B.F,t),U:mix(A.U,B.U,t),G:A.G})}}
  const out=new Float32Array(22*(160*P.length+180*cols.length+32+(fine?40*crossAt.length+2400*cols.length:0)));let o=0;
  const lineHex=color.reduce((n,c)=>n*256+Math.round(Math.max(0,Math.min(1,c))*255),0);   // the line colour for the girder, exact in a float
  const UP=[0,0,1], railColors=[1,T.railSideLight,.9,.65].map(sh=>[sh,sh,sh]);   // 면 밝기(색은 셰이더의 u_rail)
  const v=(q:TrackSample,hf:number,side:number,kb:number,kp:number,kf:number,zp:number,part:number,shade=1,post=false,index=0)=>{
    const F=post?q.G:q.F,U=post?UP:q.U,c=part?[-part,index,0]:railColors[shade]!;
    out[o++]=q.x;out[o++]=q.y;out[o++]=q.h;out[o++]=hf;out[o++]=q.R[0]!;out[o++]=q.R[1]!;
    out[o++]=offset;out[o++]=side;out[o++]=kb;out[o++]=kp;out[o++]=kf;out[o++]=zp;
    out[o++]=F[0]!;out[o++]=F[1]!;out[o++]=F[2]!;out[o++]=U[0]!;out[o++]=U[1]!;out[o++]=U[2]!;
    out[o++]=c[0]!;out[o++]=c[1]!;out[o++]=c[2]!;out[o++]=part?shade:1;
  };
  // 꼭짓점 하나의 값(v 의 인자)
  type Vtx = Parameters<typeof v>;
  const quad=(a:Vtx,b:Vtx,c:Vtx,d:Vtx)=>{for(const q of [a,b,c,a,c,d])v(...q)};
  // Supports remain on the original edge grid. Both directions share a single structure.
  for(const cs of cols){
    const q=at(cs),h=q.h/mu;
    const leg=(a:TrackSample,b:TrackSample,hf0=0,hf1=1,side0=0,side1=0,width=.5)=>{
      for(const [kp,kf] of [[width,0],[0,width]] as [number, number][])quad(
        [a,hf0,side0,0,-kp,-kf,0,1,.8,true],[a,hf0,side0,0,kp,kf,0,1,.8,true],
        [b,hf1,side1,0,kp,kf,-1,1,1,true],[b,hf1,side1,0,-kp,-kf,-1,1,1,true]);
    };
    const shift=(d:number)=>({...q,x:q.x+q.R[0]!*d,y:q.y+q.R[1]!*d});
    // 가까이서만: 다리를 네 면 상자로 채우고(십자 판이 옆에서 납작해 보였다) 조각 이음마다 고리(플랜지)를 두른다
    const SHADES=[.94,.72,.86,.62],ring=(m:TrackSample,side:number,zp:number,half:number,lowH:number,highH:number,part:number)=>{
      const lo={...m,h:lowH},hi={...m,h:highH},cs=[[-half,-half],[half,-half],[half,half],[-half,half]] as [number, number][];
      for(let i=0;i<4;i++){const [p0,f0]=cs[i]!,[p1,f1]=cs[(i+1)%4]!;
        quad([lo,1,side,0,p0,f0,zp,part,SHADES[i]!,true],[lo,1,side,0,p1,f1,zp,part,SHADES[i]!,true],[hi,1,side,0,p1,f1,zp,part,SHADES[i]!,true],[hi,1,side,0,p0,f0,zp,part,SHADES[i]!,true])}
      quad(...(cs.map(([kp,kf]):Vtx=>[hi,1,side,0,kp,kf,zp,part,1,true]) as [Vtx, Vtx, Vtx, Vtx]));
    };
    const solid=(a:TrackSample,b:TrackSample,hf0=0,hf1=1,side0=0,side1=0,width=.5)=>{
      const cs=[[-width,-width],[width,-width],[width,width],[-width,width]] as [number, number][];
      for(let i=0;i<4;i++){const [p0,f0]=cs[i]!,[p1,f1]=cs[(i+1)%4]!;
        quad([a,hf0,side0,0,p0,f0,0,17,SHADES[i]!*.9,true],[a,hf0,side0,0,p1,f1,0,17,SHADES[i]!*.9,true],[b,hf1,side1,0,p1,f1,-1,17,SHADES[i]!,true],[b,hf1,side1,0,p0,f0,-1,17,SHADES[i]!,true])}
      const h0=a.h*hf0,h1=b.h*hf1,joints=Math.floor((h1-h0)/mu/D.jointEveryM);
      for(let i=1;i<=joints;i++){const t=i/(joints+1),mid=h0+(h1-h0)*t;
        ring({...b,x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t},side0+(side1-side0)*t,-t,width*D.jointWidth/.5,mid-D.jointHalfM*mu,mid+D.jointHalfM*mu,17)}
    };
    const bases:TrackSample[]=[];
    if(h<S.yHeightM){
      const fork={...q,h:Math.max(0,q.h-S.yBranchM*mu)};leg(q,fork);leg(fork,q,1,1,0,-.8);leg(fork,q,1,1,0,.8);bases.push(q);
      if(fine){solid(q,fork);solid(fork,q,1,1,0,-.8);solid(fork,q,1,1,0,.8)}
    }else if(h<S.aHeightM){leg(q,q);bases.push(q);if(fine)solid(q,q)}
    else{
      const d=Math.min(S.aMaxSpreadM,h*S.aSpread)*mu,a=shift(-d),b=shift(d);
      leg(a,q,0,1,0,0,.5*S.aDiameterM/S.diameterM);leg(b,q,0,1,0,0,.5*S.aDiameterM/S.diameterM);bases.push(a,b);
      const A=shift(-d/2),B=shift(d/2);
      quad([A,.5,0,0,0,0,0,1,.8,true],[B,.5,0,0,0,0,0,1,.8,true],[B,.5,0,0,0,0,-.6,1,.8,true],[A,.5,0,0,0,0,-.6,1,.8,true]);
      if(fine){
        const legWidth=.5*S.aDiameterM/S.diameterM;solid(a,q,0,1,0,0,legWidth);solid(b,q,0,1,0,0,legWidth);
        // 두 다리 사이: 높이마다 가로대(세운 판 + 눕힌 판), 폭이 넓은 아래 칸은 X 가새
        const panels=Math.max(2,Math.round(h/D.braceEveryM)),on=(t:number,sign:number)=>shift(sign*d*(1-t));
        const bar=(p0:TrackSample,t0:number,p1:TrackSample,t1:number,shade:number)=>{
          quad([p0,t0,0,0,0,0,0,17,shade,true],[p1,t1,0,0,0,0,0,17,shade,true],[p1,t1,0,0,0,0,-.5,17,shade*.85,true],[p0,t0,0,0,0,0,-.5,17,shade*.85,true]);
          quad([p0,t0,0,0,0,-.3,0,17,shade,true],[p1,t1,0,0,0,-.3,0,17,shade,true],[p1,t1,0,0,0,.3,0,17,shade,true],[p0,t0,0,0,0,.3,0,17,shade,true]);
        };
        for(let i=1;i<panels;i++){const t=i/panels;bar(on(t,-1),t,on(t,1),t,.88)}
        for(let i=0;i<panels-1;i++){const t0=i/panels,t1=(i+1)/panels;if(2*d*(1-t1)<h*mu/panels*.5)break;
          bar(on(t0,-1),t0,on(t1,1),t1,.78);bar(on(t0,1),t0,on(t1,-1),t1,.78)}
      }
    }
    if(lvl<=16)quad([q,1,-1.08,0,0,-.5,-1,1,1,true],[q,1,1.08,0,0,-.5,-1,1,1,true],
      [q,1,1.08,0,0,.5,-1.65,1,.8,true],[q,1,-1.08,0,0,.5,-1.65,1,.8,true]);
    if(lvl===8)for(const B of bases){
      const half=S.footSizeM*.5*mu,foot=(x:number,y:number,z:number)=>({...B,x:B.x+(q.G[0]!*x+q.R[0]!*y)*half,y:B.y+(q.G[1]!*x+q.R[1]!*y)*half,h:z*S.footHeightM*mu});
      const corners=[foot(-1,-1,1),foot(1,-1,1),foot(1,1,1),foot(-1,1,1)];
      quad(...(corners.map((p):Vtx=>[p,1,0,0,0,0,0,5,1,true]) as [Vtx, Vtx, Vtx, Vtx]));
      for(let i=0;i<4;i++){const a=corners[i]!,b=corners[(i+1)%4]!;quad([a,1,0,0,0,0,0,5,.8,true],[b,1,0,0,0,0,0,5,.8,true],[b,0,0,0,0,0,0,5,.8,true],[a,0,0,0,0,0,0,5,.8,true])}
      // 가까이서만: 발 위에 한 단 좁은 받침(기둥이 얹히는 자리)
      if(fine){const step=(z:number)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>foot(x!*D.pedestal,y!*D.pedestal,z)),low=step(1),high=step(D.pedestalTop);
        quad(...(high.map((p):Vtx=>[p,1,0,0,0,0,0,21,.95,true]) as [Vtx, Vtx, Vtx, Vtx]));
        for(let i=0;i<4;i++){const j=(i+1)%4;quad([high[i]!,1,0,0,0,0,0,21,SHADES[i]!*.85,true],[high[j]!,1,0,0,0,0,0,21,SHADES[i]!*.85,true],[low[j]!,1,0,0,0,0,0,21,SHADES[i]!*.85,true],[low[i]!,1,0,0,0,0,0,21,SHADES[i]!*.85,true])}}
    }
  }
  for(const side of [-1,1]){
    // 가까이서만: 두 레일을 잇는 가로대(레일 색 · 윗면 + 앞뒤 면) — 레일 위로 올라오지 않는다
    for(const m of crossAt){const r=T.railBodyOffset,top=D.crossTop,half=D.crossWidth*.5;
      quad([m,1,side,-r,0,-half,top,18,.78],[m,1,side,r,0,-half,top,18,.78],[m,1,side,r,0,half,top,18,.78],[m,1,side,-r,0,half,top,18,.78]);
      for(const kf of [-half,half])quad([m,1,side,-r,0,kf,top,18,.55],[m,1,side,r,0,kf,top,18,.55],[m,1,side,r,0,kf,0,18,.55],[m,1,side,-r,0,kf,0,18,.55]);
    }
    for(let i=0;i<P.length-1;i++){
      const A=P[i]!,B=P[i+1]!;
      // Four faces per rail: same wheel alignment, less than two CSS pixels across.
      for(const kb of [-T.railBodyOffset,T.railBodyOffset]){
        const face=(kp0:number,z0:number,kp1:number,z1:number,shade:number)=>quad([A,1,side,kb,kp0,0,z0,0,shade],[B,1,side,kb,kp0,0,z0,0,shade],
          [B,1,side,kb,kp1,0,z1,0,shade],[A,1,side,kb,kp1,0,z1,0,shade]);
        face(-.5,.4,.5,.4,0);face(-.5,-.6,-.5,.4,1);face(.5,.4,.5,-.6,2);face(.5,-.6,-.5,-.6,3);
      }
      // 노선색 상자 거더(2026-10-05 덕배): 차선마다 열차 폭, 위는 밝은 상판(7), 옆 · 아래는 노선색 띠(6) — 가는 레일만으론 노선색이 안 보였다
      const g=T.girderBody;
      for(const [kb0,z0,kb1,z1,part,sh] of [[-g,0,g,0,7,1],[-g,-1,-g,0,6,.92],[g,0,g,-1,6,.8],[g,-1,-g,-1,6,.6]] as [number, number, number, number, number, number][])
        quad([A,1,side,kb0,0,0,z0,part,sh,false,lineHex],[B,1,side,kb0,0,0,z0,part,sh,false,lineHex],[B,1,side,kb1,0,0,z1,part,sh,false,lineHex],[A,1,side,kb1,0,0,z1,part,sh,false,lineHex]);
    }
  }
  if(o>out.length)throw Error('coaster track mesh capacity exceeded');
  return out.subarray(0,o);
}

// GPU 에 올리는 꼴: 사각형마다 점 여섯(a b c a c d)을 넷(a b c d)으로 — 색인은 모든 조각이 한 벌을 같이 쓴다(quadIndex) — 한 점 88 → 48바이트.
// x · y · h 와 초록(노선색 24비트 · 침목 번호)은 float 그대로, 방향(R · F · U)은 16비트 정규화(어긋남 1/65000), px 배수와 밝기는 half(1/2000 아래 — 화면에서 .01 px 쯤).
// 파랑은 버린다(레일은 세 색이 같고 다른 재질은 안 쓴다 — 셰이더가 빨강으로 채운다). 차선 어긋남(offset)은 조각마다 하나라 따로 준다
export const TRACK_STRIDE = 48, TRACK_FLOATS = 22;
const halfF = new Float32Array(1), halfU = new Uint32Array(halfF.buffer);
export function toHalf(value:number) {
  halfF[0] = value; const bits = halfU[0]!, sign = bits >>> 16 & 0x8000, exp = (bits >>> 23 & 255) - 112, man = bits & 0x7fffff;
  if (exp <= 0) return exp < -10 ? sign : sign | (((man | 0x800000) >> (13 - exp)) + 1 >> 1);
  return exp >= 31 ? sign | 0x7bff : sign + ((exp << 10 | man >> 13) + (man >> 12 & 1));   // 범위를 넘으면 가장 큰 값(65504)
}
export function packCoasterTrack(mesh:Float32Array):Uint8Array<ArrayBuffer> {
  const quads = mesh.length / (TRACK_FLOATS * 6), out = new ArrayBuffer(quads * 4 * TRACK_STRIDE), F = new Float32Array(out), H = new Uint16Array(out), N = new Int16Array(out);
  const unit = (value:number) => Math.round(Math.max(-1, Math.min(1, value)) * 32767); let at = 0;
  for (let quad = 0; quad < quads; quad++) for (const corner of [0, 1, 2, 5]) {
    const from = (quad * 6 + corner) * TRACK_FLOATS, f = at / 4, h = at / 2; at += TRACK_STRIDE;
    F[f] = mesh[from]!; F[f + 1] = mesh[from + 1]!; F[f + 2] = mesh[from + 2]!; F[f + 3] = mesh[from + 19]!;   // x y h · 초록
    for (let k = 0; k < 2; k++) N[h + 8 + k] = unit(mesh[from + 4 + k]!);   // R
    for (let k = 0; k < 6; k++) N[h + 10 + k] = unit(mesh[from + 12 + k]!);   // F · U
    H[h + 16] = toHalf(mesh[from + 3]!);   // hf
    for (let k = 0; k < 5; k++) H[h + 17 + k] = toHalf(mesh[from + 7 + k]!);   // side kb kp kf zp
    H[h + 22] = toHalf(mesh[from + 18]!); H[h + 23] = toHalf(mesh[from + 21]!);   // 빨강(재질) · 밝기
  }
  return new Uint8Array(out);
}
export function quadIndex(quads:number) {
  const idx = new Uint32Array(quads * 6);
  for (let quad = 0; quad < quads; quad++) { const p = quad * 4; idx.set([p, p + 1, p + 2, p, p + 2, p + 3], quad * 6) }
  return idx;
}
