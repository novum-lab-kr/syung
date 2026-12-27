// web/map/first_vertex.mts
var FIRST_VERTEX = 36429;
function useFirstVertex(gl) {
	const apply = () => gl.getExtension("WEBGL_provoking_vertex")?.provokingVertexWEBGL(FIRST_VERTEX);
	apply();
	gl.canvas.addEventListener("webglcontextrestored", apply);
}
export { useFirstVertex };
