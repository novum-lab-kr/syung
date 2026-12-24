var appNoticeLift = (sheet, route) => Math.max(sheet ? sheet + 8 : 0, route);
var INSET_SIDES = [
	"top",
	"bottom",
	"left",
	"right"
];
var isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var isNumber = (value) => typeof value === "number" && Number.isFinite(value);
var isId = (value) => typeof value === "string" && value.length > 0;
var isCount = (value) => isNumber(value) && Number.isInteger(value) && value >= 1;
var isSeat = (value) => isRecord(value) && isCount(value.car) && isCount(value.row) && (value.side === -1 || value.side === 1);
var COASTER_SPEEDS = [
	1,
	5,
	20
];
var EVENT_KIND_IDS = [
	"all",
	"exhibit",
	"program",
	"stage",
	"film",
	"festival"
];
var isEventKind = (value) => typeof value === "string" && EVENT_KIND_IDS.includes(value);
var SIGHT_GROUP_IDS = [
	"all",
	"landmark",
	"park",
	"history",
	"art",
	"market"
];
var isSightGroup = (value) => typeof value === "string" && SIGHT_GROUP_IDS.includes(value);
var SHOP_KIND_IDS = [
	"food",
	"cafe",
	"bar",
	"conv",
	"clothes",
	"shop",
	"beauty",
	"hospital",
	"pharmacy",
	"gym",
	"edu",
	"bank",
	"estate",
	"lodging"
];
var RIDE_PLAIN_ACTS = [
	"close",
	"detour",
	"follow",
	"played"
];
var RIDE_FIX_ACTS = [
	"boarded",
	"missed",
	"other",
	"stay",
	"undo"
];
var RIDE_ANSWERS = ["rode", "not_rode"];
var isOneOf = (list, value) => typeof value === "string" && list.includes(value);
var isPosition = (value) => Array.isArray(value) && value.length >= 2 && isNumber(value[0]) && value[0] >= -180 && value[0] <= 180 && isNumber(value[1]) && value[1] >= -90 && value[1] <= 90;
var isPath = (value) => Array.isArray(value) && value.length >= 2 && value.every(isPosition);
function stationInfo(station) {
	return {
		id: station.id,
		name: station.name,
		lines: station.lines.map((line) => line.name),
		lat: station.lat,
		lon: station.lon
	};
}
function trainInfo(plan) {
	const train = plan.t;
	return {
		id: plan.id,
		line: String(train.line),
		trainNo: String(train.trainNo),
		station: String(train.station ?? ""),
		destination: String(train.destination ?? ""),
		direction: String(train.direction ?? ""),
		status: String(train.status ?? ""),
		express: !!train.express,
		last: !!train.last,
		receivedAt: train.receivedAt ?? null
	};
}
function legProblem(leg, index, facts) {
	if (!isRecord(leg)) return `plan.legs[${index}] 가 객체가 아니다`;
	const pathProblem = `plan.legs[${index}].path 는 [경도, 위도](경도 -180~180 · 위도 -90~90) 둘 이상`;
	if (leg.type === "walk" || leg.type === "bus") return isPath(leg.path) ? null : pathProblem;
	if (leg.type !== "ride") return `plan.legs[${index}].type 은 walk · ride · bus`;
	if (typeof leg.line !== "string" || !facts.hasLine(leg.line)) return `plan.legs[${index}].line 이 지도에 없는 노선`;
	if (leg.path !== void 0 && !isPath(leg.path)) return pathProblem;
	const stations = leg.stations;
	if (!Array.isArray(stations) || stations.length < 2) return `plan.legs[${index}].stations 는 역 id 둘 이상`;
	for (const id of stations) if (!isNumber(id) || !facts.hasStation(id)) return `plan.legs[${index}].stations 에 지도에 없는 역 id`;
	return null;
}
function parseAppMessage(raw, facts) {
	let data = raw;
	if (typeof raw === "string") try {
		data = JSON.parse(raw);
	} catch {
		return null;
	}
	if (!isRecord(data) || typeof data.type !== "string") return null;
	const type = data.type, bad = (message) => ({
		ok: false,
		code: "bad_field",
		message,
		request: type
	});
	switch (type) {
		case "showRoute": {
			const plan = data.plan;
			if (!isRecord(plan) || !Array.isArray(plan.legs) || !plan.legs.length) return bad("plan.legs 는 구간 하나 이상(/api/route 응답 plans[] 한 개 그대로)");
			for (const [index, leg] of plan.legs.entries()) {
				const problem = legProblem(leg, index, facts);
				if (problem) return bad(problem);
			}
			const padding = {}, pad = data.padding;
			if (pad !== void 0) {
				if (!isRecord(pad)) return bad("padding 은 { bottom, right }(화면 px)");
				for (const side of ["bottom", "right"]) {
					const value = pad[side];
					if (value === void 0) continue;
					if (!isNumber(value) || value < 0) return bad(`padding.${side} 는 0 이상의 수(화면 px)`);
					padding[side] = value;
				}
			}
			return {
				ok: true,
				command: {
					type,
					plan: {
						...plan,
						legs: plan.legs
					},
					padding
				}
			};
		}
		case "clearRoute": return {
			ok: true,
			command: { type }
		};
		case "focusStation":
			if (!isNumber(data.id) || !facts.hasStation(data.id)) return bad("id 는 지도에 있는 역 id(stationTap 의 station.id)");
			if (data.zoom !== void 0 && (!isNumber(data.zoom) || data.zoom < 7 || data.zoom > 20)) return bad("zoom 은 7~20");
			return {
				ok: true,
				command: {
					type,
					id: data.id,
					zoom: isNumber(data.zoom) ? data.zoom : null
				}
			};
		case "setMode":
			if (typeof data.mode !== "string" || !facts.hasMode(data.mode)) return bad("mode 는 ready 의 modes 중 하나");
			return {
				ok: true,
				command: {
					type,
					mode: data.mode
				}
			};
		case "setTheme":
			if (data.choice !== "auto" && data.choice !== "light" && data.choice !== "dark") return bad("choice 는 auto · light · dark");
			return {
				ok: true,
				command: {
					type,
					choice: data.choice
				}
			};
		case "setPadding":
			if (!isNumber(data.bottom) || data.bottom < 0) return bad("bottom 은 0 이상의 수(화면 px)");
			return {
				ok: true,
				command: {
					type,
					bottom: data.bottom
				}
			};
		case "setInsets": {
			const insets = {
				top: 0,
				bottom: 0,
				left: 0,
				right: 0
			};
			for (const side of INSET_SIDES) {
				const value = data[side];
				if (!isNumber(value) || value < 0) return bad(`${side} 는 0 이상의 수(화면 px · top · bottom · left · right 다)`);
				insets[side] = value;
			}
			return {
				ok: true,
				command: {
					type,
					insets
				}
			};
		}
		case "watchTrain":
		case "followTrain":
			if (!isId(data.id)) return bad("id 는 trainTap 의 train.id");
			return {
				ok: true,
				command: {
					type,
					id: data.id
				}
			};
		case "followBus":
			if (!isId(data.id)) return bad("id 는 busTap 의 selection.id(kind bus)");
			return {
				ok: true,
				command: {
					type,
					id: data.id
				}
			};
		case "unwatchTrain":
		case "stopFollow":
		case "stopRide":
		case "closeBus":
		case "busRefresh":
		case "closeShops": return {
			ok: true,
			command: { type }
		};
		case "startRide":
			if (!isId(data.id)) return bad("id 는 trainTap 의 train.id");
			if (!isSeat(data.seat)) return bad("seat 는 { car, row (1 이상 정수), side (-1 · 1) }");
			return {
				ok: true,
				command: {
					type,
					id: data.id,
					seat: {
						car: data.seat.car,
						row: data.seat.row,
						side: data.seat.side
					}
				}
			};
		case "setPref":
			if (data.key === "prebuild" || data.key === "saver" || data.key === "events" || data.key === "funPlaces" || data.key === "crowd" || data.key === "shadows") {
				if (typeof data.value !== "boolean") return bad(`${data.key} 의 value 는 참 · 거짓`);
				return {
					ok: true,
					command: {
						type,
						key: data.key,
						value: data.value
					}
				};
			}
			if (data.key === "speed") {
				if (!isNumber(data.value) || !COASTER_SPEEDS.includes(data.value)) return bad("speed 의 value 는 1 · 5 · 20");
				return {
					ok: true,
					command: {
						type,
						key: data.key,
						value: data.value
					}
				};
			}
			return bad("key 는 prebuild · saver · events · funPlaces · crowd · shadows · speed");
		case "skyOpen":
			if (typeof data.open !== "boolean") return bad("open 은 참 · 거짓");
			return {
				ok: true,
				command: {
					type,
					open: data.open
				}
			};
		case "busRoute":
			if (!isId(data.routeId)) return bad("routeId 는 busTap view 의 routeId");
			return {
				ok: true,
				command: {
					type,
					routeId: data.routeId
				}
			};
		case "busStopView":
			if (data.what !== "follow" && data.what !== "route" && data.what !== "stop") return bad("what 은 follow · route · stop");
			return {
				ok: true,
				command: {
					type,
					what: data.what
				}
			};
		case "setEventKind":
			if (!isEventKind(data.kind)) return bad(`kind 는 ${EVENT_KIND_IDS.join(" · ")}`);
			return {
				ok: true,
				command: {
					type,
					kind: data.kind
				}
			};
		case "setSightGroup":
			if (!isSightGroup(data.group)) return bad(`group 은 ${SIGHT_GROUP_IDS.join(" · ")}`);
			return {
				ok: true,
				command: {
					type,
					group: data.group
				}
			};
		case "setShopKind":
			if (data.kind !== null && !isOneOf(SHOP_KIND_IDS, data.kind)) return bad(`kind 는 ${SHOP_KIND_IDS.join(" · ")} · null`);
			return {
				ok: true,
				command: {
					type,
					kind: data.kind
				}
			};
		case "focusPoint":
			if (!isNumber(data.lat) || data.lat < -90 || data.lat > 90 || !isNumber(data.lng) || data.lng < -180 || data.lng > 180) return bad("lat 은 -90~90 · lng 는 -180~180 의 수");
			if (data.zoom !== void 0 && (!isNumber(data.zoom) || data.zoom < 7 || data.zoom > 20)) return bad("zoom 은 7~20");
			return {
				ok: true,
				command: {
					type,
					lat: data.lat,
					lng: data.lng,
					zoom: isNumber(data.zoom) ? data.zoom : 15
				}
			};
		case "askView": return {
			ok: true,
			command: { type }
		};
		case "restoreView":
		case "embedMove": {
			const { lat, lng, zoom, pitch, bearing, mode } = data;
			if (!isNumber(lat) || lat < -90 || lat > 90 || !isNumber(lng) || lng < -180 || lng > 180) return bad("lat 은 -90~90 · lng 는 -180~180 의 수");
			if (!isNumber(zoom) || !isNumber(pitch) || !isNumber(bearing)) return bad("zoom · pitch · bearing 은 수");
			if (typeof mode !== "string" || !facts.hasMode(mode)) return bad("mode 는 ready 의 modes 중 하나");
			return {
				ok: true,
				command: {
					type,
					view: {
						lat,
						lng,
						zoom,
						pitch,
						bearing
					},
					mode
				}
			};
		}
		case "placeMarker":
			if (data.lat === void 0 && data.lng === void 0) return {
				ok: true,
				command: {
					type,
					at: null
				}
			};
			if (!isNumber(data.lat) || data.lat < -90 || data.lat > 90 || !isNumber(data.lng) || data.lng < -180 || data.lng > 180) return bad("lat 은 -90~90 · lng 는 -180~180 의 수(둘 다 없으면 지우기)");
			return {
				ok: true,
				command: {
					type,
					at: [data.lng, data.lat]
				}
			};
		case "heading": {
			const { heading, accuracy = null, pitch = null, at = null } = data;
			if (heading !== null && (!isNumber(heading) || heading < 0 || heading > 360)) return bad("heading 은 진북에서 시계 방향 0~360도(모르면 null)");
			if (accuracy !== null && (!isNumber(accuracy) || accuracy < 0)) return bad("accuracy 는 ± 도(모르면 null)");
			if (pitch !== null && (!isNumber(pitch) || pitch < 0 || pitch > 180)) return bad("pitch 는 폰 앞뒤 기울기 0~180도(모르면 null)");
			if (at !== null && (!isNumber(at) || at <= 0)) return bad("at 은 센서가 잰 시각(유닉스 ms · 모르면 null)");
			return {
				ok: true,
				command: {
					type,
					heading,
					accuracy,
					pitch,
					at
				}
			};
		}
		case "measure": {
			const { on, sensor = null, hz = null } = data;
			if (typeof on !== "boolean") return bad("on 은 true · false");
			if (hz !== null && (!isNumber(hz) || hz <= 0)) return bad("hz 는 화면 주사율(모르면 null)");
			if (sensor === null) return {
				ok: true,
				command: {
					type,
					on,
					sensor: null,
					hz
				}
			};
			if (!isRecord(sensor) || ![
				sensor.avg,
				sensor.p90,
				sensor.max,
				sensor.n
			].every((value) => isNumber(value) && value >= 0) || sensor.from !== "sensor" && sensor.from !== "js") return bad("sensor 는 {avg, p90, max, n, from:sensor|js}(모르면 null)");
			const gaps = sensor;
			return {
				ok: true,
				command: {
					type,
					on,
					sensor: {
						avg: gaps.avg,
						p90: gaps.p90,
						max: gaps.max,
						n: gaps.n,
						from: gaps.from
					},
					hz
				}
			};
		}
		case "headingUp":
		case "centerPin":
			if (typeof data.on !== "boolean") return bad("on 은 true · false");
			return {
				ok: true,
				command: {
					type,
					on: data.on
				}
			};
		case "rideBegin":
			if (typeof data.to !== "string" || !data.to.trim()) return bad("to 는 목적지 이름(빈 글자 아님 — 카드 「○○까지」 · 「슝 도착!」 글에 쓴다)");
			if (data.from !== void 0 && data.from !== null && typeof data.from !== "string") return bad("from 은 출발 이름 글자(없어도 된다 — 개발자 기록의 origin)");
			return {
				ok: true,
				command: {
					type,
					to: data.to.trim(),
					from: typeof data.from === "string" && data.from.trim() ? data.from.trim() : null
				}
			};
		case "rideAct": {
			const act = data.act, value = data.value;
			if (isOneOf(RIDE_PLAIN_ACTS, act)) return {
				ok: true,
				command: {
					type,
					act
				}
			};
			if (act === "answer") return isOneOf(RIDE_ANSWERS, value) ? {
				ok: true,
				command: {
					type,
					act,
					value
				}
			} : bad(`answer 의 value 는 ${RIDE_ANSWERS.join(" · ")}`);
			if (act === "fix") return isOneOf(RIDE_FIX_ACTS, value) ? {
				ok: true,
				command: {
					type,
					act,
					value
				}
			} : bad(`fix 의 value 는 ${RIDE_FIX_ACTS.join(" · ")}`);
			if (act === "pick") return isId(value) ? {
				ok: true,
				command: {
					type,
					act,
					value
				}
			} : bad("pick 의 value 는 카드 목록 열차의 id(RideMark.id)");
			return bad(`act 는 ${[
				...RIDE_PLAIN_ACTS,
				"answer",
				"fix",
				"pick"
			].join(" · ")}`);
		}
		case "rideLogDeveloper":
			if (typeof data.on !== "boolean") return bad("on 은 참 · 거짓(개발자 회원인가)");
			return {
				ok: true,
				command: {
					type,
					on: data.on
				}
			};
		case "rideLogSent":
			if (!isId(data.id)) return bad("id 는 rideLogSend 의 id");
			if (!isNumber(data.status) || !Number.isInteger(data.status) || data.status < 0 || data.status > 599) return bad("status 는 HTTP 상태(연결 실패는 0)");
			return {
				ok: true,
				command: {
					type,
					id: data.id,
					status: data.status
				}
			};
		case "rideArrived":
		case "forgetHere": return {
			ok: true,
			command: { type }
		};
		default: return {
			ok: false,
			code: "unknown_type",
			message: `모르는 type: ${type}`,
			request: type
		};
	}
}
var defaultPost = (text) => {
	globalThis.window?.ReactNativeWebView?.postMessage(text);
};
function need(action, type) {
	if (!action) throw new Error(`이 지도는 ${type} 를 못 한다`);
	return action;
}
function run(actions, command, reply) {
	switch (command.type) {
		case "showRoute":
			actions.showRoute(command.plan, command.padding);
			return;
		case "clearRoute":
			actions.clearRoute();
			return;
		case "focusStation":
			actions.focusStation(command.id, command.zoom);
			return;
		case "setMode":
			actions.setMode(command.mode);
			return;
		case "setTheme":
			need(actions.setTheme, command.type).call(actions, command.choice);
			return;
		case "setPadding":
			need(actions.setPadding, command.type).call(actions, command.bottom);
			return;
		case "setInsets":
			need(actions.setInsets, command.type).call(actions, command.insets);
			return;
		case "watchTrain":
			need(actions.watchTrain, command.type).call(actions, command.id);
			return;
		case "followTrain":
			need(actions.followTrain, command.type).call(actions, command.id);
			return;
		case "followBus":
			need(actions.followBus, command.type).call(actions, command.id);
			return;
		case "unwatchTrain":
			need(actions.unwatchTrain, command.type).call(actions);
			return;
		case "stopFollow":
			need(actions.stopFollow, command.type).call(actions);
			return;
		case "stopRide":
			need(actions.stopRide, command.type).call(actions);
			return;
		case "closeBus":
			need(actions.closeBus, command.type).call(actions);
			return;
		case "closeShops":
			need(actions.closeShops, command.type).call(actions);
			return;
		case "busRefresh":
			need(actions.busRefresh, command.type).call(actions);
			return;
		case "startRide":
			need(actions.startRide, command.type).call(actions, command.id, command.seat);
			return;
		case "setPref":
			need(actions.setPref, command.type).call(actions, command.key, command.value);
			return;
		case "skyOpen":
			need(actions.skyOpen, command.type).call(actions, command.open);
			return;
		case "busRoute":
			need(actions.busRoute, command.type).call(actions, command.routeId);
			return;
		case "busStopView":
			need(actions.busStopView, command.type).call(actions, command.what);
			return;
		case "setEventKind":
			need(actions.setEventKind, command.type).call(actions, command.kind);
			return;
		case "setSightGroup":
			need(actions.setSightGroup, command.type).call(actions, command.group);
			return;
		case "setShopKind":
			need(actions.setShopKind, command.type).call(actions, command.kind);
			return;
		case "focusPoint":
			need(actions.focusPoint, command.type).call(actions, command.lat, command.lng, command.zoom);
			return;
		case "placeMarker":
			need(actions.placeMarker, command.type).call(actions, command.at);
			return;
		case "heading":
			need(actions.heading, command.type).call(actions, command.heading === null ? null : {
				heading: command.heading,
				accuracy: command.accuracy,
				pitch: command.pitch
			}, command.at);
			return;
		case "measure":
			need(actions.measure, command.type).call(actions, command.on, {
				sensor: command.sensor,
				hz: command.hz
			});
			return;
		case "headingUp":
			need(actions.headingUp, command.type).call(actions, command.on);
			return;
		case "centerPin":
			need(actions.centerPin, command.type).call(actions, command.on);
			return;
		case "askView": {
			const view = need(actions.view, command.type).call(actions);
			reply({
				type: "view",
				lat: view.lat,
				lng: view.lng,
				zoom: view.zoom
			});
			return;
		}
		case "restoreView":
			need(actions.restoreView, command.type).call(actions, command.view, command.mode);
			return;
		case "embedMove":
			need(actions.embedMove, command.type).call(actions, command.view, command.mode);
			return;
		case "rideBegin":
			need(actions.rideBegin, command.type).call(actions, command.to, command.from);
			return;
		case "rideAct": {
			const card = need(actions.rideActions, command.type).call(actions);
			if (!card) throw new Error("타고 가는 중이 아니다(rideCard 가 null)");
			runRideAct(card, command);
			return;
		}
		case "rideLogDeveloper":
			need(actions.rideLogDeveloper, command.type).call(actions, command.on);
			return;
		case "rideLogSent":
			need(actions.rideLogSent, command.type).call(actions, command.id, command.status);
			return;
		case "rideArrived":
			need(actions.rideArrived, command.type).call(actions);
			return;
		case "forgetHere": need(actions.forgetHere, command.type).call(actions);
	}
}
function runRideAct(card, command) {
	switch (command.act) {
		case "close":
			card.close();
			return;
		case "detour":
			card.detour();
			return;
		case "follow":
			card.follow();
			return;
		case "played":
			card.played();
			return;
		case "answer":
			card.answer(command.value);
			return;
		case "fix":
			card.fix(command.value);
			return;
		case "pick": card.pick(command.value);
	}
}
var VIEW_GAP_MS = 2e3;
function createAppBridge({ facts, post = defaultPost, targets }) {
	let actions = null, busOpen = false;
	let developerSoon = null;
	const send = (message) => {
		try {
			post(JSON.stringify(message));
		} catch (error) {
			console.error("app bridge: 보내기 실패", error);
		}
	};
	const lastSent = /* @__PURE__ */ new Map(), waiting = /* @__PURE__ */ new Map();
	function state(message) {
		if (!actions) {
			waiting.set(message.type, message);
			return;
		}
		const text = JSON.stringify(message);
		if (lastSent.get(message.type) === text) return;
		lastSent.set(message.type, text);
		try {
			post(text);
		} catch (error) {
			console.error("app bridge: 보내기 실패", error);
		}
	}
	let statusNext = null, statusAt = 0, statusTimer = null;
	function flushStatus() {
		statusTimer = null;
		if (!statusNext) return;
		statusAt = Date.now();
		state({
			type: "status",
			...statusNext
		});
		statusNext = null;
	}
	let viewRead = null, viewAt = 0, viewTimer = null;
	function flushView() {
		viewTimer = null;
		const view = viewRead?.();
		viewRead = null;
		if (!view) return;
		viewAt = Date.now();
		state({
			type: "viewChanged",
			...view
		});
	}
	function receive(raw, embed = false) {
		const parsed = parseAppMessage(raw, facts);
		if (!parsed) return;
		if (!embed && (parsed.ok ? parsed.command.type : parsed.request) === "embedMove") {
			send({
				type: "error",
				code: "unknown_type",
				message: "embedMove 는 소개 사이트만 보낼 수 있다",
				request: "embedMove"
			});
			return;
		}
		if (!parsed.ok) {
			send({
				type: "error",
				code: parsed.code,
				message: parsed.message,
				...parsed.request ? { request: parsed.request } : {}
			});
			return;
		}
		const command = parsed.command;
		if (!actions && command.type === "rideLogDeveloper") {
			developerSoon = command;
			return;
		}
		if (!actions) {
			send({
				type: "error",
				code: "not_ready",
				message: "지도를 준비하는 중 — ready 를 받은 뒤 보낸다",
				request: command.type
			});
			return;
		}
		runSafe(command);
	}
	function runSafe(command) {
		if (!actions) return;
		try {
			run(actions, command, send);
		} catch (error) {
			console.error("app bridge: 명령 실패", command.type, error);
			send({
				type: "error",
				code: "failed",
				message: String(error?.message ?? error),
				request: command.type
			});
		}
	}
	if (targets) for (const target of [targets.window, targets.document]) target.addEventListener("message", (event) => {
		if (event.target === target) receive(event.data, targets.embed?.(event));
	});
	return {
		receive,
		ready(nextActions, info) {
			actions = nextActions;
			send({
				type: "ready",
				version: 2,
				...info
			});
			lastSent.set("themeChanged", JSON.stringify({
				type: "themeChanged",
				...info.theme
			}));
			lastSent.set("prefsChanged", JSON.stringify({
				type: "prefsChanged",
				prefs: info.prefs
			}));
			for (const type of [
				"sky",
				"status",
				"followChanged",
				"rideChanged",
				"rideAlerts",
				"rideLeg",
				"rideBusStops"
			]) {
				const message = waiting.get(type);
				if (message) state(message);
			}
			waiting.clear();
			if (developerSoon) {
				const command = developerSoon;
				developerSoon = null;
				runSafe(command);
			}
		},
		stationTap(station) {
			send({
				type: "stationTap",
				station: stationInfo(station)
			});
		},
		trainTap(plan) {
			send({
				type: "trainTap",
				train: trainInfo(plan)
			});
		},
		modeChanged(mode) {
			send({
				type: "modeChanged",
				mode
			});
		},
		themeChanged(theme) {
			state({
				type: "themeChanged",
				...theme
			});
		},
		prefsChanged(prefs) {
			state({
				type: "prefsChanged",
				prefs
			});
		},
		sky(sky) {
			state({
				type: "sky",
				...sky
			});
		},
		status(next) {
			statusNext = next;
			if (statusTimer) return;
			const wait = 250 - (Date.now() - statusAt);
			if (wait <= 0) flushStatus();
			else statusTimer = setTimeout(flushStatus, wait);
		},
		viewMoved(read) {
			if (!actions) return;
			viewRead = read;
			if (viewTimer) return;
			const wait = VIEW_GAP_MS - (Date.now() - viewAt);
			if (wait <= 0) flushView();
			else viewTimer = setTimeout(flushView, wait);
		},
		trainUpdate(update) {
			if (actions) send({
				type: "trainUpdate",
				...update
			});
		},
		trainGone(id) {
			if (actions) send({
				type: "trainGone",
				id
			});
		},
		headingUp(on) {
			if (actions) send({
				type: "headingUp",
				on
			});
		},
		followChanged(id) {
			state({
				type: "followChanged",
				id
			});
		},
		rideChanged(ride) {
			state({
				type: "rideChanged",
				...ride
			});
		},
		rideAlerts(alerts) {
			state({
				type: "rideAlerts",
				alerts: alerts.map(({ id, at, title, body }) => ({
					id,
					at,
					title,
					body
				}))
			});
		},
		busTap(view, selection) {
			if (!actions) return;
			busOpen = true;
			const message = {
				type: "busTap",
				view,
				selection
			};
			lastSent.set("busUpdate", JSON.stringify({
				...message,
				type: "busUpdate"
			}));
			send(message);
		},
		busUpdate(view, selection) {
			if (busOpen) state({
				type: "busUpdate",
				view,
				selection
			});
		},
		funPlaceTap(place, others) {
			if (actions) send({
				type: "funPlaceTap",
				place,
				others
			});
		},
		eventTap(event) {
			if (actions) send({
				type: "eventTap",
				event
			});
		},
		mapLongPress(lat, lng) {
			if (actions) send({
				type: "mapLongPress",
				lat,
				lng
			});
		},
		mapTap() {
			if (actions) send({ type: "mapTap" });
		},
		rideCard(view) {
			state({
				type: "rideCard",
				view
			});
		},
		rideLeg(now) {
			if (now || lastSent.has("rideLeg") || waiting.has("rideLeg")) state({
				type: "rideLeg",
				now: now && {
					leg: now.leg,
					step: now.step,
					trainNo: now.trainNo,
					alightAt: now.alightAt ?? null,
					...now.walk ? { walk: now.walk } : {}
				}
			});
		},
		rideBusStops(stops) {
			if (!stops) {
				lastSent.delete("rideBusStops");
				waiting.delete("rideBusStops");
				return;
			}
			state({
				type: "rideBusStops",
				stops: stops.map((names) => names && [...names])
			});
		},
		rideSky(at, talk) {
			if (actions) send({
				type: "rideSky",
				at: [at[0], at[1]],
				talk
			});
		},
		rideLogSend(id, events) {
			send({
				type: "rideLogSend",
				id,
				events: [...events]
			});
		},
		busClosed() {
			if (!busOpen) return;
			busOpen = false;
			lastSent.delete("busUpdate");
			send({ type: "busClosed" });
		},
		shopsShown(shown) {
			if (actions) send({ type: shown ? "shopsOpened" : "shopsClosed" });
		},
		diagBeat(at) {
			if (actions) send({
				type: "diagBeat",
				at
			});
		},
		diagEvent(event) {
			send({
				type: "diagEvent",
				event
			});
		}
	};
}
export { COASTER_SPEEDS, EVENT_KIND_IDS, RIDE_ANSWERS, RIDE_FIX_ACTS, RIDE_PLAIN_ACTS, SHOP_KIND_IDS, SIGHT_GROUP_IDS, VIEW_GAP_MS, appNoticeLift, createAppBridge, parseAppMessage, runRideAct, stationInfo, trainInfo };
