// 셰이더 그림체 자리: 모드가 등록하면(지금은 수채화 — modes/sketch/strokes.mts) 선로 · 열차 · 승강장 · 출구 · 버스 셰이더의 마지막 색을 바꿔 짓는다.
// 등록이 없으면 원래 글자 그대로라 다른 모드의 프로그램은 바뀌지 않는다. 그리는 쪽은 매 장 shaderLook() 이름만 견주고, 달라졌을 때만 프로그램을 다시 짓는다.
export type ShaderKind = 'track' | 'train' | 'platform' | 'pillar' | 'bus';
export interface ShaderPair { vs:string; fs:string }
export interface ShaderLook { key:string; restyle(kind:ShaderKind, pair:ShaderPair):ShaderPair; font?:string }   // font: 셰이더가 읽는 글자판(출구 번호)의 글꼴
let look:ShaderLook | null = null;
export function setShaderLook(next:ShaderLook | null) { look = next; }
export const shaderLook = () => look?.key ?? '';
export const lookFont = () => look?.font ?? null;
export const styledShaders = (kind:ShaderKind, vs:string, fs:string):ShaderPair => look ? look.restyle(kind, { vs, fs }) : { vs, fs };
