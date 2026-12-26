// 게임 마을 무늬(레트로 — 팩 village): 벽 · 지붕 · 옥상 물건을 셰이더로 그린다. 꼭짓점은 처마와 옥상 물건 몇 개만 더하고(mesh.mts villageRoof · villageTop) 나머지는 모두 무늬다.
// buildings.mts 의 FS 가 `#define VILLAGE` 로 따로 지을 때만 들어간다 — 다른 모드의 셰이더 글자는 그대로.
// 크기는 도트로 센다: 가까운 줌(16.9)에서 도트 한 칸(2 CSS px)이 약 1.1 m, 비스듬한 벽에서는 1.6 m 라 창 · 문은 그 서너 배로 그린다.

import type { HeightSqueeze } from '../map/building_props.mts';

// 지붕 높이(처마 → 용마루). 셰이더의 villageRise 와 같은 식이라 창이 처마에 잘리지 않는다
export const VILLAGE_ROOF = { maxM: 9, ratio: .36 };
export const villageRise = (heightM:number) => Math.min(VILLAGE_ROOF.maxM, heightM * VILLAGE_ROOF.ratio);
// 처마를 벽 밖으로 내미는 길이(m)
export const VILLAGE_EAVE_M = 1.5;
// 팩 village: 있으면 게임 마을로 그린다. squeeze: 고층을 눌러 마을 비율로(map/building_props.mts squeezeHeight)
export interface VillageSpec { squeeze?:HeightSqueeze }
// 옥상 물건의 색 칸(kind 3 의 a_misc.x)
export const VILLAGE_TOP = { wood: 0, band: 1, flagRed: 2, flagBlue: 3, stone: 4 };

const num = (value:number) => value.toFixed(4);
// '#RRGGBB' → 선형 vec3 (셰이더 끝의 toSrgb 와 짝)
const linear = (hex:string) => `vec3(${[1, 3, 5].map(at => num((parseInt(hex.slice(at, at + 2), 16) / 255) ** 2.2)).join(',')})`;
export const VILLAGE_GLSL = `
float villageRise(float H){return min(${num(VILLAGE_ROOF.maxM)},H*${num(VILLAGE_ROOF.ratio)});}
bool vIn(float x,float a,float b){return x>=a&&x<b;}
// 간판 그림(글자 없이 · q 는 -1~1): 하트 · 물약 · 동전 · 별 모양 십자. 5×5 칸 그림은 도트 하나보다 조금 큰 칸이라 뭉개졌다 → 도트 예닐곱 칸을 채우는 큰 도형 하나로
bool vShape(int i,vec2 q){
  if(i==0){vec2 p=vec2(abs(q.x),q.y);return length(p-vec2(0.45,0.35))<0.52||(p.y<0.35&&p.x<0.95+(p.y-0.2)*0.85);}
  if(i==1)return length(q-vec2(0.0,-0.3))<0.7||(abs(q.x)<0.26&&vIn(q.y,0.0,1.0));
  if(i==2)return length(q)<0.95&&!(abs(q.x)<0.2&&abs(q.y)<0.45);
  return (abs(q.x)<0.36||abs(q.y)<0.36)&&max(abs(q.x),abs(q.y))<0.95;
}
vec3 vCloth(float h){return h<0.34?${linear('#E43B44')}:h<0.67?${linear('#0099DB')}:${linear('#F77622')};}
vec3 vAwning(float h){return h<0.34?${linear('#F6757A')}:h<0.67?${linear('#FEAE34')}:${linear('#F77622')};}   // 차양은 벽과 밝기가 가까운 색만 — 얇은 띠라 어두우면 통째로 먹선이 된다
// 벽: 큰 창(위층은 14 m 에 한 줄 · 16 m 에 한 칸), 1층 문 · 가게 창 · 차양, 글자 없는 그림 간판.
// 먹선(pixel_palette)은 이웃보다 많이 어두운 칸에만 생긴다 — 위층 창은 짙은 테를 도트 한 칸 넘게 둘러 네 변이 고르게, 1층 창 · 차양은 밝은 색이라 먹선 없이
vec3 villageWall(vec3 wall,float u,float z,float H,float len,bool whole,bool blank,float seed,float face,bool night,vec3 light){
  const vec3 WOOD=${linear('#733E39')},CREAM=${linear('#EAD4AA')},GLASS=${linear('#0099DB')},PANE=${linear('#2CE8F5')},FRAME=${linear('#262B44')},LEAF=${linear('#3E8948')},LAMP=${linear('#FEAE34')};
  float du=fwidth(u),dz=fwidth(z),eave=H-villageRise(H);bool tall=eave>15.0;float G=tall?min(10.0,eave*0.5):eave;
  vec3 c=wall;bool glow=false;
  if(!blank&&len>3.5){
    float bay=tall?16.0:9.0,cells=max(1.0,floor(len/bay+0.5)),bw=whole?len/cells:bay,cell=floor(u/bw),x=u-(cell+0.5)*bw,ax=abs(x);
    float doorAt=whole?floor(hash(vec3(seed,face,3.0))*cells):cell-mod(cell,3.0);bool door=cell==doorAt;
    if(z<G){
      if(!tall){   // 낮은 집: 문 하나와 밝은 창 — 벽이 도트 서너 칸이라 먹선이 안 생기는 밝은 하늘색으로
        float low=eave*0.3,top=min(eave*0.8,low+5.0);
        if(door&&cells<1.5?vIn(x,-bw*0.3,-bw*0.3+2.6):door&&ax<1.5){if(z<min(eave-0.8,5.0))c=WOOD;}
        else if((cells<1.5?vIn(x,bw*0.05,bw*0.05+3.2):ax<1.8)&&vIn(z,low,top)){c=night?LAMP:PANE;glow=night;}
      }else{
        float sill=G*0.62,w=door?1.9:min(5.0,bw*0.34);
        if(ax<w&&vIn(z,door?0.0:1.4,sill)){c=door?WOOD:night?LAMP:PANE;glow=night&&!door;}
        if(ax<min(6.2,bw*0.42)&&vIn(z,sill,G*0.94))c=vAwning(hash(vec3(seed,face,5.0)));   // 차양
      }
    }else{
      float rows=max(1.0,floor((eave-G)/14.0+0.5)),rh=(eave-G)/rows,row=floor((z-G)/rh),y=z-G-(row+0.5)*rh;
      if(door&&row<0.5&&rh>10.0&&bw>13.0){   // 그림 간판
        vec2 half_=vec2(6.6,min(6.0,rh*0.46)),edge=half_-max(vec2(1.3),vec2(du,dz)*1.1);
        if(ax<half_.x&&abs(y)<half_.y)c=WOOD;
        if(ax<edge.x&&abs(y)<edge.y)c=vShape(int(hash(vec3(seed,face,9.0))*4.0),vec2(x,y)/(edge.y*0.92))?vCloth(hash(vec3(seed,face,13.0))):CREAM;
      }else{
        vec2 half_=vec2(min(4.4,bw*0.32),min(4.4,rh*0.38)),edge=half_-min(max(vec2(1.2),vec2(du,dz)*1.05),half_*0.45);
        if(ax<half_.x&&abs(y)<half_.y){
          c=FRAME;
          if(ax<edge.x&&abs(y)<edge.y){
            bool lit=night&&hash(vec3(cell,row,seed+face))<0.62;
            c=lit?LAMP:night?GLASS*0.25:GLASS;glow=lit;if(!night&&x-y<-edge.x*0.5)c=PANE;   // 안쪽 한 귀퉁이만 반짝임
          }
        }
        if(rh>11.0&&hash(vec3(cell,seed,face))<0.4&&ax<half_.x+0.8&&vIn(y,-half_.y-2.0,-half_.y))c=LEAF;   // 창가 화분
      }
    }
  }
  if(tall&&vIn(z,eave-min(2.4,eave*0.08),eave))c*=0.6;   // 처마 그늘
  return glow?c*1.1:c*light;
}
// 지붕: 엇갈린 기와 줄, 처마 끝 짙은 테, 밝은 용마루. 위를 보는 면은 옥상 마당
vec3 villageRoof(vec3 tile,vec3 n,float u,float z,float H,float foot,vec2 wm,float seed,vec3 light){   // foot: 처마 끝 높이(m)
  if(n.z>0.97){vec2 q=floor(wm/3.4);float h=hash(vec3(q,seed));return (mod(q.x+q.y,2.0)<0.5?tile*0.62:tile*0.72)*(h>0.93?0.75:1.0)*light;}
  float rise=villageRise(H),down=(H-z)/max(sqrt(1.0-n.z*n.z),0.25),P=5.0,far=1.0-smoothstep(0.35,0.7,max(fwidth(u),fwidth(down))/P);
  float row=floor(down/P),x=u/P+0.5*mod(row,2.0),fy=fract(down/P),fx=fract(x),h=hash(vec3(floor(x),row,seed));
  vec3 c=tile*(h>0.82?1.35:h<0.16?0.78:1.0);
  if(fy>0.62||(fx<0.3&&fy>0.25))c=tile*0.45;   // 기와 끝 그늘 — 둥근 비늘처럼 보인다
  c=mix(tile*0.8,c,far);
  if(H-z<min(1.3,rise*0.25))c=tile*1.7;   // 용마루
  if(z<foot+1.1)c=tile*0.22;             // 처마 끝
  return c*light;
}
vec3 villageTop(int slot,vec3 light){return (slot==1?${linear('#3E2731')}:slot==2?${linear('#FF0044')}:slot==3?${linear('#0099DB')}:slot==4?${linear('#C0CBDC')}:${linear('#B86F50')})*light;}
`;
// FS 에 마을 갈래를 켠다(#version 줄 바로 뒤에 정의를 넣는다)
export const villageShader = (source:string) => source.replace('\n', '\n#define VILLAGE 1\n');
