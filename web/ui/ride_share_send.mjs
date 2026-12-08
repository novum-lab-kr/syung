import { KAKAO_SDK, SHARE_HOLD_EVERY_MS, SHARE_SAVE_KEY, SHARE_TEXT, readShareMade, readShareMine, readShareSaved, sameRideShare, shareBody, shareErrorText, shareKakaoContent, shareRoute, shareSpotKey } from "../lib/ride-share-send.mjs";
// web/ui/ride_share_send.mts
var kakaoLoading = null;
function loadKakaoSdk(key) {
	kakaoLoading ??= new Promise((resolve, reject) => {
		const ready = () => {
			const kakao = window.Kakao;
			if (!kakao) {
				reject(Error("카카오 SDK 없음"));
				return;
			}
			if (!kakao.isInitialized()) kakao.init(key);
			resolve(kakao);
		};
		if (window.Kakao) {
			ready();
			return;
		}
		const script = document.createElement("script");
		script.src = KAKAO_SDK.src;
		script.integrity = KAKAO_SDK.integrity;
		script.crossOrigin = "anonymous";
		script.async = true;
		script.onload = ready;
		script.onerror = () => {
			script.remove();
			reject(Error("카카오 SDK 받기 실패"));
		};
		document.head.append(script);
	}).catch((error) => {
		kakaoLoading = null;
		throw error;
	});
	return kakaoLoading;
}
var CHANGE = {
	"X-Requested-With": "syung",
	"Content-Type": "application/json"
};
var API = "./api/ride/share";
function createRideShareSend({ fetch: request, store, askLogin, share, copy, kakao }) {
	let state = {
		shown: false,
		stage: "off",
		open: false,
		note: null,
		url: null,
		expiresAt: null,
		route: null,
		kakao: false
	};
	const listeners = /* @__PURE__ */ new Set();
	const set = (patch) => {
		state = {
			...state,
			...patch
		};
		for (const listener of listeners) listener(state);
	};
	let ride = null, spot = null;
	let sharedStartedMs;
	let checked = false, checking = false, enabled = false;
	let sentKey = "", sentLegs = null, sending = false, again = false, sendingHold = true;
	let expiry;
	let holdTimer;
	let holdOn = true, release = "none";
	let queue = Promise.resolve();
	let kakaoKey = null, kakaoReady = null;
	const warmKakao = () => {
		if (!kakao || !kakaoKey || kakaoReady) return;
		kakao(kakaoKey).then((ready) => {
			kakaoReady = ready;
		}, () => {});
	};
	let attempt = 0;
	const save = (saved) => {
		try {
			if (saved) store?.setItem(SHARE_SAVE_KEY, JSON.stringify(saved));
			else store?.removeItem(SHARE_SAVE_KEY);
		} catch {}
	};
	const shownNow = () => enabled && !!ride && !!spot;
	function turnOff() {
		clearTimeout(expiry);
		expiry = void 0;
		clearInterval(holdTimer);
		holdTimer = void 0;
		save(null);
		sentKey = "";
		sentLegs = null;
		release = holdOn ? "none" : "due";
		set({
			stage: "off",
			url: null,
			expiresAt: null
		});
	}
	function turnOn(saved) {
		clearTimeout(expiry);
		expiry = setTimeout(() => {
			turnOff();
			set({ open: false });
		}, Math.max(0, saved.expiresAt * 1e3 - Date.now()));
		clearInterval(holdTimer);
		holdTimer = void 0;
		if (holdOn) holdTimer = setInterval(() => {
			sync(true);
		}, SHARE_HOLD_EVERY_MS);
		set({
			stage: "on",
			url: saved.url,
			expiresAt: saved.expiresAt
		});
	}
	async function call(method, body) {
		try {
			const reply = await request(API, {
				method,
				credentials: "same-origin",
				headers: method === "GET" ? {} : CHANGE,
				...body === void 0 ? {} : { body: JSON.stringify(body) }
			});
			const data = reply.status === 204 ? null : await reply.json().catch(() => null);
			const error = data && typeof data === "object" ? data.error : void 0;
			return {
				status: reply.status,
				code: typeof error?.code === "string" ? error.code : null,
				body: data
			};
		} catch {
			return {
				status: 0,
				code: null,
				body: null
			};
		}
	}
	async function check() {
		checking = true;
		const answer = await call("GET");
		checking = false;
		if (answer.status !== 200) return;
		checked = true;
		const mine = readShareMine(answer.body);
		enabled = !!mine?.enabled;
		kakaoKey = enabled ? mine?.kakaoKey ?? null : null;
		if (kakaoKey && kakao) set({ kakao: true });
		const saved = readShareSaved(safeRead(), Date.now() / 1e3);
		if (enabled && mine?.expiresAt && ride) {
			if (sameRideShare(saved, mine.expiresAt, ride)) {
				sharedStartedMs = ride.startedMs;
				turnOn(saved);
			} else {
				drop();
				save(null);
			}
		} else if (saved) save(null);
		set({ shown: shownNow() });
	}
	const drop = () => {
		queue = queue.then(() => call("DELETE"));
	};
	const safeRead = () => {
		try {
			return store?.getItem("subway-ride-share") ?? null;
		} catch {
			return null;
		}
	};
	async function sync(remind = false) {
		if (state.stage !== "on" || !ride || !spot) return;
		if (!holdOn && release === "sent") return;
		const key = shareSpotKey(spot), legs = ride.plan.legs, releasing = !holdOn;
		if (!remind && !releasing && key === sentKey && legs === sentLegs) return;
		if (sending) {
			if (!remind || sendingHold === releasing) again = true;
			return;
		}
		sending = true;
		sendingHold = !releasing;
		sentKey = key;
		sentLegs = legs;
		const answer = await call("PUT", shareBody(ride, spot, !releasing));
		sending = false;
		if (answer.status === 404 || answer.status === 401) {
			turnOff();
			set({ open: false });
			return;
		}
		if (answer.status !== 200) {
			sentKey = "";
			sentLegs = null;
		} else if (releasing && !holdOn) release = "sent";
		if (again) {
			again = false;
			sync(sendingHold !== holdOn);
		}
	}
	return {
		get state() {
			return state;
		},
		subscribe(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		ride(next) {
			if (next && state.stage === "on" && next.startedMs !== sharedStartedMs) {
				drop();
				turnOff();
				set({ open: false });
			}
			ride = next;
			if (next && !checked && !checking) check();
			set({
				shown: shownNow(),
				route: next && shareRoute(next)
			});
			sync();
		},
		holding(on) {
			if (on === holdOn) return;
			holdOn = on;
			clearInterval(holdTimer);
			holdTimer = void 0;
			if (on) {
				release = "none";
				if (state.stage === "on") {
					holdTimer = setInterval(() => {
						sync(true);
					}, SHARE_HOLD_EVERY_MS);
					sync(true);
				}
			} else {
				release = "due";
				sync(true);
			}
		},
		leg(next) {
			spot = next;
			if (state.shown !== shownNow()) set({ shown: shownNow() });
			sync();
		},
		ended(arrived) {
			if (state.stage === "on" && !arrived) drop();
			ride = null;
			spot = null;
			turnOff();
			set({
				shown: false,
				open: false,
				note: null,
				route: null
			});
		},
		press() {
			set({
				open: true,
				note: null,
				stage: state.stage === "off" ? "ask" : state.stage
			});
			warmKakao();
		},
		close() {
			set({
				open: false,
				note: null,
				stage: state.stage === "ask" ? "off" : state.stage
			});
		},
		async start() {
			if (state.stage !== "ask" || !ride || !spot) return;
			set({
				stage: "making",
				note: null
			});
			const mine = ++attempt, startedMs = ride.startedMs;
			const gone = () => attempt !== mine || state.stage !== "making" || !ride || !spot || ride.startedMs !== startedMs;
			const giveUp = () => {
				if (attempt === mine && state.stage === "making") set({
					stage: "off",
					open: false
				});
			};
			const turn = queue.then(async () => {
				if (gone() || !ride || !spot) {
					giveUp();
					return;
				}
				const hold = holdOn, answer = await call("POST", shareBody(ride, spot, hold)), made = answer.status === 201 ? readShareMade(answer.body) : null;
				if (gone() || !ride || !spot) {
					if (made) await call("DELETE");
					giveUp();
					return;
				}
				if (made) {
					if (!hold && !holdOn) release = "sent";
					warmKakao();
					sharedStartedMs = startedMs;
					save({
						...made,
						startedMs: startedMs ?? null
					});
					sentKey = shareSpotKey(spot);
					sentLegs = ride.plan.legs;
					turnOn(made);
					sync(hold !== holdOn);
					return;
				}
				if (answer.code === "login" || answer.status === 401) {
					set({
						stage: "off",
						open: false
					});
					askLogin("로그인하면 위치를 공유할 수 있어요");
					return;
				}
				if (answer.code === "not_found") enabled = false;
				set({
					stage: "off",
					shown: shownNow(),
					note: shareErrorText(answer.status, answer.code)
				});
			});
			queue = turn;
			await turn;
		},
		async send() {
			const url = state.url;
			if (!url) return;
			if (share) try {
				await share({
					...SHARE_TEXT,
					url
				});
				return;
			} catch (error) {
				if (error instanceof DOMException && error.name === "AbortError") return;
			}
			try {
				if (!copy) throw Error("복사 없음");
				await copy(url);
				set({ note: "링크를 복사했어요" });
			} catch {
				set({ note: "아래 링크를 길게 눌러 복사해 주세요" });
			}
		},
		async sendKakao() {
			const url = state.url;
			if (!url || !kakao || !kakaoKey) return;
			try {
				kakaoReady ??= await kakao(kakaoKey);
				kakaoReady.Share.sendDefault({
					objectType: "feed",
					content: shareKakaoContent(url)
				});
			} catch {
				set({ note: "카카오톡을 열지 못했어요. 다른 앱으로 보내 주세요." });
			}
		},
		async stop() {
			if (state.stage !== "on") return;
			const answer = await call("DELETE");
			if (answer.status === 204 || answer.status === 404 || answer.status === 401) {
				turnOff();
				set({ open: false });
			} else set({ note: "공유를 끄지 못했어요. 다시 눌러 주세요." });
		}
	};
}
export { createRideShareSend, loadKakaoSdk };
