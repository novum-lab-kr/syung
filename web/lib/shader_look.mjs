// web/lib/shader_look.mts
var look = null;
function setShaderLook(next) {
	look = next;
}
var shaderLook = () => look?.key ?? "";
var lookFont = () => look?.font ?? null;
var lookEdges = () => !!look?.edges;
var styledShaders = (kind, vs, fs) => look ? look.restyle(kind, {
	vs,
	fs
}) : {
	vs,
	fs
};
export { lookEdges, lookFont, setShaderLook, shaderLook, styledShaders };
