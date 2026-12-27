// flat varying(색 · 종류처럼 삼각형 안에서 안 섞는 값)을 첫 꼭짓점에서 읽게 한다. WebGL 기본은 끝 꼭짓점인데, 애플 기기의 Metal 은 첫 꼭짓점만 알아서
// 브라우저(ANGLE)가 그릴 때마다 색인을 새로 써서 그래픽 메모리에 쌓는다.
// 우리 도형 · maplibre 도형은 한 삼각형의 세 꼭짓점이 같은 flat 값을 들고 있어 그림은 같다(2026-12-27 모드마다 그리기 호출을 모두 견줌): 꼭짓점마다 다른 flat 값에 기대는 도형을 만들지 않는다.
// 아바타 부위(v_part)만 다를 수 있는데, 셰이더가 묻는 것은 발밑 그림자(5)인지뿐이고 그림자는 세 점이 모두 5다.
const FIRST_VERTEX = 0x8E4D;   // FIRST_VERTEX_CONVENTION_WEBGL
interface ProvokingVertex { provokingVertexWEBGL(mode: number): void }
interface Context { getExtension(name: string): unknown; canvas: { addEventListener(type: string, listener: () => void): void } }

export function useFirstVertex(gl: Context): void {
  const apply = () => (gl.getExtension('WEBGL_provoking_vertex') as ProvokingVertex | null)?.provokingVertexWEBGL(FIRST_VERTEX);   // 없는 기기는 그대로
  apply();
  gl.canvas.addEventListener('webglcontextrestored', apply);   // 컨텍스트를 잃었다 되살리면 기본값으로 돌아온다
}
