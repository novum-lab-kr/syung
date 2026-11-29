// web/lib/course.mts
var KIND_LABEL = {
	event: "행사",
	sight: "명소",
	culture: "문화시설",
	cafe: "카페",
	food: "음식점"
};
var MAX_PLACES = 3;
function safeLink(raw) {
	const link = raw.trim();
	return /^https?:\/\//i.test(link) ? link : "";
}
function kindText(place) {
	if (place.kind === "event" && place.category) return place.category;
	return KIND_LABEL[place.kind] ?? "";
}
function feeText(event) {
	if (event.free) return "무료";
	return event.fee;
}
function eventText(event) {
	if (!event) return "";
	return [
		event.venue,
		event.date,
		feeText(event)
	].map((text) => text.trim()).filter(Boolean).join(" · ");
}
function courseView(body) {
	if (!body?.ok) return null;
	const places = body.places.filter((place) => place.kind === "event" && place.name.trim()).slice(0, MAX_PLACES).map((place) => ({
		name: place.name.trim(),
		kind: kindText(place),
		walk: place.walkMin ? `걸어서 ${place.walkMin}분` : "",
		event: eventText(place.event),
		link: safeLink(place.link),
		image: safeLink(place.event?.image ?? "")
	}));
	if (!places.length) return null;
	return { places };
}
export { courseView, eventText, safeLink };
