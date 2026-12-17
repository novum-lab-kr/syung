import { tr } from "../i18n/index.mjs";
// web/lib/ride-share-send.mts
function shareBody(ride, state, hold = true, arrived = false) {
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
		alightAt: hold && !arrived ? state.alightAt ?? null : null,
		hold,
		...arrived ? { arrived: true } : {}
	};
}
function shareBusStops(names) {
	if (!names || names.length < 2 || names.length > 300) return null;
	const trimmed = names.map((name) => typeof name === "string" ? name.trim() : "");
	return trimmed.every((name) => name && name.length <= 100) ? trimmed : null;
}
function withBusStops(legs, stopsOf) {
	let changed = false;
	const next = legs.map((leg) => {
		if (!leg || typeof leg !== "object") return leg;
		const row = leg;
		if (row["type"] !== "bus") return leg;
		const had = row["stations"], kept = Array.isArray(had) ? shareBusStops(had) : null;
		if (kept && kept.every((name, index) => name === had[index])) return leg;
		const stations = kept ?? shareBusStops(stopsOf(leg));
		if (stations) {
			changed = true;
			return {
				...row,
				stations
			};
		}
		if (!("stations" in row)) return leg;
		changed = true;
		const { stations: _dropped, ...rest } = row;
		return rest;
	});
	return changed ? next : legs;
}
var SHARE_HOLD_EVERY_MS = 6e4;
var shareSpotKey = (state) => `${state.leg}|${state.step}|${state.trainNo ?? ""}|${state.alightAt == null ? "" : Math.floor(state.alightAt / 60)}`;
var SHARE_SAVE_KEY = "subway-ride-share";
var SHARE_LOGIN_KEY = "subway-ride-share-login";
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
	return {
		enabled: row["enabled"],
		expiresAt: typeof at === "number" && Number.isFinite(at) ? at : null
	};
}
var SHARE_ASK = {
	title: tr("지금 가는 길을 공유할까요?"),
	points: [
		tr("링크를 받은 사람은 누구나 로그인 없이 볼 수 있어요"),
		tr("내 닉네임 · 탄 노선과 열차 · 가는 길 전체(타고 내리는 역)와 지금 역 · 도착 예정 시각이 보여요. 정확한 내 위치(GPS)는 보내지 않아요"),
		tr("도착하거나 끄면 바로 끝나고, 늦어도 3시간 뒤엔 끝나요")
	],
	no: tr("취소"),
	yes: tr("공유 시작")
};
var SHARE_LABEL = tr("위치 공유");
var SHARE_ON_LABEL = tr("공유 중");
var SHARE_COPY_BY_HAND = tr("아래 링크를 길게 눌러 복사해 주세요");
var SHARE_LOGIN = {
	text: tr("로그인하면 공유할 수 있어요"),
	go: tr("로그인"),
	no: tr("취소")
};
var SHARE_ON_TICKET = {
	title: tr("지금 내 길 공유 중"),
	again: tr("다시 보내기"),
	off: tr("공유 끄기")
};
var SHARE_TICKET = {
	kind: tr("슝 · 같이 보기 표"),
	yes: tr("표 끊고 공유"),
	making: tr("표 만드는 중…")
};
function shareRoute(ride) {
	const first = ride.plan.legs.find((leg) => {
		const type = leg && typeof leg === "object" ? leg.type : null;
		return type === "ride" || type === "bus";
	});
	const boarded = typeof first?.from === "string" && first.from ? first.from : null;
	return {
		from: ride.fromName || boarded || tr("출발"),
		to: ride.toName || tr("도착")
	};
}
var SHARE_TEXT = {
	title: tr("[슝] 지금 이동 중 · 실시간 위치"),
	text: tr("도착할 때까지 내 열차 위치를 보여 드려요")
};
function shareUntil(expiresAt) {
	const at = /* @__PURE__ */ new Date(expiresAt * 1e3), pad = (value) => String(value).padStart(2, "0");
	return tr("{time}까지 · 도착하거나 끄면 바로 끝나요", { time: `${pad(at.getHours())}:${pad(at.getMinutes())}` });
}
function shareErrorText(status, code) {
	if (status === 0) return tr("연결을 확인하고 다시 해 주세요.");
	if (code === "limit" || status === 429) return tr("공유를 너무 자주 만들었어요. 잠시 뒤 다시 해 주세요.");
	if (code === "not_found" || status === 404) return tr("지금은 위치 공유를 쓸 수 없어요.");
	if (code === "bad_request" || code === "too_large") return tr("이 길은 공유할 수 없어요.");
	return tr("공유하지 못했어요. 잠시 뒤 다시 해 주세요.");
}
export { SHARE_ASK, SHARE_COPY_BY_HAND, SHARE_HOLD_EVERY_MS, SHARE_LABEL, SHARE_LOGIN, SHARE_LOGIN_KEY, SHARE_ON_LABEL, SHARE_ON_TICKET, SHARE_SAVE_KEY, SHARE_TEXT, SHARE_TICKET, readShareMade, readShareMine, readShareSaved, sameRideShare, shareBody, shareBusStops, shareErrorText, shareRoute, shareSpotKey, shareUntil, withBusStops };
