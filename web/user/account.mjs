import { ticketTime } from "../lib/place-search.mjs";
import { createTimeWheel } from "../lib/time-wheel.mjs";
import { routeTrack } from "../lib/journey-ui.mjs";
import { __vitePreload } from "../_virtual/_vite/preload-helper.mjs";
import "../components/time_field.mjs";
import { LOCATION_CONSENT_EVENT, browserDeviceConsentRecord, markLocationPress } from "./location_consent.mjs";
import "../components/account_page.mjs";
import { accountView, avatarLook, drawProviders, nameLength } from "./account_view.mjs";
import { DAYS, chosenAfter, esc, nextRideDay, quickestRoute, rideSig, routeAt, routeFilterView, routeForTicket, routeUrl, shortName, usefulRoutes } from "./ticket_routes.mjs";
import "../components/button.mjs";
import "../components/ticket_card.mjs";
import "../components/place_field.mjs";
import "../components/day_picker.mjs";
import "../components/route_head.mjs";
import "../components/save_button.mjs";
import "../components/ticket_form.mjs";
import "../components/route_picker.mjs";
import { ticketsView, timeParts } from "./tickets_view.mjs";
// web/user/account.mts
var $ = (id) => document.getElementById(id);
var CHANGE = { "X-Requested-With": "syung" };
var LOGIN_ERRORS = {
	denied: "로그인을 취소했어요.",
	provider: "로그인 서비스가 답하지 않아요. 잠시 뒤 다시 해 주세요.",
	limit: "시도가 너무 많아요. 10분 뒤 다시 해 주세요."
};
var PHOTO_SIDE = 256;
var PHOTO_MAX = 153600;
function paintAvatar(el, avatar) {
	const { photo, image } = avatarLook(avatar);
	el.classList.toggle("photo", photo);
	el.classList.toggle("face", !photo);
	el.style.backgroundImage = image;
}
var toBlob = (canvas, type, quality) => new Promise((done) => canvas.toBlob(done, type, quality));
async function shrinkPhoto(file) {
	const image = await createImageBitmap(file, { imageOrientation: "from-image" });
	const side = Math.min(image.width, image.height);
	let source = image, sx = (image.width - side) / 2, sy = (image.height - side) / 2, from = side;
	if (side > PHOTO_SIDE * 4) {
		const step = document.createElement("canvas");
		step.width = step.height = PHOTO_SIDE * 4;
		const stepContext = step.getContext("2d");
		stepContext.imageSmoothingQuality = "high";
		stepContext.drawImage(image, sx, sy, side, side, 0, 0, step.width, step.height);
		source = step;
		sx = 0;
		sy = 0;
		from = step.width;
	}
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = PHOTO_SIDE;
	const context = canvas.getContext("2d");
	context.fillStyle = "#fff";
	context.fillRect(0, 0, PHOTO_SIDE, PHOTO_SIDE);
	context.imageSmoothingQuality = "high";
	context.drawImage(source, sx, sy, from, from, 0, 0, PHOTO_SIDE, PHOTO_SIDE);
	image.close?.();
	for (const quality of [
		.86,
		.72,
		.55
	]) {
		let blob = await toBlob(canvas, "image/webp", quality);
		if (blob?.type !== "image/webp") blob = await toBlob(canvas, "image/jpeg", quality);
		if (blob?.type === "image/jpeg") {
			const { stripJpegMeta } = await __vitePreload(async () => {
				const { stripJpegMeta } = await import("./photo_meta.mjs");
				return { stripJpegMeta };
			}, [], import.meta.url);
			blob = new Blob([stripJpegMeta(new Uint8Array(await blob.arrayBuffer()))], { type: "image/jpeg" });
		}
		if (blob && blob.size <= PHOTO_MAX && (blob.type === "image/webp" || blob.type === "image/jpeg")) return blob;
	}
	throw new Error("too big");
}
var stationOnly = (name) => name.replace(/^(.+역)\s+\S*선$/, "$1");
async function getJson(url) {
	const r = await fetch(url, {
		cache: "no-store",
		credentials: "same-origin"
	});
	return {
		status: r.status,
		body: r.headers.get("content-type")?.includes("json") ? await r.json() : null
	};
}
async function send(method, url, body) {
	const r = await fetch(url, {
		method,
		credentials: "same-origin",
		headers: body ? {
			...CHANGE,
			"Content-Type": "application/json"
		} : CHANGE,
		body: body ? JSON.stringify(body) : void 0
	});
	return {
		status: r.status,
		ok: r.ok,
		body: r.headers.get("content-type")?.includes("json") ? await r.json().catch(() => null) : null
	};
}
function chainHTML(t, legs) {
	const rides = legs.filter((l) => l.type !== "walk");
	const names = [
		stationOnly(t.from.name),
		...rides.slice(0, -1).map((l) => l.to),
		stationOnly(t.to.name)
	];
	const tag = rides.length > 1 ? `환승 ${rides.length - 1}` : rides.length ? "바로" : "걸어서";
	return names.map((n) => `<span title="${esc(n)}">${esc(shortName(n))}</span>`).join("<em>→</em>") + `<small>${tag}</small>`;
}
var chains = /* @__PURE__ */ new Map();
async function fillChain(t, put) {
	if (t.route) {
		put(chainHTML(t, t.route.legs));
		return;
	}
	const at = routeAt(nextRideDay(t.days, t.depart, /* @__PURE__ */ new Date()));
	const key = `${t.id}|${t.from.lat},${t.from.lng}|${t.to.lat},${t.to.lng}|${at}`;
	if (chains.has(key)) {
		put(chains.get(key));
		return;
	}
	let html;
	try {
		const { status, body } = await getJson(routeUrl(t.from, t.to, at));
		const plan = status === 200 && body?.ok ? quickestRoute(body.plans || []) : null;
		if (!plan) throw new Error("no plan");
		html = chainHTML(t, plan.legs);
		chains.set(key, html);
	} catch {
		html = `<span>${esc(shortName(t.from.name))}</span><em>→</em><span>${esc(shortName(t.to.name))}</span><small>길을 찾지 못했어요</small>`;
	}
	put(html);
}
var ROUTE_CHANGED_NOTE = "이 시각에는 고른 길이 없어 가장 빠른 길로 채웠어요";
var TICKET_DRAFT_KEY = "syung-ticket-draft";
var MAP_WAIT_MS = 15e3;
async function initAccount({ colors = {}, routeMap, myLocation, journeyReturn, mapLoaded, devRides, ensureLocation, signedOut } = {}) {
	const item = $("accountItem"), sheet = $("loginSheet");
	if (!item || !sheet) return;
	let answer = null;
	try {
		answer = await getJson("./api/auth/providers");
	} catch {
		return;
	}
	const providers = answer.status === 200 ? answer.body?.providers || [] : [];
	if (!providers.length) return;
	ticketsView.set({ colors });
	let toastTimer = 0;
	const toastBox = $("accountToast");
	function hideToast(card) {
		card.classList.remove("show");
		setTimeout(() => {
			if (toastBox.firstChild === card && !card.classList.contains("show")) toastBox.replaceChildren();
		}, 200);
	}
	function toast(text, error = false) {
		const card = document.createElement("div");
		card.className = error ? "acct-toast is-error" : "acct-toast";
		card.innerHTML = `<span class="tt-speed" aria-hidden="true"><i></i><i></i></span><span>${esc(text)}</span>`;
		card.onclick = () => {
			clearTimeout(toastTimer);
			hideToast(card);
		};
		toastBox.replaceChildren(card);
		card.offsetWidth;
		card.classList.add("show");
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => hideToast(card), error ? 3600 : 2400);
	}
	let me = null, tickets = [], editing = null;
	drawProviders(providers);
	const sheetOpen = () => !sheet.hidden;
	let motionData = null;
	const MOTION = {
		width: 800,
		height: 170,
		slotX: 400,
		slotY: 135,
		wait: 220
	};
	let motionAnim = null, motionTurn = 0, motionTimer = 0;
	function stopLogoMotion() {
		motionTurn++;
		clearTimeout(motionTimer);
		motionAnim?.destroy();
		motionAnim = null;
		sheet.querySelector(".login-motion")?.remove();
		sheet.querySelector(".login-brand").style.visibility = "";
	}
	async function playLogoMotion() {
		stopLogoMotion();
		if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const turn = motionTurn, openedAt = performance.now();
		try {
			if (!globalThis.lottie) await __vitePreload(() => import("../vendor/lottie/lottie_light.min.js"), [], import.meta.url);
			if (!motionData) {
				const res = await fetch(new URL(new URL("../assets/login-motion-loop-CIdLbdRM.json", import.meta.url).href, "" + import.meta.url));
				if (!res.ok) return;
				motionData = await res.json();
			}
		} catch {
			return;
		}
		if (turn !== motionTurn || !globalThis.lottie || !sheet.classList.contains("open")) return;
		const logo = sheet.querySelector(".login-brand"), box = document.createElement("div");
		box.className = "login-motion";
		box.setAttribute("aria-hidden", "true");
		box.style.left = `${logo.offsetLeft + logo.offsetWidth / 2 - MOTION.slotX}px`;
		box.style.top = `${logo.offsetTop + logo.offsetHeight / 2 - MOTION.slotY}px`;
		logo.after(box);
		const loop = motionData.markers?.find((marker) => marker.cm === "loop"), end = motionData.op;
		const anim = motionAnim = globalThis.lottie.loadAnimation({
			container: box,
			renderer: "svg",
			loop: !!loop,
			autoplay: false,
			animationData: structuredClone(motionData)
		});
		anim.goToAndStop(0, true);
		logo.style.visibility = "hidden";
		if (!loop) anim.addEventListener("complete", () => {
			if (motionAnim === anim) stopLogoMotion();
		});
		const play = () => loop ? anim.playSegments([[0, end], [loop.tm, loop.tm + loop.dr]], true) : anim.play();
		motionTimer = setTimeout(() => {
			if (motionAnim === anim) play();
		}, Math.max(0, MOTION.wait - (performance.now() - openedAt)));
	}
	function openSheet(message, error = false) {
		const note = $("loginMsg");
		if (message) note.innerHTML = `<span class="acct-toast show${error ? " is-error" : ""}"><span class="tt-speed" aria-hidden="true"><i></i><i></i></span><span>${esc(message)}</span></span>`;
		else note.replaceChildren();
		if ($("settingsPanel")?.classList.contains("open")) $("settingsClose").click();
		sheet.hidden = false;
		sheet.offsetWidth;
		sheet.classList.add("open");
		sheet.querySelector(".social")?.focus({ preventScroll: true });
		playLogoMotion();
	}
	function closeSheet() {
		try {
			sessionStorage.removeItem(TICKET_DRAFT_KEY);
		} catch {}
		stopLogoMotion();
		sheet.classList.remove("open");
		setTimeout(() => {
			if (!sheet.classList.contains("open")) sheet.hidden = true;
		}, 260);
		$("settingsButton")?.focus({ preventScroll: true });
	}
	$("loginOpen").onclick = () => openSheet("");
	sheet.querySelector(".login-scrim").onclick = closeSheet;
	window.addEventListener("keydown", (e) => {
		if (!sheetOpen()) return;
		if (e.key === "Escape") {
			e.stopImmediatePropagation();
			closeSheet();
			return;
		}
		if (e.key !== "Tab") return;
		const items = [...sheet.querySelectorAll("a[href],button")].filter((el) => el.offsetParent);
		if (!items.length) return;
		const first = items[0], last = items[items.length - 1];
		const inside = sheet.contains(document.activeElement);
		if (e.shiftKey && (!inside || document.activeElement === first)) {
			e.preventDefault();
			last.focus();
		} else if (!e.shiftKey && (!inside || document.activeElement === last)) {
			e.preventDefault();
			first.focus();
		}
	}, true);
	let developerNow = null;
	function devRideLog(on) {
		if (on === developerNow) return;
		developerNow = on;
		devRides?.(on);
	}
	let signedIn = false;
	function show() {
		item.hidden = false;
		devRideLog(!!me?.developer);
		if (signedIn && !me) {
			mapGone();
			previewGone();
			signedOut?.();
		}
		signedIn = !!me;
		$("loginOpen").hidden = !!me;
		$("accountRow").hidden = !me;
		$("ticketsRow").hidden = !me;
		if (!me) {
			closeEdit(false);
			accountView.set({
				statsShown: false,
				safeShown: false
			});
			accountSeq++;
			return;
		}
		paintAvatar($("accountAvatar"), me.avatar);
		$("accountItemName").textContent = me.name;
		accountView.set({
			me,
			marked: true
		});
	}
	const profileSheet = $("profileSheet"), profileOpen = () => !profileSheet.hidden;
	let draftBlob = null;
	let editTurn = 0, choiceSeq = 0;
	function dropPreview() {
		const url = accountView.state.draft.preview;
		if (url) URL.revokeObjectURL(url);
		draftBlob = null;
	}
	function popSay(text, error = false) {
		if (!profileOpen()) {
			toast(text, error);
			return;
		}
		$("profileMsg").innerHTML = `<span class="acct-toast show${error ? " is-error" : ""}"><span class="tt-speed" aria-hidden="true"><i></i><i></i></span><span>${esc(text)}</span></span>`;
	}
	function openEdit() {
		dropPreview();
		editTurn++;
		choiceSeq++;
		$("profileMsg").replaceChildren();
		accountView.set({
			draft: { kind: "keep" },
			converting: false,
			nameValue: me?.name || "",
			facesLoaded: true
		});
		profileSheet.hidden = false;
		profileSheet.offsetWidth;
		profileSheet.classList.add("open");
		$("nameInput").focus({ preventScroll: true });
	}
	function closeEdit(restoreFocus = true) {
		editTurn++;
		choiceSeq++;
		dropPreview();
		accountView.set({
			draft: { kind: "keep" },
			converting: false
		});
		if (!profileOpen()) return;
		profileSheet.classList.remove("open");
		setTimeout(() => {
			if (!profileSheet.classList.contains("open")) profileSheet.hidden = true;
		}, 260);
		if (restoreFocus) $("accountAvatarBig").focus({ preventScroll: true });
	}
	profileSheet.querySelector(".login-scrim").onclick = () => {
		if (!saving) closeEdit();
	};
	$("profileClose").onclick = () => {
		if (!saving) closeEdit();
	};
	profileSheet.addEventListener("click", (e) => e.stopPropagation());
	window.addEventListener("keydown", (e) => {
		if (!profileOpen()) return;
		if (e.key === "Escape") {
			e.stopImmediatePropagation();
			if (!saving) closeEdit();
			return;
		}
		if (e.key !== "Tab") return;
		const items = [...profileSheet.querySelectorAll("button:not([disabled]),input:not([type=file])")].filter((el) => el.offsetParent);
		if (!items.length) return;
		const first = items[0], last = items[items.length - 1];
		const inside = profileSheet.contains(document.activeElement);
		if (e.shiftKey && (!inside || document.activeElement === first)) {
			e.preventDefault();
			e.stopImmediatePropagation();
			last.focus();
		} else if (!e.shiftKey && (!inside || document.activeElement === last)) {
			e.preventDefault();
			e.stopImmediatePropagation();
			first.focus();
		}
	}, true);
	let saving = false;
	function busy(on) {
		saving = on;
		accountView.set({ saving: on });
	}
	function pickCharacter(id) {
		const current = me?.avatar?.type === "character" ? me.avatar.id : me?.avatar ? "photo" : "sprout";
		choiceSeq++;
		dropPreview();
		accountView.set({
			converting: false,
			draft: id === current ? { kind: "keep" } : {
				kind: "character",
				id
			}
		});
	}
	async function photoChosen(file) {
		if (!file) return;
		const mine = ++choiceSeq, turn = editTurn;
		accountView.set({ converting: true });
		let blob;
		try {
			blob = await shrinkPhoto(file);
		} catch {
			if (mine === choiceSeq && turn === editTurn) {
				accountView.set({ converting: false });
				popSay("이 사진은 열 수 없어요. 다른 사진을 골라 주세요.", true);
			}
			return;
		}
		if (mine !== choiceSeq || turn !== editTurn) return;
		dropPreview();
		draftBlob = blob;
		accountView.set({
			converting: false,
			draft: {
				kind: "photo",
				preview: URL.createObjectURL(blob)
			}
		});
	}
	async function saveEdit() {
		if (saving || accountView.state.converting) return;
		const name = accountView.state.nameValue.trim(), count = nameLength(name), draft = accountView.state.draft;
		const nameChanged = name !== me?.name, avatarChanged = draft.kind !== "keep";
		if (nameChanged && (count < 1 || count > 12)) {
			popSay(`닉네임은 1~12자예요`, true);
			$("nameInput").focus();
			return;
		}
		if (!nameChanged && !avatarChanged) {
			closeEdit();
			return;
		}
		busy(true);
		let avatarSaved = false;
		const turn = editTurn;
		try {
			const fail = (r, what) => {
				if (r.status === 401) {
					me = null;
					show();
					toast(avatarSaved ? "프로필 사진은 바꿨어요. 닉네임은 다시 로그인한 뒤 바꿔 주세요." : "로그인이 끝났어요. 다시 로그인해 주세요.", true);
					return "";
				}
				const why = r.body?.error?.message || "잠시 뒤 다시 해 주세요.";
				return avatarSaved ? `프로필 사진은 바꿨지만 닉네임을 바꾸지 못했어요. ${why}` : `${what}을 바꾸지 못했어요. ${why}`;
			};
			if (avatarChanged) {
				const blob = draftBlob;
				const r = draft.kind === "photo" && blob ? await fetch("./api/me/avatar", {
					method: "PUT",
					credentials: "same-origin",
					headers: {
						...CHANGE,
						"Content-Type": blob.type
					},
					body: blob
				}).then(async (res) => ({
					status: res.status,
					ok: res.ok,
					body: res.headers.get("content-type")?.includes("json") ? await res.json().catch(() => null) : null
				})) : await (draft.id === "sprout" ? send("DELETE", "./api/me/avatar") : send("PUT", "./api/me/avatar", { character: draft.id }));
				if (!r.ok) {
					const why = fail(r, "프로필 사진");
					if (why) popSay(why, true);
					return;
				}
				me = r.body;
				show();
				avatarSaved = true;
			}
			if (nameChanged) {
				const r = await send("PUT", "./api/me/profile", { name });
				if (!r.ok) {
					const why = fail(r, "닉네임");
					if (avatarSaved) {
						dropPreview();
						accountView.set({ draft: { kind: "keep" } });
					}
					if (why) popSay(why, true);
					return;
				}
				me = r.body;
				show();
			}
			if (turn === editTurn) closeEdit();
			toast(avatarChanged && nameChanged ? "프로필을 바꿨어요" : avatarChanged ? "프로필 사진을 바꿨어요" : "닉네임을 바꿨어요");
		} catch {
			if (avatarSaved) {
				dropPreview();
				accountView.set({ draft: { kind: "keep" } });
			}
			popSay(avatarSaved ? "프로필 사진은 바꿨지만 닉네임을 바꾸지 못했어요. 연결을 확인해 주세요." : "바꾸지 못했어요. 연결을 확인해 주세요.", true);
		} finally {
			busy(false);
		}
	}
	function renderTickets() {
		ticketsView.set({
			tickets,
			listTurn: ticketsView.state.listTurn + 1,
			flipped: tickets.map(() => false),
			chains: tickets.map(() => null)
		});
	}
	function flipTicket(index) {
		const view = ticketsView.state, ticket = view.tickets[index], turn = view.listTurn;
		const flipped = [...view.flipped];
		flipped[index] = !flipped[index];
		ticketsView.set({ flipped });
		if (!flipped[index]) return;
		fillChain(ticket, (html) => {
			if (ticketsView.state.listTurn !== turn) return;
			const chains = [...ticketsView.state.chains];
			chains[index] = html;
			ticketsView.set({ chains });
		});
		countUse("ticket");
	}
	async function loadTickets() {
		try {
			const r = await getJson("./api/me/tickets");
			if (r.status === 200) {
				tickets = r.body.tickets;
				renderTickets();
			}
		} catch {}
	}
	let ticketFrom = null;
	function closeToJourney() {
		const from = ticketFrom;
		ticketFrom = null;
		$("settingsClose").click();
		from.back();
	}
	$("menuBack").addEventListener("click", (e) => {
		if (!$("menuRoute").hidden) {
			e.stopImmediatePropagation();
			backToForm();
		} else if (!$("menuTicket").hidden) {
			e.stopImmediatePropagation();
			if (ticketFrom) closeToJourney();
			else $("ticketsRow").click();
		}
	}, true);
	const form = () => ticketsView.state;
	let lastField = null;
	function backToForm() {
		$("ticketOpen").click();
		lastField?.focus({ preventScroll: true });
	}
	function toggleDay(day) {
		const days = form().days;
		ticketsView.set({ days: days.includes(day) ? days.filter((other) => other !== day) : [...days, day].sort((left, right) => left - right) });
	}
	function quickDays(quick) {
		const days = quick.split(",").map(Number);
		ticketsView.set({ days: DAYS.map((_, index) => index + 1).filter((day) => days.includes(day)) });
	}
	function routeGone() {
		if (form().route) toast("출발 · 도착 · 시각이 바뀌어서 경로를 다시 골라 주세요", true);
		ticketsView.set({
			route: null,
			routeNote: ""
		});
	}
	const sameSpot = (left, right) => !!left && !!right && left.lat === right.lat && left.lng === right.lng;
	let placeTimer = 0, placeSeq = 0;
	function placeFocus(which) {
		if (form().placeFor === which) return;
		clearTimeout(placeTimer);
		placeSeq++;
		spotEpoch++;
		const spot = form()[which];
		ticketsView.set({
			placeFor: which,
			placeQuery: spot?.name || "",
			placeHidden: true,
			placeRows: []
		});
	}
	function placeInput(value) {
		if (!form().placeFor) return;
		const my = ++placeSeq;
		spotEpoch++;
		ticketsView.set({
			placeQuery: value,
			placeHidden: true
		});
		clearTimeout(placeTimer);
		const query = value.trim();
		if (query.length < 2) return;
		placeTimer = setTimeout(async () => {
			try {
				const { body } = await getJson(`./api/place?q=${encodeURIComponent(query)}`);
				if (my !== placeSeq) return;
				if (!body?.ok) ticketsView.set({
					placeRows: "검색하지 못했어요",
					placeHidden: false
				});
				else if (!body.places.length) ticketsView.set({
					placeRows: "찾는 곳이 없어요",
					placeHidden: false
				});
				else ticketsView.set({
					placeRows: body.places,
					placeHidden: false
				});
			} catch {
				if (my === placeSeq) ticketsView.set({
					placeRows: "검색하지 못했어요",
					placeHidden: false
				});
			}
		}, 300);
	}
	const hereFlag = (which, here) => which === "from" ? { fromHere: here } : { toHere: here };
	function setSpot(which, place, here) {
		spotEpoch++;
		const before = form()[which];
		ticketsView.set({
			[which]: place,
			...hereFlag(which, here)
		});
		if (!sameSpot(before, place)) routeGone();
	}
	function placePick(found) {
		const which = form().placeFor;
		if (!which) return;
		clearTimeout(placeTimer);
		placeSeq++;
		ticketsView.set({
			placeFor: null,
			placeQuery: "",
			placeHidden: true,
			placeRows: []
		});
		setSpot(which, {
			name: found.name,
			lat: found.lat,
			lng: found.lng
		}, false);
		if (which === "from" && !form().to) $("ticketTo").focus();
		else document.activeElement?.blur();
	}
	function placeBlur(which) {
		const now = form();
		if (now.placeFor !== which) return;
		clearTimeout(placeTimer);
		placeSeq++;
		const spot = now[which], typed = now.placeQuery.trim(), here = now[`${which}Here`];
		ticketsView.set({
			placeFor: null,
			placeQuery: "",
			placeHidden: true,
			placeRows: [],
			...spot && here && typed && typed !== spot.name ? { [which]: {
				...spot,
				name: typed
			} } : {}
		});
	}
	let hereToken = 0, spotEpoch = 0;
	const currentFix = () => new Promise((done) => {
		const known = myLocation?.();
		if (known?.[0] != null && known[1] != null) {
			done({
				lat: known[1],
				lng: known[0]
			});
			return;
		}
		if (!navigator.geolocation) {
			done(null);
			return;
		}
		markLocationPress();
		navigator.geolocation.getCurrentPosition((pos) => done({
			lat: pos.coords.latitude,
			lng: pos.coords.longitude
		}), () => done(null), {
			enableHighAccuracy: false,
			timeout: 8e3,
			maximumAge: 3e5
		});
	});
	async function useHere(which) {
		const token = ++hereToken, epoch = spotEpoch;
		if ((myLocation?.())?.[0] == null && ensureLocation && !await ensureLocation()) return;
		const fix = await currentFix();
		if (token !== hereToken || epoch !== spotEpoch || $("menuTicket").hidden) return;
		if (!fix) {
			toast("위치를 가져오지 못했어요. 브라우저의 위치 권한을 확인해 주세요.", true);
			return;
		}
		clearTimeout(placeTimer);
		placeSeq++;
		ticketsView.set({
			placeFor: null,
			placeQuery: "",
			placeHidden: true,
			placeRows: []
		});
		setSpot(which, {
			name: "내 위치",
			lat: fix.lat,
			lng: fix.lng
		}, true);
		if (which === "from" && !form().to) $("ticketTo").focus();
	}
	const wheel = createTimeWheel($("ticketTimePick"), (time) => ticketsView.set({ time }));
	let timeAtOpen = "";
	function openWheel() {
		timeAtOpen = form().time;
		ticketsView.set({ wheelOpen: true });
		wheel.show(form().time);
		wheel.focus();
	}
	function closeWheel(changed = true) {
		if (!form().wheelOpen) return;
		ticketsView.set({ wheelOpen: false });
		if (changed && form().time !== timeAtOpen) routeGone();
	}
	const nextRide = () => nextRideDay(form().days, form().time, /* @__PURE__ */ new Date());
	const slimLeg = (l) => l.type === "walk" ? {
		type: "walk",
		seconds: Math.max(0, Math.round(l.seconds || 0)),
		...l.exit ? { exit: l.exit } : {}
	} : {
		type: l.type,
		...l.type === "bus" ? {
			route: l.route,
			color: l.color,
			...l.alternatives?.length ? { alternatives: l.alternatives.map(({ route, color, departs, arrives, boardAt, alightAt }) => ({
				route,
				color,
				departs,
				arrives,
				...boardAt ? { boardAt } : {},
				...alightAt ? { alightAt } : {}
			})) } : {}
		} : { line: l.line },
		from: l.from,
		to: l.to,
		departs: l.departs,
		arrives: l.arrives,
		wait: Math.max(0, Math.round(l.wait || 0))
	};
	const slimRoute = (p) => ({
		tag: p.tag || "",
		minutes: p.minutes,
		leaveBy: p.leaveBy,
		arrives: p.arrives,
		transfers: p.transfers,
		walkMinutes: p.walkMinutes,
		legs: p.legs.map(slimLeg)
	});
	let routeSeq = 0;
	let routeKind = "all";
	async function findRoutes() {
		lastField = $("ticketRoute");
		const { from, to } = form();
		if (!from || !to) {
			toast("출발지 · 도착지를 먼저 골라 주세요", true);
			$(from ? "ticketTo" : "ticketFrom").focus();
			return;
		}
		const when = nextRide(), time = timeParts(form().time);
		ticketsView.set({
			routeWhen: {
				month: when.getMonth() + 1,
				day: when.getDate(),
				weekday: DAYS[(when.getDay() + 6) % 7],
				time: `${time.ampm} ${time.clock}`
			},
			plans: [],
			chosen: -1,
			routeMsg: "경로를 찾고 있어요",
			routeLoading: true,
			routeFilter: null,
			stepsOf: null
		});
		previewGone();
		$("routeOpen").click();
		const my = ++routeSeq;
		const at = routeAt(when);
		try {
			const { status, body } = await getJson(routeUrl(from, to, at));
			if (my !== routeSeq) return;
			if (status !== 200 || !body?.ok || !body.plans?.length) {
				ticketsView.set({
					routeMsg: body?.error || "경로를 찾지 못했어요.",
					routeLoading: false
				});
				return;
			}
			const plans = usefulRoutes(body.plans), route = form().route;
			const mine = route ? plans.findIndex((p) => rideSig(p) === rideSig(route)) : -1;
			const fastest = plans.findIndex((p) => p.tag === "가장 빠른 길");
			routeKind = "all";
			ticketsView.set({
				plans,
				chosen: mine >= 0 ? mine : Math.max(0, fastest),
				routeMsg: "",
				routeLoading: false,
				routeFilter: routeFilterView(plans, routeKind)
			});
			focusChosen();
			previewPlan();
		} catch {
			if (my === routeSeq) ticketsView.set({
				routeMsg: "경로를 찾지 못했어요. 연결을 확인해 주세요.",
				routeLoading: false
			});
		}
	}
	function pickPlan() {
		const plan = form().plans[form().chosen];
		if (!plan) return;
		ticketsView.set({
			route: slimRoute(plan),
			routeNote: ""
		});
		backToForm();
	}
	function choosePlan(index) {
		ticketsView.set({ chosen: index });
		previewPlan();
	}
	function focusChosen() {
		const { chosen, routeFilter } = form(), at = routeFilter ? routeFilter.order.indexOf(chosen) : chosen;
		($("routeList").children[at]?.querySelector(".rt-plan"))?.focus({ preventScroll: true });
	}
	function refilter() {
		const { plans, route } = form(), routeFilter = routeFilterView(plans, routeKind);
		const chosen = chosenAfter(plans, routeFilter.order, route);
		ticketsView.set({
			routeFilter,
			chosen
		});
		if (chosen >= 0) previewPlan();
		else previewGone();
	}
	const filterKind = (kind) => {
		routeKind = kind;
		refilter();
	};
	const routePanel = $("settingsPanel"), routePage = $("menuRoute");
	const narrow = matchMedia("(max-width: 780px)");
	let previewed = null;
	const onRoutePage = () => routePanel.classList.contains("open") && !routePanel.hidden && !routePage.hidden;
	function previewPlan() {
		const plan = form().plans[form().chosen];
		if (!routeMap || !plan || !onRoutePage()) return;
		mapGone();
		routeMap.show(plan, narrow.matches ? {
			bottom: routePanel.offsetHeight + 24,
			right: 40
		} : {
			bottom: 40,
			right: routePanel.offsetWidth + 40
		});
		previewed = plan;
	}
	function previewGone() {
		if (!previewed) return;
		const plan = previewed;
		previewed = null;
		routeMap?.clear(plan);
	}
	const routeGrab = document.createElement("button");
	routeGrab.type = "button";
	routeGrab.className = "panel-grab";
	routeGrab.title = "끌거나 눌러서 높이 바꾸기";
	routeGrab.setAttribute("aria-label", "경로 목록 높이 바꾸기");
	routeGrab.setAttribute("aria-expanded", "false");
	routePanel.prepend(routeGrab);
	{
		let startY = 0, startTop = 0, startAt = 0, pulled = 0, dragging = false, moved = false;
		let resizeTimer;
		const easeTop = (after) => {
			routePanel.classList.add("resizing");
			clearTimeout(resizeTimer);
			resizeTimer = setTimeout(() => {
				routePanel.classList.remove("resizing");
				after?.();
			}, 300);
		};
		const setTall = (tall) => {
			if (routePanel.classList.contains("tall") === tall) return;
			easeTop(previewPlan);
			routePanel.classList.toggle("tall", tall);
			routeGrab.setAttribute("aria-expanded", String(tall));
		};
		routeGrab.addEventListener("pointerdown", (e) => {
			if (e.button || !narrow.matches) return;
			dragging = true;
			moved = false;
			startY = e.clientY;
			startAt = performance.now();
			pulled = 0;
			startTop = routePanel.getBoundingClientRect().top;
			routeGrab.setPointerCapture(e.pointerId);
			routePanel.style.transition = "none";
		});
		routeGrab.addEventListener("pointermove", (e) => {
			if (!dragging) return;
			pulled = e.clientY - startY;
			if (Math.abs(pulled) > 4) moved = true;
			const area = innerHeight, top = Math.min(area * .5800000000000001, Math.max(area * .28, startTop + pulled));
			routePanel.style.top = `${top}px`;
		});
		const end = () => {
			if (!dragging) return;
			dragging = false;
			routePanel.style.transition = "";
			if (!moved) {
				routePanel.style.top = "";
				return;
			}
			easeTop();
			routePanel.style.top = "";
			const tall = routePanel.classList.contains("tall"), toward = tall ? pulled : -pulled;
			const quick = Math.abs(pulled) / Math.max(1, performance.now() - startAt) > .6;
			if (toward > innerHeight * .3 * .3 || quick && toward > 24) setTall(!tall);
		};
		routeGrab.addEventListener("pointerup", end);
		routeGrab.addEventListener("pointercancel", end);
		routeGrab.addEventListener("click", (e) => {
			if (moved) {
				e.preventDefault();
				moved = false;
				return;
			}
			setTall(!routePanel.classList.contains("tall"));
		});
	}
	const routeWatch = new MutationObserver(() => {
		const on = onRoutePage();
		if (routePanel.classList.contains("with-map") !== on) routePanel.classList.toggle("with-map", on);
		if (!on && routePanel.classList.contains("tall")) {
			routePanel.classList.remove("tall");
			routeGrab.setAttribute("aria-expanded", "false");
		}
		if (!on) {
			routeSeq++;
			previewGone();
		}
		if (ticketFrom && !(routePanel.classList.contains("open") && !routePanel.hidden)) {
			const from = ticketFrom;
			ticketFrom = null;
			from.back();
		}
	});
	routeWatch.observe(routePanel, {
		attributes: true,
		attributeFilter: ["class", "hidden"]
	});
	routeWatch.observe(routePage, {
		attributes: true,
		attributeFilter: ["hidden"]
	});
	window.addEventListener("keydown", (e) => {
		if (e.key !== "Escape" || sheetOpen() || !onRoutePage()) return;
		if (form().placeFor && !form().placeHidden) return;
		e.stopImmediatePropagation();
		backToForm();
	}, true);
	window.addEventListener("keydown", (e) => {
		if (e.key !== "Escape" || sheetOpen() || !ticketFrom || onRoutePage() || !routePanel.classList.contains("open")) return;
		if (form().placeFor && !form().placeHidden) return;
		e.stopImmediatePropagation();
		closeToJourney();
	}, true);
	const mapBar = document.createElement("div");
	mapBar.className = "jbar";
	mapBar.hidden = true;
	mapBar.innerHTML = "<button type=\"button\" class=\"jbar-open\"></button><button type=\"button\" class=\"jbar-x\" aria-label=\"닫고 돌아가기\" title=\"닫고 돌아가기\"><svg viewBox=\"0 0 24 24\" width=\"16\" height=\"16\" aria-hidden=\"true\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\"><path d=\"M6 6l12 12M18 6 6 18\"/></svg></button>";
	document.body.append(mapBar);
	const mapBarOpen = mapBar.querySelector(".jbar-open");
	let mapShown = null;
	function mapGone() {
		if (!mapShown) return;
		const { plan } = mapShown;
		mapShown = null;
		mapBar.hidden = true;
		routeMap?.clear(plan);
	}
	function showOnMap(plan, backTo, note, back) {
		if (!routeMap) return;
		mapGone();
		$("settingsClose").click();
		routeMap.show(plan);
		mapShown = {
			plan,
			back
		};
		mapBarOpen.innerHTML = `<span class="jbar-top"><b><small>약 </small>${plan.minutes}<small>분</small></b><span>‹ ${esc(backTo)}${note ? ` · ${esc(note)}` : ""}</span></span>${routeTrack(plan, colors, 240)}`;
		mapBarOpen.setAttribute("aria-label", `${backTo} 돌아가기${note ? `. ${note}` : ""}`);
		mapBar.hidden = false;
		mapBarOpen.focus({ preventScroll: true });
	}
	function mapBack(e) {
		e.stopPropagation();
		const back = mapShown?.back;
		mapGone();
		$("settingsButton").click();
		back?.();
	}
	mapBarOpen.addEventListener("click", mapBack);
	mapBar.querySelector(".jbar-x").addEventListener("click", mapBack);
	$("settingsButton").addEventListener("click", mapGone);
	routeMap?.onGone(() => {
		mapGone();
		previewed = null;
	});
	let mapSeq = 0;
	const mapPanel = $("settingsPanel"), mapList = $("menuTickets");
	const mapWatch = new MutationObserver(() => {
		if (ticketsView.state.mapping < 0 || mapPanel.classList.contains("open") && !mapList.hidden) return;
		mapSeq++;
		ticketsView.set({ mapping: -1 });
	});
	mapWatch.observe(mapPanel, {
		attributes: true,
		attributeFilter: ["class", "hidden"]
	});
	mapWatch.observe(mapList, {
		attributes: true,
		attributeFilter: ["hidden"]
	});
	async function mapTicket(index) {
		const view = ticketsView.state, ticket = view.tickets[index], turn = view.listTurn;
		if (!ticket || view.mapping >= 0) return;
		const my = ++mapSeq;
		ticketsView.set({ mapping: index });
		try {
			const at = routeAt(nextRideDay(ticket.days, ticket.depart, /* @__PURE__ */ new Date()));
			const { status, body } = await getJson(routeUrl(ticket.from, ticket.to, at));
			if (my !== mapSeq || ticketsView.state.listTurn !== turn || !$("settingsPanel").classList.contains("open") || $("menuTickets").hidden) return;
			const plans = status === 200 && body?.ok ? body.plans || [] : [];
			const saved = ticket.route ? rideSig(ticket.route) : null;
			const same = saved === null ? null : quickestRoute(plans.filter((plan) => rideSig(plan) === saved));
			const plan = same || quickestRoute(plans);
			if (!plan) {
				toast(body?.error || "길을 찾지 못했어요", true);
				return;
			}
			showOnMap(plan, "승차권으로", ticket.route && !same ? "지금은 다른 길이 빨라요" : "", () => {
				$("ticketsRow").click();
				$("ticketList").children[index]?.querySelector(".tk-map")?.focus({ preventScroll: true });
			});
		} catch {
			if (my === mapSeq) toast("길을 찾지 못했어요. 연결을 확인해 주세요.", true);
		} finally {
			if (my === mapSeq) ticketsView.set({ mapping: -1 });
		}
	}
	let deleteArmed = false, prefillSeq = 0;
	function openTicket(t) {
		prefillSeq++;
		editing = t || null;
		deleteArmed = false;
		lastField = null;
		routeSeq++;
		spotEpoch++;
		clearTimeout(placeTimer);
		placeSeq++;
		routeKind = "all";
		$("menuTicket").setAttribute("aria-label", t ? "승차권 고치기" : "승차권 발권");
		closeWheel(false);
		ticketsView.set({
			opened: true,
			editingId: t?.id,
			name: t?.name || "",
			time: t?.depart || "08:00",
			from: t?.from || null,
			to: t?.to || null,
			route: t?.route || null,
			routeNote: "",
			days: DAYS.map((_, index) => index + 1).filter((day) => t ? t.days.includes(day) : false),
			deleteArmed: false,
			fromHere: false,
			toHere: false,
			placeFor: null,
			placeQuery: "",
			placeHidden: true,
			placeRows: [],
			routeWhen: null,
			plans: [],
			chosen: -1,
			routeMsg: "",
			routeLoading: false,
			routeFilter: null,
			stepsOf: null
		});
		$("ticketOpen").click();
	}
	async function openFromJourney(draft, search) {
		if (!$("settingsPanel").classList.contains("open")) $("settingsButton").click();
		openTicket(null);
		const { from, to } = draft, time = ticketTime(draft.leaveBy, /* @__PURE__ */ new Date(), draft.tomorrow);
		ticketFrom = journeyReturn?.(search) ?? null;
		ticketsView.set({
			from: {
				name: from.name,
				lat: from.lat,
				lng: from.lng
			},
			to: {
				name: to.name,
				lat: to.lat,
				lng: to.lng
			},
			time,
			fromHere: draft.fromHere
		});
		const my = ++prefillSeq, still = () => my === prefillSeq && !form().route && form().time === time && sameSpot(form().from, from) && sameSpot(form().to, to);
		try {
			const { status, body } = await getJson(routeUrl(from, to, routeAt(nextRide())));
			if (!still()) return;
			const plans = status === 200 && body?.plans ? usefulRoutes(body.plans) : [];
			const { route, changed } = routeForTicket(plans, draft.plan);
			if (route) ticketsView.set({
				route: slimRoute(route),
				routeNote: changed ? ROUTE_CHANGED_NOTE : ""
			});
			else toast("경로를 찾지 못했어요. 경로를 골라 주세요", true);
		} catch {
			if (still()) toast("경로를 찾지 못했어요. 연결을 확인해 주세요.", true);
		}
	}
	async function submitTicket() {
		closeWheel();
		const now = form();
		if (!now.route) return;
		const body = {
			name: now.name.trim(),
			from: now.from,
			to: now.to,
			depart: now.time,
			days: now.days,
			route: now.route
		};
		if (!body.from || !body.to) {
			toast("출발지 · 도착지를 골라 주세요", true);
			$(body.from ? "ticketTo" : "ticketFrom").focus();
			return;
		}
		if (!body.route) {
			toast("경로를 골라 주세요", true);
			$("routeList").scrollIntoView({ block: "nearest" });
			return;
		}
		if (!body.name) {
			toast("승차권 이름을 넣어 주세요", true);
			$("ticketName").focus();
			return;
		}
		ticketsView.set({ sending: true });
		try {
			const r = editing ? await send("PUT", `./api/me/tickets/${editing.id}`, body) : await send("POST", "./api/me/tickets", body);
			if (r.status === 401) {
				me = null;
				show();
				toast("로그인이 끝났어요. 다시 로그인해 주세요.", true);
				return;
			}
			if (!r.ok) {
				toast(r.body?.error?.message || "발권하지 못했어요.", true);
				return;
			}
			const fixed = !!editing;
			await loadTickets();
			if (ticketFrom) closeToJourney();
			else $("ticketsRow").click();
			toast(fixed ? "승차권을 고쳤어요" : "발권했어요");
		} catch {
			toast("발권하지 못했어요. 연결을 확인해 주세요.", true);
		} finally {
			ticketsView.set({ sending: false });
		}
	}
	async function removeTicket() {
		if (!editing) return;
		if (!deleteArmed) {
			deleteArmed = true;
			ticketsView.set({ deleteArmed: true });
			return;
		}
		try {
			const r = await send("DELETE", `./api/me/tickets/${editing.id}`);
			if (!r.ok && r.status !== 404) {
				toast("지우지 못했어요.", true);
				return;
			}
			await loadTickets();
			$("ticketsRow").click();
			toast("승차권을 지웠어요");
		} catch {
			toast("지우지 못했어요. 연결을 확인해 주세요.", true);
		}
	}
	ticketsView.on({
		ticketFlip: flipTicket,
		ticketEdit: (index) => openTicket(ticketsView.state.tickets[index]),
		ticketMap: mapTicket,
		ticketNew: () => openTicket(null),
		timeToggle: () => {
			if (form().wheelOpen) closeWheel();
			else openWheel();
		},
		timeDone: () => {
			closeWheel();
			$("ticketTimeBtn").focus({ preventScroll: true });
		},
		day: toggleDay,
		quick: quickDays,
		name: (value) => ticketsView.set({ name: value }),
		submit: submitTicket,
		remove: removeTicket,
		placeFocus,
		placeInput,
		placePick,
		placeBlur,
		here: useHere,
		plan: choosePlan,
		routeKind: filterKind,
		route: findRoutes,
		planPick: pickPlan
	});
	function countUse(kind) {
		if (!me) return;
		send("POST", "./api/me/usage", { kind }).catch(() => {});
	}
	addEventListener("syung:route", () => countUse("route"));
	function sendConsent(entry) {
		if (!me || !entry) return;
		send("POST", "./api/me/location-consent", entry).catch(() => {});
	}
	addEventListener(LOCATION_CONSENT_EVENT, (event) => sendConsent(event.detail));
	let accountSeq = 0;
	async function loadAccountPage() {
		if (!me) return;
		const my = ++accountSeq;
		let stats, sessions;
		try {
			[stats, sessions] = await Promise.all([getJson("./api/me/stats"), getJson("./api/me/sessions")]);
		} catch {
			return;
		}
		if (my !== accountSeq || !me) return;
		if (stats.status === 401 || sessions.status === 401) {
			me = null;
			show();
			return;
		}
		const view = accountView.state;
		if (stats.status === 200) accountView.set({
			stats: stats.body,
			statsTurn: view.statsTurn + 1,
			statsShown: true
		});
		if (sessions.status === 200) accountView.set({
			sessions: sessions.body.sessions,
			safeTurn: view.safeTurn + 1,
			safeShown: true
		});
	}
	$("accountRow").addEventListener("click", loadAccountPage);
	const outBusy = (id, on) => accountView.set({ outBusy: on ? [...accountView.state.outBusy, id] : accountView.state.outBusy.filter((other) => other !== id) });
	async function logoutDevice(id) {
		outBusy(id, true);
		try {
			const r = await send("DELETE", `./api/me/sessions/${encodeURIComponent(id)}`);
			if (r.status === 401) {
				me = null;
				show();
				toast("로그인이 끝났어요. 다시 로그인해 주세요.", true);
				return;
			}
			if (!r.ok && r.status !== 404) {
				toast("로그아웃하지 못했어요.", true);
				return;
			}
			toast("그 기기에서 로그아웃했어요");
			loadAccountPage();
		} catch {
			toast("로그아웃하지 못했어요. 연결을 확인해 주세요.", true);
		} finally {
			outBusy(id, false);
		}
	}
	async function logoutOthers() {
		try {
			const r = await send("DELETE", "./api/me/sessions?others=1");
			if (r.status === 401) {
				me = null;
				show();
				toast("로그인이 끝났어요. 다시 로그인해 주세요.", true);
				return;
			}
			if (!r.ok) {
				toast("로그아웃하지 못했어요.", true);
				return;
			}
			toast(`다른 기기 ${r.body?.removed ?? 0}대에서 로그아웃했어요`);
			loadAccountPage();
		} catch {
			toast("로그아웃하지 못했어요. 연결을 확인해 주세요.", true);
		}
	}
	async function exportData() {
		try {
			const r = await getJson("./api/me/export");
			if (r.status === 401) {
				me = null;
				show();
				toast("로그인이 끝났어요. 다시 로그인해 주세요.", true);
				return;
			}
			if (r.status !== 200) {
				toast("내려받지 못했어요. 잠시 뒤 다시 해 주세요.", true);
				return;
			}
			const now = /* @__PURE__ */ new Date(), pad = (n) => String(n).padStart(2, "0");
			const a = document.createElement("a");
			a.href = URL.createObjectURL(new Blob([JSON.stringify(r.body, null, 2)], { type: "application/json" }));
			a.download = `syung-my-data-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.json`;
			document.body.append(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(a.href), 1e3);
			toast("내 데이터를 내려받았어요");
		} catch {
			toast("내려받지 못했어요. 연결을 확인해 주세요.", true);
		}
	}
	async function logout() {
		try {
			await send("POST", "./api/auth/logout");
		} catch {}
		me = null;
		tickets = [];
		show();
		$("menuBack").click();
		toast("로그아웃했어요");
	}
	async function deleteMe() {
		if (accountView.state.deleting) return;
		accountView.set({ deleting: true });
		try {
			const r = await send("DELETE", "./api/me");
			if (!r.ok && r.status !== 401) {
				toast("탈퇴하지 못했어요. 잠시 뒤 다시 해 주세요.", true);
				return;
			}
			me = null;
			tickets = [];
			accountView.set({ confirmOpen: false });
			show();
			$("menuBack").click();
			toast("탈퇴했어요");
		} catch {
			toast("탈퇴하지 못했어요. 연결을 확인해 주세요.", true);
		} finally {
			accountView.set({ deleting: false });
		}
	}
	accountView.on({
		edit: openEdit,
		cancel: () => closeEdit(),
		save: saveEdit,
		pickPhoto: () => {
			if (!saving) $("photoFile").click();
		},
		photoFile: photoChosen,
		pickCharacter,
		logoutDevice,
		logoutOthers,
		exportData,
		logout,
		deleteAsk: () => accountView.set({ confirmOpen: true }),
		deleteNo: () => accountView.set({ confirmOpen: false }),
		deleteYes: deleteMe
	});
	me = answer.body.me || null;
	show();
	if (me) {
		countUse("open");
		sendConsent(browserDeviceConsentRecord());
		await loadTickets();
	}
	const back = /(?:^#|&)login=(\w+)/.exec(location.hash);
	if (back) {
		history.replaceState(null, "", location.pathname + location.search);
		const succeeded = back[1] === "ok" || back[1] === "new";
		if (succeeded && me) dispatchEvent(new CustomEvent("syung:login", { detail: me.provider }));
		if (!me) openSheet(LOGIN_ERRORS[back[1]] || "로그인하지 못했어요. 잠시 뒤 다시 해 주세요.", back[1] !== "denied");
		else if (!succeeded) $("settingsButton")?.click();
		let saved = null;
		try {
			saved = sessionStorage.getItem(TICKET_DRAFT_KEY);
		} catch {}
		const dropDraft = () => {
			try {
				sessionStorage.removeItem(TICKET_DRAFT_KEY);
			} catch {}
		};
		if (saved && succeeded && me) {
			const stored = saved;
			Promise.race([mapLoaded, new Promise((done) => {
				setTimeout(done, MAP_WAIT_MS);
			})]).then(() => {
				setTimeout(() => {
					try {
						const { draft, search } = JSON.parse(stored);
						try {
							journeyReturn?.(search)?.back();
						} catch (error) {
							console.warn("경로 목록을 되돌리지 못했어요", error);
						}
						openFromJourney(draft, search);
					} catch (error) {
						console.warn("승차권 초안을 읽지 못했어요", error);
					}
					dropDraft();
				});
			});
		} else dropDraft();
	}
	return { start(draft, search) {
		if (!me) {
			try {
				sessionStorage.setItem(TICKET_DRAFT_KEY, JSON.stringify({
					draft,
					search
				}));
			} catch {}
			openSheet("로그인하면 승차권을 등록할 수 있어요");
			return;
		}
		setTimeout(() => {
			openFromJourney(draft, search);
		});
	} };
}
export { initAccount };
