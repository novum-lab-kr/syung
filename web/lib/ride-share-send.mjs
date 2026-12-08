// web/lib/ride-share-send.mts
function shareBody(ride, state, hold = true) {
	return {
		to: ride.toName,
		from: ride.fromName ?? null,
		plan: {
			arrives: ride.plan.arrives,
			legs: ride.plan.legs
		},
		leg: state.leg,
		step: state.step,
		trainNo: state.trainNo,
		hold
	};
}
var SHARE_HOLD_EVERY_MS = 6e4;
var shareSpotKey = (state) => `${state.leg}|${state.step}|${state.trainNo ?? ""}`;
var SHARE_SAVE_KEY = "subway-ride-share";
function readShareSaved(raw, nowS) {
	if (!raw) return null;
	let row;
	try {
		row = JSON.parse(raw);
	} catch {
		return null;
	}
	if (!row || typeof row !== "object") return null;
	const { url, expiresAt, startedMs } = row;
	if (typeof url !== "string" || !/^https:\/\/[^\s]+\/(?:share|s)\/[A-Za-z0-9_-]{22}$/.test(url)) return null;
	if (typeof expiresAt !== "number" || !Number.isFinite(expiresAt) || expiresAt <= nowS) return null;
	return {
		url,
		expiresAt,
		startedMs: typeof startedMs === "number" && Number.isFinite(startedMs) ? startedMs : null
	};
}
function sameRideShare(saved, serverExpiresAt, ride) {
	return !!saved && saved.expiresAt === serverExpiresAt && saved.startedMs !== null && saved.startedMs === ride.startedMs;
}
function readShareMade(body) {
	if (!body || typeof body !== "object") return null;
	const { url, expiresAt } = body;
	return typeof url === "string" && url && typeof expiresAt === "number" && Number.isFinite(expiresAt) ? {
		url,
		expiresAt
	} : null;
}
function readShareMine(body) {
	if (!body || typeof body !== "object") return null;
	const row = body;
	if (typeof row["enabled"] !== "boolean") return null;
	const share = row["share"], at = share && typeof share === "object" ? share["expiresAt"] : null;
	const kakao = row["kakaoKey"];
	return {
		enabled: row["enabled"],
		expiresAt: typeof at === "number" && Number.isFinite(at) ? at : null,
		kakaoKey: typeof kakao === "string" && kakao ? kakao : null
	};
}
var SHARE_ASK = {
	title: "지금 가는 길을 공유할까요?",
	points: [
		"링크를 받은 사람은 누구나 로그인 없이 볼 수 있어요",
		"내 닉네임 · 탄 노선과 열차 · 가는 길 전체(타고 내리는 역)와 지금 역 · 도착 예정 시각이 보여요. 정확한 내 위치(GPS)는 보내지 않아요",
		"도착하거나 끄면 바로 끝나고, 늦어도 3시간 뒤엔 끝나요"
	],
	no: "취소",
	yes: "공유 시작"
};
var SHARE_LABEL = "위치 공유";
var SHARE_ON_LABEL = "공유 중";
var SHARE_TICKET = {
	kind: "슝 · 같이 보기 표",
	yes: "표 끊고 공유",
	making: "표 만드는 중…"
};
function shareRoute(ride) {
	const first = ride.plan.legs.find((leg) => {
		const type = leg && typeof leg === "object" ? leg.type : null;
		return type === "ride" || type === "bus";
	});
	const boarded = typeof first?.from === "string" && first.from ? first.from : null;
	return {
		from: ride.fromName || boarded || "출발",
		to: ride.toName || "도착"
	};
}
var SHARE_TEXT = {
	title: "[슝] 지금 이동 중 · 실시간 위치",
	text: "도착할 때까지 내 열차 위치를 보여 드려요"
};
var shareSmsBody = (url) => `${SHARE_TEXT.text}\n${url}`;
var shareSmsHref = (url) => `sms:?&body=${encodeURIComponent(shareSmsBody(url))}`;
var KAKAO_SDK = {
	src: "https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js",
	integrity: "sha384-v6JKY3z4FUkWq21oZDHZe74YvuPk/WUrVLrDHTBojHXClOSa3iXy7sCXPY1jkFbj"
};
var SHARE_IMAGE = "https://map.syung.novum-lab.com/share-og.gif";
var SHARE_IMAGE_SIZE = {
	width: 1200,
	height: 630
};
function shareKakaoContent(url) {
	return {
		title: SHARE_TEXT.title,
		description: SHARE_TEXT.text,
		imageUrl: SHARE_IMAGE,
		imageWidth: SHARE_IMAGE_SIZE.width,
		imageHeight: SHARE_IMAGE_SIZE.height,
		link: {
			webUrl: url,
			mobileWebUrl: url
		}
	};
}
function shareUntil(expiresAt) {
	const at = /* @__PURE__ */ new Date(expiresAt * 1e3), pad = (value) => String(value).padStart(2, "0");
	return `${pad(at.getHours())}:${pad(at.getMinutes())}까지 · 도착하거나 끄면 바로 끝나요`;
}
function shareErrorText(status, code) {
	if (status === 0) return "연결을 확인하고 다시 해 주세요.";
	if (code === "limit" || status === 429) return "공유를 너무 자주 만들었어요. 잠시 뒤 다시 해 주세요.";
	if (code === "not_found" || status === 404) return "지금은 위치 공유를 쓸 수 없어요.";
	if (code === "bad_request" || code === "too_large") return "이 길은 공유할 수 없어요.";
	return "공유하지 못했어요. 잠시 뒤 다시 해 주세요.";
}
export { KAKAO_SDK, SHARE_ASK, SHARE_HOLD_EVERY_MS, SHARE_IMAGE, SHARE_IMAGE_SIZE, SHARE_LABEL, SHARE_ON_LABEL, SHARE_SAVE_KEY, SHARE_TEXT, SHARE_TICKET, readShareMade, readShareMine, readShareSaved, sameRideShare, shareBody, shareErrorText, shareKakaoContent, shareRoute, shareSmsBody, shareSmsHref, shareSpotKey, shareUntil };
