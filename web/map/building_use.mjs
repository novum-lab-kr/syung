var BY_PREFIX = {
	"01": "house",
	"03": "shop",
	"04": "shop",
	"07": "shop",
	"14": "shop",
	"15": "shop",
	"16": "shop",
	Z3: "shop",
	Z6: "shop",
	"05": "public",
	"06": "public",
	"08": "public",
	"09": "public",
	"10": "public",
	"11": "public",
	"12": "public",
	"13": "public",
	"23": "public",
	"24": "public",
	"26": "public",
	"27": "public",
	"29": "public",
	Z5: "public",
	Z8: "public",
	Z9: "public",
	"17": "factory",
	"18": "factory",
	"19": "factory",
	"20": "factory",
	"21": "factory",
	"22": "factory",
	"25": "factory"
};
function useGroup(use, floors) {
	if (typeof use !== "string" || use.length < 2) return null;
	const prefix = use.slice(0, 2);
	if (prefix === "02") return typeof floors === "number" && floors >= 6 ? "apt" : "villa";
	return BY_PREFIX[prefix] ?? null;
}
var FACILITY = "경찰서|파출소|지구대|치안센터|주민센터|행정복지센터|자치회관|119안전센터|소방서|우체국|어린이집|보건소|보건지소|변전소";
var FACILITY_END = new RegExp(`(${FACILITY})$`);
var OWNER_END = /(경찰서|소방서)$/;
var OWNER_PART = /(교통정보센터|민원센터|민원실|기동대)$/;
var GENERIC_PUBLIC = new RegExp(`^(구립|국공립|시립)?(${FACILITY})$`);
var BUILDING_PART = /\s*\((본관|별관|신관|구관|본관동|별관동|신관동|[가-하]동|[A-Z]동|\d+동)\)\s*$|\s+(청사|본관|별관|신관|구관)$/;
var VILLA_NAME = /빌라|빌리지|하우스|맨션|원룸|고시원|고시텔|다세대|다가구|연립|단독주택|빌(?=$|[\s\d(A-Za-z])|홈(?=$|[\s\d(])/;
function publicSignName(name) {
	if (typeof name !== "string") return null;
	let s = name.trim();
	for (let prev = ""; prev !== s;) {
		prev = s;
		s = s.replace(BUILDING_PART, "").trim();
	}
	for (const m of s.matchAll(/\(([^()]+)\)/g)) {
		const inner = m[1].trim();
		if (FACILITY_END.test(inner)) return inner;
	}
	const words = s.replace(/\([^()]*\)/g, " ").split(/\s+/).filter(Boolean), last = words.length - 1;
	if (last < 0) return null;
	if (FACILITY_END.test(words[last])) {
		let from = last;
		if (GENERIC_PUBLIC.test(words[last])) while (from > 0 && words.slice(from, last).join("").length < 2) from--;
		return words.slice(from).join(" ");
	}
	return last > 0 && OWNER_END.test(words[0]) && OWNER_PART.test(words[last]) ? words[0] : null;
}
var SCHOOL_TRACKING = .3;
function schoolSignName(name) {
	if (typeof name !== "string") return null;
	let s = name.trim();
	for (let prev = ""; prev !== s;) {
		prev = s;
		s = s.replace(BUILDING_PART, "").trim();
	}
	const words = s.replace(/\([^()]*\)/g, " ").split(/\s+/).filter(Boolean), last = words[words.length - 1];
	return last && last.length >= 4 && /학교$/.test(last) ? last : null;
}
var PUBLIC_KIND = {
	none: 0,
	police: 1,
	post: 2,
	fire: 3
};
function publicKind(signName) {
	if (/(경찰서|파출소|지구대|치안센터)$/.test(signName)) return PUBLIC_KIND.police;
	if (/우체국$/.test(signName)) return PUBLIC_KIND.post;
	if (/(119안전센터|소방서)$/.test(signName)) return PUBLIC_KIND.fire;
	return PUBLIC_KIND.none;
}
var PUBLIC_MARK_PX = [
	0,
	44,
	50,
	66
];
function nbhdUse(use) {
	return typeof use === "string" && (use.startsWith("03") || use.startsWith("04"));
}
function villaName(name) {
	return typeof name === "string" && !/빌딩|근린|근생|상가|점포/.test(name) && VILLA_NAME.test(name);
}
export { PUBLIC_KIND, PUBLIC_MARK_PX, SCHOOL_TRACKING, nbhdUse, publicKind, publicSignName, schoolSignName, useGroup, villaName };
