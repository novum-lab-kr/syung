// web/user/characters.mts
var HIDDEN_CHARACTERS = [
	"scv",
	"drone",
	"probe"
];
function currentChoice(avatar) {
	if (avatar?.type === "photo") return "photo";
	return avatar?.type === "character" && avatar.id && !HIDDEN_CHARACTERS.includes(avatar.id) ? avatar.id : "sprout";
}
export { HIDDEN_CHARACTERS, currentChoice };
