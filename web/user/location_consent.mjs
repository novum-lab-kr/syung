import { tr } from "../i18n/index.mjs";
import { __vitePreload } from "../_virtual/_vite/preload-helper.mjs";
// web/user/location_consent.mts
var LOCATION_CONSENT_KEY = "syung.location-consent";
var LOCATION_DECLINED_KEY = "syung.location-declined";
var LOCATION_CONSENT_TERMS = "./location-terms.html";
var LOCATION_TERMS_VERSION = "2026-12-22";
var LOCATION_CONSENT_EVENT = "syung:location-consent";
var LOCATION_CONSENT_TEXT = Object.freeze({
	title: tr("내 위치를 써도 될까요?"),
	body: tr("내 위치 단추 · 길찾기 출발점 · 타고 가기를 누를 때 이 기기의 위치를 받아 지도에 보여 줘요. 길찾기에 쓴 위치는 저장하지 않고, 승차권에 「내 위치」로 담을 때만 그 자리가 저장돼요."),
	link: tr("위치기반서비스 이용약관"),
	agree: tr("동의하고 계속"),
	cancel: tr("취소")
});
var LOCATION_WITHDRAW_TEXT = Object.freeze({
	name: tr("위치 동의 철회"),
	note: tr("이 기기에서 위치 받기를 멈추고 동의를 거둬요"),
	noteOff: tr("동의한 적이 없어요 · 위치를 처음 쓸 때 물어요")
});
function createLocationConsent(deps) {
	const read = () => {
		try {
			return Boolean(deps.storage?.getItem(LOCATION_CONSENT_KEY));
		} catch {
			return false;
		}
	};
	const declined = () => {
		try {
			return Boolean(deps.storage?.getItem(LOCATION_DECLINED_KEY));
		} catch {
			return false;
		}
	};
	let agreed = deps.appMode || read(), refused = declined(), pending = null;
	const listeners = /* @__PURE__ */ new Set();
	const change = (on) => {
		agreed = on;
		listeners.forEach((listener) => listener(on));
	};
	const remember = (key, at) => {
		try {
			if (at) deps.storage?.setItem(key, at);
			else deps.storage?.removeItem?.(key);
		} catch {}
	};
	const ensure = () => {
		if (agreed) return Promise.resolve(true);
		pending ??= deps.ask().catch(() => null).then((ok) => {
			pending = null;
			if (ok === null) return false;
			const at = new Date(deps.now()).toISOString();
			refused = !ok;
			remember(LOCATION_DECLINED_KEY, ok ? null : at);
			if (ok) {
				change(true);
				remember(LOCATION_CONSENT_KEY, at);
				deps.record?.({
					action: "agree",
					at,
					termsVersion: LOCATION_TERMS_VERSION,
					source: "web"
				});
			}
			return ok;
		});
		return pending;
	};
	return {
		agreed: () => agreed,
		subscribe(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		withdraw() {
			if (deps.appMode) return;
			try {
				deps.storage?.removeItem?.(LOCATION_CONSENT_KEY);
			} catch {}
			change(false);
			deps.record?.({
				action: "withdraw",
				at: new Date(deps.now()).toISOString(),
				source: "web"
			});
		},
		ensure,
		ensureQuietly: () => !agreed && !pending && refused ? Promise.resolve(false) : ensure()
	};
}
function deviceConsentRecord(storage) {
	let stored = null;
	try {
		stored = storage?.getItem("syung.location-consent") ?? null;
	} catch {
		return null;
	}
	const time = stored ? Date.parse(stored) : NaN;
	if (Number.isNaN(time)) return null;
	return {
		action: "agree",
		at: new Date(time).toISOString(),
		source: "web",
		migrated: true
	};
}
var browserStorage = () => {
	try {
		return globalThis.localStorage;
	} catch {
		return null;
	}
};
function browserLocationConsent(appMode, mount) {
	const record = appMode ? void 0 : (entry) => {
		dispatchEvent(new CustomEvent(LOCATION_CONSENT_EVENT, { detail: entry }));
	};
	return createLocationConsent({
		storage: browserStorage(),
		now: Date.now,
		appMode,
		record,
		ask: () => __vitePreload(() => import("../components/location_consent.mjs").then((sheet) => sheet.askLocationConsent(mount())), [], import.meta.url)
	});
}
function markLocationPress() {
	globalThis.__syungGeo?.press?.();
}
var browserDeviceConsentRecord = () => deviceConsentRecord(browserStorage());
export { LOCATION_CONSENT_EVENT, LOCATION_CONSENT_KEY, LOCATION_CONSENT_TERMS, LOCATION_CONSENT_TEXT, LOCATION_DECLINED_KEY, LOCATION_TERMS_VERSION, LOCATION_WITHDRAW_TEXT, browserDeviceConsentRecord, browserLocationConsent, createLocationConsent, deviceConsentRecord, markLocationPress };
