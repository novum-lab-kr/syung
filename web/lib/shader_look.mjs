// web/lib/shader_look.mts
var look = null;
function setShaderLook(next) {
	look = next;
}
var shaderLook = () => look?.key ?? "";
var lookFont = () => look?.font ?? null;
var styledShaders = (kind, vs, fs) => look ? look.restyle(kind, {
	vs,
	fs
}) : {
	vs,
	fs
};
export { lookFont, setShaderLook, shaderLook, styledShaders };
