// 셰이더 그림체 자리: 모드가 등록하면(지금은 수채화 — modes/sketch/strokes.mts) 선로 · 열차 · 승강장 · 출구 · 버스 · 문화유산 · 궁 나무 · 명소 셰이더의 마지막 색을 바꿔 짓는다.
// 등록이 없으면 원래 글자 그대로라 다른 모드의 프로그램은 바뀌지 않는다. 그리는 쪽은 매 장 shaderLook() 이름만 견주고, 달라졌을 때만 프로그램을 다시 짓는다.
export type ShaderKind = 'track' | 'train' | 'platform' | 'pillar' | 'bus' | 'monument' | 'grove' | 'landmark' | 'avatar' | 'beam' | 'torch';   // avatar · beam · torch(내 위치 캐릭터 · 부채꼴 · 궁 횃불)는 색 펜만 바꾼다
export interface ShaderPair { vs:string; fs:string }
export interface ShaderLook { key:string; restyle(kind:ShaderKind, pair:ShaderPair):ShaderPair; font?:string; edges?:boolean }   // font: 셰이더가 읽는 글자판(출구 번호)의 글꼴 · edges: 메시 모서리 펜 선(삼각형 변 표시 a_edge 를 읽는다 — city/monument_cells.mts edgeMasks)
let look:ShaderLook | null = null;
export function setShaderLook(next:ShaderLook | null) { look = next; }
export const shaderLook = () => look?.key ?? '';
export const lookFont = () => look?.font ?? null;
export const lookEdges = () => !!look?.edges;
export const styledShaders = (kind:ShaderKind, vs:string, fs:string):ShaderPair => look ? look.restyle(kind, { vs, fs }) : { vs, fs };
