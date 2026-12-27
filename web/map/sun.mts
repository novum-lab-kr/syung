// 해 그림자: 건물마다 해 반대쪽으로 늘린 볼록 껍질(hull)을 화면 밖 마스크에 한 번씩 그려 겹쳐도 진해지지 않게, 한 투명도로 지도에 얹는 층.
// 바깥 값을 읽지 않는다(그림자 자료는 본체 updateSun 이 set 으로 넣는다).
import { PEN_LINES_GLSL, groundFromScreen, penPhase } from '../lib/pen_lines.mts';
import type { CustomRenderMethodInput, Map as MapLibre } from 'maplibre-gl';

type XY = [number, number];
export function hull(pts:XY[]):XY[]{pts=[...pts].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const c=(o:XY,a:XY,b:XY)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),lo:XY[]=[],up:XY[]=[];
  for(const p of pts){while(lo.length>1&&c(lo[lo.length-2]!,lo[lo.length-1]!,p)<=0)lo.pop();lo.push(p)}
  for(const p of pts.reverse()){while(up.length>1&&c(up[up.length-2]!,up[up.length-1]!,p)<=0)up.pop();up.push(p)}
  return lo.slice(0,-1).concat(up.slice(0,-1))}
// Ground shadows: every hull is drawn once into an offscreen mask (so overlapping shadows don't stack
// up darker), then the mask is laid over the map at one opacity.
// 그림자 자료(본체 updateSun): 메르카토르 좌표를 (ox, oy) 만큼 빼서 담은 삼각형들
interface ShadowGeo { data:Float32Array; ox:number; oy:number }
export class SunShadowLayer{
  // 필드는 선언만(declare — 실행 코드 없음, 값은 지금처럼 constructor · onAdd 가 넣는다)
  declare id:string; declare type:'custom'; declare renderingMode:'2d'; declare geo:ShadowGeo|null; declare alpha:number; declare dirty:boolean; declare color?:[number,number,number] | null; declare soft?:number; declare hatch?:number; declare pHatch?:WebGLProgram; declare locHatch?:Record<'t'|'c'|'d'|'g'|'o',WebGLUniformLocation|null>; declare pSoft?:WebGLProgram; declare locSoft?:{t:WebGLUniformLocation|null;c:WebGLUniformLocation|null;d:WebGLUniformLocation|null;a:number};
  declare map:MapLibre; declare pMask:WebGLProgram; declare pComp:WebGLProgram; declare buf:WebGLBuffer; declare quad:WebGLBuffer; declare tex:WebGLTexture; declare fbo:WebGLFramebuffer; declare w:number; declare h:number;
  declare loc:{m:WebGLUniformLocation|null;t:WebGLUniformLocation|null;c:WebGLUniformLocation|null;aMask:number;aComp:number};
  constructor(){this.id='sun-shadows';this.type='custom';this.renderingMode='2d';this.geo=null;this.alpha=0}
  set(geo:ShadowGeo|null,alpha:number){this.geo=geo;this.alpha=alpha;this.dirty=true}
  onAdd(map:MapLibre,gl:WebGL2RenderingContext){
    this.map=map;
    const sh=(t:number,src:string)=>{const x=gl.createShader(t)!;gl.shaderSource(x,src);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(x)!);return x};
    const prog=(v:string,f:string)=>{const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,v));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,f));gl.linkProgram(p);return p};
    this.pMask=prog(`#version 300 es
in vec2 a;uniform mat4 m;void main(){gl_Position=m*vec4(a,0.,1.);}`,`#version 300 es
precision mediump float;out vec4 o;void main(){o=vec4(1.);}`);
    this.pComp=prog(`#version 300 es
in vec2 a;out vec2 uv;void main(){uv=a*.5+.5;gl_Position=vec4(a,0.,1.);}`,`#version 300 es
precision mediump float;in vec2 uv;uniform sampler2D t;uniform vec4 c;out vec4 o;void main(){o=c*texture(t,uv).a;}`);
    this.buf=gl.createBuffer();this.quad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.quad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,1,1,-1,-1,1,1,-1,1]),gl.STATIC_DRAW);
    this.tex=gl.createTexture();this.fbo=gl.createFramebuffer();this.w=0;this.h=0;
    // 자리 이름은 한 번만 찾는다(프레임마다 찾지 않게)
    this.loc={m:gl.getUniformLocation(this.pMask,'m'),t:gl.getUniformLocation(this.pComp,'t'),c:gl.getUniformLocation(this.pComp,'c'),aMask:gl.getAttribLocation(this.pMask,'a'),aComp:gl.getAttribLocation(this.pComp,'a')};
  }
  // 번진 그림자용 합성(처음 쓸 때 한 번 짓는다): 작은 마스크를 네 점으로 읽어 고르게 풀고, 가운데는 조금 옅게 · 가장자리 안쪽에 물감이 고인 듯
  softProgram(gl:WebGL2RenderingContext){
    if(this.pSoft&&this.locSoft)return this.locSoft;
    const sh=(t:number,src:string)=>{const x=gl.createShader(t)!;gl.shaderSource(x,src);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(x)!);return x};
    const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,`#version 300 es
in vec2 a;out vec2 uv;void main(){uv=a*.5+.5;gl_Position=vec4(a,0.,1.);}`));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,`#version 300 es
precision mediump float;in vec2 uv;uniform sampler2D t;uniform vec4 c;uniform vec2 d;out vec4 o;
void main(){float m=(texture(t,uv+d*vec2(.8,.8)).a+texture(t,uv+d*vec2(-.8,.8)).a+texture(t,uv+d*vec2(.8,-.8)).a+texture(t,uv+d*vec2(-.8,-.8)).a)*.25;
  o=c*smoothstep(0.,1.,m)*(1.-.28*smoothstep(.7,1.,m));}`));gl.linkProgram(p);
    this.pSoft=p;return this.locSoft={t:gl.getUniformLocation(p,'t'),c:gl.getUniformLocation(p,'c'),d:gl.getUniformLocation(p,'d'),a:gl.getAttribLocation(p,'a')};
  }
  // 빗금 그림자(색 펜): 마스크 안에만 땅에 붙은 빗금을 긋는다 — 물감처럼 칠하지 않는다
  hatchProgram(gl:WebGL2RenderingContext){
    if(this.pHatch&&this.locHatch)return this.locHatch;
    const sh=(t:number,src:string)=>{const x=gl.createShader(t)!;gl.shaderSource(x,src);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(x)!);return x};
    const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,`#version 300 es
in vec2 a;uniform mat3 g;out vec2 uv;out highp vec3 at;void main(){uv=a*.5+.5;at=g*vec3(a,1.);gl_Position=vec4(a,0.,1.);}`));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,`#version 300 es
precision highp float;in vec2 uv;in highp vec3 at;uniform sampler2D t;uniform vec4 c;uniform vec2 d,o;out vec4 k;${PEN_LINES_GLSL}
void main(){float m=(texture(t,uv+d*vec2(.6,.6)).a+texture(t,uv+d*vec2(-.6,.6)).a+texture(t,uv+d*vec2(.6,-.6)).a+texture(t,uv+d*vec2(-.6,-.6)).a)*.25;
  vec2 q=at.xy/at.z;float way=q.x*.78+q.y*.62,slope=length(vec2(dFdx(way),dFdy(way)));way+=o.x*.78+o.y*.62;
  k=c*smoothstep(.25,.75,m)*(penLines(way,slope,8.,.95)*.9+.1);}`));gl.bindAttribLocation(p,this.loc.aComp,'a');gl.linkProgram(p);
    this.pHatch=p;return this.locHatch={t:gl.getUniformLocation(p,'t'),c:gl.getUniformLocation(p,'c'),d:gl.getUniformLocation(p,'d'),g:gl.getUniformLocation(p,'g'),o:gl.getUniformLocation(p,'o')};
  }
  render(gl:WebGL2RenderingContext,options:CustomRenderMethodInput){
    if(!this.geo||!this.geo.data.length||this.alpha<=0)return;
    // MapLibre custom 층 render(본체 하나뿐) 안은 기본 버퍼 · 화면 전체에서 시작한다(setBaseState) — 읽지 않고 그리로 돌아간다.
    //  getParameter 는 프레임마다 GPU 를 기다리는 동기 호출이다(2026-12-21 15단계)
    // soft(수채화): 마스크를 1/soft 크기로 그려 네 점을 섞어 읽는다 — 가장자리가 번진 먹처럼 풀리고 그리는 화소는 오히려 준다. 없으면(다른 모드) 원래 그대로
    const part=this.soft&&this.soft>1?this.soft:1,FW=gl.drawingBufferWidth,FH=gl.drawingBufferHeight,W=Math.max(1,Math.round(FW/part)),H=Math.max(1,Math.round(FH/part)),L=this.loc;
    if(W!==this.w||H!==this.h){gl.bindTexture(gl.TEXTURE_2D,this.tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,W,H,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.tex,0);this.w=W;this.h=H}
    // 1) mask
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.fbo);gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);gl.disable(gl.STENCIL_TEST);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true,true,true,true);gl.bindVertexArray(null);   // MapLibre may leave masks / a VAO bound
    const M=options.defaultProjectionData.mainMatrix,MT=Array.from(M),{ox,oy}=this.geo;for(let r=0;r<4;r++)MT[12+r]=M[r]!*ox+M[4+r]!*oy+M[12+r]!;
    gl.useProgram(this.pMask);gl.uniformMatrix4fv(L.m,false,new Float32Array(MT));
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);if(this.dirty){gl.bufferData(gl.ARRAY_BUFFER,this.geo.data,gl.DYNAMIC_DRAW);this.dirty=false}
    gl.enableVertexAttribArray(L.aMask);gl.vertexAttribPointer(L.aMask,2,gl.FLOAT,false,0,0);
    gl.drawArrays(gl.TRIANGLES,0,this.geo.data.length/2);
    // 2) composite
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,FW,FH);
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    const a=this.alpha,C=this.color||[.11,.17,.2];   // city-build: colour settable
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.tex);gl.bindBuffer(gl.ARRAY_BUFFER,this.quad);
    if(this.hatch){const S=this.hatchProgram(gl),centre=this.map.getCenter(),lat=centre.lat*Math.PI/180,x=centre.lng/360+.5,y=.5-Math.log(Math.tan(Math.PI/4+lat/2))/(2*Math.PI),k=this.hatch;
      gl.useProgram(this.pHatch!);gl.uniform1i(S.t,0);gl.uniform4f(S.c,C[0]!*k,C[1]!*k,C[2]!*k,k);gl.uniform2f(S.d,1/W,1/H);gl.uniformMatrix3fv(S.g,false,groundFromScreen(M as ArrayLike<number>,x,y));gl.uniform2f(S.o,...penPhase(x,y));
      gl.enableVertexAttribArray(L.aComp);gl.vertexAttribPointer(L.aComp,2,gl.FLOAT,false,0,0)}
    else if(part>1){const S=this.softProgram(gl);gl.useProgram(this.pSoft!);gl.uniform1i(S.t,0);gl.uniform4f(S.c,C[0]!*a,C[1]!*a,C[2]!*a,a);gl.uniform2f(S.d,1/W,1/H);gl.enableVertexAttribArray(S.a);gl.vertexAttribPointer(S.a,2,gl.FLOAT,false,0,0)}
    else{gl.useProgram(this.pComp);gl.uniform1i(L.t,0);gl.uniform4f(L.c,C[0]!*a,C[1]!*a,C[2]!*a,a);gl.enableVertexAttribArray(L.aComp);gl.vertexAttribPointer(L.aComp,2,gl.FLOAT,false,0,0)}
    gl.drawArrays(gl.TRIANGLES,0,6);
  }
}
