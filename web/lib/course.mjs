import { tr } from "../i18n/index.mjs";
// web/lib/course.mts
var KIND_LABEL = {
	event: tr("행사"),
	sight: tr("명소"),
	culture: tr("문화시설"),
	cafe: tr("카페"),
	food: tr("음식점")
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
	if (event.free) return tr("무료");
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
		walk: place.walkMin ? tr("걸어서 {n}분", { n: place.walkMin }) : "",
		event: eventText(place.event),
		link: safeLink(place.link),
		image: safeLink(place.event?.image ?? "")
	}));
	if (!places.length) return null;
	return { places };
}
export { courseView, eventText, safeLink };
