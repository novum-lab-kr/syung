function safeLink(raw) {
	const link = raw.trim();
	return /^https?:\/\//i.test(link) ? link : "";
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
export { eventText, safeLink };
