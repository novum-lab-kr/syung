import { tr } from "../i18n/index.mjs";
import { SHARE_COPY_BY_HAND, SHARE_HOLD_EVERY_MS, SHARE_LOGIN, SHARE_LOGIN_KEY, SHARE_SAVE_KEY, SHARE_TEXT, readShareMade, readShareMine, readShareSaved, sameRideShare, shareBody, shareErrorText, shareRoute, shareSpotKey, withBusStops } from "../lib/ride-share-send.mjs";
// web/ui/ride_share_send.mts
var CHANGE = {
	"X-Requested-With": "syung",
	"Content-Type": "application/json"
};
var API = "./api/ride/share";
var ARRIVAL_RETRY_MS = [
	5e3,
	15e3,
	3e4,
	6e4,
	6e4,
	6e4
];
function createRideShareSend({ fetch: request, store, askLogin, share, copy, busStops = () => null }) {
	let state = {
		shown: false,
		stage: "off",
		open: false,
		note: null,
		url: null,
		expiresAt: null,
		route: null,
		login: false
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
	let arrival = false, pending = null, arrivalTry = 0;
	let arrivalTimer;
	let inflight = Promise.resolve();
	let queue = Promise.resolve();
	let attempt = 0;
	let reopen = false;
	let stopsFor = null, stopsLegs = [];
	const withStops = (next) => {
		const legs = next.plan.legs;
		if (legs !== stopsFor && legs !== stopsLegs) {
			stopsFor = legs;
			stopsLegs = legs;
		}
		stopsLegs = withBusStops(stopsLegs, busStops);
		return stopsLegs === legs ? next : {
			...next,
			plan: {
				...next.plan,
				legs: stopsLegs
			}
		};
	};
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
		askAgain();
	}
	function askAgain() {
		if (reopen && state.shown && state.stage === "off") {
			reopen = false;
			set({
				open: true,
				note: null,
				login: false,
				stage: "ask"
			});
		}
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
	async function putArrival(body, mine, tries) {
		await inflight;
		const answer = await call("PUT", body);
		if (answer.status === 200 || answer.status === 400) return;
		if (answer.status === 404 || answer.status === 401) {
			if (state.stage === "on") {
				turnOff();
				set({ open: false });
			}
			return;
		}
		const wait = ARRIVAL_RETRY_MS[tries];
		if (wait !== void 0 && mine === arrivalTry) arrivalTimer = setTimeout(() => {
			if (mine === arrivalTry) queue = queue.then(() => putArrival(body, mine, tries + 1));
		}, wait);
	}
	function sendArrival(body) {
		const mine = ++arrivalTry;
		queue = queue.then(() => putArrival(body, mine, 0));
	}
	const stopArrival = () => {
		arrivalTry++;
		clearTimeout(arrivalTimer);
		arrivalTimer = void 0;
	};
	async function sync(remind = false) {
		if (state.stage !== "on" || !ride || !spot || arrival) return;
		if (!holdOn && release === "sent") return;
		ride = withStops(ride);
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
		const put = call("PUT", shareBody(ride, spot, !releasing));
		inflight = put;
		const answer = await put;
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
			ride = next && withStops(next);
			if (next && !checked && !checking) check();
			set({
				shown: shownNow(),
				route: next && shareRoute(next)
			});
			askAgain();
			sync();
		},
		holding(on) {
			if (on === holdOn || on && arrival) return;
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
		arrived() {
			if (state.stage !== "on" && state.stage !== "making" || arrival || !ride || !spot) return;
			arrival = true;
			holdOn = false;
			release = "sent";
			clearInterval(holdTimer);
			holdTimer = void 0;
			const body = shareBody(ride, spot, false, true);
			if (state.stage === "on") sendArrival(body);
			else pending = {
				attempt,
				body
			};
		},
		leg(next) {
			spot = next;
			if (state.shown !== shownNow()) set({ shown: shownNow() });
			askAgain();
			sync();
		},
		ended(arrived) {
			if (state.stage === "on" && !arrived) {
				stopArrival();
				drop();
			}
			ride = null;
			spot = null;
			reopen = false;
			arrival = false;
			if (!arrived) pending = null;
			turnOff();
			set({
				shown: false,
				open: false,
				note: null,
				route: null,
				login: false
			});
		},
		press() {
			set({
				open: true,
				note: null,
				login: false,
				stage: state.stage === "off" ? "ask" : state.stage
			});
		},
		close() {
			if (state.stage === "making") attempt++;
			set({
				open: false,
				note: null,
				login: false,
				stage: state.stage === "ask" || state.stage === "making" ? "off" : state.stage
			});
		},
		login() {
			try {
				store?.setItem(SHARE_LOGIN_KEY, String(Date.now()));
			} catch {}
			set({
				open: false,
				login: false
			});
			askLogin(SHARE_LOGIN.text);
		},
		back() {
			let at = NaN;
			try {
				at = Number(store?.getItem(SHARE_LOGIN_KEY));
				store?.removeItem(SHARE_LOGIN_KEY);
			} catch {}
			if (!(Date.now() - at < 6e5)) return;
			reopen = true;
			askAgain();
		},
		async start() {
			if (state.stage !== "ask" || !ride || !spot) return;
			ride = withStops(ride);
			set({
				stage: "making",
				note: null
			});
			stopArrival();
			const mine = ++attempt, startedMs = ride.startedMs, pressRide = ride, pressSpot = spot;
			const arriving = () => pending?.attempt === mine;
			const gone = () => attempt !== mine || !arriving() && (state.stage !== "making" || !ride || !spot || ride.startedMs !== startedMs);
			const giveUp = () => {
				if (attempt === mine && state.stage === "making") set({
					stage: "off",
					open: false
				});
			};
			const turn = queue.then(async () => {
				if (ride) ride = withStops(ride);
				const postRide = arriving() ? pressRide : ride, postSpot = arriving() ? pressSpot : spot;
				if (gone() || !postRide || !postSpot) {
					giveUp();
					return;
				}
				const hold = holdOn, answer = await call("POST", shareBody(postRide, postSpot, hold)), made = answer.status === 201 ? readShareMade(answer.body) : null;
				if (gone()) {
					if (made) await call("DELETE");
					giveUp();
					return;
				}
				if (arriving() && pending) {
					const body = pending.body;
					pending = null;
					if (!made) {
						if (state.stage === "making") set({
							stage: "off",
							shown: shownNow(),
							note: shareErrorText(answer.status, answer.code)
						});
						return;
					}
					if (state.stage === "making") {
						sharedStartedMs = startedMs;
						save({
							...made,
							startedMs: startedMs ?? null
						});
						turnOn(made);
					}
					await putArrival(body, ++arrivalTry, 0);
					return;
				}
				if (!ride) {
					giveUp();
					return;
				}
				if (made && spot) {
					if (!hold && !holdOn) release = "sent";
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
						open: true,
						login: true,
						note: null
					});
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
		async send(auto = false) {
			const url = state.url;
			if (!url) return;
			if (share) try {
				await share({
					...SHARE_TEXT,
					url
				});
				return;
			} catch (error) {
				if (auto || error instanceof DOMException && error.name === "AbortError") return;
			}
			if (auto) return;
			try {
				if (!copy) throw Error("복사 없음");
				await copy(url);
				set({ note: tr("링크를 복사했어요") });
			} catch {
				set({ note: SHARE_COPY_BY_HAND });
			}
		},
		async stop() {
			if (state.stage !== "on") return;
			const answer = await call("DELETE");
			if (answer.status === 204 || answer.status === 404 || answer.status === 401) {
				turnOff();
				set({ open: false });
			} else set({ note: tr("공유를 끄지 못했어요. 다시 눌러 주세요.") });
		}
	};
}
export { createRideShareSend };
