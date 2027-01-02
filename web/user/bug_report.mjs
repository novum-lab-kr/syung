import { tr, withLang } from "../i18n/index.mjs";
import { serverUrl } from "../lib/server_url.mjs";
// web/user/bug_report.mts
var PRIVACY_VERSION = "2027-01-08";
var REPORT_TEXT_MAX = 2e3;
var webVersion = () => "e610c3b214cf";
function reportBody(text, version = webVersion()) {
	return {
		text: text.trim(),
		privacyVersion: PRIVACY_VERSION,
		app: {
			os: "web",
			...version ? { version } : {}
		}
	};
}
var canSendReport = ({ text, sent }) => text.trim().length > 0 && sent.step !== "sending";
var pick = (value, key) => value && typeof value === "object" ? value[key] : void 0;
var failText = (body) => {
	const message = pick(pick(body, "error"), "message");
	return typeof message === "string" && message ? message : tr("보내지 못했어요. 잠시 뒤 다시 보내 주세요.");
};
function createBugReport(show, fetcher = (input, init) => fetch(input, init)) {
	let state = {
		text: "",
		sent: { step: "idle" }
	};
	const set = (next) => {
		state = next;
		show(state);
	};
	const finish = (sent) => set({
		text: sent.step === "done" ? "" : state.text,
		sent
	});
	return {
		type(text) {
			if (state.sent.step !== "sending") set({
				text: text.slice(0, REPORT_TEXT_MAX),
				sent: { step: "idle" }
			});
		},
		async send() {
			if (!canSendReport(state)) return;
			set({
				...state,
				sent: { step: "sending" }
			});
			try {
				const answer = await fetcher(serverUrl("./api/bug-reports"), withLang({
					method: "POST",
					credentials: "same-origin",
					headers: {
						"X-Requested-With": "syung",
						"Content-Type": "application/json"
					},
					body: JSON.stringify(reportBody(state.text))
				}));
				const body = await answer.json().catch(() => null);
				const id = answer.status === 201 ? pick(body, "id") : void 0;
				finish(typeof id === "string" || typeof id === "number" ? {
					step: "done",
					id: String(id)
				} : {
					step: "failed",
					message: failText(body)
				});
			} catch {
				finish({
					step: "failed",
					message: tr("보내지 못했어요. 인터넷 연결을 확인해 주세요.")
				});
			}
		}
	};
}
export { PRIVACY_VERSION, REPORT_TEXT_MAX, canSendReport, createBugReport, reportBody };
